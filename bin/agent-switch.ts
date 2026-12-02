#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { executeApplyPlan } from '../server/executor';
import { createNodeFsAdapter } from '../server/fs-adapter';
import { startApiServer } from '../server/http';
import { scanWorkspace } from '../server/scanner';
import { createLocalStore, resolveDefaultStatePath } from '../server/store';
import {
  BUILTIN_PRESETS,
  cloneSwitchConfig,
  computeApplyPlan,
  findPresetByQuery,
  renderDocFiles,
  renderManagedSection,
  type Preset,
} from '../src/shared/apply-plan';
import { mergeManagedSection } from '../src/shared/managed-section';

function printHelp(): void {
  console.log(`
Agent Switch — Local visual & CLI switcher for agent-skills workspaces

Usage:
  agent-switch [--no-open] [--port 4311] [--path <dir>]
    Registers the current directory as a Workspace and opens the local web UI (http://127.0.0.1:4311).
    If a server is already running on that port, reuses it and registers the directory.

  agent-switch apply [--preset <id-or-name>] [--dry-run] [--path <dir>]
    Applies a Preset directly to the target directory without opening the web UI.
    Default preset: local-default ("Local Default")
    --dry-run   Preview the Apply Plan without writing to disk

  agent-switch --help
    Show this help message.
`);
}

function getFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function openBrowser(url: string): void {
  try {
    const child =
      process.platform === 'win32'
        ? spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' })
        : process.platform === 'darwin'
          ? spawn('open', [url], { detached: true, stdio: 'ignore' })
          : spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
    child.unref();
  } catch {
    // Non-fatal: user can still open the printed URL manually
  }
}

function normalizePathKey(p: string): string {
  return resolve(p).replace(/[\\/]+$/, '').toLowerCase();
}

async function runApply(args: string[]): Promise<number> {
  const targetDir = resolve(getFlagValue(args, '--path') ?? process.cwd());
  const presetQuery = (getFlagValue(args, '--preset') ?? 'local-default').trim();
  const dryRun = args.includes('--dry-run');

  const fs = createNodeFsAdapter();
  const store = createLocalStore(resolveDefaultStatePath(), fs);
  const state = await store.load(targetDir);
  const allPresets: Preset[] = [
    ...BUILTIN_PRESETS.map((p) => ({ ...p, config: cloneSwitchConfig(p.config) })),
    ...state.customPresets,
  ];

  const matched = findPresetByQuery(allPresets, presetQuery);

  if (!matched) {
    console.error(`[agent-switch] Preset "${presetQuery}" not found.`);
    console.error(
      `[agent-switch] Available presets: ${allPresets.map((p) => `${p.id} ("${p.name}")`).join(', ')}`
    );
    return 1;
  }

  const scanned = await scanWorkspace({ id: 'cli-target', path: targetDir }, fs);
  if (scanned.health === 'missing_path') {
    console.error(`[agent-switch] Directory not found: ${targetDir}`);
    return 1;
  }

  const targetConfig = cloneSwitchConfig(matched.config);
  const plan = computeApplyPlan({
    ...scanned,
    draftConfig: targetConfig,
  });

  const nextSection = renderManagedSection(targetConfig);
  const nextDocs = renderDocFiles(targetConfig);
  const actionable: typeof plan.items = [];
  for (const item of plan.items) {
    if (item.op !== 'UNCHANGED') {
      actionable.push(item);
      continue;
    }
    const existing = await fs.readText(join(targetDir, item.path));
    if (item.path === 'AGENTS.md' || item.path === 'CLAUDE.md') {
      const enabled = item.path === 'AGENTS.md' ? targetConfig.entryAgents : targetConfig.entryClaude;
      const expected = mergeManagedSection(existing, enabled ? nextSection : null);
      if (expected !== existing) {
        actionable.push({ ...item, op: expected === null ? 'DELETE' : 'UPDATE_SECTION' });
      }
    } else {
      const expectedDoc = nextDocs[item.path];
      if (expectedDoc !== undefined && existing !== expectedDoc) {
        actionable.push({ ...item, op: existing === null ? 'CREATE' : 'UPDATE_FILE' });
      }
    }
  }

  if (actionable.length === 0) {
    console.log(`[agent-switch] ${targetDir} — already matches "${matched.name}" (no changes).`);
    return 0;
  }

  console.log(`[agent-switch] Apply Plan ("${matched.name}" -> ${targetDir}):`);
  for (const item of actionable) {
    console.log(`  - [${item.op}] ${item.path}`);
  }

  if (dryRun) {
    console.log('[agent-switch] --dry-run enabled; no files were modified.');
    return 0;
  }

  const result = await executeApplyPlan(
    { id: 'cli-target', path: targetDir },
    cloneSwitchConfig(matched.config),
    scanned.fileHashes,
    fs
  );

  if (result.status === 'applied') {
    console.log(`[agent-switch] Applied (${result.appliedPaths.length} file(s)).`);
    return 0;
  }
  if (result.status === 'stale_disk') {
    console.error(`[agent-switch] Aborted due to external disk conflict: ${result.conflictingPaths.join(', ')}`);
    return 1;
  }
  if (result.status === 'partial_failure') {
    console.error('[agent-switch] Partial write failure:');
    for (const f of result.failed) {
      console.error(`  - ${f.path}: ${f.reason}`);
    }
    return 1;
  }

  console.error('[agent-switch] Aborted due to validation errors.');
  return 1;
}

async function ensureRegisteredOnServer(baseUrl: string, targetDir: string): Promise<string | null> {
  const regRes = await fetch(`${baseUrl}/api/workspaces`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: targetDir }),
  });

  if (regRes.status === 201) {
    const data = (await regRes.json()) as { workspace: { id: string } };
    return data.workspace.id;
  }

  // 409 already registered -> find its id from /api/bootstrap
  const bootRes = await fetch(`${baseUrl}/api/bootstrap`);
  if (!bootRes.ok) return null;
  const boot = (await bootRes.json()) as { workspaces: Array<{ id: string; path: string }> };
  const targetKey = normalizePathKey(targetDir);
  return boot.workspaces.find((w) => normalizePathKey(w.path) === targetKey)?.id ?? null;
}

async function runServe(args: string[]): Promise<number> {
  const targetDir = resolve(getFlagValue(args, '--path') ?? process.cwd());
  const port = Number(getFlagValue(args, '--port') ?? process.env.PORT ?? 4311);
  const noOpen = args.includes('--no-open');
  const baseUrl = `http://127.0.0.1:${port}`;

  // 1. Check if Agent Switch is already running on this port
  let alreadyRunning = false;
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    if (res.ok) {
      const data = (await res.json()) as { service?: string };
      alreadyRunning = data.service === 'agent-switch';
    }
  } catch {
    alreadyRunning = false;
  }

  if (alreadyRunning) {
    const wsId = await ensureRegisteredOnServer(baseUrl, targetDir);
    const url = wsId ? `${baseUrl}/?workspace=${encodeURIComponent(wsId)}` : baseUrl;
    console.log(`[agent-switch] Connected workspace to running server: ${url}`);
    if (!noOpen) openBrowser(url);
    return 0;
  }

  // 2. Start unified single-port server (serves built dist/ + /api/*)
  const running = await startApiServer({
    host: '127.0.0.1',
    port,
    defaultCwd: targetDir,
  });

  const wsId = await ensureRegisteredOnServer(running.url, targetDir);
  const url = wsId ? `${running.url}/?workspace=${encodeURIComponent(wsId)}` : running.url;
  console.log(`[agent-switch] Server running at ${url}`);
  if (!noOpen) openBrowser(url);

  await new Promise<void>((resolveStop) => {
    const shutdown = async () => {
      await running.close();
      resolveStop();
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  });

  return 0;
}

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  printHelp();
  process.exit(0);
}

const subcommand = argv[0];
const exitCode = subcommand === 'apply' ? await runApply(argv.slice(1)) : await runServe(argv);
process.exit(exitCode);

#!/usr/bin/env bun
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
  renderDocFiles,
  renderManagedSection,
  type Preset,
} from '../src/shared/apply-plan';
import { mergeManagedSection } from '../src/shared/managed-section';

function printHelp(): void {
  console.log(`
Agent Switch — 로컬 에이전트 설정 스위치 CLI

사용법:
  agent-switch [--no-open] [--port 4311] [--path <dir>]
    현재 폴더를 Workspace로 자동 등록하고 웹 UI(http://127.0.0.1:4311)를 엽니다.
    이미 서버가 실행 중이면 재사용하고 현재 폴더만 추가합니다.

  agent-switch apply [--preset "내 기본 구성"] [--dry-run] [--path <dir>]
    웹 UI를 열지 않고 프리셋을 현재 폴더에 바로 적용합니다.
    --dry-run   실제 쓰기 없이 Apply Plan 변경 예정 목록만 출력

  agent-switch --help
    이 도움말을 표시합니다.
`);
}

function getFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function openBrowser(url: string): void {
  try {
    if (process.platform === 'win32') {
      Bun.spawn(['cmd', '/c', 'start', '', url], { stdout: 'ignore', stderr: 'ignore' });
    } else if (process.platform === 'darwin') {
      Bun.spawn(['open', url], { stdout: 'ignore', stderr: 'ignore' });
    } else {
      Bun.spawn(['xdg-open', url], { stdout: 'ignore', stderr: 'ignore' });
    }
  } catch {
    // Non-fatal: user can still open the printed URL manually
  }
}

function normalizePathKey(p: string): string {
  return resolve(p).replace(/[\\/]+$/, '').toLowerCase();
}

async function runApply(args: string[]): Promise<number> {
  const targetDir = resolve(getFlagValue(args, '--path') ?? process.cwd());
  const presetQuery = (getFlagValue(args, '--preset') ?? '내 기본 구성').trim();
  const dryRun = args.includes('--dry-run');

  const fs = createNodeFsAdapter();
  const store = createLocalStore(resolveDefaultStatePath(), fs);
  const state = await store.load(targetDir);
  const allPresets: Preset[] = [
    ...BUILTIN_PRESETS.map((p) => ({ ...p, config: cloneSwitchConfig(p.config) })),
    ...state.customPresets,
  ];

  const matched = allPresets.find(
    (p) =>
      p.name.toLowerCase() === presetQuery.toLowerCase() ||
      p.id.toLowerCase() === presetQuery.toLowerCase()
  );

  if (!matched) {
    console.error(`프리셋 "${presetQuery}"을(를) 찾을 수 없습니다.`);
    console.error(`사용 가능한 프리셋: ${allPresets.map((p) => `"${p.name}"`).join(', ')}`);
    return 1;
  }

  const scanned = await scanWorkspace({ id: 'cli-target', path: targetDir }, fs);
  if (scanned.health === 'missing_path') {
    console.error(`경로를 찾을 수 없습니다: ${targetDir}`);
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
    console.log(`[agent-switch] ${targetDir} — 이미 "${matched.name}" 구성과 일치합니다 (변경 없음).`);
    return 0;
  }

  console.log(`[agent-switch] Apply Plan ("${matched.name}" → ${targetDir}):`);
  for (const item of actionable) {
    console.log(`  - [${item.op}] ${item.path}`);
  }

  if (dryRun) {
    console.log('[agent-switch] --dry-run 모드이므로 실제 파일을 수정하지 않았습니다.');
    return 0;
  }

  const result = await executeApplyPlan(
    { id: 'cli-target', path: targetDir },
    cloneSwitchConfig(matched.config),
    scanned.fileHashes,
    fs
  );

  if (result.status === 'applied') {
    console.log(`[agent-switch] 적용 완료 (${result.appliedPaths.length}개 파일).`);
    return 0;
  }
  if (result.status === 'stale_disk') {
    console.error(`[agent-switch] 외부 변경 충돌로 중단됨: ${result.conflictingPaths.join(', ')}`);
    return 1;
  }
  if (result.status === 'partial_failure') {
    console.error('[agent-switch] 일부 파일 적용 실패:');
    for (const f of result.failed) {
      console.error(`  - ${f.path}: ${f.reason}`);
    }
    return 1;
  }

  console.error('[agent-switch] 유효성 오류로 적용이 취소되었습니다.');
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
    console.log(`[agent-switch] 실행 중인 서버에 현재 Workspace를 연결했습니다: ${url}`);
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
  console.log(`[agent-switch] 서버 실행 중: ${url}`);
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

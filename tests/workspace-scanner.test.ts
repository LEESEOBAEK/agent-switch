import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executeApplyPlan } from '../server/executor';
import { createNodeFsAdapter } from '../server/fs-adapter';
import { scanWorkspace } from '../server/scanner';
import { BUILTIN_PRESETS, cloneSwitchConfig } from '../src/shared/apply-plan';

const fs = createNodeFsAdapter();
const tempDirs: string[] = [];

async function makeTempRepo(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'agent-switch-scan-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('WorkspaceScanner (Ticket 12)', () => {
  test('returns missing_path for non-existent directory (EC-3)', async () => {
    const res = await scanWorkspace({ id: 'ws-missing', path: join(tmpdir(), 'definitely-missing-xyz-999') }, fs);
    expect(res.health).toBe('missing_path');
    expect(res.fileHashes).toEqual({});
  });

  test('scans configured single-context local repo cleanly with SHA-256 hashes', async () => {
    const root = await makeTempRepo();
    await fs.writeText(join(root, '.git', 'HEAD'), 'ref: refs/heads/feat/v1\n');
    await fs.writeText(
      join(root, 'AGENTS.md'),
      '# Custom Rules\n\n- Keep clean.\n\n## Agent skills\n\n### Issue tracker\n\nLocal markdown under `.scratch/`.\n\n### Triage labels\n\nDefault five.\n\n### Domain docs\n\nSingle-context layout.\n'
    );
    await fs.writeText(join(root, 'docs/agents/issue-tracker.md'), '# Issue Tracker\n\n- Provider: `local`\n');
    await fs.writeText(join(root, 'docs/agents/triage-labels.md'), '# Triage Labels (default)\n');
    await fs.writeText(join(root, 'docs/agents/domain.md'), '# Domain Docs\n\n- Layout: `single-context`\n');

    const res = await scanWorkspace({ id: 'ws-1', path: root }, fs);
    expect(res.health).toBe('healthy');
    expect(res.branch).toBe('feat/v1');
    expect(res.diskConfig.entryAgents).toBe(true);
    expect(res.diskConfig.entryClaude).toBe(false);
    expect(res.diskConfig.tracker).toBe('local');
    expect(res.diskConfig.triageEnabled).toBe(true);
    expect(res.diskConfig.domainLayout).toBe('single');
    expect(res.userEntryPrefix['AGENTS.md']).toContain('# Custom Rules');
    expect(Object.keys(res.fileHashes)).toContain('AGENTS.md');
    expect(Object.keys(res.fileHashes)).toContain('docs/agents/issue-tracker.md');
  });

  test('scans unconfigured repo with existing user AGENTS.md without Managed Section', async () => {
    const root = await makeTempRepo();
    await fs.writeText(join(root, 'AGENTS.md'), '# Team Notes\n\n- Use bun.\n');

    const res = await scanWorkspace({ id: 'ws-2', path: root }, fs);
    expect(res.health).toBe('healthy');
    expect(res.diskConfig.entryAgents).toBe(false);
    expect(res.userEntryPrefix['AGENTS.md']).toContain('# Team Notes');
    expect(res.fileHashes['AGENTS.md']).toBeDefined();
  });

  test('flags duplicate ## Agent skills Managed Section in both Entry Files as parse_warning (EC-2)', async () => {
    const root = await makeTempRepo();
    await fs.writeText(join(root, 'AGENTS.md'), '## Agent skills\nA\n\n## Agent skills\nB\n');
    await fs.writeText(join(root, 'CLAUDE.md'), '## Agent skills\nC\n\n## Agent skills\nD\n');

    const res = await scanWorkspace({ id: 'ws-3', path: root }, fs);
    expect(res.health).toBe('parse_warning');
    expect(res.parseWarningFiles).toEqual(['AGENTS.md', 'CLAUDE.md']);
  });

  test('round-trips full Matt Pocock single-context templates without false-positive multi-context', async () => {
    const root = await makeTempRepo();
    const before = await scanWorkspace({ id: 'ws-rt', path: root }, fs);
    const defaultCfg = cloneSwitchConfig(BUILTIN_PRESETS[0].config);

    const applied = await executeApplyPlan({ id: 'ws-rt', path: root }, defaultCfg, before.fileHashes, fs);
    expect(applied.status).toBe('applied');

    const issueDoc = await fs.readText(join(root, 'docs/agents/issue-tracker.md'));
    const triageDoc = await fs.readText(join(root, 'docs/agents/triage-labels.md'));
    const domainDoc = await fs.readText(join(root, 'docs/agents/domain.md'));

    expect(issueDoc).toContain('## Wayfinding operations');
    expect(triageDoc).toContain('| Label in mattpocock/skills | Label in our tracker | Meaning |');
    expect(domainDoc).toContain('## Flag ADR conflicts');

    const rescanned = await scanWorkspace({ id: 'ws-rt', path: root }, fs);
    expect(rescanned.diskConfig.tracker).toBe('local');
    expect(rescanned.diskConfig.triageEnabled).toBe(true);
    expect(rescanned.diskConfig.triageMode).toBe('default');
    expect(rescanned.diskConfig.domainLayout).toBe('single');
  });

  test('round-trips custom triage table and multi-context domain layout accurately', async () => {
    const root = await makeTempRepo();
    const before = await scanWorkspace({ id: 'ws-multi', path: root }, fs);
    const monorepoPreset = BUILTIN_PRESETS.find((p) => p.id === 'monorepo-multi')!;
    const customCfg = cloneSwitchConfig(monorepoPreset.config);
    customCfg.triageMode = 'custom';
    customCfg.labels.readyForAgent = 'ai-ready';
    customCfg.contexts = 'packages/core, apps/web';

    const applied = await executeApplyPlan({ id: 'ws-multi', path: root }, customCfg, before.fileHashes, fs);
    expect(applied.status).toBe('applied');

    const rescanned = await scanWorkspace({ id: 'ws-multi', path: root }, fs);
    expect(rescanned.diskConfig.tracker).toBe('github');
    expect(rescanned.diskConfig.prTriage).toBe(true);
    expect(rescanned.diskConfig.triageMode).toBe('custom');
    expect(rescanned.diskConfig.labels.readyForAgent).toBe('ai-ready');
    expect(rescanned.diskConfig.domainLayout).toBe('multi');
    expect(rescanned.diskConfig.contexts).toBe('packages/core, apps/web');
  });
});

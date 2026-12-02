import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executeApplyPlan } from '../server/executor';
import { createNodeFsAdapter, type FsAdapter } from '../server/fs-adapter';
import { scanWorkspace } from '../server/scanner';
import { BUILTIN_PRESETS, cloneSwitchConfig } from '../src/shared/apply-plan';

const nodeFs = createNodeFsAdapter();
const tempDirs: string[] = [];

async function makeTempRepo(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'agent-switch-exec-'));
  tempDirs.push(dir);
  return dir;
}

function createFaultInjectingFs(base: FsAdapter, failSuffix: string): FsAdapter {
  return {
    ...base,
    async writeText(filePath: string, content: string): Promise<void> {
      if (filePath.replace(/\\/g, '/').endsWith(failSuffix)) {
        throw new Error('EACCES: permission denied');
      }
      return base.writeText(filePath, content);
    },
  };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('ApplyExecutor (Ticket 13)', () => {
  test('applies preset non-destructively while preserving user-authored AGENTS.md content', async () => {
    const root = await makeTempRepo();
    await nodeFs.writeText(join(root, 'AGENTS.md'), '# My Custom Rules\n\n- Never delete me.\n');

    const before = await scanWorkspace({ id: 'ws-1', path: root }, nodeFs);
    const target = cloneSwitchConfig(BUILTIN_PRESETS[0].config);
    const result = await executeApplyPlan({ id: 'ws-1', path: root }, target, before.fileHashes, nodeFs);

    expect(result.status).toBe('applied');
    const agentsText = await nodeFs.readText(join(root, 'AGENTS.md'));
    expect(agentsText).toContain('# My Custom Rules');
    expect(agentsText).toContain('- Never delete me.');
    expect(agentsText).toContain('## Agent skills');
    expect(await nodeFs.exists(join(root, 'CLAUDE.md'))).toBe(true);
    expect(await nodeFs.exists(join(root, 'docs/agents/issue-tracker.md'))).toBe(true);
  });

  test('aborts with stale_disk when file changed externally after scan (EC-1)', async () => {
    const root = await makeTempRepo();
    await nodeFs.writeText(join(root, 'AGENTS.md'), '# Original\n');

    const before = await scanWorkspace({ id: 'ws-1', path: root }, nodeFs);
    // Simulate external edit after scan
    await nodeFs.writeText(join(root, 'AGENTS.md'), '# Edited externally by agent\n');

    const target = cloneSwitchConfig(BUILTIN_PRESETS[0].config);
    const result = await executeApplyPlan({ id: 'ws-1', path: root }, target, before.fileHashes, nodeFs);

    expect(result.status).toBe('stale_disk');
    if (result.status === 'stale_disk') {
      expect(result.conflictingPaths).toContain('AGENTS.md');
    }
    expect(await nodeFs.readText(join(root, 'AGENTS.md'))).toBe('# Edited externally by agent\n');
  });

  test('skips LOCKED parse_warning Entry File without overwriting (EC-2)', async () => {
    const root = await makeTempRepo();
    const broken = '## Agent skills\nA\n\n## Agent skills\nB\n';
    await nodeFs.writeText(join(root, 'AGENTS.md'), broken);

    const before = await scanWorkspace({ id: 'ws-1', path: root }, nodeFs);
    expect(before.health).toBe('parse_warning');

    const target = cloneSwitchConfig(BUILTIN_PRESETS[0].config);
    const result = await executeApplyPlan({ id: 'ws-1', path: root }, target, before.fileHashes, nodeFs);

    expect(result.status).toBe('applied');
    // AGENTS.md must remain untouched
    expect(await nodeFs.readText(join(root, 'AGENTS.md'))).toBe(broken);
    // CLAUDE.md can still be created
    expect(await nodeFs.exists(join(root, 'CLAUDE.md'))).toBe(true);
  });

  test('cascade deletes docs/agents/*.md and removes empty dir when both Entry Files OFF (EC-4)', async () => {
    const root = await makeTempRepo();
    await nodeFs.writeText(join(root, 'AGENTS.md'), '# User Header\n');

    const s1 = await scanWorkspace({ id: 'ws-1', path: root }, nodeFs);
    const onConfig = cloneSwitchConfig(BUILTIN_PRESETS[0].config);
    const r1 = await executeApplyPlan({ id: 'ws-1', path: root }, onConfig, s1.fileHashes, nodeFs);
    expect(r1.status).toBe('applied');

    const offConfig = { ...cloneSwitchConfig(onConfig), entryAgents: false, entryClaude: false };
    const r2 = await executeApplyPlan(
      { id: 'ws-1', path: root },
      offConfig,
      r1.status === 'applied' ? r1.workspace.fileHashes : {},
      nodeFs
    );

    expect(r2.status).toBe('applied');
    // AGENTS.md had user content so it stays with Managed Section removed
    expect(await nodeFs.readText(join(root, 'AGENTS.md'))).toBe('# User Header\n');
    // CLAUDE.md had no user content so it is deleted
    expect(await nodeFs.exists(join(root, 'CLAUDE.md'))).toBe(false);
    // docs/agents/ dir is cleaned up
    expect(await nodeFs.exists(join(root, 'docs/agents/issue-tracker.md'))).toBe(false);
    expect(await nodeFs.isDirectory(join(root, 'docs/agents'))).toBe(false);
  });

  test('reports partial_failure and immediately re-scans on write error (EC-7)', async () => {
    const root = await makeTempRepo();
    const before = await scanWorkspace({ id: 'ws-1', path: root }, nodeFs);
    const faultyFs = createFaultInjectingFs(nodeFs, 'docs/agents/domain.md');

    const target = cloneSwitchConfig(BUILTIN_PRESETS[0].config);
    const result = await executeApplyPlan({ id: 'ws-1', path: root }, target, before.fileHashes, faultyFs);

    expect(result.status).toBe('partial_failure');
    if (result.status === 'partial_failure') {
      expect(result.succeeded.length).toBeGreaterThan(0);
      expect(result.failed).toEqual([
        { path: 'docs/agents/domain.md', reason: 'EACCES: permission denied' },
      ]);
      expect(result.workspace.fileHashes['AGENTS.md']).toBeDefined();
      expect(result.workspace.fileHashes['docs/agents/domain.md']).toBeUndefined();
    }
  });

  test('returns validation_error when SwitchConfig has duplicate custom labels (EC-5)', async () => {
    const root = await makeTempRepo();
    const invalid = cloneSwitchConfig(BUILTIN_PRESETS[0].config);
    invalid.triageMode = 'custom';
    invalid.labels.needsInfo = invalid.labels.needsTriage;

    const result = await executeApplyPlan({ id: 'ws-1', path: root }, invalid, {}, nodeFs);
    expect(result.status).toBe('validation_error');
  });

  test('returns partial_failure when Workspace directory is missing (EC-3)', async () => {
    const missing = join(tmpdir(), 'agent-switch-missing-dir-9999');
    const target = cloneSwitchConfig(BUILTIN_PRESETS[0].config);
    const result = await executeApplyPlan({ id: 'ws-missing', path: missing }, target, {}, nodeFs);
    expect(result.status).toBe('partial_failure');
    if (result.status === 'partial_failure') {
      expect(result.workspace.health).toBe('missing_path');
    }
  });

  test('locks both Entry Files simultaneously when both have duplicate Managed Sections (EC-2)', async () => {
    const root = await makeTempRepo();
    const dupA = '## Agent skills\nA1\n\n## Agent skills\nA2\n';
    const dupC = '## Agent skills\nC1\n\n## Agent skills\nC2\n';
    await nodeFs.writeText(join(root, 'AGENTS.md'), dupA);
    await nodeFs.writeText(join(root, 'CLAUDE.md'), dupC);

    const before = await scanWorkspace({ id: 'ws-1', path: root }, nodeFs);
    expect(before.parseWarningFiles).toEqual(['AGENTS.md', 'CLAUDE.md']);

    const target = cloneSwitchConfig(BUILTIN_PRESETS[0].config);
    const result = await executeApplyPlan({ id: 'ws-1', path: root }, target, before.fileHashes, nodeFs);
    expect(result.status).toBe('applied');
    expect(await nodeFs.readText(join(root, 'AGENTS.md'))).toBe(dupA);
    expect(await nodeFs.readText(join(root, 'CLAUDE.md'))).toBe(dupC);
  });
});

import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNodeFsAdapter } from '../server/fs-adapter';
import { startApiServer, type RunningApiServer } from '../server/http';
import { BUILTIN_PRESETS, cloneSwitchConfig } from '../src/shared/apply-plan';

const fs = createNodeFsAdapter();
const tempDirs: string[] = [];
const servers: RunningApiServer[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (servers.length > 0) {
    await servers.pop()!.close();
  }
  while (tempDirs.length > 0) {
    await rm(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('LocalStore & HTTP API Server (Ticket 14)', () => {
  test('bootstraps cwd workspace, supports preset CRUD, built-in protection (403), and apply/stale_disk (409)', async () => {
    const repoDir = await makeTempDir('agent-switch-repo-');
    const dataDir = await makeTempDir('agent-switch-data-');
    const stateFilePath = join(dataDir, 'state.json');

    await fs.writeText(join(repoDir, 'AGENTS.md'), '# Repo Rules\n');

    const srv = await startApiServer({
      port: 0,
      defaultCwd: repoDir,
      stateFilePath,
    });
    servers.push(srv);

    // 1. Bootstrap auto-registers defaultCwd
    const bootRes = await fetch(`${srv.url}/api/bootstrap`);
    expect(bootRes.status).toBe(200);
    const bootData = (await bootRes.json()) as {
      workspaces: Array<{ id: string; path: string; fileHashes: Record<string, string> }>;
      presets: Array<{ id: string; name: string }>;
    };
    expect(bootData.workspaces.length).toBe(1);
    expect(bootData.workspaces[0].path).toBe(repoDir);
    expect(bootData.presets.length).toBe(BUILTIN_PRESETS.length);

    const wsId = bootData.workspaces[0].id;

    // 2. Duplicate workspace registration -> 409 (including forward/backslash slash variants)
    const dupWsRes = await fetch(`${srv.url}/api/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: repoDir.replace(/\\/g, '/') }),
    });
    expect(dupWsRes.status).toBe(409);

    // 2b. Removing the last workspace -> 400
    const delLastRes = await fetch(`${srv.url}/api/workspaces/${wsId}`, { method: 'DELETE' });
    expect(delLastRes.status).toBe(400);

    // 2c. Register second workspace, rescan, relocate, then remove it
    const secondRepo = await makeTempDir('agent-switch-repo2-');
    const reg2Res = await fetch(`${srv.url}/api/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: secondRepo }),
    });
    expect(reg2Res.status).toBe(201);
    const { workspace: ws2 } = (await reg2Res.json()) as { workspace: { id: string } };

    const rescanRes = await fetch(`${srv.url}/api/workspaces/${ws2.id}/rescan`, { method: 'POST' });
    expect(rescanRes.status).toBe(200);

    const thirdRepo = await makeTempDir('agent-switch-repo3-');
    const relocateRes = await fetch(`${srv.url}/api/workspaces/${ws2.id}/path`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: thirdRepo }),
    });
    expect(relocateRes.status).toBe(200);

    const del2Res = await fetch(`${srv.url}/api/workspaces/${ws2.id}`, { method: 'DELETE' });
    expect(del2Res.status).toBe(200);

    // 3. Built-in preset delete -> 403 (EC-8)
    const delBuiltinRes = await fetch(`${srv.url}/api/presets/local-default`, { method: 'DELETE' });
    expect(delBuiltinRes.status).toBe(403);

    // 4. Create, duplicate -> 409, and delete custom preset
    const createPresetRes = await fetch(`${srv.url}/api/presets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '팀 커스텀', config: cloneSwitchConfig(BUILTIN_PRESETS[0].config) }),
    });
    expect(createPresetRes.status).toBe(201);
    const { preset } = (await createPresetRes.json()) as { preset: { id: string } };

    const dupPresetRes = await fetch(`${srv.url}/api/presets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '팀 커스텀', config: cloneSwitchConfig(BUILTIN_PRESETS[0].config) }),
    });
    expect(dupPresetRes.status).toBe(409);

    const delCustomRes = await fetch(`${srv.url}/api/presets/${preset.id}`, { method: 'DELETE' });
    expect(delCustomRes.status).toBe(200);

    // 5a. Validation error on /apply -> 400
    const badCfg = cloneSwitchConfig(BUILTIN_PRESETS[0].config);
    badCfg.domainLayout = 'multi';
    badCfg.contexts = '   ';
    const badApplyRes = await fetch(`${srv.url}/api/workspaces/${wsId}/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config: badCfg, expectedHashes: bootData.workspaces[0].fileHashes }),
    });
    expect(badApplyRes.status).toBe(400);

    // 5. Apply succeeds and updates real disk file
    const applyRes = await fetch(`${srv.url}/api/workspaces/${wsId}/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        config: cloneSwitchConfig(BUILTIN_PRESETS[0].config),
        expectedHashes: bootData.workspaces[0].fileHashes,
      }),
    });
    expect(applyRes.status).toBe(200);
    const applyData = (await applyRes.json()) as { status: string; workspace: { fileHashes: Record<string, string> } };
    expect(applyData.status).toBe('applied');
    expect(await fs.readText(join(repoDir, 'AGENTS.md'))).toContain('## Agent skills');

    // 6. External disk modification causes 409 stale_disk on next apply
    await fs.writeText(join(repoDir, 'AGENTS.md'), '# Modified externally\n');
    const staleRes = await fetch(`${srv.url}/api/workspaces/${wsId}/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        config: { ...cloneSwitchConfig(BUILTIN_PRESETS[0].config), entryClaude: false },
        expectedHashes: applyData.workspace.fileHashes,
      }),
    });
    expect(staleRes.status).toBe(409);
    const staleData = (await staleRes.json()) as { status: string };
    expect(staleData.status).toBe('stale_disk');

    // 7. Health endpoint
    const healthRes = await fetch(`${srv.url}/api/health`);
    expect(healthRes.status).toBe(200);
    const healthData = (await healthRes.json()) as { ok: boolean; service: string };
    expect(healthData.ok).toBe(true);
    expect(healthData.service).toBe('agent-switch');

    // 8. Prune-missing removes deleted/non-existent workspaces while keeping valid ones
    const missingPath = join(tmpdir(), 'agent-switch-pruned-missing-xyz');
    const regMissingRes = await fetch(`${srv.url}/api/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: missingPath }),
    });
    expect(regMissingRes.status).toBe(201);

    const pruneRes = await fetch(`${srv.url}/api/workspaces/prune-missing`, { method: 'POST' });
    expect(pruneRes.status).toBe(200);
    const pruneData = (await pruneRes.json()) as {
      removedIds: string[];
      workspaces: Array<{ id: string }>;
    };
    expect(pruneData.removedIds.length).toBe(1);
    expect(pruneData.workspaces.length).toBe(1);
    expect(pruneData.workspaces[0].id).toBe(wsId);
  });
});

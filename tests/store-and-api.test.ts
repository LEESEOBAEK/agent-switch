import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, rename, rm } from 'node:fs/promises';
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

  test('supports inline rename, sync with user-alias protection, and auto-relocate on gitRemote match', async () => {
    const parentDir = await makeTempDir('agent-switch-sync-parent-');
    const dataDir = await makeTempDir('agent-switch-sync-data-');
    const stateFilePath = join(dataDir, 'state.json');

    const repoA = join(parentDir, 'ux_ui');
    const repoB = join(parentDir, 'other_proj');
    await fs.writeText(
      join(repoA, '.git', 'config'),
      '[remote "origin"]\n\turl = https://github.com/LEESEOBAEK/agent-switch.git\n'
    );
    await fs.writeText(join(repoB, 'AGENTS.md'), '# Repo B\n');

    const srv = await startApiServer({
      port: 0,
      defaultCwd: repoA,
      stateFilePath,
    });
    servers.push(srv);

    // 1. Bootstrap discovers gitRemote
    const bootRes = await fetch(`${srv.url}/api/bootstrap`);
    const boot = (await bootRes.json()) as {
      workspaces: Array<{ id: string; name: string; gitRemote?: string }>;
    };
    const wsId = boot.workspaces[0].id;
    expect(boot.workspaces[0].gitRemote).toBe('github.com/leeseobaek/agent-switch');

    // 2. Sync updates existing workspace name without importing repoB by default
    const syncRes1 = await fetch(`${srv.url}/api/workspaces/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projects: [
          { externalId: 't3-proj-1', path: repoA, name: 'Agent Switch v1' },
          { externalId: 't3-proj-2', path: repoB, name: 'Other Project' },
        ],
        importNew: false,
      }),
    });
    expect(syncRes1.status).toBe(200);
    const syncData1 = (await syncRes1.json()) as {
      updatedIds: string[];
      importedIds: string[];
      workspaces: Array<{ id: string; name: string; displayNameSource?: string }>;
    };
    expect(syncData1.updatedIds).toEqual([wsId]);
    expect(syncData1.importedIds).toEqual([]);
    expect(syncData1.workspaces.length).toBe(1);
    expect(syncData1.workspaces[0].name).toBe('Agent Switch v1');
    expect(syncData1.workspaces[0].displayNameSource).toBe('sync');

    // 3. User renames via PATCH /name -> protected from subsequent sync overwrites
    const renameRes = await fetch(`${srv.url}/api/workspaces/${wsId}/name`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'My Custom Alias' }),
    });
    expect(renameRes.status).toBe(200);
    const renamed = (await renameRes.json()) as {
      workspace: { name: string; displayNameSource?: string };
    };
    expect(renamed.workspace.name).toBe('My Custom Alias');
    expect(renamed.workspace.displayNameSource).toBe('user');

    const syncRes2 = await fetch(`${srv.url}/api/workspaces/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projects: [
          { externalId: 't3-proj-1', path: repoA, name: 'Agent Switch v2' },
          { externalId: 't3-proj-2', path: repoB, name: 'Other Project' },
        ],
        importNew: true,
      }),
    });
    expect(syncRes2.status).toBe(200);
    const syncData2 = (await syncRes2.json()) as {
      importedIds: string[];
      workspaces: Array<{ id: string; name: string }>;
    };
    expect(syncData2.importedIds.length).toBe(1);
    expect(syncData2.workspaces.find((w) => w.id === wsId)?.name).toBe('My Custom Alias');
    expect(syncData2.workspaces.some((w) => w.name === 'Other Project')).toBe(true);

    // 4. Resetting displayName allows folder fallback & future sync
    const resetRes = await fetch(`${srv.url}/api/workspaces/${wsId}/name`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: null }),
    });
    expect(resetRes.status).toBe(200);
    const resetData = (await resetRes.json()) as {
      workspace: { name: string; displayName?: string };
    };
    expect(resetData.workspace.name).toBe('ux_ui');
    expect(resetData.workspace.displayName).toBeUndefined();

    // 5. Renaming repoA on disk and registering new path auto-relocates existing missing_path record
    const repoARenamed = join(parentDir, 'agent-switch-renamed');
    await rename(repoA, repoARenamed);

    const regMovedRes = await fetch(`${srv.url}/api/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: repoARenamed }),
    });
    expect(regMovedRes.status).toBe(200);
    const regMovedData = (await regMovedRes.json()) as {
      relocated: boolean;
      workspace: { id: string; path: string; health: string };
    };
    expect(regMovedData.relocated).toBe(true);
    expect(regMovedData.workspace.id).toBe(wsId);
    expect(regMovedData.workspace.path).toBe(repoARenamed);
    expect(regMovedData.workspace.health).toBe('healthy');
  });
});

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUILTIN_PRESETS,
  cloneSwitchConfig,
  type Preset,
  type SwitchConfig,
} from '../src/shared/apply-plan';
import { executeApplyPlan } from './executor';
import { createNodeFsAdapter, type FsAdapter } from './fs-adapter';
import { scanWorkspace } from './scanner';
import { createLocalStore, resolveDefaultStatePath } from './store';

export interface ApiServerOptions {
  port?: number;
  host?: string;
  defaultCwd?: string;
  stateFilePath?: string;
  staticDir?: string;
  fs?: FsAdapter;
}

const DEFAULT_STATIC_DIR = resolve(fileURLToPath(new URL('../dist', import.meta.url)));

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

async function tryServeStatic(
  staticDir: string,
  pathname: string,
  res: ServerResponse
): Promise<boolean> {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const candidate = resolve(staticDir, `.${safePath}`);
  if (!candidate.startsWith(resolve(staticDir))) {
    return false;
  }

  try {
    const buf = await readFile(candidate);
    const mime = MIME_TYPES[extname(candidate).toLowerCase()] ?? 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime, 'Content-Length': buf.byteLength });
    res.end(buf);
    return true;
  } catch {
    // SPA fallback to index.html for non-asset routes
    if (!extname(safePath)) {
      try {
        const indexBuf = await readFile(join(staticDir, 'index.html'));
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': indexBuf.byteLength,
        });
        res.end(indexBuf);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

export interface RunningApiServer {
  server: Server;
  url: string;
  port: number;
  close(): Promise<void>;
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  return JSON.parse(text) as Record<string, unknown>;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function normalizePathKey(p: string): string {
  return resolve(p.trim()).replace(/[\\/]+$/, '').toLowerCase();
}

export async function startApiServer(options: ApiServerOptions = {}): Promise<RunningApiServer> {
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 4311;
  const defaultCwd = options.defaultCwd ?? process.cwd();
  const staticDir = options.staticDir ?? DEFAULT_STATIC_DIR;
  const fs = options.fs ?? createNodeFsAdapter();
  const store = createLocalStore(options.stateFilePath ?? resolveDefaultStatePath(), fs);

  const server = createServer(async (req, res) => {
    try {
      const method = req.method ?? 'GET';
      const url = new URL(req.url ?? '/', `http://${host}:${port}`);
      const pathname = url.pathname;

      // GET /api/health
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, service: 'agent-switch', version: '0.1.0' });
      }

      // GET /api/bootstrap
      if (method === 'GET' && pathname === '/api/bootstrap') {
        const state = await store.load(defaultCwd);
        const workspaces = await Promise.all(
          state.workspaces.map((entry) => scanWorkspace(entry, fs))
        );
        const presets: Preset[] = [
          ...BUILTIN_PRESETS.map((p) => ({ ...p, config: cloneSwitchConfig(p.config) })),
          ...state.customPresets,
        ];
        return sendJson(res, 200, { workspaces, presets });
      }

      // POST /api/workspaces
      if (method === 'POST' && pathname === '/api/workspaces') {
        const body = await readJsonBody(req);
        const rawPath = typeof body.path === 'string' ? body.path.trim() : '';
        if (!rawPath) {
          return sendJson(res, 400, { error: 'Workspace path is required' });
        }

        const state = await store.load(defaultCwd);
        if (state.workspaces.some((w) => normalizePathKey(w.path) === normalizePathKey(rawPath))) {
          return sendJson(res, 409, { error: 'Workspace path is already registered' });
        }

        const entry = { id: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, path: rawPath };
        state.workspaces.push(entry);
        await store.save(state);
        const workspace = await scanWorkspace(entry, fs);
        return sendJson(res, 201, { workspace });
      }

      // POST /api/workspaces/prune-missing
      if (method === 'POST' && pathname === '/api/workspaces/prune-missing') {
        const state = await store.load(defaultCwd);
        const scanned = await Promise.all(state.workspaces.map((entry) => scanWorkspace(entry, fs)));
        const validIds = new Set(
          scanned.filter((w) => w.health !== 'missing_path').map((w) => w.id)
        );
        // Keep at least one workspace if every entry is missing
        const keptRecords =
          validIds.size > 0
            ? state.workspaces.filter((w) => validIds.has(w.id))
            : state.workspaces.slice(0, 1);
        const keptSet = new Set(keptRecords.map((w) => w.id));
        const removedIds = state.workspaces.filter((w) => !keptSet.has(w.id)).map((w) => w.id);

        if (removedIds.length > 0) {
          state.workspaces = keptRecords;
          await store.save(state);
        }

        const workspaces = scanned.filter((w) => keptSet.has(w.id));
        return sendJson(res, 200, { removedIds, workspaces });
      }

      // /api/workspaces/:id/*
      const wsMatch = pathname.match(/^\/api\/workspaces\/([^/]+)(?:\/(rescan|path|apply))?$/);
      if (wsMatch) {
        const wsId = decodeURIComponent(wsMatch[1]);
        const action = wsMatch[2];
        const state = await store.load(defaultCwd);
        const idx = state.workspaces.findIndex((w) => w.id === wsId);
        if (idx === -1) {
          return sendJson(res, 404, { error: 'Workspace not found' });
        }

        // POST /api/workspaces/:id/rescan
        if (method === 'POST' && action === 'rescan') {
          const workspace = await scanWorkspace(state.workspaces[idx], fs);
          return sendJson(res, 200, { workspace });
        }

        // PATCH /api/workspaces/:id/path
        if (method === 'PATCH' && action === 'path') {
          const body = await readJsonBody(req);
          const nextPath = typeof body.path === 'string' ? body.path.trim() : '';
          if (!nextPath) {
            return sendJson(res, 400, { error: 'Workspace path is required' });
          }
          if (
            state.workspaces.some(
              (w) => w.id !== wsId && normalizePathKey(w.path) === normalizePathKey(nextPath)
            )
          ) {
            return sendJson(res, 409, { error: 'Workspace path is already registered' });
          }
          state.workspaces[idx] = { ...state.workspaces[idx], path: nextPath };
          await store.save(state);
          const workspace = await scanWorkspace(state.workspaces[idx], fs);
          return sendJson(res, 200, { workspace });
        }

        // POST /api/workspaces/:id/apply
        if (method === 'POST' && action === 'apply') {
          const body = await readJsonBody(req);
          const config = body.config as SwitchConfig | undefined;
          const expectedHashes = (body.expectedHashes as Record<string, string> | undefined) ?? {};
          if (!config) {
            return sendJson(res, 400, { error: 'SwitchConfig is required' });
          }

          const result = await executeApplyPlan(state.workspaces[idx], config, expectedHashes, fs);
          if (result.status === 'validation_error') {
            return sendJson(res, 400, result);
          }
          if (result.status === 'stale_disk') {
            return sendJson(res, 409, result);
          }
          return sendJson(res, 200, result);
        }

        // DELETE /api/workspaces/:id
        if (method === 'DELETE' && !action) {
          if (state.workspaces.length <= 1) {
            return sendJson(res, 400, { error: 'Cannot remove the last workspace' });
          }
          state.workspaces.splice(idx, 1);
          await store.save(state);
          return sendJson(res, 200, { removedId: wsId });
        }
      }

      // POST /api/presets
      if (method === 'POST' && pathname === '/api/presets') {
        const body = await readJsonBody(req);
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const config = body.config as SwitchConfig | undefined;
        if (!name || !config) {
          return sendJson(res, 400, { error: 'Preset name and config are required' });
        }

        const state = await store.load(defaultCwd);
        const allNames = [
          ...BUILTIN_PRESETS.map((p) => p.name.toLowerCase()),
          ...state.customPresets.map((p) => p.name.toLowerCase()),
        ];
        if (allNames.includes(name.toLowerCase())) {
          return sendJson(res, 409, { error: 'Preset name already exists' });
        }

        const preset: Preset = {
          id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name,
          description: `${config.tracker} · ${config.triageEnabled ? config.triageMode : 'no-triage'} · ${config.domainLayout}`,
          config: cloneSwitchConfig(config),
        };
        state.customPresets.push(preset);
        await store.save(state);
        return sendJson(res, 201, { preset });
      }

      // DELETE /api/presets/:id
      const presetMatch = pathname.match(/^\/api\/presets\/([^/]+)$/);
      if (method === 'DELETE' && presetMatch) {
        const presetId = decodeURIComponent(presetMatch[1]);
        if (BUILTIN_PRESETS.some((p) => p.id === presetId)) {
          return sendJson(res, 403, { error: 'Built-in presets cannot be deleted' });
        }
        const state = await store.load(defaultCwd);
        const idx = state.customPresets.findIndex((p) => p.id === presetId);
        if (idx === -1) {
          return sendJson(res, 404, { error: 'Preset not found' });
        }
        state.customPresets.splice(idx, 1);
        await store.save(state);
        return sendJson(res, 200, { removedId: presetId });
      }

      // Serve built static web UI for non-API GET requests
      if (method === 'GET' && !pathname.startsWith('/api/')) {
        const served = await tryServeStatic(staticDir, pathname, res);
        if (served) return;
      }

      return sendJson(res, 404, { error: 'Not found' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Internal server error';
      return sendJson(res, 500, { error: message });
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(port, host, () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;

  return {
    server,
    port: actualPort,
    url: `http://${host}:${actualPort}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

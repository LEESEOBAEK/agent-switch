import { homedir } from 'node:os';
import { join } from 'node:path';
import type { DisplayNameSource, Preset } from '../src/shared/apply-plan';
import type { FsAdapter } from './fs-adapter';

export interface WorkspaceRecord {
  id: string;
  path: string;
  displayName?: string;
  displayNameSource?: DisplayNameSource;
  externalId?: string;
  gitRemote?: string;
}

export interface PersistedState {
  workspaces: WorkspaceRecord[];
  customPresets: Preset[];
}

export interface LocalStore {
  load(defaultCwd: string): Promise<PersistedState>;
  save(state: PersistedState): Promise<void>;
}

export function resolveDefaultStatePath(): string {
  const baseDir = process.env.AGENT_SWITCH_DATA_DIR || join(homedir(), '.agent-switch');
  return join(baseDir, 'state.json');
}

export function createLocalStore(stateFilePath: string, fs: FsAdapter): LocalStore {
  return {
    async load(defaultCwd: string): Promise<PersistedState> {
      const raw = await fs.readText(stateFilePath);
      if (raw !== null) {
        try {
          const parsed = JSON.parse(raw) as Partial<PersistedState>;
          const workspaces = Array.isArray(parsed.workspaces) ? parsed.workspaces : [];
          const customPresets = Array.isArray(parsed.customPresets) ? parsed.customPresets : [];
          if (workspaces.length > 0) {
            return { workspaces, customPresets };
          }
        } catch {
          // Fall through to seed default state if corrupted
        }
      }

      const initial: PersistedState = {
        workspaces: [{ id: 'ws-cwd', path: defaultCwd }],
        customPresets: [],
      };
      await fs.writeText(stateFilePath, JSON.stringify(initial, null, 2) + '\n');
      return initial;
    },

    async save(state: PersistedState): Promise<void> {
      await fs.writeText(stateFilePath, JSON.stringify(state, null, 2) + '\n');
    },
  };
}

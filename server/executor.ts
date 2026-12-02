import { join } from 'node:path';
import {
  computeApplyPlan,
  MANAGED_DOC_PATHS,
  renderDocFiles,
  renderManagedSection,
  validateSwitchConfig,
  type EntryFileName,
  type SwitchConfig,
  type ValidationErrors,
  type Workspace,
} from '../src/shared/apply-plan';
import { mergeManagedSection } from '../src/shared/managed-section';
import type { FsAdapter } from './fs-adapter';
import { scanWorkspace, type ScannedWorkspace } from './scanner';

export type ApplyExecutionResult =
  | { status: 'applied'; appliedPaths: string[]; workspace: ScannedWorkspace }
  | { status: 'stale_disk'; conflictingPaths: string[]; workspace: ScannedWorkspace }
  | { status: 'validation_error'; errors: ValidationErrors }
  | {
      status: 'partial_failure';
      succeeded: string[];
      failed: Array<{ path: string; reason: string }>;
      workspace: ScannedWorkspace;
    };

const ALL_MANAGED_PATHS: string[] = ['AGENTS.md', 'CLAUDE.md', ...MANAGED_DOC_PATHS];

function findHashConflicts(
  expected: Record<string, string>,
  actual: Record<string, string>
): string[] {
  const conflicts: string[] = [];
  for (const relPath of ALL_MANAGED_PATHS) {
    if ((expected[relPath] ?? null) !== (actual[relPath] ?? null)) {
      conflicts.push(relPath);
    }
  }
  return conflicts;
}

export async function executeApplyPlan(
  entry: { id: string; path: string },
  targetConfig: SwitchConfig,
  expectedHashes: Record<string, string>,
  fs: FsAdapter
): Promise<ApplyExecutionResult> {
  // 1. Validate Switch Config (EC-5, EC-6)
  const errors = validateSwitchConfig(targetConfig);
  if (errors.hasErrors) {
    return { status: 'validation_error', errors };
  }

  // 2. Re-scan current disk snapshot
  const current = await scanWorkspace(entry, fs);
  if (current.health === 'missing_path') {
    return {
      status: 'partial_failure',
      succeeded: [],
      failed: [{ path: entry.path, reason: 'Workspace directory does not exist' }],
      workspace: current,
    };
  }

  // 3. Pre-write SHA-256 Stale Disk check (EC-1)
  const conflictingPaths = findHashConflicts(expectedHashes, current.fileHashes);
  if (conflictingPaths.length > 0) {
    return {
      status: 'stale_disk',
      conflictingPaths,
      workspace: {
        ...current,
        health: 'stale_disk',
      },
    };
  }

  // 4. Compute Apply Plan & also detect template drift against actual disk content
  const wsForPlan: Workspace = {
    ...current,
    draftConfig: targetConfig,
  };
  const plan = computeApplyPlan(wsForPlan);
  const nextSection = renderManagedSection(targetConfig);
  const nextDocs = renderDocFiles(targetConfig);

  const actionable: typeof plan.items = [];
  for (const item of plan.items) {
    if (item.op === 'LOCKED') continue;
    if (item.op !== 'UNCHANGED') {
      actionable.push(item);
      continue;
    }
    // Check if an existing on-disk file drifted from the latest template (e.g. stub upgrade)
    const absPath = join(entry.path, item.path);
    const existing = await fs.readText(absPath);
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
    return { status: 'applied', appliedPaths: [], workspace: current };
  }

  const succeeded: string[] = [];
  const failed: Array<{ path: string; reason: string }> = [];

  // 5. Execute each actionable operation
  for (const item of actionable) {
    const absPath = join(entry.path, item.path);
    try {
      if (item.path === 'AGENTS.md' || item.path === 'CLAUDE.md') {
        const entryFile = item.path as EntryFileName;
        const enabled = entryFile === 'AGENTS.md' ? targetConfig.entryAgents : targetConfig.entryClaude;
        const existing = await fs.readText(absPath);
        const merged = mergeManagedSection(existing, enabled ? nextSection : null);
        if (merged === null) {
          await fs.removeFile(absPath);
        } else {
          await fs.writeText(absPath, merged);
        }
      } else if (item.op === 'DELETE') {
        await fs.removeFile(absPath);
      } else {
        const content = nextDocs[item.path];
        if (content !== undefined) {
          await fs.writeText(absPath, content);
        }
      }
      succeeded.push(item.path);
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : String(err);
      failed.push({ path: item.path, reason });
    }
  }

  // 6. Clean up empty docs/agents directory after cascade delete (EC-4)
  await fs.removeDirIfEmpty(join(entry.path, 'docs', 'agents'));

  // 7. Always re-scan authoritative disk state (EC-7)
  const refreshed = await scanWorkspace(entry, fs);

  if (failed.length > 0) {
    return {
      status: 'partial_failure',
      succeeded,
      failed,
      workspace: refreshed,
    };
  }

  return {
    status: 'applied',
    appliedPaths: succeeded,
    workspace: refreshed,
  };
}

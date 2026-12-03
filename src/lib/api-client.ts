import {
  cloneSwitchConfig,
  type PartialFailureReport,
  type Preset,
  type SwitchConfig,
  type ValidationErrors,
  type Workspace,
} from '../shared/apply-plan';

export interface ScannedWorkspaceDto {
  id: string;
  name: string;
  displayName?: Workspace['displayName'];
  displayNameSource?: Workspace['displayNameSource'];
  externalId?: string;
  gitRemote?: string;
  relocationCandidates?: Workspace['relocationCandidates'];
  path: string;
  branch: string;
  health: Workspace['health'];
  parseWarningFiles?: Workspace['parseWarningFiles'];
  userEntryPrefix: Workspace['userEntryPrefix'];
  diskConfig: SwitchConfig;
  fileHashes: Record<string, string>;
}

export function hydrateWorkspace(dto: ScannedWorkspaceDto, preserveDraft?: SwitchConfig): Workspace {
  return {
    id: dto.id,
    name: dto.name,
    displayName: dto.displayName,
    displayNameSource: dto.displayNameSource,
    externalId: dto.externalId,
    gitRemote: dto.gitRemote,
    relocationCandidates: dto.relocationCandidates,
    path: dto.path,
    branch: dto.branch,
    health: dto.health,
    parseWarningFiles: dto.parseWarningFiles,
    userEntryPrefix: dto.userEntryPrefix,
    diskConfig: cloneSwitchConfig(dto.diskConfig),
    draftConfig: preserveDraft ? cloneSwitchConfig(preserveDraft) : cloneSwitchConfig(dto.diskConfig),
    fileHashes: dto.fileHashes,
    lastFailureReport: null,
  };
}

export type ApplyApiResponse =
  | { status: 'applied'; appliedPaths: string[]; workspace: ScannedWorkspaceDto }
  | { status: 'stale_disk'; conflictingPaths: string[]; workspace: ScannedWorkspaceDto }
  | { status: 'validation_error'; errors: ValidationErrors }
  | ({ status: 'partial_failure'; workspace: ScannedWorkspaceDto } & PartialFailureReport);

async function parseJson<T>(res: Response, allowedErrorStatuses: number[] = []): Promise<T> {
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok && !allowedErrorStatuses.includes(res.status)) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

export async function fetchBootstrap(): Promise<{
  workspaces: Workspace[];
  presets: Preset[];
}> {
  const res = await fetch('/api/bootstrap');
  const data = await parseJson<{ workspaces: ScannedWorkspaceDto[]; presets: Preset[] }>(res);
  return {
    workspaces: data.workspaces.map((w) => hydrateWorkspace(w)),
    presets: data.presets,
  };
}

export async function apiRegisterWorkspace(
  path: string
): Promise<{ workspace: Workspace; relocated: boolean }> {
  const res = await fetch('/api/workspaces', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path }),
  });
  const data = await parseJson<{ workspace: ScannedWorkspaceDto; relocated?: boolean }>(res);
  return {
    workspace: hydrateWorkspace(data.workspace),
    relocated: Boolean(data.relocated),
  };
}

export async function apiRenameWorkspace(
  id: string,
  displayName: string | null
): Promise<Workspace> {
  const res = await fetch(`/api/workspaces/${encodeURIComponent(id)}/name`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName }),
  });
  const data = await parseJson<{ workspace: ScannedWorkspaceDto }>(res);
  return hydrateWorkspace(data.workspace);
}

export async function apiRescanWorkspace(
  id: string,
  preserveDraft?: SwitchConfig
): Promise<Workspace> {
  const res = await fetch(`/api/workspaces/${encodeURIComponent(id)}/rescan`, {
    method: 'POST',
  });
  const data = await parseJson<{ workspace: ScannedWorkspaceDto }>(res);
  return hydrateWorkspace(data.workspace, preserveDraft);
}

export async function apiRelocateWorkspace(id: string, path: string): Promise<Workspace> {
  const res = await fetch(`/api/workspaces/${encodeURIComponent(id)}/path`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path }),
  });
  const data = await parseJson<{ workspace: ScannedWorkspaceDto }>(res);
  return hydrateWorkspace(data.workspace);
}

export async function apiRemoveWorkspace(id: string): Promise<void> {
  const res = await fetch(`/api/workspaces/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  await parseJson<{ removedId: string }>(res);
}

export async function apiPruneMissingWorkspaces(): Promise<{
  removedIds: string[];
  workspaces: Workspace[];
}> {
  const res = await fetch('/api/workspaces/prune-missing', {
    method: 'POST',
  });
  const data = await parseJson<{ removedIds: string[]; workspaces: ScannedWorkspaceDto[] }>(res);
  return {
    removedIds: data.removedIds,
    workspaces: data.workspaces.map((w) => hydrateWorkspace(w)),
  };
}

export async function apiApplyWorkspacePlan(
  id: string,
  config: SwitchConfig,
  expectedHashes: Record<string, string>
): Promise<ApplyApiResponse> {
  const res = await fetch(`/api/workspaces/${encodeURIComponent(id)}/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ config, expectedHashes }),
  });
  return parseJson<ApplyApiResponse>(res, [400, 409]);
}

export async function apiCreatePreset(name: string, config: SwitchConfig): Promise<Preset> {
  const res = await fetch('/api/presets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, config }),
  });
  const data = await parseJson<{ preset: Preset }>(res);
  return data.preset;
}

export async function apiDeletePreset(id: string): Promise<void> {
  const res = await fetch(`/api/presets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  await parseJson<{ removedId: string }>(res);
}

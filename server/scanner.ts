import { basename, dirname, join, resolve } from 'node:path';
import {
  DEFAULT_TRIAGE_LABELS,
  MANAGED_DOC_PATHS,
  TRIAGE_LABEL_META,
  type DisplayNameSource,
  type DomainLayout,
  type EntryFileName,
  type IssueTrackerKind,
  type RelocationCandidate,
  type SwitchConfig,
  type TriageLabelsMap,
  type WorkspaceHealth,
} from '../src/shared/apply-plan';
import { parseManagedSection } from '../src/shared/managed-section';
import type { FsAdapter } from './fs-adapter';
import type { WorkspaceRecord } from './store';

export interface ScannedWorkspace {
  id: string;
  name: string;
  displayName?: string;
  displayNameSource?: DisplayNameSource;
  externalId?: string;
  gitRemote?: string;
  relocationCandidates?: RelocationCandidate[];
  path: string;
  branch: string;
  health: WorkspaceHealth;
  parseWarningFiles?: EntryFileName[];
  userEntryPrefix: Record<EntryFileName, string>;
  diskConfig: SwitchConfig;
  fileHashes: Record<string, string>;
}

export interface ScanWorkspaceOptions {
  registeredPaths?: Set<string>;
}

const ENTRY_FILES: EntryFileName[] = ['AGENTS.md', 'CLAUDE.md'];

function inferTrackerFromText(text: string): { tracker: IssueTrackerKind; prTriage: boolean } {
  const lower = text.toLowerCase();
  if (
    lower.includes('# issue tracker: github') ||
    lower.includes('provider: `github`') ||
    lower.includes('github issues')
  ) {
    const prTriage =
      lower.includes('prs as a request surface: yes') ||
      lower.includes('pr/mr triage surface: `enabled`') ||
      lower.includes('pr triage surface enabled');
    return { tracker: 'github', prTriage };
  }
  if (
    lower.includes('# issue tracker: gitlab') ||
    lower.includes('provider: `gitlab`') ||
    lower.includes('gitlab issues')
  ) {
    const prTriage =
      lower.includes('mrs as a request surface: yes') ||
      lower.includes('pr/mr triage surface: `enabled`') ||
      lower.includes('mr triage surface enabled');
    return { tracker: 'gitlab', prTriage };
  }
  if (
    lower.includes('# issue tracker: external') ||
    lower.includes('provider: `other`') ||
    lower.includes('external issue tracker')
  ) {
    return { tracker: 'other', prTriage: false };
  }
  return { tracker: 'local', prTriage: false };
}

function inferTriageLabels(triageDoc: string | null, managedSectionText: string): {
  triageEnabled: boolean;
  triageMode: 'default' | 'custom';
  labels: TriageLabelsMap;
} {
  const labels: TriageLabelsMap = { ...DEFAULT_TRIAGE_LABELS };
  const hasDoc = triageDoc !== null;
  const hasSectionRef = managedSectionText.toLowerCase().includes('### triage labels');

  if (!hasDoc && !hasSectionRef) {
    return { triageEnabled: false, triageMode: 'default', labels };
  }

  let isCustom = false;
  if (triageDoc) {
    if (triageDoc.toLowerCase().includes('(custom)')) {
      isCustom = true;
    }
    for (const meta of TRIAGE_LABEL_META) {
      // Match Markdown table row: | `needs-triage` | `custom-label` |
      const tableRe = new RegExp(`\\|\\s*\`${meta.canonical}\`\\s*\\|\\s*\`([^\`]+)\`\\s*\\|`);
      // Fallback legacy bullet format: `needs-triage` → `custom-label`
      const arrowRe = new RegExp(`\`${meta.canonical}\`\\s*→\\s*\`([^\`]+)\``);
      const match = triageDoc.match(tableRe) ?? triageDoc.match(arrowRe);
      if (match && match[1]) {
        labels[meta.key] = match[1].trim();
        if (labels[meta.key] !== meta.canonical) {
          isCustom = true;
        }
      }
    }
  } else if (managedSectionText.toLowerCase().includes('custom triage label')) {
    isCustom = true;
  }

  return {
    triageEnabled: true,
    triageMode: isCustom ? 'custom' : 'default',
    labels,
  };
}

function inferDomainLayout(domainDoc: string | null, managedSectionText: string): {
  domainLayout: DomainLayout;
  contexts: string;
} {
  const docLower = (domainDoc ?? '').toLowerCase();
  const secLower = managedSectionText.toLowerCase();

  const explicitlySingle =
    docLower.includes('layout: `single-context`') || secLower.includes('single-context layout');
  const explicitlyMulti =
    docLower.includes('layout: `multi-context`') || secLower.includes('multi-context layout');

  if (!explicitlyMulti || explicitlySingle) {
    return { domainLayout: 'single', contexts: 'apps/web, apps/api' };
  }

  let contexts = 'apps/web, apps/api';
  if (domainDoc) {
    const m = domainDoc.match(/Contexts:\s*(.+)/i);
    if (m && m[1] && m[1].trim() !== '(none)') {
      contexts = m[1].trim();
    }
  } else {
    const m = managedSectionText.match(/Multi-context layout \(([^)]+)\)/i);
    if (m && m[1]) {
      contexts = m[1].trim();
    }
  }

  return { domainLayout: 'multi', contexts };
}

async function readGitBranch(rootPath: string, fs: FsAdapter): Promise<string> {
  const head = await fs.readText(join(rootPath, '.git', 'HEAD'));
  if (!head) return 'none';
  const trimmed = head.trim();
  const refPrefix = 'ref: refs/heads/';
  if (trimmed.startsWith(refPrefix)) {
    return trimmed.slice(refPrefix.length);
  }
  return 'detached';
}

function normalizePathKey(p: string): string {
  return resolve(p.trim()).replace(/[\\/]+$/, '').toLowerCase();
}

export function normalizeGitRemote(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  let normalized = trimmed
    .replace(/^https?:\/\//i, '')
    .replace(/^ssh:\/\/git@/i, '')
    .replace(/^git@([^:]+):/i, '$1/')
    .replace(/^[^@]+@/, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
  return normalized.toLowerCase();
}

export async function readGitRemote(rootPath: string, fs: FsAdapter): Promise<string | undefined> {
  const config = await fs.readText(join(rootPath, '.git', 'config'));
  if (!config) return undefined;

  const lines = config.split(/\r?\n/);
  let inOrigin = false;
  let fallbackUrl: string | undefined;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    const sectionMatch = line.match(/^\[remote\s+"([^"]+)"\]$/i);
    if (sectionMatch) {
      inOrigin = sectionMatch[1].toLowerCase() === 'origin';
      continue;
    }
    if (line.startsWith('[')) {
      inOrigin = false;
      continue;
    }
    const urlMatch = line.match(/^url\s*=\s*(.+)$/i);
    if (urlMatch && urlMatch[1]) {
      const normalized = normalizeGitRemote(urlMatch[1]);
      if (!normalized) continue;
      if (inOrigin) return normalized;
      if (!fallbackUrl) fallbackUrl = normalized;
    }
  }

  return fallbackUrl;
}

export async function findRelocationCandidates(
  entry: WorkspaceRecord,
  registeredPaths: Set<string>,
  fs: FsAdapter
): Promise<RelocationCandidate[]> {
  const parentDir = dirname(entry.path.replace(/[\\/]+$/, ''));
  if (!parentDir || parentDir === entry.path) return [];

  const siblings = await fs.listSubdirectories(parentDir);
  const gitMatches: RelocationCandidate[] = [];
  const configMatches: RelocationCandidate[] = [];
  const expectedRemote = entry.gitRemote ? normalizeGitRemote(entry.gitRemote) : undefined;

  for (const dirPath of siblings) {
    if (registeredPaths.has(normalizePathKey(dirPath))) continue;

    if (expectedRemote) {
      const siblingRemote = await readGitRemote(dirPath, fs);
      if (siblingRemote && siblingRemote === expectedRemote) {
        gitMatches.push({ path: dirPath, reason: 'git_remote' });
        continue;
      }
    }

    const hasAgentConfig =
      (await fs.exists(join(dirPath, 'AGENTS.md'))) ||
      (await fs.exists(join(dirPath, 'CLAUDE.md'))) ||
      (await fs.isDirectory(join(dirPath, 'docs', 'agents')));

    if (hasAgentConfig) {
      configMatches.push({ path: dirPath, reason: 'sibling_agent_config' });
    }
  }

  return [...gitMatches, ...configMatches].slice(0, 5);
}

export async function scanWorkspace(
  entry: WorkspaceRecord,
  fs: FsAdapter,
  options: ScanWorkspaceOptions = {}
): Promise<ScannedWorkspace> {
  const fallbackName = basename(entry.path.replace(/[\\/]+$/, '')) || entry.id;
  const trimmedDisplay = entry.displayName?.trim() || undefined;
  const name = trimmedDisplay || fallbackName;
  const displayNameSource = trimmedDisplay ? entry.displayNameSource : undefined;

  const emptyConfig: SwitchConfig = {
    entryAgents: false,
    entryClaude: false,
    tracker: 'local',
    prTriage: false,
    triageEnabled: false,
    triageMode: 'default',
    labels: { ...DEFAULT_TRIAGE_LABELS },
    domainLayout: 'single',
    contexts: 'apps/web, apps/api',
  };

  const existsDir = await fs.isDirectory(entry.path);
  if (!existsDir) {
    const relocationCandidates = options.registeredPaths
      ? await findRelocationCandidates(entry, options.registeredPaths, fs)
      : undefined;

    return {
      id: entry.id,
      name,
      displayName: trimmedDisplay,
      displayNameSource,
      externalId: entry.externalId,
      gitRemote: entry.gitRemote,
      relocationCandidates:
        relocationCandidates && relocationCandidates.length > 0 ? relocationCandidates : undefined,
      path: entry.path,
      branch: 'none',
      health: 'missing_path',
      userEntryPrefix: { 'AGENTS.md': '', 'CLAUDE.md': '' },
      diskConfig: emptyConfig,
      fileHashes: {},
    };
  }

  const branch = await readGitBranch(entry.path, fs);
  const gitRemote = (await readGitRemote(entry.path, fs)) ?? entry.gitRemote;
  const fileHashes: Record<string, string> = {};
  const userEntryPrefix: Record<EntryFileName, string> = {
    'AGENTS.md': '',
    'CLAUDE.md': '',
  };

  let health: WorkspaceHealth = 'healthy';
  const parseWarningFiles: EntryFileName[] = [];
  let entryAgents = false;
  let entryClaude = false;
  let firstManagedSection = '';

  for (const file of ENTRY_FILES) {
    const raw = await fs.readText(join(entry.path, file));
    if (raw === null) continue;
    fileHashes[file] = fs.sha256(raw);

    const parsed = parseManagedSection(raw);
    if (parsed.status === 'duplicate_section') {
      health = 'parse_warning';
      parseWarningFiles.push(file);
      if (file === 'AGENTS.md') entryAgents = true;
      else entryClaude = true;
    } else if (parsed.status === 'present') {
      if (file === 'AGENTS.md') entryAgents = true;
      else entryClaude = true;
      const surrounding = [parsed.before.trimEnd(), parsed.after.trimStart().trimEnd()]
        .filter((s) => s.length > 0)
        .join('\n\n');
      userEntryPrefix[file] = surrounding ? `${surrounding}\n` : '';
      if (!firstManagedSection) firstManagedSection = parsed.section;
    } else {
      const trimmed = parsed.userContent.trimEnd();
      userEntryPrefix[file] = trimmed ? `${trimmed}\n` : '';
    }
  }

  const docContents: Record<string, string | null> = {};
  for (const relPath of MANAGED_DOC_PATHS) {
    const raw = await fs.readText(join(entry.path, relPath));
    docContents[relPath] = raw;
    if (raw !== null) {
      fileHashes[relPath] = fs.sha256(raw);
    }
  }

  const trackerInfo = inferTrackerFromText(
    `${docContents['docs/agents/issue-tracker.md'] ?? ''}\n${firstManagedSection}`
  );
  const triageInfo = inferTriageLabels(
    docContents['docs/agents/triage-labels.md'],
    firstManagedSection
  );
  const domainInfo = inferDomainLayout(
    docContents['docs/agents/domain.md'],
    firstManagedSection
  );

  return {
    id: entry.id,
    name,
    displayName: trimmedDisplay,
    displayNameSource,
    externalId: entry.externalId,
    gitRemote,
    path: entry.path,
    branch,
    health,
    parseWarningFiles: parseWarningFiles.length > 0 ? parseWarningFiles : undefined,
    userEntryPrefix,
    diskConfig: {
      entryAgents,
      entryClaude,
      tracker: trackerInfo.tracker,
      prTriage: trackerInfo.prTriage,
      triageEnabled: triageInfo.triageEnabled,
      triageMode: triageInfo.triageMode,
      labels: triageInfo.labels,
      domainLayout: domainInfo.domainLayout,
      contexts: domainInfo.contexts,
    },
    fileHashes,
  };
}

export type IssueTrackerKind = 'local' | 'github' | 'gitlab' | 'other';
export type TriageMode = 'default' | 'custom';
export type DomainLayout = 'single' | 'multi';
export type EntryFileName = 'AGENTS.md' | 'CLAUDE.md';

export type WorkspaceHealth =
  | 'healthy'
  | 'stale_disk'
  | 'parse_warning'
  | 'missing_path';

export type DisplayNameSource = 'user' | 'sync';

export interface RelocationCandidate {
  path: string;
  reason: 'git_remote' | 'sibling_agent_config';
}

export interface TriageLabelsMap {
  needsTriage: string;
  needsInfo: string;
  readyForAgent: string;
  readyForHuman: string;
  wontfix: string;
}

export interface SwitchConfig {
  entryAgents: boolean;
  entryClaude: boolean;
  tracker: IssueTrackerKind;
  prTriage: boolean;
  triageEnabled: boolean;
  triageMode: TriageMode;
  labels: TriageLabelsMap;
  domainLayout: DomainLayout;
  contexts: string;
}

export interface Preset {
  id: string;
  name: string;
  description: string;
  builtin?: boolean;
  aliases?: string[];
  config: SwitchConfig;
}

export interface PartialFailureReport {
  succeeded: string[];
  failed: Array<{ path: string; reason: string }>;
}

export interface Workspace {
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
  simulatePartialFail?: boolean;
  lastFailureReport?: PartialFailureReport | null;
  userEntryPrefix: Record<EntryFileName, string>;
  diskConfig: SwitchConfig;
  draftConfig: SwitchConfig;
  fileHashes?: Record<string, string>;
}

export function isEntryFileLocked(
  ws: Pick<Workspace, 'health' | 'parseWarningFiles'>,
  file: EntryFileName
): boolean {
  if (ws.health !== 'parse_warning') return false;
  const files = ws.parseWarningFiles;
  if (!files || files.length === 0) return file === 'AGENTS.md';
  return files.includes(file);
}

export type FileOperation =
  | 'CREATE'
  | 'UPDATE_SECTION'
  | 'UPDATE_FILE'
  | 'DELETE'
  | 'LOCKED'
  | 'UNCHANGED';

export interface DiffLine {
  type: 'add' | 'del' | 'keep' | 'hdr';
  oldLine?: number;
  newLine?: number;
  text: string;
}

export interface ApplyPlanItem {
  path: string;
  op: FileOperation;
  note: string;
  additions: number;
  deletions: number;
  diff: DiffLine[];
}

export interface ApplyPlan {
  items: ApplyPlanItem[];
  changedCount: number;
  creates: number;
  updates: number;
  deletes: number;
  lockedCount: number;
}

export interface ValidationErrors {
  labelErrors: Partial<Record<keyof TriageLabelsMap, string>>;
  contextsError?: string;
  hasErrors: boolean;
}

export const DEFAULT_TRIAGE_LABELS: TriageLabelsMap = {
  needsTriage: 'needs-triage',
  needsInfo: 'needs-info',
  readyForAgent: 'ready-for-agent',
  readyForHuman: 'ready-for-human',
  wontfix: 'wontfix',
};

export const TRIAGE_LABEL_META: Array<{
  key: keyof TriageLabelsMap;
  canonical: string;
  hint: string;
}> = [
  { key: 'needsTriage', canonical: 'needs-triage', hint: 'Awaiting initial triage' },
  { key: 'needsInfo', canonical: 'needs-info', hint: 'Needs more details or repro steps' },
  { key: 'readyForAgent', canonical: 'ready-for-agent', hint: 'Ready for autonomous agent execution' },
  { key: 'readyForHuman', canonical: 'ready-for-human', hint: 'Requires human decision or review' },
  { key: 'wontfix', canonical: 'wontfix', hint: 'Will not be actioned' },
];

export function cloneSwitchConfig(cfg: SwitchConfig): SwitchConfig {
  return {
    ...cfg,
    labels: { ...cfg.labels },
  };
}

export function validateSwitchConfig(cfg: SwitchConfig): ValidationErrors {
  const labelErrors: Partial<Record<keyof TriageLabelsMap, string>> = {};
  let contextsError: string | undefined;

  if (cfg.triageEnabled && cfg.triageMode === 'custom') {
    const seen = new Map<string, keyof TriageLabelsMap>();
    for (const meta of TRIAGE_LABEL_META) {
      const raw = cfg.labels[meta.key].trim();
      if (!raw) {
        labelErrors[meta.key] = 'Label name is required';
        continue;
      }
      const norm = raw.toLowerCase();
      const firstKey = seen.get(norm);
      if (firstKey) {
        labelErrors[meta.key] = 'Duplicate label';
        if (!labelErrors[firstKey]) {
          labelErrors[firstKey] = 'Duplicate label';
        }
      } else {
        seen.set(norm, meta.key);
      }
    }
  }

  if (cfg.domainLayout === 'multi') {
    const dirs = cfg.contexts
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (dirs.length === 0) {
      contextsError = 'Enter at least one context directory (e.g. apps/api, packages/core)';
    }
  }

  return {
    labelErrors,
    contextsError,
    hasErrors: Object.keys(labelErrors).length > 0 || Boolean(contextsError),
  };
}

export const BUILTIN_PRESETS: Preset[] = [
  {
    id: 'local-default',
    name: 'Local Default',
    description: 'Local Markdown · Default 5 labels · Single-context · AGENTS & CLAUDE',
    builtin: true,
    aliases: ['my-default', '내 기본 구성'],
    config: {
      entryAgents: true,
      entryClaude: true,
      tracker: 'local',
      prTriage: false,
      triageEnabled: true,
      triageMode: 'default',
      labels: { ...DEFAULT_TRIAGE_LABELS },
      domainLayout: 'single',
      contexts: 'apps/api, packages/core',
    },
  },
  {
    id: 'local-monorepo',
    name: 'Local Monorepo',
    description: 'Local Markdown · Default 5 labels · Multi-context · AGENTS & CLAUDE',
    builtin: true,
    aliases: ['로컬 모노레포'],
    config: {
      entryAgents: true,
      entryClaude: true,
      tracker: 'local',
      prTriage: false,
      triageEnabled: true,
      triageMode: 'default',
      labels: { ...DEFAULT_TRIAGE_LABELS },
      domainLayout: 'multi',
      contexts: 'apps/web, apps/api, packages/core',
    },
  },
  {
    id: 'github-team',
    name: 'GitHub Team',
    description: 'GitHub + PR triage · Default 5 labels · Single-context · AGENTS.md',
    builtin: true,
    aliases: ['GitHub 팀 협업'],
    config: {
      entryAgents: true,
      entryClaude: false,
      tracker: 'github',
      prTriage: true,
      triageEnabled: true,
      triageMode: 'default',
      labels: { ...DEFAULT_TRIAGE_LABELS },
      domainLayout: 'single',
      contexts: 'apps/api, packages/core',
    },
  },
  {
    id: 'monorepo-multi',
    name: 'Multi-context Monorepo',
    description: 'GitHub + PR · Default 5 labels · Multi-context · AGENTS & CLAUDE',
    builtin: true,
    aliases: ['멀티 컨텍스트 모노레포'],
    config: {
      entryAgents: true,
      entryClaude: true,
      tracker: 'github',
      prTriage: true,
      triageEnabled: true,
      triageMode: 'default',
      labels: { ...DEFAULT_TRIAGE_LABELS },
      domainLayout: 'multi',
      contexts: 'apps/web, apps/api, packages/core',
    },
  },
];

export function findPresetByQuery(presets: Preset[], query: string): Preset | undefined {
  const norm = query.trim().toLowerCase();
  if (!norm) return undefined;
  return presets.find(
    (p) =>
      p.id.toLowerCase() === norm ||
      p.name.toLowerCase() === norm ||
      (p.aliases?.some((alias) => alias.toLowerCase() === norm) ?? false)
  );
}

export function createInitialWorkspaces(): Workspace[] {
  const apiDisk: SwitchConfig = {
    entryAgents: true,
    entryClaude: false,
    tracker: 'github',
    prTriage: true,
    triageEnabled: true,
    triageMode: 'custom',
    labels: {
      needsTriage: 'triage',
      needsInfo: 'blocked-info',
      readyForAgent: 'agent-ok',
      readyForHuman: 'human-review',
      wontfix: 'wontfix',
    },
    domainLayout: 'multi',
    contexts: 'apps/api, packages/core',
  };

  const webDisk: SwitchConfig = {
    entryAgents: false,
    entryClaude: false,
    tracker: 'local',
    prTriage: false,
    triageEnabled: false,
    triageMode: 'default',
    labels: { ...DEFAULT_TRIAGE_LABELS },
    domainLayout: 'single',
    contexts: 'apps/web',
  };

  return [
    {
      id: 'ws-example-app',
      name: 'my-app',
      path: '/path/to/my-app',
      branch: 'main',
      health: 'healthy',
      userEntryPrefix: {
        'AGENTS.md': '# Project Rules\n\n- Always run tests before committing.\n',
        'CLAUDE.md': '',
      },
      diskConfig: cloneSwitchConfig(BUILTIN_PRESETS[0].config),
      draftConfig: cloneSwitchConfig(BUILTIN_PRESETS[0].config),
    },
    {
      id: 'ws-example-api',
      name: 'example-api',
      path: '/path/to/example-api',
      branch: 'main',
      health: 'healthy',
      userEntryPrefix: {
        'AGENTS.md': '# Example API\n\n- Run unit tests before opening a PR.\n',
        'CLAUDE.md': '',
      },
      diskConfig: apiDisk,
      draftConfig: cloneSwitchConfig(apiDisk),
    },
    {
      id: 'ws-example-web',
      name: 'example-web',
      path: '/path/to/example-web',
      branch: 'main',
      health: 'healthy',
      userEntryPrefix: {
        'AGENTS.md': '# Example Web\n\n- Keep components accessible.\n',
        'CLAUDE.md': '',
      },
      diskConfig: webDisk,
      draftConfig: cloneSwitchConfig(webDisk),
    },
  ];
}

export function renderManagedSection(cfg: SwitchConfig): string {
  const lines = ['## Agent skills', '', '### Issue tracker', ''];

  if (cfg.tracker === 'local') {
    lines.push(
      'Issues and specs are tracked as local markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.'
    );
  } else if (cfg.tracker === 'github') {
    lines.push(
      `Issues are tracked in GitHub Issues${cfg.prTriage ? ' (PR triage surface enabled)' : ''}. See \`docs/agents/issue-tracker.md\`.`
    );
  } else if (cfg.tracker === 'gitlab') {
    lines.push(
      `Issues are tracked in GitLab Issues${cfg.prTriage ? ' (MR triage surface enabled)' : ''}. See \`docs/agents/issue-tracker.md\`.`
    );
  } else {
    lines.push('Issues are tracked in an external issue tracker. See `docs/agents/issue-tracker.md`.');
  }

  if (cfg.triageEnabled) {
    lines.push('', '### Triage labels', '');
    if (cfg.triageMode === 'default') {
      lines.push(
        'Uses the five default canonical triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.'
      );
    } else {
      const mapped = Object.values(cfg.labels)
        .map((v) => `\`${v || 'unset'}\``)
        .join(', ');
      lines.push(`Uses custom triage label mapping (${mapped}). See \`docs/agents/triage-labels.md\`.`);
    }
  }

  lines.push('', '### Domain docs', '');
  if (cfg.domainLayout === 'single') {
    lines.push('Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.');
  } else {
    lines.push(`Multi-context layout (${cfg.contexts || 'context dirs'}). See \`docs/agents/domain.md\`.`);
  }

  return lines.join('\n') + '\n';
}

export const MANAGED_DOC_PATHS = [
  'docs/agents/issue-tracker.md',
  'docs/agents/triage-labels.md',
  'docs/agents/domain.md',
] as const;

function renderIssueTrackerDoc(cfg: SwitchConfig): string {
  if (cfg.tracker === 'local') {
    return `# Issue tracker: Local Markdown

Issues and specs for this repo live as markdown files in \`.scratch/\`.

## Conventions

- One feature per directory: \`.scratch/<feature-slug>/\`
- The spec is \`.scratch/<feature-slug>/spec.md\`
- Implementation issues are one file per ticket at \`.scratch/<feature-slug>/issues/<NN>-<slug>.md\`, numbered from \`01\`, never a single combined tickets file
- Triage state is recorded as a \`Status:\` line near the top of each issue file (see \`triage-labels.md\` for the role strings)
- Comments and conversation history append to the bottom of the file under a \`## Comments\` heading

## When a skill says "publish to the issue tracker"

Create a new file under \`.scratch/<feature-slug>/\` (creating the directory if needed).

## When a skill says "fetch the relevant ticket"

Read the file at the referenced path. The user will normally pass the path or the issue number directly.

## Wayfinding operations

Used by \`/wayfinder\`. The **map** is a file with one **child** file per ticket.

- **Map**: \`.scratch/<effort>/map.md\` (the Notes / Decisions-so-far / Fog body).
- **Child ticket**: \`.scratch/<effort>/issues/NN-<slug>.md\`, numbered from \`01\`, with the question in the body. A \`Type:\` line records the ticket type (\`research\`/\`prototype\`/\`grilling\`/\`task\`); a \`Status:\` line records \`claimed\`/\`resolved\`.
- **Blocking**: a \`Blocked by: NN, NN\` line near the top. A ticket is unblocked when every file it lists is \`resolved\`.
- **Frontier**: scan \`.scratch/<effort>/issues/\` for files that are open, unblocked, and unclaimed; first by number wins.
- **Claim**: set \`Status: claimed\` and save before any work.
- **Resolve**: append the answer under an \`## Answer\` heading, set \`Status: resolved\`, then append a context pointer (gist + link) to the map's Decisions-so-far in \`map.md\`.
`;
  }

  if (cfg.tracker === 'github') {
    const prFlag = cfg.prTriage ? 'yes' : 'no';
    return `# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues. Use the \`gh\` CLI for all operations.

## Conventions

- **Create an issue**: \`gh issue create --title "..." --body "..."\`. Use a heredoc for multi-line bodies.
- **Read an issue**: \`gh issue view <number> --json number,title,body,labels,comments\`.
- **List issues**: \`gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'\` with appropriate \`--label\` and \`--state\` filters.
- **Make an issue a sub-issue of a parent**: \`gh issue create --parent <parent> ...\`, or \`gh issue edit <parent> --add-sub-issue <child>\` afterwards (\`gh\` 2.94+). Older \`gh\`: \`gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>\`. Without sub-issues, put \`Part of #<parent>\` at the top of the child body.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with \`gh issue create --blocked-by <n>,<n> ...\` or \`gh issue edit <child> --add-blocked-by <blocker>\` (\`gh\` 2.94+). Where dependencies aren't available, fall back to a \`Blocked by: #<n>, #<n>\` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Count open blockers**: \`gh api repos/<owner>/<repo>/issues/<n> --jq .issue_dependencies_summary.blocked_by\` (open blockers only; 0 means startable).
- **Comment on an issue**: \`gh issue comment <number> --body "..."\`
- **Apply / remove labels**: \`gh issue edit <number> --add-label "..."\` / \`--remove-label "..."\`
- **Close**: post the explanation with \`gh issue comment <number> --body "..."\`, then \`gh issue close <number>\`.

Infer the repo from \`git remote -v\`; \`gh\` does this automatically when run inside a clone.

File issues only into the user's own repo. Never file into \`mattpocock/skills\` unless the user owns it.

## Pull requests as a triage surface

**PRs as a request surface: ${prFlag}.** _(Set to \`yes\` if this repo treats external PRs as feature requests; \`/triage\` reads this flag.)_

When set to \`yes\`, PRs run through the same labels and states as issues, using the \`gh pr\` equivalents:

- **Read a PR**: \`gh pr view <number>\`, then \`gh pr view <number> --comments\`, and \`gh pr diff <number>\` for the diff.
- **List external PRs for triage**: \`gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'\`.
- **Comment / label / close**: \`gh pr comment\`, \`gh pr edit --add-label\`/\`--remove-label\`, \`gh pr close\`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Wayfinding operations

Used by \`/wayfinder\`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled \`wayfinder:map\`, holding the Notes / Decisions-so-far / Fog body. \`gh issue create --label wayfinder:map\`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue. Labels: \`wayfinder:<type>\` (\`research\`/\`prototype\`/\`grilling\`/\`task\`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: see **Blocking** under Conventions.
- **Frontier query**: list the map's open children, drop any with an open blocker or an assignee; first in map order wins.
- **Claim**: \`gh issue edit <n> --add-assignee @me\`, the session's first write.
- **Resolve**: \`gh issue comment <n> --body "<answer>"\`, then \`gh issue close <n>\`, then append a context pointer (gist + link) to the map's Decisions-so-far.
`;
  }

  if (cfg.tracker === 'gitlab') {
    const mrFlag = cfg.prTriage ? 'yes' : 'no';
    return `# Issue tracker: GitLab

Issues and specs for this repo live as GitLab issues. Use the [\`glab\`](https://gitlab.com/gitlab-org/cli) CLI for all operations.

## Conventions

- **Create an issue**: \`glab issue create --title "..." --description "..."\`. Use a heredoc for multi-line descriptions. Pass \`--description -\` to open an editor.
- **Read an issue**: \`glab issue view <number> --comments\`. Use \`-F json\` for machine-readable output.
- **List issues**: \`glab issue list -O json\` with appropriate \`--label\` filters.
- **Comment on an issue**: \`glab issue note <number> --message "..."\`. GitLab calls comments "notes".
- **Apply / remove labels**: \`glab issue update <number> --label "..."\` / \`--unlabel "..."\`.
- **Close**: post the explanation first with \`glab issue note <number> --message "..."\`, then \`glab issue close <number>\`.
- **Merge requests**: GitLab calls PRs "merge requests". Use \`glab mr create\`, \`glab mr view\`, \`glab mr note\`, etc.

Infer the repo from \`git remote -v\`; \`glab\` does this automatically when run inside a clone.

## Merge requests as a triage surface

**MRs as a request surface: ${mrFlag}.** _(Set to \`yes\` if this repo treats external merge requests as feature requests; \`/triage\` reads this flag.)_

When set to \`yes\`, MRs run through the same labels and states as issues, using the \`glab mr\` equivalents:

- **Read an MR**: \`glab mr view <number> --comments\` and \`glab mr diff <number>\` for the diff.
- **List external MRs for triage**: \`glab mr list -O json\`, then keep only MRs whose author is not a project member/owner.
- **Comment / label / close**: \`glab mr note\`, \`glab mr update --label\`/\`--unlabel\`, \`glab mr close\`.

## When a skill says "publish to the issue tracker"

Create a GitLab issue.

## When a skill says "fetch the relevant ticket"

Run \`glab issue view <number> --comments\`.

## Wayfinding operations

Used by \`/wayfinder\`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled \`wayfinder:map\`, holding the Notes / Decisions-so-far / Fog body. \`glab issue create --label wayfinder:map\`.
- **Child ticket**: an issue carrying \`Part of #<map>\` at the top of its description, linked to the map (\`glab issue create --linked-issues <map> --link-type relates_to\`), and labels \`wayfinder:<type>\` (\`research\`/\`prototype\`/\`grilling\`/\`task\`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: GitLab's **native blocking link** (\`/blocked_by #<n>\` quick action), or fallback \`Blocked by: #<n>, #<n>\` line at the top of the description. A ticket is unblocked when every blocker is closed.
- **Frontier query**: list the map's open children carrying \`wayfinder:<type>\`, drop any with an open blocker or an assignee; first in map order wins.
- **Claim**: \`glab issue update <n> --assignee @me\`, the session's first write.
- **Resolve**: \`glab issue note <n> --message "<answer>"\`, then \`glab issue close <n>\`, then append a context pointer (gist + link) to the map's Decisions-so-far.
`;
  }

  return `# Issue tracker: External

- Provider: \`other\`

Issues and specs for this repo are tracked in an external issue tracker.

## Conventions

- Record triage state using the roles mapped in \`docs/agents/triage-labels.md\`.
- When publishing or fetching tickets, ask for or follow the team's external tracker link/ID convention.
`;
}

function renderTriageLabelsDoc(cfg: SwitchConfig): string {
  const meanings: Record<keyof TriageLabelsMap, string> = {
    needsTriage: 'Maintainer needs to evaluate this issue',
    needsInfo: 'Waiting on reporter for more information',
    readyForAgent: 'Fully specified, ready for an AFK agent',
    readyForHuman: 'Requires human implementation',
    wontfix: 'Will not be actioned',
  };

  const rows = TRIAGE_LABEL_META.map((m) => {
    const mapped = cfg.triageMode === 'custom' ? cfg.labels[m.key] || 'unset' : m.canonical;
    return `| \`${m.canonical}\` | \`${mapped}\` | ${meanings[m.key]} |`;
  }).join('\n');

  return `# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning |
| -------------------------- | -------------------- | ------- |
${rows}

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the "Label in our tracker" column to match whatever vocabulary you actually use.
`;
}

function renderDomainDoc(cfg: SwitchConfig): string {
  const layoutLine =
    cfg.domainLayout === 'single'
      ? '- Layout: `single-context` (`GLOSSARY.md` and `docs/adr/` at the repo root)'
      : `- Layout: \`multi-context\`\n- Contexts: ${cfg.contexts || '(none)'}`;

  const structureBlock =
    cfg.domainLayout === 'single'
      ? `Single-context repo:

\`\`\`
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-decision-title.md
│   └── 0002-another-decision.md
└── src/
\`\`\``
      : `Multi-context repo (presence of \`GLOSSARY-MAP.md\` at the root):

\`\`\`
/
├── GLOSSARY-MAP.md
├── docs/adr/                          ← system-wide decisions
└── <context>/                         ← ${cfg.contexts || 'apps/web, apps/api'}
    ├── GLOSSARY.md
    └── docs/adr/                      ← context-specific decisions
\`\`\``;

  return `# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

${layoutLine}

## Before exploring, read these

- **\`GLOSSARY.md\`** at the repo root, or
- **\`GLOSSARY-MAP.md\`** at the repo root if it exists: it points at one \`GLOSSARY.md\` per context. Read each one relevant to the topic.
- **\`docs/adr/\`**: read ADRs that touch the area you're about to work in. In multi-context repos, also check each context's \`docs/adr/\` for context-scoped decisions.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. The \`/domain-modeling\` skill (reached via \`/grill-with-docs\` and \`/improve-codebase-architecture\`) creates them lazily when terms or decisions actually get resolved.

## File structure

${structureBlock}

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in \`GLOSSARY.md\`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for \`/domain-modeling\`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0007 (event-sourced orders), but worth reopening because…_
`;
}

export function renderDocFiles(cfg: SwitchConfig): Record<string, string> {
  // EC-4: Entry File 전체 OFF 시 docs/agents/*.md 연동 삭제
  if (!cfg.entryAgents && !cfg.entryClaude) return {};

  const files: Record<string, string> = {};
  files['docs/agents/issue-tracker.md'] = renderIssueTrackerDoc(cfg);

  if (cfg.triageEnabled) {
    files['docs/agents/triage-labels.md'] = renderTriageLabelsDoc(cfg);
  }

  files['docs/agents/domain.md'] = renderDomainDoc(cfg);

  return files;
}

export function computeLineDiff(beforeText: string, afterText: string, preservePrefix = ''): {
  diff: DiffLine[];
  additions: number;
  deletions: number;
} {
  const diff: DiffLine[] = [];
  let oldLine = 1;
  let newLine = 1;
  let additions = 0;
  let deletions = 0;

  if (preservePrefix) {
    preservePrefix
      .trimEnd()
      .split('\n')
      .forEach((line) => {
        diff.push({ type: 'keep', oldLine: oldLine++, newLine: newLine++, text: line });
      });
    diff.push({ type: 'hdr', text: '@@ Managed Section (## Agent skills) — Non-destructive region @@' });
  }

  const a = beforeText ? beforeText.trimEnd().split('\n') : [];
  const b = afterText ? afterText.trimEnd().split('\n') : [];
  const m = a.length;
  const n = b.length;

  // Lightweight LCS DP table for small-to-medium Markdown files
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      diff.push({ type: 'keep', oldLine: oldLine++, newLine: newLine++, text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push({ type: 'del', oldLine: oldLine++, text: a[i] });
      deletions++;
      i++;
    } else {
      diff.push({ type: 'add', newLine: newLine++, text: b[j] });
      additions++;
      j++;
    }
  }

  while (i < m) {
    diff.push({ type: 'del', oldLine: oldLine++, text: a[i] });
    deletions++;
    i++;
  }
  while (j < n) {
    diff.push({ type: 'add', newLine: newLine++, text: b[j] });
    additions++;
    j++;
  }

  return { diff, additions, deletions };
}

export function computeApplyPlan(ws: Workspace): ApplyPlan {
  const items: ApplyPlanItem[] = [];
  const disk = ws.diskConfig;
  const draft = ws.draftConfig;

  const entrySpecs: Array<{ file: EntryFileName; key: 'entryAgents' | 'entryClaude' }> = [
    { file: 'AGENTS.md', key: 'entryAgents' },
    { file: 'CLAUDE.md', key: 'entryClaude' },
  ];

  for (const { file, key } of entrySpecs) {
    // EC-2: Lock automatic edits on parse warning
    if (isEntryFileLocked(ws, file)) {
      items.push({
        path: file,
        op: 'LOCKED',
        note: 'Duplicate ## Agent skills Managed Section detected — auto-edit locked for safety. Clean up manually and rescan.',
        additions: 0,
        deletions: 0,
        diff: [
          { type: 'hdr', text: '@@ PARSE WARNING: Duplicate Managed Section detected @@' },
          { type: 'keep', oldLine: 1, newLine: 1, text: '## Agent skills' },
          { type: 'keep', oldLine: 2, newLine: 2, text: '... (first Managed Section)' },
          { type: 'del', oldLine: 14, text: '## Agent skills  <-- duplicate Managed Section detected (overwrite blocked)' },
        ],
      });
      continue;
    }

    const userPrefix = ws.userEntryPrefix[file] || '';
    const beforeSec = disk[key] ? renderManagedSection(disk) : '';
    const afterSec = draft[key] ? renderManagedSection(draft) : '';

    let op: FileOperation = 'UNCHANGED';
    if (!disk[key] && draft[key]) {
      op = userPrefix ? 'UPDATE_SECTION' : 'CREATE';
    } else if (disk[key] && !draft[key]) {
      op = userPrefix ? 'UPDATE_SECTION' : 'DELETE';
    } else if (disk[key] && draft[key] && beforeSec !== afterSec) {
      op = 'UPDATE_SECTION';
    }

    const { diff, additions, deletions } = computeLineDiff(beforeSec, afterSec, userPrefix);
    items.push({
      path: file,
      op,
      note: userPrefix
        ? 'Preserves user instructions · updates Managed Section only'
        : op === 'DELETE'
          ? 'File only contains Managed Section — will be deleted'
          : 'Root Entry File',
      additions,
      deletions,
      diff,
    });
  }

  const beforeDocs = renderDocFiles(disk);
  const afterDocs = renderDocFiles(draft);
  const allDocPaths = Array.from(new Set([...Object.keys(beforeDocs), ...Object.keys(afterDocs)]));

  for (const docPath of allDocPaths) {
    const b = beforeDocs[docPath] || '';
    const a = afterDocs[docPath] || '';
    let op: FileOperation = 'UNCHANGED';
    if (!b && a) op = 'CREATE';
    else if (b && !a) op = 'DELETE';
    else if (b !== a) op = 'UPDATE_FILE';

    const { diff, additions, deletions } = computeLineDiff(b, a, '');
    items.push({
      path: docPath,
      op,
      note:
        op === 'DELETE' && !draft.entryAgents && !draft.entryClaude
          ? 'Scheduled for deletion because all Entry Files are OFF'
          : 'Agent reference guide document',
      additions,
      deletions,
      diff,
    });
  }

  const actionable = items.filter((i) => i.op !== 'UNCHANGED' && i.op !== 'LOCKED');
  return {
    items,
    changedCount: actionable.length,
    creates: items.filter((i) => i.op === 'CREATE').length,
    updates: items.filter((i) => i.op === 'UPDATE_SECTION' || i.op === 'UPDATE_FILE').length,
    deletes: items.filter((i) => i.op === 'DELETE').length,
    lockedCount: items.filter((i) => i.op === 'LOCKED').length,
  };
}

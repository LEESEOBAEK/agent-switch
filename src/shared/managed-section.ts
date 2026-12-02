export type ManagedSectionParseResult =
  | { status: 'absent'; userContent: string }
  | { status: 'present'; before: string; section: string; after: string }
  | { status: 'duplicate_section'; count: number };

const MANAGED_HEADING_RE = /^## Agent skills[ \t]*$/;
const LEVEL2_HEADING_RE = /^## /;
const FENCE_RE = /^(`{3,}|~{3,})/;

function detectEol(content: string): '\r\n' | '\n' {
  return content.includes('\r\n') ? '\r\n' : '\n';
}

function normalizeLf(content: string): string {
  return content.replace(/\r\n/g, '\n');
}

function applyEol(content: string, eol: '\r\n' | '\n'): string {
  return eol === '\r\n' ? content.replace(/\n/g, '\r\n') : content;
}

/**
 * Parses an Entry File (AGENTS.md or CLAUDE.md) for the `## Agent skills` Managed Section,
 * ignoring headings inside fenced code blocks (``` or ~~~).
 */
export function parseManagedSection(content: string): ManagedSectionParseResult {
  const normalized = normalizeLf(content);
  const lines = normalized.split('\n');

  const matchIndices: number[] = [];
  let activeFence: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = line.match(FENCE_RE);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!activeFence) {
        activeFence = marker;
      } else if (activeFence === marker) {
        activeFence = null;
      }
      continue;
    }
    if (activeFence) continue;

    if (MANAGED_HEADING_RE.test(line)) {
      matchIndices.push(i);
    }
  }

  if (matchIndices.length === 0) {
    return { status: 'absent', userContent: content };
  }

  if (matchIndices.length >= 2) {
    return { status: 'duplicate_section', count: matchIndices.length };
  }

  const startIdx = matchIndices[0];
  let endIdx = lines.length;
  activeFence = null;

  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = line.match(FENCE_RE);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!activeFence) {
        activeFence = marker;
      } else if (activeFence === marker) {
        activeFence = null;
      }
      continue;
    }
    if (activeFence) continue;

    if (LEVEL2_HEADING_RE.test(line)) {
      endIdx = i;
      break;
    }
  }

  const eol = detectEol(content);
  const before = lines.slice(0, startIdx).join('\n');
  const section = lines.slice(startIdx, endIdx).join('\n');
  const after = lines.slice(endIdx).join('\n');

  return {
    status: 'present',
    before: applyEol(before, eol),
    section: applyEol(section, eol),
    after: applyEol(after, eol),
  };
}

/**
 * Merges or removes the `## Agent skills` Managed Section non-destructively.
 * Returns `null` when removing the section leaves no user-authored content (file should be deleted).
 * Throws if `existingContent` contains duplicate Managed Sections (`EC-2`).
 */
export function mergeManagedSection(
  existingContent: string | null,
  nextSection: string | null
): string | null {
  const eol = existingContent ? detectEol(existingContent) : '\n';
  const cleanNext = nextSection ? normalizeLf(nextSection).trimEnd() : null;

  if (existingContent === null) {
    if (!cleanNext) return null;
    return applyEol(cleanNext + '\n', eol);
  }

  const parsed = parseManagedSection(existingContent);
  if (parsed.status === 'duplicate_section') {
    throw new Error(`Duplicate "## Agent skills" Managed Sections detected (${parsed.count})`);
  }

  if (parsed.status === 'absent') {
    const existingTrimmed = normalizeLf(existingContent).trimEnd();
    if (!cleanNext) {
      return existingTrimmed.length === 0 ? null : existingContent;
    }
    if (existingTrimmed.length === 0) {
      return applyEol(cleanNext + '\n', eol);
    }
    return applyEol(`${existingTrimmed}\n\n${cleanNext}\n`, eol);
  }

  // status === 'present'
  const beforeTrimmed = normalizeLf(parsed.before).trimEnd();
  const afterTrimmed = normalizeLf(parsed.after).trimStart().trimEnd();

  const parts: string[] = [];
  if (beforeTrimmed.length > 0) parts.push(beforeTrimmed);
  if (cleanNext) parts.push(cleanNext);
  if (afterTrimmed.length > 0) parts.push(afterTrimmed);

  if (parts.length === 0) {
    return null;
  }

  return applyEol(parts.join('\n\n') + '\n', eol);
}

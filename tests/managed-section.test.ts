import { describe, expect, test } from 'bun:test';
import { mergeManagedSection, parseManagedSection } from '../src/shared/managed-section';

const SAMPLE_SECTION = `## Agent skills

### Issue tracker

Local markdown under \`.scratch/\`.
`;

describe('parseManagedSection (Ticket 11)', () => {
  test('returns absent when no Managed Section exists', () => {
    const res = parseManagedSection('# My Repo\n\nSome rules.\n');
    expect(res.status).toBe('absent');
  });

  test('ignores ## Agent skills inside fenced code blocks', () => {
    const doc = [
      '# Docs',
      '```markdown',
      '## Agent skills',
      'Example block',
      '```',
      '',
      '## Agent skills',
      'Real section',
      '',
      '## Other',
      'Keep me',
    ].join('\n');

    const res = parseManagedSection(doc);
    expect(res.status).toBe('present');
    if (res.status === 'present') {
      expect(res.before).toContain('Example block');
      expect(res.section).toContain('Real section');
      expect(res.after).toContain('## Other');
    }
  });

  test('detects duplicate ## Agent skills Managed Sections (EC-2)', () => {
    const doc = '## Agent skills\nOne\n\n## Agent skills\nTwo\n';
    const res = parseManagedSection(doc);
    expect(res).toEqual({ status: 'duplicate_section', count: 2 });
  });
});

describe('mergeManagedSection (Ticket 11)', () => {
  test('appends section to existing user-authored content without touching it', () => {
    const merged = mergeManagedSection('# Rules\n\n- Be nice.\n', SAMPLE_SECTION);
    expect(merged).toContain('# Rules\n\n- Be nice.\n\n## Agent skills');
  });

  test('replaces existing section in place while preserving before and after blocks', () => {
    const existing = [
      '# Top',
      '',
      '## Agent skills',
      'Old content',
      '',
      '## Custom footer',
      'Keep footer',
      '',
    ].join('\n');

    const merged = mergeManagedSection(existing, SAMPLE_SECTION);
    expect(merged).toContain('# Top');
    expect(merged).toContain('Local markdown under `.scratch/`.');
    expect(merged).not.toContain('Old content');
    expect(merged).toContain('## Custom footer\nKeep footer');
  });

  test('returns null when removing the only Managed Section leaves empty file (EC-4)', () => {
    expect(mergeManagedSection(SAMPLE_SECTION, null)).toBeNull();
  });

  test('preserves surrounding user content when removing Managed Section', () => {
    const existing = `# Rules\n\n- Keep me.\n\n${SAMPLE_SECTION}`;
    const merged = mergeManagedSection(existing, null);
    expect(merged).toBe('# Rules\n\n- Keep me.\n');
  });

  test('preserves CRLF line endings on Windows files', () => {
    const existing = '# Rules\r\n\r\n- Win line\r\n';
    const merged = mergeManagedSection(existing, SAMPLE_SECTION);
    expect(merged).not.toBeNull();
    expect(merged!.includes('\r\n')).toBe(true);
    expect(merged!.replace(/\r\n/g, '').includes('\n')).toBe(false);
  });

  test('throws on duplicate headers (EC-2 safety)', () => {
    const dup = '## Agent skills\nA\n\n## Agent skills\nB\n';
    expect(() => mergeManagedSection(dup, SAMPLE_SECTION)).toThrow();
  });
});

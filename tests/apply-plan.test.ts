import { describe, expect, test } from 'bun:test';
import {
  BUILTIN_PRESETS,
  cloneSwitchConfig,
  computeApplyPlan,
  computeLineDiff,
  createInitialWorkspaces,
  renderManagedSection,
  validateSwitchConfig,
} from '../src/shared/apply-plan';

describe('computeLineDiff (LCS — Issue 09)', () => {
  test('removing Triage Labels keeps Domain Docs below as unchanged context', () => {
    const withTriage = cloneSwitchConfig(BUILTIN_PRESETS[0].config);
    const withoutTriage = { ...cloneSwitchConfig(BUILTIN_PRESETS[0].config), triageEnabled: false };

    const before = renderManagedSection(withTriage);
    const after = renderManagedSection(withoutTriage);
    const result = computeLineDiff(before, after);

    const domainHeader = result.diff.find((l) => l.text === '### Domain docs');
    expect(domainHeader?.type).toBe('keep');

    const triageHeader = result.diff.find((l) => l.text === '### Triage labels');
    expect(triageHeader?.type).toBe('del');
    expect(result.additions).toBe(0);
    expect(result.deletions).toBeGreaterThan(0);
  });

  test('adding Triage Labels marks only newly inserted lines as add', () => {
    const withoutTriage = { ...cloneSwitchConfig(BUILTIN_PRESETS[0].config), triageEnabled: false };
    const withTriage = cloneSwitchConfig(BUILTIN_PRESETS[0].config);

    const result = computeLineDiff(renderManagedSection(withoutTriage), renderManagedSection(withTriage));

    expect(result.deletions).toBe(0);
    expect(result.additions).toBeGreaterThan(0);
    expect(result.diff.find((l) => l.text === '### Domain docs')?.type).toBe('keep');
  });

  test('identical inputs return only keep lines', () => {
    const text = 'line 1\nline 2\n';
    const result = computeLineDiff(text, text);
    expect(result.additions).toBe(0);
    expect(result.deletions).toBe(0);
    expect(result.diff.every((l) => l.type === 'keep')).toBe(true);
  });
});

describe('computeApplyPlan & validateSwitchConfig (EC-2, EC-4, EC-5, EC-6)', () => {
  test('EC-2 locks the parse-warning Entry Files (including dual lock)', () => {
    const [ws] = createInitialWorkspaces();
    ws.health = 'parse_warning';
    ws.parseWarningFiles = ['AGENTS.md', 'CLAUDE.md'];

    const plan = computeApplyPlan(ws);
    expect(plan.items.find((i) => i.path === 'AGENTS.md')?.op).toBe('LOCKED');
    expect(plan.items.find((i) => i.path === 'CLAUDE.md')?.op).toBe('LOCKED');
    expect(plan.lockedCount).toBe(2);
  });

  test('EC-4 marks all docs/agents/*.md for deletion when both Entry Files are OFF', () => {
    const [ws] = createInitialWorkspaces();
    ws.draftConfig.entryAgents = false;
    ws.draftConfig.entryClaude = false;

    const plan = computeApplyPlan(ws);
    const docItems = plan.items.filter((i) => i.path.startsWith('docs/agents/'));
    expect(docItems.length).toBe(3);
    expect(docItems.every((i) => i.op === 'DELETE')).toBe(true);
  });

  test('EC-5/EC-6 detect duplicate custom triage labels and empty multi-context', () => {
    const cfg = cloneSwitchConfig(BUILTIN_PRESETS[0].config);
    cfg.triageMode = 'custom';
    cfg.labels.needsInfo = cfg.labels.needsTriage;
    cfg.domainLayout = 'multi';
    cfg.contexts = '   ';

    const errors = validateSwitchConfig(cfg);
    expect(errors.hasErrors).toBe(true);
    expect(errors.labelErrors.needsTriage).toBeDefined();
    expect(errors.labelErrors.needsInfo).toBeDefined();
    expect(errors.contextsError).toBeDefined();
  });
});

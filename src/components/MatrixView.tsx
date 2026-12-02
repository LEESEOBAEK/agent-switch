import { useState } from 'react';
import { AlertTriangle, ArrowUpRight, FolderGit2, Lock, Plus, Sparkles } from 'lucide-react';
import {
  computeApplyPlan,
  isEntryFileLocked,
  validateSwitchConfig,
  type DomainLayout,
  type IssueTrackerKind,
  type Preset,
  type SwitchConfig,
  type Workspace,
} from '../shared/apply-plan';
import { localizePreset, UI_COPY, type Locale } from '../lib/i18n';

function HealthPill({ health, locale }: { health: Workspace['health']; locale: Locale }) {
  const t = UI_COPY[locale];
  if (health === 'healthy') {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/30">
        {t.matrixHealthHealthy}
      </span>
    );
  }
  if (health === 'stale_disk') {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-200 ring-1 ring-amber-500/35">
        {t.matrixHealthStale}
      </span>
    );
  }
  if (health === 'parse_warning') {
    return (
      <span className="inline-flex items-center rounded-full bg-orange-500/15 px-2.5 py-0.5 text-xs font-medium text-orange-200 ring-1 ring-orange-500/35">
        {t.matrixHealthParse}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-medium text-rose-200 ring-1 ring-rose-500/35">
      {t.matrixHealthMissing}
    </span>
  );
}

export function MatrixView({
  workspaces,
  activeWorkspaceId,
  presets,
  locale = 'en',
  onSelectWorkspace,
  onOpenInWorkbench,
  onUpdateDraft,
  onApplyPreset,
  onAddWorkspace,
}: {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  presets: Preset[];
  locale?: Locale;
  onSelectWorkspace: (wsId: string) => void;
  onOpenInWorkbench: (wsId: string) => void;
  onUpdateDraft: (wsId: string, updater: (cfg: SwitchConfig) => SwitchConfig) => void;
  onApplyPreset: (wsId: string, presetId: string) => void;
  onAddWorkspace: () => void;
}) {
  const t = UI_COPY[locale];
  const [selectedPresetId, setSelectedPresetId] = useState<string>(presets[0]?.id ?? 'local-default');
  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];
  const effectivePresetId = presets.some((p) => p.id === selectedPresetId)
    ? selectedPresetId
    : presets[0]?.id ?? 'local-default';

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-zinc-50">{t.matrixTitle}</h1>
          <p className="mt-1 text-[13px] text-zinc-400">{t.matrixSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAddWorkspace}
            aria-label={t.addWorkspaceAria}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-[13px] font-medium text-zinc-100 transition hover:border-zinc-600 hover:text-white"
          >
            <Plus className="h-4 w-4 text-zinc-300" />
            <span>{t.add}</span>
          </button>
          <select
            aria-label={t.matrixSelectPresetAria}
            value={effectivePresetId}
            onChange={(e) => setSelectedPresetId(e.target.value)}
            className="cursor-pointer rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-[13px] font-medium text-zinc-100"
          >
            {presets.map((pr) => (
              <option key={pr.id} value={pr.id}>
                {localizePreset(pr, locale).name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!activeWs || activeWs.health === 'missing_path'}
            onClick={() => activeWs && onApplyPreset(activeWs.id, effectivePresetId)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-600/20 px-3.5 py-2 text-[13px] font-medium text-blue-200 transition hover:bg-blue-600/30 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Sparkles className="h-4 w-4 text-blue-400" />
            {t.matrixApplyTo(activeWs?.name ?? '')}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-zinc-800/90 bg-[#0d0e12]">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-zinc-800 bg-zinc-900/75 text-xs font-semibold text-zinc-300">
              <th className="px-4 py-3.5">Workspace</th>
              <th className="px-3 py-3.5">{t.matrixColStatus}</th>
              <th className="px-3 py-3.5">AGENTS.md</th>
              <th className="px-3 py-3.5">CLAUDE.md</th>
              <th className="px-3 py-3.5">Issue Tracker</th>
              <th className="px-3 py-3.5">PR / MR</th>
              <th className="px-3 py-3.5">Triage Labels</th>
              <th className="px-3 py-3.5">Domain Docs</th>
              <th className="px-4 py-3.5 text-right">Apply Plan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {workspaces.map((ws) => {
              const c = ws.draftConfig;
              const p = computeApplyPlan(ws);
              const v = validateSwitchConfig(c);
              const disabled = ws.health === 'missing_path';
              const isSel = ws.id === activeWorkspaceId;
              const agentsLocked = isEntryFileLocked(ws, 'AGENTS.md');
              const claudeLocked = isEntryFileLocked(ws, 'CLAUDE.md');

              const triageSelectValue = !c.triageEnabled
                ? 'off'
                : c.triageMode === 'custom'
                  ? 'custom'
                  : 'default';

              return (
                <tr
                  key={ws.id}
                  tabIndex={0}
                  onClick={() => onSelectWorkspace(ws.id)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onSelectWorkspace(ws.id);
                    }
                  }}
                  aria-selected={isSel}
                  className={`cursor-pointer transition ${
                    isSel
                      ? 'bg-blue-500/[0.11] ring-1 ring-inset ring-blue-500/35'
                      : 'hover:bg-zinc-900/60'
                  }`}
                >
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <FolderGit2
                        className={`h-4 w-4 shrink-0 ${isSel ? 'text-blue-400' : 'text-zinc-400'}`}
                      />
                      <div>
                        <div className="text-sm font-semibold text-zinc-100">{ws.name}</div>
                        <div className="font-mono text-xs text-zinc-400">{ws.path}</div>
                      </div>
                    </div>
                  </td>

                  <td className="px-3 py-3.5">
                    <HealthPill health={ws.health} locale={locale} />
                  </td>

                  <td className="px-3 py-3.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      disabled={disabled || agentsLocked}
                      aria-pressed={!agentsLocked ? c.entryAgents : undefined}
                      aria-label={`${ws.name} AGENTS.md`}
                      title={agentsLocked ? t.lockedByParseWarn : undefined}
                      onClick={() => {
                        onSelectWorkspace(ws.id);
                        onUpdateDraft(ws.id, (prev) => ({ ...prev, entryAgents: !prev.entryAgents }));
                      }}
                      className={`inline-flex items-center gap-1 rounded-md px-3 py-1 font-mono text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                        agentsLocked
                          ? 'bg-orange-500/15 text-orange-300 ring-1 ring-orange-500/40'
                          : c.entryAgents
                            ? 'cursor-pointer bg-blue-500/20 text-blue-200 ring-1 ring-blue-500/40'
                            : 'cursor-pointer bg-zinc-900 text-zinc-400 ring-1 ring-zinc-700'
                      }`}
                    >
                      {agentsLocked && <Lock className="h-3 w-3" />}
                      {agentsLocked ? 'LOCKED' : c.entryAgents ? 'ON' : 'OFF'}
                    </button>
                  </td>

                  <td className="px-3 py-3.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      disabled={disabled || claudeLocked}
                      aria-pressed={!claudeLocked ? c.entryClaude : undefined}
                      aria-label={`${ws.name} CLAUDE.md`}
                      title={claudeLocked ? t.lockedByParseWarn : undefined}
                      onClick={() => {
                        onSelectWorkspace(ws.id);
                        onUpdateDraft(ws.id, (prev) => ({ ...prev, entryClaude: !prev.entryClaude }));
                      }}
                      className={`inline-flex items-center gap-1 rounded-md px-3 py-1 font-mono text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                        claudeLocked
                          ? 'bg-orange-500/15 text-orange-300 ring-1 ring-orange-500/40'
                          : c.entryClaude
                            ? 'cursor-pointer bg-blue-500/20 text-blue-200 ring-1 ring-blue-500/40'
                            : 'cursor-pointer bg-zinc-900 text-zinc-400 ring-1 ring-zinc-700'
                      }`}
                    >
                      {claudeLocked && <Lock className="h-3 w-3" />}
                      {claudeLocked ? 'LOCKED' : c.entryClaude ? 'ON' : 'OFF'}
                    </button>
                  </td>

                  <td className="px-3 py-3.5" onClick={(e) => e.stopPropagation()}>
                    <select
                      aria-label={`${ws.name} Issue Tracker`}
                      disabled={disabled}
                      value={c.tracker}
                      onChange={(e) => {
                        const tracker = e.target.value as IssueTrackerKind;
                        onSelectWorkspace(ws.id);
                        onUpdateDraft(ws.id, (prev) => ({
                          ...prev,
                          tracker,
                          prTriage: tracker === 'github' || tracker === 'gitlab' ? prev.prTriage : false,
                        }));
                      }}
                      className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[13px] text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <option value="local">Local Markdown</option>
                      <option value="github">GitHub</option>
                      <option value="gitlab">GitLab</option>
                      <option value="other">Other</option>
                    </select>
                  </td>

                  <td className="px-3 py-3.5" onClick={(e) => e.stopPropagation()}>
                    {c.tracker === 'github' || c.tracker === 'gitlab' ? (
                      <button
                        type="button"
                        disabled={disabled}
                        aria-pressed={c.prTriage}
                        aria-label={`${ws.name} PR / MR triage`}
                        onClick={() => {
                          onSelectWorkspace(ws.id);
                          onUpdateDraft(ws.id, (prev) => ({ ...prev, prTriage: !prev.prTriage }));
                        }}
                        className={`rounded-md px-3 py-1 font-mono text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          c.prTriage
                            ? 'cursor-pointer bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40'
                            : 'cursor-pointer bg-zinc-900 text-zinc-400 ring-1 ring-zinc-700'
                        }`}
                      >
                        {c.prTriage ? 'ON' : 'OFF'}
                      </button>
                    ) : (
                      <span className="font-mono text-zinc-500">—</span>
                    )}
                  </td>

                  <td className="px-3 py-3.5" onClick={(e) => e.stopPropagation()}>
                    <select
                      aria-label={`${ws.name} Triage Labels`}
                      disabled={disabled}
                      value={triageSelectValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        onSelectWorkspace(ws.id);
                        onUpdateDraft(ws.id, (prev) => {
                          if (val === 'off') return { ...prev, triageEnabled: false };
                          return {
                            ...prev,
                            triageEnabled: true,
                            triageMode: val === 'custom' ? 'custom' : 'default',
                          };
                        });
                      }}
                      className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[13px] text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <option value="off">OFF</option>
                      <option value="default">{t.matrixTriageDefault}</option>
                      <option value="custom">{t.matrixTriageCustom}</option>
                    </select>
                  </td>

                  <td className="px-3 py-3.5" onClick={(e) => e.stopPropagation()}>
                    <select
                      aria-label={`${ws.name} Domain Docs`}
                      disabled={disabled}
                      value={c.domainLayout}
                      onChange={(e) => {
                        const domainLayout = e.target.value as DomainLayout;
                        onSelectWorkspace(ws.id);
                        onUpdateDraft(ws.id, (prev) => ({ ...prev, domainLayout }));
                      }}
                      className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[13px] text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <option value="single">Single-context</option>
                      <option value="multi">Multi-context</option>
                    </select>
                  </td>

                  <td className="px-4 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {v.hasErrors && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-1 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/35">
                          <AlertTriangle className="h-3 w-3" />
                          {t.matrixError}
                        </span>
                      )}
                      {p.lockedCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-orange-500/15 px-2 py-1 font-mono text-[11px] font-semibold text-orange-300 ring-1 ring-orange-500/35">
                          <Lock className="h-3 w-3" />
                          LOCKED
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenInWorkbench(ws.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:border-blue-500/50 hover:text-white"
                      >
                        {p.changedCount > 0 ? (
                          <span className="text-amber-300">{t.matrixReview(p.changedCount)}</span>
                        ) : (
                          <span>{t.matrixOpen}</span>
                        )}
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

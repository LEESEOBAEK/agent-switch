import { useState } from 'react';
import { AlertTriangle, ArrowUpRight, FolderGit2, Lock, Sparkles } from 'lucide-react';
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

function HealthPill({ health }: { health: Workspace['health'] }) {
  if (health === 'healthy') {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/30">
        정상
      </span>
    );
  }
  if (health === 'stale_disk') {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-200 ring-1 ring-amber-500/35">
        외부 충돌
      </span>
    );
  }
  if (health === 'parse_warning') {
    return (
      <span className="inline-flex items-center rounded-full bg-orange-500/15 px-2.5 py-0.5 text-xs font-medium text-orange-200 ring-1 ring-orange-500/35">
        파싱 경고
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-medium text-rose-200 ring-1 ring-rose-500/35">
      경로 없음
    </span>
  );
}

export function MatrixView({
  workspaces,
  activeWorkspaceId,
  presets,
  onSelectWorkspace,
  onOpenInWorkbench,
  onUpdateDraft,
  onApplyPreset,
}: {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  presets: Preset[];
  onSelectWorkspace: (wsId: string) => void;
  onOpenInWorkbench: (wsId: string) => void;
  onUpdateDraft: (wsId: string, updater: (cfg: SwitchConfig) => SwitchConfig) => void;
  onApplyPreset: (wsId: string, presetId: string) => void;
}) {
  const [selectedPresetId, setSelectedPresetId] = useState<string>(presets[0]?.id ?? 'my-default');
  const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];
  const effectivePresetId = presets.some((p) => p.id === selectedPresetId)
    ? selectedPresetId
    : presets[0]?.id ?? 'my-default';

  return (
    <div className="mx-auto w-full max-w-7xl px-5 py-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-zinc-50">전체 Workspace 비교 (Matrix)</h1>
          <p className="mt-1 text-[13px] text-zinc-400">
            행을 클릭해 대상 Workspace를 선택하고, 프리셋을 일괄 불러오거나 셀에서 바로 토글한 뒤 Workbench에서 Apply Plan을 확인합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="적용할 프리셋 선택"
            value={effectivePresetId}
            onChange={(e) => setSelectedPresetId(e.target.value)}
            className="cursor-pointer rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-[13px] font-medium text-zinc-100"
          >
            {presets.map((pr) => (
              <option key={pr.id} value={pr.id}>
                {pr.name}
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
            &ldquo;{activeWs?.name}&rdquo;에 적용
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-zinc-800/90 bg-[#0d0e12]">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-zinc-800 bg-zinc-900/75 text-xs font-semibold text-zinc-300">
              <th className="px-4 py-3.5">Workspace</th>
              <th className="px-3 py-3.5">상태</th>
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
                  onClick={() => onSelectWorkspace(ws.id)}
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
                    <HealthPill health={ws.health} />
                  </td>

                  <td className="px-3 py-3.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      disabled={disabled || agentsLocked}
                      title={agentsLocked ? '파싱 경고로 자동 수정 잠김' : undefined}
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
                      title={claudeLocked ? '파싱 경고로 자동 수정 잠김' : undefined}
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
                      <option value="default">기본 5종</option>
                      <option value="custom">커스텀</option>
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
                          오류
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
                          <span className="text-amber-300">{p.changedCount}건 검토</span>
                        ) : (
                          <span>열기</span>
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

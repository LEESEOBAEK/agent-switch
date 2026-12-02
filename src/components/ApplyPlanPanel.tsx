import { AlertTriangle, Check, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import type { ApplyPlan, ValidationErrors, Workspace } from '../shared/apply-plan';
import { localizePlanNote, UI_COPY, type Locale } from '../lib/i18n';
import { DiffViewer, OpBadge } from './ui';

export function ApplyPlanPanel({
  workspace,
  plan,
  validation,
  selectedDiffPath,
  locale = 'en',
  inDrawer = false,
  onSelectDiffPath,
  onApplyPlan,
  onRequestRescan,
  onRevertDraft,
}: {
  workspace: Workspace;
  plan: ApplyPlan;
  validation: ValidationErrors;
  selectedDiffPath: string;
  locale?: Locale;
  inDrawer?: boolean;
  onSelectDiffPath: (path: string) => void;
  onApplyPlan: () => void;
  onRequestRescan: () => void;
  onRevertDraft: () => void;
}) {
  const t = UI_COPY[locale];
  const selectedItem =
    plan.items.find((i) => i.path === selectedDiffPath) ??
    plan.items.find((i) => i.op !== 'UNCHANGED') ??
    plan.items[0];

  const isMissing = workspace.health === 'missing_path';
  const isStale = workspace.health === 'stale_disk';
  const isDeleteOnly = plan.deletes > 0 && plan.creates === 0 && plan.updates === 0;
  const isApplyDisabled = isMissing || validation.hasErrors || plan.changedCount === 0;
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform);
  const shortcutLabel = isMac ? '⌘↵' : 'Ctrl+↵';

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Pinned Header (hides duplicate title inside Drawer) */}
      <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
        <div>
          {!inDrawer && (
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">Apply Plan</h2>
          )}
          <p className={`${inDrawer ? '' : 'mt-0.5'} text-[13px] text-zinc-400`}>
            {isMissing ? (
              <span className="text-rose-400">{t.planMissing}</span>
            ) : isStale ? (
              <span className="text-amber-300">{t.planStale}</span>
            ) : plan.changedCount > 0 ? (
              <span>
                <strong className="text-amber-300">{t.planChangedCount(plan.changedCount)}</strong>
                {t.planChangedSuffix}
              </span>
            ) : (
              <span className="text-emerald-400">{t.planSynced}</span>
            )}
          </p>
        </div>

        {plan.changedCount > 0 && !isMissing && (
          <div className="flex items-center gap-2 font-mono text-xs font-medium">
            {plan.creates > 0 && <span className="text-emerald-400">+{plan.creates}</span>}
            {plan.updates > 0 && <span className="text-blue-400">~{plan.updates}</span>}
            {plan.deletes > 0 && <span className="text-rose-400">-{plan.deletes}</span>}
          </div>
        )}
      </div>

      {/* Inline Warnings */}
      {validation.hasErrors && (
        <div className="mb-2.5 flex shrink-0 items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-[13px] text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{t.planValidationError}</span>
        </div>
      )}

      {plan.lockedCount > 0 && (
        <div className="mb-2.5 flex shrink-0 items-start gap-2 rounded-lg border border-orange-500/35 bg-orange-500/12 px-3 py-2 text-[13px] text-orange-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-400" />
          <span>{t.planLockedWarn(plan.lockedCount)}</span>
        </div>
      )}

      {/* Compact Capped File List */}
      <div className="mb-3 max-h-[228px] shrink-0 space-y-1 overflow-y-auto pr-0.5">
        {plan.items.map((item) => {
          const isSel = selectedItem?.path === item.path;
          return (
            <button
              key={item.path}
              type="button"
              aria-current={isSel ? 'true' : undefined}
              onClick={() => onSelectDiffPath(item.path)}
              className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition ${
                isSel
                  ? 'border-blue-500/50 bg-blue-500/12 text-zinc-50'
                  : 'border-zinc-800/80 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700 hover:text-white'
              }`}
            >
              <span className="truncate font-mono text-[13px]">{item.path}</span>
              <div className="flex shrink-0 items-center gap-2">
                {(item.additions > 0 || item.deletions > 0) && (
                  <span className="font-mono text-xs">
                    {item.additions > 0 && <span className="text-emerald-400">+{item.additions}</span>}
                    {item.additions > 0 && item.deletions > 0 && ' '}
                    {item.deletions > 0 && <span className="text-rose-400">-{item.deletions}</span>}
                  </span>
                )}
                <OpBadge op={item.op} />
              </div>
            </button>
          );
        })}
      </div>

      {/* Dedicated Scrollable Diff Viewport */}
      {selectedItem && (
        <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
          <DiffViewer
            lines={selectedItem.diff}
            note={localizePlanNote(selectedItem.note, locale)}
            op={selectedItem.op}
            locale={locale}
            compact
          />
        </div>
      )}

      {/* Pinned Footer CTA Bar */}
      <div className="mt-3 flex shrink-0 items-center gap-2 border-t border-zinc-800/80 pt-3">
        {plan.changedCount > 0 && !isMissing && (
          <button
            type="button"
            onClick={onRevertDraft}
            className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-700 px-3 py-2.5 text-[13px] font-medium text-zinc-300 transition hover:bg-zinc-900 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t.revertChanges}
          </button>
        )}

        {isStale ? (
          <button
            type="button"
            onClick={onRequestRescan}
            className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-amber-400 px-3.5 py-2.5 text-[13px] font-semibold text-zinc-950 shadow-sm transition hover:bg-amber-300"
          >
            <RefreshCw className="h-4 w-4" />
            {t.planRescanCta}
          </button>
        ) : (
          <button
            type="button"
            disabled={isApplyDisabled}
            onClick={onApplyPlan}
            className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2.5 text-[13px] font-semibold text-white shadow-sm transition disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500 ${
              isDeleteOnly && !isApplyDisabled
                ? 'bg-rose-600 hover:bg-rose-500'
                : 'bg-blue-600 hover:bg-blue-500'
            }`}
          >
            {isDeleteOnly && !isApplyDisabled ? (
              <Trash2 className="h-4 w-4 shrink-0" />
            ) : (
              <Check className="h-4 w-4 shrink-0" />
            )}
            <span>
              {validation.hasErrors
                ? t.planFixErrorsCta
                : isDeleteOnly
                  ? t.planDeleteCta(plan.deletes)
                  : plan.changedCount > 0
                    ? t.planApplyCta(plan.changedCount)
                    : t.planNoChangesCta}
            </span>
            {!isApplyDisabled && (
              <kbd className="hidden rounded bg-black/25 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white/80 sm:inline">
                {shortcutLabel}
              </kbd>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

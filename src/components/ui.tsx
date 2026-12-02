import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { DiffLine, FileOperation } from '../shared/apply-plan';
import { UI_COPY, type Locale } from '../lib/i18n';
import { FilePenLine, Lock, ShieldCheck, Trash2, WrapText, X } from 'lucide-react';

// LIFO overlay stack so Escape only closes the topmost overlay & body scroll locks cleanly (P0-OVL-1)
const overlayStack: symbol[] = [];
let savedBodyOverflow: string | null = null;

function pushOverlay(id: symbol) {
  if (overlayStack.length === 0 && typeof document !== 'undefined') {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  overlayStack.push(id);
}

function popOverlay(id: symbol) {
  const idx = overlayStack.lastIndexOf(id);
  if (idx !== -1) overlayStack.splice(idx, 1);
  if (overlayStack.length === 0 && typeof document !== 'undefined' && savedBodyOverflow !== null) {
    document.body.style.overflow = savedBodyOverflow;
    savedBodyOverflow = null;
  }
}

function isTopOverlay(id: symbol): boolean {
  return overlayStack.length > 0 && overlayStack[overlayStack.length - 1] === id;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function trapFocusInContainer(e: KeyboardEvent, container: HTMLElement | null) {
  if (e.key !== 'Tab' || !container) return;
  const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null
  );
  if (focusables.length === 0) {
    e.preventDefault();
    container.focus();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement as HTMLElement | null;
  if (e.shiftKey) {
    if (!active || active === first || !container.contains(active)) {
      e.preventDefault();
      last.focus();
    }
  } else if (!active || active === last || !container.contains(active)) {
    e.preventDefault();
    first.focus();
  }
}

export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  size = 'md',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
}) {
  const trackSize = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11';
  const knobSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';
  const knobShift = size === 'sm' ? 'translate-x-4' : 'translate-x-5';

  return (
    <button
      type="button"
      role="switch"
      disabled={disabled}
      aria-checked={checked}
      aria-label={label}
      onClick={() => !disabled && onChange(!checked)}
      className={`relative inline-flex ${trackSize} shrink-0 items-center rounded-full border border-transparent transition-colors duration-150 ${
        disabled
          ? 'cursor-not-allowed bg-zinc-800 opacity-50'
          : checked
            ? 'cursor-pointer bg-blue-500'
            : 'cursor-pointer bg-zinc-700/80 hover:bg-zinc-600/80'
      }`}
    >
      <span
        className={`pointer-events-none inline-block ${knobSize} transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? knobShift : 'translate-x-1'
        }`}
      />
    </button>
  );
}

const OP_STYLES: Record<FileOperation, { label: string; cls: string }> = {
  CREATE: {
    label: 'CREATE',
    cls: 'bg-emerald-500/15 text-emerald-400 ring-1 ring-inset ring-emerald-500/30',
  },
  UPDATE_SECTION: {
    label: 'SECTION',
    cls: 'bg-blue-500/15 text-blue-400 ring-1 ring-inset ring-blue-500/30',
  },
  UPDATE_FILE: {
    label: 'UPDATE',
    cls: 'bg-amber-500/15 text-amber-400 ring-1 ring-inset ring-amber-500/30',
  },
  DELETE: {
    label: 'DELETE',
    cls: 'bg-rose-500/15 text-rose-400 ring-1 ring-inset ring-rose-500/30',
  },
  LOCKED: {
    label: 'LOCKED',
    cls: 'bg-orange-500/15 text-orange-300 ring-1 ring-inset ring-orange-500/40',
  },
  UNCHANGED: {
    label: 'SYNCED',
    cls: 'bg-zinc-800 text-zinc-400 ring-1 ring-inset ring-zinc-700/70',
  },
};

export function OpBadge({ op }: { op: FileOperation }) {
  const { label, cls } = OP_STYLES[op];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wide ${cls}`}
    >
      {op === 'LOCKED' && <Lock className="h-3 w-3" />}
      {label}
    </span>
  );
}

export function DiffViewer({
  lines,
  note,
  op,
  compact = false,
  locale = 'en',
}: {
  lines: DiffLine[];
  note?: string;
  op?: FileOperation;
  compact?: boolean;
  locale?: Locale;
}) {
  const [wrap, setWrap] = useState(true);
  const t = UI_COPY[locale];

  const HeaderIcon =
    op === 'LOCKED' ? (
      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-orange-400" />
    ) : op === 'DELETE' ? (
      <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
    ) : op === 'UPDATE_FILE' ? (
      <FilePenLine className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
    ) : (
      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
    );

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-zinc-800 bg-[#08090c]">
      <div className="flex items-start justify-between gap-2 border-b border-zinc-800/90 bg-zinc-900/75 px-3.5 py-2 text-[13px] text-zinc-300">
        <div className="flex min-w-0 items-start gap-2">
          {HeaderIcon}
          <span className="leading-snug">{note ?? t.diffPreview}</span>
        </div>
        <button
          type="button"
          onClick={() => setWrap((w) => !w)}
          aria-pressed={wrap}
          title={wrap ? t.wrapToScroll : t.wrapToWrap}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium transition ${
            wrap
              ? 'border-blue-500/40 bg-blue-500/15 text-blue-200'
              : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <WrapText className="h-3.5 w-3.5" />
          <span>{t.wrapToggle}</span>
        </button>
      </div>
      <div className={`overflow-x-auto font-mono ${compact ? 'text-[12.5px] leading-6' : 'text-[13px] leading-6'}`}>
        {lines.map((line, idx) => {
          if (line.type === 'hdr') {
            return (
              <div
                key={idx}
                className="border-y border-blue-500/25 bg-blue-500/12 px-3.5 py-1.5 text-xs font-medium text-blue-200"
              >
                {line.text}
              </div>
            );
          }

          const rowCls =
            line.type === 'add'
              ? 'bg-emerald-500/15 text-emerald-200'
              : line.type === 'del'
                ? 'bg-rose-500/15 text-rose-200'
                : 'text-zinc-300';

          const sign = line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' ';
          const signCls =
            line.type === 'add'
              ? 'text-emerald-400'
              : line.type === 'del'
                ? 'text-rose-400'
                : 'text-zinc-500';

          return (
            <div
              key={idx}
              className={`flex ${wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'} ${rowCls}`}
            >
              <span className="w-9 shrink-0 select-none border-r border-zinc-800/80 pr-2 text-right text-[11px] text-zinc-500">
                {line.oldLine ?? ''}
              </span>
              <span className="w-9 shrink-0 select-none border-r border-zinc-800/80 pr-2 text-right text-[11px] text-zinc-500">
                {line.newLine ?? ''}
              </span>
              <span className={`w-6 shrink-0 select-none text-center font-semibold ${signCls}`}>{sign}</span>
              <span className="min-w-0 flex-1 pr-3">{line.text}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Dialog({
  open,
  title,
  closeLabel = 'Close',
  onClose,
  maxWidthClass = 'max-w-md',
  children,
}: {
  open: boolean;
  title: string;
  closeLabel?: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const overlayId = Symbol('dialog');
    pushOverlay(overlayId);

    // Move initial focus inside Dialog if not already focused inside (P2-OVL-3).
    // Prefer form controls over the header close button, which appears first in DOM order.
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      const firstFocusable =
        panel.querySelector<HTMLElement>(
          'input:not([disabled]), textarea:not([disabled]), select:not([disabled])'
        ) ?? panel.querySelector<HTMLElement>('button:not([disabled])');
      (firstFocusable ?? panel).focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTopOverlay(overlayId)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      } else if (e.key === 'Tab') {
        trapFocusInContainer(e, panelRef.current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      popOverlay(overlayId);
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`w-full ${maxWidthClass} rounded-xl border border-zinc-700/80 bg-zinc-900 p-5 text-[13px] text-zinc-200 shadow-2xl ring-1 ring-white/10 focus:outline-none`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3.5 flex items-center justify-between gap-3">
          <h3 id={titleId} className="text-[15px] font-semibold text-zinc-50">
            {title}
          </h3>
          <button
            type="button"
            aria-label={closeLabel}
            onClick={onClose}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Drawer({
  open,
  title,
  closeLabel = 'Close',
  side = 'right',
  widthClass = 'w-[min(480px,100vw)]',
  bodyScrollable = true,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  closeLabel?: string;
  side?: 'left' | 'right';
  widthClass?: string;
  bodyScrollable?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const overlayId = Symbol('drawer');
    pushOverlay(overlayId);

    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      const firstFocusable = panel.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (firstFocusable ?? panel).focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTopOverlay(overlayId)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      } else if (e.key === 'Tab') {
        trapFocusInContainer(e, panelRef.current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      popOverlay(overlayId);
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 z-40 flex bg-black/65 backdrop-blur-xs ${
        side === 'left' ? 'justify-start' : 'justify-end'
      }`}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`flex h-full ${widthClass} flex-col bg-[#0a0a0d] p-4 shadow-2xl focus:outline-none ${
          side === 'left' ? 'border-r border-zinc-800' : 'border-l border-zinc-800'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex shrink-0 items-center justify-between border-b border-zinc-800/80 pb-2.5">
          <h2 id={titleId} className="text-sm font-semibold text-zinc-100">
            {title}
          </h2>
          <button
            type="button"
            aria-label={closeLabel}
            onClick={onClose}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-zinc-800 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className={`min-h-0 flex-1 ${bodyScrollable ? 'overflow-y-auto' : 'overflow-hidden'}`}>
          {children}
        </div>
      </div>
    </div>
  );
}

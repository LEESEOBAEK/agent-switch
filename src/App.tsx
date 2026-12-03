import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  FileCode2,
  FileDiff,
  FlaskConical,
  FolderGit2,
  FolderX,
  GitBranch,
  GitPullRequestDraft,
  Languages,
  Layers,
  Lock,
  PanelLeft,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Tag,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  BUILTIN_PRESETS,
  cloneSwitchConfig,
  computeApplyPlan,
  createInitialWorkspaces,
  isEntryFileLocked,
  TRIAGE_LABEL_META,
  validateSwitchConfig,
  type DomainLayout,
  type IssueTrackerKind,
  type Preset,
  type SwitchConfig,
  type TriageLabelsMap,
  type Workspace,
  type WorkspaceHealth,
} from './shared/apply-plan';
import {
  apiApplyWorkspacePlan,
  apiCreatePreset,
  apiDeletePreset,
  apiPruneMissingWorkspaces,
  apiRegisterWorkspace,
  apiRelocateWorkspace,
  apiRemoveWorkspace,
  apiRenameWorkspace,
  apiRescanWorkspace,
  fetchBootstrap,
  hydrateWorkspace,
} from './lib/api-client';
import {
  loadInitialLocale,
  localizePreset,
  localizeValidationError,
  saveLocale,
  UI_COPY,
  type Locale,
} from './lib/i18n';
import { ApplyPlanPanel } from './components/ApplyPlanPanel';
import { MatrixView } from './components/MatrixView';
import { Dialog, Drawer, OpBadge, Switch } from './components/ui';

type ViewMode = 'workbench' | 'matrix';
type ToastTone = 'success' | 'warning' | 'error';

interface ToastState {
  message: string;
  tone: ToastTone;
}

const TRACKERS: Array<{ id: IssueTrackerKind; label: string }> = [
  { id: 'local', label: 'Local Markdown' },
  { id: 'github', label: 'GitHub' },
  { id: 'gitlab', label: 'GitLab' },
  { id: 'other', label: 'Other' },
];

function isSameSwitchConfig(a: SwitchConfig, b: SwitchConfig): boolean {
  if (
    a.entryAgents !== b.entryAgents ||
    a.entryClaude !== b.entryClaude ||
    a.tracker !== b.tracker ||
    a.prTriage !== b.prTriage ||
    a.triageEnabled !== b.triageEnabled ||
    a.triageMode !== b.triageMode ||
    a.domainLayout !== b.domainLayout
  ) {
    return false;
  }
  if (a.domainLayout === 'multi' && a.contexts.trim() !== b.contexts.trim()) {
    return false;
  }
  if (a.triageEnabled && a.triageMode === 'custom') {
    for (const item of TRIAGE_LABEL_META) {
      if (a.labels[item.key] !== b.labels[item.key]) return false;
    }
  }
  return true;
}

export function App() {
  const [locale, setLocale] = useState<Locale>(loadInitialLocale);
  const t = UI_COPY[locale];

  const [view, setView] = useState<ViewMode>('workbench');
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [bootstrapping, setBootstrapping] = useState<boolean>(true);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>('');
  const [presets, setPresets] = useState<Preset[]>(() =>
    BUILTIN_PRESETS.map((p) => ({ ...p, config: cloneSwitchConfig(p.config) }))
  );
  const [apiConnected, setApiConnected] = useState<boolean>(false);
  const [apiOfflineError, setApiOfflineError] = useState<string | null>(null);
  const [selectedDiffPath, setSelectedDiffPath] = useState<string>('AGENTS.md');
  const [applyDrawerOpen, setApplyDrawerOpen] = useState(false);
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const [simMenuOpen, setSimMenuOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Modals
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [presetNameTouched, setPresetNameTouched] = useState(false);
  const [wsModalOpen, setWsModalOpen] = useState(false);
  const [wsPathInput, setWsPathInput] = useState('');
  const [wsPathTouched, setWsPathTouched] = useState(false);
  const [relocateModalOpen, setRelocateModalOpen] = useState(false);
  const [relocatePathInput, setRelocatePathInput] = useState('');
  const [relocatePathTouched, setRelocatePathTouched] = useState(false);
  const [rescanConfirmWsId, setRescanConfirmWsId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  const simMenuRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    saveLocale(locale);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const toggleLocale = () => setLocale((prev) => (prev === 'en' ? 'ko' : 'en'));

  const activeWorkspace = workspaces.find((w) => w.id === selectedWorkspaceId) ?? workspaces[0];
  const cfg = activeWorkspace?.draftConfig;
  const plan = activeWorkspace ? computeApplyPlan(activeWorkspace) : null;
  const validation = cfg
    ? validateSwitchConfig(cfg)
    : { labelErrors: {}, contextsError: undefined, hasErrors: false };
  const isMissing = activeWorkspace?.health === 'missing_path';

  const notify = (message: string, tone: ToastTone = 'success') => setToast({ message, tone });

  const loadFromApi = () => {
    fetchBootstrap()
      .then((data) => {
        if (data.workspaces.length > 0) {
          setWorkspaces(data.workspaces);
          const requestedWs = new URLSearchParams(window.location.search).get('workspace');
          const matched = requestedWs
            ? data.workspaces.find((w) => w.id === requestedWs)
            : undefined;
          setSelectedWorkspaceId(matched?.id ?? data.workspaces[0].id);
        }
        if (data.presets.length > 0) {
          setPresets(data.presets);
        }
        setApiConnected(true);
        setApiOfflineError(null);
        setBootstrapping(false);
      })
      .catch((err) => {
        setApiConnected(false);
        setApiOfflineError(
          err instanceof Error ? err.message : 'Unable to reach local API server (127.0.0.1:4311).'
        );
        setWorkspaces((prev) => {
          if (prev.length > 0) return prev;
          const fallback = createInitialWorkspaces();
          setSelectedWorkspaceId(fallback[0].id);
          return fallback;
        });
        setBootstrapping(false);
      });
  };

  // Hydrate real local Workspaces & Presets from Local API on mount (Ticket 15)
  useEffect(() => {
    loadFromApi();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Close simulator popover on outside click or Escape (Issue 05)
  useEffect(() => {
    if (!simMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (simMenuRef.current && !simMenuRef.current.contains(e.target as Node)) {
        setSimMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSimMenuOpen(false);
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [simMenuOpen]);

  // Select workspace and auto-focus its first modified file (Issue 08)
  const handleSelectWorkspace = (wsId: string) => {
    setEditingName(false);
    setSelectedWorkspaceId(wsId);
    const target = workspaces.find((w) => w.id === wsId);
    if (target) {
      const targetPlan = computeApplyPlan(target);
      const firstChanged = targetPlan.items.find((i) => i.op !== 'UNCHANGED');
      setSelectedDiffPath(firstChanged?.path ?? 'AGENTS.md');
    }
  };

  useEffect(() => {
    if (editingName) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [editingName]);

  const updateWorkspace = (wsId: string, updater: (ws: Workspace) => Workspace) => {
    setWorkspaces((prev) => prev.map((w) => (w.id === wsId ? updater(w) : w)));
  };

  const handleUpdateDraft = (
    wsId: string,
    updater: (prev: SwitchConfig) => SwitchConfig,
    focusPath?: string
  ) => {
    updateWorkspace(wsId, (ws) => ({
      ...ws,
      lastFailureReport: null,
      draftConfig: updater(ws.draftConfig),
    }));
    if (focusPath) {
      setSelectedDiffPath(focusPath);
    }
  };

  const updateDraftFields = (partial: Partial<SwitchConfig>, focusPath?: string) => {
    if (!activeWorkspace) return;
    handleUpdateDraft(activeWorkspace.id, (prev) => ({ ...prev, ...partial }), focusPath);
  };

  const patchLabel = (key: keyof TriageLabelsMap, value: string) => {
    if (!activeWorkspace) return;
    handleUpdateDraft(
      activeWorkspace.id,
      (prev) => ({
        ...prev,
        labels: { ...prev.labels, [key]: value },
      }),
      'docs/agents/triage-labels.md'
    );
  };

  const handleApplyPreset = (wsId: string, presetId: string) => {
    const preset = presets.find((p) => p.id === presetId);
    const ws = workspaces.find((w) => w.id === wsId);
    if (!preset || !ws || ws.health === 'missing_path') return;
    const nextWs: Workspace = {
      ...ws,
      lastFailureReport: null,
      draftConfig: cloneSwitchConfig(preset.config),
    };
    updateWorkspace(wsId, () => nextWs);
    const nextPlan = computeApplyPlan(nextWs);
    const firstChanged = nextPlan.items.find((i) => i.op !== 'UNCHANGED');
    if (firstChanged) setSelectedDiffPath(firstChanged.path);
    setNavDrawerOpen(false);
    notify(t.toastPresetLoaded(localizePreset(preset, locale).name, ws.name), 'success');
  };

  const handleDeleteCustomPreset = async (presetId: string) => {
    const target = presets.find((p) => p.id === presetId);
    if (!target || target.builtin) return;
    if (apiConnected) {
      try {
        await apiDeletePreset(presetId);
      } catch (err) {
        notify(err instanceof Error ? err.message : t.toastPresetDeleteFail, 'error');
        return;
      }
    }
    setPresets((prev) => prev.filter((p) => p.id !== presetId));
    notify(t.toastPresetDeleted(target.name), 'warning');
  };

  const executeRescan = async (wsId: string, preserveDraft: boolean) => {
    const ws = workspaces.find((w) => w.id === wsId);
    if (!ws) return;

    if (apiConnected) {
      try {
        const refreshed = await apiRescanWorkspace(
          wsId,
          preserveDraft ? ws.draftConfig : undefined
        );
        updateWorkspace(wsId, () => refreshed);
        setRescanConfirmWsId(null);
        notify(
          preserveDraft ? t.toastRescanKeep(refreshed.name) : t.toastRescanReset(refreshed.name),
          'success'
        );
        return;
      } catch (err) {
        notify(err instanceof Error ? err.message : t.toastRescanFail, 'error');
        setRescanConfirmWsId(null);
        return;
      }
    }

    updateWorkspace(wsId, (item) => ({
      ...item,
      health: item.health === 'missing_path' ? 'missing_path' : 'healthy',
      parseWarningFiles: undefined,
      simulatePartialFail: false,
      lastFailureReport: null,
      draftConfig: preserveDraft ? item.draftConfig : cloneSwitchConfig(item.diskConfig),
    }));
    setRescanConfirmWsId(null);
    notify(
      preserveDraft ? t.toastRescanKeep(ws.name) : t.toastRescanReset(ws.name),
      'success'
    );
  };

  // EC-1: Prompt user before silently discarding dirty edits on re-scan (Issue 04)
  const handleRequestRescan = (wsId: string) => {
    const ws = workspaces.find((w) => w.id === wsId);
    if (!ws) return;
    const wsPlan = computeApplyPlan(ws);
    if (wsPlan.changedCount > 0) {
      setRescanConfirmWsId(wsId);
      return;
    }
    void executeRescan(wsId, false);
  };

  const handleApplyPlan = async (wsId: string) => {
    const ws = workspaces.find((w) => w.id === wsId);
    if (!ws) return;

    if (ws.health === 'stale_disk') {
      notify(t.toastStaleAbort, 'warning');
      return;
    }

    const currentPlan = computeApplyPlan(ws);
    const currentValidation = validateSwitchConfig(ws.draftConfig);
    if (currentPlan.changedCount === 0 || currentValidation.hasErrors || ws.health === 'missing_path') {
      return;
    }

    if (apiConnected && !ws.simulatePartialFail) {
      try {
        const res = await apiApplyWorkspacePlan(wsId, ws.draftConfig, ws.fileHashes ?? {});
        if (res.status === 'stale_disk') {
          updateWorkspace(wsId, (item) => ({
            ...hydrateWorkspace(res.workspace, item.draftConfig),
            health: 'stale_disk',
          }));
          notify(t.toastStalePaths(res.conflictingPaths.join(', ')), 'warning');
          return;
        }
        if (res.status === 'partial_failure') {
          updateWorkspace(wsId, () => ({
            ...hydrateWorkspace(res.workspace),
            lastFailureReport: { succeeded: res.succeeded, failed: res.failed },
          }));
          setApplyDrawerOpen(false);
          notify(t.toastPartialFail(ws.name), 'error');
          return;
        }
        if (res.status === 'validation_error') {
          notify(t.toastValidationErr, 'error');
          return;
        }
        updateWorkspace(wsId, () => hydrateWorkspace(res.workspace));
        setApplyDrawerOpen(false);
        notify(t.toastApplied(ws.name, res.appliedPaths.length), 'success');
        return;
      } catch (err) {
        notify(err instanceof Error ? err.message : t.toastApplyFail, 'error');
        return;
      }
    }

    if (ws.simulatePartialFail) {
      const actionable = currentPlan.items.filter((i) => i.op !== 'UNCHANGED' && i.op !== 'LOCKED');
      const failedItem = actionable[actionable.length - 1];
      const succeeded = actionable.slice(0, -1).map((i) => i.path);
      updateWorkspace(wsId, (item) => ({
        ...item,
        simulatePartialFail: false,
        lastFailureReport: {
          succeeded,
          failed: [{ path: failedItem.path, reason: 'EACCES: permission denied (locked)' }],
        },
        draftConfig: cloneSwitchConfig(item.diskConfig),
      }));
      setApplyDrawerOpen(false);
      notify(t.toastPartialFail(ws.name), 'error');
      return;
    }

    updateWorkspace(wsId, (item) => ({
      ...item,
      lastFailureReport: null,
      diskConfig: cloneSwitchConfig(item.draftConfig),
    }));
    setApplyDrawerOpen(false);
    notify(t.toastApplied(ws.name, currentPlan.changedCount), 'success');
  };

  const handleRevertDraft = (wsId: string) => {
    const ws = workspaces.find((w) => w.id === wsId);
    if (!ws) return;
    updateWorkspace(wsId, (item) => ({
      ...item,
      lastFailureReport: null,
      draftConfig: cloneSwitchConfig(item.diskConfig),
    }));
    notify(t.toastReverted(ws.name), 'warning');
  };

  // Global ⌘/Ctrl + Enter shortcut to apply plan
  const anyModalOpen =
    presetModalOpen || wsModalOpen || relocateModalOpen || Boolean(rescanConfirmWsId);
  const canApplyActive =
    Boolean(activeWorkspace) &&
    Boolean(plan) &&
    view === 'workbench' &&
    !anyModalOpen &&
    !navDrawerOpen &&
    !isMissing &&
    activeWorkspace.health !== 'stale_disk' &&
    !validation.hasErrors &&
    (plan?.changedCount ?? 0) > 0;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && canApplyActive && activeWorkspace) {
        e.preventDefault();
        void handleApplyPlan(activeWorkspace.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Modal validation states
  const trimmedPresetName = presetNameInput.trim();
  const presetNameError = !trimmedPresetName
    ? t.presetNameEmpty
    : presets.some((p) => p.name.toLowerCase() === trimmedPresetName.toLowerCase())
      ? t.presetNameDup
      : null;

  const trimmedWsPath = wsPathInput.trim();
  const wsPathError = !trimmedWsPath
    ? t.wsPathEmpty
    : workspaces.some((w) => w.path.toLowerCase() === trimmedWsPath.toLowerCase())
      ? t.wsPathDup
      : null;

  const trimmedRelocatePath = relocatePathInput.trim();
  const relocatePathError = !trimmedRelocatePath
    ? t.relocatePathEmpty
    : workspaces.some(
          (w) =>
            w.id !== activeWorkspace?.id && w.path.toLowerCase() === trimmedRelocatePath.toLowerCase()
        )
      ? t.relocatePathDup
      : null;

  const handleCreatePreset = async () => {
    setPresetNameTouched(true);
    if (presetNameError || !activeWorkspace) return;
    const snapshot = cloneSwitchConfig(activeWorkspace.draftConfig);
    if (apiConnected) {
      try {
        const created = await apiCreatePreset(trimmedPresetName, snapshot);
        setPresets((prev) => [...prev, created]);
        setPresetModalOpen(false);
        setPresetNameInput('');
        notify(t.toastPresetSaved(created.name), 'success');
        return;
      } catch (err) {
        notify(err instanceof Error ? err.message : t.toastPresetSaveFail, 'error');
        return;
      }
    }
    setPresets((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        name: trimmedPresetName,
        description: `${snapshot.tracker} · ${snapshot.triageEnabled ? snapshot.triageMode : 'no-triage'} · ${snapshot.domainLayout}`,
        config: snapshot,
      },
    ]);
    setPresetModalOpen(false);
    setPresetNameInput('');
    notify(t.toastPresetSaved(trimmedPresetName), 'success');
  };

  const handleAddWorkspace = async () => {
    setWsPathTouched(true);
    if (wsPathError) return;
    if (apiConnected) {
      try {
        const { workspace: created, relocated } = await apiRegisterWorkspace(trimmedWsPath);
        setWorkspaces((prev) =>
          relocated ? prev.map((w) => (w.id === created.id ? created : w)) : [...prev, created]
        );
        setSelectedWorkspaceId(created.id);
        setSelectedDiffPath('AGENTS.md');
        setWsModalOpen(false);
        setNavDrawerOpen(false);
        setView('workbench');
        notify(
          relocated ? t.toastWsAutoRelocated(created.name) : t.toastWsAdded(created.name),
          'success'
        );
        return;
      } catch (err) {
        notify(err instanceof Error ? err.message : t.toastWsAddFail, 'error');
        return;
      }
    }
    const parts = trimmedWsPath.split(/[\\/]/).filter(Boolean);
    const name = parts[parts.length - 1] || `workspace-${workspaces.length + 1}`;
    const emptyCfg: SwitchConfig = {
      entryAgents: false,
      entryClaude: false,
      tracker: 'local',
      prTriage: false,
      triageEnabled: false,
      triageMode: 'default',
      labels: cloneSwitchConfig(BUILTIN_PRESETS[0].config).labels,
      domainLayout: 'single',
      contexts: 'apps/web',
    };
    const newWs: Workspace = {
      id: `ws-${Date.now()}`,
      name,
      path: trimmedWsPath,
      branch: 'main',
      health: 'healthy',
      userEntryPrefix: { 'AGENTS.md': '', 'CLAUDE.md': '' },
      diskConfig: cloneSwitchConfig(emptyCfg),
      draftConfig: cloneSwitchConfig(emptyCfg),
    };
    setWorkspaces((prev) => [...prev, newWs]);
    setSelectedWorkspaceId(newWs.id);
    setSelectedDiffPath('AGENTS.md');
    setWsModalOpen(false);
    setNavDrawerOpen(false);
    setView('workbench');
    notify(t.toastWsAdded(name), 'success');
  };

  const handleRelocateToPath = async (nextPath: string) => {
    if (!activeWorkspace || !nextPath.trim()) return;
    const trimmed = nextPath.trim();
    if (apiConnected) {
      try {
        const relocated = await apiRelocateWorkspace(activeWorkspace.id, trimmed);
        updateWorkspace(activeWorkspace.id, () => relocated);
        setRelocateModalOpen(false);
        notify(t.toastWsRelocated(relocated.name), 'success');
        return;
      } catch (err) {
        notify(err instanceof Error ? err.message : t.toastWsRelocateFail, 'error');
        return;
      }
    }
    const parts = trimmed.split(/[\\/]/).filter(Boolean);
    const fallbackName = parts[parts.length - 1] || activeWorkspace.id;
    updateWorkspace(activeWorkspace.id, (item) => ({
      ...item,
      path: trimmed,
      name: item.displayName || fallbackName,
      health: 'healthy',
      relocationCandidates: undefined,
      lastFailureReport: null,
    }));
    setRelocateModalOpen(false);
    notify(t.toastWsRelocated(activeWorkspace.name), 'success');
  };

  const handleRelocateWorkspace = async () => {
    setRelocatePathTouched(true);
    if (relocatePathError || !activeWorkspace) return;
    await handleRelocateToPath(trimmedRelocatePath);
  };

  const handleSaveWorkspaceName = async (nextDisplayName: string | null) => {
    if (!activeWorkspace) return;
    const trimmed = typeof nextDisplayName === 'string' ? nextDisplayName.trim() : '';
    const payload = trimmed ? trimmed : null;

    if (apiConnected) {
      try {
        const updated = await apiRenameWorkspace(activeWorkspace.id, payload);
        updateWorkspace(activeWorkspace.id, (item) => ({
          ...updated,
          draftConfig: cloneSwitchConfig(item.draftConfig),
        }));
        setEditingName(false);
        notify(
          payload ? t.toastWsRenamed(updated.name) : t.toastWsNameReset(updated.name),
          'success'
        );
        return;
      } catch (err) {
        notify(err instanceof Error ? err.message : t.toastWsRenameFail, 'error');
        return;
      }
    }

    const parts = activeWorkspace.path.split(/[\\/]/).filter(Boolean);
    const fallbackName = parts[parts.length - 1] || activeWorkspace.id;
    const resolvedName = payload || fallbackName;
    updateWorkspace(activeWorkspace.id, (item) => ({
      ...item,
      name: resolvedName,
      displayName: payload ?? undefined,
      displayNameSource: payload ? 'user' : undefined,
    }));
    setEditingName(false);
    notify(
      payload ? t.toastWsRenamed(resolvedName) : t.toastWsNameReset(resolvedName),
      'success'
    );
  };

  const handleRemoveWorkspace = async (wsId: string) => {
    if (workspaces.length <= 1) {
      notify(t.toastWsKeepOne, 'warning');
      return;
    }
    if (apiConnected) {
      try {
        await apiRemoveWorkspace(wsId);
      } catch (err) {
        notify(err instanceof Error ? err.message : t.toastWsRemoveFail, 'error');
        return;
      }
    }
    const remaining = workspaces.filter((w) => w.id !== wsId);
    setWorkspaces(remaining);
    handleSelectWorkspace(remaining[0].id);
    notify(t.toastWsRemoved, 'warning');
  };

  const handlePruneMissingWorkspaces = async () => {
    const missingCount = workspaces.filter((w) => w.health === 'missing_path').length;
    if (missingCount === 0 || workspaces.length <= 1) return;

    if (apiConnected) {
      try {
        const res = await apiPruneMissingWorkspaces();
        if (res.workspaces.length > 0) {
          setWorkspaces(res.workspaces);
          if (!res.workspaces.some((w) => w.id === selectedWorkspaceId)) {
            setSelectedWorkspaceId(res.workspaces[0].id);
          }
        }
        notify(t.toastPruned(res.removedIds.length), 'success');
        return;
      } catch (err) {
        notify(err instanceof Error ? err.message : t.toastPruneFail, 'error');
        return;
      }
    }

    const kept = workspaces.filter((w) => w.health !== 'missing_path');
    const nextList = kept.length > 0 ? kept : workspaces.slice(0, 1);
    const removed = workspaces.length - nextList.length;
    setWorkspaces(nextList);
    if (!nextList.some((w) => w.id === selectedWorkspaceId)) {
      setSelectedWorkspaceId(nextList[0].id);
    }
    notify(t.toastPruned(removed), 'success');
  };

  const triggerEdgeCase = (mode: WorkspaceHealth | 'partial_fail') => {
    if (!activeWorkspace) return;
    setSimMenuOpen(false);
    if (mode === 'partial_fail') {
      updateWorkspace(activeWorkspace.id, (item) => ({
        ...item,
        health: 'healthy',
        simulatePartialFail: true,
        lastFailureReport: null,
      }));
      notify('EC-7 active: toggle any switch and click Apply to simulate partial write failure.', 'warning');
      return;
    }
    updateWorkspace(activeWorkspace.id, (item) => ({
      ...item,
      health: mode,
      parseWarningFiles: mode === 'parse_warning' ? ['AGENTS.md'] : undefined,
      simulatePartialFail: false,
      lastFailureReport: null,
    }));
    if (mode === 'healthy') {
      notify(t.simHealthy, 'success');
    } else if (mode === 'stale_disk') {
      notify(t.simStale, 'warning');
    } else if (mode === 'parse_warning') {
      setSelectedDiffPath('AGENTS.md');
      notify(t.simParse, 'warning');
    } else {
      notify(t.simMissing, 'error');
    }
  };

  if (bootstrapping || !activeWorkspace || !cfg || !plan) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0d] text-sm text-zinc-400">
        {t.loadingWorkspaces}
      </div>
    );
  }

  // Shared Left Rail / Narrow Drawer Navigation Content
  const missingWorkspaceCount = workspaces.filter((w) => w.health === 'missing_path').length;
  const canPruneMissing = missingWorkspaceCount > 0 && workspaces.length > 1;

  const renderWorkspacePresetNav = (inDrawer = false) => (
    <div className="flex h-full flex-col">
      <div className="mb-2.5 flex items-center justify-between gap-1.5 px-1.5">
        <span className="text-xs font-semibold text-zinc-400">{t.workspacesTitle(workspaces.length)}</span>
        <div className="flex items-center gap-1">
          {canPruneMissing && (
            <button
              type="button"
              onClick={() => void handlePruneMissingWorkspaces()}
              title={t.pruneTitle(missingWorkspaceCount)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/12 px-2 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3 w-3" />
              {t.prune}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setWsPathInput('');
              setWsPathTouched(false);
              setWsModalOpen(true);
              if (inDrawer) setNavDrawerOpen(false);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs font-medium text-zinc-200 hover:border-zinc-600 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.add}
          </button>
        </div>
      </div>

      <div className="mb-6 space-y-1.5">
        {workspaces.map((ws) => {
          const wsPlan = computeApplyPlan(ws);
          const isSelected = ws.id === activeWorkspace.id;
          const configured = ws.diskConfig.entryAgents || ws.diskConfig.entryClaude;

          return (
            <button
              key={ws.id}
              type="button"
              aria-current={isSelected ? 'true' : undefined}
              onClick={() => {
                handleSelectWorkspace(ws.id);
                if (inDrawer) setNavDrawerOpen(false);
              }}
              className={`group flex w-full cursor-pointer flex-col gap-1 rounded-lg px-3 py-2.5 text-left transition ${
                isSelected
                  ? 'bg-zinc-800/95 text-white ring-1 ring-zinc-700'
                  : 'text-zinc-300 hover:bg-zinc-900/90 hover:text-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 truncate text-sm font-medium">
                  {ws.health === 'missing_path' ? (
                    <FolderX className="h-4 w-4 shrink-0 text-rose-400" />
                  ) : (
                    <FolderGit2 className="h-4 w-4 shrink-0 text-zinc-400" />
                  )}
                  <span className="truncate">{ws.name}</span>
                </span>

                {ws.health === 'missing_path' ? (
                  <span
                    title={t.missingTitle}
                    className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-rose-200"
                  >
                    {t.missingBadge}
                  </span>
                ) : ws.health === 'stale_disk' || ws.health === 'parse_warning' ? (
                  <span title={ws.health === 'stale_disk' ? t.staleTitle : t.parseWarnTitle}>
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                  </span>
                ) : wsPlan.changedCount > 0 ? (
                  <span
                    title={t.pendingChangesTitle(wsPlan.changedCount)}
                    className="rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300"
                  >
                    {wsPlan.changedCount}
                  </span>
                ) : configured ? (
                  <span
                    title={t.syncedTitle}
                    aria-label={t.syncedTitle}
                    className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400"
                  />
                ) : (
                  <span
                    title={t.unconfiguredTitle}
                    aria-label={t.unconfiguredTitle}
                    className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-zinc-500 bg-transparent"
                  />
                )}
              </div>
              <div className="truncate pl-6 font-mono text-xs text-zinc-400">{ws.path}</div>
            </button>
          );
        })}
      </div>

      {/* Presets */}
      <div className="mt-auto border-t border-zinc-800/80 pt-4">
        <div className="mb-2.5 flex items-center justify-between px-1.5">
          <span className="text-xs font-semibold text-zinc-400">Presets</span>
          <button
            type="button"
            disabled={isMissing}
            onClick={() => {
              setPresetNameInput(`${activeWorkspace.name} custom`);
              setPresetNameTouched(false);
              setPresetModalOpen(true);
              if (inDrawer) setNavDrawerOpen(false);
            }}
            className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-zinc-300 hover:text-blue-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            {t.saveCurrent}
          </button>
        </div>

        <div className="space-y-2">
          {presets.map((preset) => {
            const loc = localizePreset(preset, locale);
            const isMatched = !isMissing && isSameSwitchConfig(cfg, preset.config);
            return (
              <div
                key={preset.id}
                className={`group flex items-stretch gap-1 rounded-lg border transition ${
                  isMatched
                    ? 'border-blue-500/45 bg-blue-500/[0.08]'
                    : 'border-zinc-800/90 bg-zinc-900/60 hover:border-blue-500/45 hover:bg-zinc-900'
                }`}
              >
                <button
                  type="button"
                  disabled={isMissing}
                  aria-pressed={isMatched}
                  onClick={() => handleApplyPreset(activeWorkspace.id, preset.id)}
                  className="min-w-0 flex-1 cursor-pointer px-3 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-[13px] font-medium text-zinc-100">{loc.name}</span>
                    {isMatched && (
                      <span
                        title={t.presetActiveBadge}
                        className="inline-flex shrink-0 items-center text-blue-400"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-zinc-400">{loc.description}</p>
                </button>
                {!preset.builtin && (
                  <button
                    type="button"
                    aria-label={t.deletePresetAria(loc.name)}
                    title={t.deletePresetTitle}
                    onClick={() => handleDeleteCustomPreset(preset.id)}
                    className="flex cursor-pointer items-center px-2.5 text-zinc-400 opacity-70 transition hover:text-rose-400 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  const rescanTargetWs = rescanConfirmWsId
    ? workspaces.find((w) => w.id === rescanConfirmWsId) ?? null
    : null;
  const rescanTargetPlan = rescanTargetWs ? computeApplyPlan(rescanTargetWs) : null;

  const activeSimMode: WorkspaceHealth | 'partial_fail' = activeWorkspace.simulatePartialFail
    ? 'partial_fail'
    : activeWorkspace.health;

  return (
    <div className="flex min-h-screen flex-col bg-[#0a0a0d] text-zinc-100 lg:h-screen lg:overflow-hidden">
      {/* Global Top Bar */}
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-800/80 bg-[#0a0a0d]/95 px-3 backdrop-blur-md sm:px-5">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {/* Compact Brand Mark */}
          <div className={`${view === 'workbench' ? 'hidden sm:flex' : 'flex'} shrink-0 items-center gap-2`}>
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-500/15 text-blue-400 ring-1 ring-blue-500/30">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <span className="hidden whitespace-nowrap text-[15px] font-semibold tracking-tight text-zinc-50 sm:inline">
              Agent Switch
            </span>
          </div>

          {/* Narrow-width Left Control (< lg) */}
          {view === 'workbench' && (
            <button
              type="button"
              onClick={() => setNavDrawerOpen(true)}
              aria-label={t.openNavAria}
              className="inline-flex min-w-[96px] max-w-[165px] cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[13px] font-medium text-zinc-100 transition hover:border-zinc-600 lg:hidden"
            >
              <PanelLeft className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <span className="min-w-0 flex-1 truncate text-left">{activeWorkspace.name}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            </button>
          )}

          <div className="hidden h-4 w-px bg-zinc-800 lg:block" />

          {/* View Switcher */}
          <div className="inline-flex shrink-0 rounded-lg border border-zinc-800 bg-[#08090c] p-0.5">
            <button
              type="button"
              aria-label={t.workbenchView}
              aria-pressed={view === 'workbench'}
              title={t.workbenchView}
              onClick={() => setView('workbench')}
              className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-medium transition ${
                view === 'workbench' ? 'bg-zinc-800 text-white' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Workbench</span>
            </button>
            <button
              type="button"
              aria-label={t.matrixView}
              aria-pressed={view === 'matrix'}
              title={t.matrixView}
              onClick={() => setView('matrix')}
              className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-medium transition ${
                view === 'matrix' ? 'bg-zinc-800 text-white' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Matrix</span>
            </button>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Language Toggle (EN / KO) */}
          <button
            type="button"
            onClick={toggleLocale}
            aria-label={locale === 'en' ? 'Switch language to Korean' : '영어로 전환'}
            title={locale === 'en' ? 'Switch to 한국어' : 'Switch to English'}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:text-white"
          >
            <Languages className="h-3.5 w-3.5 text-zinc-400" />
            <span>{locale === 'en' ? 'EN' : 'KO'}</span>
          </button>

          {/* Edge Case Simulator Menu (DEV-only) */}
          {import.meta.env.DEV && (
            <div ref={simMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setSimMenuOpen((v) => !v)}
                aria-expanded={simMenuOpen}
                aria-haspopup="menu"
                aria-label="Edge Case Simulator"
                title="Edge Case Simulator"
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[13px] font-medium transition ${
                  activeWorkspace.health !== 'healthy' || activeWorkspace.simulatePartialFail
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-zinc-600 hover:text-white'
                }`}
              >
                <FlaskConical className="h-4 w-4" />
                <span className="hidden md:inline">Edge Case</span>
              </button>

              {simMenuOpen && (
                <div
                  role="menu"
                  aria-label="Edge Case Simulator Menu"
                  className="absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-24px)] rounded-xl border border-zinc-700/80 bg-zinc-900 p-2 shadow-2xl ring-1 ring-white/10"
                >
                  <div className="px-2.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    {t.simMenuTitle(activeWorkspace.name)}
                  </div>
                  {(
                    [
                      { id: 'healthy', label: t.simHealthy, desc: t.simHealthyDesc },
                      { id: 'stale_disk', label: t.simStale, desc: t.simStaleDesc },
                      { id: 'parse_warning', label: t.simParse, desc: t.simParseDesc },
                      { id: 'missing_path', label: t.simMissing, desc: t.simMissingDesc },
                      { id: 'partial_fail', label: t.simPartial, desc: t.simPartialDesc },
                    ] as const
                  ).map((opt) => {
                    const isActive = activeSimMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isActive}
                        onClick={() => triggerEdgeCase(opt.id)}
                        className={`flex w-full cursor-pointer items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                          isActive ? 'bg-zinc-800/90 text-white' : 'hover:bg-zinc-800/70'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="block text-[13px] font-medium text-zinc-100">{opt.label}</span>
                          <span className="block text-xs text-zinc-400">{opt.desc}</span>
                        </div>
                        {isActive && <Check className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => handleRequestRescan(activeWorkspace.id)}
            aria-label={t.rescanAria}
            title={t.rescanAria}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[13px] font-medium text-zinc-200 transition hover:border-zinc-600 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">{t.rescan}</span>
          </button>

          {/* Narrow-width Apply Plan Drawer trigger (< xl) */}
          {view === 'workbench' && (
            <button
              type="button"
              aria-label="Apply Plan"
              title="Apply Plan"
              onClick={() => setApplyDrawerOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[13px] font-medium text-zinc-100 transition hover:border-zinc-600 hover:bg-zinc-800 xl:hidden"
            >
              <FileDiff className="h-4 w-4 text-zinc-300" />
              <span className="hidden sm:inline">Apply Plan</span>
              {plan.changedCount > 0 && (
                <span className="rounded-full bg-blue-500/20 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-blue-300">
                  {plan.changedCount}
                </span>
              )}
            </button>
          )}
        </div>
      </header>

      {/* Offline API Banner */}
      {apiOfflineError && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-500/35 bg-amber-500/12 px-4 py-2 text-[13px] text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{t.offlineBanner(apiOfflineError)}</span>
          </div>
          <button
            type="button"
            onClick={loadFromApi}
            className="cursor-pointer rounded-md bg-amber-400 px-3 py-1 text-xs font-semibold text-zinc-950 hover:bg-amber-300"
          >
            {t.reconnect}
          </button>
        </div>
      )}

      {/* Main Content */}
      {view === 'matrix' ? (
        <div className="min-h-0 flex-1 overflow-y-auto bg-[#0f1014]">
          <MatrixView
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspace.id}
            presets={presets}
            locale={locale}
            onSelectWorkspace={handleSelectWorkspace}
            onOpenInWorkbench={(wsId) => {
              handleSelectWorkspace(wsId);
              setView('workbench');
            }}
            onUpdateDraft={(wsId, updater) => handleUpdateDraft(wsId, updater)}
            onApplyPreset={handleApplyPreset}
            onAddWorkspace={() => {
              setWsPathInput('');
              setWsPathTouched(false);
              setWsModalOpen(true);
            }}
          />
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)_390px] 2xl:grid-cols-[260px_minmax(0,1fr)_440px]">
          {/* Left Rail */}
          <aside className="hidden flex-col border-r border-zinc-800/80 bg-[#0a0a0d] p-4 lg:flex lg:overflow-y-auto">
            {renderWorkspacePresetNav(false)}
          </aside>

          {/* Center Pane */}
          <main className="@container flex flex-col border-zinc-800/80 bg-[#0f1014] px-5 py-6 pb-24 sm:px-6 lg:overflow-y-auto xl:border-r xl:pb-10">
            <div className="mx-auto w-full max-w-[820px]">
            <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800/80 pb-5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {editingName ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSaveWorkspaceName(nameDraft);
                      }}
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      <input
                        ref={nameInputRef}
                        type="text"
                        value={nameDraft}
                        onChange={(e) => setNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingName(false);
                          }
                        }}
                        placeholder={t.renameWsPlaceholder}
                        aria-label={t.renameWsAria}
                        className="w-60 max-w-full rounded-lg border border-blue-500/60 bg-zinc-950 px-2.5 py-1 text-base font-semibold text-zinc-50 outline-none ring-2 ring-blue-500/25"
                      />
                      <button
                        type="submit"
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-500"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {t.save}
                      </button>
                      {activeWorkspace.displayName && (
                        <button
                          type="button"
                          onClick={() => void handleSaveWorkspaceName(null)}
                          className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:border-zinc-600 hover:text-white"
                        >
                          {t.renameWsReset}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingName(false)}
                        aria-label={t.cancel}
                        className="inline-flex cursor-pointer items-center rounded-md border border-zinc-800 p-1 text-zinc-400 hover:text-zinc-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
                        {activeWorkspace.name}
                      </h1>
                      <button
                        type="button"
                        onClick={() => {
                          setNameDraft(activeWorkspace.displayName ?? activeWorkspace.name);
                          setEditingName(true);
                        }}
                        aria-label={t.renameWsAria}
                        title={t.renameWsAria}
                        className="inline-flex cursor-pointer items-center rounded-md p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 font-mono text-xs text-zinc-300">
                    <GitBranch className="h-3.5 w-3.5 text-zinc-400" />
                    {activeWorkspace.branch}
                  </span>
                </div>
                <p className="mt-1.5 break-all font-mono text-[13px] text-zinc-400">{activeWorkspace.path}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isMissing}
                  onClick={() => handleApplyPreset(activeWorkspace.id, 'local-default')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-[13px] font-medium text-zinc-100 transition hover:border-zinc-600 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Sparkles className="h-4 w-4 text-blue-400" />
                  {t.defaultPresetBtn}
                </button>
                {plan.changedCount > 0 && !isMissing && (
                  <button
                    type="button"
                    onClick={() => handleRevertDraft(activeWorkspace.id)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 px-3.5 py-2 text-[13px] font-medium text-zinc-300 hover:border-zinc-600 hover:text-white"
                  >
                    <RotateCcw className="h-4 w-4" />
                    {t.revertChanges}
                  </button>
                )}
              </div>
            </div>

            {/* Edge Case Alert Banners */}
            {activeWorkspace.health === 'stale_disk' && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/12 px-4 py-3.5 text-[13px] text-amber-200 @xl:flex-nowrap">
                <div className="flex min-w-0 items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div className="min-w-0">
                    <div className="font-semibold text-amber-100">{t.staleBannerTitle}</div>
                    <p className="mt-0.5 text-amber-200/85">{t.staleBannerBody}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRequestRescan(activeWorkspace.id)}
                  className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg bg-amber-400 px-3.5 py-2 text-[13px] font-semibold text-zinc-950 hover:bg-amber-300"
                >
                  {t.staleBannerCta}
                </button>
              </div>
            )}

            {activeWorkspace.health === 'parse_warning' && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-500/35 bg-orange-500/12 px-4 py-3.5 text-[13px] text-orange-200 @xl:flex-nowrap">
                <div className="flex min-w-0 items-start gap-2.5">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-orange-400" />
                  <div className="min-w-0">
                    <div className="font-semibold text-orange-100">{t.parseBannerTitle}</div>
                    <p className="mt-0.5 text-orange-200/85">
                      <code className="font-mono text-orange-100">
                        {(activeWorkspace.parseWarningFiles ?? ['AGENTS.md']).join(', ')}
                      </code>
                      {t.parseBannerBodyMid}
                      <code className="font-mono">## Agent skills</code>
                      {t.parseBannerBodySuffix}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRequestRescan(activeWorkspace.id)}
                  className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-orange-400/40 bg-orange-500/20 px-3.5 py-2 text-[13px] font-semibold text-orange-100 hover:bg-orange-500/30"
                >
                  {t.parseBannerCta}
                </button>
              </div>
            )}

            {isMissing && (
              <div className="mb-5 flex flex-col gap-3 rounded-xl border border-rose-500/35 bg-rose-500/12 px-4 py-3.5 text-[13px] text-rose-200">
                <div className="flex flex-wrap items-center justify-between gap-3 @xl:flex-nowrap">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <FolderX className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <div className="min-w-0">
                      <div className="font-semibold text-rose-100">{t.missingBannerTitle}</div>
                      <p className="mt-0.5 text-rose-200/85">{t.missingBannerBody}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRelocatePathInput(activeWorkspace.path);
                        setRelocatePathTouched(false);
                        setRelocateModalOpen(true);
                      }}
                      className="cursor-pointer whitespace-nowrap rounded-lg bg-rose-500 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-rose-400"
                    >
                      {t.relocateBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveWorkspace(activeWorkspace.id)}
                      className="cursor-pointer whitespace-nowrap rounded-lg border border-rose-500/40 px-3.5 py-2 text-[13px] font-medium text-rose-200 hover:bg-rose-500/20"
                    >
                      {t.removeBtn}
                    </button>
                  </div>
                </div>

                {activeWorkspace.relocationCandidates &&
                  activeWorkspace.relocationCandidates.length > 0 && (
                    <div className="border-t border-rose-500/25 pt-3">
                      <div className="mb-2 text-xs font-semibold text-rose-100">
                        {t.relocationCandidatesLabel}
                      </div>
                      <div className="flex flex-col gap-1.5">
                        {activeWorkspace.relocationCandidates.map((cand) => (
                          <div
                            key={cand.path}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/25 bg-zinc-950/60 px-3 py-2"
                          >
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <span className="break-all font-mono text-xs text-zinc-100">
                                {cand.path}
                              </span>
                              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[11px] font-medium text-rose-200">
                                {cand.reason === 'git_remote'
                                  ? t.relocationReasonGit
                                  : t.relocationReasonSibling}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleRelocateToPath(cand.path)}
                              className="shrink-0 cursor-pointer rounded-md bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30"
                            >
                              {t.reconnectCandidateBtn}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            )}

            {activeWorkspace.lastFailureReport && (
              <div className="mb-5 rounded-xl border border-rose-500/35 bg-rose-500/12 px-4 py-3.5 text-[13px] text-rose-200">
                <div className="font-semibold text-rose-100">{t.partialFailTitle}</div>
                <div className="mt-2 space-y-1 font-mono text-xs">
                  {activeWorkspace.lastFailureReport.succeeded.map((p) => (
                    <div key={p} className="text-emerald-300">
                      ✓ {p} ({t.succeededTag})
                    </div>
                  ))}
                  {activeWorkspace.lastFailureReport.failed.map((f) => (
                    <div key={f.path} className="text-rose-300">
                      ✕ {f.path} — {f.reason}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4-Axis Switch Config Controls */}
            <div className={`divide-y divide-zinc-800/70 ${isMissing ? 'pointer-events-none opacity-45' : ''}`}>
              {/* 1. Entry Files */}
              <section className="grid grid-cols-1 gap-4 py-6 @2xl:grid-cols-[190px_1fr] @2xl:gap-5">
                <div>
                  <h2 className="flex items-center gap-2 text-[15px] font-semibold text-zinc-100">
                    <FileCode2 className="h-4 w-4 text-zinc-400" />
                    Entry Files
                  </h2>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-400">
                    {t.entryFilesDescPrefix}
                    <code className="text-zinc-200">docs/agents/*.md</code>
                    {t.entryFilesDescSuffix}
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2">
                  {(
                    [
                      { file: 'AGENTS.md' as const, key: 'entryAgents' as const, desc: t.entryAgentsDesc },
                      { file: 'CLAUDE.md' as const, key: 'entryClaude' as const, desc: t.entryClaudeDesc },
                    ] as const
                  ).map((entry) => {
                    const isOn = cfg[entry.key];
                    const hasCustom = Boolean(activeWorkspace.userEntryPrefix[entry.file]);
                    const isLocked = isEntryFileLocked(activeWorkspace, entry.file);

                    return (
                      <div
                        key={entry.file}
                        onClick={() => {
                          if (!isMissing && !isLocked) {
                            updateDraftFields({ [entry.key]: !isOn }, entry.file);
                          }
                        }}
                        className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3.5 transition ${
                          isLocked
                            ? 'border-orange-500/45 bg-orange-500/[0.08]'
                            : isOn
                              ? 'cursor-pointer border-blue-500/45 bg-blue-500/[0.09] hover:border-blue-500/65'
                              : 'cursor-pointer border-zinc-800/90 bg-zinc-900/75 hover:border-zinc-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-semibold text-zinc-50">{entry.file}</span>
                            {isLocked && <OpBadge op="LOCKED" />}
                          </div>
                          <div className="mt-0.5 text-xs text-zinc-400">
                            {isLocked
                              ? t.lockedByParseWarn
                              : hasCustom
                                ? t.userInstructionsPreserved
                                : entry.desc}
                          </div>
                        </div>
                        <div onClick={(e) => e.stopPropagation()}>
                          <Switch
                            checked={isOn}
                            disabled={isMissing || isLocked}
                            onChange={(next) => updateDraftFields({ [entry.key]: next }, entry.file)}
                            label={entry.file}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 2. Issue Tracker */}
              <section className="grid grid-cols-1 gap-4 py-6 @2xl:grid-cols-[190px_1fr] @2xl:gap-5">
                <div>
                  <h2 className="flex items-center gap-2 text-[15px] font-semibold text-zinc-100">
                    <GitPullRequestDraft className="h-4 w-4 text-zinc-400" />
                    Issue Tracker
                  </h2>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-400">{t.issueTrackerDesc}</p>
                </div>
                <div className="space-y-3.5">
                  <div className="inline-flex flex-wrap rounded-lg border border-zinc-800 bg-[#08090c] p-1">
                    {TRACKERS.map((tr) => (
                      <button
                        key={tr.id}
                        type="button"
                        aria-pressed={cfg.tracker === tr.id}
                        onClick={() =>
                          updateDraftFields(
                            {
                              tracker: tr.id,
                              prTriage: tr.id === 'github' || tr.id === 'gitlab' ? cfg.prTriage : false,
                            },
                            'docs/agents/issue-tracker.md'
                          )
                        }
                        className={`cursor-pointer whitespace-nowrap rounded-md px-3.5 py-2 text-[13px] font-medium transition ${
                          cfg.tracker === tr.id
                            ? 'bg-zinc-800 text-white shadow-sm ring-1 ring-zinc-700'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        {tr.label}
                      </button>
                    ))}
                  </div>

                  {(cfg.tracker === 'github' || cfg.tracker === 'gitlab') && (
                    <div
                      onClick={() => {
                        if (!isMissing) {
                          updateDraftFields({ prTriage: !cfg.prTriage }, 'docs/agents/issue-tracker.md');
                        }
                      }}
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-zinc-800/90 bg-zinc-900/75 px-4 py-3 transition hover:border-zinc-700"
                    >
                      <div>
                        <div className="text-sm font-medium text-zinc-100">
                          {t.prTriageTitle(cfg.tracker === 'github' ? 'PR' : 'MR')}
                        </div>
                        <div className="mt-0.5 text-xs text-zinc-400">
                          {t.prTriageDesc(cfg.tracker === 'github' ? 'PR' : 'MR')}
                        </div>
                      </div>
                      <div onClick={(e) => e.stopPropagation()}>
                        <Switch
                          checked={cfg.prTriage}
                          disabled={isMissing}
                          onChange={(next) => updateDraftFields({ prTriage: next }, 'docs/agents/issue-tracker.md')}
                          label={t.prTriageTitle(cfg.tracker === 'github' ? 'PR' : 'MR')}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* 3. Triage Labels */}
              <section className="grid grid-cols-1 gap-4 py-6 @2xl:grid-cols-[190px_1fr] @2xl:gap-5">
                <div>
                  <h2 className="flex items-center gap-2 text-[15px] font-semibold text-zinc-100">
                    <Tag className="h-4 w-4 text-zinc-400" />
                    Triage Labels
                  </h2>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-400">{t.triageLabelsDesc}</p>
                </div>
                <div className="space-y-3.5">
                  <div
                    onClick={() => {
                      if (!isMissing) {
                        updateDraftFields({ triageEnabled: !cfg.triageEnabled }, 'docs/agents/triage-labels.md');
                      }
                    }}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-zinc-800/90 bg-zinc-900/75 px-4 py-3 transition hover:border-zinc-700"
                  >
                    <div>
                      <div className="text-sm font-medium text-zinc-100">{t.triageEnableTitle}</div>
                      <div className="mt-0.5 text-xs text-zinc-400">
                        {t.triageEnableDescPrefix}
                        <code className="text-zinc-200">docs/agents/triage-labels.md</code>
                        {t.triageEnableDescSuffix}
                      </div>
                    </div>
                    <div onClick={(e) => e.stopPropagation()}>
                      <Switch
                        checked={cfg.triageEnabled}
                        disabled={isMissing}
                        onChange={(next) => updateDraftFields({ triageEnabled: next }, 'docs/agents/triage-labels.md')}
                        label={t.triageEnableTitle}
                      />
                    </div>
                  </div>

                  {cfg.triageEnabled && (
                    <>
                      <div className="inline-flex rounded-lg border border-zinc-800 bg-[#08090c] p-1">
                        {(
                          [
                            { id: 'default', label: t.triageDefault5 },
                            { id: 'custom', label: t.triageCustomMap },
                          ] as const
                        ).map((mode) => (
                          <button
                            key={mode.id}
                            type="button"
                            aria-pressed={cfg.triageMode === mode.id}
                            onClick={() => updateDraftFields({ triageMode: mode.id }, 'docs/agents/triage-labels.md')}
                            className={`cursor-pointer whitespace-nowrap rounded-md px-3.5 py-1.5 text-[13px] font-medium transition ${
                              cfg.triageMode === mode.id
                                ? 'bg-zinc-800 text-white ring-1 ring-zinc-700'
                                : 'text-zinc-300 hover:text-white'
                            }`}
                          >
                            {mode.label}
                          </button>
                        ))}
                      </div>

                      {cfg.triageMode === 'custom' && (
                        <div className="grid grid-cols-1 gap-3 rounded-lg border border-zinc-800/90 bg-zinc-900/75 p-4 @md:grid-cols-2">
                          {TRIAGE_LABEL_META.map((item) => {
                            const err = localizeValidationError(validation.labelErrors[item.key], locale);
                            return (
                              <label key={item.key} className="block">
                                <span className="font-mono text-xs text-zinc-300">{item.canonical}</span>
                                <input
                                  type="text"
                                  value={cfg.labels[item.key]}
                                  onChange={(e) => patchLabel(item.key, e.target.value)}
                                  className={`mt-1.5 w-full rounded-md border bg-[#08090c] px-3 py-2 font-mono text-[13px] text-zinc-100 focus:outline-none ${
                                    err
                                      ? 'border-rose-500 focus:border-rose-400'
                                      : 'border-zinc-700 focus:border-blue-500'
                                  }`}
                                />
                                {err && <span className="mt-1 block text-xs text-rose-400">{err}</span>}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </section>

              {/* 4. Domain Docs Layout */}
              <section className="grid grid-cols-1 gap-4 py-6 @2xl:grid-cols-[190px_1fr] @2xl:gap-5">
                <div>
                  <h2 className="flex items-center gap-2 text-[15px] font-semibold text-zinc-100">
                    <Layers className="h-4 w-4 text-zinc-400" />
                    Domain Docs
                  </h2>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-400">
                    {t.domainDocsDescPrefix}
                    <code className="text-zinc-200">GLOSSARY.md</code>
                    {t.domainDocsDescMid}
                    <code className="text-zinc-200">docs/adr/</code>
                    {t.domainDocsDescSuffix}
                  </p>
                </div>
                <div className="space-y-3.5">
                  <div className="inline-flex flex-wrap rounded-lg border border-zinc-800 bg-[#08090c] p-1">
                    {(
                      [
                        { id: 'single' as DomainLayout, label: t.domainSingle },
                        { id: 'multi' as DomainLayout, label: t.domainMulti },
                      ] as const
                    ).map((layout) => (
                      <button
                        key={layout.id}
                        type="button"
                        aria-pressed={cfg.domainLayout === layout.id}
                        onClick={() => updateDraftFields({ domainLayout: layout.id }, 'docs/agents/domain.md')}
                        className={`cursor-pointer whitespace-nowrap rounded-md px-3.5 py-2 text-[13px] font-medium transition ${
                          cfg.domainLayout === layout.id
                            ? 'bg-zinc-800 text-white ring-1 ring-zinc-700'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        {layout.label}
                      </button>
                    ))}
                  </div>

                  {cfg.domainLayout === 'multi' && (
                    <div>
                      <label className="mb-1.5 block text-xs text-zinc-300">{t.contextsLabel}</label>
                      <input
                        type="text"
                        value={cfg.contexts}
                        onChange={(e) => updateDraftFields({ contexts: e.target.value }, 'docs/agents/domain.md')}
                        placeholder="apps/web, apps/api, packages/core"
                        className={`w-full rounded-lg border bg-[#08090c] px-3 py-2 font-mono text-[13px] text-zinc-100 focus:outline-none ${
                          validation.contextsError
                            ? 'border-rose-500 focus:border-rose-400'
                            : 'border-zinc-700 focus:border-blue-500'
                        }`}
                      />
                      {validation.contextsError && (
                        <span className="mt-1.5 block text-xs text-rose-400">
                          {localizeValidationError(validation.contextsError, locale)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </section>
            </div>
            </div>
          </main>

          {/* Right Pane: Always-Visible Apply Plan */}
          <aside className="hidden bg-[#0a0a0d] p-4 xl:flex xl:flex-col xl:overflow-hidden">
            <ApplyPlanPanel
              workspace={activeWorkspace}
              plan={plan}
              validation={validation}
              selectedDiffPath={selectedDiffPath}
              locale={locale}
              onSelectDiffPath={setSelectedDiffPath}
              onApplyPlan={() => handleApplyPlan(activeWorkspace.id)}
              onRequestRescan={() => handleRequestRescan(activeWorkspace.id)}
              onRevertDraft={() => handleRevertDraft(activeWorkspace.id)}
            />
          </aside>
        </div>
      )}

      {/* Narrow-Width Sticky Pending Dock */}
      {view === 'workbench' &&
        plan.changedCount > 0 &&
        !isMissing &&
        !applyDrawerOpen &&
        !navDrawerOpen && (
          <div className="fixed bottom-4 left-1/2 z-30 flex w-[min(620px,calc(100vw-24px))] -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-blue-500/35 bg-zinc-900/95 px-4 py-3 shadow-2xl backdrop-blur-md lg:left-[calc(248px+(100vw-248px)/2)] lg:w-[min(620px,calc(100vw-248px-32px))] xl:hidden">
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-zinc-100">
                {t.dockPendingTitle(plan.changedCount)}
              </div>
              <div className="font-mono text-xs text-zinc-300">
                {t.dockStats(plan.creates, plan.updates, plan.deletes)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setApplyDrawerOpen(true)}
              className="shrink-0 cursor-pointer rounded-lg bg-blue-600 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-blue-500"
            >
              {t.dockOpenPlan}
            </button>
          </div>
        )}

      {/* Left Slide-Over Drawer */}
      <Drawer
        open={navDrawerOpen}
        title="Workspace & Preset"
        closeLabel={t.close}
        side="left"
        widthClass="w-[min(320px,90vw)]"
        onClose={() => setNavDrawerOpen(false)}
      >
        {renderWorkspacePresetNav(true)}
      </Drawer>

      {/* Right Slide-Over Drawer */}
      <Drawer
        open={applyDrawerOpen}
        title="Apply Plan"
        closeLabel={t.close}
        side="right"
        widthClass="w-[min(520px,100vw)]"
        bodyScrollable={false}
        onClose={() => setApplyDrawerOpen(false)}
      >
        <ApplyPlanPanel
          workspace={activeWorkspace}
          plan={plan}
          validation={validation}
          selectedDiffPath={selectedDiffPath}
          locale={locale}
          inDrawer
          onSelectDiffPath={setSelectedDiffPath}
          onApplyPlan={() => handleApplyPlan(activeWorkspace.id)}
          onRequestRescan={() => handleRequestRescan(activeWorkspace.id)}
          onRevertDraft={() => handleRevertDraft(activeWorkspace.id)}
        />
      </Drawer>

      {/* Save Custom Preset Dialog */}
      <Dialog
        open={presetModalOpen}
        title={t.savePresetTitle}
        closeLabel={t.close}
        maxWidthClass="max-w-sm"
        onClose={() => setPresetModalOpen(false)}
      >
        <input
          type="text"
          autoFocus
          value={presetNameInput}
          onChange={(e) => {
            setPresetNameTouched(true);
            setPresetNameInput(e.target.value);
          }}
          onKeyDown={(e) => e.key === 'Enter' && handleCreatePreset()}
          placeholder={t.presetNamePlaceholder}
          className={`w-full rounded-lg border bg-zinc-950 px-3 py-2 text-[13px] text-zinc-100 focus:outline-none ${
            presetNameError && (presetNameTouched || Boolean(trimmedPresetName))
              ? 'border-rose-500'
              : 'border-zinc-700 focus:border-blue-500'
          }`}
        />
        {presetNameError && (presetNameTouched || Boolean(trimmedPresetName)) && (
          <p className="mt-1.5 text-xs text-rose-400">{presetNameError}</p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setPresetModalOpen(false)}
            className="cursor-pointer rounded-lg border border-zinc-700 px-3.5 py-2 text-[13px] text-zinc-300 hover:text-white"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            disabled={Boolean(presetNameError)}
            onClick={handleCreatePreset}
            className="cursor-pointer rounded-lg bg-blue-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
          >
            {t.save}
          </button>
        </div>
      </Dialog>

      {/* Register Workspace Dialog */}
      <Dialog
        open={wsModalOpen}
        title={t.addWsTitle}
        closeLabel={t.close}
        onClose={() => setWsModalOpen(false)}
      >
        <p className="mb-3 text-[13px] text-zinc-300">
          {t.addWsDescPrefix}
          <code className="text-zinc-100">docs/agents/</code>
          {t.addWsDescSuffix}
        </p>
        <input
          type="text"
          autoFocus
          value={wsPathInput}
          onChange={(e) => {
            setWsPathTouched(true);
            setWsPathInput(e.target.value);
          }}
          onKeyDown={(e) => e.key === 'Enter' && handleAddWorkspace()}
          placeholder={t.addWsPlaceholder}
          className={`w-full rounded-lg border bg-zinc-950 px-3 py-2 font-mono text-[13px] text-zinc-100 focus:outline-none ${
            wsPathError && (wsPathTouched || Boolean(trimmedWsPath))
              ? 'border-rose-500'
              : 'border-zinc-700 focus:border-blue-500'
          }`}
        />
        {wsPathError && (wsPathTouched || Boolean(trimmedWsPath)) && (
          <p className="mt-1.5 text-xs text-rose-400">{wsPathError}</p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setWsModalOpen(false)}
            className="cursor-pointer rounded-lg border border-zinc-700 px-3.5 py-2 text-[13px] text-zinc-300 hover:text-white"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            disabled={Boolean(wsPathError)}
            onClick={handleAddWorkspace}
            className="cursor-pointer rounded-lg bg-blue-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
          >
            {t.addWsSubmit}
          </button>
        </div>
      </Dialog>

      {/* Relocate Missing Workspace Path Dialog */}
      <Dialog
        open={relocateModalOpen}
        title={t.relocateWsTitle}
        closeLabel={t.close}
        onClose={() => setRelocateModalOpen(false)}
      >
        <input
          type="text"
          autoFocus
          value={relocatePathInput}
          onChange={(e) => {
            setRelocatePathTouched(true);
            setRelocatePathInput(e.target.value);
          }}
          onKeyDown={(e) => e.key === 'Enter' && handleRelocateWorkspace()}
          className={`w-full rounded-lg border bg-zinc-950 px-3 py-2 font-mono text-[13px] text-zinc-100 focus:outline-none ${
            relocatePathError && (relocatePathTouched || Boolean(trimmedRelocatePath))
              ? 'border-rose-500'
              : 'border-zinc-700 focus:border-blue-500'
          }`}
        />
        {relocatePathError && (relocatePathTouched || Boolean(trimmedRelocatePath)) && (
          <p className="mt-1.5 text-xs text-rose-400">{relocatePathError}</p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setRelocateModalOpen(false)}
            className="cursor-pointer rounded-lg border border-zinc-700 px-3.5 py-2 text-[13px] text-zinc-300 hover:text-white"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            disabled={Boolean(relocatePathError)}
            onClick={handleRelocateWorkspace}
            className="cursor-pointer rounded-lg bg-blue-600 px-4 py-2 text-[13px] font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
          >
            {t.relocateWsSubmit}
          </button>
        </div>
      </Dialog>

      {/* Dirty Draft Re-scan Confirmation Dialog */}
      <Dialog
        open={Boolean(rescanTargetWs)}
        title={t.rescanConfirmTitle}
        closeLabel={t.close}
        onClose={() => setRescanConfirmWsId(null)}
      >
        <p className="text-[13px] leading-relaxed text-zinc-300">
          {t.rescanConfirmBody(rescanTargetWs?.name ?? '', rescanTargetPlan?.changedCount ?? 0)}
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => rescanTargetWs && executeRescan(rescanTargetWs.id, true)}
            className="w-full cursor-pointer rounded-lg bg-blue-600 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-blue-500"
          >
            {t.rescanKeepDraft}
          </button>
          <button
            type="button"
            onClick={() => rescanTargetWs && executeRescan(rescanTargetWs.id, false)}
            className="w-full cursor-pointer rounded-lg border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-[13px] font-semibold text-rose-200 hover:bg-rose-500/25"
          >
            {t.rescanDiscardDraft}
          </button>
          <button
            type="button"
            onClick={() => setRescanConfirmWsId(null)}
            className="mt-1.5 w-full cursor-pointer rounded-lg border border-zinc-700 px-4 py-2 text-[13px] text-zinc-300 hover:text-white"
          >
            {t.cancel}
          </button>
        </div>
      </Dialog>

      {/* Semantic Floating Toast at DOM end (z-[60] + pointer-events-none, P1-HUD-2) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-16 z-[60] flex w-[min(440px,calc(100vw-24px))] -translate-x-1/2 justify-center"
        >
          <div
            className={`flex items-center gap-2 rounded-lg border px-4 py-2.5 text-[13px] font-medium shadow-xl backdrop-blur-md ${
              toast.tone === 'error'
                ? 'border-rose-500/40 bg-zinc-900/95 text-rose-200'
                : toast.tone === 'warning'
                  ? 'border-amber-500/40 bg-zinc-900/95 text-amber-200'
                  : 'border-emerald-500/35 bg-zinc-900/95 text-emerald-200'
            }`}
          >
            {toast.tone === 'error' ? (
              <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
            ) : toast.tone === 'warning' ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}

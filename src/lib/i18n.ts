import type { Preset } from '../shared/apply-plan';

export type Locale = 'en' | 'ko';

const STORAGE_KEY = 'agent-switch:locale';

export function loadInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'ko' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function saveLocale(locale: Locale): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // ignore storage errors
  }
}

const BUILTIN_PRESET_KO: Record<string, { name: string; description: string }> = {
  'local-default': {
    name: '내 기본 구성',
    description: 'Local Markdown · 기본 5종 · Single-context · AGENTS & CLAUDE',
  },
  'local-monorepo': {
    name: '로컬 모노레포',
    description: 'Local Markdown · 기본 5종 · Multi-context · AGENTS & CLAUDE',
  },
  'github-team': {
    name: 'GitHub 팀 협업',
    description: 'GitHub + PR 트리아지 · 기본 5종 · Single-context · AGENTS.md',
  },
  'monorepo-multi': {
    name: '멀티 컨텍스트 모노레포',
    description: 'GitHub + PR · 기본 5종 · Multi-context · AGENTS & CLAUDE',
  },
};

export function localizePreset(preset: Preset, locale: Locale): { name: string; description: string } {
  if (locale === 'ko' && preset.builtin) {
    const ko = BUILTIN_PRESET_KO[preset.id];
    if (ko) return ko;
  }
  return { name: preset.name, description: preset.description };
}

const NOTE_KO_MAP: Record<string, string> = {
  'Duplicate ## Agent skills Managed Section detected — auto-edit locked for safety. Clean up manually and rescan.':
    '중복된 ## Agent skills Managed Section 감지 — 안전을 위해 자동 수정이 잠겼습니다. 수동 정리 후 다시 스캔하세요.',
  'Preserves user instructions · updates Managed Section only':
    '사용자 작성 지침 보존 · Managed Section만 갱신',
  'File only contains Managed Section — will be deleted':
    'Managed Section만 있던 파일이므로 삭제',
  'Root Entry File': '루트 Entry File',
  'Scheduled for deletion because all Entry Files are OFF':
    'Entry File 전체 OFF 연동 삭제 대상',
  'Agent reference guide document': '에이전트 참조 가이드 문서',
};

export function localizePlanNote(note: string, locale: Locale): string {
  if (locale === 'ko') return NOTE_KO_MAP[note] ?? note;
  return note;
}

const VALIDATION_KO_MAP: Record<string, string> = {
  'Label name is required': '라벨 이름을 입력하세요',
  'Duplicate label': '중복된 라벨입니다',
  'Enter at least one context directory (e.g. apps/api, packages/core)':
    '최소 1개 이상의 컨텍스트 디렉터리를 입력하세요 (예: apps/api, packages/core)',
};

export function localizeValidationError(msg: string | undefined, locale: Locale): string | undefined {
  if (!msg) return undefined;
  if (locale === 'ko') return VALIDATION_KO_MAP[msg] ?? msg;
  return msg;
}

export const UI_COPY = {
  en: {
    // Common
    close: 'Close',
    cancel: 'Cancel',
    save: 'Save',
    loadingWorkspaces: 'Loading local workspaces…',
    diffPreview: 'Diff preview',
    wrapToggle: 'Wrap',
    wrapToScroll: 'Switch to horizontal scroll',
    wrapToWrap: 'Switch to line wrap',

    // Header & Nav
    workspacesTitle: (n: number) => `Workspaces (${n})`,
    prune: 'Prune',
    pruneTitle: (n: number) => `Remove ${n} missing workspace(s)`,
    add: 'Add',
    addWorkspaceAria: 'Register new Workspace',
    openNavAria: 'Open Workspace & Preset menu',
    workbenchView: 'Workbench view',
    matrixView: 'Matrix view',
    rescan: 'Rescan',
    rescanAria: 'Rescan current Workspace',
    offlineBanner: (err: string) =>
      `Cannot connect to local API server (${err}) — offline preview mode; no files will be modified.`,
    reconnect: 'Reconnect',
    missingBadge: 'Missing',
    missingTitle: 'Missing path',
    staleTitle: 'External disk conflict',
    parseWarnTitle: 'Parse warning',
    pendingChangesTitle: (n: number) => `${n} pending change(s)`,
    syncedTitle: 'Configured (SYNCED)',
    unconfiguredTitle: 'Not configured',
    saveCurrent: 'Save current',
    presetActiveBadge: 'Active',
    deletePresetAria: (name: string) => `Delete preset ${name}`,
    deletePresetTitle: 'Delete custom preset',
    defaultPresetBtn: 'Local Default',
    revertChanges: 'Revert',

    // Workbench sections
    entryFilesDescPrefix: 'When all Entry Files are OFF, ',
    entryFilesDescSuffix: ' files are also scheduled for deletion.',
    entryAgentsDesc: 'Universal agent Entry File',
    entryClaudeDesc: 'Claude Code Entry File',
    lockedByParseWarn: 'Auto-edit locked due to parse warning',
    userInstructionsPreserved: 'User instructions preserved',
    issueTrackerDesc: 'Choose where issues and specs live, and whether PR/MR triage is enabled.',
    prTriageTitle: (kind: 'PR' | 'MR') => `Enable ${kind} triage surface`,
    prTriageDesc: (kind: 'PR' | 'MR') => `Apply the same issue triage workflow to external ${kind}s.`,
    triageLabelsDesc: 'Empty or duplicate custom labels will block applying.',
    triageEnableTitle: 'Enable triage labels guide',
    triageEnableDescPrefix: 'When OFF, removes ',
    triageEnableDescSuffix: '',
    triageDefault5: 'Default 5 labels',
    triageCustomMap: 'Custom mapping',
    domainDocsDescPrefix: 'Configure where ',
    domainDocsDescMid: ' and ',
    domainDocsDescSuffix: ' live.',
    domainSingle: 'Single-context (root)',
    domainMulti: 'Multi-context (monorepo)',
    contextsLabel: 'Context directories (comma-separated)',

    // Edge case banners
    staleBannerTitle: 'External change conflict detected (EC-1: Stale Disk)',
    staleBannerBody:
      'An Entry File was modified on disk while editing. Auto-overwrite was blocked to prevent data loss.',
    staleBannerCta: 'Rescan disk',
    parseBannerTitle: 'Non-standard Managed Section parse warning (EC-2)',
    parseBannerBodyMid: ' contains duplicate ',
    parseBannerBodySuffix: ' Managed Sections; auto-edit is locked for safety.',
    parseBannerCta: 'Rescan after cleanup',
    missingBannerTitle: 'Workspace path not found (EC-3)',
    missingBannerBody:
      'The workspace directory was moved, deleted, or is inaccessible. Relocate its path or remove it from the list.',
    relocateBtn: 'Relocate path',
    removeBtn: 'Remove from list',
    relocationCandidatesLabel: 'Possible moved folder(s) detected:',
    relocationReasonGit: 'Git remote match',
    relocationReasonSibling: 'Agent config found',
    reconnectCandidateBtn: 'Reconnect',
    renameWsAria: 'Edit Workspace display name',
    renameWsPlaceholder: 'Display name (empty uses folder name)',
    renameWsReset: 'Reset to folder name',
    partialFailTitle: 'Partial write failure report (EC-7) — disk rescanned',
    succeededTag: 'succeeded',

    // Apply Plan Panel
    planMissing: 'Cannot apply (missing path)',
    planStale: 'External conflict — rescan required',
    planChangedCount: (n: number) => `${n} file${n === 1 ? '' : 's'}`,
    planChangedSuffix: ' to change',
    planSynced: 'Matches disk state',
    planValidationError: 'Fix validation errors before applying the Apply Plan.',
    planLockedWarn: (n: number) =>
      `${n} file(s) with parse warnings are excluded from automatic writes.`,
    planRescanCta: 'Rescan disk required',
    planFixErrorsCta: 'Fix validation errors',
    planDeleteCta: (n: number) => `Delete ${n} file${n === 1 ? '' : 's'}`,
    planApplyCta: (n: number) => `Apply (${n} file${n === 1 ? '' : 's'})`,
    planNoChangesCta: 'No changes',
    dockPendingTitle: (n: number) => `${n} file${n === 1 ? '' : 's'} pending`,
    dockStats: (c: number, u: number, d: number) => `+${c} create · ~${u} update · -${d} delete`,
    dockOpenPlan: 'Open Apply Plan',

    // Matrix View
    matrixTitle: 'All Workspaces (Matrix)',
    matrixSubtitle:
      'Click a row to select a Workspace, load a Preset, or toggle options inline before reviewing the Apply Plan in Workbench.',
    matrixSelectPresetAria: 'Select preset to apply',
    matrixApplyTo: (name: string) => `Apply to "${name}"`,
    matrixColStatus: 'Status',
    matrixHealthHealthy: 'Healthy',
    matrixHealthStale: 'Conflict',
    matrixHealthParse: 'Parse warn',
    matrixHealthMissing: 'Missing',
    matrixTriageDefault: 'Default 5',
    matrixTriageCustom: 'Custom',
    matrixError: 'Error',
    matrixReview: (n: number) => `Review ${n}`,
    matrixOpen: 'Open',

    // Modals
    savePresetTitle: 'Save Custom Preset',
    presetNamePlaceholder: 'Preset name',
    presetNameEmpty: 'Enter a preset name.',
    presetNameDup: 'A preset with this name already exists.',
    addWsTitle: 'Register Workspace',
    addWsDescPrefix: 'Enter a local repository path to scan its Entry Files and ',
    addWsDescSuffix: '.',
    addWsPlaceholder: 'e.g. /path/to/your-repo or C:\\repos\\my-app',
    wsPathEmpty: 'Enter a Workspace path.',
    wsPathDup: 'This Workspace path is already registered.',
    addWsSubmit: 'Register & scan',
    relocateWsTitle: 'Relocate Workspace Path',
    relocatePathEmpty: 'Enter a new Workspace path.',
    relocatePathDup: 'Path duplicates another Workspace.',
    relocateWsSubmit: 'Relocate & scan',
    rescanConfirmTitle: 'Protect Unapplied Changes',
    rescanConfirmBody: (name: string, count: number) =>
      `${name} has ${count} unapplied change(s). How should we handle them when rescanning disk?`,
    rescanKeepDraft: 'Keep draft changes & refresh disk baseline',
    rescanDiscardDraft: 'Discard draft changes & reset to disk',

    // Toasts
    toastPresetLoaded: (preset: string, ws: string) => `Loaded preset "${preset}" into ${ws}.`,
    toastPresetDeleteFail: 'Failed to delete preset',
    toastPresetDeleted: (name: string) => `Deleted custom preset "${name}"`,
    toastRescanKeep: (name: string) => `${name}: refreshed disk baseline while keeping draft changes.`,
    toastRescanReset: (name: string) => `${name}: rescanned disk state.`,
    toastRescanFail: 'Failed to rescan disk',
    toastStaleAbort: 'External conflict detected: overwrite aborted. Please rescan disk.',
    toastStalePaths: (paths: string) => `External conflict detected (${paths}): overwrite aborted.`,
    toastPartialFail: (name: string) => `${name}: partial write failure — disk rescanned to sync state.`,
    toastValidationErr: 'Please fix validation errors.',
    toastApplied: (name: string, n: number) => `${name}: applied ${n} file(s) (SYNCED)`,
    toastApplyFail: 'Error occurred while applying plan',
    toastReverted: (name: string) => `${name}: reverted unapplied changes.`,
    toastPresetSaved: (name: string) => `Saved custom preset "${name}"`,
    toastPresetSaveFail: 'Failed to save preset',
    toastWsAdded: (name: string) => `Registered and scanned Workspace "${name}"`,
    toastWsAutoRelocated: (name: string) => `Reconnected moved Workspace "${name}" automatically`,
    toastWsAddFail: 'Failed to register Workspace',
    toastWsRenamed: (name: string) => `Updated display name to "${name}"`,
    toastWsNameReset: (name: string) => `Reset display name to folder name ("${name}")`,
    toastWsRenameFail: 'Failed to update display name',
    toastWsRelocated: (name: string) => `${name}: relocated path and rescanned`,
    toastWsRelocateFail: 'Failed to relocate path',
    toastWsKeepOne: 'At least one Workspace must remain.',
    toastWsRemoved: 'Removed Workspace from list.',
    toastWsRemoveFail: 'Failed to remove Workspace',
    toastPruned: (n: number) => `Pruned ${n} missing Workspace(s).`,
    toastPruneFail: 'Failed to prune missing Workspaces',

    // Dev simulator
    simMenuTitle: (name: string) => `Inject state for ${name}`,
    simHealthy: 'Healthy (Happy Path)',
    simHealthyDesc: 'Clear all conflicts & warnings',
    simStale: 'EC-1: External disk conflict',
    simStaleDesc: 'Block apply on hash mismatch',
    simParse: 'EC-2: Parse warning (LOCKED)',
    simParseDesc: 'Lock AGENTS.md duplicate section',
    simMissing: 'EC-3: Missing path',
    simMissingDesc: 'Lock edits + relocate/remove',
    simPartial: 'EC-7: Partial failure on next apply',
    simPartialDesc: 'Permission error report + rescan',
  },
  ko: {
    // Common
    close: '닫기',
    cancel: '취소',
    save: '저장',
    loadingWorkspaces: '로컬 Workspace를 불러오는 중…',
    diffPreview: 'Diff 미리보기',
    wrapToggle: '줄바꿈',
    wrapToScroll: '가로 스크롤 모드로 전환',
    wrapToWrap: '자동 줄바꿈 모드로 전환',

    // Header & Nav
    workspacesTitle: (n: number) => `Workspaces (${n})`,
    prune: '정리',
    pruneTitle: (n: number) => `경로 없음 항목 ${n}건 한 번에 정리`,
    add: '등록',
    addWorkspaceAria: '새 Workspace 등록',
    openNavAria: 'Workspace 및 Preset 메뉴 열기',
    workbenchView: 'Workbench 뷰',
    matrixView: 'Matrix 뷰',
    rescan: '다시 스캔',
    rescanAria: '현재 Workspace 다시 스캔',
    offlineBanner: (err: string) =>
      `로컬 API 서버에 연결할 수 없습니다 (${err}) — 오프라인 미리보기 상태이며 실제 파일은 수정되지 않습니다.`,
    reconnect: '다시 연결',
    missingBadge: '없음',
    missingTitle: '경로 없음',
    staleTitle: '외부 변경 충돌',
    parseWarnTitle: '파싱 경고',
    pendingChangesTitle: (n: number) => `미적용 변경 ${n}건`,
    syncedTitle: '설정됨 (SYNCED)',
    unconfiguredTitle: '미설정',
    saveCurrent: '현재 저장',
    presetActiveBadge: '현재 적용됨',
    deletePresetAria: (name: string) => `${name} 프리셋 삭제`,
    deletePresetTitle: '커스텀 프리셋 삭제',
    defaultPresetBtn: '내 기본 구성',
    revertChanges: '되돌리기',

    // Workbench sections
    entryFilesDescPrefix: '모두 OFF 시 ',
    entryFilesDescSuffix: '도 함께 삭제 예정으로 잡힙니다.',
    entryAgentsDesc: '범용 에이전트 Entry File',
    entryClaudeDesc: 'Claude Code Entry File',
    lockedByParseWarn: '파싱 경고로 자동 수정 잠김',
    userInstructionsPreserved: '사용자 지침 보존됨',
    issueTrackerDesc: '이슈·스펙 저장 위치와 PR/MR 트리아지 연결 여부를 정합니다.',
    prTriageTitle: (kind: 'PR' | 'MR') => `${kind} 트리아지 표면 사용`,
    prTriageDesc: (kind: 'PR' | 'MR') => `이슈와 동일한 트리아지 워크플로를 ${kind}에도 적용합니다.`,
    triageLabelsDesc: '커스텀 라벨에 빈 값·중복이 있으면 적용이 차단됩니다.',
    triageEnableTitle: '트리아지 라벨 가이드 활성화',
    triageEnableDescPrefix: 'OFF 시 ',
    triageEnableDescSuffix: ' 제거',
    triageDefault5: '기본 5종 라벨',
    triageCustomMap: '커스텀 매핑',
    domainDocsDescPrefix: '',
    domainDocsDescMid: '와 ',
    domainDocsDescSuffix: ' 배치 구조를 지정합니다.',
    domainSingle: 'Single-context (루트)',
    domainMulti: 'Multi-context (모노레포)',
    contextsLabel: '컨텍스트 디렉터리 (쉼표 구분)',

    // Edge case banners
    staleBannerTitle: '외부 변경 충돌 감지 (EC-1: Stale Disk)',
    staleBannerBody:
      '편집 중 디스크의 Entry File이 외부에서 수정되었습니다. 데이터 유실을 막기 위해 자동 덮어쓰기가 차단되었습니다.',
    staleBannerCta: '디스크 다시 스캔',
    parseBannerTitle: '비표준 Managed Section 파싱 경고 (EC-2)',
    parseBannerBodyMid: '에 ',
    parseBannerBodySuffix: ' Managed Section이 중복되어 해당 Entry File 스위치가 잠겼습니다.',
    parseBannerCta: '수동 정리 후 재스캔',
    missingBannerTitle: 'Workspace 경로를 찾을 수 없음 (EC-3)',
    missingBannerBody:
      'Workspace 경로가 삭제·이동되었거나 접근 권한이 없습니다. 경로를 재지정하거나 목록에서 제거하세요.',
    relocateBtn: '경로 재지정',
    removeBtn: '목록에서 제거',
    relocationCandidatesLabel: '이동된 것으로 추정되는 폴더 후보:',
    relocationReasonGit: 'Git 원격 일치',
    relocationReasonSibling: '에이전트 설정 감지',
    reconnectCandidateBtn: '재연결',
    renameWsAria: 'Workspace 표시 이름 편집',
    renameWsPlaceholder: '표시 이름 (비우면 폴더명 사용)',
    renameWsReset: '폴더명으로 초기화',
    partialFailTitle: '부분 쓰기 실패 리포트 (EC-7) — 디스크 재스캔 완료',
    succeededTag: '성공',

    // Apply Plan Panel
    planMissing: '경로 유실로 적용 불가',
    planStale: '외부 변경 충돌 — 재스캔 필요',
    planChangedCount: (n: number) => `${n}개 파일`,
    planChangedSuffix: ' 변경 예정',
    planSynced: '디스크 상태와 일치함',
    planValidationError: '입력값 유효성 오류를 수정해야 Apply Plan을 적용할 수 있습니다.',
    planLockedWarn: (n: number) => `파싱 경고가 감지된 파일(${n}개)은 자동 덮어쓰기에서 제외됩니다.`,
    planRescanCta: '디스크 다시 스캔 필요',
    planFixErrorsCta: '유효성 오류 확인',
    planDeleteCta: (n: number) => `${n}개 삭제 적용`,
    planApplyCta: (n: number) => `적용 (${n}개 파일)`,
    planNoChangesCta: '변경 사항 없음',
    dockPendingTitle: (n: number) => `${n}개 파일 변경 대기`,
    dockStats: (c: number, u: number, d: number) => `+${c} 생성 · ~${u} 수정 · -${d} 삭제`,
    dockOpenPlan: 'Apply Plan 열기',

    // Matrix View
    matrixTitle: '전체 Workspace 비교 (Matrix)',
    matrixSubtitle:
      '행을 클릭해 대상 Workspace를 선택하고, 프리셋을 일괄 불러오거나 셀에서 바로 토글한 뒤 Workbench에서 Apply Plan을 확인합니다.',
    matrixSelectPresetAria: '적용할 프리셋 선택',
    matrixApplyTo: (name: string) => `"${name}"에 적용`,
    matrixColStatus: '상태',
    matrixHealthHealthy: '정상',
    matrixHealthStale: '외부 충돌',
    matrixHealthParse: '파싱 경고',
    matrixHealthMissing: '경로 없음',
    matrixTriageDefault: '기본 5종',
    matrixTriageCustom: '커스텀',
    matrixError: '오류',
    matrixReview: (n: number) => `${n}건 검토`,
    matrixOpen: '열기',

    // Modals
    savePresetTitle: '커스텀 프리셋 저장',
    presetNamePlaceholder: '프리셋 이름',
    presetNameEmpty: '프리셋 이름을 입력하세요.',
    presetNameDup: '이미 같은 이름의 프리셋이 존재합니다.',
    addWsTitle: 'Workspace 등록',
    addWsDescPrefix: 'Workspace 경로를 입력하면 Entry File과 ',
    addWsDescSuffix: '를 자동 스캔합니다.',
    addWsPlaceholder: '예: /path/to/your-repo 또는 C:\\repos\\my-app',
    wsPathEmpty: 'Workspace 경로를 입력하세요.',
    wsPathDup: '이미 등록된 Workspace 경로입니다.',
    addWsSubmit: '등록 및 스캔',
    relocateWsTitle: 'Workspace 경로 재지정',
    relocatePathEmpty: '새 Workspace 경로를 입력하세요.',
    relocatePathDup: '다른 Workspace와 중복되는 경로입니다.',
    relocateWsSubmit: '재지정 및 스캔',
    rescanConfirmTitle: '미적용 변경 사항 보호 확인',
    rescanConfirmBody: (name: string, count: number) =>
      `${name}에 아직 적용하지 않은 변경 사항 ${count}건이 있습니다. 디스크를 다시 스캔할 때 어떻게 처리할까요?`,
    rescanKeepDraft: '미적용 변경 유지하고 디스크 기준 갱신',
    rescanDiscardDraft: '미적용 변경 버리고 디스크로 초기화',

    // Toasts
    toastPresetLoaded: (preset: string, ws: string) => `"${preset}" 프리셋을 ${ws}에 불러왔습니다.`,
    toastPresetDeleteFail: '프리셋 삭제 실패',
    toastPresetDeleted: (name: string) => `커스텀 프리셋 "${name}" 삭제됨`,
    toastRescanKeep: (name: string) => `${name}: 미적용 변경을 유지한 채 디스크 기준을 갱신했습니다.`,
    toastRescanReset: (name: string) => `${name}: 디스크 상태를 다시 스캔했습니다.`,
    toastRescanFail: '디스크 재스캔 실패',
    toastStaleAbort: '외부 변경 충돌 감지: 덮어쓰기를 중단했습니다. 디스크를 다시 스캔하세요.',
    toastStalePaths: (paths: string) => `외부 변경 충돌 감지 (${paths}): 덮어쓰기를 중단했습니다.`,
    toastPartialFail: (name: string) => `${name}: 부분 쓰기 실패 감지 — 디스크 재스캔으로 상태를 동기화했습니다.`,
    toastValidationErr: '입력값 유효성 오류를 확인하세요.',
    toastApplied: (name: string, n: number) => `${name}: ${n}개 파일 적용 완료 (SYNCED)`,
    toastApplyFail: 'Apply 실행 중 오류 발생',
    toastReverted: (name: string) => `${name}: 미적용 변경을 되돌렸습니다.`,
    toastPresetSaved: (name: string) => `커스텀 프리셋 "${name}" 저장됨`,
    toastPresetSaveFail: '프리셋 저장 실패',
    toastWsAdded: (name: string) => `Workspace "${name}" 등록 및 초기 스캔 완료`,
    toastWsAutoRelocated: (name: string) => `이동된 기존 Workspace "${name}" 경로를 자동 재연결했습니다.`,
    toastWsAddFail: 'Workspace 등록 실패',
    toastWsRenamed: (name: string) => `표시 이름을 "${name}"(으)로 변경했습니다.`,
    toastWsNameReset: (name: string) => `표시 이름을 폴더명("${name}")으로 초기화했습니다.`,
    toastWsRenameFail: '표시 이름 변경 실패',
    toastWsRelocated: (name: string) => `${name}: 경로 재지정 및 재스캔 완료`,
    toastWsRelocateFail: '경로 재지정 실패',
    toastWsKeepOne: '최소 1개의 Workspace는 유지되어야 합니다.',
    toastWsRemoved: 'Workspace를 목록에서 제거했습니다.',
    toastWsRemoveFail: 'Workspace 제거 실패',
    toastPruned: (n: number) => `경로 유실 Workspace ${n}건을 목록에서 정리했습니다.`,
    toastPruneFail: '유실 목록 정리 실패',

    // Dev simulator
    simMenuTitle: (name: string) => `${name} 상태 주입`,
    simHealthy: '정상 상태 (Happy Path)',
    simHealthyDesc: '모든 충돌·경고 해제',
    simStale: 'EC-1: 외부 변경 충돌',
    simStaleDesc: '적용 직전 해시 불일치 차단',
    simParse: 'EC-2: 파싱 경고 (LOCKED)',
    simParseDesc: 'AGENTS.md 중복 섹션 자동 수정 잠금',
    simMissing: 'EC-3: 경로 유실 (Missing)',
    simMissingDesc: '편집 잠금 + 경로 재지정/제거',
    simPartial: 'EC-7: 다음 적용 시 부분 실패',
    simPartialDesc: '권한 오류 리포트 + 즉시 Re-scan',
  },
} as const;

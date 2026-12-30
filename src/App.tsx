import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './lib/api';
import { applyAppearance, appearanceFromPreset, THEME_PRESETS } from './lib/theme';
import { basename, countLines, countWords, dedupeRecent, joinFsPath } from './lib/text';
import type {
  AiPreviewResponse,
  AiTaskConfig,
  AiTaskItem,
  AiTaskState,
  AppMeta,
  ConfirmDialogState,
  GeneratedMode,
  OutlineItem,
  PathDialogState,
  Settings,
  SettingsTab,
  SuggestionDecision,
  ToastMessage,
  WorkspaceTree,
} from './lib/types';
import { suggestionId } from './lib/aiSuggestions';
import { AiPanel } from './components/AiPanel';
import { Editor, type EditorHandle } from './components/Editor';
import { InstructionComposer } from './components/InstructionComposer';
import { Sidebar } from './components/Sidebar';
import { StatusBar } from './components/StatusBar';
import { TopBar, type TopBarMenu } from './components/TopBar';
import { SettingsPanel } from './components/SettingsPanel';
import { ConfirmDialog, PathDialog } from './components/Modal';
import { Toasts } from './components/Toasts';
import { BrandHero } from './components/Brand';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '未知错误';
}

function uniqueUntitledName(tree: WorkspaceTree | null): string {
  const names = new Set((tree?.tree || []).map((node) => node.name.toLowerCase()));
  if (!names.has('未命名.md')) return '未命名.md';
  for (let index = 1; index < 1000; index += 1) {
    const name = `未命名 ${index}.md`;
    if (!names.has(name.toLowerCase())) return name;
  }
  return `未命名-${Date.now()}.md`;
}

export function App() {
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState('');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [meta, setMeta] = useState<AppMeta | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceTree | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [hasDocument, setHasDocument] = useState(false);
  const [editorInitialValue, setEditorInitialValue] = useState('');
  const [currentPath, setCurrentPath] = useState<string | null>(null);
  const [currentName, setCurrentName] = useState('');
  const [content, setContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [taskStates, setTaskStates] = useState<Record<string, AiTaskState>>({});
  const [instructionTasks, setInstructionTasks] = useState<AiTaskConfig[]>([]);
  const [suggestionDecisions, setSuggestionDecisions] = useState<
    Record<string, SuggestionDecision>
  >({});
  const [sidebarTab, setSidebarTab] = useState<'files' | 'outline'>('files');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance');
  const [pathDialog, setPathDialog] = useState<PathDialogState | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [aiRevision, setAiRevision] = useState(0);

  const editorRef = useRef<EditorHandle | null>(null);
  const settingsRef = useRef<Settings | null>(null);
  const metaRef = useRef<AppMeta | null>(null);
  const workspaceRef = useRef<WorkspaceTree | null>(null);
  const currentPathRef = useRef<string | null>(null);
  const contentRef = useRef('');
  const dirtyRef = useRef(false);
  const currentNameRef = useRef('');
  const hasDocumentRef = useRef(false);
  const pendingFocusRef = useRef(false);
  const autoSaveTimerRef = useRef<number | null>(null);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const settingsQueueRef = useRef<Promise<void>>(Promise.resolve());
  const settingsSaveTimerRef = useRef<number | null>(null);
  const lastPersistedSettingsRef = useRef<Settings | null>(null);
  const pathDialogResolveRef = useRef<((value: string | null) => void) | null>(null);
  const leaveResolverRef = useRef<((choice: 'save' | 'discard' | 'cancel') => void) | null>(null);
  const taskControllersRef = useRef(new Map<string, AbortController>());
  const taskTimersRef = useRef(new Map<string, number>());
  const taskSeqRef = useRef(new Map<string, number>());
  const instructionTasksRef = useRef<AiTaskConfig[]>([]);
  instructionTasksRef.current = instructionTasks;
  const lastActiveModeIdRef = useRef<string | null>(null);
  const toastIdRef = useRef(0);

  const activeMode = useMemo(() => {
    const modes = settings?.ai.modes || [];
    return modes.find((mode) => mode.id === settings?.ai.activeModeId) || modes[0] || null;
  }, [settings?.ai.modes, settings?.ai.activeModeId]);
  const enabledTasks = useMemo(
    () => (activeMode?.tasks || []).filter((task) => task.enabled),
    [activeMode]
  );
  const panelTasks = useMemo(
    () => [...enabledTasks, ...instructionTasks],
    [enabledTasks, instructionTasks]
  );
  const shortcutActionsRef = useRef<{
    settingsOpen: boolean;
    modalOpen: boolean;
    newDocument: () => void;
    openFile: () => void;
    save: () => void;
    saveAs: () => void;
    toggleSidebar: () => void;
    openSettings: () => void;
    triggerAi: () => void;
  } | null>(null);
  const saveForCloseRef = useRef<() => Promise<boolean>>(async () => false);

  settingsRef.current = settings;
  metaRef.current = meta;
  workspaceRef.current = workspace;
  currentPathRef.current = currentPath;
  dirtyRef.current = dirty;
  currentNameRef.current = currentName;
  hasDocumentRef.current = hasDocument;

  const desktop = Boolean(window.inkstone?.isDesktop);

  const pushToast = useCallback((message: string, tone: ToastMessage['tone'] = 'info') => {
    const id = ++toastIdRef.current;
    setToasts((previous) => [...previous.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((previous) => previous.filter((toast) => toast.id !== id));
    }, 4200);
  }, []);

  const replaceSettings = useCallback((next: Settings, persisted = false) => {
    settingsRef.current = next;
    if (persisted) lastPersistedSettingsRef.current = next;
    setSettings(next);
  }, []);

  const patchSettings = useCallback((updater: (previous: Settings) => Settings) => {
    setSettings((previous) => {
      if (!previous) return previous;
      const next = updater(previous);
      settingsRef.current = next;
      return next;
    });
  }, []);

  const rememberRecent = useCallback(
    (path: string) => {
      patchSettings((previous) => {
        const recent = dedupeRecent([path, ...previous.workspace.recentFiles]);
        const unchanged =
          recent.length === previous.workspace.recentFiles.length &&
          recent.every((item, index) => item === previous.workspace.recentFiles[index]);
        if (unchanged) return previous;
        return { ...previous, workspace: { ...previous.workspace, recentFiles: recent } };
      });
    },
    [patchSettings]
  );

  const forgetRecent = useCallback(
    (path: string) => {
      patchSettings((previous) => ({
        ...previous,
        workspace: {
          ...previous.workspace,
          recentFiles: previous.workspace.recentFiles.filter((item) => item !== path),
        },
      }));
    },
    [patchSettings]
  );

  const openPathDialog = useCallback((state: Omit<PathDialogState, 'onSubmit'>): Promise<string | null> => {
    return new Promise((resolve) => {
      pathDialogResolveRef.current = resolve;
      setPathDialog({
        ...state,
        onSubmit: async (value: string) => {
          const current = pathDialogResolveRef.current;
          pathDialogResolveRef.current = null;
          setPathDialog(null);
          current?.(value);
        },
      });
    });
  }, []);

  const refreshTree = useCallback(async () => {
    setWorkspaceLoading(true);
    try {
      const tree = await api.workspaceTree();
      setWorkspace(tree);
    } catch (error) {
      pushToast(`读取工作区失败：${errorMessage(error)}`, 'error');
    } finally {
      setWorkspaceLoading(false);
    }
  }, [pushToast]);

  const clearAutoSaveTimer = useCallback(() => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  }, []);

  const enqueueWrite = useCallback((path: string, text: string) => {
    const job = writeQueueRef.current.then(() => api.writeFile(path, text));
    writeQueueRef.current = job.then(
      () => undefined,
      () => undefined
    );
    return job;
  }, []);

  const enqueueSettingsSave = useCallback(
    (snapshot: Settings, options: { apiKey?: string; clearApiKey?: boolean } = {}) => {
      const job = settingsQueueRef.current.then(() => api.saveSettings(snapshot, options));
      settingsQueueRef.current = job.then(
        () => undefined,
        () => undefined
      );
      return job;
    },
    []
  );

  const writeLatest = useCallback(
    async (path: string): Promise<{ ok: boolean; result: { path: string; name: string } | null }> => {
      const editor = editorRef.current;
      if (!editor) return { ok: false, result: null };
      let text = editor.getValue();
      let result: { path: string; name: string } | null = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        result = await enqueueWrite(path, text);
        const latest = editor.getValue();
        if (latest === text) {
          contentRef.current = latest;
          return { ok: true, result };
        }
        text = latest;
      }
      contentRef.current = editor.getValue();
      return { ok: false, result };
    },
    [enqueueWrite]
  );

  const saveAs = useCallback(
    async (options: { showErrors?: boolean } = {}): Promise<boolean> => {
      const editor = editorRef.current;
      if (!editor) return false;
      const currentSettings = settingsRef.current;
      const currentWorkspace = workspaceRef.current;
      const defaultPath =
        currentPathRef.current ||
        (currentWorkspace
          ? joinFsPath(currentWorkspace.path, uniqueUntitledName(currentWorkspace))
          : '未命名.md');

      let targetPath: string | null = null;
      if (metaRef.current?.canUseNativeDialogs) {
        try {
          const picked = await api.saveFileDialog({ title: '另存为', defaultPath });
          if (picked.canceled || !picked.path) return false;
          targetPath = picked.path;
        } catch (error) {
          if (options.showErrors !== false) {
            pushToast(`打开保存对话框失败：${errorMessage(error)}`, 'error');
          }
          return false;
        }
      } else {
        targetPath = await openPathDialog({
          title: '另存为',
          description: '输入要保存的文件路径。可以使用绝对路径，也可以使用相对于当前工作区的路径。',
          initialValue: defaultPath,
          confirmLabel: '保存',
          mode: 'file',
        });
        if (!targetPath) return false;
      }

      clearAutoSaveTimer();
      setSaveState('saving');
      try {
        const written = await writeLatest(targetPath);
        if (!written.result) {
          throw new Error('没有可保存的内容');
        }
        currentPathRef.current = written.result.path;
        setCurrentPath(written.result.path);
        setCurrentName(written.result.name);
        setActivePath(written.result.path);
        if (written.ok) {
          setDirty(false);
          dirtyRef.current = false;
          setSaveState('saved');
        } else {
          setDirty(true);
          dirtyRef.current = true;
          setSaveState('dirty');
        }
        rememberRecent(written.result.path);
        await refreshTree();
        return written.ok;
      } catch (error) {
        setSaveState('error');
        setDirty(true);
        dirtyRef.current = true;
        if (options.showErrors !== false) {
          pushToast(`保存失败：${errorMessage(error)}`, 'error');
        }
        return false;
      }
    },
    [
      clearAutoSaveTimer,
      openPathDialog,
      pushToast,
      refreshTree,
      rememberRecent,
      writeLatest,
    ]
  );

  const saveCurrent = useCallback(
    async (options: { showErrors?: boolean; allowDialog?: boolean } = {}): Promise<boolean> => {
      const editor = editorRef.current;
      if (!editor) return false;
      const path = currentPathRef.current;
      if (!path) {
        if (options.allowDialog === false) return false;
        return saveAs({ showErrors: options.showErrors });
      }
      clearAutoSaveTimer();
      setSaveState('saving');
      try {
        const written = await writeLatest(path);
        if (written.ok) {
          setDirty(false);
          dirtyRef.current = false;
          setSaveState('saved');
          rememberRecent(path);
          return true;
        }
        setDirty(true);
        dirtyRef.current = true;
        setSaveState('dirty');
        return false;
      } catch (error) {
        setSaveState('error');
        setDirty(true);
        dirtyRef.current = true;
        if (options.showErrors !== false) {
          pushToast(`保存失败：${errorMessage(error)}`, 'error');
        }
        return false;
      }
    },
    [clearAutoSaveTimer, pushToast, rememberRecent, saveAs, writeLatest]
  );

  const askLeaveUnsaved = useCallback((): Promise<'save' | 'discard' | 'cancel'> => {
    return new Promise((resolve) => {
      const finish = (choice: 'save' | 'discard' | 'cancel') => {
        if (leaveResolverRef.current === resolve) leaveResolverRef.current = null;
        resolve(choice);
      };
      leaveResolverRef.current = resolve;
      setConfirmDialog({
        title: '有未保存的更改',
        description: '切换文档前，要先保存当前内容吗？',
        confirmLabel: '保存',
        secondaryLabel: '不保存',
        cancelLabel: '取消',
        tone: 'danger',
        onConfirm: async () => finish('save'),
        onSecondary: async () => finish('discard'),
        onCancel: () => finish('cancel'),
      });
    });
  }, []);

  const ensureSafeToLeave = useCallback(async (): Promise<boolean> => {
    if (!hasDocumentRef.current) return true;
    if (!dirtyRef.current) return true;
    const path = currentPathRef.current;
    const currentSettings = settingsRef.current;
    if (path && currentSettings?.editor.autoSave) {
      return saveCurrent({ showErrors: true, allowDialog: false });
    }
    const choice = await askLeaveUnsaved();
    if (choice === 'cancel') return false;
    if (choice === 'discard') return true;
    return saveCurrent({ showErrors: true, allowDialog: true });
  }, [askLeaveUnsaved, saveCurrent]);

  const abortTask = useCallback((taskId: string) => {
    taskSeqRef.current.set(taskId, (taskSeqRef.current.get(taskId) || 0) + 1);
    const timer = taskTimersRef.current.get(taskId);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      taskTimersRef.current.delete(taskId);
    }
    const controller = taskControllersRef.current.get(taskId);
    if (controller) {
      controller.abort();
      taskControllersRef.current.delete(taskId);
    }
    setTaskStates((previous) => {
      const current = previous[taskId];
      if (!current || current.status === 'idle') return previous;
      return { ...previous, [taskId]: { ...current, status: 'idle', error: '' } };
    });
  }, []);

  const abortAllTasks = useCallback(() => {
    for (const timer of taskTimersRef.current.values()) window.clearTimeout(timer);
    taskTimersRef.current.clear();
    for (const controller of taskControllersRef.current.values()) controller.abort();
    taskControllersRef.current.clear();
    for (const [taskId, seq] of taskSeqRef.current) {
      taskSeqRef.current.set(taskId, seq + 1);
    }
    setTaskStates((previous) => {
      let changed = false;
      const next: Record<string, AiTaskState> = {};
      for (const [taskId, state] of Object.entries(previous)) {
        if (state.status !== 'idle' || state.error) {
          changed = true;
          next[taskId] = { ...state, status: 'idle', error: '' };
        } else {
          next[taskId] = state;
        }
      }
      return changed ? next : previous;
    });
  }, []);

  const runTask = useCallback(
    async (taskId: string) => {
      const currentSettings = settingsRef.current;
      if (!currentSettings || !metaRef.current?.apiKey.configured) return;
      if (!hasDocumentRef.current) return;
      const currentAi = currentSettings.ai;
      const mode =
        currentAi.modes.find((item) => item.id === currentAi.activeModeId) || currentAi.modes[0];
      const task = mode?.tasks?.find((item) => item.id === taskId && item.enabled);
      if (!mode || !task) return;
      const text = editorRef.current?.getValue() ?? contentRef.current;
      if (!text.trim()) return;
      abortTask(taskId);
      const seq = (taskSeqRef.current.get(taskId) || 0) + 1;
      taskSeqRef.current.set(taskId, seq);
      const controller = new AbortController();
      taskControllersRef.current.set(taskId, controller);
      setTaskStates((previous) => {
        const base: AiTaskState = previous[taskId] || {
          status: 'idle',
          result: null,
          error: '',
          updatedAt: null,
        };
        return { ...previous, [taskId]: { ...base, status: 'checking', error: '' } };
      });
      try {
        const result = await api.aiTask(
          { taskId, content: text, title: currentNameRef.current || '未命名' },
          controller.signal
        );
        if (taskSeqRef.current.get(taskId) !== seq || controller.signal.aborted) return;
        setTaskStates((previous) => ({
          ...previous,
          [taskId]: { status: 'idle', result, error: '', updatedAt: Date.now() },
        }));
      } catch (error) {
        if (taskSeqRef.current.get(taskId) !== seq || controller.signal.aborted) return;
        setTaskStates((previous) => {
          const base: AiTaskState = previous[taskId] || {
            status: 'idle',
            result: null,
            error: '',
            updatedAt: null,
          };
          return {
            ...previous,
            [taskId]: {
              ...base,
              status: 'error',
              error: error instanceof Error ? error.message : 'AI 任务失败',
            },
          };
        });
      } finally {
        if (taskSeqRef.current.get(taskId) === seq) taskControllersRef.current.delete(taskId);
      }
    },
    [abortTask]
  );

  const runInstructionTask = useCallback(
    async (task: AiTaskConfig): Promise<boolean> => {
      const currentSettings = settingsRef.current;
      if (!currentSettings || !metaRef.current?.apiKey.configured) return false;
      if (!hasDocumentRef.current) return false;
      const text = editorRef.current?.getValue() ?? contentRef.current;
      const instruction = (task.prompt || task.description || '').trim();
      if (!text.trim() || !instruction) return false;
      const context =
        editorRef.current?.getInstructionContext() ?? editorRef.current?.getPreviewContext();
      abortTask(task.id);
      const seq = (taskSeqRef.current.get(task.id) || 0) + 1;
      taskSeqRef.current.set(task.id, seq);
      const controller = new AbortController();
      taskControllersRef.current.set(task.id, controller);
      setTaskStates((previous) => {
        const base: AiTaskState = previous[task.id] || {
          status: 'idle',
          result: null,
          error: '',
          updatedAt: null,
        };
        return { ...previous, [task.id]: { ...base, status: 'checking', error: '' } };
      });
      try {
        const result = await api.aiInstruction(
          {
            instructionId: task.id,
            instruction,
            webSearch: task.webSearch,
            content: text,
            title: currentNameRef.current || '未命名',
            selection: context?.selection || '',
            before: context?.before || '',
            after: context?.after || '',
          },
          controller.signal
        );
        if (taskSeqRef.current.get(task.id) !== seq || controller.signal.aborted) return false;
        setTaskStates((previous) => ({
          ...previous,
          [task.id]: { status: 'idle', result, error: '', updatedAt: Date.now() },
        }));
        return true;
      } catch (error) {
        if (taskSeqRef.current.get(task.id) !== seq || controller.signal.aborted) return false;
        setTaskStates((previous) => {
          const base: AiTaskState = previous[task.id] || {
            status: 'idle',
            result: null,
            error: '',
            updatedAt: null,
          };
          return {
            ...previous,
            [task.id]: {
              ...base,
              status: 'error',
              error: error instanceof Error ? error.message : 'AI 指令没有完成',
            },
          };
        });
        return false;
      } finally {
        if (taskSeqRef.current.get(task.id) === seq) taskControllersRef.current.delete(task.id);
      }
    },
    [abortTask]
  );

  const openFile = useCallback(
    async (filePath: string, options: { fromRecent?: boolean } = {}): Promise<boolean> => {
      const safe = await ensureSafeToLeave();
      if (!safe) return false;
      abortAllTasks();
      setTaskStates({});
      setSuggestionDecisions({});
      setInstructionTasks([]);
      instructionTasksRef.current = [];
      try {
        const file = await api.openFile(filePath);
        clearAutoSaveTimer();
        currentPathRef.current = file.path;
        contentRef.current = file.content;
        setCurrentPath(file.path);
        setCurrentName(file.name);
        setContent(file.content);
        setActivePath(file.path);
        setDirty(false);
        dirtyRef.current = false;
        setSaveState('saved');
        setOutline([]);
        const editor = editorRef.current;
        if (editor) {
          editor.setValue(file.content, true);
          editor.focus();
        } else {
          pendingFocusRef.current = true;
          setEditorInitialValue(file.content);
          setHasDocument(true);
        }
        rememberRecent(file.path);
        return true;
      } catch (error) {
        pushToast(`打开文件失败：${errorMessage(error)}`, 'error');
        if (options.fromRecent) forgetRecent(filePath);
        return false;
      }
    },
    [abortAllTasks, clearAutoSaveTimer, ensureSafeToLeave, forgetRecent, pushToast, rememberRecent]
  );

  const newDocument = useCallback(async () => {
    const safe = await ensureSafeToLeave();
    if (!safe) return;
    clearAutoSaveTimer();
    abortAllTasks();
    setTaskStates({});
    setSuggestionDecisions({});
    setInstructionTasks([]);
    instructionTasksRef.current = [];
    currentPathRef.current = null;
    contentRef.current = '';
    setCurrentPath(null);
    setCurrentName('未命名');
    setContent('');
    setActivePath(null);
    setDirty(false);
    dirtyRef.current = false;
    setSaveState('saved');
    setOutline([]);
    const editor = editorRef.current;
    if (editor) {
      editor.setValue('', true);
      editor.focus();
    } else {
      pendingFocusRef.current = true;
      setEditorInitialValue('');
      setHasDocument(true);
    }
  }, [abortAllTasks, clearAutoSaveTimer, ensureSafeToLeave]);

  const scheduleAutoSave = useCallback(() => {
    clearAutoSaveTimer();
    const currentSettings = settingsRef.current;
    if (!currentSettings?.editor.autoSave) return;
    if (!currentPathRef.current) return;
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      void saveCurrent({ showErrors: false, allowDialog: false });
    }, Math.max(200, currentSettings.editor.autoSaveDelay));
  }, [clearAutoSaveTimer, saveCurrent]);

  const acceptTaskItem = useCallback(
    (taskId: string, item: AiTaskItem) => {
      const currentAi = settingsRef.current?.ai;
      const mode =
        currentAi?.modes.find((entry) => entry.id === currentAi.activeModeId) ||
        currentAi?.modes[0];
      const task =
        mode?.tasks?.find((entry) => entry.id === taskId) ||
        instructionTasksRef.current.find((entry) => entry.id === taskId);
      if (!task) return;
      const id = suggestionId(taskId, item);
      const quote = item.quote;
      const replacement = item.replacement;
      const canReplace = Boolean(
        task.apply && quote && replacement && replacement !== quote
      );
      if (!canReplace) {
        setSuggestionDecisions((previous) => ({ ...previous, [id]: 'accepted' }));
        pushToast('已采纳这条建议', 'success');
        return;
      }
      const current = editorRef.current?.getValue() ?? contentRef.current;
      const first = current.indexOf(quote);
      if (first < 0) {
        pushToast('原文已经变化，找不到要替换的内容', 'info');
        return;
      }
      if (current.indexOf(quote, first + quote.length) >= 0) {
        pushToast('原文片段不唯一，请手动修改', 'info');
        return;
      }
      const next = current.slice(0, first) + replacement + current.slice(first + quote.length);
      contentRef.current = next;
      setContent(next);
      editorRef.current?.setValue(next, false);
      setDirty(true);
      dirtyRef.current = true;
      setSaveState('dirty');
      setSuggestionDecisions((previous) => ({ ...previous, [id]: 'accepted' }));
      scheduleAutoSave();
      pushToast('已采纳并替换，可继续编辑', 'success');
    },
    [pushToast, scheduleAutoSave]
  );

  const ignoreSuggestion = useCallback((id: string) => {
    setSuggestionDecisions((previous) => ({ ...previous, [id]: 'ignored' }));
  }, []);

  const restoreSuggestion = useCallback((id: string) => {
    setSuggestionDecisions((previous) => {
      if (!(id in previous)) return previous;
      const next = { ...previous };
      delete next[id];
      return next;
    });
  }, []);

  const handleEditorInput = useCallback(
    (value: string) => {
      contentRef.current = value;
      setContent(value);
      setDirty(true);
      dirtyRef.current = true;
      setSaveState('dirty');
      scheduleAutoSave();
    },
    [scheduleAutoSave]
  );

  const openFileWithDialog = useCallback(async () => {
    if (!metaRef.current) return;
    if (metaRef.current.canUseNativeDialogs) {
      try {
        const picked = await api.openFileDialog({
          title: '打开文件',
          defaultPath: currentPathRef.current || settingsRef.current?.workspace.path,
        });
        if (!picked.canceled && picked.path) await openFile(picked.path);
      } catch (error) {
        pushToast(`打开文件对话框失败：${errorMessage(error)}`, 'error');
      }
      return;
    }
    const target = await openPathDialog({
      title: '打开文件',
      description: '输入要打开的文本文件路径。也可以直接点击左侧文件树中的文件。',
      initialValue: currentPathRef.current || settingsRef.current?.workspace.path || '',
      confirmLabel: '打开',
      mode: 'file',
    });
    if (target) await openFile(target);
  }, [openFile, openPathDialog, pushToast]);

  const openFolderWithDialog = useCallback(async () => {
    if (!metaRef.current) return;
    try {
      if (metaRef.current.canUseNativeDialogs) {
        const result = await api.openWorkspace();
        if (result.canceled) return;
        if (result.settings) replaceSettings(result.settings, true);
        if (result.tree) setWorkspace(result.tree);
        if (result.meta) setMeta(result.meta);
        setWorkspaceLoading(false);
        return;
      }
      const target = await openPathDialog({
        title: '打开文件夹',
        description: '输入要作为工作区的文件夹路径。',
        initialValue: settingsRef.current?.workspace.path || '',
        confirmLabel: '打开',
        mode: 'folder',
      });
      if (!target) return;
      const result = await api.openWorkspace(target);
      if (result.settings) replaceSettings(result.settings, true);
      if (result.tree) setWorkspace(result.tree);
      if (result.meta) setMeta(result.meta);
      setWorkspaceLoading(false);
    } catch (error) {
      pushToast(`打开文件夹失败：${errorMessage(error)}`, 'error');
    }
  }, [openPathDialog, pushToast, replaceSettings]);

  const handleSettingsChange = useCallback(
    (next: Settings) => {
      replaceSettings(next, false);
    },
    [replaceSettings]
  );

  const toggleSidebar = useCallback(() => {
    patchSettings((previous) => ({
      ...previous,
      appearance: {
        ...previous.appearance,
        showSidebar: !previous.appearance.showSidebar,
      },
    }));
  }, [patchSettings]);

  const toggleAiPanel = useCallback(() => {
    patchSettings((previous) => ({
      ...previous,
      appearance: {
        ...previous.appearance,
        showAiPanel: !previous.appearance.showAiPanel,
      },
    }));
  }, [patchSettings]);

  const toggleTheme = useCallback(() => {
    const current = settingsRef.current;
    if (!current) return;
    const preset = THEME_PRESETS.find(
      (item) => item.id === (current.appearance.isDark ? 'typora-light' : 'typora-dark')
    );
    if (!preset) return;
    replaceSettings(
      { ...current, appearance: appearanceFromPreset(preset, current.appearance) },
      false
    );
  }, [replaceSettings]);

  const openSettings = useCallback((tab: SettingsTab = 'appearance') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  }, []);

  const handleOpenExternal = useCallback((url: string) => {
    if (window.inkstone?.isDesktop) {
      void window.inkstone.openExternal(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }, []);

  const handleOpenInBrowser = useCallback(() => {
    void window.inkstone?.openInBrowser();
  }, []);

  const triggerAi = useCallback(() => {
    if (!settingsRef.current || !metaRef.current) return;
    if (!metaRef.current.apiKey.configured) {
      pushToast('请先在设置 → AI 中填写 DeepSeek API Key', 'info');
      openSettings('ai');
      return;
    }
    if (!hasDocumentRef.current) return;
    editorRef.current?.triggerCompletion(true);
  }, [openSettings, pushToast]);

  const handleSaveApiKey = useCallback(
    async (apiKey: string) => {
      const snapshot = settingsRef.current;
      if (!snapshot) throw new Error('设置尚未加载');
      if (settingsSaveTimerRef.current !== null) {
        window.clearTimeout(settingsSaveTimerRef.current);
        settingsSaveTimerRef.current = null;
      }
      const response = await enqueueSettingsSave(snapshot, { apiKey });
      if (settingsRef.current === snapshot) lastPersistedSettingsRef.current = snapshot;
      setMeta(response.meta);
      setAiRevision((value) => value + 1);
    },
    [enqueueSettingsSave]
  );

  const handleClearApiKey = useCallback(async () => {
    const snapshot = settingsRef.current;
    if (!snapshot) throw new Error('设置尚未加载');
    if (settingsSaveTimerRef.current !== null) {
      window.clearTimeout(settingsSaveTimerRef.current);
      settingsSaveTimerRef.current = null;
    }
    const response = await enqueueSettingsSave(snapshot, { clearApiKey: true });
    if (settingsRef.current === snapshot) lastPersistedSettingsRef.current = snapshot;
    setMeta(response.meta);
    setAiRevision((value) => value + 1);
  }, [enqueueSettingsSave]);

  const flushSettings = useCallback(async () => {
    if (settingsSaveTimerRef.current !== null) {
      window.clearTimeout(settingsSaveTimerRef.current);
      settingsSaveTimerRef.current = null;
    }
    const snapshot = settingsRef.current;
    if (!snapshot) return null;
    const response = await enqueueSettingsSave(snapshot);
    if (settingsRef.current === snapshot) lastPersistedSettingsRef.current = snapshot;
    return response;
  }, [enqueueSettingsSave]);

  const handleTestAi = useCallback(async () => {
    await flushSettings();
    return api.aiTest();
  }, [flushSettings]);

  const handlePreviewAi = useCallback(async (): Promise<AiPreviewResponse> => {
    await flushSettings();
    const context = editorRef.current?.getPreviewContext();
    const payload = context
      ? {
          before: context.before,
          after: context.after,
          title: context.title,
          selection: context.selection,
        }
      : {
          before: contentRef.current,
          after: '',
          title: currentNameRef.current || '未命名',
          selection: '',
        };
    return api.aiPreview(payload);
  }, [flushSettings]);

  const sendInstruction = useCallback(
    async (instruction: string, webSearch: boolean): Promise<boolean> => {
      const request = instruction.trim();
      if (!request) return false;
      if (!metaRef.current?.apiKey.configured) {
        pushToast('请先在设置 → AI 中填写 DeepSeek API Key', 'info');
        openSettings('ai');
        return false;
      }
      if (!hasDocumentRef.current) return false;
      const content = editorRef.current?.getValue() ?? contentRef.current;
      if (!content.trim()) {
        pushToast('先写一点正文，再让 AI 补充或修改', 'info');
        return false;
      }
      try {
        await flushSettings();
      } catch (error) {
        pushToast(`保存设置失败：${errorMessage(error)}`, 'error');
        return false;
      }
      const task: AiTaskConfig = {
        id: `instruction-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: '自由指令',
        description: request.slice(0, 240),
        prompt: request,
        enabled: true,
        auto: false,
        webSearch: Boolean(webSearch),
        apply: true,
      };
      instructionTasksRef.current = [...instructionTasksRef.current, task];
      setInstructionTasks((previous) => [...previous, task]);
      return runInstructionTask(task);
    },
    [flushSettings, openSettings, pushToast, runInstructionTask]
  );

  const triggerTask = useCallback(
    async (taskId: string) => {
      if (!metaRef.current?.apiKey.configured) {
        pushToast('请先在设置 → AI 中填写 DeepSeek API Key', 'info');
        openSettings('ai');
        return;
      }
      if (!hasDocumentRef.current) return;
      const instruction = instructionTasksRef.current.find((task) => task.id === taskId);
      if (instruction) {
        try {
          await flushSettings();
        } catch (error) {
          pushToast(`保存设置失败：${errorMessage(error)}`, 'error');
          return;
        }
        await runInstructionTask(instruction);
        return;
      }
      const currentAi = settingsRef.current?.ai;
      const mode =
        currentAi?.modes.find((item) => item.id === currentAi.activeModeId) ||
        currentAi?.modes[0];
      if (!mode?.tasks?.some((task) => task.id === taskId && task.enabled)) {
        pushToast('当前模式没有启用这个 AI 任务', 'info');
        return;
      }
      try {
        await flushSettings();
      } catch (error) {
        pushToast(`保存设置失败：${errorMessage(error)}`, 'error');
        return;
      }
      await runTask(taskId);
    },
    [flushSettings, openSettings, pushToast, runInstructionTask, runTask]
  );

  const triggerAllTasks = useCallback(async () => {
    if (!metaRef.current?.apiKey.configured) {
      pushToast('请先在设置 → AI 中填写 DeepSeek API Key', 'info');
      openSettings('ai');
      return;
    }
    if (!hasDocumentRef.current) return;
    const currentAi = settingsRef.current?.ai;
    const mode =
      currentAi?.modes.find((item) => item.id === currentAi.activeModeId) ||
      currentAi?.modes[0];
    const tasks = (mode?.tasks || []).filter((task) => task.enabled);
    if (!tasks.length) {
      pushToast('当前模式还没有启用 AI 任务', 'info');
      return;
    }
    try {
      await flushSettings();
    } catch (error) {
      pushToast(`保存设置失败：${errorMessage(error)}`, 'error');
      return;
    }
    await Promise.all(tasks.map((task) => runTask(task.id)));
  }, [flushSettings, openSettings, pushToast, runTask]);

  const setActiveMode = useCallback(
    (id: string) => {
      const current = settingsRef.current;
      if (!current || current.ai.activeModeId === id) return;
      if (!current.ai.modes.some((mode) => mode.id === id)) return;
      replaceSettings(
        { ...current, ai: { ...current.ai, activeModeId: id } },
        false
      );
      abortAllTasks();
      setTaskStates({});
      setSuggestionDecisions({});
      setInstructionTasks([]);
      instructionTasksRef.current = [];
      setAiRevision((value) => value + 1);
      void flushSettings().catch(() => {});
    },
    [abortAllTasks, flushSettings, replaceSettings]
  );

  const handleGenerateMode = useCallback(
    async (description: string): Promise<GeneratedMode> => {
      if (!metaRef.current?.apiKey.configured) {
        throw new Error('请先在 AI 标签页配置 DeepSeek API Key');
      }
      await flushSettings();
      return api.aiGenerateMode({ description });
    },
    [flushSettings]
  );

  const handleEditorError = useCallback(
    (message: string, _manual: boolean) => {
      pushToast(message, 'error');
    },
    [pushToast]
  );

  const handleEditorReady = useCallback(() => {
    if (pendingFocusRef.current) {
      pendingFocusRef.current = false;
      editorRef.current?.focus();
    }
  }, []);

  const handleOutlineClick = useCallback((item: OutlineItem) => {
    editorRef.current?.scrollToHeading(item.index);
  }, []);

  const boot = useCallback(async () => {
    setReady(false);
    setBootError('');
    setWorkspaceLoading(true);
    try {
      const bootstrap = await api.bootstrap();
      replaceSettings(bootstrap.settings, true);
      setMeta(bootstrap.meta);
      abortAllTasks();
      setTaskStates({});
      setSuggestionDecisions({});
      setInstructionTasks([]);
      instructionTasksRef.current = [];
      currentPathRef.current = null;
      contentRef.current = '';
      setCurrentPath(null);
      setCurrentName('未命名');
      setContent('');
      setActivePath(null);
      setDirty(false);
      dirtyRef.current = false;
      setSaveState('saved');
      setOutline([]);
      pendingFocusRef.current = true;
      setEditorInitialValue('');
      setHasDocument(true);
      setReady(true);
      try {
        const tree = await api.workspaceTree();
        setWorkspace(tree);
      } catch (error) {
        pushToast(`读取工作区失败：${errorMessage(error)}`, 'error');
      } finally {
        setWorkspaceLoading(false);
      }
    } catch (error) {
      setBootError(errorMessage(error));
      setWorkspaceLoading(false);
    }
  }, [abortAllTasks, pushToast, replaceSettings]);

  saveForCloseRef.current = async () => {
    const saved = await saveCurrent({ showErrors: true, allowDialog: true });
    if (saved) {
      try {
        await flushSettings();
      } catch {
        // The document is already safe; a settings flush failure must not keep the app open.
      }
    }
    return saved;
  };

  shortcutActionsRef.current = {
    settingsOpen,
    modalOpen: Boolean(pathDialog || confirmDialog),
    newDocument: () => void newDocument(),
    openFile: () => void openFileWithDialog(),
    save: () => void saveCurrent({ showErrors: true, allowDialog: true }),
    saveAs: () => void saveAs({ showErrors: true }),
    toggleSidebar,
    openSettings: () => openSettings('appearance'),
    triggerAi,
  };

  useEffect(() => {
    void boot();
  }, [boot]);

  useEffect(() => {
    if (!settings) return;
    applyAppearance(settings.appearance);
    if (window.inkstone?.isDesktop) {
      window.inkstone.setWindowTheme(settings.appearance.colors.bg);
    }
  }, [settings?.appearance]);

  useEffect(() => {
    document.title = hasDocument
      ? `${dirty ? '● ' : ''}${currentName || '未命名'} — inkstone`
      : 'inkstone';
  }, [currentName, dirty, hasDocument]);

  useEffect(() => {
    document.body.classList.toggle('is-desktop', desktop);
    return () => document.body.classList.remove('is-desktop');
  }, [desktop]);

  useEffect(() => {
    window.inkstone?.setDirty(dirty);
  }, [dirty]);

  useEffect(() => {
    if (desktop) return;
    const handler = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [desktop]);

  useEffect(() => {
    if (!desktop) return;
    const unsubscribe = window.inkstone?.onSaveAndClose(() => {
      void (async () => {
        let ok = false;
        try {
          ok = await saveForCloseRef.current();
        } catch {
          ok = false;
        }
        window.inkstone?.saveComplete(ok);
      })();
    });
    return () => unsubscribe?.();
  }, [desktop]);

  useEffect(() => {
    if (!settings) return;
    if (settings === lastPersistedSettingsRef.current) return;
    if (settingsSaveTimerRef.current !== null) {
      window.clearTimeout(settingsSaveTimerRef.current);
    }
    settingsSaveTimerRef.current = window.setTimeout(() => {
      settingsSaveTimerRef.current = null;
      const snapshot = settingsRef.current;
      if (!snapshot) return;
      void enqueueSettingsSave(snapshot)
        .then(() => {
          if (settingsRef.current === snapshot) {
            lastPersistedSettingsRef.current = snapshot;
          }
        })
        .catch((error: unknown) => {
          pushToast(`设置保存失败：${errorMessage(error)}`, 'error');
        });
    }, 400);
    return () => {
      if (settingsSaveTimerRef.current !== null) {
        window.clearTimeout(settingsSaveTimerRef.current);
        settingsSaveTimerRef.current = null;
      }
    };
  }, [enqueueSettingsSave, pushToast, settings]);

  useEffect(() => {
    const modeId = activeMode?.id || null;
    if (lastActiveModeIdRef.current === modeId) return;
    lastActiveModeIdRef.current = modeId;
    abortAllTasks();
    setTaskStates({});
    setSuggestionDecisions({});
    setInstructionTasks([]);
    instructionTasksRef.current = [];
    setAiRevision((value) => value + 1);
  }, [abortAllTasks, activeMode?.id]);

  useEffect(() => {
    if (!settings || !meta) return;
    abortAllTasks();
    if (!settings.appearance.showAiPanel) return;
    if (!meta.apiKey.configured) return;
    if (!hasDocument) return;
    if (content.trim().length < 20) return;
    if (!activeMode) return;
    const scheduled: string[] = [];
    for (const task of activeMode.tasks) {
      if (!task.enabled || !task.auto) continue;
      const timer = window.setTimeout(() => {
        taskTimersRef.current.delete(task.id);
        void runTask(task.id);
      }, task.webSearch ? 3500 : 2200);
      taskTimersRef.current.set(task.id, timer);
      scheduled.push(task.id);
    }
    return () => {
      for (const taskId of scheduled) {
        const timer = taskTimersRef.current.get(taskId);
        if (timer !== undefined) {
          window.clearTimeout(timer);
          taskTimersRef.current.delete(taskId);
        }
      }
      abortAllTasks();
    };
  }, [
    abortAllTasks,
    activeMode,
    aiRevision,
    content,
    hasDocument,
    meta?.apiKey.configured,
    runTask,
    settings?.ai.baseUrl,
    settings?.ai.model,
    settings?.ai.researchModel,
    settings?.ai.temperature,
    settings?.appearance.showAiPanel,
  ]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const state = shortcutActionsRef.current;
      if (!state || state.settingsOpen || state.modalOpen || event.repeat) return;
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        if (event.shiftKey) state.saveAs();
        else state.save();
        return;
      }
      if (key === 'n') {
        event.preventDefault();
        state.newDocument();
        return;
      }
      if (key === 'o') {
        event.preventDefault();
        state.openFile();
        return;
      }
      if (key === 'l' && event.shiftKey) {
        event.preventDefault();
        state.toggleSidebar();
        return;
      }
      if (key === ',') {
        event.preventDefault();
        state.openSettings();
        return;
      }
      if (event.shiftKey && event.code === 'Space') {
        event.preventDefault();
        state.triggerAi();
      }
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, []);

  const wordCount = useMemo(() => countWords(content), [content]);
  const lineCount = useMemo(() => countLines(content), [content]);

  if (!ready && !bootError) {
    return (
      <div className="boot-screen">
        <BrandHero />
        <p>正在准备纸面…</p>
        <span className="boot-spinner" aria-hidden="true" />
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="boot-screen boot-screen--error">
        <BrandHero />
        <p>无法启动 inkstone</p>
        <p className="boot-error-text">{bootError}</p>
        <button type="button" className="button button--primary" onClick={() => void boot()}>
          重试
        </button>
      </div>
    );
  }

  if (!settings || !meta) {
    return (
      <div className="boot-screen">
        <BrandHero />
        <span className="boot-spinner" aria-hidden="true" />
      </div>
    );
  }

  const menus: TopBarMenu[] = [
    {
      id: 'file',
      label: '文件',
      items: [
        { label: '新建', shortcut: 'Ctrl N', onSelect: () => void newDocument() },
        { label: '打开…', shortcut: 'Ctrl O', onSelect: () => void openFileWithDialog() },
        { label: '打开文件夹…', onSelect: () => void openFolderWithDialog() },
        ...(settings.workspace.recentFiles.length
          ? ([
              { separator: true },
              { header: true, label: '最近打开' },
              ...settings.workspace.recentFiles.slice(0, 5).map((path) => ({
                label: basename(path),
                title: path,
                onSelect: () => void openFile(path, { fromRecent: true }),
              })),
            ] as const)
          : []),
        { separator: true },
        {
          label: '保存',
          shortcut: 'Ctrl S',
          disabled: !hasDocument,
          onSelect: () => void saveCurrent({ showErrors: true, allowDialog: true }),
        },
        {
          label: '另存为…',
          shortcut: 'Ctrl Shift S',
          disabled: !hasDocument,
          onSelect: () => void saveAs({ showErrors: true }),
        },
        ...(desktop
          ? ([
              { separator: true },
              { label: '退出', onSelect: () => window.inkstone?.close() },
            ] as const)
          : []),
      ],
    },
    {
      id: 'view',
      label: '视图',
      items: [
        {
          label: '侧边栏',
          shortcut: 'Ctrl Shift L',
          checked: settings.appearance.showSidebar,
          onSelect: toggleSidebar,
        },
        {
          label: 'AI 助手面板',
          checked: settings.appearance.showAiPanel,
          onSelect: toggleAiPanel,
        },
        {
          label: settings.appearance.isDark ? '切换到浅色' : '切换到深色',
          onSelect: toggleTheme,
        },
        { separator: true },
        { label: '外观设置…', onSelect: () => openSettings('appearance') },
        { label: '编辑器设置…', onSelect: () => openSettings('editor') },
      ],
    },
    {
      id: 'ai',
      label: 'AI',
      items: [
        {
          label: '立即补全',
          shortcut: 'Ctrl Shift Space',
          disabled: !hasDocument,
          onSelect: triggerAi,
        },
        {
          label: '自动补全',
          checked: settings.ai.autoComplete,
          onSelect: () =>
            patchSettings((previous) => ({
              ...previous,
              ai: { ...previous.ai, autoComplete: !previous.ai.autoComplete },
            })),
        },
        { separator: true },
        ...(enabledTasks.length
          ? ([
              { header: true, label: '运行当前模式的 AI 任务' },
              ...enabledTasks.map((task) => ({
                label: task.name,
                title: task.description,
                disabled: !hasDocument,
                onSelect: () => void triggerTask(task.id),
              })),
              { separator: true },
            ] as const)
          : []),
        { label: '管理模式与 AI 任务…', onSelect: () => openSettings('modes') },
        { label: 'AI 设置…', onSelect: () => openSettings('ai') },
      ],
    },
    {
      id: 'modes',
      label: `模式：${activeMode?.name || '未选择'}`,
      items: [
        { header: true, label: '写作模式' },
        ...settings.ai.modes.map((mode) => ({
          label: mode.name,
          checked: mode.id === settings.ai.activeModeId,
          onSelect: () => setActiveMode(mode.id),
        })),
        { separator: true },
        { label: 'AI 生成 / 管理模式…', onSelect: () => openSettings('modes') },
      ],
    },
  ];

  const confirmClose = () => {
    const resolver = leaveResolverRef.current;
    leaveResolverRef.current = null;
    resolver?.('cancel');
    setConfirmDialog(null);
  };

  const pathClose = () => {
    const resolver = pathDialogResolveRef.current;
    pathDialogResolveRef.current = null;
    resolver?.(null);
    setPathDialog(null);
  };

  return (
    <div className={`app${desktop ? ' is-desktop' : ''}`}>
      <TopBar
        menus={menus}
        title={hasDocument ? currentName || '未命名' : 'inkstone'}
        dirty={hasDocument && dirty}
        isDark={settings.appearance.isDark}
        desktop={desktop}
        sidebarVisible={settings.appearance.showSidebar}
        aiPanelVisible={settings.appearance.showAiPanel}
        onToggleSidebar={toggleSidebar}
        onToggleAiPanel={toggleAiPanel}
        onToggleTheme={toggleTheme}
        onOpenSettings={() => openSettings('appearance')}
        onOpenInBrowser={handleOpenInBrowser}
      />
      <div className="app-body">
        {settings.appearance.showSidebar ? (
          <Sidebar
            key={settings.workspace.path}
            workspace={workspace}
            loading={workspaceLoading}
            activePath={activePath}
            tab={sidebarTab}
            outline={outline}
            onTabChange={setSidebarTab}
            onOpenFile={(node) => void openFile(node.path)}
            onRefresh={() => void refreshTree()}
            onNewFile={() => void newDocument()}
            onOpenFolder={() => void openFolderWithDialog()}
            onOutlineClick={handleOutlineClick}
            instructionComposer={
              <InstructionComposer
                configured={meta.apiKey.configured}
                hasDocument={hasDocument}
                content={content}
                onSendInstruction={sendInstruction}
              />
            }
          />
        ) : null}
        <main className="workspace-main">
          <div className="editor-area">
            <Editor
              ref={editorRef}
              initialValue={editorInitialValue}
              mode={settings.editor.mode}
              isDark={settings.appearance.isDark}
              title={currentName || '未命名'}
              aiSettings={settings.ai}
              aiConfigured={meta.apiKey.configured}
              aiRevision={aiRevision}
              onInput={handleEditorInput}
              onOutlineChange={setOutline}
              onError={handleEditorError}
              onReady={handleEditorReady}
            />
          </div>
          {settings.appearance.showStatusBar ? (
            <StatusBar
              filePath={currentPath}
              wordCount={wordCount}
              lineCount={lineCount}
              saveState={saveState}
            />
          ) : null}
        </main>
        {settings.appearance.showAiPanel ? (
          <AiPanel
            configured={meta.apiKey.configured}
            hasDocument={hasDocument}
            content={content}
            modeName={activeMode?.name || '未选择'}
            tasks={panelTasks}
            states={taskStates}
            decisions={suggestionDecisions}
            onRunAll={() => void triggerAllTasks()}
            onRunTask={(taskId) => void triggerTask(taskId)}
            onClose={toggleAiPanel}
            onOpenSettings={() => openSettings('ai')}
            onConfigureTasks={() => openSettings('modes')}
            onAccept={acceptTaskItem}
            onIgnore={ignoreSuggestion}
            onRestore={restoreSuggestion}
            onOpenExternal={handleOpenExternal}
          />
        ) : null}
      </div>

      {settingsOpen ? (
        <SettingsPanel
          tab={settingsTab}
          onTabChange={setSettingsTab}
          settings={settings}
          meta={meta}
          desktop={desktop}
          onChange={handleSettingsChange}
          onClose={() => setSettingsOpen(false)}
          onSaveApiKey={handleSaveApiKey}
          onClearApiKey={handleClearApiKey}
          onTestAi={handleTestAi}
          onPreviewAi={handlePreviewAi}
          onGenerateMode={handleGenerateMode}
          onOpenExternal={handleOpenExternal}
          onOpenInBrowser={handleOpenInBrowser}
        />
      ) : null}

      {confirmDialog ? <ConfirmDialog state={confirmDialog} onClose={confirmClose} /> : null}
      {pathDialog ? <PathDialog state={pathDialog} onClose={pathClose} /> : null}

      <Toasts toasts={toasts} onDismiss={(id) => setToasts((previous) => previous.filter((toast) => toast.id !== id))} />
    </div>
  );
}

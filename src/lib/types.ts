export type EditorMode = 'ir' | 'wysiwyg' | 'sv';
export type CompletionMode = 'chat' | 'fim';

export interface AppearanceColors {
  bg: string;
  sidebar: string;
  paper: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  accentSoft: string;
  codeBg: string;
  selection: string;
}

export interface AppearanceSettings {
  preset: string;
  isDark: boolean;
  colors: AppearanceColors;
  fontUi: string;
  fontEditor: string;
  fontMono: string;
  fontSize: number;
  uiScale: number;
  lineHeight: number;
  contentWidth: number;
  sidebarWidth: number;
  radius: number;
  showSidebar: boolean;
  showAiPanel: boolean;
  showStatusBar: boolean;
  customCss: string;
}

export interface EditorSettings {
  mode: EditorMode;
  autoSave: boolean;
  autoSaveDelay: number;
}

export interface WritingModeCompletion {
  systemPrompt: string;
  userTemplate: string;
  instruction: string;
}

export interface AiTaskConfig {
  id: string;
  name: string;
  description: string;
  prompt: string;
  enabled: boolean;
  auto: boolean;
  webSearch: boolean;
  apply: boolean;
}

export interface WritingMode {
  id: string;
  name: string;
  description: string;
  completion: WritingModeCompletion;
  tasks: AiTaskConfig[];
  /** Legacy prompt fields kept for profile migration and old API compatibility. */
  reviewPrompt?: string;
  researchPrompt?: string;
}

export type GeneratedTask = Omit<AiTaskConfig, 'id'>;

export type GeneratedMode = Omit<WritingMode, 'id' | 'tasks'> & {
  tasks: GeneratedTask[];
  model?: string;
};

export interface AiSettings {
  completionMode: CompletionMode;
  baseUrl: string;
  model: string;
  temperature: number;
  maxTokens: number;
  contextBefore: number;
  contextAfter: number;
  autoComplete: boolean;
  debounceMs: number;
  minContextChars: number;
  atLineEndOnly: boolean;
  timeoutMs: number;
  systemPrompt: string;
  userTemplate: string;
  instruction: string;
  autoReview: boolean;
  reviewPrompt: string;
  autoResearch: boolean;
  researchModel: string;
  researchPrompt: string;
  activeModeId: string;
  modes: WritingMode[];
}

export interface WorkspaceSettings {
  path: string;
  recentFiles: string[];
}

export interface WindowSettings {
  width: number;
  height: number;
}

export interface Settings {
  version: number;
  appearance: AppearanceSettings;
  editor: EditorSettings;
  ai: AiSettings;
  workspace: WorkspaceSettings;
  window: WindowSettings;
}

export interface ApiKeyStatus {
  configured: boolean;
  source: 'config' | 'env' | 'none';
}

export interface AppMeta {
  version: string;
  appName: string;
  platform: string;
  electronVersion: string | null;
  isDesktopServer: boolean;
  canUseNativeDialogs: boolean;
  apiKey: ApiKeyStatus;
  serverUrl: string;
  configPath: string;
}

export type SettingsTab = 'appearance' | 'editor' | 'ai' | 'modes' | 'about';

export interface AiPreviewResponse {
  mode: string;
  messages?: Array<{ role: string; content: string }>;
  prompt?: string;
  suffix?: string;
}

export type AiReviewType = 'typo' | 'grammar' | 'clarity' | 'style' | 'consistency' | 'other';
export type AiReviewSeverity = 'low' | 'medium' | 'high';

export interface AiReviewIssue {
  type: AiReviewType;
  severity: AiReviewSeverity;
  quote: string;
  message: string;
  suggestion: string;
  replacement: string;
}

export interface AiReviewResult {
  summary: string;
  issues: AiReviewIssue[];
  truncated?: boolean;
  model?: string;
}

export interface AiResearchFinding {
  title: string;
  detail: string;
}

export interface AiResearchSource {
  url: string;
  title: string;
  snippet: string;
  siteName: string;
}

export type AiTaskStatus = 'idle' | 'checking' | 'error';

export type SuggestionDecision = 'accepted' | 'ignored';

export interface AiTaskItem {
  title: string;
  detail: string;
  quote: string;
  replacement: string;
  severity: 'high' | 'medium' | 'low';
}

export interface AiTaskState {
  status: AiTaskStatus;
  result: AiTaskResult | null;
  error: string;
  updatedAt: number | null;
}

export interface AiTaskResult {
  taskId: string;
  taskName: string;
  summary: string;
  items: AiTaskItem[];
  questions: string[];
  sources: AiResearchSource[];
  usedWebSearch?: boolean;
  truncated?: boolean;
  model?: string;
}

export interface AiResearchResult {
  summary: string;
  findings: AiResearchFinding[];
  angles: string[];
  questions: string[];
  sources: AiResearchSource[];
  usedWebSearch?: boolean;
  truncated?: boolean;
  model?: string;
}

export interface AiModeGenerationResult extends GeneratedMode {
  model?: string;
}

export interface BootstrapResponse {
  settings: Settings;
  meta: AppMeta;
}

export interface TreeNode {
  name: string;
  type: 'dir' | 'file';
  path: string;
  relativePath: string;
  children?: TreeNode[];
}

export interface WorkspaceTree {
  path: string;
  name: string;
  tree: TreeNode[];
  truncated: boolean;
}

export interface FileMeta {
  path: string;
  name: string;
  size: number;
  mtime: number;
}

export interface OpenFileResult extends FileMeta {
  content: string;
}

export interface EditorContext {
  before: string;
  after: string;
  title: string;
  selection: string;
  atBlockEnd: boolean;
  collapsed: boolean;
}

export interface OutlineItem {
  level: number;
  text: string;
  index: number;
}

export interface PathDialogState {
  title: string;
  description?: string;
  initialValue: string;
  confirmLabel?: string;
  mode: 'file' | 'folder';
  onSubmit: (value: string) => Promise<void> | void;
}

export interface ConfirmDialogState {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  secondaryLabel?: string;
  tone?: 'default' | 'danger';
  onConfirm: () => Promise<void> | void;
  onSecondary?: () => Promise<void> | void;
  onCancel?: () => void;
}

export interface ToastMessage {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

export interface AiStatusPayload {
  status: 'idle' | 'thinking' | 'suggestion' | 'error' | 'unconfigured';
  message?: string;
}

declare global {
  interface Window {
    inkstone?: {
      isDesktop: true;
      platform: string;
      versions: { electron: string; chrome: string };
      minimize: () => void;
      toggleMaximize: () => void;
      close: () => void;
      isMaximized: () => Promise<boolean>;
      onMaximizeChange: (callback: (maximized: boolean) => void) => () => void;
      openExternal: (url: string) => Promise<void>;
      openInBrowser: () => Promise<void>;
      setWindowTheme: (color: string) => void;
      setDirty: (dirty: boolean) => void;
      onSaveAndClose: (callback: () => void) => () => void;
      saveComplete: (success: boolean) => void;
    };
  }
}

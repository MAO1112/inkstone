import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  Layers,
  Maximize2,
  Minimize2,
  Palette,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { TASK_TEMPLATES } from '../lib/taskTemplates';
import type {
  AiPreviewResponse,
  AiTaskConfig,
  AppMeta,
  GeneratedMode,
  Settings,
  SettingsTab,
  WritingMode,
} from '../lib/types';
import { THEME_PRESETS, appearanceFromPreset, hexToRgba, isHexColor } from '../lib/theme';
import { Brand, BrandHero } from './Brand';

interface SettingsPanelProps {
  tab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  settings: Settings;
  meta: AppMeta;
  desktop: boolean;
  onChange: (next: Settings) => void;
  onClose: () => void;
  onSaveApiKey: (apiKey: string) => Promise<void>;
  onClearApiKey: () => Promise<void>;
  onTestAi: () => Promise<{ ok: boolean; text?: string; model?: string; mode?: string }>;
  onPreviewAi: () => Promise<AiPreviewResponse>;
  onGenerateMode: (description: string) => Promise<GeneratedMode>;
  onOpenExternal: (url: string) => void;
  onOpenInBrowser: () => void;
}

const TABS: Array<{ id: SettingsTab; label: string; icon: ReactNode }> = [
  { id: 'appearance', label: '外观', icon: <Palette size={15} strokeWidth={1.7} /> },
  { id: 'editor', label: '编辑器', icon: <SlidersHorizontal size={15} strokeWidth={1.7} /> },
  { id: 'modes', label: '模式', icon: <Layers size={15} strokeWidth={1.7} /> },
  { id: 'ai', label: 'AI', icon: <Sparkles size={15} strokeWidth={1.7} /> },
  { id: 'about', label: '关于', icon: <Info size={15} strokeWidth={1.7} /> },
];

const MODE_EXAMPLES = [
  '游戏评测，面向 Steam 玩家，关注玩法、画面、优化、价格和内容量，不剧透，结论明确。',
  '技术教程，面向初学者，步骤清晰、可复现，先讲清前提再给命令，指出常见坑。',
  '影评，按镜头语言、叙事、表演和主题展开，少剧透，区分事实与个人感受。',
  '产品体验，写清使用场景、实际流程、优缺点和适合谁，不做空泛广告。',
  '行业分析，引用公开数据，区分事实、推测和观点，给出来源和不确定性。',
];

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="settings-section">
      <div className="settings-section-head">
        <h3>{title}</h3>
        {description ? <p>{description}</p> : null}
      </div>
      <div className="settings-section-body">{children}</div>
    </section>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className={`settings-toggle-row${disabled ? ' is-disabled' : ''}`}>
      <div className="settings-row-copy">
        <span className="settings-row-label">{label}</span>
        {hint ? <span className="settings-row-hint">{hint}</span> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`switch${checked ? ' is-on' : ''}`}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span className="switch-thumb" />
      </button>
    </div>
  );
}

function RangeRow({
  label,
  value,
  min,
  max,
  step,
  suffix,
  hint,
  percent,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  hint?: string;
  percent?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label className="settings-field">
      <span className="settings-field-head">
        <span className="settings-field-label">{label}</span>
        <span className="settings-field-value">
          {percent ? `${Math.round(value * 100)}%` : `${value}${suffix || ''}`}
        </span>
      </span>
      <input
        className="range-input"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {hint ? <span className="settings-field-hint">{hint}</span> : null}
    </label>
  );
}

function TextRow({
  label,
  value,
  onChange,
  hint,
  placeholder,
  mono,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  placeholder?: string;
  mono?: boolean;
  disabled?: boolean;
}) {
  return (
    <label className={`settings-field${disabled ? ' is-disabled' : ''}`}>
      <span className="settings-field-label">{label}</span>
      <input
        className={`text-input${mono ? ' is-mono' : ''}`}
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint ? <span className="settings-field-hint">{hint}</span> : null}
    </label>
  );
}

function TextareaRow({
  label,
  value,
  onChange,
  hint,
  rows = 5,
  mono,
  disabled,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  rows?: number;
  mono?: boolean;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <label className={`settings-field${disabled ? ' is-disabled' : ''}`}>
      <span className="settings-field-label">{label}</span>
      <textarea
        className={`text-area${mono ? ' is-mono' : ''}`}
        value={value}
        rows={rows}
        spellCheck={false}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint ? <span className="settings-field-hint">{hint}</span> : null}
    </label>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const pickerValue = isHexColor(value) ? value : '#000000';
  return (
    <div className="color-field">
      <span className="color-field-label">{label}</span>
      <div className="color-field-inputs">
        <input
          type="color"
          className="color-picker"
          value={pickerValue}
          aria-label={`${label}颜色选择`}
          onChange={(event) => onChange(event.target.value)}
        />
        <input
          className="text-input color-text"
          value={value}
          spellCheck={false}
          aria-label={label}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}

function ThemeCard({
  preset,
  active,
  onSelect,
}: {
  preset: (typeof THEME_PRESETS)[number];
  active: boolean;
  onSelect: () => void;
}) {
  const c = preset.colors;
  return (
    <button
      type="button"
      className={`theme-card${active ? ' is-active' : ''}`}
      onClick={onSelect}
      title={preset.description}
    >
      <div className="theme-preview" style={{ background: c.bg }}>
        <div className="theme-preview-side" style={{ background: c.sidebar }} />
        <div className="theme-preview-paper" style={{ background: c.paper }}>
          <span className="theme-preview-line theme-preview-line--strong" style={{ background: c.text }} />
          <span className="theme-preview-line" style={{ background: c.muted }} />
          <span className="theme-preview-line theme-preview-line--short" style={{ background: c.muted }} />
          <span className="theme-preview-pill" style={{ background: c.accent }} />
        </div>
      </div>
      <span className="theme-card-meta">
        <span className="theme-card-name">{preset.name}</span>
        <span className="theme-card-description">{preset.description}</span>
      </span>
      {active ? (
        <span className="theme-card-check">
          <Check size={12} strokeWidth={2.4} />
        </span>
      ) : null}
    </button>
  );
}

export function SettingsPanel({
  tab,
  onTabChange,
  settings,
  meta,
  desktop,
  onChange,
  onClose,
  onSaveApiKey,
  onClearApiKey,
  onTestAi,
  onPreviewAi,
  onGenerateMode,
  onOpenExternal,
  onOpenInBrowser,
}: SettingsPanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyMessage, setKeyMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [testMessage, setTestMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [previewResult, setPreviewResult] = useState<AiPreviewResponse | null>(null);
  const [fullscreen, setFullscreen] = useState(() => {
    try {
      return window.localStorage.getItem('inkstone:settings-fullscreen') === '1';
    } catch {
      return false;
    }
  });
  const [editingModeId, setEditingModeId] = useState(settings.ai.activeModeId);
  const [generatorDescription, setGeneratorDescription] = useState('');
  const [generatingMode, setGeneratingMode] = useState(false);
  const [generationError, setGenerationError] = useState('');
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const modes = settings.ai.modes;
  const activeMode =
    modes.find((mode) => mode.id === settings.ai.activeModeId) || modes[0] || null;
  const editingMode =
    modes.find((mode) => mode.id === editingModeId) || activeMode || null;

  const toggleFullscreen = () => {
    setFullscreen((previous) => {
      const next = !previous;
      try {
        window.localStorage.setItem('inkstone:settings-fullscreen', next ? '1' : '0');
      } catch {
        // The toggle still works when storage is unavailable.
      }
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (fullscreen) {
          toggleFullscreen();
          return;
        }
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [fullscreen, onClose]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [tab]);

  useEffect(() => {
    if (!modes.length) return;
    if (!modes.some((mode) => mode.id === editingModeId)) {
      setEditingModeId(settings.ai.activeModeId || modes[0].id);
    }
  }, [editingModeId, modes, settings.ai.activeModeId]);

  const updateAppearance = (patch: Partial<Settings['appearance']>) => {
    onChange({ ...settings, appearance: { ...settings.appearance, ...patch } });
  };

  const applyPreset = (presetId: string) => {
    const preset = THEME_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    onChange({ ...settings, appearance: appearanceFromPreset(preset, settings.appearance) });
  };

  const updateColor = (key: keyof Settings['appearance']['colors'], value: string) => {
    const colors = { ...settings.appearance.colors, [key]: value };
    if (key === 'accent' && isHexColor(value)) {
      colors.accentSoft = hexToRgba(value, 0.1);
      colors.selection = hexToRgba(value, 0.22);
    }
    updateAppearance({ preset: 'custom', colors });
  };

  const updateEditor = (patch: Partial<Settings['editor']>) => {
    onChange({ ...settings, editor: { ...settings.editor, ...patch } });
  };

  const updateAi = (patch: Partial<Settings['ai']>) => {
    onChange({ ...settings, ai: { ...settings.ai, ...patch } });
  };

  const fimMode = settings.ai.completionMode === 'fim';
  const keyConfigured = meta.apiKey.configured;
  const keySource = meta.apiKey.source;

  const makeModeId = () => {
    try {
      return `mode-${crypto.randomUUID()}`;
    } catch {
      return `mode-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
  };

  const makeTaskId = () => {
    try {
      return `task-${crypto.randomUUID()}`;
    } catch {
      return `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
  };

  const updateMode = (id: string, updater: (mode: WritingMode) => WritingMode) => {
    const current = settingsRef.current;
    onChange({
      ...current,
      ai: {
        ...current.ai,
        modes: current.ai.modes.map((mode) => (mode.id === id ? updater(mode) : mode)),
      },
    });
  };

  const setModeActive = (id: string) => {
    const current = settingsRef.current;
    onChange({ ...current, ai: { ...current.ai, activeModeId: id } });
  };

  const addMode = (duplicate = false) => {
    const current = settingsRef.current;
    const source = editingMode || activeMode;
    if (!source) return;
    const id = makeModeId();
    const mode: WritingMode = {
      ...source,
      id,
      name: duplicate ? `${source.name} 副本` : '新写作模式',
      description: duplicate ? source.description : '',
      completion: { ...source.completion },
      tasks: (source.tasks || []).map((task) => ({ ...task })),
    };
    onChange({
      ...current,
      ai: {
        ...current.ai,
        modes: [...current.ai.modes, mode],
        activeModeId: id,
      },
    });
    setEditingModeId(id);
  };

  const deleteMode = (id: string) => {
    const current = settingsRef.current;
    if (current.ai.modes.length <= 1) return;
    const target = current.ai.modes.find((mode) => mode.id === id);
    if (!target) return;
    if (!window.confirm(`删除写作模式「${target.name}」？`)) return;
    const remaining = current.ai.modes.filter((mode) => mode.id !== id);
    const activeModeId =
      current.ai.activeModeId === id ? remaining[0].id : current.ai.activeModeId;
    onChange({
      ...current,
      ai: { ...current.ai, modes: remaining, activeModeId },
    });
    setEditingModeId(activeModeId);
  };

  const addTask = (templateId: string) => {
    if (!editingMode) return;
    const template =
      TASK_TEMPLATES.find((item) => item.templateId === templateId) ||
      TASK_TEMPLATES[TASK_TEMPLATES.length - 1];
    const task: AiTaskConfig = {
      id: makeTaskId(),
      name: template.name,
      description: template.description,
      prompt: template.prompt,
      enabled: true,
      auto: template.auto,
      webSearch: template.webSearch,
      apply: template.apply,
    };
    updateMode(editingMode.id, (mode) => ({
      ...mode,
      tasks: [...(mode.tasks || []), task],
    }));
  };

  const updateTask = (taskId: string, updater: (task: AiTaskConfig) => AiTaskConfig) => {
    if (!editingMode) return;
    updateMode(editingMode.id, (mode) => ({
      ...mode,
      tasks: (mode.tasks || []).map((task) => (task.id === taskId ? updater(task) : task)),
    }));
  };

  const removeTask = (taskId: string) => {
    if (!editingMode) return;
    updateMode(editingMode.id, (mode) => ({
      ...mode,
      tasks: (mode.tasks || []).filter((task) => task.id !== taskId),
    }));
  };

  const handleGenerateMode = async () => {
    const description = generatorDescription.trim();
    if (!description) {
      setGenerationError('请先描述你要写什么类型的文本');
      return;
    }
    if (!keyConfigured) {
      setGenerationError('请先在 AI 标签页配置 DeepSeek API Key');
      return;
    }
    setGeneratingMode(true);
    setGenerationError('');
    try {
      const generated = await onGenerateMode(description);
      const current = settingsRef.current;
      const id = makeModeId();
      const mode: WritingMode = {
        id,
        name: generated.name,
        description: generated.description,
        completion: { ...generated.completion },
        tasks: (generated.tasks || []).map((task) => ({
          id: makeTaskId(),
          ...task,
        })),
      };
      onChange({
        ...current,
        ai: {
          ...current.ai,
          modes: [...current.ai.modes, mode],
          activeModeId: id,
        },
      });
      setEditingModeId(id);
      setGeneratorDescription('');
    } catch (error) {
      setGenerationError(error instanceof Error ? error.message : '生成写作模式失败');
    } finally {
      setGeneratingMode(false);
    }
  };

  const handleSaveKey = async () => {
    const value = apiKeyInput.trim();
    if (!value) {
      setKeyMessage({ tone: 'error', text: '请先输入 DeepSeek API Key' });
      return;
    }
    setKeyBusy(true);
    setKeyMessage(null);
    try {
      await onSaveApiKey(value);
      setApiKeyInput('');
      setKeyMessage({ tone: 'success', text: 'API Key 已保存到本机配置' });
    } catch (error) {
      setKeyMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : '保存 API Key 失败',
      });
    } finally {
      setKeyBusy(false);
    }
  };

  const handleClearKey = async () => {
    setKeyBusy(true);
    setKeyMessage(null);
    try {
      await onClearApiKey();
      setApiKeyInput('');
      setKeyMessage({ tone: 'success', text: '已清除本机保存的 API Key' });
    } catch (error) {
      setKeyMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : '清除 API Key 失败',
      });
    } finally {
      setKeyBusy(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestMessage(null);
    try {
      const result = await onTestAi();
      setTestMessage({
        tone: 'success',
        text: `连接成功${result.model ? `（${result.model}）` : ''}${result.text ? ` · ${result.text}` : ''}`,
      });
    } catch (error) {
      setTestMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : '连接测试失败',
      });
    } finally {
      setTesting(false);
    }
  };

  const handlePreview = async () => {
    setPreviewing(true);
    setPreviewError('');
    try {
      setPreviewResult(await onPreviewAi());
    } catch (error) {
      setPreviewResult(null);
      setPreviewError(error instanceof Error ? error.message : '预览生成失败');
    } finally {
      setPreviewing(false);
    }
  };

  return createPortal(
    <div
      className={`settings-backdrop${fullscreen ? ' is-fullscreen' : ''}`}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !fullscreen) onClose();
      }}
    >
      <aside
        className={`settings-panel${fullscreen ? ' is-fullscreen' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="设置"
      >
        <header className="settings-header">
          <div className="settings-header-copy">
            <div className="settings-brand">
              <Brand />
              <span className="settings-brand-label">设置</span>
            </div>
            <p>更改会自动保存在本机。</p>
          </div>
          <div className="settings-header-actions">
            <button
              type="button"
              className="icon-button"
              title={fullscreen ? '退出全屏设置' : '全屏设置'}
              aria-label={fullscreen ? '退出全屏设置' : '全屏设置'}
              aria-pressed={fullscreen}
              onClick={toggleFullscreen}
            >
              {fullscreen ? (
                <Minimize2 size={17} strokeWidth={1.7} />
              ) : (
                <Maximize2 size={17} strokeWidth={1.7} />
              )}
            </button>
            <button type="button" className="icon-button" title="关闭设置" aria-label="关闭设置" onClick={onClose}>
              <X size={18} strokeWidth={1.7} />
            </button>
          </div>
        </header>

        <div className="settings-tabs" role="tablist" aria-label="设置分类">
          {TABS.map((item) => (
            <button
              type="button"
              role="tab"
              key={item.id}
              aria-selected={tab === item.id}
              className={`settings-tab${tab === item.id ? ' is-active' : ''}`}
              onClick={() => onTabChange(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <div className="settings-scroll" ref={scrollRef}>
          {tab === 'appearance' ? (
            <div className="settings-content">
              <Section
                title="主题"
                description="选一个起点，再继续调整颜色、字体和页面宽度。"
              >
                <div className="theme-grid">
                  {THEME_PRESETS.map((preset) => (
                    <ThemeCard
                      key={preset.id}
                      preset={preset}
                      active={settings.appearance.preset === preset.id}
                      onSelect={() => applyPreset(preset.id)}
                    />
                  ))}
                </div>
                {settings.appearance.preset === 'custom' ? (
                  <p className="settings-inline-note">当前使用自定义颜色。</p>
                ) : null}
              </Section>

              <Section title="页面颜色" description="点击色块可以快速选择；也可以直接输入 #hex 或 rgba()。">
                <div className="color-grid">
                  <ColorField label="窗口背景" value={settings.appearance.colors.bg} onChange={(value) => updateColor('bg', value)} />
                  <ColorField label="侧边栏" value={settings.appearance.colors.sidebar} onChange={(value) => updateColor('sidebar', value)} />
                  <ColorField label="纸面" value={settings.appearance.colors.paper} onChange={(value) => updateColor('paper', value)} />
                  <ColorField label="正文" value={settings.appearance.colors.text} onChange={(value) => updateColor('text', value)} />
                  <ColorField label="次要文字" value={settings.appearance.colors.muted} onChange={(value) => updateColor('muted', value)} />
                  <ColorField label="边框" value={settings.appearance.colors.border} onChange={(value) => updateColor('border', value)} />
                  <ColorField label="强调色" value={settings.appearance.colors.accent} onChange={(value) => updateColor('accent', value)} />
                  <ColorField label="代码背景" value={settings.appearance.colors.codeBg} onChange={(value) => updateColor('codeBg', value)} />
                </div>
                <p className="settings-inline-note">修改任意颜色会切换到自定义主题；高亮与选区颜色会跟随强调色。</p>
              </Section>

              <Section title="文字与排版">
                <div className="settings-stack">
                  <TextRow
                    label="界面字体"
                    value={settings.appearance.fontUi}
                    mono
                    onChange={(value) => updateAppearance({ fontUi: value })}
                  />
                  <TextRow
                    label="正文字体"
                    value={settings.appearance.fontEditor}
                    mono
                    onChange={(value) => updateAppearance({ fontEditor: value })}
                  />
                  <TextRow
                    label="代码字体"
                    value={settings.appearance.fontMono}
                    mono
                    onChange={(value) => updateAppearance({ fontMono: value })}
                  />
                  <p className="settings-inline-note">
                    字体使用 CSS font-family 写法，可以直接填入本机已安装的字体名。
                  </p>
                  <RangeRow
                    label="界面字号"
                    value={settings.appearance.uiScale}
                    min={0.9}
                    max={1.3}
                    step={0.01}
                    percent
                    hint="菜单、侧栏、AI 检查面板、设置和状态栏的整体字号；默认 110%。"
                    onChange={(value) => updateAppearance({ uiScale: value })}
                  />
                  <RangeRow
                    label="正文字号"
                    value={settings.appearance.fontSize}
                    min={13}
                    max={24}
                    step={1}
                    suffix="px"
                    onChange={(value) => updateAppearance({ fontSize: value })}
                  />
                  <RangeRow
                    label="行高"
                    value={settings.appearance.lineHeight}
                    min={1.4}
                    max={2.2}
                    step={0.05}
                    onChange={(value) => updateAppearance({ lineHeight: value })}
                  />
                  <RangeRow
                    label="正文最大宽度"
                    value={settings.appearance.contentWidth}
                    min={600}
                    max={1100}
                    step={10}
                    suffix="px"
                    onChange={(value) => updateAppearance({ contentWidth: value })}
                  />
                  <RangeRow
                    label="侧边栏宽度"
                    value={settings.appearance.sidebarWidth}
                    min={210}
                    max={360}
                    step={2}
                    suffix="px"
                    onChange={(value) => updateAppearance({ sidebarWidth: value })}
                  />
                  <RangeRow
                    label="圆角"
                    value={settings.appearance.radius}
                    min={0}
                    max={16}
                    step={1}
                    suffix="px"
                    onChange={(value) => updateAppearance({ radius: value })}
                  />
                </div>
              </Section>

              <Section title="界面">
                <div className="settings-stack">
                  <ToggleRow
                    label="显示侧边栏"
                    hint="文件树与大纲；也可以按 Ctrl+Shift+L 切换"
                    checked={settings.appearance.showSidebar}
                    onChange={(value) => updateAppearance({ showSidebar: value })}
                  />
                  <ToggleRow
                    label="显示 AI 助手面板"
                    hint="右侧的自动检查、改进建议和资料检索"
                    checked={settings.appearance.showAiPanel}
                    onChange={(value) => updateAppearance({ showAiPanel: value })}
                  />
                  <ToggleRow
                    label="显示底部状态栏"
                    hint="字数、保存状态和 AI 状态"
                    checked={settings.appearance.showStatusBar}
                    onChange={(value) => updateAppearance({ showStatusBar: value })}
                  />
                </div>
              </Section>

              <Section title="自定义 CSS" description="把你想覆盖的样式写在这里，会立即生效。">
                <TextareaRow
                  label="页面样式"
                  value={settings.appearance.customCss}
                  rows={8}
                  mono
                  placeholder={'/* 例如：\n.inkstone-editor .vditor-reset h1 { letter-spacing: -0.02em; }\n*/'}
                  onChange={(value) => updateAppearance({ customCss: value })}
                />
              </Section>
            </div>
          ) : null}

          {tab === 'editor' ? (
            <div className="settings-content">
              <Section title="编辑模式" description="即时渲染最接近 Typora 的写作体验。">
                <div className="mode-grid">
                  <button
                    type="button"
                    className={`mode-card${settings.editor.mode === 'ir' ? ' is-active' : ''}`}
                    onClick={() => updateEditor({ mode: 'ir' })}
                  >
                    <span className="mode-card-title">即时渲染</span>
                    <span className="mode-card-description">输入 Markdown 后立即排版，像 Typora 一样。</span>
                  </button>
                  <button
                    type="button"
                    className={`mode-card${settings.editor.mode === 'wysiwyg' ? ' is-active' : ''}`}
                    onClick={() => updateEditor({ mode: 'wysiwyg' })}
                  >
                    <span className="mode-card-title">所见即所得</span>
                    <span className="mode-card-description">更接近富文本编辑器的交互方式。</span>
                  </button>
                </div>
                {settings.editor.mode === 'sv' ? (
                  <p className="settings-inline-note">当前配置为旧的“分屏预览”模式，选择上面任一模式即可切换。</p>
                ) : null}
                <p className="settings-inline-note">切换模式会重建编辑器视图，保留当前内容，但会清空撤销历史。</p>
              </Section>

              <Section title="保存">
                <div className="settings-stack">
                  <ToggleRow
                    label="自动保存"
                    hint="输入停止后自动写入当前文件"
                    checked={settings.editor.autoSave}
                    onChange={(value) => updateEditor({ autoSave: value })}
                  />
                  <RangeRow
                    label="自动保存延迟"
                    value={settings.editor.autoSaveDelay}
                    min={200}
                    max={3000}
                    step={50}
                    suffix="ms"
                    onChange={(value) => updateEditor({ autoSaveDelay: value })}
                  />
                  <p className="settings-inline-note">
                    未命名文档需要先保存一次；之后会自动保存。也可以随时按 Ctrl+S。
                  </p>
                </div>
              </Section>
            </div>
          ) : null}

          {tab === 'ai' ? (
            <div className="settings-content">
              <Section
                title="DeepSeek API Key"
                description="不需要登录账号。Key 只保存在本机配置文件里，不会发回页面；AI 请求由本地服务代为转发。"
              >
                <div className="ai-key-status">
                  <span className={`status-pill${keyConfigured ? ' is-ok' : ''}`}>
                    {keyConfigured
                      ? keySource === 'env'
                        ? '已从环境变量读取'
                        : '已保存到本机'
                      : '未配置'}
                  </span>
                  <button
                    type="button"
                    className="inline-link"
                    onClick={() => onOpenExternal('https://platform.deepseek.com/api_keys')}
                  >
                    获取 DeepSeek API Key
                    <ExternalLink size={12} />
                  </button>
                </div>
                <div className="api-key-row">
                  <div className="api-key-input-wrap">
                    <input
                      className="text-input api-key-input"
                      type={showApiKey ? 'text' : 'password'}
                      value={apiKeyInput}
                      placeholder={keyConfigured ? '输入新的 Key 以替换' : 'sk-...'}
                      spellCheck={false}
                      autoComplete="off"
                      onChange={(event) => setApiKeyInput(event.target.value)}
                    />
                    <button
                      type="button"
                      className="icon-button api-key-eye"
                      title={showApiKey ? '隐藏 Key' : '显示 Key'}
                      aria-label={showApiKey ? '隐藏 Key' : '显示 Key'}
                      onClick={() => setShowApiKey((value) => !value)}
                    >
                      {showApiKey ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="button button--primary button--small"
                    disabled={keyBusy || !apiKeyInput.trim()}
                    onClick={() => void handleSaveKey()}
                  >
                    {keyBusy ? '保存中…' : '保存 Key'}
                  </button>
                  {keySource === 'config' ? (
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      disabled={keyBusy}
                      onClick={() => void handleClearKey()}
                    >
                      清除
                    </button>
                  ) : null}
                </div>
                {keySource === 'env' ? (
                  <p className="settings-inline-note">
                    当前使用环境变量 <code>DEEPSEEK_API_KEY</code>。保存新的 Key 后会优先使用本机配置。
                  </p>
                ) : null}
                {keyMessage ? (
                  <p className={`field-message field-message--${keyMessage.tone}`}>{keyMessage.text}</p>
                ) : null}
              </Section>

              <Section
                title="写作模式"
                description="每个模式有自己的续写提示词和一组 AI 任务；切换模式会同时切换右侧助手显示的检查、核对、文笔优化等任务。"
              >
                <div className="settings-stack">
                  <div className="mode-current">
                    <div className="mode-current-copy">
                      <strong>{activeMode?.name || '未选择模式'}</strong>
                      <span>{activeMode?.description || '这个模式还没有说明。'}</span>
                      <span>
                        AI 任务：
                        {activeMode?.tasks?.filter((task) => task.enabled).map((task) => task.name).join('、') ||
                          '未启用'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="button button--secondary button--small"
                      onClick={() => onTabChange('modes')}
                    >
                      编辑 / AI 生成模式
                    </button>
                  </div>
                </div>
              </Section>

              <Section
                title="AI 任务与联网"
                description="每个模式自己决定显示哪些 AI 任务，以及是否自动运行、是否联网搜索、是否允许替换原文。"
              >
                <div className="settings-stack">
                  <TextRow
                    label="资料搜索模型"
                    value={settings.ai.researchModel}
                    mono
                    hint="所有开启「使用联网搜索」的任务都用这个模型；联网搜索需要 deepseek-flash。"
                    onChange={(value) => updateAi({ researchModel: value })}
                  />
                  <p className="settings-inline-note">
                    任务、提示词和自动运行开关都在「模式」标签页里配置；程序会自动附加固定的 JSON 输出格式。
                  </p>
                  <button
                    type="button"
                    className="inline-link"
                    onClick={() => onTabChange('modes')}
                  >
                    去配置当前模式的任务
                  </button>
                </div>
              </Section>

              <Section title="补全方式">
                <div className="mode-grid">
                  <button
                    type="button"
                    className={`mode-card${!fimMode ? ' is-active' : ''}`}
                    onClick={() => updateAi({ completionMode: 'chat' })}
                  >
                    <span className="mode-card-title">对话续写</span>
                    <span className="mode-card-description">用当前模式的系统提示词和输入模板生成续写。</span>
                  </button>
                  <button
                    type="button"
                    className={`mode-card${fimMode ? ' is-active' : ''}`}
                    onClick={() => updateAi({ completionMode: 'fim' })}
                  >
                    <span className="mode-card-title">FIM 补全</span>
                    <span className="mode-card-description">DeepSeek Beta 的 fill-in-the-middle 接口。</span>
                  </button>
                </div>
                {fimMode ? (
                  <p className="settings-inline-note">
                    FIM 模式直接发送光标前后文本，不使用当前模式的系统提示词和模板；上下文长度仍可自定义。
                  </p>
                ) : null}
              </Section>

              <Section title="连接与模型">
                <div className="settings-stack">
                  <TextRow
                    label="API Base URL"
                    value={settings.ai.baseUrl}
                    mono
                    onChange={(value) => updateAi({ baseUrl: value })}
                  />
                  <TextRow
                    label="模型"
                    value={settings.ai.model}
                    mono
                    placeholder="deepseek-chat"
                    onChange={(value) => updateAi({ model: value })}
                  />
                  <RangeRow
                    label="Temperature"
                    value={settings.ai.temperature}
                    min={0}
                    max={1.5}
                    step={0.05}
                    onChange={(value) => updateAi({ temperature: value })}
                  />
                  <RangeRow
                    label="最大输出 Token"
                    value={settings.ai.maxTokens}
                    min={32}
                    max={1024}
                    step={16}
                    onChange={(value) => updateAi({ maxTokens: value })}
                  />
                </div>
              </Section>

              <Section title="补全触发与上下文">
                <div className="settings-stack">
                  <ToggleRow
                    label="自动补全"
                    hint="停止输入后自动请求建议；关闭后仍可手动触发"
                    checked={settings.ai.autoComplete}
                    onChange={(value) => updateAi({ autoComplete: value })}
                  />
                  <ToggleRow
                    label="只在段落末尾自动补全"
                    hint="光标后面还有正文时不自动请求，避免打断当前句子"
                    checked={settings.ai.atLineEndOnly}
                    onChange={(value) => updateAi({ atLineEndOnly: value })}
                  />
                  <RangeRow
                    label="停止输入后等待"
                    value={settings.ai.debounceMs}
                    min={200}
                    max={2000}
                    step={50}
                    suffix="ms"
                    onChange={(value) => updateAi({ debounceMs: value })}
                  />
                  <RangeRow
                    label="最少上下文字数"
                    value={settings.ai.minContextChars}
                    min={0}
                    max={80}
                    step={1}
                    onChange={(value) => updateAi({ minContextChars: value })}
                  />
                  <RangeRow
                    label="光标前上下文"
                    value={settings.ai.contextBefore}
                    min={0}
                    max={8000}
                    step={100}
                    suffix=" 字"
                    onChange={(value) => updateAi({ contextBefore: value })}
                  />
                  <RangeRow
                    label="光标后上下文"
                    value={settings.ai.contextAfter}
                    min={0}
                    max={3000}
                    step={100}
                    suffix=" 字"
                    onChange={(value) => updateAi({ contextAfter: value })}
                  />
                </div>
              </Section>

              <Section
                title="测试与预览"
                description="测试当前模式的连接；预览会显示当前模式的续写提示词真正发给 AI 的内容。"
              >
                <div className="settings-stack">
                  <div className="variable-row">
                    {['before', 'after', 'title', 'selection', 'instruction'].map((name) => (
                      <code key={name}>{`{{${name}}}`}</code>
                    ))}
                  </div>
                  {fimMode ? (
                    <p className="settings-inline-note">
                      当前为 FIM 模式，预览会显示光标前后文本；FIM 不使用模式的系统提示词和模板。
                    </p>
                  ) : null}
                  <div className="ai-actions">
                    <button
                      type="button"
                      className="button button--secondary button--small"
                      disabled={testing || keyBusy || apiKeyInput.trim().length > 0 || !keyConfigured}
                      title={
                        apiKeyInput.trim().length > 0
                          ? '请先保存新的 API Key'
                          : !keyConfigured
                            ? '请先配置 API Key'
                            : '使用已保存的设置测试连接'
                      }
                      onClick={() => void handleTest()}
                    >
                      {testing ? '测试中…' : '测试连接'}
                    </button>
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      disabled={previewing}
                      onClick={() => void handlePreview()}
                    >
                      {previewing ? '生成中…' : '预览发送内容'}
                    </button>
                  </div>
                  {apiKeyInput.trim().length > 0 ? (
                    <p className="settings-inline-note">有未保存的 API Key。保存后再测试连接。</p>
                  ) : null}
                  {testMessage ? (
                    <p className={`field-message field-message--${testMessage.tone}`}>{testMessage.text}</p>
                  ) : null}
                  {previewError ? <p className="field-message field-message--error">{previewError}</p> : null}
                  {previewResult ? (
                    <div className="ai-preview">
                      <div className="ai-preview-title">实际发送内容</div>
                      {previewResult.mode === 'fim' ? (
                        <>
                          <div className="ai-preview-role">prompt</div>
                          <pre>{previewResult.prompt || '（空）'}</pre>
                          <div className="ai-preview-role">suffix</div>
                          <pre>{previewResult.suffix || '（空）'}</pre>
                        </>
                      ) : (
                        (previewResult.messages || []).map((message, index) => (
                          <div key={`${message.role}-${index}`}>
                            <div className="ai-preview-role">{message.role}</div>
                            <pre>{message.content}</pre>
                          </div>
                        ))
                      )}
                    </div>
                  ) : null}
                </div>
              </Section>
            </div>
          ) : null}

          {tab === 'modes' ? (
            <div className="settings-content">
              <Section
                title="AI 生成写作模式"
                description="输入你要写的文本类型，让 AI 生成续写提示词和一组适合这个类型的 AI 任务（检查、核对、文笔优化等）。"
              >
                <div className="settings-stack">
                  <div className="mode-example-row">
                    {MODE_EXAMPLES.map((example) => (
                      <button
                        type="button"
                        className="mode-example"
                        key={example}
                        title={example}
                        onClick={() => {
                          setGeneratorDescription(example);
                          setGenerationError('');
                        }}
                      >
                        {example.split('，')[0]}
                      </button>
                    ))}
                  </div>
                  <TextareaRow
                    label="写作类型描述"
                    value={generatorDescription}
                    rows={3}
                    placeholder="例如：游戏评测，面向 Steam 玩家，关注玩法、画面、优化、价格和内容量，不剧透。"
                    onChange={(value) => {
                      setGeneratorDescription(value);
                      setGenerationError('');
                    }}
                  />
                  <div className="ai-actions">
                    <button
                      type="button"
                      className="button button--primary button--small"
                      disabled={
                        generatingMode || !keyConfigured || !generatorDescription.trim()
                      }
                      onClick={() => void handleGenerateMode()}
                    >
                      {generatingMode ? 'AI 生成中…' : 'AI 生成模式与任务'}
                    </button>
                    {!keyConfigured ? (
                      <span className="settings-inline-note">先在 AI 标签页配置 Key</span>
                    ) : null}
                  </div>
                  {generationError ? (
                    <p className="field-message field-message--error">{generationError}</p>
                  ) : null}
                  <p className="settings-inline-note">
                    生成后会保存成一个新模式并设为当前模式；AI 会按写作类型挑选任务，生成后任务、提示词和开关都可以继续修改。
                  </p>
                </div>
              </Section>

              <Section
                title="写作模式"
                description="每个模式有自己的续写提示词和一组 AI 任务；切换「当前」模式会同时切换右侧助手显示的任务。"
              >
                <div className="settings-stack">
                  <div className="mode-chip-list">
                    {modes.map((mode) => (
                      <button
                        type="button"
                        className={`mode-chip${mode.id === editingModeId ? ' is-editing' : ''}${mode.id === settings.ai.activeModeId ? ' is-active' : ''}`}
                        key={mode.id}
                        onClick={() => setEditingModeId(mode.id)}
                      >
                        <span>{mode.name}</span>
                        {mode.id === settings.ai.activeModeId ? (
                          <span className="mode-chip-current">当前</span>
                        ) : null}
                      </button>
                    ))}
                  </div>
                  <div className="mode-actions">
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      onClick={() => addMode()}
                    >
                      <Plus size={13} />
                      新建模式
                    </button>
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      onClick={() => addMode(true)}
                    >
                      <Copy size={13} />
                      复制当前
                    </button>
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      disabled={modes.length <= 1 || !editingMode}
                      onClick={() => editingMode && deleteMode(editingMode.id)}
                    >
                      <Trash2 size={13} />
                      删除
                    </button>
                    {editingMode && editingMode.id !== settings.ai.activeModeId ? (
                      <button
                        type="button"
                        className="button button--secondary button--small"
                        onClick={() => setModeActive(editingMode.id)}
                      >
                        设为当前模式
                      </button>
                    ) : null}
                  </div>
                </div>
              </Section>

              {editingMode ? (
                <Section
                  title={`编辑「${editingMode.name}」`}
                  description="续写提示词和 AI 任务只在这个模式生效；任务的 JSON 输出格式由程序固定，不需要写进提示词。"
                >
                  <div className="settings-stack">
                    <TextRow
                      label="模式名称"
                      value={editingMode.name}
                      onChange={(value) =>
                        updateMode(editingMode.id, (mode) => ({ ...mode, name: value }))
                      }
                    />
                    <TextRow
                      label="模式说明"
                      value={editingMode.description}
                      onChange={(value) =>
                        updateMode(editingMode.id, (mode) => ({
                          ...mode,
                          description: value,
                        }))
                      }
                    />
                    <div className="variable-row">
                      {['before', 'after', 'title', 'selection', 'instruction'].map((name) => (
                        <code key={name}>{`{{${name}}}`}</code>
                      ))}
                    </div>
                    <TextareaRow
                      label="续写系统提示词"
                      value={editingMode.completion.systemPrompt}
                      rows={5}
                      onChange={(value) =>
                        updateMode(editingMode.id, (mode) => ({
                          ...mode,
                          completion: { ...mode.completion, systemPrompt: value },
                        }))
                      }
                    />
                    <TextareaRow
                      label="续写用户模板"
                      value={editingMode.completion.userTemplate}
                      rows={9}
                      mono
                      onChange={(value) =>
                        updateMode(editingMode.id, (mode) => ({
                          ...mode,
                          completion: { ...mode.completion, userTemplate: value },
                        }))
                      }
                    />
                    <TextareaRow
                      label="续写指令（{{instruction}}）"
                      value={editingMode.completion.instruction}
                      rows={3}
                      onChange={(value) =>
                        updateMode(editingMode.id, (mode) => ({
                          ...mode,
                          completion: { ...mode.completion, instruction: value },
                        }))
                      }
                    />
                    <div className="task-editor-toolbar">
                      <div>
                        <h4>AI 任务</h4>
                        <p>
                          不同任务的建议会合并到右侧的同一个列表。可以添加基础任务或角色模板，也可以创建完全自定义的任务；角色模板默认手动运行，避免重复调用。
                        </p>
                      </div>
                      <div className="task-add-row">
                        <span>基础任务</span>
                        {TASK_TEMPLATES.filter((template) => template.group === 'task').map((template) => (
                          <button
                            key={template.templateId}
                            type="button"
                            className="mode-example"
                            title={template.description}
                            onClick={() => addTask(template.templateId)}
                          >
                            <Plus size={11} />
                            {template.label}
                          </button>
                        ))}
                      </div>
                      <div className="task-add-row task-add-row--roles">
                        <span>角色模板</span>
                        {TASK_TEMPLATES.filter((template) => template.group === 'role').map((template) => (
                          <button
                            key={template.templateId}
                            type="button"
                            className="mode-example is-role"
                            title={template.description}
                            onClick={() => addTask(template.templateId)}
                          >
                            <Plus size={11} />
                            {template.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {(editingMode.tasks || []).length === 0 ? (
                      <div className="task-empty">
                        这个模式还没有 AI 任务。点上面的模板添加一个，或者输入类型描述让 AI 生成。
                      </div>
                    ) : null}
                    {(editingMode.tasks || []).map((task, index) => (
                      <article
                        className={`task-editor${task.enabled ? '' : ' is-disabled'}`}
                        key={task.id}
                      >
                        <header className="task-editor-head">
                          <div className="task-editor-title">
                            <span className="task-editor-index">{index + 1}</span>
                            <strong>{task.name || '未命名任务'}</strong>
                            {!task.enabled ? <span className="task-editor-badge">已隐藏</span> : null}
                            {task.webSearch ? <span className="task-editor-badge">联网</span> : null}
                            {task.auto ? <span className="task-editor-badge">自动</span> : null}
                          </div>
                          <button
                            type="button"
                            className="icon-button"
                            title={`删除任务「${task.name}」`}
                            aria-label={`删除任务「${task.name}」`}
                            onClick={() => removeTask(task.id)}
                          >
                            <Trash2 size={14} strokeWidth={1.7} />
                          </button>
                        </header>
                        <div className="settings-stack">
                          <TextRow
                            label="任务名称"
                            value={task.name}
                            onChange={(value) =>
                              updateTask(task.id, (current) => ({ ...current, name: value }))
                            }
                          />
                          <TextRow
                            label="任务说明"
                            value={task.description}
                            onChange={(value) =>
                              updateTask(task.id, (current) => ({
                                ...current,
                                description: value,
                              }))
                            }
                          />
                          <TextareaRow
                            label="任务提示词"
                            value={task.prompt}
                            rows={6}
                            hint="程序会自动附加固定的 JSON 输出格式；这里写这个任务要做什么、按什么标准、不要做什么。"
                            onChange={(value) =>
                              updateTask(task.id, (current) => ({ ...current, prompt: value }))
                            }
                          />
                          <div className="task-flags">
                            <ToggleRow
                              label="在 AI 助手中显示"
                              hint="关闭后这个任务不再出现，也不会自动运行"
                              checked={task.enabled}
                              onChange={(value) =>
                                updateTask(task.id, (current) => ({
                                  ...current,
                                  enabled: value,
                                }))
                              }
                            />
                            <ToggleRow
                              label="自动运行"
                              hint="停止输入后自动执行；联网任务等待约 3.5 秒，其他任务约 2.2 秒"
                              checked={task.auto}
                              onChange={(value) =>
                                updateTask(task.id, (current) => ({ ...current, auto: value }))
                              }
                            />
                            <ToggleRow
                              label="使用联网搜索"
                              hint="使用资料搜索模型（默认 deepseek-flash）和 DeepSeek 联网搜索，并显示来源"
                              checked={task.webSearch}
                              onChange={(value) =>
                                updateTask(task.id, (current) => ({
                                  ...current,
                                  webSearch: value,
                                }))
                              }
                            />
                            <ToggleRow
                              label="允许替换原文"
                              hint="结果里的改写建议可以一键替换正文中唯一出现的原文片段"
                              checked={task.apply}
                              onChange={(value) =>
                                updateTask(task.id, (current) => ({ ...current, apply: value }))
                              }
                            />
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </Section>
              ) : null}
            </div>
          ) : null}

          {tab === 'about' ? (
            <div className="settings-content">
              <section className="about-hero">
                <BrandHero />
                <p>本地优先的 Markdown 编辑器，带一点墨水和纸面的安静。</p>
                <span className="about-version">版本 {meta.version}</span>
              </section>

              <Section title="运行环境">
                <dl className="about-list">
                  <div>
                    <dt>当前运行</dt>
                    <dd>{desktop ? '桌面程序' : '浏览器'}</dd>
                  </div>
                  <div>
                    <dt>本地服务</dt>
                    <dd>
                      <code>{meta.serverUrl}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>工作区</dt>
                    <dd>
                      <code>{settings.workspace.path}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>配置文件</dt>
                    <dd>
                      <code>{meta.configPath}</code>
                    </dd>
                  </div>
                </dl>
                {desktop ? (
                  <button type="button" className="button button--secondary button--small" onClick={onOpenInBrowser}>
                    在浏览器中打开
                  </button>
                ) : null}
              </Section>

              <Section title="快捷操作">
                <div className="shortcut-list">
                  {[
                    ['新建', 'Ctrl N'],
                    ['打开文件', 'Ctrl O'],
                    ['保存', 'Ctrl S'],
                    ['另存为', 'Ctrl Shift S'],
                    ['切换侧边栏', 'Ctrl Shift L'],
                    ['立即补全', 'Ctrl Shift Space'],
                    ['接受补全', 'Tab'],
                    ['忽略补全', 'Esc'],
                    ['打开设置', 'Ctrl ,'],
                  ].map(([label, keys]) => (
                    <div className="shortcut-row" key={label}>
                      <span>{label}</span>
                      <span className="shortcut-keys">
                        {keys.split(' ').map((key) => (
                          <kbd key={key}>{key}</kbd>
                        ))}
                      </span>
                    </div>
                  ))}
                </div>
              </Section>

              <Section title="链接">
                <div className="about-links">
                  <button
                    type="button"
                    className="inline-link"
                    onClick={() => onOpenExternal('https://platform.deepseek.com/')}
                  >
                    DeepSeek 平台
                    <ExternalLink size={12} />
                  </button>
                  <button
                    type="button"
                    className="inline-link"
                    onClick={() => onOpenExternal('https://github.com/Vanessa219/vditor')}
                  >
                    Vditor
                    <ExternalLink size={12} />
                  </button>
                </div>
              </Section>

              <p className="settings-footnote">
                inkstone 是一个本地工具。API Key 和配置保存在当前用户的配置目录中；AI 请求由本地服务转发到你配置的 API。
              </p>
            </div>
          ) : null}
        </div>
      </aside>
    </div>,
    document.body
  );
}

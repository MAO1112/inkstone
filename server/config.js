'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  createDefaultSettings,
  DEFAULT_AI,
  DEFAULT_APPEARANCE,
  DEFAULT_EDITOR,
  DEFAULT_GENERAL_MODE,
  DEFAULT_MODES,
  DEFAULT_CHECK_TASK,
  DEFAULT_RESEARCH_TASK,
  DEFAULT_POLISH_TASK,
  DEFAULT_FACT_CHECK_TASK,
} = require('./defaults');

function getDefaultDataDir() {
  if (process.env.INKSTORE_DATA_DIR) return path.resolve(process.env.INKSTORE_DATA_DIR);
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'inkstore');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'inkstore');
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'inkstore');
}

function getDefaultWorkspace() {
  if (process.env.INKSTORE_WORKSPACE) return path.resolve(process.env.INKSTORE_WORKSPACE);
  return path.join(os.homedir(), 'Documents', 'inkstore');
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function numberOr(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function boolOr(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

function stringOr(value, fallback, maxLength = 20000) {
  return typeof value === 'string' ? value.slice(0, maxLength) : fallback;
}

function trimmedOr(value, fallback, maxLength = 2000) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, maxLength);
  return trimmed || fallback;
}

function oneOf(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function sanitizeAppearance(input, base) {
  const source = input && typeof input === 'object' ? input : {};
  const fallback = base && typeof base === 'object' ? base : DEFAULT_APPEARANCE;
  const out = {
    preset: stringOr(source.preset, fallback.preset, 80),
    isDark: boolOr(source.isDark, fallback.isDark),
    colors: { ...fallback.colors },
    fontUi: stringOr(source.fontUi, fallback.fontUi, 500),
    fontEditor: stringOr(source.fontEditor, fallback.fontEditor, 500),
    fontMono: stringOr(source.fontMono, fallback.fontMono, 500),
    fontSize: numberOr(source.fontSize, fallback.fontSize, 12, 28),
    uiScale: numberOr(source.uiScale, fallback.uiScale, 0.9, 1.3),
    lineHeight: numberOr(source.lineHeight, fallback.lineHeight, 1.3, 2.5),
    contentWidth: numberOr(source.contentWidth, fallback.contentWidth, 520, 1400),
    sidebarWidth: numberOr(source.sidebarWidth, fallback.sidebarWidth, 200, 420),
    radius: numberOr(source.radius, fallback.radius, 0, 24),
    showSidebar: boolOr(source.showSidebar, fallback.showSidebar),
    showAiPanel: boolOr(source.showAiPanel, fallback.showAiPanel),
    showStatusBar: boolOr(source.showStatusBar, fallback.showStatusBar),
    customCss: stringOr(source.customCss, fallback.customCss, 60000),
  };

  if (source.colors && typeof source.colors === 'object') {
    for (const key of Object.keys(out.colors)) {
      if (typeof source.colors[key] === 'string' && source.colors[key].trim()) {
        out.colors[key] = source.colors[key].slice(0, 120);
      }
    }
  }
  return out;
}

function sanitizeEditor(input, base) {
  const source = input && typeof input === 'object' ? input : {};
  const fallback = base && typeof base === 'object' ? base : DEFAULT_EDITOR;
  return {
    mode: oneOf(source.mode, ['ir', 'wysiwyg', 'sv'], fallback.mode),
    autoSave: boolOr(source.autoSave, fallback.autoSave),
    autoSaveDelay: numberOr(source.autoSaveDelay, fallback.autoSaveDelay, 150, 10000),
  };
}

function sanitizeTask(input, base, index) {
  const source = input && typeof input === 'object' ? input : {};
  const fallback = base && typeof base === 'object' ? base : DEFAULT_CHECK_TASK;
  return {
    id: trimmedOr(source.id, fallback.id || `task-${index + 1}`, 80),
    name: trimmedOr(source.name, fallback.name || `任务 ${index + 1}`, 80),
    description: stringOr(source.description, fallback.description || '', 2000),
    prompt: stringOr(source.prompt, fallback.prompt || '', 30000),
    enabled: boolOr(
      source.enabled,
      typeof fallback.enabled === 'boolean' ? fallback.enabled : true
    ),
    auto: boolOr(source.auto, Boolean(fallback.auto)),
    webSearch: boolOr(source.webSearch, Boolean(fallback.webSearch)),
    apply: boolOr(source.apply, Boolean(fallback.apply)),
  };
}

function migrateModeTasks(source, base, autoFlags) {
  const baseTasks = Array.isArray(base.tasks) ? base.tasks : [];
  const baseCheck = baseTasks.find((task) => task.id === 'check') || DEFAULT_CHECK_TASK;
  const baseResearch = baseTasks.find((task) => task.id === 'research') || DEFAULT_RESEARCH_TASK;
  const baseExtras = baseTasks.filter(
    (task) => task.id !== 'check' && task.id !== 'research'
  );
  const extras = baseExtras.length ? baseExtras : [DEFAULT_POLISH_TASK, DEFAULT_FACT_CHECK_TASK];
  const check = sanitizeTask(
    {
      ...baseCheck,
      prompt:
        typeof source.reviewPrompt === 'string' && source.reviewPrompt.trim()
          ? source.reviewPrompt
          : baseCheck.prompt,
      auto: typeof autoFlags.autoReview === 'boolean' ? autoFlags.autoReview : baseCheck.auto,
    },
    baseCheck,
    0
  );
  const research = sanitizeTask(
    {
      ...baseResearch,
      prompt:
        typeof source.researchPrompt === 'string' && source.researchPrompt.trim()
          ? source.researchPrompt
          : baseResearch.prompt,
      auto:
        typeof autoFlags.autoResearch === 'boolean'
          ? autoFlags.autoResearch
          : baseResearch.auto,
    },
    baseResearch,
    1
  );
  const extraTasks = extras.map((task, index) =>
    sanitizeTask({ ...task, auto: false }, task, index + 2)
  );
  return [check, research, ...extraTasks];
}

function sanitizeMode(input, base, index, autoFlags = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const fallback = base && typeof base === 'object' ? base : DEFAULT_GENERAL_MODE;
  const completionSource =
    source.completion && typeof source.completion === 'object' ? source.completion : {};
  const completionBase =
    fallback.completion && typeof fallback.completion === 'object'
      ? fallback.completion
      : DEFAULT_GENERAL_MODE.completion;
  const baseTasks = Array.isArray(fallback.tasks) ? fallback.tasks : [];
  let tasks;
  if (Array.isArray(source.tasks)) {
    const seenTasks = new Set();
    tasks = source.tasks.slice(0, 12).map((item, taskIndex) => {
      const itemId = item && typeof item.id === 'string' ? item.id : '';
      const baseTask =
        baseTasks.find((task) => task.id === itemId) ||
        baseTasks[taskIndex] ||
        DEFAULT_CHECK_TASK;
      const task = sanitizeTask(item, baseTask, taskIndex);
      if (seenTasks.has(task.id)) task.id = `${task.id}-${taskIndex + 1}`;
      seenTasks.add(task.id);
      return task;
    });
  } else {
    tasks = migrateModeTasks(source, fallback, autoFlags);
  }
  return {
    id: trimmedOr(source.id, fallback.id || `mode-${index + 1}`, 80),
    name: trimmedOr(source.name, fallback.name || `模式 ${index + 1}`, 80),
    description: stringOr(source.description, fallback.description || '', 4000),
    completion: {
      systemPrompt: stringOr(
        completionSource.systemPrompt,
        completionBase.systemPrompt,
        30000
      ),
      userTemplate: stringOr(
        completionSource.userTemplate,
        completionBase.userTemplate,
        30000
      ),
      instruction: stringOr(
        completionSource.instruction,
        completionBase.instruction,
        4000
      ),
    },
    reviewPrompt: stringOr(source.reviewPrompt, fallback.reviewPrompt, 30000),
    researchPrompt: stringOr(source.researchPrompt, fallback.researchPrompt, 30000),
    tasks,
  };
}

function sanitizeModes(input, source, fallback) {
  const fallbackModes =
    fallback && Array.isArray(fallback.modes) && fallback.modes.length
      ? fallback.modes
      : DEFAULT_MODES;
  const autoFlags = {
    autoReview: boolOr(source.autoReview, fallback ? fallback.autoReview : undefined),
    autoResearch: boolOr(source.autoResearch, fallback ? fallback.autoResearch : undefined),
  };
  let rawModes = Array.isArray(input) && input.length ? input : null;
  if (!rawModes) {
    // Migrate a pre-modes profile: the old single prompt set becomes the
    // "通用写作" mode, and the shipped modes remain available.
    const general = sanitizeMode(
      {
        id: 'general',
        name: '通用写作',
        description: DEFAULT_GENERAL_MODE.description,
        completion: {
          systemPrompt: source.systemPrompt,
          userTemplate: source.userTemplate,
          instruction: source.instruction,
        },
        reviewPrompt: source.reviewPrompt,
        researchPrompt: source.researchPrompt,
      },
      DEFAULT_GENERAL_MODE,
      0,
      autoFlags
    );
    rawModes = [general, ...DEFAULT_MODES.filter((mode) => mode.id !== 'general')];
  }

  const seen = new Set();
  const modes = [];
  rawModes.slice(0, 20).forEach((item, index) => {
    const itemId = item && typeof item.id === 'string' ? item.id : '';
    const baseMode =
      fallbackModes.find((mode) => mode.id === itemId) ||
      (itemId === 'general' ? DEFAULT_GENERAL_MODE : null) ||
      fallbackModes[index] ||
      DEFAULT_MODES[index % DEFAULT_MODES.length];
    const mode = sanitizeMode(item, baseMode, index, autoFlags);
    if (seen.has(mode.id)) mode.id = `${mode.id}-${index + 1}`;
    seen.add(mode.id);
    modes.push(mode);
  });
  if (!modes.length) {
    modes.push(sanitizeMode(DEFAULT_GENERAL_MODE, DEFAULT_GENERAL_MODE, 0, autoFlags));
  }
  return modes;
}

function sanitizeAi(input, base) {
  const source = input && typeof input === 'object' ? input : {};
  const fallback = base && typeof base === 'object' ? base : DEFAULT_AI;
  const modes = sanitizeModes(source.modes, source, fallback);
  const activeModeId = modes.some((mode) => mode.id === source.activeModeId)
    ? source.activeModeId
    : modes[0].id;
  return {
    completionMode: oneOf(source.completionMode, ['chat', 'fim'], fallback.completionMode),
    baseUrl: trimmedOr(source.baseUrl, fallback.baseUrl, 500),
    model: trimmedOr(source.model, fallback.model, 120),
    temperature: numberOr(source.temperature, fallback.temperature, 0, 2),
    maxTokens: Math.round(numberOr(source.maxTokens, fallback.maxTokens, 16, 4096)),
    contextBefore: Math.round(numberOr(source.contextBefore, fallback.contextBefore, 0, 16000)),
    contextAfter: Math.round(numberOr(source.contextAfter, fallback.contextAfter, 0, 8000)),
    autoComplete: boolOr(source.autoComplete, fallback.autoComplete),
    debounceMs: Math.round(numberOr(source.debounceMs, fallback.debounceMs, 100, 5000)),
    minContextChars: Math.round(numberOr(source.minContextChars, fallback.minContextChars, 0, 200)),
    atLineEndOnly: boolOr(source.atLineEndOnly, fallback.atLineEndOnly),
    timeoutMs: Math.round(numberOr(source.timeoutMs, fallback.timeoutMs, 3000, 120000)),
    systemPrompt: stringOr(source.systemPrompt, fallback.systemPrompt, 30000),
    userTemplate: stringOr(source.userTemplate, fallback.userTemplate, 30000),
    instruction: stringOr(source.instruction, fallback.instruction, 4000),
    autoReview: boolOr(source.autoReview, fallback.autoReview),
    reviewPrompt: stringOr(source.reviewPrompt, fallback.reviewPrompt, 30000),
    autoResearch: boolOr(source.autoResearch, fallback.autoResearch),
    researchModel: trimmedOr(source.researchModel, fallback.researchModel, 120),
    researchPrompt: stringOr(source.researchPrompt, fallback.researchPrompt, 30000),
    activeModeId,
    modes,
  };
}

function sanitizeWorkspace(input, base) {
  const source = input && typeof input === 'object' ? input : {};
  const fallback = base && typeof base === 'object' ? base : { path: '', recentFiles: [] };
  const recentFiles = Array.isArray(source.recentFiles)
    ? source.recentFiles.filter((item) => typeof item === 'string' && item.trim()).slice(0, 16)
    : Array.isArray(fallback.recentFiles)
      ? fallback.recentFiles
      : [];
  return {
    path: trimmedOr(source.path, fallback.path, 2000),
    recentFiles,
  };
}

function sanitizeWindow(input, base) {
  const source = input && typeof input === 'object' ? input : {};
  const fallback = base && typeof base === 'object' ? base : { width: 1280, height: 860 };
  return {
    width: Math.round(numberOr(source.width, fallback.width, 800, 3840)),
    height: Math.round(numberOr(source.height, fallback.height, 600, 2400)),
  };
}

function sanitizeSettings(input, base) {
  const source = input && typeof input === 'object' ? input : {};
  const fallback = base && typeof base === 'object' ? base : createDefaultSettings(getDefaultWorkspace());
  return {
    version: 2,
    appearance: sanitizeAppearance(source.appearance, fallback.appearance),
    editor: sanitizeEditor(source.editor, fallback.editor),
    ai: sanitizeAi(source.ai, fallback.ai),
    workspace: sanitizeWorkspace(source.workspace, fallback.workspace),
    window: sanitizeWindow(source.window, fallback.window),
  };
}

function prepareWorkspace(settings, defaultWorkspace) {
  const candidate = settings.workspace.path || defaultWorkspace;
  try {
    fs.mkdirSync(candidate, { recursive: true });
    const stat = fs.statSync(candidate);
    if (!stat.isDirectory()) throw new Error('not a directory');
    settings.workspace.path = path.resolve(candidate);
  } catch {
    const fallback = path.resolve(defaultWorkspace || getDefaultWorkspace());
    fs.mkdirSync(fallback, { recursive: true });
    settings.workspace.path = fallback;
  }
  return settings;
}

function configPathFor(dataDir) {
  return path.join(dataDir, 'config.json');
}

function writeJsonAtomic(filePath, value) {
  ensureDir(path.dirname(filePath));
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  try {
    fs.renameSync(tmp, filePath);
  } catch {
    fs.copyFileSync(tmp, filePath);
    try {
      fs.unlinkSync(tmp);
    } catch {
      // Best effort cleanup only.
    }
  }
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Windows does not implement POSIX modes; the file still lives in the user profile.
  }
}

function saveState(state) {
  const filePath = state.configPath || configPathFor(state.dataDir);
  writeJsonAtomic(filePath, {
    version: 2,
    deepseekApiKey: state.deepseekApiKey || '',
    settings: state.settings,
  });
}

function loadState(options = {}) {
  const dataDir = ensureDir(path.resolve(options.dataDir || getDefaultDataDir()));
  const defaultWorkspace = path.resolve(options.defaultWorkspace || getDefaultWorkspace());
  const configPath = configPathFor(dataDir);

  let raw = null;
  try {
    raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch (error) {
    if (error && error.code !== 'ENOENT') {
      const backup = `${configPath}.broken-${Date.now()}`;
      try {
        fs.renameSync(configPath, backup);
      } catch {
        // Ignore backup failures; the defaults below are still usable.
      }
    }
  }

  let settingsInput = raw && raw.settings;
  if (!settingsInput && raw && (raw.appearance || raw.ai || raw.editor)) {
    settingsInput = raw;
  }
  let deepseekApiKey = raw && typeof raw.deepseekApiKey === 'string' ? raw.deepseekApiKey.trim() : '';
  if (!deepseekApiKey && raw && typeof raw.apiKey === 'string') {
    deepseekApiKey = raw.apiKey.trim();
  }

  const defaults = createDefaultSettings(defaultWorkspace);
  const sourceVersion = Number(
    (settingsInput && settingsInput.version) ?? (raw && raw.version) ?? 1
  );
  const settings = sanitizeSettings(settingsInput, defaults);
  // Layout v2: start with the paper, hide the file sidebar, and open the AI
  // review panel. Older profiles are migrated once; the user can toggle these
  // controls again afterwards.
  if (!Number.isFinite(sourceVersion) || sourceVersion < 2) {
    settings.appearance.showSidebar = false;
    settings.appearance.showAiPanel = true;
    settings.version = 2;
  }
  prepareWorkspace(settings, defaultWorkspace);

  const state = {
    dataDir,
    configPath,
    defaultWorkspace,
    settings,
    deepseekApiKey,
  };
  saveState(state);
  return state;
}

function getApiKey(state) {
  const stored = typeof state.deepseekApiKey === 'string' ? state.deepseekApiKey.trim() : '';
  if (stored) return stored;
  return (process.env.DEEPSEEK_API_KEY || '').trim();
}

function getApiKeyStatus(state) {
  const stored = typeof state.deepseekApiKey === 'string' ? state.deepseekApiKey.trim() : '';
  if (stored) return { configured: true, source: 'config' };
  if ((process.env.DEEPSEEK_API_KEY || '').trim()) return { configured: true, source: 'env' };
  return { configured: false, source: 'none' };
}

function clientSettings(state) {
  return JSON.parse(JSON.stringify(state.settings));
}

module.exports = {
  getDefaultDataDir,
  getDefaultWorkspace,
  ensureDir,
  loadState,
  saveState,
  sanitizeSettings,
  prepareWorkspace,
  getApiKey,
  getApiKeyStatus,
  clientSettings,
};

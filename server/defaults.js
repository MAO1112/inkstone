'use strict';

/**
 * Shared default values for the inkstore local server.
 * The renderer defines the same theme presets; keep the light palette in sync.
 */

const DEFAULT_FONTS = {
  fontUi:
    "'Source Sans 3 Variable', 'Segoe UI', 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', sans-serif",
  fontEditor:
    "'Source Sans 3 Variable', 'Segoe UI', 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', sans-serif",
  fontMono:
    "'JetBrains Mono Variable', 'Cascadia Code', Consolas, 'Courier New', monospace",
};

const LIGHT_COLORS = {
  bg: '#f4f3f0',
  sidebar: '#f8f7f4',
  paper: '#ffffff',
  text: '#2e2c2a',
  muted: '#8b8781',
  border: '#e5e1da',
  accent: '#3f6b8a',
  accentSoft: 'rgba(63, 107, 138, 0.10)',
  codeBg: '#f5f3ef',
  selection: 'rgba(63, 107, 138, 0.18)',
};

const DEFAULT_SYSTEM_PROMPT = [
  '你是 inkstore 里的写作搭档，正在帮作者补全 Markdown 文档。',
  '请紧贴光标前后的内容续写：保持相同的语言、语气、人称和 Markdown 层级。',
  '只输出应当出现在光标处的续写文本，不要解释，不要复述上文，不要加代码围栏。',
].join('\n');

const DEFAULT_USER_TEMPLATE = [
  '文档标题：{{title}}',
  '',
  '【光标前的文本】',
  '{{before}}',
  '',
  '【光标后的文本】',
  '{{after}}',
  '',
  '{{instruction}}',
].join('\n');

const DEFAULT_REVIEW_PROMPT = [
  '你是一位耐心、严谨的文字编辑。请检查作者给出的 Markdown 文本。',
  '重点找出：错别字、标点问题、病句、语义含混、重复啰嗦、表达不顺、前后矛盾或逻辑不一致。',
  '不要挑剔代码块里的代码风格；不要重写全文，也不要提出与正文无关的建议。',
  '只报告真正值得修改的问题，宁少勿多。',
].join('\n');

const DEFAULT_RESEARCH_PROMPT = [
  '你正在为一篇 Markdown 文稿做资料检索。请使用联网搜索，围绕正文主题查找可靠资料、关键事实、不同观点和可能存在的问题。',
  '优先使用一手来源、官方资料、权威媒体和公开数据；标注日期和来源；区分已证实的信息与仍需核验的说法；不要编造引用或链接。',
].join('\n');

const DEFAULT_GAME_REVIEW_SYSTEM_PROMPT = [
  '你是 inkstore 里的游戏评测写作搭档，正在帮作者续写一篇给玩家看的游戏评测。',
  '请紧贴光标前后的内容续写：保持相同的语言、语气、人称和 Markdown 层级。',
  '内容优先围绕实际游玩体验：核心玩法循环、关卡与系统设计、叙事与角色、视听表现、操作手感、性能与优化、内容量、价格与性价比。',
  '区分“我体验到的”和“我推测的”，不编造未游玩的系统、剧情或数据。避免空泛的“神作/垃圾”，用具体场景和细节支撑判断。',
  '除非用户明确要求，否则不要剧透关键剧情。',
  '只输出应当出现在光标处的续写文本，不要解释，不要复述上文，不要加代码围栏。',
].join('\n');

const DEFAULT_GAME_REVIEW_USER_TEMPLATE = [
  '文档标题：{{title}}',
  '写作模式：游戏评测',
  '',
  '【光标前的文本】',
  '{{before}}',
  '',
  '【光标后的文本】',
  '{{after}}',
  '',
  '{{instruction}}',
].join('\n');

const DEFAULT_GAME_REVIEW_REVIEW_PROMPT = [
  '你正在检查一篇游戏评测。',
  '重点检查：事实是否准确（发售日期、平台、开发商/发行商、价格、版本、DLC、性能数据等）；主观评价是否有具体依据；是否把媒体或玩家评价当成自己的体验；是否泄露关键剧情；结构是否围绕评测对象；是否出现“神作/垃圾”式空泛结论；是否遗漏玩法、内容量、优化或价格等关键判断维度。',
  '指出问题时说明具体位置和修改方向；不要重写全文。',
].join('\n');

const DEFAULT_GAME_REVIEW_RESEARCH_PROMPT = [
  '你正在为一篇游戏评测做联网资料检索。请使用联网搜索，按需要查证：游戏名称与发售日期、平台与版本、开发商/发行商、价格与 DLC、主线/通关时长、核心玩法、技术表现与优化、媒体评分与玩家口碑、同类作品、近期更新或争议。',
  '优先采用官方页面、商店页面、可靠媒体和玩家社区；标注信息来源和日期；区分官方信息、媒体评价与玩家反馈；明确哪些信息仍需作者亲自验证。不要剧透关键剧情。',
].join('\n');

const DEFAULT_POLISH_PROMPT = [
  '你是一位注重节奏和语感的文字编辑。请在不改变原意、事实、观点、语气和 Markdown 结构的前提下，找出表达生硬、啰嗦、重复、用词不准、句子节奏拖沓、语气不统一或修饰过度的地方，并给出更自然、精炼、贴合作者声音的改写建议。',
  '不要为了显得华丽而堆砌辞藻，不要把作者的个人风格改成模板套话；保留术语、专有名词、数据和必要的限定。只改真正值得改的句子，宁少勿多。',
].join('\n');

const DEFAULT_FACT_CHECK_PROMPT = [
  '你是一位严谨的事实核查编辑。请检查文中的事实性陈述、数字、日期、人名、机构名、产品/作品名、价格、平台、数据、引语和因果判断；使用联网搜索进行核对。',
  '优先采用官方页面、一手资料和可靠媒体，区分官方信息、媒体报道、用户反馈与未证实说法；指出错误、过时信息、缺少依据或夸大之处，并说明依据与建议修正。不要把主观评价与你的看法不同当作事实错误，也不要在没有证据时断言作者有错。',
].join('\n');

const DEFAULT_GAME_REVIEW_FACT_CHECK_PROMPT = [
  '你是一位严谨的游戏评测事实核查编辑。请检查文中的事实性陈述：游戏名称、发售日期、平台/版本、开发商/发行商、价格与 DLC、主线/通关时长、核心玩法、更新内容、性能/帧率数据、媒体评分和玩家口碑等；使用联网搜索核对。',
  '优先采用官方公告、商店页面、开发者说明、可靠媒体和可核验的玩家反馈，区分官方信息、媒体评价、玩家反馈与未证实说法；标注信息的时间与来源。指出错误、过时信息、缺少依据或夸大之处，并给出修正建议。不要把主观评价与你的看法不同当作事实错误，也不要剧透关键剧情。',
].join('\n');

const DEFAULT_CHECK_TASK = {
  id: 'check',
  name: '检查',
  description: '错别字、语法、表达、逻辑与一致性；可一键替换的给出原文和建议。',
  prompt: DEFAULT_REVIEW_PROMPT,
  enabled: true,
  auto: true,
  webSearch: false,
  apply: true,
};

const DEFAULT_RESEARCH_TASK = {
  id: 'research',
  name: '资料',
  description: '联网检索背景、关键事实、可写角度和待核实问题。',
  prompt: DEFAULT_RESEARCH_PROMPT,
  enabled: true,
  auto: true,
  webSearch: true,
  apply: false,
};

const DEFAULT_POLISH_TASK = {
  id: 'polish',
  name: '文笔优化',
  description: '保留原意和作者语气，让句子更自然、精炼、有节奏；可一键替换。',
  prompt: DEFAULT_POLISH_PROMPT,
  enabled: true,
  auto: false,
  webSearch: false,
  apply: true,
};

const DEFAULT_FACT_CHECK_TASK = {
  id: 'fact-check',
  name: '核对',
  description: '联网核查事实、数字、日期、名称和引语，标明依据与需修正之处。',
  prompt: DEFAULT_FACT_CHECK_PROMPT,
  enabled: true,
  auto: false,
  webSearch: true,
  apply: false,
};

const DEFAULT_GAME_REVIEW_FACT_CHECK_TASK = {
  ...DEFAULT_FACT_CHECK_TASK,
  description: '联网核查发售日期、平台、价格、玩法、性能数据、评分与口碑等评测事实。',
  prompt: DEFAULT_GAME_REVIEW_FACT_CHECK_PROMPT,
};

const DEFAULT_GENERAL_TASKS = [
  DEFAULT_CHECK_TASK,
  DEFAULT_RESEARCH_TASK,
  DEFAULT_POLISH_TASK,
  DEFAULT_FACT_CHECK_TASK,
];

const DEFAULT_GAME_REVIEW_TASKS = [
  DEFAULT_CHECK_TASK,
  DEFAULT_RESEARCH_TASK,
  DEFAULT_GAME_REVIEW_FACT_CHECK_TASK,
  DEFAULT_POLISH_TASK,
];

const DEFAULT_GENERAL_MODE = {
  id: 'general',
  name: '通用写作',
  description: '通用 Markdown 写作；平衡的续写、检查与资料检索。',
  completion: {
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    userTemplate: DEFAULT_USER_TEMPLATE,
    instruction: '请直接续写光标处的内容，只输出续写部分。',
  },
  reviewPrompt: DEFAULT_REVIEW_PROMPT,
  researchPrompt: DEFAULT_RESEARCH_PROMPT,
  tasks: DEFAULT_GENERAL_TASKS,
};

const DEFAULT_GAME_REVIEW_MODE = {
  id: 'game-review',
  name: '游戏评测',
  description: '面向玩家的游戏评测：体验、证据、优缺点、内容量与性价比；不剧透。',
  completion: {
    systemPrompt: DEFAULT_GAME_REVIEW_SYSTEM_PROMPT,
    userTemplate: DEFAULT_GAME_REVIEW_USER_TEMPLATE,
    instruction: '请直接续写游戏评测，只输出续写部分。优先写具体体验和证据，少用评分套话，不要剧透。',
  },
  reviewPrompt: DEFAULT_GAME_REVIEW_REVIEW_PROMPT,
  researchPrompt: DEFAULT_GAME_REVIEW_RESEARCH_PROMPT,
  tasks: DEFAULT_GAME_REVIEW_TASKS,
};

const DEFAULT_MODES = [DEFAULT_GENERAL_MODE, DEFAULT_GAME_REVIEW_MODE];

const DEFAULT_AI = {
  completionMode: 'chat',
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-chat',
  temperature: 0.7,
  maxTokens: 160,
  contextBefore: 2000,
  contextAfter: 600,
  autoComplete: true,
  debounceMs: 900,
  minContextChars: 8,
  atLineEndOnly: true,
  timeoutMs: 20000,
  systemPrompt: DEFAULT_SYSTEM_PROMPT,
  userTemplate: DEFAULT_USER_TEMPLATE,
  instruction: '请直接续写光标处的内容，只输出续写部分。',
  autoReview: true,
  reviewPrompt: DEFAULT_REVIEW_PROMPT,
  autoResearch: true,
  researchModel: 'deepseek-flash',
  researchPrompt: DEFAULT_RESEARCH_PROMPT,
  activeModeId: 'general',
  modes: DEFAULT_MODES,
};

const DEFAULT_APPEARANCE = {
  preset: 'typora-light',
  isDark: false,
  colors: { ...LIGHT_COLORS },
  ...DEFAULT_FONTS,
  fontSize: 16,
  uiScale: 1.1,
  lineHeight: 1.75,
  contentWidth: 780,
  sidebarWidth: 256,
  radius: 8,
  showSidebar: false,
  showAiPanel: true,
  showStatusBar: true,
  customCss: '',
};

const DEFAULT_EDITOR = {
  mode: 'ir',
  autoSave: true,
  autoSaveDelay: 800,
};

function createDefaultSettings(defaultWorkspace) {
  return {
    version: 2,
    appearance: JSON.parse(JSON.stringify(DEFAULT_APPEARANCE)),
    editor: { ...DEFAULT_EDITOR },
    ai: JSON.parse(JSON.stringify(DEFAULT_AI)),
    workspace: {
      path: defaultWorkspace,
      recentFiles: [],
    },
    window: {
      width: 1280,
      height: 860,
    },
  };
}

module.exports = {
  DEFAULT_FONTS,
  LIGHT_COLORS,
  DEFAULT_SYSTEM_PROMPT,
  DEFAULT_USER_TEMPLATE,
  DEFAULT_REVIEW_PROMPT,
  DEFAULT_RESEARCH_PROMPT,
  DEFAULT_POLISH_PROMPT,
  DEFAULT_FACT_CHECK_PROMPT,
  DEFAULT_GAME_REVIEW_FACT_CHECK_PROMPT,
  DEFAULT_CHECK_TASK,
  DEFAULT_RESEARCH_TASK,
  DEFAULT_POLISH_TASK,
  DEFAULT_FACT_CHECK_TASK,
  DEFAULT_GAME_REVIEW_FACT_CHECK_TASK,
  DEFAULT_GENERAL_TASKS,
  DEFAULT_GAME_REVIEW_TASKS,
  DEFAULT_GENERAL_MODE,
  DEFAULT_GAME_REVIEW_MODE,
  DEFAULT_MODES,
  DEFAULT_AI,
  DEFAULT_APPEARANCE,
  DEFAULT_EDITOR,
  createDefaultSettings,
};

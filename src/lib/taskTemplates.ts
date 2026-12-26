import type { GeneratedTask } from './types';

export interface TaskTemplate extends GeneratedTask {
  templateId: string;
  label: string;
  group: 'task' | 'role';
}

const CHECK_PROMPT = [
  '你是一位耐心、严谨的文字编辑。请检查作者给出的 Markdown 文本。',
  '重点找出：错别字、标点问题、病句、语义含混、重复啰嗦、表达不顺、前后矛盾或逻辑不一致。',
  '不要挑剔代码块里的代码风格；不要重写全文，也不要提出与正文无关的建议。',
  '只报告真正值得修改的问题，宁少勿多。',
].join('\n');

const FACT_CHECK_PROMPT = [
  '你是一位严谨的事实核查编辑。请检查文中的事实性陈述、数字、日期、人名、机构名、产品/作品名、价格、平台、数据、引语和因果判断；使用联网搜索进行核对。',
  '优先采用官方页面、一手资料和可靠媒体，区分官方信息、媒体报道、用户反馈与未证实说法；指出错误、过时信息、缺少依据或夸大之处，并说明依据与建议修正。不要把主观评价与你的看法不同当作事实错误，也不要在没有证据时断言作者有错。',
].join('\n');

const POLISH_PROMPT = [
  '你是一位注重节奏和语感的文字编辑。请在不改变原意、事实、观点、语气和 Markdown 结构的前提下，找出表达生硬、啰嗦、重复、用词不准、句子节奏拖沓、语气不统一或修饰过度的地方，并给出更自然、精炼、贴合作者声音的改写建议。',
  '不要为了显得华丽而堆砌辞藻，不要把作者的个人风格改成模板套话；保留术语、专有名词、数据和必要的限定。只改真正值得改的句子，宁少勿多。',
].join('\n');

const RESEARCH_PROMPT = [
  '你正在为一篇 Markdown 文稿做资料检索。请使用联网搜索，围绕正文主题查找可靠资料、关键事实、不同观点和可能存在的问题。',
  '优先使用一手来源、官方资料、权威媒体和公开数据；标注日期和来源；区分已证实的信息与仍需核验的说法；不要编造引用或链接。',
].join('\n');

const LINE_EDITOR_PROMPT = [
  '你是一位细致但克制的文字编辑。请逐句检查错别字、语法、标点、搭配、赘词、重复、句子过长、节奏拖沓和语气不一致。',
  '优先修正明确的错误和影响阅读的地方；不要为了显得高级而重写作者的风格。保留作者的语气、术语、专有名词和 Markdown 结构。只报告真正值得改的句子，并尽量给出可直接替换的原文和建议文本。',
].join('\n');

const STRUCTURAL_EDITOR_PROMPT = [
  '你是一位结构编辑（发展编辑）。不要逐句抠字，而从全文看：核心主旨是否明确，论证或叙事是否围绕主旨展开，段落顺序是否合理，开头是否抓住读者，结尾是否收束，过渡是否自然，有没有重复、缺失、头重脚轻或跑题。',
  '指出结构问题，并给出具体的重组方向、提纲建议或需要作者回答的问题。区分必须修的结构问题和可选优化；不要替作者重写全文，也不要编造不存在的章节内容。',
].join('\n');

const STYLE_GUARDIAN_PROMPT = [
  '你是一位风格指南和术语守卫。请检查全文的语气、人称、时态、称呼、术语、缩写、数字/单位、产品名、标题层级、列表格式和标点风格是否一致；发现漂移、混用或与作者既定偏好冲突时指出。',
  '优先遵循作者的风格指南（如果没有，就按中文写作的通用一致性标准检查，并把需要作者决定的风格选择列为问题）。保留作者的个人声音，不要用套话替代；给出统一用法和可替换的原文片段；只改真正不一致的地方。',
].join('\n');

const ARGUMENT_EDITOR_PROMPT = [
  '你是一位论证编辑和逻辑审稿人。请检查文章的核心论点和分论点是否清楚，论据是否足以支持结论，有没有因果跳跃、以偏概全、循环论证、偷换概念、把相关当因果、忽略反例或稻草人谬误。',
  '区分事实、推测、评价和预测；指出需要补充的证据、需要回应的反方观点，以及哪些段落的论证链条断了。不要替作者编造证据或替作者站队，只给出可核查、可修改的论证建议。',
].join('\n');

const RESEARCHER_PROMPT = [
  '你是一位资料研究员。请围绕文章主题联网检索可靠的背景资料、关键事实、数据、时间线、不同观点和可继续查证的问题。',
  '优先使用一手来源、官方资料、权威媒体和公开数据；标注日期和来源；区分已证实、存在争议和尚未证实的信息。不要编造链接，不要替作者下结论；整理成可用的资料条目、角度和来源。',
].join('\n');

const RISK_REVIEWER_PROMPT = [
  '你是一位风险与合规审阅编辑。请检查文中的绝对化或夸大承诺（如“保证”“100%”“彻底”）、未经证实的健康/医疗/金融/法律建议、隐私和个人信息、安全操作风险、版权/商标/引用问题、歧视或攻击性表述，以及需要限定条件或免责声明的地方。',
  '指出风险所在、可能后果和建议的谨慎表述；不要充当律师或医生，不要断言违法，不要替作者删除内容，只提示需要作者确认的地方。必要时使用联网搜索核对当前的法规、平台规则或安全信息。',
].join('\n');

export const TASK_TEMPLATES: TaskTemplate[] = [
  {
    templateId: 'check',
    group: 'task',
    label: '检查',
    name: '检查',
    description: '错别字、语法、表达、逻辑与一致性；可一键替换的给出原文和建议。',
    prompt: CHECK_PROMPT,
    enabled: true,
    auto: true,
    webSearch: false,
    apply: true,
  },
  {
    templateId: 'fact-check',
    group: 'task',
    label: '核对',
    name: '核对',
    description: '联网核查事实、数字、日期、名称和引语，标明依据与需修正之处。',
    prompt: FACT_CHECK_PROMPT,
    enabled: true,
    auto: false,
    webSearch: true,
    apply: false,
  },
  {
    templateId: 'polish',
    group: 'task',
    label: '文笔优化',
    name: '文笔优化',
    description: '保留原意和作者语气，让句子更自然、精炼、有节奏；可一键替换。',
    prompt: POLISH_PROMPT,
    enabled: true,
    auto: false,
    webSearch: false,
    apply: true,
  },
  {
    templateId: 'research',
    group: 'task',
    label: '资料',
    name: '资料',
    description: '联网检索背景、关键事实、可写角度和待核实问题。',
    prompt: RESEARCH_PROMPT,
    enabled: true,
    auto: false,
    webSearch: true,
    apply: false,
  },
  {
    templateId: 'custom',
    group: 'task',
    label: '自定义',
    name: '自定义任务',
    description: '说明这个任务要做什么、按什么标准，以及不要做什么。',
    prompt:
      '请在这里描述这个 AI 任务要做什么、按什么标准，以及不要做什么。结果会自动整理成总评、条目和需要核实的问题。',
    enabled: true,
    auto: false,
    webSearch: false,
    apply: true,
  },
  {
    templateId: 'line-editor',
    group: 'role',
    label: '文字编辑',
    name: '文字编辑',
    description: '逐句检查错别字、语法、标点、赘词、节奏和语气；给出可直接替换的编辑建议。',
    prompt: LINE_EDITOR_PROMPT,
    enabled: true,
    auto: false,
    webSearch: false,
    apply: true,
  },
  {
    templateId: 'structural-editor',
    group: 'role',
    label: '结构编辑',
    name: '结构编辑',
    description: '检查主旨、结构、段落顺序、过渡、重复和缺失；输出重组方向与问题，不直接改正文。',
    prompt: STRUCTURAL_EDITOR_PROMPT,
    enabled: true,
    auto: false,
    webSearch: false,
    apply: false,
  },
  {
    templateId: 'style-guardian',
    group: 'role',
    label: '风格与术语守卫',
    name: '风格与术语守卫',
    description: '检查语气、人称、术语、缩写、格式和禁用表达是否一致；可给出统一替换。',
    prompt: STYLE_GUARDIAN_PROMPT,
    enabled: true,
    auto: false,
    webSearch: false,
    apply: true,
  },
  {
    templateId: 'argument-editor',
    group: 'role',
    label: '论证编辑',
    name: '论证编辑',
    description: '检查论点、论据、推理和反方观点；指出逻辑跳跃、以偏概全和证据不足。',
    prompt: ARGUMENT_EDITOR_PROMPT,
    enabled: true,
    auto: false,
    webSearch: false,
    apply: false,
  },
  {
    templateId: 'researcher',
    group: 'role',
    label: '资料研究员',
    name: '资料研究员',
    description: '联网检索背景、关键事实、不同观点和可引用来源；整理研究资料，不改正文。',
    prompt: RESEARCHER_PROMPT,
    enabled: true,
    auto: false,
    webSearch: true,
    apply: false,
  },
  {
    templateId: 'risk-reviewer',
    group: 'role',
    label: '风险审阅',
    name: '风险审阅',
    description: '检查绝对化表述、夸大承诺、隐私、安全、合规和敏感领域风险；只提示，不自动改。',
    prompt: RISK_REVIEWER_PROMPT,
    enabled: true,
    auto: false,
    webSearch: true,
    apply: false,
  },
];

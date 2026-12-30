import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const ai = require('../server/ai.js');
const config = require('../server/config.js');

function fakeFetch(capture, responseBody, ok = true, status = 200) {
  return async (url, options) => {
    capture.push({ url, options });
    return {
      ok,
      status,
      text: async () => JSON.stringify(responseBody),
    };
  };
}

const baseAi = {
  completionMode: 'chat',
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-chat',
  temperature: 0.4,
  maxTokens: 64,
  contextBefore: 5,
  contextAfter: 5,
  timeoutMs: 5000,
  systemPrompt: 'SYS',
  userTemplate: 'T={{title}}|B={{before}}|A={{after}}|I={{instruction}}',
  instruction: 'INS',
};

test('renderTemplate replaces known variables and keeps unknown placeholders', () => {
  const rendered = ai.renderTemplate('{{title}} / {{before}} / {{unknown}}', {
    title: '文档',
    before: '光',
  });
  assert.equal(rendered, '文档 / 光 / {{unknown}}');
});

test('endpoint builders handle DeepSeek base variants', () => {
  assert.equal(ai.chatEndpoint('https://api.deepseek.com'), 'https://api.deepseek.com/chat/completions');
  assert.equal(ai.chatEndpoint('https://api.deepseek.com/v1/'), 'https://api.deepseek.com/v1/chat/completions');
  assert.equal(ai.chatEndpoint('https://api.deepseek.com/beta'), 'https://api.deepseek.com/chat/completions');
  assert.equal(ai.fimEndpoint('https://api.deepseek.com'), 'https://api.deepseek.com/beta/completions');
  assert.equal(ai.fimEndpoint('https://api.deepseek.com/beta'), 'https://api.deepseek.com/beta/completions');
  assert.equal(ai.fimEndpoint('https://api.deepseek.com/v1'), 'https://api.deepseek.com/beta/completions');
});

test('buildChatMessages injects the custom prompt, template variables and truncation', () => {
  const rendered = ai.buildChatMessages(baseAi, {
    before: '0123456789',
    after: 'abcdefghij',
    title: 'demo.md',
    selection: 'picked',
  });
  assert.equal(rendered.messages[0].role, 'system');
  assert.equal(rendered.messages[0].content, 'SYS');
  assert.equal(rendered.messages[1].role, 'user');
  assert.equal(rendered.messages[1].content, 'T=demo.md|B=56789|A=abcde|I=INS');
  assert.equal(rendered.truncated.before, '56789');
  assert.equal(rendered.truncated.after, 'abcde');
});

test('chat completion sends the configured model and custom prompt', async () => {
  const capture = [];
  const result = await ai.complete({
    ai: baseAi,
    apiKey: 'sk-test',
    context: {
      before: '0123456789',
      after: 'abcdefghij',
      title: 'demo.md',
      selection: '',
    },
    fetchImpl: fakeFetch(capture, {
      model: 'mock-model',
      choices: [{ message: { role: 'assistant', content: ' — 续写' } }],
      usage: { total_tokens: 3 },
    }),
  });

  assert.equal(capture.length, 1);
  assert.equal(capture[0].url, 'https://api.deepseek.com/chat/completions');
  assert.equal(capture[0].options.headers.Authorization, 'Bearer sk-test');
  const body = JSON.parse(capture[0].options.body);
  assert.equal(body.model, 'deepseek-chat');
  assert.equal(body.temperature, 0.4);
  assert.equal(body.max_tokens, 64);
  assert.equal(body.messages[1].content, 'T=demo.md|B=56789|A=abcde|I=INS');
  assert.equal(result.text, ' — 续写');
  assert.equal(result.mode, 'chat');
});

test('FIM completion uses the beta completions endpoint and prompt/suffix', async () => {
  const capture = [];
  const fimAi = { ...baseAi, completionMode: 'fim' };
  const result = await ai.complete({
    ai: fimAi,
    apiKey: 'sk-test',
    context: {
      before: '0123456789',
      after: 'abcdefghij',
      title: 'demo.md',
      selection: '',
    },
    fetchImpl: fakeFetch(capture, {
      model: 'mock-model',
      choices: [{ text: ' FIM 续写' }],
    }),
  });

  assert.equal(capture[0].url, 'https://api.deepseek.com/beta/completions');
  const body = JSON.parse(capture[0].options.body);
  assert.equal(body.prompt, '56789');
  assert.equal(body.suffix, 'abcde');
  assert.equal(body.stream, false);
  assert.equal(result.text, ' FIM 续写');
  assert.equal(result.mode, 'fim');
});

test('a missing API key fails before calling the network', async () => {
  await assert.rejects(
    ai.complete({
      ai: baseAi,
      apiKey: '',
      context: { before: 'hello world', after: '', title: '', selection: '' },
      fetchImpl: fakeFetch([], { choices: [] }),
    }),
    /DeepSeek API Key/
  );
});

test('parseReviewResult accepts fenced JSON and normalizes issue fields', () => {
  const result = ai.parseReviewResult(
    '```json\n{"summary":"整体清楚","issues":[{"type":"typo","severity":"high","quote":"测试文本","message":"重复","suggestion":"删掉一个","replacement":"测试"},{"type":"unknown","severity":"weird","message":"只给建议","suggestion":"补一句说明"}]}\n```'
  );
  assert.equal(result.summary, '整体清楚');
  assert.equal(result.issues.length, 2);
  assert.equal(result.issues[0].type, 'typo');
  assert.equal(result.issues[0].replacement, '测试');
  assert.equal(result.issues[1].type, 'other');
  assert.equal(result.issues[1].severity, 'medium');
  assert.equal(result.issues[1].quote, '');
});

test('parseReviewResult rejects malformed output', () => {
  assert.throws(
    () => ai.parseReviewResult('这不像是 JSON'),
    (error) => error.code === 'invalid_review_format'
  );
});

test('reviewText sends the custom review prompt, document and schema', async () => {
  const capture = [];
  const reviewContent = JSON.stringify({
    summary: '一处可以更顺',
    issues: [
      {
        type: 'style',
        severity: 'medium',
        quote: '一个安静的本地 Markdown 编辑器',
        message: '表达略重复',
        suggestion: '精简修饰语',
        replacement: '一个专注本地写作的 Markdown 编辑器',
      },
    ],
  });
  const result = await ai.reviewText({
    ai: { ...baseAi, reviewPrompt: 'REVIEW-CUSTOM-PROMPT 请检查我的文章。' },
    apiKey: 'sk-test',
    document: '# 标题\n\n一个安静的本地 Markdown 编辑器。',
    title: 'demo.md',
    fetchImpl: fakeFetch(capture, {
      model: 'mock-model',
      choices: [{ message: { content: reviewContent } }],
    }),
  });

  assert.equal(capture[0].url, 'https://api.deepseek.com/chat/completions');
  const body = JSON.parse(capture[0].options.body);
  assert.equal(body.temperature, 0.2);
  assert.equal(body.max_tokens, 1200);
  assert.match(body.messages[0].content, /REVIEW-CUSTOM-PROMPT/);
  assert.match(body.messages[0].content, /只输出一个 JSON 对象/);
  assert.match(body.messages[1].content, /demo\.md/);
  assert.match(body.messages[1].content, /一个安静的本地 Markdown 编辑器/);
  assert.equal(result.summary, '一处可以更顺');
  assert.equal(result.issues[0].replacement, '一个专注本地写作的 Markdown 编辑器');
  assert.equal(result.truncated, false);
});

test('connection test uses the configured mode', async () => {
  const capture = [];
  const result = await ai.testConnection({
    ai: baseAi,
    apiKey: 'sk-test',
    fetchImpl: fakeFetch(capture, {
      model: 'mock-model',
      choices: [{ message: { content: 'OK' } }],
    }),
  });
  assert.equal(result.ok, true);
  assert.equal(result.text, 'OK');
  assert.equal(result.model, 'mock-model');
  assert.equal(capture[0].url, 'https://api.deepseek.com/chat/completions');
});

test('researchText enables DeepSeek web search, sends the mode research prompt, and extracts sources', async () => {
  const capture = [];
  const researchContent = JSON.stringify({
    summary: '资料结论',
    findings: [{ title: '事实一', detail: '资料详情' }],
    angles: ['角度一'],
    questions: ['需要核实的问题'],
  });
  const result = await ai.researchText({
    ai: {
      ...baseAi,
      researchPrompt: 'RESEARCH-CUSTOM-PROMPT 请检索资料。',
      researchModel: 'deepseek-flash',
    },
    apiKey: 'sk-test',
    document: '# 标题\n\n一段需要检索的正文。',
    title: 'demo.md',
    fetchImpl: fakeFetch(capture, {
      model: 'deepseek-flash',
      choices: [
        {
          message: {
            content: researchContent,
            server_tool_calls: [
              {
                step: 1,
                calls: [
                  {
                    type: 'search',
                    kind: 'search',
                    sources: [
                      {
                        url: 'https://example.com/source',
                        title: '示例来源',
                        snippet: '示例摘要',
                        site_name: 'Example',
                      },
                    ],
                  },
                ],
              },
            ],
            annotations: [
              {
                type: 'url_citation',
                url_citation: {
                  url: 'https://example.com/annotation',
                  title: '引用来源',
                },
              },
            ],
          },
        },
      ],
      usage: { server_tool_use: { tool_search: 1 } },
    }),
  });

  assert.equal(capture.length, 1);
  assert.equal(capture[0].url, 'https://api.deepseek.com/chat/completions');
  const body = JSON.parse(capture[0].options.body);
  assert.equal(body.model, 'deepseek-flash');
  assert.deepEqual(body.tools, [{ type: 'deepseek_web_search' }]);
  assert.equal(body.stream, false);
  assert.match(body.messages[0].content, /RESEARCH-CUSTOM-PROMPT/);
  assert.match(body.messages[0].content, /findings/);
  assert.match(body.messages[1].content, /demo\.md/);
  assert.equal(result.summary, '资料结论');
  assert.equal(result.findings[0].title, '事实一');
  assert.equal(result.sources.length, 2);
  assert.equal(result.sources[0].url, 'https://example.com/source');
  assert.equal(result.sources[0].siteName, 'Example');
  assert.equal(result.usedWebSearch, true);
});

test('runTask uses the mode task prompt and returns generic structured items', async () => {
  const capture = [];
  const result = await ai.runTask({
    ai: baseAi,
    task: {
      id: 'polish',
      name: '文笔优化',
      description: '保留原意，改得更自然。',
      prompt: 'TASK-POLISH-PROMPT 请优化表达。',
      enabled: true,
      auto: false,
      webSearch: false,
      apply: true,
    },
    modeName: '通用写作',
    modeDescription: '一般 Markdown',
    apiKey: 'sk-test',
    document: '原文里的一个句子写得比较啰嗦。',
    title: 'demo.md',
    fetchImpl: fakeFetch(capture, {
      model: 'mock-model',
      choices: [
        {
          message: {
            content: JSON.stringify({
              summary: '有一句可以更精炼。',
              items: [
                {
                  title: '文笔',
                  severity: 'medium',
                  quote: '原文里的一个句子写得比较啰嗦。',
                  detail: '可以缩短句子。',
                  replacement: '原句比较啰嗦。',
                },
              ],
              questions: [],
            }),
          },
        },
      ],
    }),
  });
  const body = JSON.parse(capture[0].options.body);
  assert.equal(body.model, 'deepseek-chat');
  assert.equal(body.tools, undefined);
  assert.match(body.messages[0].content, /TASK-POLISH-PROMPT/);
  assert.match(body.messages[0].content, /文笔优化/);
  assert.match(body.messages[0].content, /items 最多 8 条/);
  assert.match(body.messages[1].content, /demo\.md/);
  assert.equal(result.taskId, 'polish');
  assert.equal(result.taskName, '文笔优化');
  assert.equal(result.items[0].title, '文笔');
  assert.equal(result.items[0].replacement, '原句比较啰嗦。');
  assert.equal(result.sources.length, 0);
  assert.equal(result.usedWebSearch, false);
});

test('runTask enables web search only for tasks marked webSearch', async () => {
  const capture = [];
  const result = await ai.runTask({
    ai: { ...baseAi, researchModel: 'deepseek-flash' },
    task: {
      id: 'fact-check',
      name: '核对',
      description: '核对事实。',
      prompt: 'TASK-FACT-PROMPT 请联网核查。',
      enabled: true,
      auto: false,
      webSearch: true,
      apply: false,
    },
    modeName: '游戏评测',
    apiKey: 'sk-test',
    document: '这款游戏在 2024 年发售。',
    title: 'review.md',
    fetchImpl: fakeFetch(capture, {
      model: 'deepseek-flash',
      choices: [
        {
          message: {
            content: JSON.stringify({
              summary: '需要核对发售日期。',
              items: [
                {
                  title: '发售日期',
                  detail: '资料显示发售日期与正文不同。',
                  quote: '2024 年',
                  replacement: '',
                  severity: 'high',
                },
              ],
              questions: ['请以官方公告为准'],
            }),
            server_tool_calls: [
              {
                step: 1,
                calls: [
                  {
                    sources: [
                      {
                        url: 'https://example.com/game',
                        title: '游戏官方页面',
                        snippet: '官方发售日期',
                        site_name: 'Example',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      ],
      usage: { server_tool_use: { tool_search: 1 } },
    }),
  });
  const body = JSON.parse(capture[0].options.body);
  assert.equal(body.model, 'deepseek-flash');
  assert.deepEqual(body.tools, [{ type: 'deepseek_web_search' }]);
  assert.match(body.messages[0].content, /TASK-FACT-PROMPT/);
  assert.match(body.messages[0].content, /联网搜索/);
  assert.equal(result.taskId, 'fact-check');
  assert.equal(result.items[0].title, '发售日期');
  assert.equal(result.sources.length, 1);
  assert.equal(result.sources[0].url, 'https://example.com/game');
  assert.equal(result.usedWebSearch, true);
  assert.equal(result.questions[0], '请以官方公告为准');
});

test('generateMode uses the meta prompt and returns a mode with task definitions but no ids', async () => {
  const capture = [];
  const generated = {
    name: '游戏评测',
    description: '测试生成的模式。',
    completion: {
      systemPrompt: 'MODE-SYSTEM-PROMPT',
      userTemplate: '{{title}} {{before}} {{after}} {{instruction}}',
      instruction: '只输出续写。',
    },
    tasks: [
      {
        name: '核对',
        description: '核对游戏事实。',
        prompt: 'TASK-FACT-PROMPT',
        webSearch: true,
        apply: false,
        auto: false,
        enabled: true,
      },
      {
        name: '文笔优化',
        description: '优化评测表达。',
        prompt: 'TASK-POLISH-PROMPT',
        webSearch: false,
        apply: true,
        auto: false,
        enabled: true,
      },
    ],
  };
  const result = await ai.generateMode({
    ai: baseAi,
    apiKey: 'sk-test',
    description: '游戏评测，不剧透',
    fetchImpl: fakeFetch(capture, {
      model: 'mock-model',
      choices: [{ message: { content: JSON.stringify(generated) } }],
    }),
  });

  assert.equal(capture.length, 1);
  const body = JSON.parse(capture[0].options.body);
  assert.equal(body.model, 'deepseek-chat');
  assert.match(body.messages[0].content, /写作模式设计器/);
  assert.match(body.messages[0].content, /"tasks"/);
  assert.match(body.messages[0].content, /webSearch/);
  assert.match(body.messages[0].content, /文字编辑/);
  assert.match(body.messages[0].content, /风险审阅/);
  assert.match(body.messages[1].content, /游戏评测，不剧透/);
  assert.equal(result.name, '游戏评测');
  assert.equal(result.completion.systemPrompt, 'MODE-SYSTEM-PROMPT');
  assert.equal(result.tasks.length, 2);
  assert.equal(result.tasks[0].name, '核对');
  assert.equal(result.tasks[0].webSearch, true);
  assert.equal(result.tasks[0].prompt, 'TASK-FACT-PROMPT');
  assert.equal(result.tasks[1].apply, true);
  assert.equal(result.tasks[0].id, undefined);
  assert.equal(result.id, undefined);
});

test('sanitizeSettings migrates a legacy single-prompt profile into writing modes', () => {
  const settings = config.sanitizeSettings({
    ai: {
      systemPrompt: 'LEGACY-SYSTEM',
      userTemplate: 'LEGACY-TEMPLATE {{before}} {{after}}',
      instruction: 'LEGACY-INSTRUCTION',
      reviewPrompt: 'LEGACY-REVIEW',
      researchPrompt: 'LEGACY-RESEARCH',
    },
  });
  assert.equal(settings.ai.modes.length, 2);
  assert.equal(settings.ai.activeModeId, 'general');
  assert.equal(settings.ai.modes[0].name, '通用写作');
  assert.equal(settings.ai.modes[0].completion.systemPrompt, 'LEGACY-SYSTEM');
  assert.equal(settings.ai.modes[0].reviewPrompt, 'LEGACY-REVIEW');
  assert.equal(settings.ai.modes[0].researchPrompt, 'LEGACY-RESEARCH');
  assert.equal(settings.ai.modes[0].tasks[0].id, 'check');
  assert.equal(settings.ai.modes[0].tasks[0].name, '检查');
  assert.equal(settings.ai.modes[0].tasks[0].prompt, 'LEGACY-REVIEW');
  assert.equal(settings.ai.modes[0].tasks[0].auto, true);
  assert.equal(settings.ai.modes[0].tasks[0].apply, true);
  assert.equal(settings.ai.modes[0].tasks[1].id, 'research');
  assert.equal(settings.ai.modes[0].tasks[1].prompt, 'LEGACY-RESEARCH');
  assert.equal(settings.ai.modes[0].tasks[1].webSearch, true);
  assert.equal(settings.ai.modes[0].tasks[1].auto, true);
  assert.ok(settings.ai.modes[0].tasks.some((task) => task.name === '核对'));
  assert.ok(settings.ai.modes[0].tasks.some((task) => task.name === '文笔优化'));
  assert.equal(settings.ai.modes[1].id, 'game-review');
  assert.equal(settings.ai.modes[1].tasks[0].name, '检查');
  assert.ok(settings.ai.modes[1].tasks.some((task) => task.name === '核对' && task.webSearch));
  assert.equal(settings.ai.researchModel, 'deepseek-flash');
  assert.equal(settings.ai.autoResearch, true);
});

test('sanitizeSettings keeps configured modes and falls back when the active id is invalid', () => {
  const settings = config.sanitizeSettings({
    ai: {
      activeModeId: 'missing',
      modes: [
        {
          id: 'custom',
          name: '自定义',
          description: '说明',
          completion: {
            systemPrompt: 'SYS',
            userTemplate: '{{before}} {{after}}',
            instruction: 'INS',
          },
          reviewPrompt: 'R',
          researchPrompt: 'Q',
        },
      ],
    },
  });
  assert.equal(settings.ai.modes.length, 1);
  assert.equal(settings.ai.modes[0].id, 'custom');
  assert.equal(settings.ai.modes[0].completion.systemPrompt, 'SYS');
  assert.equal(settings.ai.modes[0].tasks[0].prompt, 'R');
  assert.equal(settings.ai.modes[0].tasks[1].prompt, 'Q');
  assert.equal(settings.ai.activeModeId, 'custom');
});

test('sanitizeSettings preserves explicit task lists including an empty list', () => {
  const withTasks = config.sanitizeSettings({
    ai: {
      modes: [
        {
          id: 'custom',
          name: '自定义',
          completion: { systemPrompt: 'SYS', userTemplate: '{{before}} {{after}}', instruction: 'INS' },
          tasks: [
            {
              id: 'fact',
              name: '数字核对',
              description: '只核对数字。',
              prompt: '只核对正文中的数字。',
              enabled: true,
              auto: false,
              webSearch: true,
              apply: false,
            },
          ],
        },
      ],
    },
  });
  assert.equal(withTasks.ai.modes[0].tasks.length, 1);
  assert.equal(withTasks.ai.modes[0].tasks[0].id, 'fact');
  assert.equal(withTasks.ai.modes[0].tasks[0].name, '数字核对');
  assert.equal(withTasks.ai.modes[0].tasks[0].webSearch, true);

  const withoutTasks = config.sanitizeSettings({
    ai: {
      modes: [
        {
          id: 'custom',
          name: '自定义',
          completion: { systemPrompt: 'SYS', userTemplate: '{{before}} {{after}}', instruction: 'INS' },
          tasks: [],
        },
      ],
    },
  });
  assert.equal(withoutTasks.ai.modes[0].tasks.length, 0);
});

test('buildInstructionPrompt includes the request, selection context and insertion anchor rules', () => {
  const prompt = ai.buildInstructionPrompt({
    instruction: '在选中的句子后面补充一句话',
    selection: '把注意力留给文字。',
    before: '前面的段落\n把注意力留给文字。',
    after: '\n\n后面的段落',
  });
  assert.match(prompt, /在选中的句子后面补充一句话/);
  assert.match(prompt, /当前选中文本/);
  assert.match(prompt, /把注意力留给文字。/);
  assert.match(prompt, /锚点原文 \+ 新增内容/);
  assert.match(prompt, /唯一/);
  assert.match(prompt, /后面的段落/);
});

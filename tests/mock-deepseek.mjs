import http from 'node:http';

const port = Number(process.env.MOCK_PORT) || 18999;
const logs = [];

function send(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/last') {
    send(res, 200, logs[logs.length - 1] || null);
    return;
  }
  if (req.method === 'GET' && req.url === '/requests') {
    send(res, 200, logs);
    return;
  }
  if (req.method === 'POST' && req.url === '/reset') {
    logs.length = 0;
    send(res, 200, { ok: true });
    return;
  }
  if (req.method === 'POST' && (req.url === '/chat/completions' || req.url === '/beta/completions')) {
    const raw = await readBody(req);
    let body = {};
    try {
      body = JSON.parse(raw);
    } catch {
      body = { raw };
    }
    logs.push({ path: req.url, authorization: req.headers.authorization, body });
    const serialized = JSON.stringify(body);
    const isTest = serialized.includes('connectivity test') || serialized.includes('Reply with exactly: OK');
    const isResearch = Boolean(
      Array.isArray(body.tools) &&
        body.tools.some((tool) => tool && tool.type === 'deepseek_web_search')
    );
    const isModeGeneration = serialized.includes('inkstone 的写作模式设计器');
    const isTask = serialized.includes('items 最多 8 条');
    const isReview = serialized.includes('只输出一个 JSON 对象');
    if (isTask) {
      const isWebTask = Boolean(
        Array.isArray(body.tools) &&
          body.tools.some((tool) => tool && tool.type === 'deepseek_web_search')
      );
      const isInstruction = serialized.includes('当前任务：自由指令');
      const taskContent = isInstruction && !isWebTask
        ? JSON.stringify({
            summary: '已按你的要求补充了一句话。',
            items: [
              {
                title: '补充收束',
                severity: 'medium',
                quote: '把注意力留给文字。',
                detail: '按要求在段落后补一句。',
                replacement:
                  '把注意力留给文字。\n\n这是按你的要求补充的一句话。',
              },
            ],
            questions: [],
          })
        : isWebTask
        ? JSON.stringify({
            summary: '联网核对显示，示例资料与正文的本地优先定位一致。',
            items: [
              {
                title: '本地优先',
                detail: '示例资料提到内容保存在本机，不需要账号登录。',
                quote: '',
                replacement: '',
                severity: 'medium',
              },
            ],
            questions: ['需要作者核实当前版本是否支持浏览器模式'],
          })
        : JSON.stringify({
            summary: '整体清楚，有两处可以更顺。',
            items: [
              {
                title: '表达',
                severity: 'medium',
                quote: '一个安静的本地 Markdown 编辑器',
                detail: '“安静的本地”略显重复，可以更简洁。',
                replacement: '一个专注本地写作的 Markdown 编辑器',
              },
              {
                title: '清晰度',
                severity: 'low',
                quote: '把 Markdown 的排版留在纸面上',
                detail: '“排版留在纸面上”稍抽象，可以更具体地说明即时渲染。',
                replacement: '',
              },
            ],
            questions: [],
          });
      const taskMessage = {
        role: 'assistant',
        content: taskContent,
      };
      if (isWebTask) {
        taskMessage.server_tool_calls = [
          {
            step: 1,
            calls: [
              {
                type: 'search',
                kind: 'search',
                status: 'completed',
                sources: [
                  {
                    url: 'https://example.com/inkstone',
                    title: 'inkstone 示例资料',
                    snippet: '本地 Markdown 编辑器示例来源。',
                    site_name: 'Example',
                  },
                ],
              },
            ],
          },
        ];
        taskMessage.annotations = [
          {
            type: 'url_citation',
            url_citation: {
              url: 'https://example.com/inkstone',
              title: 'inkstone 示例资料',
            },
          },
        ];
      }
      send(res, 200, {
        id: 'mock-task',
        object: 'chat.completion',
        model: body.model || 'mock-model',
        choices: [{ index: 0, message: taskMessage, finish_reason: 'stop' }],
        usage: {
          prompt_tokens: 60,
          completion_tokens: 80,
          total_tokens: 140,
          ...(isWebTask ? { server_tool_use: { tool_search: 1 } } : {}),
        },
      });
      return;
    }
    if (isResearch) {
      send(res, 200, {
        id: 'mock-research',
        object: 'chat.completion',
        model: body.model || 'deepseek-flash',
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: JSON.stringify({
                summary: '资料显示这是一款本地 Markdown 编辑器。',
                findings: [
                  {
                    title: '本地优先',
                    detail: '示例资料提到内容保存在本机，不需要账号登录。',
                  },
                ],
                angles: ['从本地优先和无账号的角度写'],
                questions: ['需要作者核实当前版本是否支持浏览器模式'],
              }),
              server_tool_calls: [
                {
                  step: 1,
                  calls: [
                    {
                      type: 'search',
                      kind: 'search',
                      status: 'completed',
                      sources: [
                        {
                          url: 'https://example.com/inkstone',
                          title: 'inkstone 示例资料',
                          snippet: '本地 Markdown 编辑器示例来源。',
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
                    url: 'https://example.com/inkstone',
                    title: 'inkstone 示例资料',
                  },
                },
              ],
            },
            finish_reason: 'stop',
          },
        ],
        usage: {
          prompt_tokens: 60,
          completion_tokens: 80,
          total_tokens: 140,
          server_tool_use: { tool_search: 1 },
        },
      });
      return;
    }
    if (isModeGeneration) {
      send(res, 200, {
        id: 'mock-mode',
        object: 'chat.completion',
        model: 'mock-model',
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: JSON.stringify({
                name: '测试写作模式',
                description: '由 AI 元设置生成的测试模式。',
                completion: {
                  systemPrompt: '你是一个测试写作助手，只输出续写文本。',
                  userTemplate:
                    '标题：{{title}}\n\n【前文】\n{{before}}\n\n【后文】\n{{after}}\n\n{{instruction}}',
                  instruction: '只输出续写部分。',
                },
                tasks: [
                  {
                    name: '检查',
                    description: '检查测试文本中的错别字和逻辑问题。',
                    prompt: '检查测试文本中的错别字、语法和逻辑问题，给出具体依据。',
                    webSearch: false,
                    apply: true,
                    auto: true,
                    enabled: true,
                  },
                  {
                    name: '核对',
                    description: '联网核对测试文本中的事实。',
                    prompt: '使用联网搜索核对测试文本中的事实，并优先引用可靠来源。',
                    webSearch: true,
                    apply: false,
                    auto: false,
                    enabled: true,
                  },
                  {
                    name: '文笔优化',
                    description: '让测试文本更自然精炼。',
                    prompt: '在不改变原意的前提下优化测试文本的表达，并给出可以直接替换的建议。',
                    webSearch: false,
                    apply: true,
                    auto: false,
                    enabled: true,
                  },
                ],
              }),
            },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 60, completion_tokens: 70, total_tokens: 130 },
      });
      return;
    }
    if (isReview) {
      send(res, 200, {
        id: 'mock-review',
        object: 'chat.completion',
        model: 'mock-model',
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: JSON.stringify({
                summary: '整体清楚，有两处可以更顺。',
                issues: [
                  {
                    type: 'style',
                    severity: 'medium',
                    quote: '一个安静的本地 Markdown 编辑器',
                    message: '“安静的本地”略显重复，可以更简洁。',
                    suggestion: '保留一个修饰语，直接说明用途。',
                    replacement: '一个专注本地写作的 Markdown 编辑器',
                  },
                  {
                    type: 'clarity',
                    severity: 'low',
                    quote: '把 Markdown 的排版留在纸面上',
                    message: '“排版留在纸面上”稍抽象。',
                    suggestion: '可以更具体地说明即时渲染。',
                    replacement: '',
                  },
                ],
              }),
            },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 40, completion_tokens: 30, total_tokens: 70 },
      });
      return;
    }
    if (req.url === '/beta/completions') {
      send(res, 200, {
        id: 'mock-fim',
        model: 'mock-model',
        choices: [{ text: isTest ? 'OK' : '，FIM 续写测试。' }],
        usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 },
      });
      return;
    }
    send(res, 200, {
      id: 'mock-chat',
      object: 'chat.completion',
      model: 'mock-model',
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            content: isTest ? 'OK' : '，这是 AI 续写测试。',
          },
          finish_reason: 'stop',
        },
      ],
      usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
    });
    return;
  }
  send(res, 404, { error: { message: 'not found' } });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`mock DeepSeek listening on http://127.0.0.1:${port}`);
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const url = process.env.INKSTONE_URL || 'http://127.0.0.1:17581/';
const mockUrl = process.env.MOCK_URL || 'http://127.0.0.1:18999';
const workspaceDir = process.env.INKSTONE_TEST_WORKSPACE || '';
const shotsDir = process.env.INKSTONE_SHOTS || path.join(process.cwd(), 'shots');
fs.mkdirSync(shotsDir, { recursive: true });

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkstone-ai-test-'));
const browser = await puppeteer.launch({
  executablePath: chromePath,
  headless: true,
  userDataDir,
  defaultViewport: { width: 1440, height: 920, deviceScaleFactor: 1 },
  args: [
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-features=Translate',
  ],
});

const page = await browser.newPage();
const logs = [];
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') {
    logs.push(`[console.${message.type()}] ${message.text()}`);
  }
});
page.on('pageerror', (error) => logs.push(`[pageerror] ${error.stack || error.message}`));

async function shot(name) {
  await page.screenshot({ path: path.join(shotsDir, name), type: 'png' });
  console.log(`saved ${name}`);
}

async function clickByText(selector, text, exact = false) {
  const elements = await page.$$(selector);
  for (const element of elements) {
    const value = await element.evaluate((node) => (node.textContent || '').trim());
    if (exact ? value === text : value.includes(text)) {
      await element.click();
      return true;
    }
  }
  return false;
}

async function setFieldByLabel(label, value) {
  const handle = await page.evaluateHandle((labelText) => {
    const fields = Array.from(document.querySelectorAll('.settings-panel .settings-field'));
    const field = fields.find(
      (item) => (item.querySelector('.settings-field-label')?.textContent || '').trim() === labelText
    );
    return field?.querySelector('input, textarea') || null;
  }, label);
  const element = handle.asElement();
  if (!element) throw new Error(`settings field not found: ${label}`);
  await element.click();
  await page.keyboard.down('Control');
  await page.keyboard.press('A');
  await page.keyboard.up('Control');
  await page.keyboard.type(value);
}

async function setTaskField(taskName, label, value) {
  const handle = await page.evaluateHandle(
    (name, labelText) => {
      const cards = Array.from(document.querySelectorAll('.task-editor'));
      const card = cards.find(
        (item) =>
          (item.querySelector('.task-editor-title strong')?.textContent || '').trim() === name
      );
      if (!card) return null;
      const fields = Array.from(card.querySelectorAll('.settings-field'));
      const field = fields.find(
        (item) => (item.querySelector('.settings-field-label')?.textContent || '').trim() === labelText
      );
      return field?.querySelector('input, textarea') || null;
    },
    taskName,
    label
  );
  const element = handle.asElement();
  if (!element) throw new Error(`task field not found: ${taskName} / ${label}`);
  await element.click();
  await page.keyboard.down('Control');
  await page.keyboard.press('A');
  await page.keyboard.up('Control');
  await page.keyboard.type(value);
}

async function setTaskToggle(taskName, label, desired) {
  const handle = await page.evaluateHandle(
    (name, labelText) => {
      const cards = Array.from(document.querySelectorAll('.task-editor'));
      const card = cards.find(
        (item) =>
          (item.querySelector('.task-editor-title strong')?.textContent || '').trim() === name
      );
      if (!card) return null;
      const rows = Array.from(card.querySelectorAll('.settings-toggle-row'));
      const row = rows.find(
        (item) => (item.querySelector('.settings-row-label')?.textContent || '').trim() === labelText
      );
      return row?.querySelector('button[role="switch"]') || null;
    },
    taskName,
    label
  );
  const element = handle.asElement();
  if (!element) throw new Error(`task toggle not found: ${taskName} / ${label}`);
  const checked = await element.evaluate((el) => el.getAttribute('aria-checked') === 'true');
  if (checked !== desired) await element.click();
}

async function runTaskFromMenu(taskName) {
  const opened = await clickByText('.topbar-menu-button', 'AI', true);
  if (!opened) throw new Error('AI menu button not found');
  await page.waitForSelector('.topbar-dropdown', { timeout: 5000 });
  const selected = await clickByText('.topbar-dropdown-item', taskName, true);
  if (!selected) throw new Error(`AI menu task not found: ${taskName}`);
}

async function setCaretAtEnd() {
  await page.evaluate(() => {
    const root = document.querySelector('.inkstone-editor .vditor-ir > .vditor-reset');
    if (!root) throw new Error('editor root not found');
    root.focus();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let last = null;
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue && node.nodeValue.trim()) last = node;
    }
    if (!last) throw new Error('no text node in editor');
    const range = document.createRange();
    range.setStart(last, last.nodeValue.length);
    range.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
}

async function selectTextInEditor(needle) {
  await page.evaluate((text) => {
    const root = document.querySelector('.inkstone-editor .vditor-ir > .vditor-reset');
    if (!root) throw new Error('editor root not found');
    root.focus();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const index = (node.nodeValue || '').indexOf(text);
      if (index >= 0) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + text.length);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        return;
      }
    }
    throw new Error(`text not found in editor: ${text}`);
  }, needle);
  await new Promise((resolve) => setTimeout(resolve, 200));
}

try {
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForSelector('.app', { timeout: 20000 });
  await page.waitForSelector('.inkstone-editor', { timeout: 20000 });
  await page.waitForSelector('.ai-panel', { timeout: 20000 });

  await page.click('button[title="显示侧边栏"]');
  await page.waitForSelector('.tree-row', { timeout: 20000 });
  const clicked = await clickByText('.tree-row', 'welcome.md');
  if (!clicked) throw new Error('welcome.md row not found');
  await page.waitForSelector('.inkstone-editor .vditor-ir > .vditor-reset', { timeout: 20000 });
  await page.waitForFunction(
    () => (document.querySelector('.inkstone-editor .vditor-ir > .vditor-reset')?.textContent || '').includes('把注意力'),
    { timeout: 20000 }
  );
  await page.click('button[title="隐藏侧边栏"]');
  await page.waitForFunction(() => !document.querySelector('.sidebar'), { timeout: 5000 });

  await page.click('button[title="设置"]');
  await page.waitForSelector('.settings-panel', { timeout: 10000 });
  await clickByText('.settings-tab', 'AI', true);
  await page.waitForSelector('input.api-key-input', { timeout: 10000 });

  await setFieldByLabel('API Base URL', mockUrl);
  await page.click('input.api-key-input');
  await page.keyboard.type('sk-test-key');

  const savedKey = await clickByText('button', '保存 Key');
  if (!savedKey) throw new Error('save key button not found');
  await page.waitForSelector('.status-pill.is-ok', { timeout: 15000 });

  const testClicked = await clickByText('button', '测试连接');
  if (!testClicked) throw new Error('test connection button not found');
  await page.waitForFunction(
    () => Array.from(document.querySelectorAll('.field-message')).some((node) => (node.textContent || '').includes('连接成功')),
    { timeout: 15000 }
  );
  await shot('05-ai-test-ok.png');

  const lastTest = await (await fetch(`${mockUrl}/last`)).json();
  console.log('test request auth:', lastTest?.authorization);
  console.log('test request path:', lastTest?.path);

  await clickByText('.settings-tab', '模式', true);
  await page.waitForSelector('.mode-chip', { timeout: 10000 });
  await page.waitForSelector('.task-editor', { timeout: 10000 });
  await setFieldByLabel('续写系统提示词', 'TEST-SYSTEM-PROMPT 这是用于测试的系统提示词。');
  await setTaskField('检查', '任务提示词', 'TEST-REVIEW-PROMPT 请检查测试文稿。');
  await setTaskField('资料', '任务提示词', 'TEST-RESEARCH-PROMPT 请检索测试文稿。');
  // Keep automatic tasks off while we test the inline completion request.
  await setTaskToggle('检查', '自动运行', false);
  await setTaskToggle('资料', '自动运行', false);
  await shot('05b-settings-modes.png');

  await page.click('button[title="关闭设置"]');
  await page.waitForFunction(() => !document.querySelector('.settings-panel'), { timeout: 5000 });

  await setCaretAtEnd();
  await page.keyboard.type(' ');
  await page.waitForSelector('.ai-ghost', { timeout: 12000 });
  const ghostText = await page.$eval('.ai-ghost-text', (node) => node.textContent || '');
  console.log('ghost text:', ghostText);
  if (!ghostText.includes('AI 续写测试')) throw new Error('ghost suggestion was not shown');
  await shot('06-ai-ghost.png');

  await page.keyboard.press('Tab');
  await new Promise((resolve) => setTimeout(resolve, 700));
  const editorText = await page.$eval(
    '.inkstone-editor .vditor-ir > .vditor-reset',
    (node) => node.textContent || ''
  );
  if (!editorText.includes('这是 AI 续写测试')) throw new Error('suggestion was not inserted');
  await shot('07-ai-accepted.png');

  await new Promise((resolve) => setTimeout(resolve, 1800));
  if (workspaceDir) {
    const filePath = path.join(workspaceDir, 'welcome.md');
    const fileText = fs.readFileSync(filePath, 'utf8');
    if (!fileText.includes('这是 AI 续写测试')) throw new Error('auto-save did not persist the AI suggestion');
    console.log('auto-save persisted the suggestion');
  }

  const lastCompletion = await (await fetch(`${mockUrl}/last`)).json();
  if (lastCompletion?.path !== '/chat/completions') throw new Error('completion did not call /chat/completions');
  const systemMessage = lastCompletion.body.messages.find((message) => message.role === 'system');
  const userMessage = lastCompletion.body.messages.find((message) => message.role === 'user');
  if (!systemMessage || !systemMessage.content.includes('TEST-SYSTEM-PROMPT')) {
    throw new Error('custom system prompt was not sent');
  }
  if (!userMessage || !userMessage.content.includes('welcome.md')) {
    throw new Error('user template did not include the document title');
  }
  if (!userMessage.content.includes('好了，光标已经落在纸面上')) {
    throw new Error('user template did not include document context');
  }
  console.log('custom prompt and context verified');

  // Run the check task from the AI menu and verify the unified suggestion inbox.
  await runTaskFromMenu('检查');
  await page.waitForSelector('.ai-suggestion', { timeout: 20000 });
  const firstSource = await page.$eval(
    '.ai-suggestion .ai-suggestion-source',
    (node) => node.textContent || ''
  );
  const firstPriority = await page.$eval(
    '.ai-suggestion .ai-suggestion-priority',
    (node) => node.textContent || ''
  );
  console.log('first suggestion:', firstSource, firstPriority);
  if (!firstSource.includes('检查')) throw new Error('check suggestion source was not shown');
  if (!firstPriority.includes('中优先级')) throw new Error('suggestion priority was not shown');
  const inboxCount = await page.$eval('.ai-inbox-count strong', (node) => node.textContent || '');
  if (Number(inboxCount) < 1) throw new Error('pending suggestion count was not shown');
  await shot('11-ai-review.png');

  const checkRequests = await (await fetch(`${mockUrl}/requests`)).json();
  const checkRequest = [...checkRequests]
    .reverse()
    .find((entry) => {
      const system = (entry?.body?.messages || []).find((message) => message.role === 'system');
      return system && system.content.includes('TEST-REVIEW-PROMPT');
    });
  if (!checkRequest) throw new Error('custom check prompt was not sent');
  if (checkRequest.body.model !== 'deepseek-chat') {
    throw new Error('non-web check did not use the chat model');
  }
  if (Array.isArray(checkRequest.body.tools) && checkRequest.body.tools.length) {
    throw new Error('non-web check should not enable web search');
  }
  const reviewSystem = checkRequest.body.messages.find((message) => message.role === 'system');
  const reviewUser = checkRequest.body.messages.find((message) => message.role === 'user');
  if (!reviewSystem.content.includes('items 最多 8 条')) {
    throw new Error('task JSON schema was not sent');
  }
  if (!reviewSystem.content.includes('当前任务：检查')) {
    throw new Error('check task name was not sent');
  }
  if (!reviewUser || !reviewUser.content.includes('把注意力留给文字')) {
    throw new Error('check did not receive the document');
  }
  console.log('custom check prompt and document verified');

  // Adopt the first check suggestion: it applies the replacement and removes the card.
  const acceptButton = await page.$('.ai-suggestion .ai-suggestion-accept');
  if (!acceptButton) throw new Error('accept suggestion button not found');
  await acceptButton.click();
  await page.waitForFunction(
    () => {
      const el = document.querySelector('.inkstone-editor .vditor-ir > .vditor-reset');
      return !!el && (el.textContent || '').includes('一个专注本地写作的 Markdown 编辑器');
    },
    { timeout: 10000 }
  );
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('.ai-suggestion .ai-suggestion-detail')).every(
        (node) => !(node.textContent || '').includes('“安静的本地”略显重复')
      ),
    { timeout: 10000 }
  );
  await shot('12-ai-review-applied.png');
  console.log('check suggestion accepted and applied');

  // A second task adds separate boxes to the same merged list.
  await runTaskFromMenu('文笔优化');
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('.ai-suggestion-source')).some(
        (node) => (node.textContent || '').trim() === '文笔优化'
      ),
    { timeout: 20000 }
  );
  const mixedSources = await page.$$eval('.ai-suggestion-source', (nodes) =>
    nodes.map((node) => (node.textContent || '').trim())
  );
  if (!mixedSources.includes('检查') || !mixedSources.includes('文笔优化')) {
    throw new Error('check and polish suggestions were not merged into one list');
  }
  await shot('12b-ai-mixed-suggestions.png');

  // Ignore one suggestion, then restore it from the ignored section.
  const beforeIgnore = await page.$$eval('.ai-suggestion', (nodes) => nodes.length);
  await page.click('.ai-suggestion .ai-suggestion-ignore');
  await page.waitForFunction(
    (before) => document.querySelectorAll('.ai-suggestion').length === before - 1,
    { timeout: 5000 },
    beforeIgnore
  );
  await page.waitForSelector('.ai-processed', { timeout: 5000 });
  const ignoredLabel = await page.$eval('.ai-processed summary', (node) => node.textContent || '');
  if (!ignoredLabel.includes('已忽略')) throw new Error('ignored section was not shown');
  await page.click('.ai-processed summary');
  await page.waitForSelector('.ai-processed[open]', { timeout: 5000 });
  const restored = await clickByText('.ai-ignored-item button', '恢复', true);
  if (!restored) throw new Error('restore ignored button not found');
  await page.waitForFunction(
    (before) => document.querySelectorAll('.ai-suggestion').length === before,
    { timeout: 5000 },
    beforeIgnore
  );
  console.log('merged suggestion boxes, ignore and restore verified');

  // A web task joins the same list and carries sources.
  await runTaskFromMenu('资料');
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('.ai-suggestion-source')).some(
        (node) => (node.textContent || '').trim() === '资料'
      ),
    { timeout: 25000 }
  );
  const researchCard = await page.evaluateHandle(() =>
    Array.from(document.querySelectorAll('.ai-suggestion')).find(
      (card) => (card.querySelector('.ai-suggestion-source')?.textContent || '').trim() === '资料'
    )
  );
  const researchElement = researchCard.asElement();
  if (!researchElement) throw new Error('research suggestion card not found');
  const researchTitle = await researchElement.$eval('.ai-suggestion-title', (node) => node.textContent || '');
  if (!researchTitle.includes('本地优先')) throw new Error('research suggestion was not shown');
  const sourcesSummary = await researchElement.$('.ai-suggestion-sources summary');
  if (!sourcesSummary) throw new Error('research sources were not shown');
  await sourcesSummary.click();
  const sourceCount = await researchElement.$$eval('.ai-source', (nodes) => nodes.length);
  if (sourceCount < 1) throw new Error('research source link was not shown');
  await shot('13-ai-research.png');
  const researchRequests = await (await fetch(`${mockUrl}/requests`)).json();
  const researchRequest = [...researchRequests]
    .reverse()
    .find((entry) => {
      const system = (entry?.body?.messages || []).find((message) => message.role === 'system');
      return system && system.content.includes('TEST-RESEARCH-PROMPT');
    });
  if (!researchRequest) throw new Error('custom research prompt was not sent');
  if (researchRequest.body.model !== 'deepseek-flash') {
    throw new Error('web task did not use deepseek-flash');
  }
  if (!Array.isArray(researchRequest.body.tools) || !researchRequest.body.tools.some((tool) => tool.type === 'deepseek_web_search')) {
    throw new Error('research did not enable DeepSeek web search');
  }
  const researchUser = researchRequest.body.messages.find((message) => message.role === 'user');
  if (!researchUser?.content.includes('把注意力')) {
    throw new Error('research did not receive the document');
  }
  const footnote = await page.$eval('.ai-task-notes', (node) => node.textContent || '');
  if (!footnote.includes('联网核对')) throw new Error('research task conclusion was not shown');
  // A research item has no direct replacement; adopting it should just acknowledge it.
  const researchAccept = await researchElement.$('.ai-suggestion-accept');
  if (!researchAccept) throw new Error('research accept button not found');
  await researchAccept.click();
  await page.waitForFunction(
    (title) =>
      !Array.from(document.querySelectorAll('.ai-suggestion-title')).some(
        (node) => (node.textContent || '').includes(title)
      ),
    { timeout: 5000 },
    researchTitle
  );
  console.log('web research prompt, tools, sources and acceptance verified');

  // Free-form instruction composer: send a requirement, check selection context, and adopt the result.
  await page.click('button[title="显示侧边栏"]');
  await page.waitForSelector('.sidebar .ai-composer-input', { timeout: 10000 });
  await selectTextInEditor('把注意力留给文字。');
  await page.click('.ai-composer-input');
  await page.type('.ai-composer-input', '在选中的句子后面补充一句话');
  await page.keyboard.press('Enter');
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('.ai-suggestion-source')).some(
        (node) => (node.textContent || '').trim() === '自由指令'
      ),
    { timeout: 25000 }
  );
  const instructionRequests = await (await fetch(`${mockUrl}/requests`)).json();
  const instructionRequest = [...instructionRequests].reverse().find((entry) => {
    const system = (entry?.body?.messages || []).find((message) => message.role === 'system');
    return system && system.content.includes('当前任务：自由指令');
  });
  if (!instructionRequest) throw new Error('instruction request was not sent');
  const instructionSystem =
    instructionRequest.body.messages.find((message) => message.role === 'system')?.content || '';
  if (!instructionSystem.includes('在选中的句子后面补充一句话')) {
    throw new Error('instruction request did not include the user requirement');
  }
  if (!instructionSystem.includes('把注意力留给文字。')) {
    throw new Error('instruction request did not include the selected text');
  }
  if (instructionRequest.body.model !== 'deepseek-chat') {
    throw new Error('local instruction should use the chat model');
  }
  if (
    Array.isArray(instructionRequest.body.tools) &&
    instructionRequest.body.tools.some((tool) => tool && tool.type === 'deepseek_web_search')
  ) {
    throw new Error('offline instruction unexpectedly enabled web search');
  }
  const instructionUser = instructionRequest.body.messages.find((message) => message.role === 'user');
  if (!instructionUser?.content.includes('欢迎使用 inkstone')) {
    throw new Error('instruction request did not include the document');
  }
  const instructionCard = await page.evaluateHandle(() =>
    Array.from(document.querySelectorAll('.ai-suggestion')).find(
      (card) => (card.querySelector('.ai-suggestion-source')?.textContent || '').trim() === '自由指令'
    )
  );
  const instructionElement = instructionCard.asElement();
  if (!instructionElement) throw new Error('instruction suggestion card not found');
  const requestLine = await instructionElement.$eval(
    '.ai-suggestion-request',
    (node) => node.textContent || ''
  );
  if (!requestLine.includes('在选中的句子后面补充一句话')) {
    throw new Error('instruction request was not shown on the card');
  }
  const instructionTitle = await instructionElement.$eval(
    '.ai-suggestion-title',
    (node) => node.textContent || ''
  );
  if (!instructionTitle.includes('补充收束')) {
    throw new Error('instruction suggestion title was not shown');
  }
  await shot('15-ai-instruction.png');
  const instructionAccept = await instructionElement.$('.ai-suggestion-accept');
  if (!instructionAccept) throw new Error('instruction accept button not found');
  await instructionAccept.click();
  await page.waitForFunction(
    () =>
      (document.querySelector('.inkstone-editor .vditor-ir > .vditor-reset')?.textContent || '').includes(
        '这是按你的要求补充的一句话。'
      ),
    { timeout: 8000 }
  );
  await page.waitForFunction(
    (title) =>
      !Array.from(document.querySelectorAll('.ai-suggestion-title')).some(
        (node) => (node.textContent || '').includes(title)
      ),
    { timeout: 5000 },
    instructionTitle
  );
  console.log('free-form instruction selection, request, card and acceptance verified');

  // Meta-settings: let the AI generate a complete mode from a description.
  await page.click('button[title="设置"]');
  await page.waitForSelector('.settings-panel', { timeout: 10000 });
  await clickByText('.settings-tab', '模式', true);
  await page.waitForSelector('.mode-chip', { timeout: 10000 });
  await setFieldByLabel('写作类型描述', '游戏评测，面向 Steam 玩家，不剧透。');
  const generatedClick = await clickByText('button', 'AI 生成模式与任务');
  if (!generatedClick) throw new Error('AI generate mode button not found');
  await page.waitForFunction(
    () => Array.from(document.querySelectorAll('.mode-chip')).some((node) => (node.textContent || '').includes('测试写作模式')),
    { timeout: 20000 }
  );
  await page.waitForFunction(
    () => {
      const cards = Array.from(document.querySelectorAll('.task-editor'));
      const names = cards.map((card) =>
        (card.querySelector('.task-editor-title strong')?.textContent || '').trim()
      );
      return names.includes('核对') && names.includes('文笔优化');
    },
    { timeout: 10000 }
  );
  await shot('14-ai-generated-mode.png');
  const modeRequests = await (await fetch(`${mockUrl}/requests`)).json();
  const modeRequest = [...modeRequests]
    .reverse()
    .find((entry) => {
      const system = (entry?.body?.messages || []).find((message) => message.role === 'system');
      return system && system.content.includes('写作模式设计器');
    });
  if (!modeRequest) throw new Error('mode generation did not use the meta prompt');
  const modeUser = modeRequest.body.messages.find((message) => message.role === 'user');
  if (!modeUser?.content.includes('游戏评测')) {
    throw new Error('mode generation did not receive the description');
  }
  console.log('AI meta-settings generated a mode prompt set');

  if (logs.length) {
    console.log('--- browser logs ---');
    console.log(logs.join('\n'));
  } else {
    console.log('no browser errors');
  }
} catch (error) {
  console.error('AI SMOKE FAILED:', error);
  if (logs.length) console.error(logs.join('\n'));
  try {
    await shot('98-ai-failure.png');
  } catch {
    // Ignore screenshot errors.
  }
  process.exitCode = 1;
} finally {
  await browser.close();
  fs.rmSync(userDataDir, { recursive: true, force: true });
}

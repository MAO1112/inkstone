import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const url = process.env.INKSTONE_URL || 'http://127.0.0.1:17581/';
const shotsDir = process.env.INKSTONE_SHOTS || path.join(process.cwd(), 'shots');
fs.mkdirSync(shotsDir, { recursive: true });

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkstone-puppeteer-'));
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

async function clickByText(selector, text) {
  const elements = await page.$$(selector);
  for (const element of elements) {
    const value = await element.evaluate((node) => node.textContent || '');
    if (value.includes(text)) {
      await element.click();
      return true;
    }
  }
  return false;
}

try {
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForSelector('.app', { timeout: 20000 });
  await page.waitForSelector('.inkstone-editor', { timeout: 20000 });
  await page.waitForSelector('.ai-panel', { timeout: 20000 });
  await new Promise((resolve) => setTimeout(resolve, 700));
  await shot('00-start.png');

  // The file sidebar is hidden in the default layout. Open it only to pick a file.
  await page.click('button[title="显示侧边栏"]');
  await page.waitForSelector('.tree-row', { timeout: 20000 });
  if (!(await page.$('.sidebar .ai-composer-input'))) {
    throw new Error('AI instruction composer is not in the left sidebar');
  }
  if (await page.$('.ai-panel .ai-composer-input')) {
    throw new Error('AI instruction composer should not remain in the right panel');
  }
  const clicked = await clickByText('.tree-row', 'welcome.md');
  console.log(`clicked welcome.md: ${clicked}`);
  await page.waitForSelector('.inkstone-editor .vditor-ir > .vditor-reset', { timeout: 20000 });
  await page.waitForFunction(
    () => {
      const el = document.querySelector('.inkstone-editor .vditor-ir > .vditor-reset');
      return !!el && (el.textContent || '').includes('把注意力');
    },
    { timeout: 20000 }
  );
  await page.click('button[title="隐藏侧边栏"]');
  await page.waitForFunction(() => !document.querySelector('.sidebar'), { timeout: 5000 });
  await new Promise((resolve) => setTimeout(resolve, 900));
  await shot('01-editor.png');

  const modeOpened = await clickByText('.topbar-menu-button', '模式：');
  if (!modeOpened) throw new Error('mode menu button not found');
  await page.waitForSelector('.topbar-dropdown', { timeout: 5000 });
  await new Promise((resolve) => setTimeout(resolve, 250));
  await shot('01b-mode-menu.png');
  await page.keyboard.press('Escape');

  await page.click('button[title="设置"]');
  await page.waitForSelector('.settings-panel', { timeout: 10000 });
  await new Promise((resolve) => setTimeout(resolve, 400));
  await shot('02-settings-appearance.png');

  await clickByText('.settings-tab', 'AI');
  await new Promise((resolve) => setTimeout(resolve, 400));
  await shot('03-settings-ai.png');

  await clickByText('.settings-tab', '模式', true);
  await new Promise((resolve) => setTimeout(resolve, 400));
  const roleClicked = await clickByText('.task-add-row--roles .mode-example', '结构编辑');
  if (!roleClicked) throw new Error('role template button not found');
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('.task-editor-title strong')).some(
        (node) => (node.textContent || '').trim() === '结构编辑'
      ),
    { timeout: 5000 }
  );
  await new Promise((resolve) => setTimeout(resolve, 300));
  await shot('03b-settings-modes.png');

  await page.click('button[title="全屏设置"]');
  await page.waitForSelector('.settings-panel.is-fullscreen', { timeout: 5000 });
  await new Promise((resolve) => setTimeout(resolve, 350));
  await shot('03c-settings-fullscreen.png');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.settings-panel.is-fullscreen'), {
    timeout: 5000,
  });

  await page.click('button[title="关闭设置"]');
  await new Promise((resolve) => setTimeout(resolve, 250));

  await page.click('button[title="切换到深色"]');
  await new Promise((resolve) => setTimeout(resolve, 650));
  await shot('04-dark.png');
  await page.click('button[title="切换到浅色"]');
  await new Promise((resolve) => setTimeout(resolve, 500));

  if (logs.length) {
    console.log('--- browser logs ---');
    console.log(logs.join('\n'));
  } else {
    console.log('no browser errors');
  }
} catch (error) {
  console.error('SMOKE FAILED:', error);
  if (logs.length) console.error(logs.join('\n'));
  try {
    await shot('99-failure.png');
  } catch {
    // Ignore failure screenshot errors.
  }
  process.exitCode = 1;
} finally {
  await browser.close();
  fs.rmSync(userDataDir, { recursive: true, force: true });
}

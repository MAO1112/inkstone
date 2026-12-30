import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const debugUrl = process.env.ELECTRON_DEBUG_URL || 'http://127.0.0.1:9223';
const appUrl = process.env.INKSTONE_URL || 'http://127.0.0.1:17580';
const shotsDir = process.env.INKSTONE_SHOTS || path.join(process.cwd(), 'shots');
fs.mkdirSync(shotsDir, { recursive: true });

let browser;
let page;
const logs = [];
try {
  browser = await puppeteer.connect({ browserURL: debugUrl, defaultViewport: null });
  browser.on('disconnected', () => console.log('electron disconnected'));

  const pages = await browser.pages();
  page = pages.find((item) => item.url().startsWith(appUrl)) || pages[0];
  if (!page) throw new Error('no Electron page found');
  console.log('page:', page.url());

  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      logs.push(`[console.${message.type()}] ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => logs.push(`[pageerror] ${error.stack || error.message}`));

  await page.waitForSelector('.app', { timeout: 20000 });
  await page.waitForSelector('.inkstone-editor', { timeout: 20000 });
  await page.waitForSelector('.ai-panel', { timeout: 20000 });
  const desktopFlag = await page.evaluate(() => Boolean(window.inkstone?.isDesktop));
  if (!desktopFlag) throw new Error('window.inkstone desktop bridge is missing');
  console.log('desktop bridge: ok');
  const browserButton = await page.$('button[title="在浏览器中打开"]');
  if (!browserButton) throw new Error('topbar open-in-browser button is missing');
  if (!(await browserButton.isVisible())) {
    throw new Error('topbar open-in-browser button is not visible');
  }
  console.log('topbar browser button: ok');
  await new Promise((resolve) => setTimeout(resolve, 600));
  await page.screenshot({ path: path.join(shotsDir, '08-packaged-start.png'), type: 'png' });
  console.log('saved 08-packaged-start.png');

  await page.click('button[title="显示侧边栏"]');
  await page.waitForSelector('.tree-row', { timeout: 20000 });
  const rows = await page.$$('.tree-row');
  let opened = false;
  for (const row of rows) {
    const text = await row.evaluate((node) => node.textContent || '');
    if (text.includes('欢迎使用 inkstone.md')) {
      await row.click();
      opened = true;
      break;
    }
  }
  if (!opened) throw new Error('welcome file row not found');
  await page.waitForSelector('.inkstone-editor .vditor-ir > .vditor-reset', { timeout: 20000 });
  await page.waitForFunction(
    () => (document.querySelector('.inkstone-editor .vditor-ir > .vditor-reset')?.textContent || '').includes('欢迎使用 inkstone'),
    { timeout: 20000 }
  );
  await page.click('button[title="隐藏侧边栏"]');
  await page.waitForFunction(() => !document.querySelector('.sidebar'), { timeout: 5000 });
  await new Promise((resolve) => setTimeout(resolve, 900));
  await page.screenshot({ path: path.join(shotsDir, '09-packaged-editor.png'), type: 'png' });
  console.log('saved 09-packaged-editor.png');

  await page.click('button[title="设置"]');
  await page.waitForSelector('.settings-panel', { timeout: 10000 });
  await page.click('button[title="全屏设置"]');
  await page.waitForSelector('.settings-panel.is-fullscreen', { timeout: 5000 });
  await new Promise((resolve) => setTimeout(resolve, 350));
  await page.screenshot({
    path: path.join(shotsDir, '09b-packaged-settings-fullscreen.png'),
    type: 'png',
  });
  console.log('saved 09b-packaged-settings-fullscreen.png');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.settings-panel.is-fullscreen'), {
    timeout: 5000,
  });
  await page.click('button[title="关闭设置"]');
  await page.waitForFunction(() => !document.querySelector('.settings-panel'), { timeout: 5000 });

  const beforeMaximized = await page.evaluate(() => window.inkstone.isMaximized());
  console.log('maximized before:', beforeMaximized);
  await page.click('button[title="最大化"]');
  await page.waitForSelector('button[title="还原"]', { timeout: 5000 });
  const maximizedNow = await page.evaluate(() => window.inkstone.isMaximized());
  console.log('maximized after click:', maximizedNow);
  if (!maximizedNow) throw new Error('maximize IPC did not take effect');
  await page.click('button[title="还原"]');
  await page.waitForSelector('button[title="最大化"]', { timeout: 5000 });
  const restoredNow = await page.evaluate(() => window.inkstone.isMaximized());
  console.log('restored:', !restoredNow);
  if (restoredNow) throw new Error('restore IPC did not take effect');

  // A new untitled document must be labelled as unsaved in the status bar.
  await page.keyboard.down('Control');
  await page.keyboard.press('N');
  await page.keyboard.up('Control');
  await page.waitForSelector('.statusbar', { timeout: 5000 });
  await page.waitForFunction(
    () => (document.querySelector('.statusbar')?.textContent || '').includes('未保存'),
    { timeout: 5000 }
  );
  const newTitle = await page.evaluate(
    () => document.querySelector('.topbar-title')?.textContent?.trim() || ''
  );
  console.log('new document title:', newTitle);
  await new Promise((resolve) => setTimeout(resolve, 500));
  await page.screenshot({ path: path.join(shotsDir, '10-packaged-new.png'), type: 'png' });
  console.log('saved 10-packaged-new.png');

  if (logs.length) {
    console.log('--- browser logs ---');
    console.log(logs.join('\n'));
  } else {
    console.log('no browser errors');
  }

  const closed = new Promise((resolve) => {
    browser.once('disconnected', resolve);
    setTimeout(resolve, 5000);
  });
  // The page can disappear before the CDP response arrives, which is the
  // expected result of closing the shell. The disconnected event is the signal.
  await page.evaluate(() => window.inkstone.close()).catch(() => {});
  await closed;
  console.log('close requested');
} catch (error) {
  console.error('PACKAGED SMOKE FAILED:', error);
  if (page) {
    try {
      await page.screenshot({
        path: path.join(shotsDir, '99-packaged-failure.png'),
        type: 'png',
      });
    } catch {
      // The page may already be gone.
    }
    try {
      const title = await page.title();
      console.error('page title at failure:', title);
    } catch {
      // The page may already be gone.
    }
  }
  if (logs.length) console.error(logs.join('\n'));
  process.exitCode = 1;
} finally {
  if (browser) {
    try {
      browser.disconnect();
    } catch {
      // Already disconnected.
    }
  }
}

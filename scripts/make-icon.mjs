import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const svg = fs.readFileSync(path.join(root, 'public', 'favicon.svg'), 'utf8');
fs.mkdirSync(path.join(root, 'build'), { recursive: true });

const browser = await puppeteer.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--no-first-run', '--no-default-browser-check'],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 512, height: 512, deviceScaleFactor: 1 });
  await page.setContent(
    `<!doctype html><html><head><style>
      html,body{margin:0;width:512px;height:512px;background:transparent;overflow:hidden}
      svg{display:block;width:512px;height:512px}
    </style></head><body>${svg}</body></html>`,
    { waitUntil: 'load' }
  );
  await page.screenshot({
    path: path.join(root, 'build', 'icon-512.png'),
    type: 'png',
    omitBackground: true,
    clip: { x: 0, y: 0, width: 512, height: 512 },
  });
  console.log('wrote build/icon-512.png');
} finally {
  await browser.close();
}

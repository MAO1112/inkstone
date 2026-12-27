#!/usr/bin/env node
'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');

const { startInkStoneServer } = require('./server');

function parseArgs(argv) {
  const result = { open: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--open') result.open = true;
    else if (arg === '--help' || arg === '-h') result.help = true;
    else if (arg === '--port') result.port = Number(argv[++i]);
    else if (arg.startsWith('--port=')) result.port = Number(arg.slice('--port='.length));
    else if (arg === '--host') result.host = argv[++i];
    else if (arg.startsWith('--host=')) result.host = arg.slice('--host='.length);
    else if (arg === '--data-dir') result.dataDir = argv[++i];
    else if (arg.startsWith('--data-dir=')) result.dataDir = arg.slice('--data-dir='.length);
    else if (arg === '--workspace') result.workspace = argv[++i];
    else if (arg.startsWith('--workspace=')) result.workspace = arg.slice('--workspace='.length);
    else {
      console.error(`未知参数：${arg}`);
      result.help = true;
    }
  }
  return result;
}

function printHelp() {
  console.log(`inkstone — 本地 Markdown 编辑器

用法：
  node server/cli.js [选项]

选项：
  --port <端口>        监听端口（默认 17580，也可用环境变量 INKSTONE_PORT）
  --host <地址>        监听地址（默认 127.0.0.1）
  --data-dir <目录>    配置与 API Key 存放目录
  --workspace <目录>   默认工作区目录
  --open              启动后用默认浏览器打开
  --help              显示此帮助

浏览器模式：运行本命令后，打开终端输出的地址即可。桌面程序也使用同一个本地服务。`);
}

function openBrowser(url) {
  let command;
  let args;
  if (process.platform === 'win32') {
    command = 'cmd.exe';
    args = ['/c', 'start', '', url];
  } else if (process.platform === 'darwin') {
    command = 'open';
    args = [url];
  } else {
    command = 'xdg-open';
    args = [url];
  }
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
  } catch {
    // The terminal still shows the URL if the browser cannot be launched automatically.
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }
  const port = Number.isInteger(args.port) ? args.port : Number(process.env.INKSTONE_PORT) || undefined;
  const server = await startInkStoneServer({
    appRoot: path.resolve(__dirname, '..'),
    port,
    host: args.host || process.env.INKSTONE_HOST || '127.0.0.1',
    dataDir: args.dataDir,
    defaultWorkspace: args.workspace,
    isDesktop: false,
  });

  console.log('');
  console.log('  inkstone');
  console.log(`  浏览器界面  ${server.url}/`);
  console.log(`  工作区      ${server.state.settings.workspace.path}`);
  console.log(`  配置文件    ${path.join(server.dataDir, 'config.json')}`);
  console.log('');
  console.log('  按 Ctrl+C 退出。');
  console.log('');

  if (args.open) openBrowser(`${server.url}/`);

  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    try {
      await server.close();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error('[inkstone] 启动失败：', error && error.message ? error.message : error);
  process.exitCode = 1;
});

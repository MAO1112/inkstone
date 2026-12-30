'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = fs.promises;
const http = require('node:http');
const path = require('node:path');

const pkg = require('../package.json');
const {
  loadState,
  saveState,
  sanitizeSettings,
  prepareWorkspace,
  getApiKey,
  getApiKeyStatus,
  clientSettings,
} = require('./config');
const files = require('./files');
const ai = require('./ai');

const DEFAULT_PORT = 17580;
const BODY_LIMIT = 24 * 1024 * 1024;
const { FileError } = files;
const { AiError } = ai;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

class HttpError extends Error {
  constructor(message, status = 400, code = 'bad_request') {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

function isInside(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function readBody(req, limit = BODY_LIMIT) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) {
        fail(new HttpError('请求内容过大', 413, 'payload_too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on('error', fail);
    req.on('aborted', () => fail(new HttpError('请求已取消', 499, 'request_aborted')));
  });
}

async function readJson(req) {
  const buffer = await readBody(req);
  if (!buffer.length) return {};
  try {
    const value = JSON.parse(buffer.toString('utf8'));
    return value && typeof value === 'object' ? value : {};
  } catch {
    throw new HttpError('请求体不是有效的 JSON', 400, 'invalid_json');
  }
}

function sendJson(res, status, value) {
  const body = Buffer.from(JSON.stringify(value), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  const body = Buffer.from(String(text), 'utf8');
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

async function statSafe(filePath) {
  try {
    return await fsp.stat(filePath);
  } catch {
    return null;
  }
}

function buildErrorResponse(error, res) {
  if (res.writableEnded || res.destroyed) return;
  if (res.headersSent) {
    if (!res.writableEnded) res.end();
    return;
  }
  const status = Number.isInteger(error.status) ? error.status : 500;
  const code = error.code || 'internal_error';
  const message =
    status >= 500 && !(error instanceof FileError) && !(error instanceof AiError) && !(error instanceof HttpError)
      ? '本地服务出现内部错误，请查看终端日志'
      : error.message || '请求失败';
  if (status >= 500 && !(error instanceof FileError) && !(error instanceof AiError) && !(error instanceof HttpError)) {
    console.error('[inkstone]', error);
  }
  sendJson(res, status, { error: { code, message } });
}

function effectiveAi(settingsAi) {
  const source = settingsAi && typeof settingsAi === 'object' ? settingsAi : {};
  const modes = Array.isArray(source.modes) ? source.modes : [];
  const mode = modes.find((item) => item.id === source.activeModeId) || modes[0];
  if (!mode) return source;
  const completion = mode.completion && typeof mode.completion === 'object' ? mode.completion : {};
  return {
    ...source,
    systemPrompt: completion.systemPrompt ?? source.systemPrompt,
    userTemplate: completion.userTemplate ?? source.userTemplate,
    instruction: completion.instruction ?? source.instruction,
    reviewPrompt: mode.reviewPrompt ?? source.reviewPrompt,
    researchPrompt: mode.researchPrompt ?? source.researchPrompt,
  };
}

function authAllowed(req, token, runtimePort, allowedOrigins) {
  const provided = req.headers['x-inkstone-token'];
  if (typeof provided !== 'string' || provided.length !== token.length || !crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(token))) {
    return false;
  }
  const origin = req.headers.origin;
  if (!origin) return true;
  return (
    origin === `http://127.0.0.1:${runtimePort}` ||
    origin === `http://localhost:${runtimePort}` ||
    allowedOrigins.has(origin)
  );
}

async function startInkStoneServer(options = {}) {
  const appRoot = path.resolve(options.appRoot || path.join(__dirname, '..'));
  const distDir = path.resolve(options.distDir || path.join(appRoot, 'dist'));
  const host = options.host || '127.0.0.1';
  const requestedPort = Number.isInteger(options.port) ? options.port : DEFAULT_PORT;
  const dialogs = options.dialogs && typeof options.dialogs === 'object' ? options.dialogs : {};
  const state = loadState({
    dataDir: options.dataDir,
    defaultWorkspace: options.defaultWorkspace,
  });
  const allowedOrigins = new Set(
    [
      ...(Array.isArray(options.allowedOrigins) ? options.allowedOrigins : []),
      ...String(options.allowedOriginsEnv ?? process.env.INKSTONE_ALLOWED_ORIGINS ?? '').split(','),
    ]
      .map((origin) => String(origin).trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );
  const token = crypto.randomBytes(24).toString('hex');
  let runtimePort = requestedPort;

  const meta = () => ({
    version: pkg.version,
    appName: pkg.productName || pkg.name,
    platform: process.platform,
    electronVersion: process.versions.electron || null,
    isDesktopServer: Boolean(options.isDesktop),
    canUseNativeDialogs: Boolean(
      typeof dialogs.openFile === 'function' &&
        typeof dialogs.saveFile === 'function' &&
        typeof dialogs.openFolder === 'function'
    ),
    apiKey: getApiKeyStatus(state),
    serverUrl: `http://${host}:${runtimePort}`,
    configPath: state.configPath,
  });

  const bootstrapPayload = () => ({
    settings: clientSettings(state),
    meta: meta(),
  });

  function hasNativeDialogs() {
    return (
      typeof dialogs.openFile === 'function' &&
      typeof dialogs.saveFile === 'function' &&
      typeof dialogs.openFolder === 'function'
    );
  }

  async function handleApi(req, res, url) {
    if (!authAllowed(req, token, runtimePort, allowedOrigins)) {
      throw new HttpError('Unauthorized', 401, 'unauthorized');
    }

    const pathname = url.pathname;
    const method = req.method || 'GET';

    if (method === 'GET' && pathname === '/api/bootstrap') {
      sendJson(res, 200, bootstrapPayload());
      return;
    }

    if (method === 'PUT' && pathname === '/api/settings') {
      const body = await readJson(req);
      const previousWorkspace = state.settings.workspace.path;
      const next = sanitizeSettings(body.settings, state.settings);
      if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
        state.deepseekApiKey = body.apiKey.trim();
      }
      if (body.clearApiKey === true) {
        state.deepseekApiKey = '';
      }
      state.settings = next;
      if (state.settings.workspace.path !== previousWorkspace) {
        prepareWorkspace(state.settings, state.defaultWorkspace);
      }
      saveState(state);
      sendJson(res, 200, bootstrapPayload());
      return;
    }

    if (method === 'GET' && pathname === '/api/workspace/tree') {
      const tree = await files.listWorkspaceTree(state.settings.workspace.path);
      sendJson(res, 200, tree);
      return;
    }

    if (method === 'POST' && pathname === '/api/workspace/open') {
      const body = await readJson(req);
      let target = typeof body.path === 'string' ? body.path.trim() : '';
      if (!target) {
        if (typeof dialogs.openFolder === 'function') {
          const picked = await dialogs.openFolder({ defaultPath: state.settings.workspace.path });
          if (!picked) {
            sendJson(res, 200, { canceled: true });
            return;
          }
          target = picked;
        } else {
          throw new HttpError('浏览器模式请填写文件夹路径，或使用桌面程序选择文件夹', 400, 'missing_folder_path');
        }
      }
      const resolved = path.isAbsolute(target)
        ? path.resolve(target)
        : path.resolve(state.settings.workspace.path, target);
      let stat;
      try {
        stat = await fsp.stat(resolved);
      } catch {
        throw new HttpError('文件夹不存在', 404, 'folder_not_found');
      }
      if (!stat.isDirectory()) {
        throw new HttpError('这个路径不是文件夹', 400, 'not_a_directory');
      }
      state.settings.workspace.path = resolved;
      saveState(state);
      const tree = await files.listWorkspaceTree(resolved);
      sendJson(res, 200, { canceled: false, settings: clientSettings(state), tree, meta: meta() });
      return;
    }

    if (method === 'POST' && pathname === '/api/dialog/open') {
      if (typeof dialogs.openFile !== 'function') {
        throw new HttpError('浏览器模式下不能调用系统文件对话框', 501, 'native_dialog_unavailable');
      }
      const body = await readJson(req);
      const picked = await dialogs.openFile({
        title: typeof body.title === 'string' ? body.title : '打开文件',
        defaultPath: typeof body.defaultPath === 'string' ? body.defaultPath : state.settings.workspace.path,
      });
      sendJson(res, 200, picked ? { canceled: false, path: picked } : { canceled: true });
      return;
    }

    if (method === 'POST' && pathname === '/api/dialog/save') {
      if (typeof dialogs.saveFile !== 'function') {
        throw new HttpError('浏览器模式下不能调用系统文件对话框', 501, 'native_dialog_unavailable');
      }
      const body = await readJson(req);
      const picked = await dialogs.saveFile({
        title: typeof body.title === 'string' ? body.title : '保存文件',
        defaultPath:
          typeof body.defaultPath === 'string'
            ? body.defaultPath
            : path.join(state.settings.workspace.path, '未命名.md'),
      });
      sendJson(res, 200, picked ? { canceled: false, path: picked } : { canceled: true });
      return;
    }

    if (method === 'GET' && pathname === '/api/file') {
      const target = url.searchParams.get('path');
      const filePath = files.resolveFilePath(state.settings.workspace.path, target);
      const result = await files.readTextFile(filePath);
      sendJson(res, 200, result);
      return;
    }

    if (method === 'PUT' && pathname === '/api/file') {
      const body = await readJson(req);
      const filePath = files.resolveFilePath(state.settings.workspace.path, body.path);
      const result = await files.writeTextFile(filePath, typeof body.content === 'string' ? body.content : '');
      sendJson(res, 200, result);
      return;
    }

    if (method === 'POST' && pathname === '/api/file/new') {
      const body = await readJson(req);
      const result = await files.createFile(
        state.settings.workspace.path,
        body.path,
        typeof body.content === 'string' ? body.content : ''
      );
      sendJson(res, 200, result);
      return;
    }

    if (method === 'POST' && pathname === '/api/file/rename') {
      const body = await readJson(req);
      const result = await files.renameFile(state.settings.workspace.path, body.path, body.newPath);
      sendJson(res, 200, result);
      return;
    }

    if (method === 'DELETE' && pathname === '/api/file') {
      const target = url.searchParams.get('path');
      const result = await files.deleteFile(state.settings.workspace.path, target);
      sendJson(res, 200, result);
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/complete') {
      const body = await readJson(req);
      const controller = new AbortController();
      const onClose = () => {
        if (!res.writableEnded) controller.abort();
      };
      res.on('close', onClose);
      try {
        const result = await ai.complete({
          ai: effectiveAi(state.settings.ai),
          apiKey: getApiKey(state),
          context: {
            before: typeof body.before === 'string' ? body.before : '',
            after: typeof body.after === 'string' ? body.after : '',
            title: typeof body.title === 'string' ? body.title : '',
            selection: typeof body.selection === 'string' ? body.selection : '',
          },
          signal: controller.signal,
        });
        sendJson(res, 200, result);
      } finally {
        res.removeListener('close', onClose);
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/review') {
      const body = await readJson(req);
      const controller = new AbortController();
      const onClose = () => {
        if (!res.writableEnded) controller.abort();
      };
      res.on('close', onClose);
      try {
        const result = await ai.reviewText({
          ai: effectiveAi(state.settings.ai),
          apiKey: getApiKey(state),
          document: typeof body.content === 'string' ? body.content : '',
          title: typeof body.title === 'string' ? body.title : '',
          signal: controller.signal,
        });
        sendJson(res, 200, result);
      } finally {
        res.removeListener('close', onClose);
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/research') {
      const body = await readJson(req);
      const controller = new AbortController();
      const onClose = () => {
        if (!res.writableEnded) controller.abort();
      };
      res.on('close', onClose);
      try {
        const result = await ai.researchText({
          ai: effectiveAi(state.settings.ai),
          apiKey: getApiKey(state),
          document: typeof body.content === 'string' ? body.content : '',
          title: typeof body.title === 'string' ? body.title : '',
          signal: controller.signal,
        });
        sendJson(res, 200, result);
      } finally {
        res.removeListener('close', onClose);
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/task') {
      const body = await readJson(req);
      const taskId = typeof body.taskId === 'string' ? body.taskId : '';
      const settingsAi = state.settings.ai;
      const modes = Array.isArray(settingsAi.modes) ? settingsAi.modes : [];
      const mode = modes.find((item) => item.id === settingsAi.activeModeId) || modes[0];
      const task =
        mode && Array.isArray(mode.tasks)
          ? mode.tasks.find((item) => item.id === taskId && item.enabled)
          : null;
      if (!mode || !task) {
        throw new HttpError('当前写作模式没有这个 AI 任务', 404, 'task_not_found');
      }
      const controller = new AbortController();
      const onClose = () => {
        if (!res.writableEnded) controller.abort();
      };
      res.on('close', onClose);
      try {
        const result = await ai.runTask({
          ai: effectiveAi(settingsAi),
          task,
          modeName: mode.name,
          modeDescription: mode.description,
          apiKey: getApiKey(state),
          document: typeof body.content === 'string' ? body.content : '',
          title: typeof body.title === 'string' ? body.title : '',
          signal: controller.signal,
        });
        sendJson(res, 200, result);
      } finally {
        res.removeListener('close', onClose);
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/instruction') {
      const body = await readJson(req);
      const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : '';
      if (!instruction) {
        throw new HttpError('请先输入你的要求', 400, 'missing_instruction');
      }
      if (typeof body.content !== 'string' || !body.content.trim()) {
        throw new HttpError('先写一点正文，再让 AI 补充或修改', 400, 'empty_document');
      }
      const instructionId =
        typeof body.instructionId === 'string' &&
        /^instruction-[A-Za-z0-9_-]{1,120}$/.test(body.instructionId)
          ? body.instructionId
          : `instruction-${Date.now()}`;
      const settingsAi = state.settings.ai;
      const modes = Array.isArray(settingsAi.modes) ? settingsAi.modes : [];
      const mode = modes.find((item) => item.id === settingsAi.activeModeId) || modes[0];
      const task = {
        id: instructionId,
        name: '自由指令',
        description: instruction.slice(0, 240),
        prompt: ai.buildInstructionPrompt({
          instruction,
          selection: typeof body.selection === 'string' ? body.selection : '',
          before: typeof body.before === 'string' ? body.before : '',
          after: typeof body.after === 'string' ? body.after : '',
        }),
        enabled: true,
        auto: false,
        webSearch: Boolean(body.webSearch),
        apply: true,
      };
      const controller = new AbortController();
      const onClose = () => {
        if (!res.writableEnded) controller.abort();
      };
      res.on('close', onClose);
      try {
        const result = await ai.runTask({
          ai: effectiveAi(settingsAi),
          task,
          modeName: mode ? mode.name : '',
          modeDescription: mode ? mode.description : '',
          apiKey: getApiKey(state),
          document: body.content,
          title: typeof body.title === 'string' ? body.title : '',
          signal: controller.signal,
        });
        sendJson(res, 200, result);
      } finally {
        res.removeListener('close', onClose);
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/generate-mode') {
      const body = await readJson(req);
      const description = typeof body.description === 'string' ? body.description.trim() : '';
      if (!description) {
        throw new HttpError('请先描述要写的文本类型', 400, 'missing_description');
      }
      const controller = new AbortController();
      const onClose = () => {
        if (!res.writableEnded) controller.abort();
      };
      res.on('close', onClose);
      try {
        const result = await ai.generateMode({
          ai: state.settings.ai,
          apiKey: getApiKey(state),
          description,
          signal: controller.signal,
        });
        sendJson(res, 200, result);
      } finally {
        res.removeListener('close', onClose);
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/test') {
      const result = await ai.testConnection({
        ai: effectiveAi(state.settings.ai),
        apiKey: getApiKey(state),
      });
      sendJson(res, 200, result);
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/preview') {
      const body = await readJson(req);
      const context = {
        before: typeof body.before === 'string' ? body.before : '',
        after: typeof body.after === 'string' ? body.after : '',
        title: typeof body.title === 'string' ? body.title : '',
        selection: typeof body.selection === 'string' ? body.selection : '',
      };
      if (state.settings.ai.completionMode === 'fim') {
        const truncated = ai.contextForAi(state.settings.ai, context);
        sendJson(res, 200, { mode: 'fim', prompt: truncated.before, suffix: truncated.after });
      } else {
        const rendered = ai.buildChatMessages(effectiveAi(state.settings.ai), context);
        sendJson(res, 200, { mode: 'chat', messages: rendered.messages, truncated: rendered.truncated });
      }
      return;
    }

    throw new HttpError('Not found', 404, 'not_found');
  }

  async function serveStatic(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendText(res, 405, 'Method Not Allowed');
      return;
    }
    let decoded;
    try {
      decoded = decodeURIComponent(url.pathname);
    } catch {
      sendText(res, 400, 'Bad Request');
      return;
    }
    const safeRelative = path.normalize(decoded).replace(/^([/\\])+/, '');
    const candidate = path.resolve(distDir, safeRelative);
    if (!isInside(distDir, candidate)) {
      sendText(res, 403, 'Forbidden');
      return;
    }

    let filePath = candidate;
    let stat = await statSafe(filePath);
    if (!stat || stat.isDirectory()) {
      if (path.extname(decoded)) {
        sendText(res, 404, 'Not Found');
        return;
      }
      filePath = path.join(distDir, 'index.html');
      stat = await statSafe(filePath);
    }
    if (!stat || !stat.isFile()) {
      sendText(res, 500, '界面尚未构建，请先在项目目录运行 pnpm build。');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'X-Content-Type-Options': 'nosniff',
    };

    if (path.basename(filePath) === 'index.html') {
      headers['Cache-Control'] = 'no-store';
      try {
        let html = await fsp.readFile(filePath, 'utf8');
        html = html.replaceAll('__INKSTONE_TOKEN__', token);
        const body = Buffer.from(html, 'utf8');
        headers['Content-Length'] = body.length;
        res.writeHead(200, headers);
        if (req.method === 'HEAD') res.end();
        else res.end(body);
      } catch {
        sendText(res, 500, '无法读取界面文件');
      }
      return;
    }

    headers['Cache-Control'] = pathnameStartsWith(decoded, '/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=86400';
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) sendText(res, 500, '读取静态资源失败');
      else res.destroy();
    });
    stream.pipe(res);
  }

  function pathnameStartsWith(pathname, prefix) {
    return pathname.startsWith(prefix);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${host}:${runtimePort}`);
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else {
        await serveStatic(req, res, url);
      }
    } catch (error) {
      buildErrorResponse(error, res);
    }
  });

  async function listenOnPort(port) {
    await new Promise((resolve, reject) => {
      const onError = (error) => {
        server.removeListener('listening', onListening);
        reject(error);
      };
      const onListening = () => {
        server.removeListener('error', onError);
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, host);
    });
  }

  let lastError = null;
  if (requestedPort === 0) {
    await listenOnPort(0);
  } else {
    const attempts = 12;
    for (let i = 0; i < attempts; i += 1) {
      try {
        await listenOnPort(requestedPort + i);
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        if (!error || error.code !== 'EADDRINUSE') throw error;
      }
    }
    if (lastError) {
      await listenOnPort(0);
    }
  }

  const address = server.address();
  runtimePort = typeof address === 'object' && address ? address.port : requestedPort;
  const url = `http://${host}:${runtimePort}`;

  return {
    url,
    port: runtimePort,
    token,
    server,
    state,
    distDir,
    dataDir: state.dataDir,
    hasNativeDialogs: hasNativeDialogs(),
    async close() {
      await new Promise((resolve) => {
        server.close(() => resolve());
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }
      });
    },
  };
}

module.exports = {
  startInkStoneServer,
  HttpError,
};

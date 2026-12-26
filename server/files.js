'use strict';

const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');

const TEXT_EXTENSIONS = new Set([
  '.md', '.markdown', '.mdown', '.mkd', '.mdx', '.mdwn', '.mdtxt', '.mdtext',
  '.txt', '.text', '.rst', '.adoc', '.org', '.tex',
  '.json', '.jsonc', '.yaml', '.yml', '.toml', '.ini', '.conf', '.env',
  '.csv', '.tsv', '.log', '.xml', '.html', '.htm', '.css', '.scss', '.less',
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.vue', '.svelte',
  '.py', '.rb', '.go', '.rs', '.java', '.kt', '.c', '.h', '.cpp', '.hpp',
  '.cs', '.php', '.sh', '.bash', '.zsh', '.ps1', '.bat', '.cmd', '.sql',
  '.graphql', '.gql', '.lua', '.r', '.swift', '.dart',
]);

const IGNORED_DIRS = new Set([
  '.git', '.svn', '.hg', 'node_modules', '.cache', '.next', '.nuxt',
  'dist', 'build', 'release', '.idea', '.vscode',
]);

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TREE_ENTRIES = 6000;
const MAX_TREE_DEPTH = 8;

class FileError extends Error {
  constructor(message, status = 400, code = 'file_error') {
    super(message);
    this.name = 'FileError';
    this.status = status;
    this.code = code;
  }
}

function isTextFileName(name) {
  return TEXT_EXTENSIONS.has(path.extname(name).toLowerCase());
}

function isInside(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function resolveFilePath(workspace, input) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new FileError('缺少文件路径', 400, 'missing_path');
  }
  const raw = input.trim();
  const resolved = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(workspace, raw);
  if (!path.isAbsolute(raw) && !isInside(workspace, resolved)) {
    throw new FileError('相对路径不能离开当前工作区', 400, 'path_outside_workspace');
  }
  return resolved;
}

function toRelative(workspace, absolute) {
  return path.relative(workspace, absolute).split(path.sep).join('/');
}

function metadata(filePath, stat) {
  return {
    path: filePath,
    name: path.basename(filePath),
    size: stat.size,
    mtime: stat.mtimeMs,
  };
}

function mapFsError(error) {
  if (error instanceof FileError) return error;
  if (error && error.code === 'ENOENT') {
    return new FileError('文件或目录不存在', 404, 'not_found');
  }
  if (error && (error.code === 'EACCES' || error.code === 'EPERM')) {
    return new FileError('没有权限访问该路径', 403, 'permission_denied');
  }
  if (error && error.code === 'EISDIR') {
    return new FileError('这是一个目录，不是文件', 400, 'is_directory');
  }
  if (error && error.code === 'ENOTDIR') {
    return new FileError('路径中的某一部分不是目录', 400, 'not_directory');
  }
  if (error && error.code === 'EEXIST') {
    return new FileError('目标文件已存在', 409, 'already_exists');
  }
  return new FileError(error && error.message ? error.message : '文件操作失败', 500, 'fs_error');
}

function decodeBuffer(buffer) {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.subarray(2).toString('utf16le');
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const body = Buffer.from(buffer.subarray(2));
    if (body.length % 2 === 0) body.swap16();
    return body.toString('utf16le');
  }
  if (buffer.subarray(0, 8192).includes(0)) {
    throw new FileError('这个文件看起来不是文本（包含二进制内容）', 415, 'not_text');
  }
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString('utf8');
  }
  return buffer.toString('utf8');
}

async function readTextFile(filePath) {
  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) throw new FileError('这是一个目录，不能作为文件打开', 400, 'is_directory');
    if (stat.size > MAX_FILE_BYTES) {
      throw new FileError('文件超过 10 MB，暂时无法在编辑器中打开', 413, 'file_too_large');
    }
    const buffer = await fsp.readFile(filePath);
    const content = decodeBuffer(buffer);
    return { ...metadata(filePath, stat), content };
  } catch (error) {
    throw mapFsError(error);
  }
}

async function writeTextFile(filePath, content, options = {}) {
  if (typeof content !== 'string') {
    throw new FileError('文件内容必须是文本', 400, 'invalid_content');
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES) {
    throw new FileError('内容超过 10 MB，暂时无法保存', 413, 'file_too_large');
  }
  try {
    await fsp.mkdir(path.dirname(filePath), { recursive: true });
    if (options.createOnly) {
      await fsp.writeFile(filePath, content, { encoding: 'utf8', flag: 'wx' });
    } else {
      await fsp.writeFile(filePath, content, { encoding: 'utf8', flag: 'w' });
    }
    const stat = await fsp.stat(filePath);
    return metadata(filePath, stat);
  } catch (error) {
    throw mapFsError(error);
  }
}

async function createFile(workspace, input, content = '') {
  const filePath = resolveFilePath(workspace, input);
  return writeTextFile(filePath, typeof content === 'string' ? content : '', { createOnly: true });
}

async function renameFile(workspace, input, nextInput) {
  const from = resolveFilePath(workspace, input);
  const to = resolveFilePath(workspace, nextInput);
  if (from === to) {
    const stat = await fsp.stat(from);
    return metadata(from, stat);
  }
  try {
    await fsp.stat(from);
    try {
      await fsp.lstat(to);
      throw new FileError('目标路径已存在', 409, 'already_exists');
    } catch (error) {
      if (!error || error.code !== 'ENOENT') throw error;
    }
    await fsp.mkdir(path.dirname(to), { recursive: true });
    await fsp.rename(from, to);
    const stat = await fsp.stat(to);
    return metadata(to, stat);
  } catch (error) {
    throw mapFsError(error);
  }
}

async function deleteFile(workspace, input) {
  const filePath = resolveFilePath(workspace, input);
  try {
    const stat = await fsp.lstat(filePath);
    if (stat.isDirectory()) {
      throw new FileError('只能删除文件；目录请先在资源管理器中处理', 400, 'is_directory');
    }
    await fsp.unlink(filePath);
    return { path: filePath };
  } catch (error) {
    throw mapFsError(error);
  }
}

function sortNodes(a, b) {
  if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
  return a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' });
}

function buildNode(workspace, dir, entry, relative) {
  const absolute = path.join(dir, entry.name);
  const node = {
    name: entry.name,
    type: entry.isDirectory() ? 'dir' : 'file',
    path: absolute,
    relativePath: relative,
  };
  return node;
}

async function listWorkspaceTree(workspace) {
  const root = path.resolve(workspace);
  let rootStat;
  try {
    rootStat = await fsp.stat(root);
  } catch (error) {
    throw mapFsError(error);
  }
  if (!rootStat.isDirectory()) {
    throw new FileError('当前工作区不是文件夹', 400, 'not_directory');
  }

  const counter = { count: 0, truncated: false };

  async function walk(dir, depth) {
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return [];
    }
    const nodes = [];
    for (const entry of entries) {
      if (counter.count >= MAX_TREE_ENTRIES) {
        counter.truncated = true;
        break;
      }
      if (!entry.name || entry.name.startsWith('.')) continue;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        if (depth >= MAX_TREE_DEPTH) {
          counter.truncated = true;
          continue;
        }
        const absolute = path.join(dir, entry.name);
        const relative = toRelative(root, absolute);
        const node = buildNode(root, dir, entry, relative);
        counter.count += 1;
        node.children = await walk(absolute, depth + 1);
        nodes.push(node);
      } else if (entry.isFile()) {
        if (!isTextFileName(entry.name)) continue;
        const absolute = path.join(dir, entry.name);
        const relative = toRelative(root, absolute);
        nodes.push(buildNode(root, dir, entry, relative));
        counter.count += 1;
      }
    }
    nodes.sort(sortNodes);
    return nodes;
  }

  const tree = await walk(root, 0);
  return {
    path: root,
    name: path.basename(root) || root,
    tree,
    truncated: counter.truncated,
  };
}

module.exports = {
  FileError,
  TEXT_EXTENSIONS,
  isTextFileName,
  resolveFilePath,
  readTextFile,
  writeTextFile,
  createFile,
  renameFile,
  deleteFile,
  listWorkspaceTree,
  mapFsError,
};

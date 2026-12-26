import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const files = require('../server/files.js');

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkstore-files-test-'));
  fs.mkdirSync(path.join(root, 'notes', 'sub'), { recursive: true });
  fs.mkdirSync(path.join(root, 'notes', 'node_modules'), { recursive: true });
  fs.mkdirSync(path.join(root, 'notes', '.hidden'), { recursive: true });
  fs.writeFileSync(path.join(root, 'notes', 'a.md'), '# a\n', 'utf8');
  fs.writeFileSync(path.join(root, 'notes', 'b.txt'), 'b\n', 'utf8');
  fs.writeFileSync(path.join(root, 'notes', 'sub', 'c.md'), 'c\n', 'utf8');
  fs.writeFileSync(path.join(root, 'notes', 'image.png'), Buffer.from([0, 1, 2, 3, 255]));
  fs.writeFileSync(path.join(root, 'notes', 'node_modules', 'hidden.md'), 'hidden\n', 'utf8');
  fs.writeFileSync(path.join(root, 'notes', '.hidden', 'secret.md'), 'secret\n', 'utf8');
  return root;
}

function flatten(nodes, output = []) {
  for (const node of nodes) {
    output.push(node);
    if (node.children) flatten(node.children, output);
  }
  return output;
}

test('workspace tree shows text files and hides binary, hidden and node_modules', async () => {
  const root = makeWorkspace();
  try {
    const result = await files.listWorkspaceTree(root);
    const flat = flatten(result.tree);
    const names = flat.map((node) => node.name);
    assert.ok(names.includes('a.md'));
    assert.ok(names.includes('b.txt'));
    assert.ok(names.includes('c.md'));
    assert.ok(!names.includes('image.png'));
    assert.ok(!names.includes('hidden.md'));
    assert.ok(!names.includes('secret.md'));
    assert.equal(result.truncated, false);
    assert.ok(flat.some((node) => node.type === 'file' && node.relativePath === 'notes/a.md'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('create, read, write, rename and delete local files', async () => {
  const root = makeWorkspace();
  try {
    const created = await files.createFile(root, 'notes/new.md', 'initial');
    assert.equal(created.name, 'new.md');
    const read = await files.readTextFile(created.path);
    assert.equal(read.content, 'initial');

    await files.writeTextFile(created.path, 'changed');
    assert.equal((await files.readTextFile(created.path)).content, 'changed');

    const renamed = await files.renameFile(root, 'notes/new.md', 'notes/renamed.md');
    assert.equal(renamed.name, 'renamed.md');
    assert.equal(fs.existsSync(created.path), false);

    await files.deleteFile(root, renamed.path);
    assert.equal(fs.existsSync(renamed.path), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('createFile refuses to overwrite an existing file', async () => {
  const root = makeWorkspace();
  try {
    await assert.rejects(
      () => files.createFile(root, 'notes/a.md', 'overwrite attempt'),
      (error) => error.status === 409 && error.code === 'already_exists'
    );
    assert.equal((await files.readTextFile(path.join(root, 'notes', 'a.md'))).content, '# a\n');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('relative paths cannot escape the workspace', async () => {
  const root = makeWorkspace();
  try {
    assert.throws(
      () => files.resolveFilePath(root, '../outside.md'),
      (error) => error.status === 400 && error.code === 'path_outside_workspace'
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('binary files are rejected as text', async () => {
  const root = makeWorkspace();
  try {
    await assert.rejects(
      () => files.readTextFile(path.join(root, 'notes', 'image.png')),
      (error) => error.status === 415 && error.code === 'not_text'
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('UTF-8 BOM is removed when reading', async () => {
  const root = makeWorkspace();
  try {
    const file = path.join(root, 'notes', 'bom.md');
    fs.writeFileSync(file, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('hello', 'utf8')]));
    const read = await files.readTextFile(file);
    assert.equal(read.content, 'hello');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

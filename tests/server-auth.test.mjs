import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { startInkStoneServer } = require('../server/server.js');

test('API accepts the configured public origin and still rejects unknown origins and missing tokens', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkstone-auth-test-'));
  let server;
  try {
    server = await startInkStoneServer({
      appRoot: path.resolve(import.meta.dirname, '..'),
      dataDir: path.join(root, 'data'),
      defaultWorkspace: path.join(root, 'workspace'),
      port: 0,
      allowedOrigins: ['https://ink.shaomai.work'],
      allowedOriginsEnv: '',
    });
    const url = `${server.url}/api/bootstrap`;
    const token = server.token;

    let response = await fetch(url, {
      headers: { 'x-inkstone-token': token, origin: 'https://ink.shaomai.work' },
    });
    assert.equal(response.status, 200);
    assert.ok((await response.json()).settings);

    response = await fetch(url, {
      headers: {
        'x-inkstone-token': token,
        origin: `http://127.0.0.1:${server.port}`,
      },
    });
    assert.equal(response.status, 200);

    response = await fetch(url, {
      headers: { 'x-inkstone-token': token, origin: 'https://evil.example' },
    });
    assert.equal(response.status, 401);

    response = await fetch(url, { headers: { origin: 'https://ink.shaomai.work' } });
    assert.equal(response.status, 401);
  } finally {
    if (server) await server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

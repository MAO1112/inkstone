import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const platform = 'win32';
const arch = 'x64';

function runNode(relativePath, args = []) {
  const result = spawnSync(process.execPath, [path.join(root, relativePath), ...args], {
    cwd: root,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function findElectronZip(version) {
  const fileName = `electron-v${version}-${platform}-${arch}.zip`;
  const candidates = [
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'electron', 'Cache') : null,
    process.env.APPDATA ? path.join(process.env.APPDATA, 'electron', 'Cache') : null,
    path.join(os.homedir(), '.cache', 'electron'),
    path.join(os.homedir(), 'AppData', 'Local', 'electron', 'Cache'),
  ].filter(Boolean);

  for (const base of candidates) {
    if (!fs.existsSync(base)) continue;
    const stack = [base];
    while (stack.length) {
      const current = stack.pop();
      let entries;
      try {
        entries = fs.readdirSync(current, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        const full = path.join(current, entry.name);
        if (entry.isFile() && entry.name === fileName) {
          return { zipDir: current, zipPath: full };
        }
        if (entry.isDirectory()) stack.push(full);
      }
    }
  }
  return null;
}

const projectPackage = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const electronPackage = JSON.parse(
  fs.readFileSync(path.join(root, 'node_modules', 'electron', 'package.json'), 'utf8')
);
const electronZip = findElectronZip(electronPackage.version);

runNode('scripts/sync-vditor.mjs');
runNode('node_modules/vite/bin/vite.js', ['build']);

// Package from a small staging directory instead of the pnpm project tree.
// This keeps the app.asar lean and avoids dependency pruners that cannot read
// pnpm's symlinked node_modules layout.
const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkstone-stage-'));
try {
  for (const folder of ['dist', 'electron', 'server', 'build']) {
    fs.cpSync(path.join(root, folder), path.join(stageDir, folder), { recursive: true });
  }
  fs.writeFileSync(
    path.join(stageDir, 'package.json'),
    JSON.stringify(
      {
        name: projectPackage.name,
        productName: projectPackage.productName || projectPackage.name,
        version: projectPackage.version,
        description: projectPackage.description,
        license: projectPackage.license,
        main: projectPackage.main,
      },
      null,
      2
    ),
    'utf8'
  );

  const outputDir = process.env.INKSTONE_RELEASE_DIR
    ? path.resolve(process.env.INKSTONE_RELEASE_DIR)
    : path.join(root, 'release');
  const options = {
    dir: stageDir,
    name: 'inkstone',
    executableName: 'inkstone',
    platform,
    arch,
    out: outputDir,
    overwrite: true,
    asar: true,
    prune: false,
    icon: path.join(stageDir, 'build', 'icon.ico'),
    appVersion: projectPackage.version,
    appCopyright: `Copyright © 2026 ${projectPackage.name}`,
    electronVersion: electronPackage.version,
    win32metadata: {
      CompanyName: 'inkstone',
      FileDescription: 'inkstone',
      ProductName: 'inkstone',
      InternalName: 'inkstone',
      OriginalFilename: 'inkstone.exe',
    },
  };

  if (electronZip) {
    console.log(`Using cached Electron zip: ${electronZip.zipPath}`);
    options.electronZipDir = electronZip.zipDir;
  } else {
    console.log('Cached Electron zip not found; packager will use the configured mirror.');
    options.download = {
      mirrorOptions: {
        mirror: process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/',
      },
    };
  }

  const appPaths = await packager(options);
  console.log('Packaged:');
  for (const appPath of appPaths) {
    console.log(`  ${appPath}`);
    const executable = path.join(appPath, 'inkstone.exe');
    console.log(`  exe: ${fs.existsSync(executable) ? executable : '(not found)'}`);
  }
} finally {
  fs.rmSync(stageDir, { recursive: true, force: true });
}

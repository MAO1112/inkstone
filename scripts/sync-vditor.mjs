import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vditorRoot = path.join(root, 'node_modules', 'vditor');
const src = path.join(vditorRoot, 'dist');
const dest = path.join(root, 'public', 'vditor', 'dist');
const marker = path.join(dest, '.inkstore-vditor-version');

if (!fs.existsSync(src)) {
  console.error('vditor is not installed. Run `pnpm install` first.');
  process.exit(1);
}

const version = JSON.parse(fs.readFileSync(path.join(vditorRoot, 'package.json'), 'utf8')).version;
const current = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').trim() : '';

if (current !== version) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
  fs.writeFileSync(marker, version, 'utf8');
  console.log(`Synced Vditor ${version} assets -> public/vditor/dist`);
} else {
  console.log(`Vditor ${version} assets are already synced.`);
}

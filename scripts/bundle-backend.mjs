// Packs the Python backend for the in-browser runtime. Server-only modules are left out.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { zipSync } = createRequire(join(root, 'web/package.json'))('fflate');
const skip = new Set(['server.py', 'main.py', 'github.py', '__pycache__']);
const files = {};
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (skip.has(name)) continue;
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(py|jsx)$/.test(name)) files[relative(join(root, 'backend'), path).replaceAll('\\', '/')] = [readFileSync(path), { mtime: '2026-01-01' }];
  }
})(join(root, 'backend/joycam'));
writeFileSync(join(root, 'web/public/backend.zip'), zipSync(files));
console.log(`Bundled ${Object.keys(files).length} backend files`);

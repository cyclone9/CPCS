// Builds the static site into dist/: src/ with interface text filled in, assets/, the vendored PNG encoder, LICENSE
// and the service worker's precache list.
// Usage: npm run build
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { S } from '../src/js/strings.js';
import { START_YEAR } from '../src/js/years.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

const VENDOR = [
  ['node_modules/upng-js/UPNG.js', 'UPNG.js'],
  ['node_modules/upng-js/LICENSE', 'UPNG.LICENSE.txt'],
  ['node_modules/pako/dist/pako_deflate.min.js', 'pako_deflate.min.js'],
  ['node_modules/pako/LICENSE', 'pako.LICENSE.txt'],
];

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
// Values that don't live in strings.js. The page replaces the start year with the full range at runtime.
const BUILD = { startYear: String(START_YEAR), version: pkg.version };

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

cpSync(join(root, 'src'), dist, { recursive: true });
cpSync(join(root, 'assets'), join(dist, 'assets'), { recursive: true });
cpSync(join(root, 'LICENSE'), join(dist, 'LICENSE'));

mkdirSync(join(dist, 'vendor'));
for (const [from, to] of VENDOR) {
  const src = join(root, from);
  if (!existsSync(src)) throw new Error(`${from} is missing: run npm ci first`);
  cpSync(src, join(dist, 'vendor', to));
}

const page = join(dist, 'index.html');
const html = readFileSync(page, 'utf8').replace(/\{\{(\w+)\}\}/g, (_, key) => {
  const value = BUILD[key] ?? S[key];
  if (typeof value !== 'string') throw new Error(`index.html: no string "${key}" in strings.js`);
  return escape(value);
});
writeFileSync(page, html);

// Sorted walk so the list and the hash, and so dist/, are the same on every build of the same sources.
const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(dist, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .filter((file) => file !== 'sw.js')
  .sort();
const hash = createHash('sha256');
for (const file of files) hash.update(`${file}\0`).update(readFileSync(join(dist, file))).update('\0');
const worker = join(dist, 'sw.js');
const sw = readFileSync(worker, 'utf8');
if (!sw.includes("'%CACHE%'") || !sw.includes('[/* FILES */]')) throw new Error('sw.js: placeholders are missing');
writeFileSync(worker, sw.replace("'%CACHE%'", JSON.stringify(`cpcs-${hash.digest('hex').slice(0, 16)}`)).replace('[/* FILES */]', JSON.stringify(files)));

console.log(`built ${dist}, ${files.length} files precached`);

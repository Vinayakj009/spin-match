// Refreshes the offline file list and version in docs/sw.js. Run it after changing anything in docs/,
// otherwise installed apps keep the old cached version.
//
//   node scripts/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'docs');

// Offline file list: every file under docs/ except the service worker itself and hidden files.
const files = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir).sort()) {
    if (f.startsWith('.')) continue;
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else files.push(path.relative(pub, p).split(path.sep).join('/'));
  }
})(pub);
const assets = ['./', ...files.filter((f) => f !== 'sw.js')];
const hash = crypto.createHash('sha256');
for (const f of assets.slice(1)) hash.update(f).update(fs.readFileSync(path.join(pub, f)));
// The service worker's own code counts too (everything outside the generated block).
const swPath = path.join(pub, 'sw.js');
let sw = fs.readFileSync(swPath, 'utf8');
const BLOCK = /\/\/ BUILD-START[\s\S]*\/\/ BUILD-END/;
if (!BLOCK.test(sw)) throw new Error('docs/sw.js has no BUILD-START / BUILD-END block');
hash.update(sw.replace(BLOCK, ''));
const version = hash.digest('hex').slice(0, 10);

sw = sw.replace(BLOCK, `// BUILD-START (written by scripts/build.mjs)\nconst VERSION = '${version}';\nconst ASSETS = ${JSON.stringify(assets, null, 1)};\n// BUILD-END`);
fs.writeFileSync(swPath, sw);
console.log(`${assets.length} files cached offline, version ${version}`);

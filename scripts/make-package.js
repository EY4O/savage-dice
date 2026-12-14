// Makes dist/Savage-Dice.zip to hand to a new group: unzip, double-click "Install Savage Dice".
// It packs only what's committed to git, so .env (your token), data/ (your campaigns) and
// node_modules never go in.
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = 'dist/Savage-Dice.zip';

const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim();
if (dirty) console.warn('Note: you have changes that aren\'t committed yet. The zip has the last commit only.');

mkdirSync(new URL('../dist', import.meta.url), { recursive: true });
execFileSync('git', ['archive', '--format=zip', '--prefix=Savage-Dice/', '-o', out, 'HEAD'], { cwd: root });
const files = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
const bad = files.filter((f) => /(^|\/)\.env$|^data\/|\.db$/.test(f));
if (bad.length) {
  console.error(`Stopped: these shouldn't be shared: ${bad.join(', ')}`);
  process.exit(1);
}
const kb = Math.round(statSync(new URL(`../${out}`, import.meta.url)).size / 1024);
console.log(`Made ${out} (${files.length} files, ${kb} KB). Send it to the new host: they unzip it and double-click "Install Savage Dice".`);

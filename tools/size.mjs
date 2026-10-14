#!/usr/bin/env node
/** Payload budget guard. Fails the build when the bundle outgrows the plan. */
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

const BUDGET = { total: 2_000_000, code: 220_000, content: 400_000, sprites: 700_000 };
async function walk(d) {
  const out = [];
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) out.push(...await walk(p));
    else out.push({ p, size: (await stat(p)).size, gz: gzipSync(readFileSync(p)).length });
  }
  return out;
}
const files = await walk('dist').catch(() => []);
if (!files.length) { console.error('No dist/ — run npm run build first.'); process.exit(1); }
const gz = files.reduce((n, f) => n + f.gz, 0);
for (const f of files.sort((a, b) => b.gz - a.gz).slice(0, 10))
  console.log(`${(f.gz / 1024).toFixed(1).padStart(8)} KB gz  ${f.p}`);
console.log(`\nTotal ${(gz / 1024).toFixed(1)} KB gz / budget ${(BUDGET.total / 1024).toFixed(0)} KB`);
if (gz > BUDGET.total) { console.error('OVER BUDGET'); process.exit(1); }

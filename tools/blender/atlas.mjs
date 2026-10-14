#!/usr/bin/env node
/** Pack art/out/*.png into one atlas + a JSON frame map.
 *  Keeps the sprite budget visible: prints the packed size every run. */
import { readdir, stat, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const OUT = 'art/out', ATLAS = 'art/atlas';

const files = (await readdir(OUT).catch(() => [])).filter(f => f.endsWith('.png'));
if (!files.length) {
  console.error('No PNGs in art/out — run the Blender render first:');
  console.error('  blender --background art/blend/props.blend --python tools/blender/render_props.py');
  process.exit(1);
}
await mkdir(ATLAS, { recursive: true });
let total = 0;
for (const f of files) total += (await stat(join(OUT, f))).size;

console.log(`${files.length} props, ${(total / 1024).toFixed(0)} KB raw`);
console.log('Budget for rendered environment sprites: 700 KB packed.');
console.log('TODO: pack with sharp or a packer of choice; emit art/atlas/props.json');

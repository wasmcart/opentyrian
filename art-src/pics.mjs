// Decodes the full-screen pictures in Tyrian's own data (tyrian.pic, with
// palette.dat), as src/picload.c JE_loadPic does, and writes each as a PNG.
//
//   node art-src/pics.mjs <data dir> <outdir>
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

// src/pcxmast.c pcxpal: the palette each picture uses
export const PCXPAL = [0, 7, 5, 8, 10, 5, 18, 19, 19, 20, 21, 22, 5];

export function loadPalettes(dataDir) {
  const b = readFileSync(resolve(dataDir, 'palette.dat'));
  const pals = [];
  for (let p = 0; p < b.length / 768; p++) {
    const pal = [];
    for (let i = 0; i < 256; i++) {
      const c = [0, 1, 2].map((k) => { const v = b[p * 768 + i * 3 + k]; return (v << 2) | (v >> 4); });
      pal.push(c);
    }
    pals.push(pal);
  }
  return pals;
}

/** Picture n (1-based, as JE_loadPic takes it): { width, height, index (Uint8Array), rgba (Buffer) } */
export function loadPic(dataDir, n, pals = loadPalettes(dataDir)) {
  const b = readFileSync(resolve(dataDir, 'tyrian.pic'));
  const count = PCXPAL.length;
  const pos = [];
  for (let i = 0; i < count; i++) pos.push(b.readInt32LE(2 + i * 4));
  pos.push(b.length);
  let p = pos[n - 1];
  const index = new Uint8Array(320 * 200);
  for (let i = 0; i < 320 * 200;) {
    if ((b[p] & 0xc0) === 0xc0) { const len = b[p] & 0x3f; index.fill(b[p + 1], i, i + len); i += len; p += 2; }
    else { index[i++] = b[p++]; }
  }
  const pal = pals[PCXPAL[n - 1]];
  const rgba = Buffer.alloc(320 * 200 * 4);
  for (let i = 0; i < index.length; i++) { const c = pal[index[i]]; rgba[i * 4] = c[0]; rgba[i * 4 + 1] = c[1]; rgba[i * 4 + 2] = c[2]; rgba[i * 4 + 3] = 255; }
  return { width: 320, height: 200, index, rgba };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dataDir, outDir] = process.argv.slice(2);
  mkdirSync(outDir, { recursive: true });
  const pals = loadPalettes(dataDir);
  for (let n = 1; n <= PCXPAL.length; n++) {
    const { rgba } = loadPic(dataDir, n, pals);
    execFileSync('magick', ['-size', '320x200', '-depth', '8', 'rgba:-', resolve(outDir, `pic${String(n).padStart(2, '0')}.png`)], { input: rgba });
  }
}

// Decodes sprites from Tyrian's own main shape tables (tyrian.shp), as
// src/sprite.c load_sprites and blit_sprite read them: tables 0-6 are fonts,
// interface and planet sprites (src/sprite.h: PLANET_SHAPES is table 3, and the
// title logo is its sprite 146).
//
//   node art-src/sprites.mjs <data dir> <table> <index> <palette> <out.png> [scale]
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadPalettes } from './pics.mjs';

export function loadSpriteTable(dataDir, table) {
  const b = readFileSync(resolve(dataDir, 'tyrian.shp'));
  const n = b.readUInt16LE(0);
  const pos = [];
  for (let i = 0; i < n; i++) pos.push(b.readInt32LE(2 + i * 4));
  let p = pos[table];
  const count = b.readUInt16LE(p); p += 2;
  const sprites = [];
  for (let i = 0; i < count; i++) {
    const populated = b[p++];
    if (!populated) { sprites.push(null); continue; }
    const width = b.readUInt16LE(p), height = b.readUInt16LE(p + 2), size = b.readUInt16LE(p + 4);
    p += 6;
    sprites.push({ width, height, data: b.subarray(p, p + size) });
    p += size;
  }
  return sprites;
}

/** One sprite as { width, height, rgba } (transparent where the sprite skips). */
export function decodeSprite(s, pal) {
  const { width, height, data } = s;
  const rgba = Buffer.alloc(width * height * 4);
  let x = 0, y = 0;
  const put = (v) => { if (y < height) { const o = (y * width + x) * 4, c = pal[v]; rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2]; rgba[o + 3] = 255; } x++; };
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (v === 255) x += data[++i];
    else if (v === 254) x = width;
    else if (v === 253) x++;
    else put(v);
    if (x >= width) { x = 0; y++; }
  }
  return { width, height, rgba };
}

export function spritePng(dataDir, table, index, palette, out, scale = 1) {
  const s = loadSpriteTable(dataDir, table)[index];
  const { width, height, rgba } = decodeSprite(s, loadPalettes(dataDir)[palette]);
  execFileSync('magick', ['-size', `${width}x${height}`, '-depth', '8', 'rgba:-', '-filter', 'point', '-resize', `${scale * 100}%`, out], { input: rgba });
  return { width: width * scale, height: height * scale };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dataDir, table, index, palette, out, scale] = process.argv.slice(2);
  console.log(spritePng(dataDir, +table, +index, +palette, out, +(scale || 1)));
}

// The main shape table's compressed 12 x 14 cells (src/sprite.c blit_sprite2):
// table 7 player shots, 8 player ships, 9 power-ups, 10 coins and datacubes,
// 11 more shots. Big sprites are 2 x 2 cells: index, +1, +19, +20.
export function loadSprite2Sheet(dataDir, table) {
  const b = readFileSync(resolve(dataDir, 'tyrian.shp'));
  const n = b.readUInt16LE(0);
  const pos = [];
  for (let i = 0; i < n; i++) pos.push(b.readInt32LE(2 + i * 4));
  pos.push(b.length);
  return b.subarray(pos[table], pos[table + 1]);
}

/** Cell `index` (1-based, as blit_sprite2 takes it) as 12 x 14 indexed pixels, -1 = transparent. */
export function decodeSprite2(sheet, index) {
  const out = new Int16Array(12 * 14).fill(-1);
  let p = sheet.readUInt16LE((index - 1) * 2), at = 0;
  for (; p < sheet.length && sheet[p] !== 0x0f; p++) {
    at += sheet[p] & 0x0f;
    let count = sheet[p] >> 4;
    if (count === 0) continue; // a row ends where its run of 12 does (pitch - 12)
    while (count--) { p++; if (at < out.length) out[at] = sheet[p]; at++; }
  }
  return out;
}

/** A 2 x 2 cell sprite (24 x 28) as rgba. */
export function sprite2x2(sheet, index, pal) {
  const w = 24, h = 28, rgba = Buffer.alloc(w * h * 4);
  [[0, 0, 0], [1, 12, 0], [19, 0, 14], [20, 12, 14]].forEach(([d, ox, oy]) => {
    const cell = decodeSprite2(sheet, index + d);
    for (let i = 0; i < cell.length; i++) {
      if (cell[i] < 0) continue;
      const x = ox + (i % 12), y = oy + Math.floor(i / 12), o = (y * w + x) * 4, c = pal[cell[i]];
      rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2]; rgba[o + 3] = 255;
    }
  });
  return { width: w, height: h, rgba };
}

// src/fonthand.c fontMap, for A-Z, a-z and 0-9 (the rest is not needed here)
function fontSprite(ch) {
  const c = ch.charCodeAt(0);
  if (c >= 65 && c <= 90) return c - 65;
  if (c >= 97 && c <= 122) return c - 97 + 34;
  if (c >= 49 && c <= 57) return c - 49 + 70;
  if (ch === '0') return 79;
  return -1;
}

/**
 * Text as JE_dString draws it: each glyph of FONT_SHAPES (table 0) recoloured
 * into hue 0xf at brightness -3 (blit_sprite_hv_unsafe), over a dark copy at
 * +2, +2 (blit_sprite_dark). Returns { width, height, rgba } with alpha.
 */
export function dString(dataDir, text, pal, { hue = 0xf, brightness = -3, shadow = true } = {}) {
  const glyphs = loadSpriteTable(dataDir, 0);
  let w = 0, h = 0;
  for (const ch of text) {
    if (ch === ' ') { w += 6; continue; }
    const g = glyphs[fontSprite(ch)];
    w += g.width + 1; h = Math.max(h, g.height);
  }
  const W = w + 2, H = h + 2, idx = new Int16Array(W * H).fill(-1), dark = new Uint8Array(W * H);
  let x = 0;
  const each = (g, fn) => {
    let gx = 0, gy = 0;
    for (let i = 0; i < g.data.length; i++) {
      const v = g.data[i];
      if (v === 255) gx += g.data[++i];
      else if (v === 254) gx = g.width;
      else if (v === 253) gx++;
      else { fn(gx, gy, v); gx++; }
      if (gx >= g.width) { gx = 0; gy++; }
    }
  };
  for (const ch of text) {
    if (ch === ' ') { x += 6; continue; }
    const g = glyphs[fontSprite(ch)];
    if (shadow) each(g, (gx, gy) => { dark[(gy + 2) * W + x + gx + 2] = 1; });
    each(g, (gx, gy, v) => { idx[gy * W + x + gx] = (hue << 4) | Math.max(0, Math.min(15, (v & 0x0f) + brightness)); });
    x += g.width + 1;
  }
  const rgba = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    if (idx[i] >= 0) { const c = pal[idx[i]]; rgba[i * 4] = c[0]; rgba[i * 4 + 1] = c[1]; rgba[i * 4 + 2] = c[2]; rgba[i * 4 + 3] = 255; }
    else if (dark[i]) { rgba[i * 4 + 3] = 150; }
  }
  return { width: W, height: H, rgba };
}

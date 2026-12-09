// Plays the packed cart on a pad schedule and writes the frames asked for as
// PNGs at the cart's own 320x200, with wasmcart's own CartHost (the cart draws
// a CPU framebuffer, so no GPU is involved).
//
//   node art-src/capture.mjs <cart.wasc> <outdir> <schedule.json> <frame> [frame...]
//
// schedule.json: [{ "buttons": ["A", "DOWN"], "frames": 30 }, ...] (wasmcart
// BUTTON names), held in order from the first frame; none held after the last
// step. WASMCART_DIR is a wasmcart checkout (default ../wasmcart beside this repo).
//
// Frames are paced at 60 per second of real time: the cart's timing comes from
// SDL_GetTicks, which wasmcart's WASI clock serves from the wall clock, so a
// loop run flat out gives the game a few microseconds a frame and it never sees
// a short press.
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const [cart, outDir, schedulePath, ...frameArgs] = process.argv.slice(2);
const wc = resolve(process.env.WASMCART_DIR || new URL('../../wasmcart', import.meta.url).pathname);
const { CartHost } = await import(`${wc}/src/CartHost.js`);
const { BUTTON } = await import(`${wc}/src/abi.js`);
const schedule = JSON.parse(readFileSync(schedulePath, 'utf8'));
const shots = new Set(frameArgs.map(Number));
const last = Math.max(...shots);
mkdirSync(outDir, { recursive: true });

const host = new CartHost();
await host.load(resolve(cart), { deterministic: { seed: Number(process.env.SEED || 1) } });
if (host.usesGL || host.usesWgpu) throw new Error('this capture reads the CPU framebuffer; the cart renders on the GPU');

const perFrame = [];
for (const s of schedule) for (let i = 0; i < s.frames; i++) perFrame.push(s.buttons.reduce((m, b) => m | BUTTON[b], 0));
const pace = new Int32Array(new SharedArrayBuffer(4));
const t0 = performance.now();
for (let f = 1; f <= last; f++) {
  const wait = t0 + f * (1000 / 60) - performance.now();
  if (wait > 0) Atomics.wait(pace, 0, 0, wait);
  const frame = host.runFrame([{ connected: true, buttons: perFrame[f - 1] || 0 }]);
  if (!shots.has(f)) continue;
  const fb = frame.framebuffer, out = Buffer.alloc(frame.width * frame.height * 4);
  for (let p = 0; p < out.length; p += 4) { out[p] = fb[p + 2]; out[p + 1] = fb[p + 1]; out[p + 2] = fb[p]; out[p + 3] = 255; }
  const png = resolve(outDir, `f${String(f).padStart(5, '0')}.png`);
  execFileSync('magick', ['-size', `${frame.width}x${frame.height}`, '-depth', '8', 'rgba:-', png], { input: out });
}
console.log(`ran ${last} frames`);

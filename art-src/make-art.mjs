// Composes the launcher art for OpenTyrian from the game's own data and frames:
//  - logo: the title screen's TYRIAN logo, sprite 146 of the planet shapes in
//    tyrian.shp (src/tyrian2.c titleScreen), in the title palette
//  - background, cover: the title screen's planet (picture 4 of tyrian.pic),
//    the player's fighter (player ship sprite 195 in tyrian.shp) and a
//    starfield drawn as the game draws its own, single pixels
//  - icon: that fighter over the planet's limb
//  - title, screenshots: real frames from capture.mjs, at the cart's 320x200
// The Tyrian 2.1 data is the freeware release the cart itself ships.
//
//   node art-src/make-art.mjs <data dir> <frames dir>
// <frames dir> holds title.png and screenshot-1.png .. screenshot-N.png.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadPalettes, loadPic } from './pics.mjs';
import { loadSpriteTable, decodeSprite, loadSprite2Sheet, sprite2x2 } from './sprites.mjs';

const root = new URL('../', import.meta.url).pathname;
const [dataDir = `${root}build/assets`, framesDir = `${root}build/art-work/final`] = process.argv.slice(2);
const work = `${root}build/art-work/make`;
const art = `${root}art`;
mkdirSync(work, { recursive: true });
mkdirSync(art, { recursive: true });
const magick = (...args) => execFileSync('magick', args.flat(), { stdio: ['pipe', 'inherit', 'inherit'] });
const raw = (img, out) => execFileSync('magick', ['-size', `${img.width}x${img.height}`, '-depth', '8', 'rgba:-', out], { input: img.rgba });

const pals = loadPalettes(dataDir);
const TITLE_PAL = 8;  // src/pcxmast.c pcxpal for picture 4, which the title logo is drawn in

// ---- the game's pieces, at their own size
raw(loadPic(dataDir, 4, pals), `${work}/planet.png`);
raw(decodeSprite(loadSpriteTable(dataDir, 3)[146], pals[TITLE_PAL]), `${work}/logo-1x.png`);
raw(sprite2x2(loadSprite2Sheet(dataDir, 8), 195, pals[0]), `${work}/ship-1x.png`);

// Pixel art grown without smearing: whole pixels first (point), then a smooth
// step to the size wanted, so edges stay crisp but not jagged.
function grow(src, pointScale, finalGeom, out) {
  magick(src, '-filter', 'point', '-resize', `${pointScale * 100}%`, '-filter', 'Lanczos', '-resize', finalGeom, out);
  return out;
}

// A starfield as the game draws one (src/backgrnd.c update_and_draw_starfield):
// single pixels, here pixel-sized blocks of the game's star blues and greys.
function starfield(w, h, px, count, seed, out) {
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const colours = ['#3c48d8', '#5c68f8', '#8890ff', '#b0b4d0', '#ffffff'];
  const draws = [];
  for (let i = 0; i < count; i++) {
    const x = Math.floor(rnd() * w / px) * px, y = Math.floor(rnd() * h / px) * px;
    const c = colours[Math.floor(rnd() ** 1.8 * colours.length)];
    draws.push('-fill', c, '-draw', `rectangle ${x},${y} ${x + px - 1},${y + px - 1}`);
  }
  magick('-size', `${w}x${h}`, 'xc:black', ...draws, out);
  return out;
}

// The logo with a soft dark shadow under it, so it holds up over any colours.
function shadowed(src, out, blur) {
  magick(src, '(', '+clone', '-background', '#000000', '-shadow', `90x${blur}+0+${Math.round(blur / 2)}`, ')',
    '+swap', '-background', 'none', '-layers', 'merge', '+repage', out);
}
// The fighter at a whole-pixel scale, with a soft blue halo behind it.
function fighter(scale, out) {
  const pad = scale * 10, w = 24 * scale + 2 * pad, h = 28 * scale + 2 * pad;
  magick(`${work}/ship-1x.png`, '-filter', 'point', '-resize', `${scale * 100}%`, '-background', 'none', '-gravity', 'center', '-extent', `${w}x${h}`, `${work}/ship-pad-${scale}.png`);
  magick(`${work}/ship-pad-${scale}.png`, '-alpha', 'extract', '-blur', `0x${scale * 4}`, '-evaluate', 'multiply', '0.6', `${work}/halo-mask-${scale}.png`);
  magick('-size', `${w}x${h}`, 'xc:#7d8cff', `${work}/halo-mask-${scale}.png`, '-alpha', 'off', '-compose', 'copy_opacity', '-composite',
    `${work}/ship-pad-${scale}.png`, '-compose', 'over', '-composite', out);
  return out;
}
// The planet over the stars: its black sky is cut away, so stars show only in space.
function planetOver(planet, out) {
  magick(planet, '(', '+clone', '-colorspace', 'gray', '-level', '1%,7%', ')', '-alpha', 'off', '-compose', 'copy_opacity', '-composite', out);
  return out;
}

// ---- logo: 1280 wide, transparent
grow(`${work}/logo-1x.png`, 4, '1200x', `${work}/logo-big.png`);
magick(`${work}/logo-big.png`, '-background', 'none', '-gravity', 'center', '-extent', '1240x', `${work}/logo-pad.png`);
shadowed(`${work}/logo-pad.png`, `${art}/logo.png`, 14);

// ---- background: 1920 x 1080, no text. The planet's limb fills the lower
// left, the fighter rides above it, and the black sky at the upper right is
// left calm for the logo.
grow(`${work}/planet.png`, 3, '300%', `${work}/planet-9x.png`);
magick(`${work}/planet-9x.png`, '-crop', '1920x1080+960+0', '+repage', `${work}/planet-bg.png`);
planetOver(`${work}/planet-bg.png`, `${work}/planet-bg-cut.png`);
starfield(1920, 1080, 4, 260, 7, `${work}/stars-bg.png`);
fighter(6, `${work}/fighter-6.png`);
magick(`${work}/stars-bg.png`, `${work}/planet-bg-cut.png`, '-compose', 'over', '-composite',
  `${work}/fighter-6.png`, '-geometry', '+300+330', '-compose', 'over', '-composite',
  '-quality', '92', `${art}/background.jpg`);

// ---- cover: 1200 x 1800, the logo large over open space, the planet below
// and the fighter between them
starfield(1200, 1800, 5, 240, 11, `${work}/stars-cover.png`);
grow(`${work}/logo-1x.png`, 4, '1100x', `${work}/logo-cover-raw.png`);
shadowed(`${work}/logo-cover-raw.png`, `${work}/logo-cover.png`, 12);
fighter(10, `${work}/fighter-10.png`);
magick(`${work}/planet-9x.png`, '-crop', '1200x1800+1350+0', '+repage', `${work}/planet-cover.png`);
planetOver(`${work}/planet-cover.png`, `${work}/planet-cover-cut.png`);
magick(`${work}/stars-cover.png`,
  `${work}/planet-cover-cut.png`, '-geometry', '+0+560', '-compose', 'over', '-composite',
  `${work}/fighter-10.png`, '-gravity', 'north', '-geometry', '+120+600', '-compose', 'over', '-composite',
  `${work}/logo-cover.png`, '-gravity', 'north', '-geometry', '+0+110', '-compose', 'over', '-composite',
  '-quality', '92', `${art}/cover.jpg`);

// ---- icon: 512 x 512, the fighter inside the centre 80% circle, over the planet's limb
magick('-size', '512x512', 'xc:black',
  '(', `${work}/planet-9x.png`, '-crop', '512x512+1560+640', '+repage', ')', '-compose', 'lighten', '-composite',
  '(', `${work}/ship-1x.png`, '-filter', 'point', '-resize', '1100%', ')', '-gravity', 'center', '-geometry', '+0+4', '-compose', 'over', '-composite',
  `${art}/icon.png`);

// ---- title and screenshots: the frames as captured, at 320x200
for (const f of readdirSync(framesDir).filter((f) => /^(title|screenshot-\d+)\.png$/.test(f))) copyFileSync(resolve(framesDir, f), `${art}/${f}`);

console.log(`wrote ${art}: logo.png background.jpg cover.jpg icon.png and the frames from ${framesDir}`);

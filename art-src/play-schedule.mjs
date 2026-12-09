// Writes a pad schedule for capture.mjs: from the title screen, Start New Game,
// 1 Player Arcade or 1 Player Full Game, the episode asked for, Normal, Play
// Next Level from the game menu, then play: fire held while the ship weaves
// left and right across the lower screen.
//
//   node art-src/play-schedule.mjs <arcade|full> <episode 1-4> <out.json>
import { writeFileSync } from 'node:fs';

const [mode = 'arcade', episode = '1', out] = process.argv.slice(2);
const press = (b) => [{ buttons: [b], frames: 8 }, { buttons: [], frames: 60 }];
const s = [{ buttons: [], frames: 200 }];
s.push(...press('A'));                                      // Start New Game
if (mode === 'arcade') s.push(...press('DOWN'));
s.push(...press('A'));                                      // 1 Player Arcade / Full Game
for (let i = 1; i < Number(episode); i++) s.push(...press('DOWN'));
s.push(...press('A'), ...press('DOWN'), ...press('A'));     // the episode, Normal
s.push({ buttons: [], frames: 60 });
// The game menu: arcade opens on Play Next Level, the full game four items down.
if (mode === 'full') for (let i = 0; i < 4; i++) s.push(...press('DOWN'));
s.push(...press('A'));
for (let i = 0; i < 40; i++) {
  s.push({ buttons: ['A', 'LEFT'], frames: 45 }, { buttons: ['A', 'UP'], frames: 12 },
    { buttons: ['A', 'RIGHT'], frames: 45 }, { buttons: ['A', 'DOWN'], frames: 12 });
}
writeFileSync(out, JSON.stringify(s));

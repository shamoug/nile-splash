// Plays whole matches between bots with no graphics, to check the game logic:
// do matches end, how long do they take, does anyone get stuck or leave the map?
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { World } from '../web/js/world.js';
import { Game, STEP } from '../web/js/sim.js';

const here = dirname(fileURLToPath(import.meta.url));
const world = new World(JSON.parse(readFileSync(join(here, '..', 'web', 'data', 'map.json'), 'utf8')));
const runs = Number(process.argv[2] || 8);
let worst = 0, total = 0, steps = 0;
for (let i = 0; i < runs; i++) {
  const g = new Game(world, { seed: 100 + i, district: i % world.districts.length, players: 16 });
  const kinds = {}; let storm = 0, bad = 0, idle = 0, shots = 0; const t0 = performance.now();
  while (!g.over && g.time < 600) {
    const s0 = performance.now(); g.step(); worst = Math.max(worst, performance.now() - s0); steps++;
    for (const e of g.events) { if (e.t === 'ko') { if (e.storm) storm++; } if (e.t === 'shot') { shots++; kinds[e.w] = (kinds[e.w] || 0) + 1; } }
    g.events.length = 0;
    for (const a of g.actors) if (a.alive) { if (!(a.x >= 0 && a.y >= 0 && a.x <= world.w && a.y <= world.h) || world.isWet(a.x, a.y)) bad++; if ((a.speed || 0) < 0.2) idle++; }
  }
  total += performance.now() - t0;
  const top = g.actors.slice().sort((a, b) => b.kills - a.kills)[0];
  console.log(`${String(i).padStart(2)} ${g.district.padEnd(26)} ${g.over ? 'ended' : 'NO END'} at ${g.time.toFixed(0).padStart(3)} s  winner ${(g.winner?.name || '-').padEnd(15)} top ${top.kills} splats  storm KOs ${storm}  shots ${shots} ${JSON.stringify(kinds)}  idle ${(100 * idle / (g.time * 60 * 16)).toFixed(0)}%  bad ${bad}  loot left ${g.loot.length}`);
}
console.log(`avg ${(total / steps * 1000).toFixed(0)} microseconds a step, worst step ${worst.toFixed(1)} ms`);

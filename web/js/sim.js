// The match: players, bots, paint shots, loot and the haboob (the closing dust storm).
// Pure code with a seeded random source: no drawing, no sound, no DOM. Things worth showing or
// hearing are pushed to game.events and the renderer and the sound module read them.
import { mulberry, clamp, lerp, angDiff } from './world.js';

export const R = 0.9; // body radius, metres
export const STEP = 1 / 60;

export const WEAPONS = {
  pistol: { name: 'Splat Pistol', dmg: 15, rate: 0.27, speed: 50, range: 30, spread: 0.028, mag: 12, reload: 1.1, pellets: 1, auto: false, kick: 0.3, size: 0.3, tier: 0, want: 16 },
  sprayer: { name: 'Sprayer', dmg: 8.5, rate: 0.085, speed: 48, range: 25, spread: 0.08, mag: 32, reload: 1.6, pellets: 1, auto: true, kick: 0.16, size: 0.24, tier: 2, want: 13 },
  burst: { name: 'Balloon Burst', dmg: 10, rate: 0.8, speed: 48, range: 17, spread: 0.2, mag: 5, reload: 1.9, pellets: 6, auto: false, kick: 0.75, size: 0.28, tier: 2, want: 7 },
  long: { name: 'Long Squirt', dmg: 44, rate: 1.15, speed: 85, range: 56, spread: 0.004, mag: 4, reload: 2.2, pellets: 1, auto: false, kick: 0.8, size: 0.32, tier: 3, want: 26 },
  lobber: { name: 'Paint Lobber', dmg: 48, rate: 1.0, speed: 27, range: 30, spread: 0.02, mag: 3, reload: 2.4, pellets: 1, auto: false, kick: 0.6, size: 0.5, tier: 3, want: 17, lob: 4.6 },
};
export const ITEMS = {
  paint: { name: 'Paint can', auto: true }, karkade: { name: 'Karkade juice', auto: true }, jabana: { name: 'Jabana coffee', auto: true }, raincoat: { name: 'Raincoat', auto: true },
};
export const COLORS = [0xff4d6d, 0x2ec4b6, 0xffb703, 0x8e7dff, 0x3a86ff, 0xff7a1a, 0x7bd843, 0xf15bb5, 0x00bbf9, 0xfee440, 0x9b5de5, 0x06d6a0, 0xef476f, 0x4cc9f0, 0xf9844a, 0x90be6d];
const NAMES = ['Raksha Rider', 'Tea Master', 'Nile Fox', 'Sand Cat', 'Blue Heron', 'Karkade Kid', 'Jabana Jet', 'Tuti Tiger', 'Souq Shadow', 'Neem Ninja', 'Doum Palm', 'Haboob Hero', 'Mango Mogran', 'Desert Falcon', 'Camel Dash', 'Corniche Comet', 'Felucca Flash', 'Guava Ghost'];
const PHASES = [{ wait: 50, shrink: 36, r: 0.62 }, { wait: 34, shrink: 30, r: 0.38 }, { wait: 26, shrink: 26, r: 0.2 }, { wait: 20, shrink: 22, r: 0.09 }, { wait: 14, shrink: 20, r: 0.015 }];
const SKILL = { easy: { err: 0.26, react: 0.75, sight: 26, fire: 0.5 }, normal: { err: 0.17, react: 0.5, sight: 31, fire: 0.7 }, hard: { err: 0.09, react: 0.28, sight: 36, fire: 0.95 } };

export class Game {
  constructor(world, opts = {}) {
    this.world = world; this.rng = mulberry(opts.seed ?? 1); this.time = 0; this.events = []; this.over = false; this.winner = null;
    this.skill = SKILL[opts.difficulty] || SKILL.normal; this.shots = []; this.loot = []; this.lootId = 1;
    const d = world.districts[opts.district ?? Math.floor(this.rng() * world.districts.length)] || world.districts[0];
    const r0 = opts.radius ?? 330, c = world.randomOpen(this.rng, d.x, d.y, 60, 2) || { x: d.x, y: d.y };
    this.district = d.n; this.r0 = r0;
    this.zone = { x: c.x, y: c.y, r: r0, fx: c.x, fy: c.y, fr: r0, nx: c.x, ny: c.y, nr: r0, phase: -1, t: 6, state: 'calm' };
    this.actors = []; const n = opts.players ?? 16, names = NAMES.slice().sort(() => this.rng() - 0.5), cols = COLORS.slice().sort(() => this.rng() - 0.5);
    for (let i = 0; i < n; i++) {
      let p = null; for (let t = 0; t < 60 && !p; t++) { const q = world.randomOpen(this.rng, c.x, c.y, r0 * 0.92, 2); if (q && this.actors.every((a) => Math.hypot(a.x - q.x, a.y - q.y) > 42 - t * 0.5)) p = q; }
      p ||= world.randomOpen(this.rng, c.x, c.y, r0, 1) || c;
      const human = opts.human && i === 0;
      this.actors.push({ id: i, name: human ? (opts.name || 'You') : names[i % names.length], color: cols[i % cols.length], bot: !human, x: p.x, y: p.y, vx: 0, vy: 0, aim: this.rng() * 6.28, hp: 100, armor: 0, alive: true,
        slots: [{ w: 'pistol', clip: 12 }, null], cur: 0, paint: 40, fireCd: 0, reloadT: 0, dashT: 0, dashCd: 0, dx: 0, dy: 0, boostT: 0, kills: 0, place: 0, walk: 0, recoil: 0, flash: 0, hurtT: 0, hurtBy: -1, lastFire: false, stains: [],
        hat: Math.floor(this.rng() * 5), skin: Math.floor(this.rng() * 4), inp: { mx: 0, my: 0, aim: 0, fire: false, dash: false, reload: false, pick: false, slot: -1 }, ai: human ? null : this.newAI() });
    }
    this.player = opts.human ? this.actors[0] : null; this.alive = n;
    // loot: something useful close to every start, then a scatter over the whole field
    const kinds = ['sprayer', 'sprayer', 'sprayer', 'burst', 'burst', 'burst', 'long', 'long', 'lobber', 'lobber', 'paint', 'paint', 'paint', 'paint', 'paint', 'paint', 'paint', 'karkade', 'karkade', 'karkade', 'karkade', 'karkade', 'karkade', 'jabana', 'jabana', 'raincoat', 'raincoat', 'raincoat'];
    for (const a of this.actors) { const q = world.randomOpen(this.rng, a.x, a.y, 14, 1); if (q) this.drop(['sprayer', 'burst', 'sprayer', 'burst', 'long', 'lobber'][Math.floor(this.rng() * 6)], q.x, q.y); }
    for (let i = 0; i < Math.round(r0 * 0.3); i++) { const q = world.randomOpen(this.rng, c.x, c.y, r0 * 1.02, 1); if (q) this.drop(kinds[Math.floor(this.rng() * kinds.length)], q.x, q.y); }
  }
  newAI() { const g = this.rng; return { think: g() * 0.4, target: -1, seenT: 0, lastX: 0, lastY: 0, lostT: 9, path: null, pi: 0, goalT: 0, mode: 'roam', strafe: g() < 0.5 ? 1 : -1, strafeT: 1, err: 0, errT: 0, stuckT: 0, sx: 0, sy: 0, skill: 0.75 + g() * 0.5, fleeT: 0, pathCd: 0 }; }
  drop(kind, x, y, clip) { this.loot.push({ id: this.lootId++, kind, x, y, clip, born: this.time }); }
  ev(e) { this.events.push(e); }
  weapon(a) { return WEAPONS[a.slots[a.cur].w]; }

  step() {
    const dt = STEP; this.time += dt; this.stepZone(dt);
    for (const a of this.actors) if (a.alive) { if (a.bot) this.think(a, dt); this.stepActor(a, dt); }
    this.stepShots(dt);
    if (!this.over && this.alive <= 1) { this.over = true; this.winner = this.actors.find((a) => a.alive) || null; if (this.winner) this.winner.place = 1; this.ev({ t: 'win', a: this.winner }); }
  }

  stepZone(dt) {
    const z = this.zone; z.t -= dt;
    if (z.state === 'shrink') { const ph = PHASES[z.phase], k = clamp(1 - z.t / ph.shrink, 0, 1); z.x = lerp(z.fx, z.nx, k); z.y = lerp(z.fy, z.ny, k); z.r = lerp(z.fr, z.nr, k); }
    if (z.t <= 0) {
      if (z.state === 'wait') { z.state = 'shrink'; z.t = PHASES[z.phase].shrink; z.fx = z.x; z.fy = z.y; z.fr = z.r; this.ev({ t: 'zone', s: 'move' }); }
      else if (z.phase + 1 < PHASES.length) { z.phase++; const ph = PHASES[z.phase]; z.state = 'wait'; z.t = ph.wait; z.x = z.nx; z.y = z.ny; z.r = z.nr; z.nr = Math.max(5, this.r0 * ph.r);
        const q = this.world.randomOpen(this.rng, z.x, z.y, Math.max(1, z.r - z.nr), 2) || { x: z.x, y: z.y }; z.nx = q.x; z.ny = q.y; this.ev({ t: 'zone', s: 'warn' }); }
      else { z.state = 'end'; z.t = 1e9; z.x = z.nx; z.y = z.ny; z.r = z.nr; }
    }
    const dps = 2.5 + Math.max(0, z.phase) * 2.6;
    for (const a of this.actors) if (a.alive && Math.hypot(a.x - z.x, a.y - z.y) > z.r) { a.inStorm = true; this.hurt(a, dps * dt, null, true); } else a.inStorm = false;
  }

  hurt(a, dmg, by, storm) {
    if (!a.alive) return;
    if (!storm && a.armor > 0) { const soak = Math.min(a.armor, dmg * 0.6); a.armor -= soak; dmg -= soak; }
    a.hp -= dmg; if (!storm) { a.flash = 0.12; a.hurtT = 3; if (by) { a.hurtBy = by.id; if (a.stains.length < 9) a.stains.push({ c: by.color, a: this.rng() * 6.28, d: this.rng() * 0.62, s: 0.2 + this.rng() * 0.22 }); } }
    if (a.hp <= 0) { a.hp = 0; a.alive = false; a.place = this.alive; this.alive--; if (by && by !== a) by.kills++;
      for (const s of a.slots) if (s && s.w !== 'pistol') this.drop(s.w, a.x + (this.rng() - 0.5) * 2, a.y + (this.rng() - 0.5) * 2, s.clip);
      if (a.paint > 15) this.drop('paint', a.x + (this.rng() - 0.5) * 2.4, a.y + (this.rng() - 0.5) * 2.4);
      this.ev({ t: 'ko', a, by, storm: !!storm, x: a.x, y: a.y }); }
  }

  stepActor(a, dt) {
    const w = this.world, inp = a.inp;
    a.fireCd -= dt; a.dashCd -= dt; a.boostT -= dt; a.flash -= dt; a.hurtT -= dt; a.recoil *= Math.exp(-14 * dt);
    a.aim += angDiff(a.aim, inp.aim) * (1 - Math.exp(-(a.bot ? 11 : 40) * dt));
    if (inp.slot >= 0 && inp.slot !== a.cur && a.slots[inp.slot]) { a.cur = inp.slot; a.reloadT = 0; a.fireCd = Math.max(a.fireCd, 0.22); this.ev({ t: 'swap', a }); } inp.slot = -1;
    let mx = inp.mx, my = inp.my; const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    if (inp.dash && a.dashCd <= 0 && a.dashT <= 0) { const l = ml || 1; a.dx = ml ? mx / l : Math.cos(a.aim); a.dy = ml ? my / l : Math.sin(a.aim); a.dashT = 0.17; a.dashCd = 2.1; this.ev({ t: 'dash', a }); } inp.dash = false;
    const speed = 7 * (a.boostT > 0 ? 1.32 : 1) * (a.reloadT > 0 ? 0.9 : 1);
    let vx = mx * speed, vy = my * speed; if (a.dashT > 0) { a.dashT -= dt; vx = a.dx * 25; vy = a.dy * 25; }
    a.vx += (vx - a.vx) * (1 - Math.exp(-16 * dt)); a.vy += (vy - a.vy) * (1 - Math.exp(-16 * dt));
    const [nx, ny] = w.move(a.x, a.y, R, a.vx * dt, a.vy * dt); const moved = Math.hypot(nx - a.x, ny - a.y); a.x = nx; a.y = ny; a.walk += moved * 1.5; a.speed = moved / dt;
    // reload
    const s = a.slots[a.cur], def = WEAPONS[s.w];
    if (a.reloadT > 0) { a.reloadT -= dt; if (a.reloadT <= 0) { const need = def.mag - s.clip, take = s.w === 'pistol' ? need : Math.min(need, a.paint); s.clip += take; if (s.w !== 'pistol') a.paint -= take; } }
    else if ((inp.reload || s.clip === 0) && s.clip < def.mag && (s.w === 'pistol' || a.paint > 0)) { a.reloadT = def.reload; this.ev({ t: 'reload', a }); } inp.reload = false;
    // fire
    const press = inp.fire && (def.auto || !a.lastFire); a.lastFire = inp.fire;
    if (press && a.fireCd <= 0 && a.reloadT <= 0 && a.dashT <= 0) {
      if (s.clip > 0) { s.clip--; a.fireCd = def.rate; a.recoil = def.kick; const mxp = a.x + Math.cos(a.aim) * 1.35, myp = a.y + Math.sin(a.aim) * 1.35;
        const blocked = w.ray(a.x, a.y, mxp, myp) < 1;
        for (let i = 0; i < def.pellets; i++) { const ang = a.aim + (this.rng() - 0.5) * 2 * def.spread, sp = def.speed * (def.pellets > 1 ? 0.85 + this.rng() * 0.3 : 1);
          this.shots.push({ x: blocked ? a.x : mxp, y: blocked ? a.y : myp, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, left: def.lob ? clamp(inp.dist || def.range, 5, def.range) : def.range * (def.pellets > 1 ? 0.8 + this.rng() * 0.3 : 1), full: 0, by: a, dmg: def.dmg, color: a.color, size: def.size, lob: def.lob || 0, w: s.w }); }
        this.ev({ t: 'shot', a, w: s.w, x: mxp, y: myp, ang: a.aim }); }
      else if (!a.bot) this.ev({ t: 'empty', a });
    }
    // pick up
    for (let i = this.loot.length - 1; i >= 0; i--) { const it = this.loot[i]; if (Math.abs(it.x - a.x) > 2.2 || Math.hypot(it.x - a.x, it.y - a.y) > 1.9) continue; let took = false;
      if (it.kind === 'paint') { if (a.paint < 160) { a.paint = Math.min(160, a.paint + 40); took = true; } }
      else if (it.kind === 'karkade') { if (a.hp < 100) { a.hp = Math.min(100, a.hp + 38); took = true; } }
      else if (it.kind === 'jabana') { a.boostT = 9; took = true; }
      else if (it.kind === 'raincoat') { if (a.armor < 100) { a.armor = Math.min(100, a.armor + 50); took = true; } }
      else if (WEAPONS[it.kind]) { const has = a.slots.some((q) => q && q.w === it.kind);
        if (has) { if (a.paint < 160) { a.paint = Math.min(160, a.paint + 20); took = true; } }
        else if (!a.slots[1]) { a.slots[1] = { w: it.kind, clip: it.clip ?? WEAPONS[it.kind].mag }; a.cur = 1; a.reloadT = 0; took = true; }
        else if (inp.pick || (a.bot && WEAPONS[it.kind].tier > WEAPONS[a.slots[1].w].tier)) { const old = a.slots[1]; a.slots[1] = { w: it.kind, clip: it.clip ?? WEAPONS[it.kind].mag }; a.cur = 1; a.reloadT = 0; this.loot.splice(i, 1); this.drop(old.w, a.x, a.y, old.clip); this.ev({ t: 'pick', a, kind: it.kind }); continue; } }
      if (took) { this.loot.splice(i, 1); this.ev({ t: 'pick', a, kind: it.kind }); } }
    inp.pick = false;
  }

  stepShots(dt) {
    const w = this.world, hit = {};
    for (let i = this.shots.length - 1; i >= 0; i--) { const s = this.shots[i]; const sp = Math.hypot(s.vx, s.vy), d = Math.min(sp * dt, s.left), ux = s.vx / sp, uy = s.vy / sp; let nx = s.x + ux * d, ny = s.y + uy * d, end = false;
      const t = w.ray(s.x, s.y, nx, ny, hit); let wall = false; if (t < 1) { nx = s.x + (nx - s.x) * t; ny = s.y + (ny - s.y) * t; wall = true; end = true; }
      let victim = null, bt = 2;
      if (!s.lob) for (const a of this.actors) { if (!a.alive || a === s.by) continue; const ax = a.x - s.x, ay = a.y - s.y, proj = clamp(ax * ux + ay * uy, 0, Math.hypot(nx - s.x, ny - s.y)); if (Math.hypot(ax - ux * proj, ay - uy * proj) < R + s.size * 0.6 && proj < bt * 1e3) { const tt = proj; if (!victim || tt < bt) { victim = a; bt = tt; } } }
      if (victim) { nx = s.x + ux * bt; ny = s.y + uy * bt; this.hurt(victim, s.dmg, s.by); this.ev({ t: 'hit', a: victim, by: s.by, x: nx, y: ny, color: s.color, dmg: s.dmg, ang: Math.atan2(uy, ux) }); this.shots.splice(i, 1); continue; }
      s.left -= d; s.full += d; s.x = nx; s.y = ny; if (s.left <= 0.01) end = true;
      if (end) { if (s.lob) { for (const a of this.actors) { if (!a.alive || a === s.by) continue; const dd = Math.hypot(a.x - s.x, a.y - s.y); if (dd < s.lob + R && w.sees(s.x - ux * 0.3, s.y - uy * 0.3, a.x, a.y)) { const dm = s.dmg * clamp(1.15 - dd / (s.lob + R), 0.3, 1); this.hurt(a, dm, s.by); this.ev({ t: 'hit', a, by: s.by, x: a.x, y: a.y, color: s.color, dmg: dm, ang: Math.atan2(a.y - s.y, a.x - s.x) }); } } this.ev({ t: 'boom', x: s.x, y: s.y, color: s.color, r: s.lob }); }
        else this.ev({ t: 'wall', x: s.x, y: s.y, color: s.color, nx: wall ? hit.nx : -ux, ny: wall ? hit.ny : -uy, wall, wet: !wall && w.isWet(s.x, s.y) }); this.shots.splice(i, 1); }
    }
  }

  // ---------------- bots ----------------
  goTo(a, x, y, mode) { const ai = a.ai; if (ai.pathCd > 0 && ai.path) return; ai.path = this.world.path(a.x, a.y, x, y); ai.pi = 0; ai.mode = mode; ai.goalT = 14; ai.pathCd = 0.6; ai.gx = x; ai.gy = y; }
  think(a, dt) {
    const ai = a.ai, w = this.world, z = this.zone, inp = a.inp, g = this.rng, sk = this.skill; ai.think -= dt; ai.goalT -= dt; ai.strafeT -= dt; ai.errT -= dt; ai.lostT += dt; ai.fleeT -= dt; ai.pathCd -= dt;
    const def = this.weapon(a), slot = a.slots[a.cur];
    if (ai.think <= 0) { ai.think = 0.22 + g() * 0.16;
      // who to fight: whoever hit us, else the nearest one in sight
      let best = null, bd = 1e9; for (const o of this.actors) { if (!o.alive || o === a) continue; const d = Math.hypot(o.x - a.x, o.y - a.y); const lim = o.id === a.hurtBy && a.hurtT > 0 ? 60 : sk.sight; if (d < lim && d < bd && w.sees(a.x, a.y, o.x, o.y)) { best = o; bd = d; } }
      if (best) { if (ai.target !== best.id) ai.seenT = 0; ai.target = best.id; ai.lastX = best.x; ai.lastY = best.y; ai.lostT = 0; } else if (ai.lostT > 5) ai.target = -1;
      // pick the better weapon for the distance, never an empty one
      const other = a.slots[1 - a.cur]; if (other) { const od = WEAPONS[other.w]; const usable = (s, d2) => s.clip > 0 || s.w === 'pistol' || a.paint > 0; const want = best ? bd : 15; const score = (s, d2) => (usable(s) ? 0 : -99) + d2.tier * 2 - Math.abs(d2.want - want) * 0.12 - (want > d2.range ? 6 : 0); if (score(other, od) > score(slot, def) + 0.5) inp.slot = 1 - a.cur; }
      // where to be
      const dz = Math.hypot(a.x - z.nx, a.y - z.ny), out = Math.hypot(a.x - z.x, a.y - z.y) > z.r - 4, mustMove = out || (dz > z.nr * 0.9 && (z.state === 'shrink' || z.t < 14));
      if (mustMove && (ai.mode !== 'zone' || ai.goalT <= 0 || !ai.path)) { const q = w.randomOpen(g, z.nx, z.ny, Math.max(3, z.nr * 0.55), 1) || { x: z.nx, y: z.ny }; ai.pathCd = 0; this.goTo(a, q.x, q.y, 'zone'); }
      else if (!mustMove && ai.mode === 'zone' && !best) ai.goalT = 0;
      if (!mustMove && !best) {
        if (ai.target >= 0 && ai.lostT < 4 && ai.mode !== 'chase' && a.hp > 40) { ai.pathCd = 0; this.goTo(a, ai.lastX, ai.lastY, 'chase'); }
        else if (ai.goalT <= 0 || !ai.path || ai.pi >= ai.path.length) { // loot that helps, else wander inside the calm area
          let pick = null, pd = 55; for (const it of this.loot) { const d = Math.hypot(it.x - a.x, it.y - a.y); if (d > pd || Math.hypot(it.x - z.nx, it.y - z.ny) > z.nr) continue; const wd = WEAPONS[it.kind];
            const useful = wd ? (!a.slots[1] || wd.tier > WEAPONS[a.slots[1].w].tier) : it.kind === 'karkade' ? a.hp < 75 : it.kind === 'raincoat' ? a.armor < 50 : it.kind === 'paint' ? a.paint < 60 : it.kind === 'jabana'; if (useful) { pick = it; pd = d; } }
          ai.pathCd = 0; if (pick) this.goTo(a, pick.x, pick.y, 'loot'); else { const rr = Math.max(4, Math.min(z.nr * 0.85, 110)); const q = w.randomOpen(g, z.nr < 110 ? z.nx : clamp(a.x, z.nx - z.nr * 0.6, z.nx + z.nr * 0.6), z.nr < 110 ? z.ny : clamp(a.y, z.ny - z.nr * 0.6, z.ny + z.nr * 0.6), rr, 1); if (q) this.goTo(a, q.x, q.y, 'roam'); } }
      }
      // stuck? forget the path
      if (Math.hypot(a.x - ai.sx, a.y - ai.sy) < 0.5) { ai.stuckT += 0.3; if (ai.stuckT > 1.2) { ai.path = null; ai.goalT = 0; ai.pathCd = 0; ai.strafe = -ai.strafe; ai.stuckT = 0; } } else { ai.stuckT = 0; ai.sx = a.x; ai.sy = a.y; }
    }
    // ---- act every step ----
    const t = ai.target >= 0 ? this.actors[ai.target] : null, vis = t && t.alive && ai.lostT < 0.5; let mx = 0, my = 0; inp.fire = false;
    const follow = () => { const p = ai.path; if (!p || ai.pi >= p.length) return false; let q = p[ai.pi]; if (Math.hypot(q[0] - a.x, q[1] - a.y) < 1.7) { ai.pi++; if (ai.pi >= p.length) return false; q = p[ai.pi]; } const d = Math.hypot(q[0] - a.x, q[1] - a.y) || 1; mx = (q[0] - a.x) / d; my = (q[1] - a.y) / d; return true; };
    if (vis) { ai.seenT += dt; const dx = t.x - a.x, dy = t.y - a.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
      if (ai.errT <= 0) { ai.errT = 0.35 + g() * 0.3; ai.err = (g() + g() + g() - 1.5) * sk.err / ai.skill * (1 + (t.speed || 0) * 0.06); }
      const lead = def.lob ? d / def.speed * 0.6 : d / def.speed; inp.aim = Math.atan2(dy + t.vy * lead * 0.8, dx + t.vx * lead * 0.8) + ai.err; inp.dist = d;
      const lowHp = a.hp < 32 && t.hp > a.hp; if (lowHp && ai.fleeT <= -3) ai.fleeT = 2.2;
      if (ai.mode === 'zone' && follow()) { /* keep walking to safety, shooting on the way */ }
      else { if (ai.strafeT <= 0) { ai.strafeT = 0.6 + g() * 1.1; ai.strafe = g() < 0.5 ? 1 : -1; } const want = def.want, push = ai.fleeT > 0 ? -1 : clamp((d - want) / 5, -1, 1); mx = ux * push - uy * ai.strafe * 0.85; my = uy * push + ux * ai.strafe * 0.85; }
      if (ai.seenT > sk.react / ai.skill && d < def.range * 1.02 && Math.abs(angDiff(a.aim, inp.aim)) < 0.16 && g() < sk.fire) inp.fire = def.auto ? true : !a.lastFire;
      if (a.hurtT > 2.8 && g() < 0.03) inp.dash = true;
    } else { if (follow()) inp.aim = Math.atan2(my, mx); else { ai.goalT = Math.min(ai.goalT, 0.2); } if (slot.clip < def.mag * 0.5 && ai.lostT > 1.5) inp.reload = true; }
    if (a.inStorm && a.dashCd <= 0 && (mx || my)) inp.dash = true;
    inp.mx = mx; inp.my = my;
  }
}

// What sits on top of the scene while you play: health, blasters, the map, the storm clock,
// who splatted whom. Drawn on its own 2D canvas so the text stays crisp.
import { WEAPONS, ITEMS } from './sim.js';
import { bakeMinimap, lootArt, hex, INK } from './art.js';
import { clamp } from './world.js';

const F = (px, w = 800, fam = 'Cairo') => `${w} ${px}px ${fam}, sans-serif`;
const MM = 0.5; // minimap pixels per metre
const mmss = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

export class Hud {
  constructor(canvas, world) { this.c = canvas; this.g = canvas.getContext('2d'); this.world = world; this.map = bakeMinimap(world, MM); this.feed = []; this.banner = null; this.icons = {}; this.hurtDir = []; this.resize(); }
  resize() { const d = Math.min(window.devicePixelRatio || 1, 2); this.W = window.innerWidth; this.H = window.innerHeight; this.c.width = this.W * d; this.c.height = this.H * d; this.d = d; }
  icon(k) { return (this.icons[k] ||= lootArt(k)); }
  say(text, sub = '', color = '#ffb703', time = 2.6) { this.banner = { text, sub, color, t: 0, time }; }
  onEvent(e, game, me) {
    if (e.t === 'ko') { this.feed.unshift({ a: e.a, by: e.by, storm: e.storm, t: 0, mine: me && (e.a === me || e.by === me) }); this.feed.length = Math.min(this.feed.length, 5);
      if (me && e.by === me && e.a !== me) this.say('Splat!', `${e.a.name} is out`, hex(me.color), 1.8);
      else if (game.alive === 5 || game.alive === 3 || game.alive === 2) this.say(game.alive === 2 ? 'Final two' : `${game.alive} left`, 'Stay dry', '#fff7e6', 1.8); }
    else if (e.t === 'zone') this.say(e.s === 'warn' ? 'Haboob rising' : 'The haboob is moving', e.s === 'warn' ? 'Head for the white ring' : 'Get inside the ring', '#ffb703');
    else if (e.t === 'hit' && e.a === me && e.by) this.hurtDir.push({ ang: Math.atan2(e.by.y - me.y, e.by.x - me.x), t: 0 });
  }
  pill(x, y, w, h, fill, a = 1) { const g = this.g; g.globalAlpha = a; g.beginPath(); g.roundRect(x, y, w, h, Math.min(h / 2, 16)); g.fillStyle = fill; g.fill(); g.globalAlpha = 1; g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); }
  text(s, x, y, font, fill = '#fff', align = 'left', stroke = 4) { const g = this.g; g.font = font; g.textAlign = align; g.textBaseline = 'middle'; if (stroke) { g.lineJoin = 'round'; g.lineWidth = stroke; g.strokeStyle = INK; g.strokeText(s, x, y); } g.fillStyle = fill; g.fillText(s, x, y); }

  draw(dt, game, me, view, mouse, watching) {
    const g = this.g, W = this.W, H = this.H; g.setTransform(this.d, 0, 0, this.d, 0, 0); g.clearRect(0, 0, W, H);
    for (const f of this.feed) f.t += dt; this.feed = this.feed.filter((f) => f.t < 6);
    if (!view) return; const z = game.zone, u = clamp(Math.min(W / 1280, H / 760), 0.78, 1.25);
    // ---- storm edge warning and hurt arrows ----
    if (me && me.alive) { if (me.inStorm) { const p = 0.3 + Math.sin(performance.now() / 160) * 0.12, gr = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.8); gr.addColorStop(0, 'rgba(214,150,60,0)'); gr.addColorStop(1, `rgba(214,130,40,${p})`); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
      if (me.hp < 30) { const p = 0.2 + Math.sin(performance.now() / 220) * 0.1, gr = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.85); gr.addColorStop(0, 'rgba(255,77,109,0)'); gr.addColorStop(1, `rgba(255,77,109,${p})`); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
      for (const h of this.hurtDir) { h.t += dt; const a = 1 - h.t / 0.9; if (a <= 0) continue; g.save(); g.translate(W / 2, H / 2); g.rotate(h.ang); g.globalAlpha = a; g.beginPath(); g.moveTo(150 * u, 0); g.lineTo(118 * u, -22 * u); g.lineTo(126 * u, 0); g.lineTo(118 * u, 22 * u); g.closePath(); g.fillStyle = '#ff4d6d'; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); g.restore(); } this.hurtDir = this.hurtDir.filter((h) => h.t < 0.9); }
    // ---- top left: who is left ----
    const p = 16; this.pill(p, p, 148 * u, 46 * u, '#fff7e6'); this.text(String(game.alive), p + 18 * u, p + 24 * u, F(28 * u, 800, 'Baloo'), INK, 'left', 0); this.text('still dry', p + 18 * u + (game.alive > 9 ? 38 : 22) * u, p + 24 * u, F(14 * u, 800), '#7a6a72', 'left', 0);
    if (me) { this.pill(p + 158 * u, p, 112 * u, 46 * u, '#fff7e6'); this.text(String(me.kills), p + 176 * u, p + 24 * u, F(28 * u, 800, 'Baloo'), '#0b7f7b', 'left', 0); this.text('splats', p + 176 * u + (me.kills > 9 ? 38 : 22) * u, p + 24 * u, F(14 * u, 800), '#7a6a72', 'left', 0); }
    // ---- top centre: the haboob clock ----
    { const moving = z.state === 'shrink', label = z.state === 'end' ? 'Last stand' : z.phase < 0 ? 'Haboob on the way' : moving ? 'Haboob closing in' : 'Haboob moves in', w = 250 * u, x = W / 2 - w / 2; this.pill(x, p, w, 46 * u, moving ? '#ffb703' : '#fff7e6');
      this.text(label, x + 18 * u, p + 24 * u, F(14.5 * u, 800), INK, 'left', 0); if (z.state !== 'end') this.text(mmss(z.t), x + w - 18 * u, p + 24 * u, F(24 * u, 800, 'Baloo'), INK, 'right', 0); }
    // ---- top right: map ----
    { const s = 210 * u, x = W - p - s, y = p, r0 = game.r0 * 1.12, cx = game.zone0x, cy = game.zone0y, k = s / (r0 * 2); g.save(); g.beginPath(); g.roundRect(x, y, s, s, 18); g.clip(); g.fillStyle = '#3aa6c2'; g.fillRect(x, y, s, s);
      g.drawImage(this.map, (cx - r0) * MM, (cy - r0) * MM, r0 * 2 * MM, r0 * 2 * MM, x, y, s, s); const X = (wx) => x + (wx - cx + r0) * k, Y = (wy) => y + (wy - cy + r0) * k;
      g.beginPath(); g.rect(x, y, s, s); g.arc(X(z.x), Y(z.y), Math.max(1, z.r * k), 0, 6.3, true); g.fillStyle = 'rgba(204,130,50,.62)'; g.fill('evenodd'); g.beginPath(); g.arc(X(z.x), Y(z.y), Math.max(1, z.r * k), 0, 6.3); g.lineWidth = 2; g.strokeStyle = '#fff3d0'; g.stroke();
      if (z.state !== 'end' && z.phase >= 0) { g.setLineDash([5, 4]); g.beginPath(); g.arc(X(z.nx), Y(z.ny), Math.max(1, z.nr * k), 0, 6.3); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); g.setLineDash([]); }
      const f = watching || me; if (f) { if (!me || !me.alive) for (const a of game.actors) if (a.alive && a !== f) { g.beginPath(); g.arc(X(a.x), Y(a.y), 3, 0, 6.3); g.fillStyle = hex(a.color); g.fill(); }
        g.save(); g.translate(X(f.x), Y(f.y)); g.rotate(f.aim); g.beginPath(); g.moveTo(8, 0); g.lineTo(-5, -5.5); g.lineTo(-2, 0); g.lineTo(-5, 5.5); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke(); g.restore(); }
      g.restore(); g.beginPath(); g.roundRect(x, y, s, s, 18); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); this.text(game.district, x + s / 2, y + s + 14 * u, F(13 * u, 800), '#fff', 'center', 4);
      // ---- feed under the map ----
      let fy = y + s + 36 * u; for (const f2 of this.feed) { const a = f2.t > 5 ? 6 - f2.t : Math.min(1, f2.t * 6), by = f2.storm || !f2.by ? 'The haboob' : f2.by.name, t = `${by}  ›  ${f2.a.name}`; g.font = F(13.5 * u, 800); const w = g.measureText(t).width + 26 * u; g.globalAlpha = a; g.beginPath(); g.roundRect(W - p - w, fy, w, 26 * u, 13 * u); g.fillStyle = f2.mine ? '#ffb703' : 'rgba(43,29,51,.78)'; g.fill(); g.fillStyle = f2.mine ? INK : '#fff'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(t, W - p - 13 * u, fy + 13.5 * u); g.globalAlpha = 1; fy += 31 * u; } }
    // ---- bottom: health, blasters ----
    if (me && me.alive) {
      const bw = 340 * u, bh = 26 * u, bx = W / 2 - bw / 2, by = H - p - bh - 4; this.pill(bx, by, bw, bh, 'rgba(43,29,51,.78)'); const hpw = (bw - 6) * clamp(me.hp / 100, 0, 1); if (hpw > 4) { g.beginPath(); g.roundRect(bx + 3, by + 3, hpw, bh - 6, (bh - 6) / 2); g.fillStyle = me.hp > 50 ? '#7bd843' : me.hp > 25 ? '#ffb703' : '#ff4d6d'; g.fill(); g.beginPath(); g.roundRect(bx + 8, by + 6, Math.max(0, hpw - 10), 4, 2); g.fillStyle = 'rgba(255,255,255,.4)'; g.fill(); }
      this.text(String(Math.ceil(me.hp)), W / 2, by + bh / 2 + 1, F(15 * u, 800), '#fff', 'center', 4);
      if (me.armor > 0) { const ay = by - 12 * u; this.pill(bx, ay, bw, 9 * u, 'rgba(43,29,51,.78)'); g.beginPath(); g.roundRect(bx + 2, ay + 2, (bw - 4) * me.armor / 100, 9 * u - 4, 3); g.fillStyle = '#3a86ff'; g.fill(); }
      // dash
      { const r = 21 * u, x = bx - r - 16 * u, y = by + bh / 2 - 2, q = clamp(1 - me.dashCd / 2.1, 0, 1); g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fillStyle = q >= 1 ? '#12a5a0' : 'rgba(43,29,51,.78)'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); if (q < 1) { g.beginPath(); g.arc(x, y, r - 5, -1.57, -1.57 + q * 6.283); g.lineWidth = 5; g.strokeStyle = '#2ec4b6'; g.stroke(); } this.text('DASH', x, y + 1, F(10.5 * u, 800), '#fff', 'center', 0); }
      if (me.boostT > 0) { const x = bx + bw + 16 * u; this.pill(x, by - 2, 88 * u, 30 * u, '#ffb703'); this.text(`Coffee ${Math.ceil(me.boostT)}`, x + 44 * u, by + 14 * u, F(13 * u, 800), INK, 'center', 0); }
      // slots
      const sw = 168 * u, sh = 62 * u; for (let i = 0; i < 2; i++) { const s = me.slots[i], x = W - p - sw, y = H - p - (2 - i) * (sh + 8) + 8, on = me.cur === i; this.pill(x, y, sw, sh, on ? '#fff7e6' : 'rgba(43,29,51,.6)', 1); this.text(String(i + 1), x + 12 * u, y + 14 * u, F(12 * u, 800), on ? '#7a6a72' : '#cfc3d0', 'left', 0);
        if (!s) { this.text('Empty', x + sw / 2, y + sh / 2, F(14 * u, 700), '#cfc3d0', 'center', 0); continue; } const d = WEAPONS[s.w]; if (s.w !== 'pistol') g.drawImage(this.icon(s.w), x + 14 * u, y + 6 * u, 50 * u, 50 * u); else { g.beginPath(); g.roundRect(x + 24 * u, y + 24 * u, 30 * u, 13 * u, 5); g.fillStyle = '#ffb703'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke(); }
        this.text(d.name, x + 68 * u, y + 20 * u, F(13.5 * u, 800), on ? INK : '#fff', 'left', 0); this.text(String(s.clip), x + 68 * u, y + 43 * u, F(22 * u, 800, 'Baloo'), on ? (s.clip ? '#0b7f7b' : '#ff4d6d') : '#fff', 'left', 0); g.font = F(22 * u, 800, 'Baloo'); const cw = g.measureText(String(s.clip)).width; this.text(s.w === 'pistol' ? '/ ∞' : `/ ${me.paint}`, x + 74 * u + cw, y + 44 * u, F(13 * u, 800), on ? '#7a6a72' : '#cfc3d0', 'left', 0); }
      // pick-up prompt
      let near = null, nd = 3.2; for (const it of game.loot) { if (!WEAPONS[it.kind] || me.slots.some((s) => s && s.w === it.kind)) continue; const d = Math.hypot(it.x - me.x, it.y - me.y); if (d < nd) { near = it; nd = d; } }
      if (near && me.slots[1]) { const t = `Swap for ${WEAPONS[near.kind].name}`; g.font = F(15 * u, 800); const w = g.measureText(t).width + 70 * u, x = W / 2 - w / 2, y = H * 0.5 + 74 * u; this.pill(x, y, w, 36 * u, '#fff7e6'); g.beginPath(); g.roundRect(x + 10 * u, y + 6 * u, 26 * u, 24 * u, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.stroke(); this.text('E', x + 23 * u, y + 19 * u, F(14 * u, 800), INK, 'center', 0); this.text(t, x + 46 * u, y + 19 * u, F(15 * u, 800), INK, 'left', 0); }
      else if (me.inStorm) this.text('You are in the haboob! Run to the ring', W / 2, H * 0.5 + 92 * u, F(18 * u, 800), '#ffe066', 'center', 5);
      else if (me.slots[me.cur].clip === 0 && me.reloadT <= 0 && me.slots[me.cur].w !== 'pistol' && me.paint === 0) this.text('Out of paint: find a can or press Q', W / 2, H * 0.5 + 92 * u, F(17 * u, 800), '#fff', 'center', 5);
      // arrow to the ring when it is off screen
      if (z.phase >= 0 && z.state !== 'end') { const dx = z.nx - me.x, dy = z.ny - me.y, d = Math.hypot(dx, dy); if (d > z.nr) { const a = Math.atan2(dy, dx), R2 = Math.min(W, H) * 0.36; g.save(); g.translate(W / 2 + Math.cos(a) * R2, H / 2 + Math.sin(a) * R2); g.rotate(a); g.beginPath(); g.moveTo(16, 0); g.lineTo(-8, -11); g.lineTo(-3, 0); g.lineTo(-8, 11); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); g.restore(); this.text(`${Math.round(d - z.nr)} m`, W / 2 + Math.cos(a) * (R2 - 34), H / 2 + Math.sin(a) * (R2 - 34), F(13 * u, 800), '#fff', 'center', 4); } }
      // crosshair
      if (mouse) { const s = me.slots[me.cur], d = WEAPONS[s.w], sp = 9 + d.spread * 110 + me.recoil * 16, x = mouse.x, y = mouse.y; g.lineCap = 'round'; for (const [col, lw] of [[INK, 5.5], ['#fff', 2.5]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.moveTo(x + Math.cos(a) * sp, y + Math.sin(a) * sp); g.lineTo(x + Math.cos(a) * (sp + 8), y + Math.sin(a) * (sp + 8)); } g.stroke(); } g.beginPath(); g.arc(x, y, 2.4, 0, 6.3); g.fillStyle = hex(me.color); g.fill(); g.lineWidth = 1.5; g.strokeStyle = INK; g.stroke();
        if (me.reloadT > 0) { g.beginPath(); g.arc(x, y, sp + 16, -1.57, -1.57 + (1 - me.reloadT / d.reload) * 6.283); g.lineWidth = 4; g.strokeStyle = '#ffb703'; g.stroke(); this.text('Refilling', x, y + sp + 34, F(12 * u, 800), '#fff', 'center', 4); } }
    } else if (watching) { this.text(`Watching ${watching.name}`, W / 2, H - 46, F(18 * u, 800), '#fff', 'center', 5); }
    // ---- banner ----
    const b = this.banner; if (b) { b.t += dt; if (b.t > b.time) this.banner = null; else { const q = Math.min(1, b.t / 0.18), out = Math.min(1, (b.time - b.t) / 0.3), s = (1.35 - 0.35 * q) * u; g.save(); g.globalAlpha = Math.min(q, out); g.translate(W / 2, H * 0.24); g.rotate(-0.035); g.scale(s, s); this.text(b.text, 0, 0, F(58, 800, 'Baloo'), b.color, 'center', 12); if (b.sub) this.text(b.sub, 0, 44, F(19, 800), '#fff', 'center', 6); g.restore(); } }
  }
}

// All the pictures in the game are drawn here in code, once, onto small canvases:
// characters, blasters, loot, trees, paint splats, the ground and the minimap.
// Cel look: flat colour, one hard shadow tone, a bold ink outline, a small highlight.
import { BUCKET } from './world.js';

export const INK = '#2b1d33';
export const PPM = 40; // pixels per metre for character art
export const hex = (c) => '#' + c.toString(16).padStart(6, '0');
export const mix = (c, d, t) => { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255, R = (d >> 16) & 255, G = (d >> 8) & 255, B = d & 255; return (Math.round(r + (R - r) * t) << 16) | (Math.round(g + (G - g) * t) << 8) | Math.round(b + (B - b) * t); };
export const SKINS = [0x8d5a3b, 0xa36b45, 0x6f4428, 0xc08a5a];
const SHADE = 0x3b2a5c; // shadows lean to purple, never black

export function cv(w, h) { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; }
const hashf = (n) => { let t = (n * 2654435761) >>> 0; t ^= t >>> 15; t = Math.imul(t, 2246822519) >>> 0; t ^= t >>> 13; return (t >>> 0) / 4294967296; };
function art(wm, hm, draw, ppm = PPM) { const c = cv(wm * ppm, hm * ppm), g = c.getContext('2d'); g.scale(ppm, ppm); g.translate(wm / 2, hm / 2); g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 0.1; draw(g); return c; }
const blob = (g, x, y, rx, ry, rot = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, 6.2832); };
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
// fill + hard shadow on the lower right + outline
function cel(g, path, color, shadow = 0.24, ox = 0.12, oy = 0.14) { path(); g.fillStyle = hex(color); g.fill(); g.save(); path(); g.clip(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = hex(mix(color, SHADE, shadow + 0.2)); g.beginPath(); g.rect(-9, -9, 18, 18); g.fill(); g.translate(-ox, -oy); path(); g.fillStyle = hex(color); g.fill(); g.restore(); path(); g.stroke(); }

export const bodyArt = (color) => art(2.6, 2.6, (g) => { // faces +x
  cel(g, () => rr(g, -0.98, -0.42, 0.5, 0.84, 0.2), 0x6d6875); // paint tank on the back
  rr(g, -0.9, -0.3, 0.22, 0.6, 0.1); g.fillStyle = hex(color); g.fill(); g.lineWidth = 0.06; g.stroke(); g.lineWidth = 0.1;
  cel(g, () => blob(g, 0, 0, 0.6, 0.86), color); // shoulders
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 0.09; g.beginPath(); g.ellipse(0, 0, 0.42, 0.68, 0, 3.5, 4.6); g.stroke(); g.strokeStyle = INK;
});
export const headArt = (skin, hat, color) => art(1.7, 1.7, (g) => {
  const sk = SKINS[skin];
  if (hat === 3) cel(g, () => blob(g, 0, 0, 0.72, 0.72), 0xe9c46a, 0.2); // straw hat brim
  cel(g, () => blob(g, 0, 0, 0.5, 0.5), sk);
  if (hat === 0) { cel(g, () => { g.beginPath(); g.arc(-0.04, 0, 0.5, 0.9, 5.38); g.closePath(); }, color); cel(g, () => rr(g, 0.2, -0.3, 0.42, 0.6, 0.16), mix(color, 0xffffff, 0.25), 0.2, 0.05, 0.06); } // cap with brim
  else if (hat === 1) { cel(g, () => blob(g, -0.05, 0, 0.5, 0.52), 0xfdfaf2, 0.14); g.lineWidth = 0.055; g.strokeStyle = '#c9c0b0'; for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(-0.05, 0, 0.36 - i * 0.12, 0.4 - i * 0.12, 0.5, 0.4 + i, 3.6 + i); g.stroke(); } } // imma (turban)
  else if (hat === 2) { cel(g, () => { g.beginPath(); g.arc(0, 0, 0.56, 0.75, 5.53); g.closePath(); }, mix(color, 0xffffff, 0.15)); } // headscarf
  else if (hat === 3) { cel(g, () => blob(g, 0, 0, 0.44, 0.44), 0xf4d58d, 0.18); g.lineWidth = 0.09; g.strokeStyle = hex(color); blob(g, 0, 0, 0.44, 0.44); g.stroke(); }
  else { cel(g, () => { g.beginPath(); g.arc(-0.06, 0, 0.5, 1.1, 5.18); g.closePath(); }, 0x2a1f2d, 0.1); cel(g, () => blob(g, -0.5, 0, 0.2, 0.2), 0x2a1f2d, 0.1); } // hair with a bun
});
export const footArt = () => art(0.8, 0.6, (g) => cel(g, () => blob(g, 0, 0, 0.3, 0.19), 0x4a3f55, 0.2, 0.04, 0.04));
// arms and blaster, shoulder line at x = 0, pointing +x
export const armsArt = (skin, w, color) => art(4.4, 2, (g) => {
  const sk = SKINS[skin], toy = { pistol: 0xffb703, sprayer: 0x2ec4b6, burst: 0xff7a1a, long: 0x8e7dff, lobber: 0xf15bb5 }[w];
  const len = { pistol: 0.75, sprayer: 1.15, burst: 0.95, long: 1.75, lobber: 1.1 }[w], gx = 0.55;
  g.lineWidth = 0.34; g.strokeStyle = INK; g.beginPath(); g.moveTo(0.05, -0.62); g.lineTo(gx + 0.25, -0.12); g.moveTo(0.05, 0.62); g.lineTo(gx + (w === 'pistol' ? 0.2 : 0.62), 0.14); g.stroke();
  g.lineWidth = 0.19; g.strokeStyle = hex(color); g.stroke(); g.strokeStyle = INK; g.lineWidth = 0.1;
  if (w === 'burst') cel(g, () => { g.beginPath(); g.moveTo(gx, -0.2); g.lineTo(gx + len, -0.42); g.lineTo(gx + len, 0.42); g.lineTo(gx, 0.2); g.closePath(); }, toy);
  else if (w === 'lobber') { cel(g, () => rr(g, gx, -0.3, len, 0.6, 0.22), toy); cel(g, () => blob(g, gx + len, 0, 0.14, 0.33), 0x2a1f2d, 0.1); }
  else { cel(g, () => rr(g, gx, -0.17, len, 0.34, 0.12), toy); cel(g, () => rr(g, gx + len - 0.05, -0.09, 0.28, 0.18, 0.06), 0xfdfaf2, 0.15); if (w !== 'pistol') cel(g, () => blob(g, gx + 0.3, 0, 0.3, 0.3), mix(toy, 0xffffff, 0.45), 0.2); if (w === 'long') cel(g, () => rr(g, gx + 0.7, -0.3, 0.42, 0.16, 0.06), 0x4a3f55, 0.2); }
  cel(g, () => blob(g, gx + 0.25, -0.14, 0.17, 0.17), sk, 0.2, 0.04, 0.04); cel(g, () => blob(g, gx + (w === 'pistol' ? 0.2 : 0.62), 0.16, 0.17, 0.17), sk, 0.2, 0.04, 0.04);
});
export const MUZZLE = { pistol: 1.5, sprayer: 1.9, burst: 1.6, long: 2.5, lobber: 1.8 };

export function lootArt(kind) { return art(2.4, 2.4, (g) => {
  const tile = { sprayer: 0x2ec4b6, burst: 0xff7a1a, long: 0x8e7dff, lobber: 0xf15bb5, paint: 0xffffff, karkade: 0xffffff, jabana: 0xffffff, raincoat: 0xffffff }[kind];
  g.lineWidth = 0.11; cel(g, () => rr(g, -0.95, -0.95, 1.9, 1.9, 0.5), kind in { sprayer: 1, burst: 1, long: 1, lobber: 1 } ? mix(tile, 0xffffff, 0.72) : 0xfff7e6, 0.12, 0.08, 0.08); g.lineWidth = 0.09;
  if (kind === 'paint') { cel(g, () => rr(g, -0.45, -0.38, 0.9, 0.92, 0.12), 0xcfd8dc); cel(g, () => blob(g, 0, -0.38, 0.45, 0.16), 0xff4d6d, 0.1); g.fillStyle = '#ff4d6d'; rr(g, 0.12, -0.3, 0.2, 0.62, 0.1); g.fill(); g.beginPath(); g.arc(0, -0.5, 0.42, 3.4, 6.0); g.stroke(); }
  else if (kind === 'karkade') { cel(g, () => { g.beginPath(); g.moveTo(-0.4, -0.5); g.lineTo(0.4, -0.5); g.lineTo(0.28, 0.62); g.lineTo(-0.28, 0.62); g.closePath(); }, 0xc9184a, 0.2); g.fillStyle = 'rgba(255,255,255,.5)'; rr(g, -0.26, -0.36, 0.12, 0.7, 0.05); g.fill(); g.lineWidth = 0.1; g.strokeStyle = '#12a5a0'; g.beginPath(); g.moveTo(0.1, -0.2); g.lineTo(0.42, -0.86); g.stroke(); g.strokeStyle = INK; }
  else if (kind === 'jabana') { cel(g, () => blob(g, 0, 0.22, 0.5, 0.44), 0xb5651d); cel(g, () => rr(g, -0.12, -0.62, 0.24, 0.5, 0.08), 0xb5651d); g.beginPath(); g.moveTo(0.4, 0.05); g.quadraticCurveTo(0.8, -0.1, 0.72, -0.5); g.stroke(); cel(g, () => blob(g, 0, -0.66, 0.2, 0.09), 0xe9c46a, 0.1); }
  else if (kind === 'raincoat') { cel(g, () => { g.beginPath(); g.moveTo(-0.3, -0.6); g.lineTo(0.3, -0.6); g.lineTo(0.72, -0.2); g.lineTo(0.5, 0.05); g.lineTo(0.4, -0.05); g.lineTo(0.42, 0.66); g.lineTo(-0.42, 0.66); g.lineTo(-0.4, -0.05); g.lineTo(-0.5, 0.05); g.lineTo(-0.72, -0.2); g.closePath(); }, 0x3a86ff); g.beginPath(); g.moveTo(0, -0.6); g.lineTo(0, 0.66); g.stroke(); cel(g, () => blob(g, 0, -0.62, 0.22, 0.14), 0x2667cc, 0.1); }
  else { g.rotate(-0.5); g.scale(0.82, 0.82); const len = { sprayer: 1.15, burst: 0.95, long: 1.6, lobber: 1.1 }[kind], x0 = -len / 2 - 0.1;
    if (kind === 'burst') cel(g, () => { g.beginPath(); g.moveTo(x0, -0.2); g.lineTo(x0 + len, -0.42); g.lineTo(x0 + len, 0.42); g.lineTo(x0, 0.2); g.closePath(); }, tile);
    else if (kind === 'lobber') cel(g, () => rr(g, x0, -0.3, len, 0.6, 0.22), tile);
    else { cel(g, () => rr(g, x0, -0.17, len, 0.34, 0.12), tile); cel(g, () => blob(g, x0 + 0.3, 0, 0.3, 0.3), mix(tile, 0xffffff, 0.45), 0.2); cel(g, () => rr(g, x0 + len - 0.05, -0.09, 0.28, 0.18, 0.06), 0xfdfaf2, 0.15); }
    cel(g, () => rr(g, x0 + 0.1, 0.1, 0.24, 0.5, 0.08), 0x4a3f55, 0.2); }
}); }

// white shapes that the renderer tints
export function fxArt() {
  const soft = (r, stops) => { const c = cv(r * 2, r * 2), g = c.getContext('2d'), gr = g.createRadialGradient(r, r, 0, r, r, r); for (const [o, a] of stops) gr.addColorStop(o, `rgba(255,255,255,${a})`); g.fillStyle = gr; g.fillRect(0, 0, r * 2, r * 2); return c; };
  const out = { glow: soft(64, [[0, 1], [0.35, 0.55], [1, 0]]), puff: soft(64, [[0, 0.9], [0.6, 0.6], [1, 0]]), shadow: soft(48, [[0, 0.55], [0.7, 0.4], [1, 0]]) };
  { const c = cv(64, 64), g = c.getContext('2d'); g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 27, 0, 6.3); g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke(); g.fillStyle = 'rgba(255,255,255,.01)'; out.drop = c; }
  { const c = cv(64, 64), g = c.getContext('2d'); g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 30, 0, 6.3); g.fill(); out.dot = c; }
  { const c = cv(128, 128), g = c.getContext('2d'); g.strokeStyle = '#fff'; g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 56, 0, 6.3); g.stroke(); out.ring = c; }
  { const c = cv(96, 96), g = c.getContext('2d'); g.translate(48, 48); g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 9 : 46; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); out.star = c; }
  { const c = cv(128, 16), g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, '#fff'); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 8); g.lineTo(128, 0); g.lineTo(128, 16); g.closePath(); g.fill(); out.streak = c; }
  out.splats = [0, 1, 2, 3, 4, 5].map((v) => { const c = cv(160, 160), g = c.getContext('2d'); g.translate(80, 80); g.fillStyle = '#fff'; const rnd = (i) => hashf(v * 97 + i * 13 + 5);
    g.beginPath(); const n = 11; for (let i = 0; i <= n; i++) { const a = (i % n) / n * 6.2832, r = 26 + rnd(i % n) * 20, a2 = ((i + 0.5) % n) / n * 6.2832, r2 = 20 + rnd((i % n) + 40) * 10; if (!i) g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.quadraticCurveTo(Math.cos(a2 - 0.28) * (r + 12), Math.sin(a2 - 0.28) * (r + 12), Math.cos(a2) * r2, Math.sin(a2) * r2); const a3 = ((i + 1) % n) / n * 6.2832, r3 = 26 + rnd((i + 1) % n) * 20; g.quadraticCurveTo(Math.cos(a2 + 0.2) * r2, Math.sin(a2 + 0.2) * r2, Math.cos(a3) * r3, Math.sin(a3) * r3); } g.fill();
    for (let i = 0; i < 9; i++) { const a = rnd(i + 70) * 6.2832, d = 46 + rnd(i + 80) * 28, r = 2.5 + rnd(i + 90) * 7; g.beginPath(); g.ellipse(Math.cos(a) * d, Math.sin(a) * d, r * 1.5, r, a, 0, 6.3); g.fill(); } return c; });
  return out;
}

export function treeArt(v) { return art(4.2, 4.2, (g) => { g.lineWidth = 0.14;
  if (v === 3) { for (let i = 0; i < 9; i++) { const a = i / 9 * 6.2832 + 0.2; cel(g, () => { g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(a - 0.35) * 1.3, Math.sin(a - 0.35) * 1.3, Math.cos(a) * 1.9, Math.sin(a) * 1.9); g.quadraticCurveTo(Math.cos(a + 0.35) * 1.3, Math.sin(a + 0.35) * 1.3, 0, 0); }, i % 2 ? 0x5fa83a : 0x7cc04a, 0.18, 0.06, 0.08); } cel(g, () => blob(g, 0, 0, 0.3, 0.3), 0x8a6a3a, 0.2); return; }
  const base = [0x5aa850, 0x6dbb55, 0x4c9a5e][v]; const lobes = [[0, 0, 1.25], [-0.85, -0.35, 0.85], [0.8, -0.5, 0.8], [0.6, 0.75, 0.85], [-0.7, 0.75, 0.8]];
  g.beginPath(); for (const [x, y, r] of lobes) { g.moveTo(x + r + 0.07, y); g.arc(x, y, r + 0.07, 0, 6.3); } g.fillStyle = INK; g.fill();
  for (const [x, y, r] of lobes) { blob(g, x, y, r, r); g.fillStyle = hex(mix(base, SHADE, 0.36)); g.fill(); }
  for (const [x, y, r] of lobes) { blob(g, x - 0.14, y - 0.18, r * 0.86, r * 0.86); g.fillStyle = hex(base); g.fill(); }
  for (const [x, y, r] of lobes.slice(0, 3)) { blob(g, x - 0.3, y - 0.36, r * 0.36, r * 0.3, -0.5); g.fillStyle = hex(mix(base, 0xffffff, 0.32)); g.fill(); }
}, 32); }

// ---------- the ground, baked a bucket at a time ----------
const poly = (g, p) => { g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); };
const SUN = [0.62, 0.5]; // shadows fall to the south-east
export function bakeGround(world, bx, by, ppm) {
  const S = BUCKET, c = cv(S * ppm, S * ppm), g = c.getContext('2d'), x0 = bx * S, y0 = by * S, x1 = x0 + S, y1 = y0 + S, M = 34;
  g.scale(ppm, ppm); g.translate(-x0, -y0); g.lineJoin = 'round'; g.lineCap = 'round';
  g.fillStyle = '#efd9a7'; g.fillRect(x0, y0, S, S);
  for (let i = 0; i < 26; i++) { const k = (bx * 73856093) ^ (by * 19349663) ^ (i * 83492791); blob(g, x0 + hashf(k) * S, y0 + hashf(k + 1) * S, 2 + hashf(k + 2) * 7, 1.5 + hashf(k + 3) * 4, hashf(k + 4) * 3); g.fillStyle = i % 3 ? 'rgba(214,180,120,.26)' : 'rgba(255,240,205,.4)'; g.fill(); }
  for (const gr of world.green) { g.beginPath(); poly(g, gr.p); g.closePath(); g.fillStyle = gr.t === 2 ? '#8fcf6e' : gr.t === 3 ? '#b8d56f' : '#a4d77e'; g.fill(); g.lineWidth = 0.5; g.strokeStyle = gr.t === 3 ? '#8fb04e' : '#7fbb5c'; g.stroke();
    if (gr.t === 3) { g.save(); g.clip(); g.strokeStyle = 'rgba(110,150,60,.5)'; g.lineWidth = 0.7; g.beginPath(); for (let x = Math.floor(x0 / 4) * 4 - S; x < x1 + S; x += 4) { g.moveTo(x, y0 - 2); g.lineTo(x + S * 0.4, y1 + 2); } g.stroke(); g.restore(); } }
  // wet sand along the river (the water itself is drawn live, on top)
  g.beginPath(); for (const r of world.water) { poly(g, r); g.closePath(); } g.lineWidth = 9; g.strokeStyle = '#d9bd84'; g.stroke(); g.lineWidth = 4; g.strokeStyle = '#c4a56e'; g.stroke();
  const near = world.roads.filter((r) => !r.b && r.x1 > x0 - 2 && r.x0 < x1 + 2 && r.y1 > y0 - 2 && r.y0 < y1 + 2).sort((a, b) => a.c - b.c);
  const pass = (r, w, col, dash) => { g.beginPath(); poly(g, r.p); g.lineWidth = w; g.strokeStyle = col; g.setLineDash(dash || []); g.stroke(); };
  for (const r of near) pass(r, r.w + 1.5, r.c >= 2 ? '#8d8494' : r.c === 1 ? '#c9a971' : 'rgba(170,140,90,.5)');
  for (const r of near) pass(r, r.w, r.c >= 2 ? '#b9b3c2' : r.c === 1 ? '#e3c995' : '#f3e3bd');
  for (const r of near) if (r.c >= 2) { pass(r, 0.22, 'rgba(255,255,255,.85)', [2.2, 2.6]); if (r.c === 3) { pass(r, r.w - 1.2, 'rgba(255,255,255,.0)'); } }
  g.setLineDash([]);
  // shadows of buildings and trees, flattened to one tone
  const sc = cv(S * ppm, S * ppm), s = sc.getContext('2d'); s.scale(ppm, ppm); s.translate(-x0, -y0); s.fillStyle = '#3b2a5c'; s.strokeStyle = '#3b2a5c'; s.lineJoin = 'round';
  for (let j = Math.max(0, by - 1); j <= Math.min(world.bh - 1, by + 1); j++) for (let i = Math.max(0, bx - 1); i <= Math.min(world.bw - 1, bx + 1); i++) { const bk = world.buckets[j * world.bw + i];
    for (const b of bk.b) { if (b.x1 < x0 - M || b.x0 > x1 + 2 || b.y1 < y0 - M || b.y0 > y1 + 2) continue; const l = Math.min(b.h, 30) * 0.62, ox = SUN[0] * l, oy = SUN[1] * l, p = b.p; s.beginPath(); poly(s, p); s.closePath(); s.fill(); s.save(); s.translate(ox, oy); s.beginPath(); poly(s, p); s.closePath(); s.fill(); s.restore();
      s.beginPath(); for (let k = 0; k < p.length; k += 2) { const n = (k + 2) % p.length; s.moveTo(p[k], p[k + 1]); s.lineTo(p[n], p[n + 1]); s.lineTo(p[n] + ox, p[n + 1] + oy); s.lineTo(p[k] + ox, p[k + 1] + oy); s.closePath(); } s.fill(); }
    for (const t of bk.t) { blob(s, t.x + SUN[0] * 2.4, t.y + SUN[1] * 2.4, t.r * 1.05, t.r * 0.95); s.fill(); } }
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.27; g.drawImage(sc, 0, 0); g.restore();
  return c;
}

export function bakeMinimap(world, s) { // s = pixels per metre
  const c = cv(world.w * s, world.h * s), g = c.getContext('2d'); g.scale(s, s); g.lineJoin = 'round'; g.lineCap = 'round';
  g.fillStyle = '#f1dcae'; g.fillRect(0, 0, world.w, world.h);
  for (const gr of world.green) { g.beginPath(); poly(g, gr.p); g.closePath(); g.fillStyle = '#a9d683'; g.fill(); }
  g.beginPath(); for (const r of world.water) { poly(g, r); g.closePath(); } g.fillStyle = '#3aa6c2'; g.fill('evenodd');
  for (const r of world.roads) { g.beginPath(); poly(g, r.p); g.lineWidth = Math.max(r.w, 5); g.strokeStyle = r.b ? '#fff' : r.c >= 2 ? '#fffaf0' : '#f8ebcd'; g.stroke(); }
  for (const b of world.buildings) { g.beginPath(); poly(g, b.p); g.closePath(); g.fillStyle = b.k === 2 ? '#ff7a1a' : b.k === 1 ? '#b4aeb4' : '#cfa56f'; g.fill(); }
  return c;
}

// The scene, drawn with PixiJS (WebGL). The match logic knows nothing about this file:
// it reads the game's state every frame and the game's events for effects.
import { Application, Container, Sprite, Texture, CanvasSource, Mesh, Geometry, Shader, Graphics, Text } from 'pixi.js';
import earcut from 'earcut';
import * as A from './art.js';
import { BUCKET, clamp, mulberry } from './world.js';
import { WEAPONS } from './sim.js';

const GROUND_PPM = 12, INK = 0x2b1d33, SHADE = 0x3b2a5c, PARALLAX = 0.004;
const NOISE = `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.,0.)), f.x), mix(hash(i + vec2(0.,1.)), hash(i + vec2(1.,1.)), f.x), f.y); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return v; }`;
const VERT = (extra, body) => `#version 300 es
in vec2 aPosition; ${extra}
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
out vec2 vW;
void main(){ vec2 p = aPosition; ${body} vW = aPosition; gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(p, 1.0)).xy, 0.0, 1.0); }`;
const rgb = (c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
const tex = (canvas) => new Texture({ source: new CanvasSource({ resource: canvas, autoGenerateMipmaps: true, scaleMode: 'linear' }) });

export class Renderer {
  async init(canvas, world) {
    this.world = world; this.app = new Application();
    await this.app.init({ canvas, resizeTo: window, antialias: true, preference: 'webgl', background: 0xefd9a7, resolution: Math.min(window.devicePixelRatio || 1, 1.5), autoDensity: true, powerPreference: 'high-performance', autoStart: false });
    const L = (this.L = {}); this.root = new Container(); this.app.stage.addChild(this.root);
    for (const n of ['ground', 'decals', 'water', 'bridges', 'ring', 'loot', 'low', 'actors', 'shots', 'fx', 'buildings', 'trees', 'tags', 'storm']) this.root.addChild((L[n] = new Container()));
    this.cam = { x: world.w / 2, y: world.h / 2, zoom: 16, view: 46, trauma: 0, kx: 0, ky: 0 }; this.t = 0; this.rng = mulberry(7);
    this.fx = A.fxArt(); this.T = {}; for (const k of ['glow', 'puff', 'shadow', 'drop', 'dot', 'ring', 'star', 'streak']) this.T[k] = tex(this.fx[k]); this.T.splats = this.fx.splats.map(tex);
    this.cache = new Map(); this.chunks = new Map(); this.treeBuckets = new Map(); this.views = new Map(); this.lootViews = new Map(); this.shotPool = []; this.parts = []; this.partPool = []; this.decalList = []; this.nums = [];
    this.buildWater(); this.buildBridges(); this.buildBuildings(); this.buildStorm(); this.buildLabels();
    this.ringG = new Graphics(); L.ring.addChild(this.ringG);
    // screen overlays: warm evening light, soft dark corners, a flash for big moments
    const grade = (this.grade = new Sprite(Texture.WHITE)); grade.blendMode = 'multiply'; grade.tint = 0xffd9a8; grade.alpha = 0; this.app.stage.addChild(grade);
    const vc = A.cv(256, 256), vg = vc.getContext('2d'), gr = vg.createRadialGradient(128, 128, 70, 128, 128, 182); gr.addColorStop(0, 'rgba(43,29,51,0)'); gr.addColorStop(1, 'rgba(43,29,51,.3)'); vg.fillStyle = gr; vg.fillRect(0, 0, 256, 256);
    this.vig = new Sprite(Texture.from(vc)); this.app.stage.addChild(this.vig);
    this.flash = new Sprite(Texture.WHITE); this.flash.alpha = 0; this.app.stage.addChild(this.flash);
    return this;
  }
  texOf(key, make) { let t = this.cache.get(key); if (!t) { t = tex(make()); this.cache.set(key, t); } return t; }
  get W() { return this.app.screen.width; } get H() { return this.app.screen.height; }
  toWorld(sx, sy) { return [this.cam.x + (sx - this.W / 2) / this.cam.zoom, this.cam.y + (sy - this.H / 2) / this.cam.zoom]; }

  // ---------- static scenery ----------
  mesh(layer, pos, idx, attrs, vert, frag, uniforms) {
    const geometry = new Geometry({ attributes: { aPosition: { buffer: new Float32Array(pos), format: 'float32x2' }, ...attrs }, indexBuffer: new Uint32Array(idx) });
    const shader = Shader.from({ gl: { vertex: vert, fragment: frag }, resources: { u: uniforms } });
    const m = new Mesh({ geometry, shader }); m.cullable = false; layer.addChild(m); return shader.resources.u.uniforms;
  }
  buildWater() {
    const w = this.world; if (!w.water.length) return;
    const area = (p) => { let a = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; } return Math.abs(a / 2); };
    const rings = w.water.slice().sort((a, b) => area(b) - area(a)); const data = [], holes = []; for (const r of rings) { if (data.length) holes.push(data.length / 2); for (const v of r) data.push(v); }
    this.uWater = this.mesh(this.L.water, data, earcut(data, holes), {}, VERT('', ''), `#version 300 es
precision highp float; in vec2 vW; out vec4 fragColor; uniform float uT; uniform float uDusk; ${NOISE}
void main(){
  vec2 flow = vec2(uT * 0.9, uT * 0.12);
  float n = fbm(vW * 0.045 + flow * 0.05) * 0.65 + noise(vW * 0.16 - flow * 0.11) * 0.35;
  vec3 deep = vec3(0.07, 0.47, 0.60), mid = vec3(0.14, 0.60, 0.70), lite = vec3(0.36, 0.78, 0.80);
  vec3 c = mix(deep, mid, smoothstep(0.42, 0.44, n)); c = mix(c, lite, smoothstep(0.60, 0.62, n));
  float glint = smoothstep(0.80, 0.84, noise(vec2(vW.x * 0.35 - uT * 0.5, vW.y * 1.7))) * smoothstep(0.5, 0.7, n);
  c += glint * 0.35; c = mix(c, c * vec3(1.18, 0.86, 0.72) + vec3(0.10, 0.02, 0.0), uDusk * 0.55);
  fragColor = vec4(c, 1.0);
}`, { uT: { value: 0, type: 'f32' }, uDusk: { value: 0, type: 'f32' } });
    const g = new Graphics(), g2 = (this.foam = new Graphics());
    for (const r of w.water) { g.poly(Array.from(r), true).stroke({ width: 2.6, color: 0xbfeef0, alpha: 0.5, join: 'round' }); g2.poly(Array.from(r), true).stroke({ width: 0.9, color: 0xffffff, alpha: 0.95, join: 'round' }); }
    this.L.water.addChild(g, g2);
  }
  buildBridges() {
    const g = new Graphics(); const path = (r, ox, oy) => { g.moveTo(r.p[0] + ox, r.p[1] + oy); for (let i = 2; i < r.p.length; i += 2) g.lineTo(r.p[i] + ox, r.p[i + 1] + oy); };
    const br = this.world.roads.filter((r) => r.b);
    for (const r of br) { path(r, 3.2, 2.6); g.stroke({ width: r.w + 2, color: 0x0b3b52, alpha: 0.28, cap: 'butt' }); }
    for (const r of br) { path(r, 0, 0); g.stroke({ width: r.w + 2.2, color: 0x5d5468, cap: 'butt' }); }
    for (const r of br) { path(r, 0, 0); g.stroke({ width: r.w + 0.6, color: 0xfdf6e6, cap: 'butt' }); }
    for (const r of br) { path(r, 0, 0); g.stroke({ width: Math.max(1, r.w - 1.2), color: 0xcfc8d6, cap: 'butt' }); }
    this.L.bridges.addChild(g);
  }
  buildBuildings() {
    const pos = [], hgt = [], col = [], idx = []; const rng = mulberry(99); let nv = 0;
    const v = (x, y, h, c) => { pos.push(x, y); hgt.push(h); col.push(c[0], c[1], c[2]); return nv++; };
    const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
    const flatPoly = (p, h, c, sx = 1, cx = 0, cy = 0) => { const base = nv; for (let i = 0; i < p.length; i += 2) v(cx + (p[i] - cx) * sx, cy + (p[i + 1] - cy) * sx, h, c); for (const t of earcut(p)) idx.push(base + t); };
    const disc = (x, y, r, h, c, n = 14) => { const base = nv; v(x, y, h, c); for (let i = 0; i < n; i++) v(x + Math.cos(i / n * 6.2832) * r, y + Math.sin(i / n * 6.2832) * r, h, c); for (let i = 0; i < n; i++) idx.push(base, base + 1 + i, base + 1 + (i + 1) % n); };
    const box = (x, y, s, h, c) => { quad(v(x - s, y - s, h, c), v(x + s, y - s, h, c), v(x + s, y + s, h, c), v(x - s, y + s, h, c)); };
    const mixc = (c, d, t) => rgb(A.mix(c, d, t)), ink = rgb(INK);
    const ROOFS = [0xf3e2bd, 0xead0a0, 0xe6b98a, 0xf6efe0, 0xd9a273, 0xe8d9c0, 0xf0c9a8, 0xdcc7a1, 0xcfd8dc, 0xd98b6a, 0xf3e2bd, 0xf6efe0];
    const STYLE = { tower: 0x8fd6ec, hall: 0xfdfaf2, museum: 0xf6efe0, hotel: 0xd8604a, mosque: 0xf2e3c4, church: 0xeccdbb, mall: 0xa9d9ea };
    for (const b of this.world.buildings.slice().sort((p, q) => p.h - q.h)) {
      const p = b.p, n = p.length / 2, H = Math.min(b.h, b.s === 'tower' ? 44 : 26); let area = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; area += p[i] * p[j + 1] - p[j] * p[i + 1]; } const sign = area > 0 ? 1 : -1; area = Math.abs(area / 2);
      const roof = b.k === 1 ? 0xbdb8be : STYLE[b.s] || ROOFS[Math.floor(rng() * ROOFS.length)], wallBase = b.s === 'tower' ? 0xdff1f7 : b.s === 'hotel' ? 0xf3e2bd : roof;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = p[i * 2], ay = p[i * 2 + 1], bx = p[j * 2], by = p[j * 2 + 1], ex = bx - ax, ey = by - ay, l = Math.hypot(ex, ey) || 1; const lit = ((ey * sign) / l) * -0.62 + ((-ex * sign) / l) * -0.5 > 0;
        const top = lit ? mixc(wallBase, 0xffffff, 0.12) : mixc(wallBase, SHADE, 0.34), bot = lit ? mixc(wallBase, SHADE, 0.16) : mixc(wallBase, SHADE, 0.5); quad(v(ax, ay, 0, bot), v(bx, by, 0, bot), v(bx, by, H, top), v(ax, ay, H, top)); }
      flatPoly(p, H, mixc(roof, SHADE, 0.16)); // parapet rim
      if (n <= 10 && area > 40) flatPoly(p, H, rgb(roof), Math.max(0.72, 1 - 1.6 / Math.sqrt(area)), b.cx, b.cy); else flatPoly(p, H, rgb(roof), 0.94, b.cx, b.cy);
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = p[i * 2], ay = p[i * 2 + 1], bx = p[j * 2], by = p[j * 2 + 1], l = Math.hypot(bx - ax, by - ay) || 1, nx = (-(by - ay) / l) * 0.14, ny = ((bx - ax) / l) * 0.14; quad(v(ax - nx, ay - ny, H, ink), v(bx - nx, by - ny, H, ink), v(bx + nx, by + ny, H, ink), v(ax + nx, ay + ny, H, ink)); }
      const inside = (x, y) => { let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { if ((p[i * 2 + 1] > y) !== (p[j * 2 + 1] > y) && x < (p[j * 2] - p[i * 2]) * (y - p[i * 2 + 1]) / (p[j * 2 + 1] - p[i * 2 + 1]) + p[i * 2]) c = !c; } return c; };
      if (b.s === 'mosque' || b.s === 'church') { const r = clamp(Math.sqrt(area) * 0.2, 2.2, 7), dc = b.s === 'mosque' ? 0x2ec4b6 : 0xd8604a; disc(b.cx, b.cy, r + 0.35, H + 2, ink, 20); disc(b.cx, b.cy, r, H + 3, rgb(dc), 20); disc(b.cx - r * 0.25, b.cy - r * 0.28, r * 0.42, H + 5, mixc(dc, 0xffffff, 0.45), 14); disc(b.cx, b.cy, 0.5, H + 7, rgb(0xffb703), 8);
        if (b.s === 'mosque') for (const k of [0, Math.floor(n / 2)]) { const mx = b.cx + (p[k * 2] - b.cx) * 0.86, my = b.cy + (p[k * 2 + 1] - b.cy) * 0.86; disc(mx, my, 1.5, H + 2, ink, 10); disc(mx, my, 1.15, H + 14, rgb(0xfdfaf2), 10); disc(mx, my, 0.55, H + 18, rgb(0x2ec4b6), 8); } }
      else if (b.s === 'tower') { flatPoly(p, H + 3, rgb(0xc9eef7), 0.66, b.cx, b.cy); flatPoly(p, H + 6, rgb(0xffffff), 0.3, b.cx, b.cy); }
      else if (b.k !== 1 && area > 150) for (let k = 0, m = Math.min(4, Math.floor(area / 200)); k < m; k++) { const q = Math.floor(rng() * n), t = 0.25 + rng() * 0.4, x = b.cx + (p[q * 2] - b.cx) * t, y = b.cy + (p[q * 2 + 1] - b.cy) * t; if (!inside(x, y)) continue; const tank = rng() < 0.5; box(x, y, tank ? 0.95 : 0.75, H, ink); box(x, y, tank ? 0.78 : 0.58, H + 1.4, rgb(tank ? 0x8fc5d8 : 0xfdfaf2)); }
    }
    this.uBld = this.mesh(this.L.buildings, pos, idx, { aH: { buffer: new Float32Array(hgt), format: 'float32' }, aColor: { buffer: new Float32Array(col), format: 'float32x3' } },
      VERT('in float aH; in vec3 aColor; uniform vec2 uCam; uniform float uK; out vec3 vColor;', 'p += (p - uCam) * aH * uK; vColor = aColor;').replace('vW = aPosition;', 'vW = p;'),
      `#version 300 es
precision highp float; in vec2 vW; in vec3 vColor; out vec4 fragColor; void main(){ fragColor = vec4(vColor, 1.0); }`, { uCam: { value: new Float32Array([0, 0]), type: 'vec2<f32>' }, uK: { value: PARALLAX, type: 'f32' } });
  }
  buildStorm() {
    const w = this.world, m = 900;
    this.uStorm = this.mesh(this.L.storm, [-m, -m, w.w + m, -m, w.w + m, w.h + m, -m, w.h + m], [0, 1, 2, 0, 2, 3], {}, VERT('', ''), `#version 300 es
precision highp float; in vec2 vW; out vec4 fragColor; uniform float uT; uniform vec2 uC; uniform float uR; ${NOISE}
void main(){
  float d = distance(vW, uC) - uR; if (d < -22.0) discard;
  float n = fbm(vW * 0.035 + vec2(uT * 0.06, -uT * 0.035)), n2 = fbm(vW * 0.10 - vec2(uT * 0.16, uT * 0.05));
  float edge = d + (n - 0.5) * 16.0 + (n2 - 0.5) * 6.0;
  float a = smoothstep(-2.0, 6.0, edge);
  vec3 dust = mix(vec3(0.90, 0.70, 0.40), vec3(0.74, 0.50, 0.26), smoothstep(0.35, 0.65, n2));
  dust = mix(dust, vec3(0.99, 0.88, 0.62), smoothstep(0.52, 0.56, n) * 0.55);
  float rim = smoothstep(3.5, 0.0, abs(edge - 1.5));
  vec3 c = mix(dust, vec3(1.0, 0.95, 0.78), rim * 0.8);
  float alpha = a * (0.60 + 0.16 * n + smoothstep(0.0, 60.0, d) * 0.16) + rim * 0.25 * (1.0 - a);
  fragColor = vec4(c * alpha, alpha);
}`, { uT: { value: 0, type: 'f32' }, uC: { value: new Float32Array([0, 0]), type: 'vec2<f32>' }, uR: { value: 1e5, type: 'f32' } });
  }
  buildLabels() {
    this.labels = [];
    for (const l of this.world.labels) { const big = l.s === 'area' || l.s === 'water' || l.s === 'bridge';
      const t = new Text({ text: l.n, style: { fontFamily: 'Baloo, Cairo, sans-serif', fontSize: 72, fontWeight: '800', fill: l.s === 'water' ? 0xe8fbff : 0xffffff, stroke: { color: l.s === 'water' ? 0x0b6a86 : INK, width: 9, join: 'round' }, letterSpacing: big ? 4 : 0 } });
      t.anchor.set(0.5); t.position.set(l.x, l.y); t.scale.set((big ? 5.2 : 2.6) / 72); t.alpha = big ? 0.6 : 0.95; if (l.s === 'bridge') t.rotation = -Math.PI / 2; (big && l.s !== 'area' ? this.L.bridges : this.L.tags).addChild(t); this.labels.push({ t, l, big }); }
  }

  // ---------- pooled bits ----------
  spawn(texture, x, y, vx, vy, life, size, color, o = {}) {
    if (this.parts.length > 700) return; let s = this.partPool.pop(); if (!s) { s = new Sprite(texture); s.anchor.set(0.5); } s.texture = texture; s.tint = color; s.blendMode = o.add ? 'add' : 'normal'; s.rotation = o.rot ?? 0; s.visible = true;
    (o.top ? this.L.tags : o.low ? this.L.low : this.L.fx).addChild(s); this.parts.push({ s, x, y, vx, vy, life, max: life, size, grow: o.grow ?? 0, drag: o.drag ?? 3, spin: o.spin ?? 0, a: o.alpha ?? 1, sx: o.sx ?? 1, px: texture.width });
  }
  burst(x, y, color, n, speed, ang = 0, cone = 6.2832, size = 0.34) { for (let i = 0; i < n; i++) { const a = ang + (this.rng() - 0.5) * cone, v = speed * (0.35 + this.rng() * 0.9); this.spawn(this.T.drop, x, y, Math.cos(a) * v, Math.sin(a) * v, 0.28 + this.rng() * 0.3, size * (0.5 + this.rng() * 0.9), color, { drag: 4.5, grow: -0.6 }); } }
  decal(x, y, color, size, alpha = 0.92) {
    let s; if (this.decalList.length >= 520) { s = this.decalList.shift(); } else { s = new Sprite(this.T.splats[0]); s.anchor.set(0.5); this.L.decals.addChild(s); }
    s.texture = this.T.splats[Math.floor(this.rng() * 6)]; s.tint = color; s.alpha = alpha; s.rotation = this.rng() * 6.28; s.position.set(x, y); s.scale.set(0.01); s.goal = size / 160 * 1.5; s.born = this.t; this.decalList.push(s); this.L.decals.addChild(s);
  }
  number(x, y, text, color, size = 1) { let n = this.nums.find((q) => q.life <= 0); if (!n) { if (this.nums.length > 26) return; n = { t: new Text({ text: '', style: { fontFamily: 'Baloo, Cairo, sans-serif', fontSize: 64, fontWeight: '800', fill: 0xffffff, stroke: { color: INK, width: 10, join: 'round' } } }), life: 0 }; n.t.anchor.set(0.5); this.L.tags.addChild(n.t); this.nums.push(n); }
    n.t.text = text; n.t.tint = color; n.x = x + (this.rng() - 0.5) * 0.8; n.y = y - 1.2; n.life = n.max = 0.75; n.size = size; n.t.visible = true; }

  // ---------- events from the match ----------
  onEvent(e, game, me) {
    const mine = me && (e.a === me || e.by === me), near = Math.hypot((e.x ?? e.a?.x ?? 0) - this.cam.x, (e.y ?? e.a?.y ?? 0) - this.cam.y) < 75; if (!near && e.t !== 'ko') return 0; let stop = 0;
    if (e.t === 'shot') { const d = WEAPONS[e.w]; this.spawn(this.T.star, e.x, e.y, 0, 0, 0.07, 1.5 + d.kick, 0xffffff, { add: true, rot: e.ang }); this.spawn(this.T.glow, e.x, e.y, 0, 0, 0.1, 2.4, e.a.color, { add: true }); this.burst(e.x, e.y, e.a.color, 3, 9, e.ang, 0.7, 0.2);
      if (e.a === me) { this.cam.kx -= Math.cos(e.ang) * d.kick * 0.9; this.cam.ky -= Math.sin(e.ang) * d.kick * 0.9; this.cam.trauma = Math.min(1, this.cam.trauma + d.kick * 0.16); } }
    else if (e.t === 'hit') { this.burst(e.x, e.y, e.color, 9, 13, e.ang, 1.6); this.spawn(this.T.ring, e.x, e.y, 0, 0, 0.22, 0.6, e.color, { grow: 9 }); this.decal(e.a.x + (this.rng() - 0.5), e.a.y + (this.rng() - 0.5), e.color, 1.3 + this.rng() * 1.2);
      this.number(e.x, e.y, String(Math.round(e.dmg)), e.a === me ? 0xff4d6d : 0xffffff, e.dmg > 30 ? 1.4 : 1); if (mine) { this.cam.trauma = Math.min(1, this.cam.trauma + (e.a === me ? 0.36 : 0.14)); stop = e.a === me ? 0.05 : 0.03; } }
    else if (e.t === 'wall') { if (e.wet) { this.spawn(this.T.ring, e.x, e.y, 0, 0, 0.5, 0.4, 0xffffff, { grow: 5, alpha: 0.8, low: true }); } else { this.decal(e.x + e.nx * 0.5, e.y + e.ny * 0.5, e.color, 1.2 + this.rng() * 1.5); this.burst(e.x, e.y, e.color, 5, 8, Math.atan2(e.ny, e.nx), 2.4, 0.24); } }
    else if (e.t === 'boom') { this.decal(e.x, e.y, e.color, e.r * 2.3); for (let i = 0; i < 5; i++) this.decal(e.x + (this.rng() - 0.5) * e.r * 1.6, e.y + (this.rng() - 0.5) * e.r * 1.6, e.color, 1.2 + this.rng() * 1.6); this.burst(e.x, e.y, e.color, 26, 19); this.spawn(this.T.ring, e.x, e.y, 0, 0, 0.35, 1, 0xffffff, { grow: e.r * 5.5 }); this.spawn(this.T.glow, e.x, e.y, 0, 0, 0.25, e.r * 3, e.color, { add: true }); this.cam.trauma = Math.min(1, this.cam.trauma + 0.4); }
    else if (e.t === 'ko') { if (!near) return 0; const c = e.by ? e.by.color : 0xd9a25e; this.decal(e.x, e.y, c, 5.5); this.burst(e.x, e.y, c, 34, 20, 0, 6.3, 0.42); this.burst(e.x, e.y, e.a.color, 12, 12);
      for (let i = 0; i < 7; i++) { const a = this.rng() * 6.28; this.spawn(this.T.star, e.x, e.y, Math.cos(a) * 9, Math.sin(a) * 9, 0.6, 0.9, 0xffe066, { spin: 6, drag: 3, top: true }); }
      this.spawn(this.T.ring, e.x, e.y, 0, 0, 0.45, 1, 0xffffff, { grow: 16 }); this.number(e.x, e.y - 0.6, e.storm ? 'DUSTED!' : 'SPLAT!', 0xffe066, 1.9); const v = this.views.get(e.a.id); if (v) v.ko = 0.001;
      if (mine) { this.flash.alpha = 0.75; this.cam.trauma = Math.min(1, this.cam.trauma + 0.6); stop = 0.13; } }
    else if (e.t === 'pick') { for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; this.spawn(this.T.star, e.a.x, e.a.y, Math.cos(a) * 5, Math.sin(a) * 5, 0.4, 0.5, 0xffe066, { spin: 5, add: true, top: true }); } this.spawn(this.T.ring, e.a.x, e.a.y, 0, 0, 0.3, 0.8, 0xffffff, { grow: 7 }); }
    else if (e.t === 'dash') { const a = Math.atan2(e.a.dy, e.a.dx); for (let i = 0; i < 6; i++) { const o = (this.rng() - 0.5) * 2.2; this.spawn(this.T.streak, e.a.x - Math.sin(a) * o, e.a.y + Math.cos(a) * o, Math.cos(a) * 6, Math.sin(a) * 6, 0.22, 3.2, 0xffffff, { rot: a, alpha: 0.8, sx: 1, low: true }); } for (let i = 0; i < 5; i++) this.spawn(this.T.puff, e.a.x, e.a.y, (this.rng() - 0.5) * 4, (this.rng() - 0.5) * 4, 0.45, 1.2, 0xe9cf9a, { grow: 2, alpha: 0.7, low: true }); }
    return stop;
  }

  // ---------- one frame ----------
  frame(dt, game, me, focus, aimX, aimY) {
    const w = this.world, cam = this.cam, L = this.L; this.t += dt; const t = this.t;
    // camera: follow, look ahead to the aim point, shake with trauma squared
    const wantView = me && me.alive && me.slots[me.cur].w === 'long' ? 60 : 46; cam.view += (wantView - cam.view) * (1 - Math.exp(-3 * dt)); cam.zoom = this.H / cam.view;
    let tx = focus.x, ty = focus.y; if (me && me.alive && aimX !== undefined) { tx += clamp(aimX - focus.x, -40, 40) * 0.2; ty += clamp(aimY - focus.y, -26, 26) * 0.2; }
    const k = 1 - Math.exp(-(me && me.alive ? 9 : 2.2) * dt); cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.kx *= Math.exp(-11 * dt); cam.ky *= Math.exp(-11 * dt); cam.trauma = Math.max(0, cam.trauma - dt * 1.5);
    const sh = cam.trauma * cam.trauma, sx = Math.sin(t * 61) * Math.sin(t * 23 + 1) * sh * 1.1, sy = Math.sin(t * 53 + 2) * Math.sin(t * 29) * sh * 1.1;
    const W = this.W, H = this.H, hw = W / 2 / cam.zoom, hh = H / 2 / cam.zoom; const cx = cam.x + cam.kx + sx, cy = cam.y + cam.ky + sy;
    this.root.pivot.set(cx, cy); this.root.position.set(W / 2, H / 2); this.root.scale.set(cam.zoom); this.root.rotation = Math.sin(t * 47) * sh * 0.022;
    const dusk = clamp(game.time / 260, 0, 1); this.grade.width = W; this.grade.height = H; this.grade.alpha = dusk * 0.5; this.vig.width = W; this.vig.height = H; this.flash.width = W; this.flash.height = H; this.flash.alpha = Math.max(0, this.flash.alpha - dt * 6);
    if (this.uWater) { this.uWater.uT = t; this.uWater.uDusk = dusk; this.foam.alpha = 0.6 + Math.sin(t * 1.7) * 0.25; }
    this.uBld.uCam[0] = cx; this.uBld.uCam[1] = cy; const z = game.zone; this.uStorm.uT = t; this.uStorm.uC[0] = z.x; this.uStorm.uC[1] = z.y; this.uStorm.uR = z.r;
    // the next calm area: a dashed ring
    const g = this.ringG; g.clear(); if (z.state !== 'end' && z.phase >= 0 && z.nr < z.r - 0.5) { const n = Math.max(40, Math.round(z.nr * 0.9)); for (let i = 0; i < n; i += 2) { const a0 = i / n * 6.2832 + t * 0.05, a1 = (i + 1) / n * 6.2832 + t * 0.05; g.moveTo(z.nx + Math.cos(a0) * z.nr, z.ny + Math.sin(a0) * z.nr).lineTo(z.nx + Math.cos(a1) * z.nr, z.ny + Math.sin(a1) * z.nr); } g.stroke({ width: 0.45, color: 0xffffff, alpha: 0.9, cap: 'round' }); }
    // ground and trees, a bucket at a time
    const bx0 = clamp(Math.floor((cx - hw - 6) / BUCKET), 0, w.bw - 1), bx1 = clamp(Math.floor((cx + hw + 6) / BUCKET), 0, w.bw - 1), by0 = clamp(Math.floor((cy - hh - 6) / BUCKET), 0, w.bh - 1), by1 = clamp(Math.floor((cy + hh + 6) / BUCKET), 0, w.bh - 1); let baked = 0;
    for (const c of this.chunks.values()) c.s.visible = false; for (const c of this.treeBuckets.values()) c.visible = false;
    for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) { const key = by * w.bw + bx; let c = this.chunks.get(key);
      if (!c && baked < 1) { baked++; const s = new Sprite(Texture.from(A.bakeGround(w, bx, by, GROUND_PPM))); s.position.set(bx * BUCKET, by * BUCKET); s.scale.set(1 / GROUND_PPM); L.ground.addChild(s); c = { s, used: 0 }; this.chunks.set(key, c); }
      if (c) { c.s.visible = true; c.used = t; }
      let tb = this.treeBuckets.get(key); if (!tb) { tb = new Container(); for (const tr of w.buckets[key].t) { const s = new Sprite(this.texOf('tree' + (tr.palm ? 3 : Math.floor(tr.x * 7 + tr.y) % 3), () => A.treeArt(tr.palm ? 3 : Math.floor(tr.x * 7 + tr.y) % 3))); s.anchor.set(0.5); s.position.set(tr.x, tr.y); s.scale.set(tr.r / 1.9 / 32); s.rotation = (tr.x * 13 + tr.y * 7) % 6.28; s.tr = tr; tb.addChild(s); } L.trees.addChild(tb); this.treeBuckets.set(key, tb); }
      tb.visible = true; for (const s of tb.children) { const under = me && me.alive && Math.hypot(s.tr.x - me.x, s.tr.y - me.y) < s.tr.r + 0.8; s.alpha += ((under ? 0.4 : 0.96) - s.alpha) * 0.2; s.scale.set(s.tr.r / 1.9 / 32 * (1 + Math.sin(t * 1.3 + s.tr.x) * 0.018)); } }
    if (this.chunks.size > 46) { let old = null, ok = -1; for (const [key, c] of this.chunks) if (!c.s.visible && (old === null || c.used < old.used)) { old = c; ok = key; } if (old) { old.s.destroy({ texture: true, textureSource: true }); this.chunks.delete(ok); } }
    this.ready = baked === 0;
    for (const lb of this.labels) lb.t.visible = Math.abs(lb.l.x - cx) < hw + 60 && Math.abs(lb.l.y - cy) < hh + 30;
    // loot
    const seen = new Set(); for (const it of game.loot) { if (Math.abs(it.x - cx) > hw + 4 || Math.abs(it.y - cy) > hh + 4) continue; seen.add(it.id); let v = this.lootViews.get(it.id);
      if (!v) { v = new Container(); const glow = new Sprite(this.T.glow); glow.anchor.set(0.5); glow.blendMode = 'add'; glow.tint = WEAPONS[it.kind] ? [0xffffff, 0xffffff, 0x7df9e9, 0xffd166][WEAPONS[it.kind].tier] : it.kind === 'karkade' ? 0xff8fa3 : it.kind === 'raincoat' ? 0x8ecbff : 0xffe9a8; glow.scale.set(3.4 / 128); const ic = new Sprite(this.texOf('loot' + it.kind, () => A.lootArt(it.kind))); ic.anchor.set(0.5); ic.scale.set(1 / A.PPM * 0.78); v.addChild(glow, ic); v.glow = glow; v.ic = ic; v.position.set(it.x, it.y); L.loot.addChild(v); this.lootViews.set(it.id, v); }
      const ph = t * 2.6 + it.id; v.ic.y = Math.sin(ph) * 0.14 - 0.1; v.ic.rotation = Math.sin(ph * 0.5) * 0.12; v.glow.alpha = 0.5 + Math.sin(ph) * 0.2; const born = clamp((game.time - it.born) * 4, 0, 1); v.scale.set(born * (1 + (1 - born) * 0.6)); }
    for (const [id, v] of this.lootViews) if (!seen.has(id)) { v.destroy({ children: true }); this.lootViews.delete(id); }
    // people
    for (const a of game.actors) this.drawActor(a, dt, t, me, cx, cy, hw, hh);
    // paint in the air
    let si = 0; for (const s of game.shots) { if (Math.abs(s.x - cx) > hw + 6 || Math.abs(s.y - cy) > hh + 6) continue; let v = this.shotPool[si]; if (!v) { v = { tail: new Sprite(this.T.streak), dot: new Sprite(this.T.drop), sh: new Sprite(this.T.shadow) }; v.tail.anchor.set(1, 0.5); v.dot.anchor.set(0.5); v.sh.anchor.set(0.5); v.sh.tint = 0x2b1d33; L.shots.addChild(v.sh, v.tail, v.dot); this.shotPool.push(v); } si++;
      const ang = Math.atan2(s.vy, s.vx), arc = s.lob ? Math.sin(Math.PI * s.full / (s.full + s.left + 0.001)) : 0, y = s.y - arc * 2.4, sz = s.size * (1 + arc * 0.9); v.dot.visible = v.tail.visible = true; v.sh.visible = !!s.lob;
      v.dot.position.set(s.x, y); v.dot.tint = s.color; v.dot.scale.set(sz * 2 / 64); v.tail.position.set(s.x, y); v.tail.rotation = ang; v.tail.tint = s.color; v.tail.alpha = 0.75; v.tail.scale.set(Math.min(s.full, s.lob ? 1.2 : 3.2) / 128, sz * 1.5 / 16); v.sh.position.set(s.x, s.y); v.sh.scale.set(sz * 2.2 / 96); v.sh.alpha = 0.5;
      if (this.rng() < 0.25) this.spawn(this.T.dot, s.x, y, 0, 0, 0.25, sz * 0.7, s.color, { grow: -1, alpha: 0.7 }); }
    for (; si < this.shotPool.length; si++) { const v = this.shotPool[si]; v.dot.visible = v.tail.visible = v.sh.visible = false; }
    // particles, splats growing in, floating numbers
    for (let i = this.parts.length - 1; i >= 0; i--) { const p = this.parts[i]; p.life -= dt; if (p.life <= 0) { p.s.visible = false; p.s.parent?.removeChild(p.s); this.partPool.push(p.s); this.parts.splice(i, 1); continue; } const f = Math.exp(-p.drag * dt); p.vx *= f; p.vy *= f; p.x += p.vx * dt; p.y += p.vy * dt; p.size = Math.max(0.01, p.size + p.grow * dt); const q = p.life / p.max; p.s.position.set(p.x, p.y); p.s.scale.set(p.size / p.px * p.sx, p.size / p.px); p.s.alpha = p.a * Math.min(1, q * 2.5); p.s.rotation += p.spin * dt; }
    for (let i = this.decalList.length - 1; i >= 0 && i > this.decalList.length - 40; i--) { const s = this.decalList[i], q = clamp((t - s.born) * 9, 0, 1); s.scale.set(s.goal * (1 - (1 - q) * (1 - q))); }
    for (const n of this.nums) { if (n.life <= 0) { n.t.visible = false; continue; } n.life -= dt; const q = 1 - n.life / n.max; n.t.position.set(n.x, n.y - q * 1.6); const pop = q < 0.15 ? q / 0.15 : 1; n.t.scale.set(n.size * (1.1 / 64) * (0.6 + pop * 0.5)); n.t.alpha = n.life < 0.25 ? n.life / 0.25 : 1; }
    this.app.render();
  }

  drawActor(a, dt, t, me, cx, cy, hw, hh) {
    let v = this.views.get(a.id);
    if (!v) { v = new Container(); const sp = (tx, layer = v) => { const s = new Sprite(tx); s.anchor.set(0.5); layer.addChild(s); return s; };
      v.shadow = sp(this.T.shadow); v.shadow.tint = 0x2b1d33; v.shadow.scale.set(2.5 / 96, 2.1 / 96); v.shadow.position.set(0.25, 0.3);
      v.legs = new Container(); v.addChild(v.legs); const ft = this.texOf('foot', A.footArt); v.f1 = sp(ft, v.legs); v.f2 = sp(ft, v.legs); v.f1.scale.set(1 / A.PPM); v.f2.scale.set(1 / A.PPM);
      v.up = new Container(); v.addChild(v.up); v.arms = sp(Texture.EMPTY, v.up); v.arms.scale.set(1 / A.PPM); v.body = sp(this.texOf('body' + a.color, () => A.bodyArt(a.color)), v.up); v.body.scale.set(1 / A.PPM);
      v.stains = new Container(); v.up.addChild(v.stains); v.head = sp(this.texOf('head' + a.skin + a.hat + a.color, () => A.headArt(a.skin, a.hat, a.color)), v.up); v.head.scale.set(1 / A.PPM); v.head.x = 0.06;
      v.hit = sp(this.T.dot); v.hit.blendMode = 'add'; v.hit.scale.set(2.3 / 64); v.hit.alpha = 0;
      v.tag = new Text({ text: a.name, style: { fontFamily: 'Cairo, sans-serif', fontSize: 44, fontWeight: '800', fill: 0xffffff, stroke: { color: INK, width: 8, join: 'round' } } }); v.tag.anchor.set(0.5, 1); this.L.tags.addChild(v.tag);
      v.bar = new Graphics(); this.L.tags.addChild(v.bar); v.wkey = ''; v.ns = 0; v.ko = 0; v.mv = a.aim; this.L.actors.addChild(v); this.views.set(a.id, v); }
    const on = Math.abs(a.x - cx) < hw + 4 && Math.abs(a.y - cy) < hh + 4;
    if (!a.alive) { v.tag.visible = v.bar.visible = false; if (v.ko > 0 && v.ko < 0.5 && on) { v.ko += dt; const q = v.ko / 0.5; v.visible = true; v.rotation += dt * 22; v.scale.set(1 + Math.sin(q * 3.14) * 0.5 - q); v.alpha = 1 - q * q; } else v.visible = false; return; }
    v.visible = on; v.tag.visible = on && a !== me; v.bar.visible = false; if (!on) return; v.rotation = 0; v.alpha = 1; v.scale.set(1.25);
    const sp = a.speed || 0, wk = a.slots[a.cur].w; if (v.wkey !== wk) { v.wkey = wk; v.arms.texture = this.texOf('arms' + a.skin + wk + a.color, () => A.armsArt(a.skin, wk, a.color)); v.pop = 0.18; }
    v.position.set(a.x, a.y); if (sp > 0.6) v.mv = Math.atan2(a.vy, a.vx); v.legs.rotation = v.mv; const st = Math.sin(a.walk) * Math.min(1, sp / 5) * 0.42; v.f1.position.set(st, -0.36); v.f2.position.set(-st, 0.36);
    const dash = a.dashT > 0 ? 0.3 : 0; v.pop = Math.max(0, (v.pop || 0) - dt); v.up.rotation = a.aim; v.up.position.set(-Math.cos(a.aim) * a.recoil * 0.35, -Math.sin(a.aim) * a.recoil * 0.35); const bob = Math.abs(Math.sin(a.walk)) * Math.min(1, sp / 5) * 0.05; v.up.scale.set(1 + bob + dash + v.pop, 1 + bob - dash * 0.6 + v.pop);
    v.arms.x = -a.recoil * 0.55; v.arms.rotation = a.reloadT > 0 ? Math.sin(t * 16) * 0.22 : 0; v.head.rotation = Math.sin(a.walk * 0.5) * 0.06;
    v.hit.alpha = a.flash > 0 ? 0.6 : Math.max(0, v.hit.alpha - dt * 8); v.hit.tint = 0xffffff;
    while (v.ns < a.stains.length) { const s = a.stains[v.ns++], d = new Sprite(this.T.dot); d.anchor.set(0.5); d.tint = s.c; d.position.set(Math.cos(s.a) * s.d * 0.6, Math.sin(s.a) * s.d * 0.8); d.scale.set(s.s * 2 / 64); v.stains.addChild(d); }
    if (a.dashT > 0 && this.rng() < 0.7) this.spawn(this.T.dot, a.x, a.y, 0, 0, 0.2, 1.7, a.color, { alpha: 0.4, grow: -3, low: true });
    else if (sp > 5 && this.rng() < 0.1) this.spawn(this.T.puff, a.x - Math.cos(v.mv) * 0.6, a.y - Math.sin(v.mv) * 0.6, (this.rng() - 0.5), (this.rng() - 0.5), 0.5, 0.6, 0xe6cb94, { grow: 1.4, alpha: 0.6, low: true });
    if (a.boostT > 0 && this.rng() < 0.2) this.spawn(this.T.star, a.x + (this.rng() - 0.5) * 1.4, a.y + (this.rng() - 0.5) * 1.4, 0, -1.5, 0.4, 0.4, 0xffe066, { add: true, spin: 4 });
    const s = 1 / this.cam.zoom; v.tag.position.set(a.x, a.y - 1.55); v.tag.scale.set(s * 0.3);
    if (a !== me && a.hurtT > 0) { v.bar.visible = true; v.bar.clear(); const bw = 2.2, x = a.x - bw / 2, y = a.y - 1.45; v.bar.roundRect(x - 0.08, y - 0.08, bw + 0.16, 0.38, 0.19).fill({ color: INK }); v.bar.roundRect(x, y, bw * clamp(a.hp / 100, 0.02, 1), 0.22, 0.11).fill({ color: a.hp > 50 ? 0x7bd843 : a.hp > 25 ? 0xffb703 : 0xff4d6d }); v.tag.y -= 0.5; }
  }

  reset() { // new match: clear what belonged to the last one
    for (const v of this.views.values()) { v.tag.destroy(); v.bar.destroy(); v.destroy({ children: true }); } this.views.clear(); for (const v of this.lootViews.values()) v.destroy({ children: true }); this.lootViews.clear();
    for (const s of this.decalList) s.destroy(); this.decalList.length = 0; for (const p of this.parts) { p.s.visible = false; p.s.parent?.removeChild(p.s); this.partPool.push(p.s); } this.parts.length = 0; for (const n of this.nums) { n.life = 0; n.t.visible = false; } this.cam.trauma = 0; this.flash.alpha = 0;
  }
  snapTo(x, y) { this.cam.x = x; this.cam.y = y; }
}

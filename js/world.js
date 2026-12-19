// The world: buildings, river, grids, collision, line of sight and path finding.
// Pure code (no canvas, no DOM) so the same file runs in the browser, in Node tests and later on a server.

export function mulberry(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

const unpack = (b64, n) => { const bin = atob(b64); const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = (bin.charCodeAt(i >> 3) >> (i & 7)) & 1; return out; };
const EH = 20; // edge hash cell, metres
export const BUCKET = 64; // draw bucket, metres

export class World {
  constructor(map) {
    this.w = map.w / 10; this.h = map.h / 10; this.cell = map.cell; this.cols = map.cols; this.rows = map.rows;
    const n = this.cols * this.rows, solid = unpack(map.solid, n), wet = unpack(map.wet, n);
    this.grid = new Uint8Array(n); for (let i = 0; i < n; i++) this.grid[i] = solid[i] | (wet[i] << 1);
    const pts = (a) => { const f = new Float32Array(a.length); for (let i = 0; i < a.length; i++) f[i] = a[i] / 10; return f; };
    this.bw = Math.ceil(this.w / BUCKET); this.bh = Math.ceil(this.h / BUCKET);
    this.buckets = Array.from({ length: this.bw * this.bh }, () => ({ b: [], t: [] }));
    this.buildings = map.buildings.map((b, id) => {
      const p = pts(b.p); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, cx = 0, cy = 0;
      for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); cx += p[i]; cy += p[i + 1]; }
      return { id, p, h: b.h, k: b.k || 0, s: b.s || '', n: b.n || '', x0, y0, x1, y1, cx: cx / (p.length / 2), cy: cy / (p.length / 2) };
    });
    for (const b of this.buildings) this.buckets[this.bucketOf(b.cx, b.cy)].b.push(b);
    this.roads = map.roads.map((r) => { const p = pts(r.p); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); } return { p, w: r.w, c: r.c, b: r.b || 0, n: r.n || '', x0: x0 - r.w, y0: y0 - r.w, x1: x1 + r.w, y1: y1 + r.w }; });
    this.water = map.water.map(pts);
    this.green = map.green.map((g) => ({ p: pts(g.p), t: g.t }));
    this.trees = map.trees.map((t) => ({ x: t[0] / 10, y: t[1] / 10, r: t[2] / 10, palm: t[3] }));
    for (const t of this.trees) this.buckets[this.bucketOf(t.x, t.y)].t.push(t);
    this.labels = map.labels.map((l) => ({ x: l.x / 10, y: l.y / 10, n: l.n, s: l.s }));
    this.districts = map.districts; this.about = map.about;
    // building edges in a spatial hash
    let ne = 0; for (const b of this.buildings) ne += b.p.length / 2;
    this.ex = new Float32Array(ne * 4); this.ew = Math.ceil(this.w / EH); this.eh = Math.ceil(this.h / EH);
    const cells = Array.from({ length: this.ew * this.eh }, () => []); let e = 0;
    for (const b of this.buildings) for (let i = 0; i < b.p.length; i += 2) {
      const j = (i + 2) % b.p.length, ax = b.p[i], ay = b.p[i + 1], bx = b.p[j], by = b.p[j + 1]; this.ex.set([ax, ay, bx, by], e * 4);
      const cx0 = clamp(Math.floor(Math.min(ax, bx) / EH), 0, this.ew - 1), cx1 = clamp(Math.floor(Math.max(ax, bx) / EH), 0, this.ew - 1), cy0 = clamp(Math.floor(Math.min(ay, by) / EH), 0, this.eh - 1), cy1 = clamp(Math.floor(Math.max(ay, by) / EH), 0, this.eh - 1);
      for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) cells[y * this.ew + x].push(e); e++;
    }
    this.ecells = cells.map((c) => Int32Array.from(c)); this.stamp = new Uint32Array(ne); this.stampN = 0;
    // path finding scratch
    this.pg = new Float32Array(n); this.pf = new Float32Array(n); this.pfrom = new Int32Array(n); this.pseen = new Uint32Array(n); this.prun = 0;
  }
  bucketOf(x, y) { return clamp(Math.floor(y / BUCKET), 0, this.bh - 1) * this.bw + clamp(Math.floor(x / BUCKET), 0, this.bw - 1); }
  cellAt(x, y) { const i = Math.floor(x / this.cell), j = Math.floor(y / this.cell); return i < 0 || j < 0 || i >= this.cols || j >= this.rows ? 3 : this.grid[j * this.cols + i]; }
  isWet(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h || (this.cellAt(x, y) & 2) !== 0; }
  isOpen(x, y, clear = 1) { // free cell with free neighbours
    const i = Math.floor(x / this.cell), j = Math.floor(y / this.cell);
    for (let dj = -clear; dj <= clear; dj++) for (let di = -clear; di <= clear; di++) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= this.cols || b >= this.rows || this.grid[b * this.cols + a]) return false; }
    return true;
  }
  randomOpen(rng, cx, cy, radius, clear = 1, tries = 300) {
    for (let t = 0; t < tries; t++) { const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * radius, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; if (this.isOpen(x, y, clear)) return { x, y }; }
    return null;
  }

  // Move a circle, sliding along walls and the river bank. Returns [x, y].
  move(x, y, r, dx, dy) {
    let nx = clamp(x + dx, r, this.w - r), ny = clamp(y + dy, r, this.h - r);
    if (this.isWet(nx, ny)) { if (!this.isWet(nx, y)) ny = y; else if (!this.isWet(x, ny)) nx = x; else { nx = x; ny = y; } }
    for (let pass = 0; pass < 3; pass++) {
      let moved = false; const cx0 = clamp(Math.floor((nx - r) / EH), 0, this.ew - 1), cx1 = clamp(Math.floor((nx + r) / EH), 0, this.ew - 1), cy0 = clamp(Math.floor((ny - r) / EH), 0, this.eh - 1), cy1 = clamp(Math.floor((ny + r) / EH), 0, this.eh - 1);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) { const list = this.ecells[cy * this.ew + cx];
        for (let k = 0; k < list.length; k++) { const e = list[k] * 4, ax = this.ex[e], ay = this.ex[e + 1], bx = this.ex[e + 2], by = this.ex[e + 3]; const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1e-6; const t = clamp(((nx - ax) * vx + (ny - ay) * vy) / l2, 0, 1); let px = nx - (ax + vx * t), py = ny - (ay + vy * t); const d2 = px * px + py * py;
          if (d2 < r * r) { let d = Math.sqrt(d2); if (d < 1e-4) { const l = Math.sqrt(l2); px = vy / l; py = -vx / l; d = 1; } nx += (px / d) * (r - Math.sqrt(d2)); ny += (py / d) * (r - Math.sqrt(d2)); moved = true; } } }
      if (!moved) break;
    }
    return [nx, ny];
  }

  // First wall hit along a segment: returns t in 0..1 (1 = nothing hit). hit{} gets the wall normal.
  ray(x0, y0, x1, y1, hit) {
    const s = ++this.stampN; let best = 1; const dx = x1 - x0, dy = y1 - y0;
    const cx0 = clamp(Math.floor(Math.min(x0, x1) / EH), 0, this.ew - 1), cx1 = clamp(Math.floor(Math.max(x0, x1) / EH), 0, this.ew - 1), cy0 = clamp(Math.floor(Math.min(y0, y1) / EH), 0, this.eh - 1), cy1 = clamp(Math.floor(Math.max(y0, y1) / EH), 0, this.eh - 1);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) { const list = this.ecells[cy * this.ew + cx];
      for (let k = 0; k < list.length; k++) { const id = list[k]; if (this.stamp[id] === s) continue; this.stamp[id] = s; const e = id * 4, ax = this.ex[e], ay = this.ex[e + 1], vx = this.ex[e + 2] - ax, vy = this.ex[e + 3] - ay; const den = dx * vy - dy * vx; if (Math.abs(den) < 1e-9) continue; const t = ((ax - x0) * vy - (ay - y0) * vx) / den, u = ((ax - x0) * dy - (ay - y0) * dx) / den;
        if (t >= 0 && t < best && u >= 0 && u <= 1) { best = t; if (hit) { const l = Math.hypot(vx, vy) || 1; hit.nx = vy / l; hit.ny = -vx / l; if (hit.nx * dx + hit.ny * dy > 0) { hit.nx = -hit.nx; hit.ny = -hit.ny; } } } } }
    return best;
  }
  sees(x0, y0, x1, y1) { return this.ray(x0, y0, x1, y1) >= 1; }
  gridClear(x0, y0, x1, y1) { const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 1.1); for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; if (this.cellAt(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false; } return true; }
  nearestFree(i, j) { for (let r = 0; r < 7; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < this.cols && b < this.rows && !this.grid[b * this.cols + a]) return b * this.cols + a; } return -1; }

  // A* on the grid. Returns a short list of points to walk through, or null.
  path(x0, y0, x1, y1, budget = 22000) {
    const C = this.cols, R = this.rows, g = this.pg, f = this.pf, from = this.pfrom, seen = this.pseen, run = ++this.prun, grid = this.grid;
    const start = this.nearestFree(clamp(Math.floor(x0 / this.cell), 0, C - 1), clamp(Math.floor(y0 / this.cell), 0, R - 1)), goal = this.nearestFree(clamp(Math.floor(x1 / this.cell), 0, C - 1), clamp(Math.floor(y1 / this.cell), 0, R - 1));
    if (start < 0 || goal < 0) return null;
    const gi = goal % C, gj = (goal / C) | 0; const hOf = (n) => { const a = Math.abs((n % C) - gi), b = Math.abs(((n / C) | 0) - gj); return a + b - 0.586 * Math.min(a, b); };
    const heap = [start]; g[start] = 0; f[start] = hOf(start); from[start] = -1; seen[start] = run; let best = start, bestH = f[start], done = false;
    const push = (n) => { let i = heap.push(n) - 1; while (i > 0) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[n]) break; heap[i] = heap[p]; i = p; } heap[i] = n; };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && f[heap[c + 1]] < f[heap[c]]) c++; if (f[heap[c]] >= f[last]) break; heap[i] = heap[c]; i = c; } heap[i] = last; } return top; };
    while (heap.length && budget-- > 0) {
      const n = pop(); if (n === goal) { best = n; done = true; break; } const ni = n % C, nj = (n / C) | 0, gn = g[n];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const a = ni + di, b = nj + dj; if (a < 0 || b < 0 || a >= C || b >= R) continue; const m = b * C + a; if (grid[m]) continue; if (di && dj && (grid[nj * C + a] || grid[b * C + ni])) continue;
        const cost = gn + (di && dj ? 1.414 : 1); if (seen[m] === run && cost >= g[m]) continue; g[m] = cost; const h = hOf(m); f[m] = cost + h * 1.2; from[m] = n; seen[m] = run; if (h < bestH) { bestH = h; best = m; } push(m); }
    }
    const raw = []; for (let n = best; n >= 0; n = from[n]) raw.push([(n % C + 0.5) * this.cell, (((n / C) | 0) + 0.5) * this.cell]); raw.reverse();
    if (done) raw.push([x1, y1]);
    const out = []; let i = 0; while (i < raw.length - 1) { let j = Math.min(raw.length - 1, i + 40); while (j > i + 1 && !this.gridClear(raw[i][0], raw[i][1], raw[j][0], raw[j][1])) j--; out.push(raw[j]); i = j; }
    return out.length ? out : null;
  }
}

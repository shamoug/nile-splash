// Turns the raw OpenStreetMap download into the compact map the game ships with.
// Pure and repeatable: the same input always gives the same map (seeded random).
// Units in the output: decimetres (integers), x east, y south, origin at the box's north-west corner.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BBOX } from './bbox.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const raw = JSON.parse(readFileSync(join(here, 'cache', 'osm-raw.json'), 'utf8'));
const [S, W, N, E] = BBOX;
const KX = Math.cos(((S + N) / 2) * Math.PI / 180) * 111320, KY = 110574;
const px = (lon) => (lon - W) * KX, py = (lat) => (N - lat) * KY;
const MW = px(E), MH = py(S);
const CELL = 2.5, COLS = Math.ceil(MW / CELL), ROWS = Math.ceil(MH / CELL);

let seed = 20261219;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hash = (n) => { let t = (n * 2654435761) >>> 0; t ^= t >>> 15; t = Math.imul(t, 2246822519) >>> 0; t ^= t >>> 13; return (t >>> 0) / 4294967296; };

const ring = (geom) => { const p = geom.map((g) => [px(g.lon), py(g.lat)]); if (p.length > 1 && Math.hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]) < 0.05) p.pop(); return p; };
const area = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
const centroid = (p) => { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length, y / p.length]; };
const flat = (p) => p.flatMap((q) => [Math.round(q[0] * 10), Math.round(q[1] * 10)]);
const inBox = (p, m = 0) => p[0] > -m && p[1] > -m && p[0] < MW + m && p[1] < MH + m;

// ---- places that take no part in the game: government, military, police, diplomatic ----
const NEUTRAL_WORDS = /palace|ministry|minstry|police|embassy|consulate|presiden|judicia|wali|council of ministers|military|army|security|passport|civil service|القصر|وزارة|شرطة|سفارة|قنصلية|مجلس الوزراء|القضاء|نيابة|جوازات|الجيش|الأمن|رئاسة|منسقية/i;
const NEUTRAL_POINTS = [ // [lat, lon, radius in metres]
  [15.6098, 32.5270, 130], [15.6090, 32.5289, 90], [15.6080, 32.5287, 70], [15.6074, 32.5183, 45],
  [15.6071, 32.5226, 45], [15.6072, 32.5235, 45], [15.6066, 32.5247, 45], [15.6062, 32.5171, 40],
  [15.6041, 32.5113, 45], [15.6043, 32.5233, 35], [15.6035, 32.5092, 40],
].map(([la, lo, r]) => [px(lo), py(la), r]);
const neutralNodes = raw.elements.filter((e) => e.type === 'node' && e.tags && (e.tags.amenity === 'police' || e.tags.office === 'government' || e.tags.office === 'diplomatic' || e.tags.military || NEUTRAL_WORDS.test((e.tags.name || '') + ' ' + (e.tags['name:en'] || ''))))
  .map((e) => [px(e.lon), py(e.lat), 28]);
const isNeutralTags = (t) => !!(t.office === 'government' || t.office === 'diplomatic' || t.diplomatic || t.military || t.landuse === 'military' || t.amenity === 'police' || t.amenity === 'embassy' || t.government || NEUTRAL_WORDS.test((t.name || '') + ' ' + (t['name:en'] || '')));

// ---- landmarks people know: [lat, lon, name, style] ----
const LANDMARKS = [
  [15.6065, 32.5135, 'Corinthia Tower', 'tower'], [15.6057, 32.5110, 'Friendship Hall', 'hall'],
  [15.6061, 32.5084, 'National Museum', 'museum'], [15.6074, 32.5161, 'Grand Villa Hotel', 'hotel'],
  [15.6073, 32.5150, 'Sudan Hotel', 'hotel'], [15.6047, 32.5207, 'Farouq Mosque', 'mosque'],
  [15.6031, 32.5262, 'Al-Kabir Mosque', 'mosque'], [15.6033, 32.5237, 'Al Waha Mall', 'mall'],
];
const LABELS = [ // names written on the ground and the minimap
  [15.6017, 32.5207, 'Souq al-Arabi', 'area'], [15.6017, 32.5091, 'Botanic Garden', 'area'],
  [15.6090, 32.5128, 'Tuti Bridge', 'bridge'], [15.6103, 32.5200, 'Blue Nile', 'water'],
  [15.6119, 32.5165, 'Tuti Island', 'area'],
];

// ---- buildings ----
const buildings = [];
const addBuilding = (p, t, id) => {
  if (p.length < 3) return;
  const a = Math.abs(area(p)); if (a < 14) return;
  const c = centroid(p); if (!inBox(c)) return;
  if (area(p) < 0) p.reverse();
  let h = t.height ? parseFloat(t.height) : t['building:levels'] ? parseFloat(t['building:levels']) * 3.2 : 0;
  if (!h || !isFinite(h)) { const r = hash(id); h = a < 120 ? 3.5 + r * 3.5 : a < 600 ? 6 + r * 8 : 8 + r * 12; }
  let k = 0;
  if (isNeutralTags(t)) k = 1;
  for (const [x, y, r] of NEUTRAL_POINTS) if (Math.hypot(c[0] - x, c[1] - y) < r) k = 1;
  for (const [x, y, r] of neutralNodes) if (Math.hypot(c[0] - x, c[1] - y) < r) k = 1;
  const worship = t.amenity === 'place_of_worship' || t.building === 'mosque' || t.building === 'church';
  buildings.push({ p, a, c, h: Math.min(h, 70), k, s: worship && !k ? (/(church|كنيسة|دير|cathol)/i.test((t.name || '') + (t.building || '')) || t.religion === 'christian' ? 'church' : 'mosque') : '', n: '', id });
};
for (const e of raw.elements) {
  if (e.type === 'way' && e.tags?.building && e.geometry) addBuilding(ring(e.geometry), e.tags, e.id);
  if (e.type === 'relation' && e.tags?.building) for (const m of e.members) if (m.role === 'outer' && m.geometry) addBuilding(ring(m.geometry), e.tags, e.id);
}
for (const [la, lo, name, style] of LANDMARKS) {
  const x = px(lo), y = py(la); let best = null, bs = 0;
  for (const b of buildings) { const d = Math.hypot(b.c[0] - x, b.c[1] - y); if (d < 75) { const sc = b.a / (1 + d / 20); if (sc > bs) { bs = sc; best = b; } } }
  if (best) { best.k = 2; best.n = name; best.s = style; if (style === 'tower') best.h = 60; }
  else console.log('  (no building found for landmark', name + ')');
}

// ---- roads ----
const WIDTH = { trunk: 16, primary: 14, secondary: 12, tertiary: 10, residential: 8, unclassified: 8, living_street: 6, service: 5, footway: 3, path: 3, steps: 3, pedestrian: 6 };
const roads = [];
for (const e of raw.elements) {
  if (e.type !== 'way' || !e.tags?.highway || !e.geometry) continue;
  const cls = e.tags.highway.replace('_link', ''); const w = (WIDTH[cls] ?? 6) * (e.tags.highway.endsWith('_link') ? 0.6 : 1);
  const p = e.geometry.map((g) => [px(g.lon), py(g.lat)]);
  if (!p.some((q) => inBox(q, 30))) continue;
  roads.push({ p, w, c: ['trunk', 'primary'].includes(cls) ? 3 : ['secondary', 'tertiary'].includes(cls) ? 2 : ['footway', 'path', 'steps'].includes(cls) ? 0 : 1, b: e.tags.bridge && e.tags.bridge !== 'no' ? 1 : 0, n: e.tags['name:en'] || '' });
}

// ---- water: stitch the river's member ways into rings, then clip to the map ----
const stitch = (ways) => {
  const rings = []; const left = ways.map((w) => w.slice());
  const key = (g) => g.lat.toFixed(7) + ',' + g.lon.toFixed(7);
  while (left.length) {
    let cur = left.pop();
    for (let guard = 0; guard < 5000 && key(cur[0]) !== key(cur.at(-1)); guard++) {
      const end = key(cur.at(-1)); let i = left.findIndex((w) => key(w[0]) === end);
      if (i >= 0) { cur = cur.concat(left.splice(i, 1)[0].slice(1)); continue; }
      i = left.findIndex((w) => key(w.at(-1)) === end);
      if (i >= 0) { cur = cur.concat(left.splice(i, 1)[0].reverse().slice(1)); continue; }
      break;
    }
    rings.push(cur);
  }
  return rings;
};
const clip = (poly, m = 60) => { // Sutherland-Hodgman against the map box grown by m
  const edges = [[(p) => p[0] >= -m, (a, b) => [-m, a[1] + (b[1] - a[1]) * (-m - a[0]) / (b[0] - a[0])]], [(p) => p[0] <= MW + m, (a, b) => [MW + m, a[1] + (b[1] - a[1]) * (MW + m - a[0]) / (b[0] - a[0])]],
    [(p) => p[1] >= -m, (a, b) => [a[0] + (b[0] - a[0]) * (-m - a[1]) / (b[1] - a[1]), -m]], [(p) => p[1] <= MH + m, (a, b) => [a[0] + (b[0] - a[0]) * (MH + m - a[1]) / (b[1] - a[1]), MH + m]]];
  let out = poly;
  for (const [inside, cut] of edges) { const src = out; out = []; for (let i = 0; i < src.length; i++) { const a = src[i], b = src[(i + 1) % src.length]; const ia = inside(a), ib = inside(b); if (ia) out.push(a); if (ia !== ib) out.push(cut(a, b)); } if (!out.length) break; }
  return out;
};
const water = [];
for (const e of raw.elements) {
  if (e.tags?.natural !== 'water') continue;
  const ways = e.type === 'relation' ? e.members.filter((m) => m.geometry).map((m) => m.geometry) : e.geometry ? [e.geometry] : [];
  for (const r of stitch(ways)) { const c = clip(ring(r)); if (c.length >= 3 && Math.abs(area(c)) > 30) water.push(c); }
}

// ---- green areas ----
const green = [];
for (const e of raw.elements) {
  const t = e.tags || {}; const kind = t.leisure === 'pitch' ? 2 : t.landuse === 'farmland' || t.landuse === 'orchard' ? 3 : (t.leisure === 'park' || t.leisure === 'garden' || t.landuse === 'grass' || t.landuse === 'forest' || t.natural === 'wood') ? 1 : 0;
  if (!kind || e.type !== 'way' || !e.geometry) continue;
  const c = clip(ring(e.geometry), 5); if (c.length >= 3) green.push({ p: c, t: kind });
}

// ---- grids: 1 = building, 2 = water (bridges cut a dry path through it) ----
const fill = (grid, cols, rows, cell, rings, bit) => {
  let y0 = Infinity, y1 = -Infinity; for (const r of rings) for (const q of r) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  for (let j = Math.max(0, Math.floor(y0 / cell)); j <= Math.min(rows - 1, Math.floor(y1 / cell)); j++) {
    const y = (j + 0.5) * cell; const xs = [];
    for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil(xs[k] / cell - 0.5)); i <= Math.min(cols - 1, Math.floor(xs[k + 1] / cell - 0.5)); i++) grid[j * cols + i] |= bit;
  }
};
const FINE = CELL / 2, FC = COLS * 2, FR = ROWS * 2;
const fine = new Uint8Array(FC * FR);
for (const b of buildings) fill(fine, FC, FR, FINE, [b.p], 1);
fill(fine, FC, FR, FINE, water, 2);
for (const r of roads) if (r.b) for (let i = 0; i + 1 < r.p.length; i++) { // dry path along each bridge
  const a = r.p[i], b = r.p[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), half = Math.max(r.w / 2, 3.2);
  for (let s = 0; s <= len; s += FINE / 2) { const x = a[0] + (b[0] - a[0]) * s / len, y = a[1] + (b[1] - a[1]) * s / len;
    for (let j = Math.floor((y - half) / FINE); j <= Math.floor((y + half) / FINE); j++) for (let ii = Math.floor((x - half) / FINE); ii <= Math.floor((x + half) / FINE); ii++)
      if (ii >= 0 && j >= 0 && ii < FC && j < FR && Math.hypot((ii + 0.5) * FINE - x, (j + 0.5) * FINE - y) <= half) fine[j * FC + ii] &= ~2; }
}
const pack = (bit) => { const bytes = new Uint8Array(Math.ceil(COLS * ROWS / 8)); for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) { const f = (j * 2) * FC + i * 2; if ((fine[f] | fine[f + 1] | fine[f + FC] | fine[f + FC + 1]) & bit) bytes[(j * COLS + i) >> 3] |= 1 << ((j * COLS + i) & 7); } return Buffer.from(bytes).toString('base64'); };
const solidAt = (x, y) => { const i = Math.floor(x / FINE), j = Math.floor(y / FINE); return i < 0 || j < 0 || i >= FC || j >= FR ? 3 : fine[j * FC + i]; };

// ---- street trees: neem and palms along the streets, big shade trees on Nile Street ----
const segs = []; for (const r of roads) if (r.c > 0) for (let i = 0; i + 1 < r.p.length; i++) segs.push([r.p[i], r.p[i + 1], r.w / 2]);
const onRoad = (x, y) => { for (const [a, b, half] of segs) { if (Math.min(a[0], b[0]) - half > x || Math.max(a[0], b[0]) + half < x || Math.min(a[1], b[1]) - half > y || Math.max(a[1], b[1]) + half < y) continue; const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)); if (Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y) < half + 0.6) return true; } return false; };
const trees = [];
for (const r of roads) {
  if (r.c < 1 || r.b) continue; const gap = r.c >= 2 ? 17 : 26; let carry = rnd() * gap;
  for (let i = 0; i + 1 < r.p.length; i++) { const a = r.p[i], b = r.p[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 1) continue; const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    for (let s = carry; s < len; s += gap * (0.75 + rnd() * 0.5)) for (const side of [-1, 1]) { if (rnd() < 0.3) continue; const off = r.w / 2 + 1.6 + rnd() * 0.8; const x = a[0] + (b[0] - a[0]) * s / len + nx * off * side, y = a[1] + (b[1] - a[1]) * s / len + ny * off * side;
      if (!inBox([x, y]) || solidAt(x, y) || onRoad(x, y)) continue; const big = r.c >= 2 && rnd() < 0.5; trees.push([Math.round(x * 10), Math.round(y * 10), Math.round((big ? 3.4 + rnd() * 1.6 : 2 + rnd() * 1.3) * 10), rnd() < 0.22 ? 1 : 0]); }
    carry = (carry + gap) % gap; }
}
for (const g of green) if (g.t === 1 || g.t === 3) { const n = Math.min(60, Math.abs(area(g.p)) / (g.t === 3 ? 500 : 260)); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of g.p) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
  const tmp = new Uint8Array(1); for (let i = 0, tries = 0; i < n && tries < n * 8; tries++) { const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0); let inside = false; for (let a = 0, b = g.p.length - 1; a < g.p.length; b = a++) { const A = g.p[a], B = g.p[b]; if ((A[1] > y) !== (B[1] > y) && x < (B[0] - A[0]) * (y - A[1]) / (B[1] - A[1]) + A[0]) inside = !inside; }
    if (!inside || !inBox([x, y]) || solidAt(x, y) || onRoad(x, y)) continue; trees.push([Math.round(x * 10), Math.round(y * 10), Math.round((2.2 + rnd() * 2) * 10), rnd() < 0.4 ? 1 : 0]); i++; } void tmp; }

// ---- write ----
const map = {
  about: 'Central Khartoum. Map data (c) OpenStreetMap contributors, Open Database License (openstreetmap.org/copyright).',
  w: Math.round(MW * 10), h: Math.round(MH * 10), cell: CELL, cols: COLS, rows: ROWS,
  solid: pack(1), wet: pack(2),
  buildings: buildings.map((b) => ({ p: flat(b.p), h: Math.round(b.h * 10) / 10, ...(b.k ? { k: b.k } : {}), ...(b.s ? { s: b.s } : {}), ...(b.n ? { n: b.n } : {}) })),
  roads: roads.map((r) => ({ p: flat(r.p), w: Math.round(r.w * 10) / 10, c: r.c, ...(r.b ? { b: 1 } : {}), ...(r.n ? { n: r.n } : {}) })),
  water: water.map(flat), green: green.map((g) => ({ p: flat(g.p), t: g.t })), trees,
  labels: [...LANDMARKS, ...LABELS].map(([la, lo, name, style]) => ({ x: Math.round(px(lo) * 10), y: Math.round(py(la) * 10), n: name, s: style })),
  districts: [
    { n: 'Nile Street', x: px(32.5190), y: py(15.6066) }, { n: 'Corinthia and the Museum', x: px(32.5112), y: py(15.6052) },
    { n: 'Souq al-Arabi', x: px(32.5210), y: py(15.6022) }, { n: 'Al-Kabir Mosque quarter', x: px(32.5252), y: py(15.6034) },
  ].map((d) => ({ n: d.n, x: Math.round(d.x), y: Math.round(d.y) })),
};
const outFile = join(here, '..', 'web', 'data', 'map.json');
mkdirSync(dirname(outFile), { recursive: true });
const text = JSON.stringify(map); writeFileSync(outFile, text);
let solidCells = 0, wetCells = 0; for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) { const f = (j * 2) * FC + i * 2; const v = fine[f] | fine[f + 1] | fine[f + FC] | fine[f + FC + 1]; if (v & 1) solidCells++; if (v & 2) wetCells++; }
console.log(`Map ${MW.toFixed(0)} x ${MH.toFixed(0)} m, grid ${COLS} x ${ROWS}`);
console.log(`${buildings.length} buildings (${buildings.filter((b) => b.k === 1).length} neutral, ${buildings.filter((b) => b.k === 2).length} landmarks), ${roads.length} roads (${roads.filter((r) => r.b).length} bridge parts), ${water.length} water rings, ${green.length} green areas, ${trees.length} trees`);
console.log(`Cells: ${(100 * solidCells / (COLS * ROWS)).toFixed(1)}% building, ${(100 * wetCells / (COLS * ROWS)).toFixed(1)}% water. File ${(text.length / 1e6).toFixed(2)} MB -> ${outFile}`);

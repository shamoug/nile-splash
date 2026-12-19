// Fetches the OpenStreetMap geometry of central Khartoum ONCE, at build time.
// The game never talks to this server: the baked map ships inside the game.
// Map data (c) OpenStreetMap contributors, Open Database License.
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'cache', 'osm-raw.json');

import { BBOX } from './bbox.mjs';
const b = BBOX.join(',');

const query = `[out:json][timeout:120];
(
  way["building"](${b});
  way["highway"](${b});
  nwr["natural"~"water|wood|beach|sand|scrub"](${b});
  nwr["waterway"~"riverbank|dock"](${b});
  nwr["landuse"~"forest|farmland|grass|orchard|retail|military|cemetery|recreation_ground"](${b});
  nwr["leisure"~"park|garden|stadium|pitch|marina"](${b});
  node["name"]["tourism"](${b});
  node["name"]["amenity"](${b});
  nwr["office"~"government|diplomatic"](${b});
  nwr["military"](${b});
  node["natural"="tree"](${b});
);
out body geom;`;

const endpoints = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

if (existsSync(out) && !process.argv.includes('--force')) {
  console.log('Already fetched:', out, '(use --force to fetch again)');
  process.exit(0);
}

let lastErr = null;
for (let attempt = 0; attempt < 6; attempt++) {
  const url = endpoints[attempt % endpoints.length];
  try {
    console.log('Asking', url, '...');
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'map-bake-script/0.1' },
      body: 'data=' + encodeURIComponent(query),
      signal: AbortSignal.timeout(150000),
    });
    const text = await res.text();
    if (!res.ok || !text.trim().startsWith('{')) throw new Error('HTTP ' + res.status + ': ' + text.slice(0, 120).replace(/\s+/g, ' '));
    const json = JSON.parse(text);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(json));
    const n = { node: 0, way: 0, relation: 0 };
    for (const e of json.elements) n[e.type]++;
    console.log(`Saved ${(text.length / 1e6).toFixed(2)} MB: ${n.way} ways, ${n.relation} relations, ${n.node} nodes`);
    process.exit(0);
  } catch (e) {
    lastErr = e;
    console.log('  failed:', e.message);
    await new Promise((r) => setTimeout(r, 4000 + attempt * 3000));
  }
}
console.error('Could not fetch the map:', lastErr?.message);
process.exit(1);

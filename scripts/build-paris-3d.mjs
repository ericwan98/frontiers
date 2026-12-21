// Builds src/maps/paris-buildings.bin: real Paris buildings (footprint, height, ground elevation,
// architectural kind, nearest named voie) from IGN BD TOPO V3, plus official green spaces (Bois,
// parks, gardens, cemeteries) from opendata.paris.fr and a real elevation grid of Paris.
//
// Sources (both Licence Ouverte / ODbL):
// - IGN Géoplateforme WFS BDTOPO_V3:batiment (https://data.geopf.fr/wfs/ows)
// - Ville de Paris Espaces verts (https://opendata.paris.fr/explore/dataset/espaces_verts/)
import { readFileSync, writeFileSync } from "node:fs";
import { fetchJson, polygons, ringArea } from "./lib.mjs";
import { arrondissements } from "./paris.mjs";

const IGN_WFS = "https://data.geopf.fr/wfs/ows";
const PARKS_URL =
  "https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/espaces_verts/exports/geojson?where=type_ev%20in%20(%22Bois%22%2C%22Promenades%20ouvertes%22%2C%22Cimeti%C3%A8res%22)";
const OUT = "src/maps/paris-buildings.bin";
const STREETS_PATH = "src/maps/paris-streets.json";
const PARIS_PATH = "src/maps/paris.json";

const SIMPLIFY_TOL = 0.13; // map units (~2.4 m)
const MAX_VERTS = 28;
const MIN_AREA_M2 = 22;
const MIN_HEIGHT_M = 2.8;
const MAX_STREET_DIST = 5.2; // map units (~95 m) to associate interior courtyard buildings
const ELEV_W = 64;
const ELEV_H = 36;

// Hero monuments where a sculpted 3D mesh replaces the flat IGN prism right at its centre.
// (Louvre U-wings stay real IGN; only the Cour Napoléon centre is reserved for the glass Pyramid.)
const HERO_CLEAR = [
  { name: "eiffel", x: 290.5, y: 275.7, r: 5.5 },
  { name: "triomphe", x: 292.6, y: 182.3, r: 3.4 },
  { name: "notredame", x: 511.4, y: 308.5, r: 4.5 },
  { name: "sacrecoeur", x: 484.3, y: 104.2, r: 4.2 },
  { name: "pantheon", x: 497.5, y: 349.7, r: 3.6 },
  { name: "invalides", x: 362.3, y: 295.7, r: 3.2 },
  { name: "opera", x: 438.5, y: 193.3, r: 4.2 },
  { name: "concorde", x: 397.0, y: 232.1, r: 2.0 },
  { name: "bastille", x: 588.4, y: 307.9, r: 2.0 },
];

const { projection, height } = await arrondissements();
const width = 1000;
const kmPerUnit = 6371 / projection.scale();
const mPerUnit = kmPerUnit * 1000;
const parisMap = JSON.parse(readFileSync(PARIS_PATH, "utf8"));
const streetsData = JSON.parse(readFileSync(STREETS_PATH, "utf8"));

console.log(`Projection ready: ${width}x${height}, 1 unit = ${mPerUnit.toFixed(2)} m`);

// 1. Build a fast point-in-Paris check from the 20 arrondissement polygons.
const parisPolys = parisMap.regions.flatMap((r) =>
  r.geometry.map((poly) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of poly[0]) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return { poly, minX, minY, maxX, maxY };
  }),
);

function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inParis(x, y) {
  for (const p of parisPolys) {
    if (x < p.minX || x > p.maxX || y < p.minY || y > p.maxY) continue;
    if (!pointInRing(x, y, p.poly[0])) continue;
    let inHole = false;
    for (let h = 1; h < p.poly.length; h++) {
      if (pointInRing(x, y, p.poly[h])) { inHole = true; break; }
    }
    if (!inHole) return true;
  }
  return false;
}

// 2. Spatial grid index of all 6,183 named voies' boundary points for exact nearest-street lookup.
const GRID_CELL = 6;
const GRID_COLS = Math.ceil(width / GRID_CELL) + 1;
const GRID_ROWS = Math.ceil(height / GRID_CELL) + 1;
const streetGrid = Array.from({ length: GRID_COLS * GRID_ROWS }, () => []);

function parsePathPoints(d) {
  const pts = [];
  for (const part of d.split("M").slice(1)) {
    const [move, line = ""] = part.replace(/z/g, "").split("l");
    const m = move.match(/-?\d*\.?\d+/g);
    if (!m || m.length < 2) continue;
    let x = Number(m[0]);
    let y = Number(m[1]);
    pts.push([x, y]);
    const rel = line.match(/-?\d*\.?\d+/g);
    if (rel) {
      for (let i = 0; i + 1 < rel.length; i += 2) {
        const nx = x + Number(rel[i]);
        const ny = y + Number(rel[i + 1]);
        const len = Math.hypot(nx - x, ny - y);
        const steps = Math.max(1, Math.ceil(len / 2.5));
        for (let s = 1; s <= steps; s++) {
          pts.push([x + ((nx - x) * s) / steps, y + ((ny - y) * s) / steps]);
        }
        x = nx;
        y = ny;
      }
    }
  }
  return pts;
}

console.log(`Indexing ${streetsData.voies.length} named voies...`);
for (let vi = 0; vi < streetsData.voies.length; vi++) {
  const pts = parsePathPoints(streetsData.voies[vi].d);
  for (const [x, y] of pts) {
    const gx = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(x / GRID_CELL)));
    const gy = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(y / GRID_CELL)));
    streetGrid[gy * GRID_COLS + gx].push([x, y, vi]);
  }
}

function nearestVoie(x, y) {
  const gx = Math.floor(x / GRID_CELL);
  const gy = Math.floor(y / GRID_CELL);
  let bestDist2 = MAX_STREET_DIST * MAX_STREET_DIST;
  let bestVi = 0xffff;
  const rad = Math.ceil(MAX_STREET_DIST / GRID_CELL);
  for (let dy = -rad; dy <= rad; dy++) {
    const cy = gy + dy;
    if (cy < 0 || cy >= GRID_ROWS) continue;
    for (let dx = -rad; dx <= rad; dx++) {
      const cx = gx + dx;
      if (cx < 0 || cx >= GRID_COLS) continue;
      const bucket = streetGrid[cy * GRID_COLS + cx];
      for (let i = 0; i < bucket.length; i++) {
        const [sx, sy, vi] = bucket[i];
        const d2 = (sx - x) ** 2 + (sy - y) ** 2;
        if (d2 < bestDist2) {
          bestDist2 = d2;
          bestVi = vi;
        }
      }
    }
  }
  return bestVi;
}

// 3. Fetch official Paris green spaces (Bois de Boulogne, Bois de Vincennes, parks, cemeteries).
console.log("Fetching official Paris green spaces from opendata.paris.fr...");
const parksGeo = await fetchJson(PARKS_URL);
const parkPolys = [];
for (const f of parksGeo.features ?? []) {
  if (!f.geometry) continue;
  const type = f.properties?.type_ev;
  const kind = type === "Bois" ? 0 : type === "Cimetières" ? 2 : 1;
  for (const poly of polygons(f.geometry)) {
    const outer = poly[0].map((p) => projection(p)).filter(Boolean);
    const simp = simplifyClosed(outer, kind === 0 ? 0.35 : 0.25, kind === 0 ? 96 : 36);
    if (simp.length < 3) continue;
    const areaM2 = Math.abs(ringArea([...simp, simp[0]])) * mPerUnit * mPerUnit;
    if (kind !== 0 && areaM2 < 2200) continue;
    parkPolys.push({ kind, ring: simp });
  }
}
console.log(`Kept ${parkPolys.length} official park/Bois/cemetery polygons.`);

// 4. Fetch ALL real Paris buildings from IGN BD TOPO V3 via polite tiled WFS.
const LAT_MIN = 48.814, LAT_MAX = 48.904;
const LON_MIN = 2.223, LON_MAX = 2.471;
const NX = 8, NY = 6;
const tiles = [];
for (let iy = 0; iy < NY; iy++) {
  const lat0 = LAT_MIN + ((LAT_MAX - LAT_MIN) * iy) / NY;
  const lat1 = LAT_MIN + ((LAT_MAX - LAT_MIN) * (iy + 1)) / NY;
  for (let ix = 0; ix < NX; ix++) {
    const lon0 = LON_MIN + ((LON_MAX - LON_MIN) * ix) / NX;
    const lon1 = LON_MIN + ((LON_MAX - LON_MIN) * (ix + 1)) / NX;
    // Only keep tiles that intersect Paris intra-muros (test a 4x4 grid inside the tile).
    let hitsParis = false;
    for (let sy = 0; sy <= 3 && !hitsParis; sy++) {
      for (let sx = 0; sx <= 3 && !hitsParis; sx++) {
        const pt = projection([lon0 + ((lon1 - lon0) * sx) / 3, lat0 + ((lat1 - lat0) * sy) / 3]);
        if (pt && inParis(pt[0], pt[1])) hitsParis = true;
      }
    }
    if (hitsParis) tiles.push({ lat0, lat1, lon0, lon1 });
  }
}

console.log(`Fetching IGN BD TOPO V3 buildings across ${tiles.length} Paris tiles...`);
const seen = new Set();
const buildings = [];
let overflowTiles = 0;

async function fetchTile(tile) {
  let startIndex = 0;
  while (true) {
    const url =
      `${IGN_WFS}?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment` +
      `&BBOX=${tile.lat0.toFixed(5)},${tile.lon0.toFixed(5)},${tile.lat1.toFixed(5)},${tile.lon1.toFixed(5)},urn:ogc:def:crs:EPSG::4326` +
      `&COUNT=5000&STARTINDEX=${startIndex}` +
      `&PROPERTYNAME=cleabs,geometrie,hauteur,altitude_minimale_sol,nature,usage_1` +
      `&OUTPUTFORMAT=application/json`;
    let data;
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const res = await fetch(url);
        if (res.status === 429 || res.status >= 500) {
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
          continue;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        data = await res.json();
        break;
      } catch (e) {
        if (attempt === 5) throw e;
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
      }
    }
    if (!data) throw new Error(`Failed tile after retries: ${url}`);
    const feats = data.features ?? [];
    for (const f of feats) {
      const p = f.properties ?? {};
      const id = p.cleabs;
      if (id && seen.has(id)) continue;
      if (id) seen.add(id);
      const h = Number(p.hauteur) || 0;
      const nature = String(p.nature || "");
      const isMonument = /monument|eglise|église|chapelle|château|chateau|tour|arc/i.test(nature);
      if (h < MIN_HEIGHT_M && !isMonument) continue;
      if (!f.geometry) continue;

      const polys = polygons(f.geometry);
      for (const poly of polys) {
        const outerRaw = poly[0].map((pt) => projection(pt)).filter(Boolean);
        if (outerRaw.length < 4) continue;
        // Centroid check for Paris intra-muros.
        let cx = 0, cy = 0;
        const n0 = outerRaw.length - 1;
        for (let i = 0; i < n0; i++) { cx += outerRaw[i][0]; cy += outerRaw[i][1]; }
        cx /= n0; cy /= n0;
        if (!inParis(cx, cy)) continue;

        // Skip flat prism right under sculpted hero landmarks (Eiffel, Arc, Notre-Dame, etc.).
        let suppressed = false;
        for (const hero of HERO_CLEAR) {
          if ((cx - hero.x) ** 2 + (cy - hero.y) ** 2 < hero.r ** 2) { suppressed = true; break; }
        }
        if (suppressed) continue;

        const ring = simplifyClosed(outerRaw, SIMPLIFY_TOL, MAX_VERTS);
        if (ring.length < 3) continue;
        const area = Math.abs(ringArea([...ring, ring[0]]));
        const areaM2 = area * mPerUnit * mPerUnit;
        if (areaM2 < MIN_AREA_M2 && !isMonument) continue;

        // Ensure consistent CCW winding in map space (x right, y down).
        const signed = signedArea(ring);
        if (signed > 0) ring.reverse();

        const zSol = Number(p.altitude_minimale_sol) || 35;
        let kind = 0;
        if (isMonument) kind = 1;
        else if (h >= 38) kind = 2; // modern high-rise (Montparnasse, Front de Seine, 13e, BNF...)
        else if (/industriel|commercial|sportif|serre/i.test(nature) || /commercial|industriel/i.test(String(p.usage_1 || ""))) kind = 3;

        const voieIdx = nearestVoie(cx, cy);
        buildings.push({
          ring,
          cx,
          cy,
          h: Math.max(3, Math.min(350, h || 15)),
          zSol: Math.max(20, Math.min(145, zSol)),
          kind,
          voieIdx,
        });
      }
    }
    if (feats.length < 5000) break;
    overflowTiles++;
    startIndex += feats.length;
  }
}

// Run politely with concurrency 2 and small pause so IGN WFS never rate-limits.
let done = 0;
const queue = [...tiles];
await Promise.all(
  Array.from({ length: 2 }, async () => {
    while (queue.length) {
      const t = queue.shift();
      await fetchTile(t);
      done++;
      if (done % 10 === 0 || done === tiles.length) {
        console.log(`  tiles ${done}/${tiles.length} — ${buildings.length} Paris buildings kept`);
      }
      await new Promise((r) => setTimeout(r, 150));
    }
  }),
);
if (overflowTiles) console.log(`  paginated ${overflowTiles} dense tiles`);

// 5. Build a smooth real elevation grid (64x36) from the IGN building ground altitudes.
const elevSum = new Float64Array(ELEV_W * ELEV_H);
const elevCnt = new Uint32Array(ELEV_W * ELEV_H);
for (const b of buildings) {
  const gx = Math.max(0, Math.min(ELEV_W - 1, Math.floor((b.cx / width) * ELEV_W)));
  const gy = Math.max(0, Math.min(ELEV_H - 1, Math.floor((b.cy / height) * ELEV_H)));
  const idx = gy * ELEV_W + gx;
  elevSum[idx] += b.zSol;
  elevCnt[idx]++;
}
const elevGrid = new Float32Array(ELEV_W * ELEV_H);
for (let i = 0; i < elevGrid.length; i++) elevGrid[i] = elevCnt[i] ? elevSum[i] / elevCnt[i] : NaN;

// Fill missing cells (Bois, Seine) via iterative neighbour diffusion.
for (let pass = 0; pass < 18; pass++) {
  const next = new Float32Array(elevGrid);
  for (let y = 0; y < ELEV_H; y++) {
    for (let x = 0; x < ELEV_W; x++) {
      const idx = y * ELEV_W + x;
      if (!Number.isNaN(elevGrid[idx])) continue;
      let s = 0, c = 0;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= ELEV_W || ny < 0 || ny >= ELEV_H) continue;
        const v = elevGrid[ny * ELEV_W + nx];
        if (!Number.isNaN(v)) { s += v; c++; }
      }
      if (c) next[idx] = s / c;
    }
  }
  elevGrid.set(next);
}
// Gentle Gaussian-like smoothing pass so hills (Montmartre, Belleville, Panthéon) read cleanly.
for (let pass = 0; pass < 2; pass++) {
  const next = new Float32Array(elevGrid);
  for (let y = 0; y < ELEV_H; y++) {
    for (let x = 0; x < ELEV_W; x++) {
      let s = 0, w = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = Math.max(0, Math.min(ELEV_W - 1, x + dx));
          const ny = Math.max(0, Math.min(ELEV_H - 1, y + dy));
          const wt = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
          s += (elevGrid[ny * ELEV_W + nx] || 35) * wt;
          w += wt;
        }
      }
      next[y * ELEV_W + x] = s / w;
    }
  }
  elevGrid.set(next);
}

// 6. Pack everything into compact binary format: src/maps/paris-buildings.bin
// Header (24 bytes):
//   0..3   "PB3D"
//   4..5   Uint16 version = 1
//   6..7   Uint16 elevW (64)
//   8..9   Uint16 elevH (36)
//   10..11 Uint16 parkCount
//   12..15 Uint32 buildingCount
//   16..19 Float32 width
//   20..23 Float32 height
// Elevation grid: elevW * elevH * Uint8 (metres above 20 m, clamped 0..140 -> 20..160 m)
// Parks: for each park -> Uint8 kind, Uint16 nVerts, nVerts * (Uint16 qx, Uint16 qy)
// Buildings: for each building ->
//   Uint16 voieIdx, Uint16 hQ (height * 4), Uint8 zQ (zSol - 20), Uint8 kind, Uint8 nVerts,
//   nVerts * (Uint16 qx, Uint16 qy)

let totalBytes = 24 + ELEV_W * ELEV_H;
for (const p of parkPolys) totalBytes += 3 + p.ring.length * 4;
for (const b of buildings) totalBytes += 7 + b.ring.length * 4;

const buf = Buffer.allocUnsafe(totalBytes);
let o = 0;
buf.write("PB3D", 0, 4, "ascii"); o = 4;
buf.writeUInt16LE(1, o); o += 2;
buf.writeUInt16LE(ELEV_W, o); o += 2;
buf.writeUInt16LE(ELEV_H, o); o += 2;
buf.writeUInt16LE(parkPolys.length, o); o += 2;
buf.writeUInt32LE(buildings.length, o); o += 4;
buf.writeFloatLE(width, o); o += 4;
buf.writeFloatLE(height, o); o += 4;

for (let i = 0; i < ELEV_W * ELEV_H; i++) {
  buf.writeUInt8(Math.max(0, Math.min(255, Math.round((elevGrid[i] || 35) - 20))), o++);
}

const qx = (x) => Math.max(0, Math.min(65535, Math.round((x / width) * 65535)));
const qy = (y) => Math.max(0, Math.min(65535, Math.round((y / height) * 65535)));

for (const p of parkPolys) {
  buf.writeUInt8(p.kind, o++);
  buf.writeUInt16LE(p.ring.length, o); o += 2;
  for (const [x, y] of p.ring) {
    buf.writeUInt16LE(qx(x), o); o += 2;
    buf.writeUInt16LE(qy(y), o); o += 2;
  }
}

let linked = 0;
const kindCounts = [0, 0, 0, 0];
let maxH = 0, minZ = 999, maxZ = 0;
for (const b of buildings) {
  if (b.voieIdx !== 0xffff) linked++;
  kindCounts[b.kind]++;
  if (b.h > maxH) maxH = b.h;
  if (b.zSol < minZ) minZ = b.zSol;
  if (b.zSol > maxZ) maxZ = b.zSol;
  buf.writeUInt16LE(b.voieIdx, o); o += 2;
  buf.writeUInt16LE(Math.round(b.h * 4), o); o += 2;
  buf.writeUInt8(Math.max(0, Math.min(255, Math.round(b.zSol - 20))), o++);
  buf.writeUInt8(b.kind, o++);
  buf.writeUInt8(b.ring.length, o++);
  for (const [x, y] of b.ring) {
    buf.writeUInt16LE(qx(x), o); o += 2;
    buf.writeUInt16LE(qy(y), o); o += 2;
  }
}

writeFileSync(OUT, buf);
console.log(
  `${OUT}: ${buildings.length} real Paris buildings (${linked} linked to a named voie, kinds=${JSON.stringify(kindCounts)}), ` +
    `${parkPolys.length} official green spaces, height max=${maxH.toFixed(1)} m, elev=[${minZ.toFixed(0)}..${maxZ.toFixed(0)}] m, ` +
    `${(buf.length / 1024 / 1024).toFixed(2)} MB raw`,
);

function signedArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  }
  return a / 2;
}

function simplifyClosed(raw, tol, maxVerts) {
  const open = raw.length > 1 && raw[0][0] === raw.at(-1)[0] && raw[0][1] === raw.at(-1)[1] ? raw.slice(0, -1) : raw;
  if (open.length <= 3) return open;
  let pts = dp([...open, open[0]], tol).slice(0, -1);
  // If still too many vertices, increase tolerance gently.
  let t = tol * 1.6;
  while (pts.length > maxVerts && t < 3) {
    pts = dp([...open, open[0]], t).slice(0, -1);
    t *= 1.5;
  }
  return pts.slice(0, maxVerts);
}

function dp(ring, tol) {
  const keep = new Uint8Array(ring.length);
  keep[0] = keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    let max = 0, at = -1;
    for (let k = i + 1; k < j; k++) {
      const dist = segDist(ring[k], ring[i], ring[j]);
      if (dist > max) { max = dist; at = k; }
    }
    if (max > tol) { keep[at] = 1; stack.push([i, at], [at, j]); }
  }
  return ring.filter((_, i) => keep[i]);
}

function segDist([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

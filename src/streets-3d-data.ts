// Pure decoder and geometry builder for real Paris 3D data (src/maps/paris-buildings.bin):
// - Real IGN BD TOPO V3 building footprints, heights (m), ground altitudes (m) and kinds
// - Official Ville de Paris green spaces (Bois de Boulogne, Bois de Vincennes, parks, cemeteries)
// - Smooth real elevation grid of Paris (Seine 25 m -> Butte Montmartre 129 m)
// Pure TypeScript with zero WebGL/DOM dependencies so Vitest can test it directly.
import type { StreetGroup } from "./streets.ts";

export type MonumentId =
  | "eiffel"
  | "triomphe"
  | "notredame"
  | "sacrecoeur"
  | "louvre"
  | "pantheon"
  | "invalides"
  | "opera"
  | "grand_palais"
  | "concorde"
  | "bastille";

export interface MonumentSpec {
  id: MonumentId;
  en: string;
  fr: string;
  /** Map coordinates (same frame as paris.json / paris-streets.json). */
  x: number;
  y: number;
  /** Map units within which any found street unlocks this sculpted hero landmark. */
  unlock: number;
}

/**
 * 10 sculpted hero landmarks whose arches, lattice, glass pyramid or domes go beyond flat
 * extrusions. All other Parisian landmarks (Tour Montparnasse, Grand Palais, BNF, Centre Pompidou,
 * Front de Seine, Louvre U-wings, Hôtel de Ville, gares...) come directly from IGN BD TOPO V3.
 */
export const PARIS_MONUMENTS: readonly MonumentSpec[] = [
  { id: "eiffel", en: "Eiffel Tower", fr: "Tour Eiffel", x: 290.5, y: 275.7, unlock: 22 },
  { id: "triomphe", en: "Arc de Triomphe", fr: "Arc de Triomphe", x: 292.6, y: 182.3, unlock: 18 },
  { id: "notredame", en: "Notre-Dame", fr: "Notre-Dame", x: 511.4, y: 308.5, unlock: 20 },
  { id: "sacrecoeur", en: "Sacré-Cœur", fr: "Sacré-Cœur", x: 484.3, y: 104.2, unlock: 22 },
  { id: "louvre", en: "Louvre Pyramid", fr: "Pyramide du Louvre", x: 455.6, y: 260.0, unlock: 22 },
  { id: "pantheon", en: "Panthéon", fr: "Panthéon", x: 497.5, y: 349.7, unlock: 18 },
  { id: "invalides", en: "Les Invalides", fr: "Dôme des Invalides", x: 362.3, y: 295.7, unlock: 22 },
  { id: "opera", en: "Palais Garnier", fr: "Opéra Garnier", x: 438.5, y: 193.3, unlock: 18 },
  { id: "grand_palais", en: "Grand Palais", fr: "Grand Palais", x: 362.7, y: 228.6, unlock: 20 },
  { id: "concorde", en: "Luxor Obelisk", fr: "Obélisque de la Concorde", x: 397.0, y: 232.1, unlock: 18 },
  { id: "bastille", en: "July Column", fr: "Colonne de Juillet", x: 588.4, y: 307.9, unlock: 18 },
];

export interface OfficialPark {
  /** 0 = Bois (Boulogne / Vincennes), 1 = Parc / Jardin, 2 = Cimetière */
  kind: number;
  /** Interleaved [x0, y0, x1, y1, ...] in map coordinates. */
  ring: Float32Array;
}

export interface Paris3DData {
  width: number;
  height: number;
  elevW: number;
  elevH: number;
  /** Elevation in metres above 20 m baseline (add 20 to get metres NGF). */
  elev: Uint8Array;
  parks: OfficialPark[];
  buildingCount: number;
  voieIdx: Uint16Array;
  /** Real building height in metres. */
  heightM: Float32Array;
  /** Real ground elevation in metres NGF. */
  zSolM: Float32Array;
  /** 0 = Haussmannian/res, 1 = Monument/Church, 2 = Modern high-rise >=38m, 3 = Commercial/Civic */
  kind: Uint8Array;
  vertStart: Uint32Array;
  vertCount: Uint8Array;
  /** Interleaved [x0, y0, x1, y1, ...] in map coordinates for all buildings concatenated. */
  verts: Float32Array;
}

export interface StreetAnchor {
  x: number;
  z: number;
  y: number;
  radius: number;
}

/** Exaggerated architectural scales so Paris's silhouette and hills read dramatically from above. */
export const METRES_TO_WORLD_H = 0.24; // 210 m Tour Montparnasse -> 50.4 units; 22 m Haussmann -> 5.3 units
export const SEINE_ELEV_M = 28;
export const METRES_TO_WORLD_RELIEF = 0.135; // 129 m Montmartre -> +13.6 units above the Seine!

/** Decodes src/maps/paris-buildings.bin into compact typed arrays. */
export function decodeParis3D(buffer: ArrayBuffer): Paris3DData {
  const view = new DataView(buffer);
  const magic =
    String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== "PB3D") throw new Error(`Invalid PB3D header: ${magic}`);
  let o = 4;
  const version = view.getUint16(o, true); o += 2;
  if (version !== 1) throw new Error(`Unsupported PB3D version: ${version}`);
  const elevW = view.getUint16(o, true); o += 2;
  const elevH = view.getUint16(o, true); o += 2;
  const parkCount = view.getUint16(o, true); o += 2;
  const buildingCount = view.getUint32(o, true); o += 4;
  const width = view.getFloat32(o, true); o += 4;
  const height = view.getFloat32(o, true); o += 4;

  const elev = new Uint8Array(buffer, o, elevW * elevH);
  o += elevW * elevH;

  const sx = width / 65535;
  const sy = height / 65535;
  const parks: OfficialPark[] = new Array(parkCount);
  for (let i = 0; i < parkCount; i++) {
    const kind = view.getUint8(o++);
    const n = view.getUint16(o, true); o += 2;
    const ring = new Float32Array(n * 2);
    for (let j = 0; j < n; j++) {
      ring[j * 2] = view.getUint16(o, true) * sx;
      ring[j * 2 + 1] = view.getUint16(o + 2, true) * sy;
      o += 4;
    }
    parks[i] = { kind, ring };
  }

  // First quick scan to size the flat vertex Float32Array exactly once.
  const bStart = o;
  let totalVerts = 0;
  for (let i = 0; i < buildingCount; i++) {
    const n = view.getUint8(o + 6);
    totalVerts += n;
    o += 7 + n * 4;
  }

  const voieIdx = new Uint16Array(buildingCount);
  const heightM = new Float32Array(buildingCount);
  const zSolM = new Float32Array(buildingCount);
  const kind = new Uint8Array(buildingCount);
  const vertStart = new Uint32Array(buildingCount);
  const vertCount = new Uint8Array(buildingCount);
  const verts = new Float32Array(totalVerts * 2);

  o = bStart;
  let vCursor = 0;
  for (let i = 0; i < buildingCount; i++) {
    voieIdx[i] = view.getUint16(o, true); o += 2;
    heightM[i] = view.getUint16(o, true) * 0.25; o += 2;
    zSolM[i] = view.getUint8(o++) + 20;
    kind[i] = view.getUint8(o++);
    const n = view.getUint8(o++);
    vertStart[i] = vCursor;
    vertCount[i] = n;
    for (let j = 0; j < n; j++) {
      verts[vCursor * 2] = view.getUint16(o, true) * sx;
      verts[vCursor * 2 + 1] = view.getUint16(o + 2, true) * sy;
      vCursor++;
      o += 4;
    }
  }

  return { width, height, elevW, elevH, elev, parks, buildingCount, voieIdx, heightM, zSolM, kind, vertStart, vertCount, verts };
}

/** Smooth bilinear ground elevation in metres NGF at map coordinates (x, y). */
export function sampleElevationM(data: Paris3DData, x: number, y: number): number {
  const fx = Math.max(0, Math.min(data.elevW - 1.001, (x / data.width) * (data.elevW - 1)));
  const fy = Math.max(0, Math.min(data.elevH - 1.001, (y / data.height) * (data.elevH - 1)));
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  const row0 = y0 * data.elevW;
  const row1 = (y0 + 1) * data.elevW;
  const a = data.elev[row0 + x0] + 20;
  const b = data.elev[row0 + x0 + 1] + 20;
  const c = data.elev[row1 + x0] + 20;
  const d = data.elev[row1 + x0 + 1] + 20;
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

/** World Y height of the sculpted terrain surface at map coordinates (x, y). */
export function terrainY(data: Paris3DData, x: number, y: number): number {
  return Math.max(0, (sampleElevationM(data, x, y) - SEINE_ELEV_M) * METRES_TO_WORLD_RELIEF);
}

/**
 * Fast ear-clipping triangulation of a simple 2D polygon ring (convex or concave, like Parisian
 * L-shaped / U-shaped courtyards). Returns triangle vertex index triplets [a, b, c, ...] in [0..n-1].
 */
export function triangulateRing(verts: Float32Array, startVert: number, n: number): number[] {
  if (n < 3) return [];
  if (n === 3) return [0, 1, 2];

  // Ensure positive signed area (counter-clockwise in standard math coords) for ear test.
  const idx = new Array<number>(n);
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const xi = verts[(startVert + i) * 2], yi = verts[(startVert + i) * 2 + 1];
    const xj = verts[(startVert + j) * 2], yj = verts[(startVert + j) * 2 + 1];
    area2 += xi * yj - xj * yi;
  }
  if (area2 < 0) {
    for (let i = 0; i < n; i++) idx[i] = n - 1 - i;
  } else {
    for (let i = 0; i < n; i++) idx[i] = i;
  }

  const out: number[] = [];
  let guard = n * n;
  while (idx.length > 3 && guard-- > 0) {
    const m = idx.length;
    let clipped = false;
    for (let i = 0; i < m; i++) {
      const a = idx[(i - 1 + m) % m];
      const b = idx[i];
      const c = idx[(i + 1) % m];
      const ax = verts[(startVert + a) * 2], ay = verts[(startVert + a) * 2 + 1];
      const bx = verts[(startVert + b) * 2], by = verts[(startVert + b) * 2 + 1];
      const cx = verts[(startVert + c) * 2], cy = verts[(startVert + c) * 2 + 1];
      const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (cross <= 1e-7) continue;

      let contains = false;
      for (let k = 0; k < m; k++) {
        const p = idx[k];
        if (p === a || p === b || p === c) continue;
        const px = verts[(startVert + p) * 2], py = verts[(startVert + p) * 2 + 1];
        if (pointInTri(px, py, ax, ay, bx, by, cx, cy)) {
          contains = true;
          break;
        }
      }
      if (contains) continue;

      out.push(a, b, c);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}

function pointInTri(px: number, py: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  const c1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
  const c2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
  const c3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
  return c1 >= -1e-7 && c2 >= -1e-7 && c3 >= -1e-7;
}

/** Parses compact `"M x y l dx dy … z"` street paths into vertex arrays for monument proximity checks. */
export function parsePathPoints(d: string): [number, number][] {
  const pts: [number, number][] = [];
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
        x += Number(rel[i]);
        y += Number(rel[i + 1]);
        pts.push([x, y]);
      }
    }
  }
  return pts;
}

export interface CityMeshArrays {
  positions: Float32Array;
  normals: Float32Array;
  /** vec4(revealIndex, worldHeight, facadeU, seed) */
  buildAttr: Float32Array;
  /** vec2(isRoof, kind) */
  metaAttr: Float32Array;
  indices: Uint32Array;
  buildingCount: number;
  /** Cumulative count of real buildings reconstructed after each findIndex (length = found.length). */
  buildingsByFind: Uint32Array;
  anchors: StreetAnchor[];
  monumentUnlocks: Map<MonumentId, number>;
}

const hash1 = (n: number) => {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453123;
  return s - Math.floor(s);
};

/**
 * Builds one flat GPU-ready BufferGeometry payload for ALL real IGN BD TOPO buildings associated
 * with the player's found streets, each tagged with its chronological findIndex for 60 FPS GPU rise.
 */
export function buildCityMesh(
  data: Paris3DData,
  found: StreetGroup[],
  voieIndexMap: Map<string, number>,
): CityMeshArrays {
  const cx = data.width / 2;
  const cy = data.height / 2;

  // Map every voie index (0..voies.length-1) -> earliest chronological findIndex (or -1 if unfound).
  const voieToFind = new Int32Array(voieIndexMap.size + 1).fill(-1);
  const anchors: StreetAnchor[] = new Array(found.length);
  const monumentUnlocks = new Map<MonumentId, number>();

  for (let fi = 0; fi < found.length; fi++) {
    const g = found[fi];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const v of g.voies) {
      const vi = voieIndexMap.get(v.n);
      if (vi !== undefined && voieToFind[vi] === -1) voieToFind[vi] = fi;
      if (v.b[0] < minX) minX = v.b[0];
      if (v.b[1] < minY) minY = v.b[1];
      if (v.b[2] > maxX) maxX = v.b[2];
      if (v.b[3] > maxY) maxY = v.b[3];
    }
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    anchors[fi] = {
      x: midX - cx,
      z: midY - cy,
      y: terrainY(data, midX, midY),
      radius: Math.max(3, Math.min(28, Math.hypot(maxX - minX, maxY - minY) / 2)),
    };

    // Monument unlock detection against this street's vertices.
    let pts: [number, number][] | null = null;
    for (const m of PARIS_MONUMENTS) {
      if (monumentUnlocks.has(m.id)) continue;
      const bx = Math.max(minX, Math.min(m.x, maxX));
      const by = Math.max(minY, Math.min(m.y, maxY));
      if ((bx - m.x) ** 2 + (by - m.y) ** 2 > m.unlock ** 2) continue;
      if (!pts) pts = g.voies.flatMap((v) => parsePathPoints(v.d));
      for (let i = 0; i < pts.length; i++) {
        if ((pts[i][0] - m.x) ** 2 + (pts[i][1] - m.y) ** 2 <= m.unlock ** 2) {
          monumentUnlocks.set(m.id, fi);
          break;
        }
      }
    }
  }

  // Pass 1: select real IGN buildings belonging to found streets and count exact vertices/indices.
  const selected: number[] = [];
  const selectedFind: number[] = [];
  const buildingsAtFind = new Uint32Array(found.length);
  let totalVerts = 0;
  let totalIndices = 0;

  for (let i = 0; i < data.buildingCount; i++) {
    const vi = data.voieIdx[i];
    if (vi === 0xffff || vi >= voieToFind.length) continue;
    const fi = voieToFind[vi];
    if (fi < 0) continue;
    const n = data.vertCount[i];
    if (n < 3) continue;
    selected.push(i);
    selectedFind.push(fi);
    buildingsAtFind[fi]++;
    // Walls: 4 vertices & 6 indices per edge; Roof: n vertices & (n - 2) * 3 indices.
    totalVerts += n * 4 + n;
    totalIndices += n * 6 + (n - 2) * 3;
  }

  const buildingsByFind = new Uint32Array(found.length);
  let running = 0;
  for (let fi = 0; fi < found.length; fi++) {
    running += buildingsAtFind[fi];
    buildingsByFind[fi] = running;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const buildAttr = new Float32Array(totalVerts * 4);
  const metaAttr = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIndices);

  let vOut = 0;
  let iOut = 0;
  const verts = data.verts;

  for (let s = 0; s < selected.length; s++) {
    const bi = selected[s];
    const fi = selectedFind[s];
    const n = data.vertCount[bi];
    const vs = data.vertStart[bi];
    const hWorld = Math.max(0.9, data.heightM[bi] * METRES_TO_WORLD_H);
    const kind = data.kind[bi];
    const seed = hash1(bi * 1.37 + 0.13);

    // Centroid for consistent base elevation on sloped hills (plus a -1.0 foundation skirt).
    let mx = 0, my = 0;
    for (let k = 0; k < n; k++) {
      mx += verts[(vs + k) * 2];
      my += verts[(vs + k) * 2 + 1];
    }
    mx /= n;
    my /= n;
    const yBase = terrainY(data, mx, my);
    const yFloor = yBase - 0.9; // embeds cleanly into sloped Montmartre / Belleville hillsides
    const yTop = yBase + hWorld;

    // Ensure outward wall normals: check signed area in (X = x - cx, Z = y - cy).
    let signedXZ = 0;
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n;
      const x0 = verts[(vs + k) * 2], z0 = verts[(vs + k) * 2 + 1];
      const x1 = verts[(vs + k2) * 2], z1 = verts[(vs + k2) * 2 + 1];
      signedXZ += x0 * z1 - x1 * z0;
    }
    // In XZ (X east, Z south), signedXZ > 0 means interior lies to the left of (dx, dz) -> outward normal is (dz, -dx) (+1).
    const flipN = signedXZ > 0 ? 1 : -1;

    // 1) Walls: 4 vertices per edge with crisp flat face normal and running facadeU.
    let runU = 0;
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n;
      const x0 = verts[(vs + k) * 2] - cx;
      const z0 = verts[(vs + k) * 2 + 1] - cy;
      const x1 = verts[(vs + k2) * 2] - cx;
      const z1 = verts[(vs + k2) * 2 + 1] - cy;
      const dx = x1 - x0;
      const dz = z1 - z0;
      const edgeLen = Math.hypot(dx, dz) || 1;
      const nx = (dz / edgeLen) * flipN;
      const nz = (-dx / edgeLen) * flipN;

      const u0 = runU;
      const u1 = runU + edgeLen;
      runU = u1;

      const baseIdx = vOut;
      // v0: bottom-left (floor), v1: bottom-right (floor), v2: top-right (roof), v3: top-left (roof)
      const xs = [x0, x1, x1, x0];
      const ys = [yFloor, yFloor, yTop, yTop];
      const zs = [z0, z1, z1, z0];
      const us = [u0, u1, u1, u0];
      const isTopVert = [0, 0, 1, 1];

      for (let c = 0; c < 4; c++) {
        const p3 = vOut * 3;
        positions[p3] = xs[c];
        positions[p3 + 1] = ys[c];
        positions[p3 + 2] = zs[c];
        normals[p3] = nx;
        normals[p3 + 1] = 0;
        normals[p3 + 2] = nz;
        const b4 = vOut * 4;
        buildAttr[b4] = fi;
        buildAttr[b4 + 1] = hWorld;
        buildAttr[b4 + 2] = us[c];
        buildAttr[b4 + 3] = seed;
        const m2 = vOut * 2;
        metaAttr[m2] = isTopVert[c] ? 0.5 : 0.0; // 0 = wall base, 0.5 = wall top, 1 = roof
        metaAttr[m2 + 1] = kind;
        vOut++;
      }

      if (flipN > 0) {
        indices[iOut++] = baseIdx;
        indices[iOut++] = baseIdx + 2;
        indices[iOut++] = baseIdx + 1;
        indices[iOut++] = baseIdx;
        indices[iOut++] = baseIdx + 3;
        indices[iOut++] = baseIdx + 2;
      } else {
        indices[iOut++] = baseIdx;
        indices[iOut++] = baseIdx + 1;
        indices[iOut++] = baseIdx + 2;
        indices[iOut++] = baseIdx;
        indices[iOut++] = baseIdx + 2;
        indices[iOut++] = baseIdx + 3;
      }
    }

    // 2) Roof: ear-clipped polygon cap (handles concave L/U/C Parisian courtyards accurately).
    const roofBase = vOut;
    for (let k = 0; k < n; k++) {
      const p3 = vOut * 3;
      positions[p3] = verts[(vs + k) * 2] - cx;
      positions[p3 + 1] = yTop;
      positions[p3 + 2] = verts[(vs + k) * 2 + 1] - cy;
      normals[p3] = 0;
      normals[p3 + 1] = 1;
      normals[p3 + 2] = 0;
      const b4 = vOut * 4;
      buildAttr[b4] = fi;
      buildAttr[b4 + 1] = hWorld;
      buildAttr[b4 + 2] = 0;
      buildAttr[b4 + 3] = seed;
      const m2 = vOut * 2;
      metaAttr[m2] = 1; // roof
      metaAttr[m2 + 1] = kind;
      vOut++;
    }
    const tris = triangulateRing(verts, vs, n);
    // triangulateRing outputs CCW in (x, y) -> in Three.js XZ (+Y up), reverse winding so front face points +Y.
    for (let t = 0; t < tris.length; t += 3) {
      indices[iOut++] = roofBase + tris[t];
      indices[iOut++] = roofBase + tris[t + 2];
      indices[iOut++] = roofBase + tris[t + 1];
    }
  }

  return {
    positions: positions.subarray(0, vOut * 3),
    normals: normals.subarray(0, vOut * 3),
    buildAttr: buildAttr.subarray(0, vOut * 4),
    metaAttr: metaAttr.subarray(0, vOut * 2),
    indices: indices.subarray(0, iOut),
    buildingCount: selected.length,
    buildingsByFind,
    anchors,
    monumentUnlocks,
  };
}

// Pure planning for the 3D Paris reconstruction: turns found streets into flanking Haussmannian
// building lots, park trees and monument triggers without touching WebGL or the DOM.
import type { StreetGroup } from "./streets.ts";

export type MonumentId =
  | "eiffel"
  | "triomphe"
  | "notredame"
  | "sacrecoeur"
  | "louvre"
  | "pantheon"
  | "invalides"
  | "montparnasse"
  | "opera"
  | "pompidou"
  | "concorde"
  | "bastille";

export interface MonumentSpec {
  id: MonumentId;
  en: string;
  fr: string;
  /** Map coordinates (same frame as paris.json / paris-streets.json). */
  x: number;
  y: number;
  /** Map units cleared around the monument so generic blocks never clip into it. */
  clear: number;
  /** Map units within which any found street unlocks the monument. */
  unlock: number;
}

/** Iconic Paris monuments at their projected map coordinates (measured from paris.json). */
export const PARIS_MONUMENTS: readonly MonumentSpec[] = [
  { id: "eiffel", en: "Eiffel Tower", fr: "Tour Eiffel", x: 290.5, y: 275.7, clear: 9, unlock: 22 },
  { id: "triomphe", en: "Arc de Triomphe", fr: "Arc de Triomphe", x: 292.6, y: 182.3, clear: 7, unlock: 18 },
  { id: "notredame", en: "Notre-Dame", fr: "Notre-Dame", x: 511.4, y: 308.5, clear: 8, unlock: 20 },
  { id: "sacrecoeur", en: "Sacré-Cœur", fr: "Sacré-Cœur", x: 484.3, y: 104.2, clear: 9, unlock: 22 },
  { id: "louvre", en: "Louvre Pyramid", fr: "Pyramide du Louvre", x: 455.6, y: 260.0, clear: 11, unlock: 22 },
  { id: "pantheon", en: "Panthéon", fr: "Panthéon", x: 497.5, y: 349.7, clear: 7, unlock: 18 },
  { id: "invalides", en: "Les Invalides", fr: "Dôme des Invalides", x: 362.3, y: 295.7, clear: 9, unlock: 22 },
  { id: "montparnasse", en: "Montparnasse Tower", fr: "Tour Montparnasse", x: 399.7, y: 374.6, clear: 7, unlock: 20 },
  { id: "opera", en: "Palais Garnier", fr: "Opéra Garnier", x: 438.5, y: 193.3, clear: 7, unlock: 18 },
  { id: "pompidou", en: "Centre Pompidou", fr: "Centre Pompidou", x: 520.6, y: 262.4, clear: 6.5, unlock: 18 },
  { id: "concorde", en: "Luxor Obelisk", fr: "Obélisque de la Concorde", x: 397.0, y: 232.1, clear: 7, unlock: 18 },
  { id: "bastille", en: "July Column", fr: "Colonne de Juillet", x: 588.4, y: 307.9, clear: 6, unlock: 18 },
];

export interface ParkZone {
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle: number;
}

/** Major Parisian parks, gardens and green belts: stay sage-green and sprout trees instead of blocks. */
export const PARIS_PARKS: readonly ParkZone[] = [
  { x: 307.1, y: 292.8, rx: 19, ry: 8, angle: 0.78 }, // Champ-de-Mars
  { x: 422.4, y: 244.9, rx: 21, ry: 8, angle: 0.34 }, // Jardin des Tuileries
  { x: 461.1, y: 349.8, rx: 16, ry: 12, angle: 0.08 }, // Jardin du Luxembourg
  { x: 348.3, y: 146.7, rx: 10, ry: 8, angle: 0 }, // Parc Monceau
  { x: 643.3, y: 139.4, rx: 16, ry: 12, angle: 0.1 }, // Buttes-Chaumont
  { x: 465.0, y: 494.7, rx: 13, ry: 10, angle: 0 }, // Parc Montsouris
  { x: 551.2, y: 363.7, rx: 14, ry: 9, angle: 0.42 }, // Jardin des Plantes
  { x: 210.1, y: 378.7, rx: 12, ry: 9, angle: -0.5 }, // Parc André-Citroën
  { x: 671.5, y: 61.2, rx: 18, ry: 12, angle: 0.15 }, // Parc de la Villette
  { x: 685.2, y: 257.0, rx: 19, ry: 15, angle: -0.3 }, // Père-Lachaise
];

/** True for the two Bois and major parks inside Paris. */
export function isPark(x: number, y: number): boolean {
  if (x < 168 || x > 772) return true; // Bois de Boulogne & Bois de Vincennes
  for (const p of PARIS_PARKS) {
    const dx = x - p.x;
    const dy = y - p.y;
    const c = Math.cos(-p.angle);
    const s = Math.sin(-p.angle);
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    if ((lx / p.rx) ** 2 + (ly / p.ry) ** 2 <= 1) return true;
  }
  return false;
}

export interface BuildingLot {
  /** World coordinates (centred on Paris: X = x - width/2, Z = y - height/2). */
  x: number;
  z: number;
  /** Orientation aligned to the street that spawned this lot (radians). */
  angle: number;
  /** Footprint width, depth and height in map units. */
  w: number;
  d: number;
  h: number;
  /** Deterministic 0..1 shade for subtle Haussmannian stone / foliage variation. */
  tone: number;
  /** Chronological find index (0..found.length - 1) that builds this lot. */
  findIndex: number;
  /** Parks sprout stylized trees rather than Haussmannian blocks. */
  isTree: boolean;
}

export interface StreetAnchor {
  /** World centre of this find, used for the arrival beacon pulse. */
  x: number;
  z: number;
  /** Approximate span in map units, used to size the arrival ripple. */
  radius: number;
}

export interface CityPlan {
  buildings: BuildingLot[];
  trees: BuildingLot[];
  anchors: StreetAnchor[];
  /** Monument id → earliest findIndex that unlocks it (absent if never reached). */
  monumentUnlocks: Map<MonumentId, number>;
}

/** Spatial query on the rasterized Paris footprint at map coordinates `(x, y)`. */
export type LandMask = (x: number, y: number) => { land: boolean; water: boolean; street: boolean };

/** Parses compact `"M x y l dx dy … z"` street paths into closed point rings. */
export function parsePathRings(d: string): [number, number][][] {
  const rings: [number, number][][] = [];
  for (const part of d.split("M").slice(1)) {
    const [move, line = ""] = part.replace(/z/g, "").split("l");
    const m = move.match(/-?\d*\.?\d+/g);
    if (!m || m.length < 2) continue;
    let x = Number(m[0]);
    let y = Number(m[1]);
    const ring: [number, number][] = [[x, y]];
    const rel = line.match(/-?\d*\.?\d+/g);
    if (rel) {
      for (let i = 0; i + 1 < rel.length; i += 2) {
        x += Number(rel[i]);
        y += Number(rel[i + 1]);
        ring.push([x, y]);
      }
    }
    if (ring.length >= 2) rings.push(ring);
  }
  return rings;
}

const hash2 = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return s - Math.floor(s);
};

/** Grand thoroughfares get slightly taller, prouder Haussmannian frontages. */
function grandness(g: StreetGroup): number {
  const first = g.voies[0]?.n.toLowerCase() ?? "";
  if (/^(avenue|boulevard|place|cours|esplanade|quai)\b/.test(first)) return 1.2;
  if (/^(impasse|passage|cité|villa|cour|sentier)\b/.test(first)) return 0.78;
  return 1.0;
}

const CELL = 2.7;
const STEP = 3.0;
const OFFSETS = [1.85, 3.35, -1.85, -3.35];

/**
 * Generates Haussmannian building blocks and park trees flanking every found street in order,
 * avoiding streets, water, overlaps and monument footprints.
 */
export function planCity(found: StreetGroup[], width: number, height: number, mask: LandMask): CityPlan {
  const cx = width / 2;
  const cy = height / 2;
  const occupied = new Set<number>();
  const cols = Math.ceil(width / CELL) + 1;
  const cellKey = (x: number, y: number) => Math.floor(y / CELL) * cols + Math.floor(x / CELL);

  const buildings: BuildingLot[] = [];
  const trees: BuildingLot[] = [];
  const anchors: StreetAnchor[] = [];
  const monumentUnlocks = new Map<MonumentId, number>();

  const nearMonument = (x: number, y: number) => {
    for (const m of PARIS_MONUMENTS) {
      if ((x - m.x) ** 2 + (y - m.y) ** 2 < m.clear ** 2) return true;
    }
    return false;
  };

  for (let findIndex = 0; findIndex < found.length; findIndex++) {
    const g = found[findIndex];
    const scale = grandness(g);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const v of g.voies) {
      minX = Math.min(minX, v.b[0]);
      minY = Math.min(minY, v.b[1]);
      maxX = Math.max(maxX, v.b[2]);
      maxY = Math.max(maxY, v.b[3]);
    }
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    anchors.push({
      x: midX - cx,
      z: midY - cy,
      radius: Math.max(3, Math.min(28, Math.hypot(maxX - minX, maxY - minY) / 2)),
    });

    // Check monument triggers against this street's bounding box and sampled vertices.
    const rings = g.voies.flatMap((v) => parsePathRings(v.d));
    for (const m of PARIS_MONUMENTS) {
      if (monumentUnlocks.has(m.id)) continue;
      // Fast bbox rejection first.
      const bx = Math.max(minX, Math.min(m.x, maxX));
      const by = Math.max(minY, Math.min(m.y, maxY));
      if ((bx - m.x) ** 2 + (by - m.y) ** 2 > m.unlock ** 2) continue;
      let hit = false;
      for (const ring of rings) {
        for (const [px, py] of ring) {
          if ((px - m.x) ** 2 + (py - m.y) ** 2 <= m.unlock ** 2) {
            hit = true;
            break;
          }
        }
        if (hit) break;
      }
      if (hit) monumentUnlocks.set(m.id, findIndex);
    }

    // Place Haussmannian lots (or park trees) hugging both sides of every street segment.
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        const [x0, y0] = ring[i];
        const [x1, y1] = ring[(i + 1) % ring.length];
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.hypot(dx, dy);
        if (len < 0.8) continue;
        const angle = Math.atan2(dy, dx);
        const nx = -dy / len;
        const ny = dx / len;
        const samples = Math.max(1, Math.floor(len / STEP));
        for (let s = 0; s < samples; s++) {
          const t = (s + 0.5) / samples;
          const sx = x0 + dx * t;
          const sy = y0 + dy * t;
          for (const off of OFFSETS) {
            const px = sx + nx * off;
            const py = sy + ny * off;
            if (px < 2 || px >= width - 2 || py < 2 || py >= height - 2) continue;
            const key = cellKey(px, py);
            if (occupied.has(key)) continue;
            const info = mask(px, py);
            if (!info.land || info.water || info.street) continue;
            if (nearMonument(px, py)) continue;
            occupied.add(key);
            const r1 = hash2(px, py);
            const r2 = hash2(py + 13.7, px + 7.3);
            const r3 = hash2(px * 0.7, py * 1.3);
            const tree = isPark(px, py);
            if (tree) {
              trees.push({
                x: px - cx,
                z: py - cy,
                angle: r1 * Math.PI * 2,
                w: 1.5 + r2 * 1.3,
                d: 1.5 + r2 * 1.3,
                h: 2.2 + r3 * 2.2,
                tone: r1,
                findIndex,
                isTree: true,
              });
            } else {
              // Authentic Parisian roofline: cohesive Haussmannian band (5–7 floors) with gentle variation.
              const distFromCenter = Math.hypot(px - 470, py - 260);
              const centrality = Math.max(0.78, 1.18 - distFromCenter / 650);
              buildings.push({
                x: px - cx,
                z: py - cy,
                angle: -angle, // Three.js Y rotation aligns +X to (cos a, 0, -sin a)
                w: 2.1 + r1 * 1.4,
                d: 1.65 + r2 * 1.0,
                h: (4.2 + r3 * 3.4) * scale * centrality,
                tone: r2,
                findIndex,
                isTree: false,
              });
            }
          }
        }
      }
    }
  }

  return { buildings, trees, anchors, monumentUnlocks };
}

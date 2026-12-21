// Interactive 3D timelapse reconstructing real Paris as the player's found streets unfold:
// - 99,306 real IGN BD TOPO V3 buildings (real footprints, heights, categories, ground elevation)
// - 429 official Ville de Paris green spaces (Bois de Boulogne, Bois de Vincennes, parks) with forest canopy
// - Real Parisian topography (Montmartre, Belleville, Panthéon hills), animated Seine water,
//   10 sculpted hero landmarks, procedural Haussmannian/glass/zinc GLSL shader, Golden Hour / Night / Day
//   atmospheres, selective UnrealBloom post-processing, and cinematic camera orbit.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { formatKm } from "./awards.ts";
import { button, h } from "./dom.ts";
import type { GameMap } from "./game.ts";
import type { MultiPolygon } from "./geometry.ts";
import { num, percent as pct, tr } from "./i18n.ts";
import type { StreetGroup, Streets } from "./streets.ts";
import buildingsBinUrl from "./maps/paris-buildings.bin?url";
import {
  buildCityMesh,
  decodeParis3D,
  METRES_TO_WORLD_H,
  PARIS_MONUMENTS,
  terrainY,
  type CityMeshArrays,
  type MonumentId,
  type Paris3DData,
} from "./streets-3d-data.ts";
import { createMonuments, type BuiltMonument } from "./streets-3d-monuments.ts";

type Atmosphere = "sunset" | "night" | "day";

interface AtmosphereConfig {
  skyZenith: number;
  skyHorizon: number;
  skySun: number;
  sunDir: [number, number, number];
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fogColor: number;
  fogDensity: number;
  bloomStrength: number;
  bloomThreshold: number;
  nightGlow: number;
  starsOpacity: number;
  groundFill: string;
  boisFill: string;
  parkFill: string;
  cemeteryFill: string;
  waterFill: string;
  quayStroke: string;
  borderStroke: string;
  blueprintFill: string;
  streetFill: string;
  streetFresh: string;
  plinthSide: number;
  waterDeep: number;
  waterShallow: number;
  waterSpec: number;
  treeTones: [number, number, number, number];
}

const ATMOSPHERES: Record<Atmosphere, AtmosphereConfig> = {
  sunset: {
    skyZenith: 0x162447,
    skyHorizon: 0xeb8d5a,
    skySun: 0xffd58f,
    sunDir: [-0.82, 0.30, -0.48],
    sunColor: 0xffbe73,
    sunIntensity: 1.9,
    hemiSky: 0x8da0d8,
    hemiGround: 0x5c3c2e,
    hemiIntensity: 0.72,
    fogColor: 0xd68964,
    fogDensity: 0.00046,
    bloomStrength: 0.26,
    bloomThreshold: 0.78,
    nightGlow: 0.48,
    starsOpacity: 0.22,
    groundFill: "#d5c6b0",
    boisFill: "#35663e",
    parkFill: "#528550",
    cemeteryFill: "#416346",
    waterFill: "#2a5678",
    quayStroke: "#c7b295",
    borderStroke: "rgba(95, 78, 60, 0.30)",
    blueprintFill: "rgba(115, 96, 78, 0.24)",
    streetFill: "#e8541c",
    streetFresh: "#ffd166",
    plinthSide: 0x7a6856,
    waterDeep: 0x183758,
    waterShallow: 0x457ca4,
    waterSpec: 0xffcc82,
    treeTones: [0x2a5731, 0x3b6e3e, 0x527a40, 0x7e6f3a],
  },
  night: {
    skyZenith: 0x040712,
    skyHorizon: 0x16213d,
    skySun: 0x2d3f6b,
    sunDir: [-0.55, 0.60, -0.55],
    sunColor: 0x6f90d6,
    sunIntensity: 0.72,
    hemiSky: 0x32477d,
    hemiGround: 0x1a1528,
    hemiIntensity: 0.68,
    fogColor: 0x0d152b,
    fogDensity: 0.00052,
    bloomStrength: 0.46,
    bloomThreshold: 0.62,
    nightGlow: 1.0,
    starsOpacity: 0.95,
    groundFill: "#1a233a",
    boisFill: "#143027",
    parkFill: "#1b3d31",
    cemeteryFill: "#162d26",
    waterFill: "#0f294d",
    quayStroke: "#32496e",
    borderStroke: "rgba(130, 160, 215, 0.26)",
    blueprintFill: "rgba(120, 150, 205, 0.19)",
    streetFill: "#f28c24",
    streetFresh: "#ffe985",
    plinthSide: 0x10182b,
    waterDeep: 0x0c2242,
    waterShallow: 0x204d80,
    waterSpec: 0xffc870,
    treeTones: [0x15362b, 0x1b4536, 0x21523f, 0x183c2f],
  },
  day: {
    skyZenith: 0x5294cf,
    skyHorizon: 0xf0e9dc,
    skySun: 0xfff8e6,
    sunDir: [0.58, 0.72, 0.38],
    sunColor: 0xfff4de,
    sunIntensity: 1.65,
    hemiSky: 0xd8ecff,
    hemiGround: 0xa49680,
    hemiIntensity: 0.85,
    fogColor: 0xe6e0d4,
    fogDensity: 0.00040,
    bloomStrength: 0.10,
    bloomThreshold: 0.90,
    nightGlow: 0.0,
    starsOpacity: 0.0,
    groundFill: "#ebe3d3",
    boisFill: "#4d854e",
    parkFill: "#6fa864",
    cemeteryFill: "#5c875a",
    waterFill: "#4689b8",
    quayStroke: "#c7bca5",
    borderStroke: "rgba(120, 110, 94, 0.32)",
    blueprintFill: "rgba(135, 126, 110, 0.26)",
    streetFill: "#f04c0f",
    streetFresh: "#ffb703",
    plinthSide: 0xc2b6a1,
    waterDeep: 0x266594,
    waterShallow: 0x62aad4,
    waterSpec: 0xffffff,
    treeTones: [0x36703c, 0x4b8a4a, 0x639e55, 0x417843],
  },
};

const TEX_W = 2048;
const TEX_H = 1116;

let cachedDataPromise: Promise<Paris3DData> | null = null;
function loadParis3DData(): Promise<Paris3DData> {
  if (!cachedDataPromise) {
    cachedDataPromise = fetch(buildingsBinUrl)
      .then((r) => {
        if (!r.ok) throw new Error(`Failed to fetch Paris 3D buildings: HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then(decodeParis3D);
  }
  return cachedDataPromise;
}

const easeOutBack = (t: number) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

function drawMultiPolygon(ctx: CanvasRenderingContext2D, mp: MultiPolygon) {
  ctx.beginPath();
  for (const poly of mp) {
    for (const ring of poly) {
      if (ring.length === 0) continue;
      ctx.moveTo(ring[0][0], ring[0][1]);
      for (let i = 1; i < ring.length; i++) ctx.lineTo(ring[i][0], ring[i][1]);
      ctx.closePath();
    }
  }
}

function multiPolygonToShapes(mp: MultiPolygon, cx: number, cy: number): THREE.Shape[] {
  const shapes: THREE.Shape[] = [];
  for (const poly of mp) {
    if (!poly.length || poly[0].length < 3) continue;
    const shape = new THREE.Shape();
    poly[0].forEach(([x, y], i) => {
      const sx = x - cx;
      const sy = -(y - cy);
      if (i === 0) shape.moveTo(sx, sy);
      else shape.lineTo(sx, sy);
    });
    for (let hIdx = 1; hIdx < poly.length; hIdx++) {
      const hole = new THREE.Path();
      poly[hIdx].forEach(([x, y], i) => {
        const sx = x - cx;
        const sy = -(y - cy);
        if (i === 0) hole.moveTo(sx, sy);
        else hole.lineTo(sx, sy);
      });
      shape.holes.push(hole);
    }
    shapes.push(shape);
  }
  return shapes;
}

function buildPlinthSkirt(mp: MultiPolygon, data: Paris3DData, cx: number, cy: number, baseY = -12): THREE.BufferGeometry {
  const verts: number[] = [];
  for (const poly of mp) {
    for (const ring of poly) {
      if (ring.length < 2) continue;
      for (let i = 0; i < ring.length; i++) {
        const [ax, ay] = ring[i];
        const [bx, by] = ring[(i + 1) % ring.length];
        const len = Math.hypot(bx - ax, by - ay);
        if (len < 1e-4) continue;
        const steps = Math.max(1, Math.ceil(len / 8));
        for (let s = 0; s < steps; s++) {
          const t0 = s / steps;
          const t1 = (s + 1) / steps;
          const x0 = ax + (bx - ax) * t0;
          const y0 = ay + (by - ay) * t0;
          const x1 = ax + (bx - ax) * t1;
          const y1 = ay + (by - ay) * t1;
          const h0 = terrainY(data, x0, y0) - 0.04;
          const h1 = terrainY(data, x1, y1) - 0.04;
          const wx0 = x0 - cx, wz0 = y0 - cy;
          const wx1 = x1 - cx, wz1 = y1 - cy;
          verts.push(
            wx0, baseY, wz0,
            wx1, baseY, wz1,
            wx1, h1, wz1,
            wx0, baseY, wz0,
            wx1, h1, wz1,
            wx0, h0, wz0,
          );
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

function pointInFlatRing(x: number, y: number, ring: Float32Array): boolean {
  const n = ring.length >> 1;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[i * 2], yi = ring[i * 2 + 1];
    const xj = ring[j * 2], yj = ring[j * 2 + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ============================================================================
// CUSTOM GLSL SHADERS (Buildings, Sky Dome, Animated Seine Water)
// ============================================================================

const BUILDING_VERT = /* glsl */ `
  attribute vec4 aBuild; // x: revealIndex, y: hWorld, z: facadeU, w: seed
  attribute vec2 aMeta;  // x: 0=wallBase, 0.5=wallTop, 1=roof; y: kind (0..3)

  uniform float uProgress;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vHeightFrac;
  varying float vWorldH;
  varying float vFacadeU;
  varying float vSeed;
  varying float vIsRoof;
  varying float vKind;
  varying float vRiseGlow;

  float easeOutBack(float t) {
    float c1 = 1.35;
    float c3 = c1 + 1.0;
    float u = t - 1.0;
    return 1.0 + c3 * u * u * u + c1 * u * u;
  }

  void main() {
    float reveal = aBuild.x;
    float hWorld = aBuild.y;
    float rawT = clamp((uProgress - reveal) * 0.55, 0.0, 1.0);
    float anim = rawT <= 0.001 ? 0.0 : easeOutBack(rawT);

    vec3 pos = position;
    float isRoof = step(0.75, aMeta.x);
    float isTop = step(0.25, aMeta.x); // 1 for wallTop & roof, 0 for wallBase

    if (rawT <= 0.001) {
      // Collapse cleanly underground before this street is reached.
      pos.y -= isTop * (hWorld + 1.4) + (1.0 - isTop) * 0.5;
    } else if (isTop > 0.5) {
      float yBase = pos.y - hWorld;
      pos.y = yBase - 0.9 + (hWorld + 0.9) * anim;
    }

    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vHeightFrac = isRoof > 0.5 ? 1.0 : (isTop > 0.5 ? 1.0 : 0.0);
    vWorldH = hWorld;
    vFacadeU = aBuild.z;
    vSeed = aBuild.w;
    vIsRoof = isRoof;
    vKind = aMeta.y;
    vRiseGlow = sin(rawT * 3.14159265) * step(0.001, rawT) * step(rawT, 0.999);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BUILDING_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uHemiSky;
  uniform vec3 uHemiGround;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNightGlow;
  uniform float uTime;
  uniform float uMetresScale;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vHeightFrac;
  varying float vWorldH;
  varying float vFacadeU;
  varying float vSeed;
  varying float vIsRoof;
  varying float vKind;
  varying float vRiseGlow;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    float dist = length(cameraPosition - vWorldPos);
    // Distance filter prevents sub-pixel window Moire shimmer at panoramic altitude.
    float detailFade = 1.0 - smoothstep(130.0, 480.0, dist);

    float metresH = max(3.0, vWorldH / uMetresScale);
    float yMetres = vHeightFrac * metresH;

    vec3 albedo;
    float specPow = 26.0;
    float specStr = 0.10;
    vec3 emissive = vec3(0.0);

    if (vIsRoof > 0.5) {
      // Authentic Parisian zinc & blue-slate roofs ("toits de Paris") — strong contrast against warm stone walls.
      if (vKind > 0.5 && vKind < 1.5) {
        // Monument / church roof: oxidized copper verdigris or rich slate.
        albedo = mix(vec3(0.24, 0.45, 0.41), vec3(0.30, 0.37, 0.46), step(0.45, vSeed));
        specStr = 0.28;
      } else if (vKind > 1.5 && vKind < 2.5) {
        // Modern high-rise roof deck.
        albedo = vec3(0.18, 0.23, 0.30);
        specStr = 0.32;
      } else if (vKind > 2.5) {
        // Commercial / civic hall.
        albedo = mix(vec3(0.30, 0.36, 0.44), vec3(0.42, 0.49, 0.56), vSeed);
        specStr = 0.22;
      } else {
        vec3 slate = vec3(0.22, 0.27, 0.35);
        vec3 zinc = vec3(0.39, 0.45, 0.52);
        vec3 terracotta = vec3(0.48, 0.31, 0.25);
        albedo = vSeed < 0.55 ? mix(slate, zinc, vSeed / 0.55)
               : vSeed < 0.88 ? mix(zinc, vec3(0.49, 0.54, 0.60), (vSeed - 0.55) / 0.33)
               : mix(slate, terracotta, (vSeed - 0.88) / 0.12);
        specStr = 0.22;
      }
      // Subtle night sheen on Parisian roofs so city blocks remain crisp silhouettes against streets.
      albedo = mix(albedo, albedo * vec3(0.68, 0.76, 0.92), uNightGlow * 0.55);
    } else {
      // WALLS — metric floor rows & smooth anti-aliased Parisian window bays!
      float floorH = vKind > 1.5 && vKind < 2.5 ? 3.8 : 3.45;
      float bayW = vKind > 1.5 && vKind < 2.5 ? 0.55 : 0.48;
      float floorF = yMetres / floorH;
      float floorIdx = floor(floorF);
      float inFloor = fract(floorF);
      float colF = vFacadeU / bayW;
      float colIdx = floor(colF);
      float inCol = fract(colF);

      float isWin = 0.0;
      if (vKind > 1.5 && vKind < 2.5) {
        // Sleek glass curtain-wall high-rise (Tour Montparnasse, Front de Seine, Olympiades, BNF).
        float wY = smoothstep(0.16, 0.26, inFloor) * (1.0 - smoothstep(0.80, 0.90, inFloor));
        float wX = smoothstep(0.08, 0.16, inCol) * (1.0 - smoothstep(0.84, 0.92, inCol));
        isWin = wY * wX;
        vec3 steel = mix(vec3(0.20, 0.24, 0.31), vec3(0.28, 0.25, 0.24), vSeed);
        vec3 glassTint = mix(vec3(0.16, 0.28, 0.40), vec3(0.28, 0.24, 0.22), vSeed);
        albedo = mix(steel, glassTint, mix(0.62, isWin, detailFade));
        specPow = 54.0;
        specStr = mix(0.22, 0.55, isWin * detailFade);
      } else {
        // Pierre de taille Parisian limestone (warm cream / ivory / honey / ochre).
        vec3 ivory = vec3(0.90, 0.85, 0.76);
        vec3 honey = vec3(0.84, 0.74, 0.60);
        vec3 coolStone = vec3(0.79, 0.76, 0.71);
        vec3 stone = vKind > 0.5 && vKind < 1.5
          ? mix(vec3(0.94, 0.90, 0.82), vec3(0.88, 0.80, 0.69), vSeed)
          : (vSeed < 0.5 ? mix(ivory, honey, vSeed * 2.0) : mix(ivory, coolStone, (vSeed - 0.5) * 2.0));

        // Roofline shadow cornice + subtle floor ledges + darker ground-floor Haussmannian arcades.
        float topCornice = 1.0 - 0.18 * smoothstep(0.88, 0.99, vHeightFrac);
        float floorLine = 1.0 - 0.10 * detailFade * smoothstep(0.84, 0.95, inFloor);
        float groundBand = mix(0.80, 1.0, smoothstep(0.0, 4.0, yMetres));
        float wY = smoothstep(0.24, 0.34, inFloor) * (1.0 - smoothstep(0.74, 0.84, inFloor));
        float wX = smoothstep(0.24, 0.34, inCol) * (1.0 - smoothstep(0.66, 0.76, inCol));
        isWin = wY * wX * smoothstep(2.4, 3.6, yMetres);
        vec3 darkWin = vec3(0.18, 0.21, 0.27);
        albedo = mix(stone * topCornice * floorLine * groundBand, darkWin, isWin * 0.60 * detailFade);
        specStr = mix(0.06, 0.22, isWin * detailFade);
      }

      // Warm golden-amber glowing Parisian apartment & office windows in Golden Hour & Night!
      if (uNightGlow > 0.01) {
        float r = hash21(vec2(colIdx + vSeed * 91.7, floorIdx + vSeed * 43.3));
        float litChance = vKind > 1.5 && vKind < 2.5 ? 0.50 : 0.36;
        float lit = step(r, litChance);
        float warmth = hash21(vec2(floorIdx * 3.1, colIdx * 7.7 + vSeed * 19.0));
        vec3 winGlow = pow(mix(vec3(1.0, 0.62, 0.16), vec3(1.0, 0.88, 0.56), warmth), vec3(2.2));
        // Smooth blend from individual crisp windows up close to soft warm amber city glow at distance!
        float winSignal = mix(0.22 * (0.45 + 0.55 * vSeed), isWin * lit, 0.35 + 0.65 * detailFade);
        emissive += winGlow * uNightGlow * winSignal * (1.25 + 0.75 * warmth);
      }
    }

    // Convert sRGB architectural albedos into Three.js linear light space (OutputPass applies ACES + sRGB encode).
    vec3 linAlbedo = pow(max(albedo, vec3(0.0)), vec3(2.2));

    // Lighting: warm grazing sun + cool sky bounce + vertical street-canyon AO.
    float ndl = max(dot(N, L), 0.0);
    float hemi = 0.5 + 0.5 * N.y;
    vec3 ambient = mix(uHemiGround, uHemiSky, hemi);
    float ao = mix(0.45, 1.0, pow(clamp(vHeightFrac, 0.0, 1.0), 0.55));

    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), specPow) * specStr;
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

    // At night, keep ambient gentle so dark Parisian roofs frame the glowing amber windows dramatically.
    float nightDim = mix(1.0, 0.28, uNightGlow);
    vec3 color = linAlbedo * (ambient * 0.48 * nightDim + uSunColor * ndl * 1.05 * nightDim) * ao
               + uSunColor * spec * (0.25 + 0.75 * ndl) * nightDim
               + uHemiSky * fresnel * (vKind > 1.5 && vKind < 2.5 ? 0.14 : 0.02) * nightDim
               + emissive;

    // Golden architectural construction wave as each street's buildings rise!
    if (vRiseGlow > 0.01) {
      float scan = smoothstep(0.55, 1.0, vHeightFrac) + 0.30 * fresnel;
      color += vec3(1.0, 0.52, 0.09) * vRiseGlow * (0.55 + 1.15 * scan);
    }

    // Exponential atmospheric depth haze blending seamlessly into the sky horizon.
    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 1.65));
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 0.90));

    gl_FragColor = vec4(color, 1.0);
  }
`;

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;

  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y * 1.35 + 0.08, 0.0, 1.0);
    vec3 col = mix(uHorizon, uZenith, pow(h, 0.62));
    // Soft glowing sun disc & atmospheric scattering halo on the horizon.
    float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
    col += uSunColor * pow(sunDot, 10.0) * 0.36;
    col += uSunColor * pow(sunDot, 180.0) * 1.25;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const WATER_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uSpec;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec3 vWorldPos;

  void main() {
    vec2 p = vWorldPos.xz * 0.14;
    float w1 = sin(p.x * 1.9 + uTime * 1.4 + sin(p.y * 1.3 - uTime * 0.8));
    float w2 = cos(p.y * 2.4 - uTime * 1.1 + cos(p.x * 1.7 + uTime * 0.9));
    vec3 N = normalize(vec3((w1 + w2) * 0.055, 1.0, (w1 - w2) * 0.055));
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
    float spec = pow(max(dot(N, H), 0.0), 72.0);
    vec3 col = mix(uDeep, uShallow, 0.35 + 0.55 * fresnel) + uSpec * spec * 1.35;

    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 1.65));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.92));

    gl_FragColor = vec4(col, 0.86);
  }
`;

// ============================================================================
// MAIN 3D REPLAY VIEWER CLASS
// ============================================================================

export class Paris3DReplay {
  readonly element: HTMLElement;
  private destroyed = false;
  private raf = 0;

  private renderer: THREE.WebGLRenderer | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private controls: OrbitControls | null = null;

  private data: Paris3DData | null = null;
  private city: CityMeshArrays | null = null;
  private buildingMat: THREE.ShaderMaterial | null = null;
  private skyMat: THREE.ShaderMaterial | null = null;
  private waterMat: THREE.ShaderMaterial | null = null;
  private starsMat: THREE.PointsMaterial | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private plinthMat: THREE.MeshStandardMaterial | null = null;
  private treeMesh: THREE.InstancedMesh | null = null;
  private treePositions: [number, number, number][] = [];
  private monuments = new Map<MonumentId, BuiltMonument>();

  // Progressive ground texture (streets + 429 official parks painted onto hilly Paris terrain).
  private baseCanvases: Record<Atmosphere, HTMLCanvasElement> | null = null;
  private groundCanvas: HTMLCanvasElement | null = null;
  private groundCtx: CanvasRenderingContext2D | null = null;
  private groundTex: THREE.CanvasTexture | null = null;
  private paintedCount = 0;
  private streetPaths: Path2D[] = [];

  // Arrival ripple + golden sparkle embers.
  private pulseRing: THREE.Mesh | null = null;
  private pulseStart = -999;
  private pulseRadius = 8;
  private emberPoints: THREE.Points | null = null;
  private emberPos: Float32Array | null = null;
  private emberVel: Float32Array | null = null;
  private emberLife: Float32Array | null = null;

  // Timeline state.
  private atmosphere: Atmosphere = "sunset";
  private playing = true;
  private speed = 1;
  private cinemaCam = true;
  private progress = 0;
  private total = 0;
  private lastNow = performance.now();
  private elapsed = 0;
  private lastAnnouncedMonument: MonumentId | null = null;
  private lastStatsIndex = -1;
  private toastTimer = 0;
  private camTargetGoal = new THREE.Vector3(-12, 6, -4);

  // HUD elements.
  private readonly playBtn: HTMLButtonElement;
  private readonly speedBtn: HTMLButtonElement;
  private readonly themeBtn: HTMLButtonElement;
  private readonly camBtn: HTMLButtonElement;
  private readonly slider: HTMLInputElement;
  private readonly nowLabel: HTMLElement;
  private readonly statsLabel: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly loadingEl: HTMLElement;
  private readonly canvasHost: HTMLElement;
  private readonly cumulativeM2: number[];
  private readonly cumulativeMetres: number[];

  constructor(
    private readonly streets: Streets,
    private readonly map: GameMap,
    private readonly found: StreetGroup[],
    mount: HTMLElement,
    private readonly onClose: () => void,
  ) {
    this.total = found.length;

    // Precompute cumulative area & length for instant O(1) scrubbing.
    this.cumulativeM2 = new Array(found.length);
    this.cumulativeMetres = new Array(found.length);
    let m2 = 0, metres = 0;
    for (let i = 0; i < found.length; i++) {
      m2 += found[i].m2;
      metres += found[i].metres;
      this.cumulativeM2[i] = m2;
      this.cumulativeMetres[i] = metres;
    }

    this.streetPaths = found.map((g) => new Path2D(g.voies.map((v) => v.d).join("")));

    // Build fullscreen glassmorphic overlay + HUD.
    this.canvasHost = h("div", { class: "replay3d-canvas" });
    this.loadingEl = h(
      "div",
      { class: "replay3d-loading" },
      tr("Loading real Paris 3D buildings (IGN BD TOPO)…", "Chargement des vrais bâtiments de Paris (IGN BD TOPO)…"),
    );
    this.nowLabel = h("div", { class: "replay3d-now" });
    this.statsLabel = h("div", { class: "replay3d-stats" });
    this.toastEl = h("div", { class: "replay3d-toast", "aria-live": "polite" });

    this.playBtn = button("⏸", () => this.togglePlay(), "replay3d-btn");
    this.playBtn.title = tr("Play / Pause (Space)", "Lecture / Pause (Espace)");
    this.speedBtn = button("1×", () => this.cycleSpeed(), "replay3d-btn");
    this.speedBtn.title = tr("Playback speed", "Vitesse");
    this.themeBtn = button(this.atmosphereLabel(), () => this.cycleAtmosphere(), "replay3d-btn");
    this.themeBtn.title = tr("Switch Golden Hour / Night / Day", "Changer Heure dorée / Nuit / Jour");
    this.camBtn = button(tr("🎬 Auto", "🎬 Auto"), () => this.toggleCinema(), "replay3d-btn active");
    this.camBtn.title = tr("Cinematic camera follow / orbit", "Caméra cinéma / orbite libre");
    const closeBtn = button("✕", () => this.close(), "replay3d-btn replay3d-close");
    closeBtn.title = tr("Close (Esc)", "Fermer (Échap)");

    this.slider = h("input", {
      class: "replay3d-slider",
      type: "range",
      min: "0",
      max: String(Math.max(1, found.length)),
      step: "0.05",
      value: "0",
      "aria-label": tr("Replay timeline", "Chronologie du replay"),
    }) as HTMLInputElement;
    this.slider.addEventListener("input", () => {
      this.playing = false;
      this.playBtn.textContent = "▶";
      this.seekTo(Number(this.slider.value));
    });

    const title = h(
      "div",
      { class: "replay3d-title" },
      h("strong", {}, tr("Paris in 3D", "Paris en 3D")),
      h("span", { class: "replay3d-badge" }, "IGN BD TOPO"),
      this.statsLabel,
    );
    const topRight = h("div", { class: "replay3d-actions" }, this.themeBtn, this.camBtn, closeBtn);
    const topBar = h("div", { class: "replay3d-top" }, title, topRight);
    const bottomBar = h(
      "div",
      { class: "replay3d-bottom" },
      h("div", { class: "replay3d-meta" }, this.nowLabel),
      h("div", { class: "replay3d-controls" }, this.playBtn, this.speedBtn, this.slider),
      h(
        "div",
        { class: "replay3d-hint" },
        tr(
          "Drag to orbit · Scroll to zoom · Right-drag to pan · Space to pause",
          "Glisser pour tourner · Molette pour zoomer · Clic droit pour déplacer · Espace pour pause",
        ),
      ),
    );

    this.element = h(
      "div",
      { class: "replay3d sunset", role: "dialog", "aria-modal": "true" },
      this.canvasHost,
      this.loadingEl,
      topBar,
      this.toastEl,
      bottomBar,
    );
    mount.append(this.element);

    window.addEventListener("keydown", this.onKey);
    window.addEventListener("resize", this.onResize);

    // Kick off lazy load of real Paris 3D binary and boot the Three.js scene.
    void this.initScene();
  }

  private async initScene() {
    try {
      const data = await loadParis3DData();
      if (this.destroyed) return;
      this.data = data;
      this.setupThree(data);
      this.loadingEl.remove();
      this.updateHUD(0);
      this.lastNow = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    } catch (e) {
      if (this.destroyed) return;
      console.error("Paris 3D init failed:", e);
      this.loadingEl.textContent = tr(
        "Could not initialize 3D view on this device.",
        "Impossible d'initialiser la vue 3D sur cet appareil.",
      );
    }
  }

  private setupThree(data: Paris3DData) {
    const { width, height } = data;
    const cx = width / 2;
    const cy = height / 2;

    // Map voie name -> index in paris-streets.json (matches precomputed voieIdx in paris-buildings.bin).
    const voieIndexMap = new Map<string, number>();
    for (let i = 0; i < this.streets.data.voies.length; i++) {
      voieIndexMap.set(this.streets.data.voies[i].n, i);
    }
    const city = buildCityMesh(data, this.found, voieIndexMap);
    this.city = city;

    // Renderer with ACES filmic tone mapping for rich golden highlights and deep shadows.
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    this.canvasHost.append(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    this.scene = scene;

    // Dramatic architectural hero view looking across the Eiffel Tower, Bois & Seine toward Montmartre.
    const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 1, 4500);
    camera.position.set(-255, 240, 355);
    this.camera = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.maxPolarAngle = Math.PI * 0.475;
    controls.minPolarAngle = 0.14;
    controls.minDistance = 55;
    controls.maxDistance = 1050;
    controls.target.set(-12, 6, -4);
    controls.addEventListener("start", () => {
      if (this.cinemaCam) {
        this.cinemaCam = false;
        this.camBtn.classList.remove("active");
      }
    });
    this.controls = controls;

    // Post-processing with selective UnrealBloomPass (safe fallback if unsupported).
    try {
      const composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        ATMOSPHERES[this.atmosphere].bloomStrength,
        0.55,
        ATMOSPHERES[this.atmosphere].bloomThreshold,
      );
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.bloomPass = bloom;
    } catch {
      this.composer = null;
      this.bloomPass = null;
    }

    // 1) Procedural Gradient Sky Dome + Starfield!
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uSunColor: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3() },
      },
    });
    this.skyMat = skyMat;
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(2200, 32, 20), skyMat));

    const starCount = 1400;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.08 + Math.random() * 0.92);
      const r = 1850;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const starsMat = new THREE.PointsMaterial({
      color: 0xeaf2ff,
      size: 4.5,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    this.starsMat = starsMat;
    scene.add(new THREE.Points(starGeo, starsMat));

    // 2) Lighting for sculpted monuments, trees, and terrain.
    const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.8);
    scene.add(hemi);
    this.hemiLight = hemi;

    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    scene.add(sun);
    this.sunLight = sun;

    // 3) Carved limestone perimeter cliff hugging the exact IGN topography (no top cap -> never intersects the Seine valley!).
    const landShapes = multiPolygonToShapes(this.map.land, cx, cy);
    const skirtGeo = buildPlinthSkirt(this.map.land, data, cx, cy, -12);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x8f7a65,
      roughness: 0.88,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    this.plinthMat = plinthMat;
    scene.add(new THREE.Mesh(skirtGeo, plinthMat));
    const baseCapGeo = new THREE.ShapeGeometry(landShapes);
    baseCapGeo.rotateX(-Math.PI / 2);
    baseCapGeo.translate(0, -12, 0);
    scene.add(new THREE.Mesh(baseCapGeo, plinthMat));

    // 4) Real 3D Hilly Terrain Surface displaced by IGN ground elevation (Montmartre 129 m, Belleville, Panthéon!).
    this.baseCanvases = {
      sunset: this.renderBaseCanvas(data, "sunset"),
      night: this.renderBaseCanvas(data, "night"),
      day: this.renderBaseCanvas(data, "day"),
    };
    const groundCanvas = document.createElement("canvas");
    groundCanvas.width = TEX_W;
    groundCanvas.height = TEX_H;
    this.groundCanvas = groundCanvas;
    this.groundCtx = groundCanvas.getContext("2d")!;
    this.groundTex = new THREE.CanvasTexture(groundCanvas);
    this.groundTex.colorSpace = THREE.SRGBColorSpace;
    this.groundTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const terrainGeo = new THREE.PlaneGeometry(width, height, 180, 100);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tPos.count; i++) {
      const mx = tPos.getX(i) + cx;
      const my = tPos.getZ(i) + cy;
      tPos.setY(i, terrainY(data, mx, my));
    }
    terrainGeo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      map: this.groundTex,
      roughness: 0.9,
      metalness: 0.04,
      transparent: true,
      alphaTest: 0.45,
    });
    scene.add(new THREE.Mesh(terrainGeo, terrainMat));

    // 5) Animated Shimmering Seine & Canals Water Mesh!
    if (this.map.water?.length) {
      const waterShapes = multiPolygonToShapes(this.map.water, cx, cy);
      const waterGeo = new THREE.ShapeGeometry(waterShapes);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMat = new THREE.ShaderMaterial({
        vertexShader: WATER_VERT,
        fragmentShader: WATER_FRAG,
        transparent: true,
        uniforms: {
          uTime: { value: 0 },
          uDeep: { value: new THREE.Color() },
          uShallow: { value: new THREE.Color() },
          uSpec: { value: new THREE.Color() },
          uSunDir: { value: new THREE.Vector3() },
          uFogColor: { value: new THREE.Color() },
          uFogDensity: { value: 0.00055 },
        },
      });
      this.waterMat = waterMat;
      const waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.position.y = 0.32;
      scene.add(waterMesh);
    }

    // 6) ALL REAL IGN BD TOPO PARIS BUILDINGS in ONE single GPU BufferGeometry + Custom GLSL Shader!
    if (city.buildingCount > 0) {
      const bGeo = new THREE.BufferGeometry();
      bGeo.setAttribute("position", new THREE.BufferAttribute(city.positions, 3));
      bGeo.setAttribute("normal", new THREE.BufferAttribute(city.normals, 3));
      bGeo.setAttribute("aBuild", new THREE.BufferAttribute(city.buildAttr, 4));
      bGeo.setAttribute("aMeta", new THREE.BufferAttribute(city.metaAttr, 2));
      bGeo.setIndex(new THREE.BufferAttribute(city.indices, 1));
      bGeo.computeBoundingSphere();

      const bMat = new THREE.ShaderMaterial({
        vertexShader: BUILDING_VERT,
        fragmentShader: BUILDING_FRAG,
        uniforms: {
          uProgress: { value: 0 },
          uSunDir: { value: new THREE.Vector3() },
          uSunColor: { value: new THREE.Color() },
          uHemiSky: { value: new THREE.Color() },
          uHemiGround: { value: new THREE.Color() },
          uFogColor: { value: new THREE.Color() },
          uFogDensity: { value: 0.00055 },
          uNightGlow: { value: 0.42 },
          uTime: { value: 0 },
          uMetresScale: { value: METRES_TO_WORLD_H },
        },
      });
      this.buildingMat = bMat;
      const cityMesh = new THREE.Mesh(bGeo, bMat);
      cityMesh.frustumCulled = false;
      scene.add(cityMesh);
    }

    // 7) Lush Real Forest Canopy across the 429 official Bois & park polygons (ZERO fake buildings in the Bois!).
    this.buildOfficialForestCanopy(data, scene);

    // 8) 10 Sculpted Hero Landmarks perched on real Parisian elevation.
    this.monuments = createMonuments(PARIS_MONUMENTS, data);
    for (const m of this.monuments.values()) {
      scene.add(m.group, m.ring);
    }

    // 9) Arrival golden beacon ring + rising golden ember particles!
    const pulseGeo = new THREE.RingGeometry(0.7, 1.0, 44);
    pulseGeo.rotateX(-Math.PI / 2);
    const pulseMesh = new THREE.Mesh(
      pulseGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    pulseMesh.visible = false;
    this.pulseRing = pulseMesh;
    scene.add(pulseMesh);

    const EMBER_N = 180;
    this.emberPos = new Float32Array(EMBER_N * 3);
    this.emberVel = new Float32Array(EMBER_N * 3);
    this.emberLife = new Float32Array(EMBER_N);
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute("position", new THREE.BufferAttribute(this.emberPos, 3));
    const emberMat = new THREE.PointsMaterial({
      color: 0xffd778,
      size: 3.4,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.emberPoints = new THREE.Points(emberGeo, emberMat);
    this.emberPoints.frustumCulled = false;
    scene.add(this.emberPoints);

    // Apply initial atmosphere ("Heure dorée" — instant visual drama!).
    this.applyAtmosphere(this.atmosphere);
    this.repaintGroundTo(0);
  }

  /** Renders the crisp 2048x1116 base terrain texture (land mask, 429 official parks/Bois, Seine quays, street blueprint). */
  private renderBaseCanvas(data: Paris3DData, mode: Atmosphere): HTMLCanvasElement {
    const pal = ATMOSPHERES[mode];
    const c = document.createElement("canvas");
    c.width = TEX_W;
    c.height = TEX_H;
    const ctx = c.getContext("2d")!;
    ctx.scale(TEX_W / data.width, TEX_H / data.height);

    // Transparent outside Paris land -> alphaTest clips the hilly terrain grid cleanly to Paris's real shape!
    ctx.save();
    drawMultiPolygon(ctx, this.map.land);
    ctx.clip("evenodd");

    ctx.fillStyle = pal.groundFill;
    ctx.fillRect(0, 0, data.width, data.height);

    // Paint all 429 official Ville de Paris green spaces (Bois de Boulogne, Bois de Vincennes, parks, cemeteries).
    for (const p of data.parks) {
      const n = p.ring.length >> 1;
      if (n < 3) continue;
      ctx.beginPath();
      ctx.moveTo(p.ring[0], p.ring[1]);
      for (let i = 1; i < n; i++) ctx.lineTo(p.ring[i * 2], p.ring[i * 2 + 1]);
      ctx.closePath();
      ctx.fillStyle = p.kind === 0 ? pal.boisFill : p.kind === 2 ? pal.cemeteryFill : pal.parkFill;
      ctx.fill();
    }

    // Subtle arrondissement boundaries.
    ctx.strokeStyle = pal.borderStroke;
    ctx.lineWidth = 0.7;
    for (const r of this.map.regions) {
      drawMultiPolygon(ctx, r.geometry);
      ctx.stroke();
    }

    // Faint blueprint of all Parisian streets waiting to be reconstructed.
    ctx.fillStyle = pal.blueprintFill;
    ctx.fill(new Path2D(this.streets.data.unnamed + this.streets.data.voies.map((v) => v.d).join("")));

    // Seine & canals with stone quays (bridges painted later shine right across the river).
    if (this.map.water?.length) {
      drawMultiPolygon(ctx, this.map.water);
      ctx.fillStyle = pal.waterFill;
      ctx.fill("evenodd");
      ctx.strokeStyle = pal.quayStroke;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    ctx.restore();
    return c;
  }

  /** Scatters stylized forest canopy trees strictly inside the official Bois & park polygons (avoiding water & streets). */
  private buildOfficialForestCanopy(data: Paris3DData, scene: THREE.Scene) {
    const cx = data.width / 2;
    const cy = data.height / 2;

    // Rasterize Paris land (green = allowed) minus water & streets (red = blocked) so trees NEVER spawn outside Paris or on roads.
    const maskC = document.createElement("canvas");
    maskC.width = data.width;
    maskC.height = data.height;
    const mctx = maskC.getContext("2d", { willReadFrequently: true })!;
    drawMultiPolygon(mctx, this.map.land);
    mctx.fillStyle = "#00ff00";
    mctx.fill("evenodd");
    if (this.map.water?.length) {
      drawMultiPolygon(mctx, this.map.water);
      mctx.fillStyle = "#ff0000";
      mctx.fill("evenodd");
    }
    mctx.fillStyle = "#ff0000";
    mctx.strokeStyle = "#ff0000";
    mctx.lineWidth = 1.4;
    const allStreets = new Path2D(this.streets.data.unnamed + this.streets.data.voies.map((v) => v.d).join(""));
    mctx.fill(allStreets);
    mctx.stroke(allStreets);
    const maskData = mctx.getImageData(0, 0, data.width, data.height).data;

    const trees: [number, number, number][] = [];
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    // Sample points inside official Bois (dense real forests!) and large parks/cemeteries.
    for (const park of data.parks) {
      const n = park.ring.length >> 1;
      if (n < 3) continue;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let i = 0; i < n; i++) {
        const x = park.ring[i * 2], y = park.ring[i * 2 + 1];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const bboxArea = (maxX - minX) * (maxY - minY);
      if (park.kind !== 0 && bboxArea < 35) continue;
      const spacing = park.kind === 0 ? 4.5 : 5.4;
      for (let y = minY + 1; y < maxY - 1; y += spacing) {
        for (let x = minX + 1; x < maxX - 1; x += spacing) {
          const px = x + (rand() - 0.5) * spacing * 0.8;
          const py = y + (rand() - 0.5) * spacing * 0.8;
          const ix = Math.round(px), iy = Math.round(py);
          if (ix < 0 || ix >= data.width || iy < 0 || iy >= data.height) continue;
          const pOff = (iy * data.width + ix) * 4;
          if (maskData[pOff + 1] < 128 || maskData[pOff] > 60) continue;
          if (!pointInFlatRing(px, py, park.ring)) continue;
          trees.push([px, py, 0.75 + rand() * 0.75]);
        }
      }
    }

    if (trees.length === 0) return;
    this.treePositions = trees;

    // Soft organic icosahedron tree canopy perched slightly above terrain.
    const geo = new THREE.IcosahedronGeometry(1.75, 1);
    geo.scale(1.0, 0.88, 1.0);
    geo.translate(0, 1.5, 0);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.02 });
    const mesh = new THREE.InstancedMesh(geo, mat, trees.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < trees.length; i++) {
      const [px, py, sc] = trees[i];
      dummy.position.set(px - cx, terrainY(data, px, py) - 0.2, py - cy);
      dummy.scale.set(sc, sc * (0.85 + (i % 5) * 0.08), sc);
      dummy.rotation.y = (i * 2.39996) % (Math.PI * 2);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.treeMesh = mesh;
    scene.add(mesh);
  }

  private repaintGroundTo(count: number) {
    if (!this.groundCtx || !this.groundTex || !this.baseCanvases || !this.data) return;
    const clamped = Math.max(0, Math.min(this.total, count));
    const ctx = this.groundCtx;
    const pal = ATMOSPHERES[this.atmosphere];

    if (clamped < this.paintedCount || this.paintedCount === 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, TEX_W, TEX_H);
      ctx.drawImage(this.baseCanvases[this.atmosphere], 0, 0);
      this.paintedCount = 0;
    }

    if (clamped > this.paintedCount) {
      ctx.save();
      ctx.scale(TEX_W / this.data.width, TEX_H / this.data.height);
      const hotFrom = Math.max(this.paintedCount, clamped - 5);
      ctx.fillStyle = pal.streetFill;
      ctx.strokeStyle = pal.streetFill;
      ctx.lineWidth = 0.7;
      for (let i = this.paintedCount; i < hotFrom; i++) {
        ctx.fill(this.streetPaths[i]);
        ctx.stroke(this.streetPaths[i]);
      }
      ctx.fillStyle = pal.streetFresh;
      ctx.strokeStyle = pal.streetFresh;
      ctx.lineWidth = 1.05;
      for (let i = hotFrom; i < clamped; i++) {
        ctx.fill(this.streetPaths[i]);
        ctx.stroke(this.streetPaths[i]);
      }
      ctx.restore();
      this.paintedCount = clamped;
    }
    this.groundTex.needsUpdate = true;
  }

  private spawnEmbers(x: number, y: number, z: number, radius: number) {
    if (!this.emberPos || !this.emberVel || !this.emberLife) return;
    let spawned = 0;
    for (let i = 0; i < this.emberLife.length && spawned < 16; i++) {
      if (this.emberLife[i] > 0) continue;
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * Math.min(18, radius);
      this.emberPos[i * 3] = x + Math.cos(ang) * r;
      this.emberPos[i * 3 + 1] = y + 1.0 + Math.random() * 2.5;
      this.emberPos[i * 3 + 2] = z + Math.sin(ang) * r;
      this.emberVel[i * 3] = (Math.random() - 0.5) * 4;
      this.emberVel[i * 3 + 1] = 10 + Math.random() * 14;
      this.emberVel[i * 3 + 2] = (Math.random() - 0.5) * 4;
      this.emberLife[i] = 0.7 + Math.random() * 0.7;
      spawned++;
    }
  }

  private applyAtmosphere(mode: Atmosphere) {
    this.atmosphere = mode;
    this.element.classList.remove("sunset", "night", "day");
    this.element.classList.add(mode);
    this.themeBtn.textContent = this.atmosphereLabel();

    const pal = ATMOSPHERES[mode];
    const sunVec = new THREE.Vector3(...pal.sunDir).normalize();

    if (this.skyMat) {
      this.skyMat.uniforms.uZenith.value.setHex(pal.skyZenith);
      this.skyMat.uniforms.uHorizon.value.setHex(pal.skyHorizon);
      this.skyMat.uniforms.uSunColor.value.setHex(pal.skySun);
      this.skyMat.uniforms.uSunDir.value.copy(sunVec);
    }
    if (this.starsMat) {
      this.starsMat.opacity = pal.starsOpacity;
      this.starsMat.visible = pal.starsOpacity > 0.01;
    }
    if (this.sunLight) {
      this.sunLight.color.setHex(pal.sunColor);
      this.sunLight.intensity = pal.sunIntensity;
      this.sunLight.position.copy(sunVec).multiplyScalar(550);
    }
    if (this.hemiLight) {
      this.hemiLight.color.setHex(pal.hemiSky);
      this.hemiLight.groundColor.setHex(pal.hemiGround);
      this.hemiLight.intensity = pal.hemiIntensity;
    }
    if (this.plinthMat) this.plinthMat.color.setHex(pal.plinthSide);
    if (this.waterMat) {
      this.waterMat.uniforms.uDeep.value.setHex(pal.waterDeep);
      this.waterMat.uniforms.uShallow.value.setHex(pal.waterShallow);
      this.waterMat.uniforms.uSpec.value.setHex(pal.waterSpec);
      this.waterMat.uniforms.uSunDir.value.copy(sunVec);
      this.waterMat.uniforms.uFogColor.value.setHex(pal.fogColor);
      this.waterMat.uniforms.uFogDensity.value = pal.fogDensity;
    }
    if (this.buildingMat) {
      this.buildingMat.uniforms.uSunDir.value.copy(sunVec);
      this.buildingMat.uniforms.uSunColor.value.setHex(pal.sunColor);
      this.buildingMat.uniforms.uHemiSky.value.setHex(pal.hemiSky);
      this.buildingMat.uniforms.uHemiGround.value.setHex(pal.hemiGround);
      this.buildingMat.uniforms.uFogColor.value.setHex(pal.fogColor);
      this.buildingMat.uniforms.uFogDensity.value = pal.fogDensity;
      this.buildingMat.uniforms.uNightGlow.value = pal.nightGlow;
    }
    if (this.bloomPass) {
      this.bloomPass.strength = pal.bloomStrength;
      this.bloomPass.threshold = pal.bloomThreshold;
    }
    if (this.treeMesh) {
      const col = new THREE.Color();
      for (let i = 0; i < this.treePositions.length; i++) {
        col.setHex(pal.treeTones[i % pal.treeTones.length]);
        this.treeMesh.setColorAt(i, col);
      }
      if (this.treeMesh.instanceColor) this.treeMesh.instanceColor.needsUpdate = true;
    }
    for (const m of this.monuments.values()) {
      for (const gm of m.glowMaterials) {
        gm.emissiveIntensity = mode === "night" ? 0.95 : mode === "sunset" ? 0.42 : 0.1;
      }
      if (m.beacon) m.beacon.visible = mode !== "day";
      if (m.sparkles) m.sparkles.visible = mode !== "day";
    }

    // Re-render ground canvas with the new palette up to the current timeline head.
    this.paintedCount = 0;
    this.repaintGroundTo(Math.floor(this.progress));
  }

  private atmosphereLabel() {
    if (this.atmosphere === "sunset") return tr("🌇 Golden hour", "🌇 Heure dorée");
    if (this.atmosphere === "night") return tr("🌙 Night", "🌙 Nuit");
    return tr("☀️ Day", "☀️ Jour");
  }

  private cycleAtmosphere() {
    const next: Atmosphere =
      this.atmosphere === "sunset" ? "night" : this.atmosphere === "night" ? "day" : "sunset";
    this.applyAtmosphere(next);
  }

  private toggleCinema() {
    this.cinemaCam = !this.cinemaCam;
    this.camBtn.classList.toggle("active", this.cinemaCam);
  }

  private togglePlay() {
    if (this.progress >= this.total && !this.playing) {
      this.progress = 0;
      this.lastAnnouncedMonument = null;
      this.lastStatsIndex = -1;
      this.repaintGroundTo(0);
    }
    this.playing = !this.playing;
    this.playBtn.textContent = this.playing ? "⏸" : "▶";
  }

  private cycleSpeed() {
    this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 4 : 1;
    this.speedBtn.textContent = `${this.speed}×`;
  }

  private seekTo(value: number) {
    this.progress = Math.max(0, Math.min(this.total, value));
    this.slider.value = this.progress.toFixed(2);
    this.repaintGroundTo(Math.floor(this.progress));
    this.updateDynamicState(0);
    this.updateHUD(Math.floor(this.progress));
  }

  private showToast(text: string) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add("show");
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove("show"), 2600);
  }

  private updateHUD(revealed: number) {
    const n = Math.max(0, Math.min(this.total, revealed));
    const m2 = n > 0 ? this.cumulativeM2[n - 1] : 0;
    const metres = n > 0 ? this.cumulativeMetres[n - 1] : 0;
    const bCount = n > 0 && this.city ? this.city.buildingsByFind[n - 1] : 0;
    const areaPct = pct(m2 / this.streets.totalM2);
    this.statsLabel.textContent =
      `${num(n)} / ${num(this.total)} ${tr("streets", "rues")} · ` +
      `${num(bCount)} ${tr("buildings", "bâtiments")} · ` +
      `${areaPct} · ${formatKm(metres / 1000)}`;
    this.nowLabel.textContent = n > 0 ? this.found[n - 1].name : tr("Ready to rebuild Paris…", "Prêt à reconstruire Paris…");
  }

  private updateDynamicState(dt: number) {
    if (!this.city) return;

    // 1) Update single GPU uniform driving ALL ~99k real IGN buildings instantaneously!
    if (this.buildingMat) {
      this.buildingMat.uniforms.uProgress.value = this.progress;
      this.buildingMat.uniforms.uTime.value = this.elapsed;
    }

    // 2) Update sculpted hero landmarks & monument unlock toasts.
    for (const [id, m] of this.monuments) {
      const unlockAt = this.city.monumentUnlocks.get(id);
      if (unlockAt === undefined || this.progress < unlockAt) {
        m.group.visible = false;
        m.ring.visible = false;
        continue;
      }
      const raw = Math.min(1, (this.progress - unlockAt) / 1.4);
      const s = easeOutBack(raw);
      m.group.visible = true;
      m.group.scale.set(s, s, s);

      if (raw < 1) {
        m.ring.visible = true;
        const rScale = 0.6 + raw * 3.8;
        m.ring.scale.set(rScale, rScale, rScale);
        (m.ring.material as THREE.MeshBasicMaterial).opacity = (1 - raw) * 0.85;
      } else {
        m.ring.visible = false;
      }

      if (this.playing && raw < 0.35 && this.lastAnnouncedMonument !== id) {
        this.lastAnnouncedMonument = id;
        this.showToast(`✨ ${tr(m.spec.en, m.spec.fr)}`);
        this.spawnEmbers(m.group.position.x, m.baseY + 4, m.group.position.z, 10);
      }

      if (m.beacon && m.beacon.visible) m.beacon.rotation.y += dt * 0.7;
      if (m.sparkles && m.sparkles.visible) {
        const sm = m.sparkles.material as THREE.PointsMaterial;
        sm.opacity = 0.55 + 0.45 * Math.sin(this.elapsed * 7.5);
        sm.size = 2.6 + 1.1 * Math.sin(this.elapsed * 11.0);
      }
    }

    // 3) Arrival pulse ring + golden embers on each newly unlocked street.
    const head = Math.floor(this.progress);
    if (head > this.lastStatsIndex && head > 0 && head <= this.total) {
      this.lastStatsIndex = head;
      const anchor = this.city.anchors[head - 1];
      if (anchor) {
        if (this.pulseRing) {
          this.pulseRing.position.set(anchor.x, anchor.y + 0.5, anchor.z);
          this.pulseStart = this.elapsed;
          this.pulseRadius = Math.max(6, anchor.radius * 1.4);
          this.pulseRing.visible = true;
        }
        if (this.playing) {
          this.spawnEmbers(anchor.x, anchor.y, anchor.z, anchor.radius);
          // Gently steer cinematic camera target toward the unfolding neighbourhood (blended with Paris centre).
          this.camTargetGoal.set(anchor.x * 0.36, anchor.y + 6, anchor.z * 0.36);
        }
      }
      this.updateHUD(head);
    }

    if (this.pulseRing?.visible) {
      const age = (this.elapsed - this.pulseStart) / 0.85;
      if (age >= 1) {
        this.pulseRing.visible = false;
      } else {
        const sc = 1 + age * this.pulseRadius;
        this.pulseRing.scale.set(sc, sc, sc);
        (this.pulseRing.material as THREE.MeshBasicMaterial).opacity = (1 - age) * 0.82;
      }
    }

    // 4) Animate rising golden ember particles.
    if (this.emberPoints && this.emberPos && this.emberVel && this.emberLife && dt > 0) {
      let dirty = false;
      for (let i = 0; i < this.emberLife.length; i++) {
        if (this.emberLife[i] <= 0) continue;
        this.emberLife[i] -= dt;
        if (this.emberLife[i] <= 0) {
          this.emberPos[i * 3 + 1] = -9999;
        } else {
          this.emberPos[i * 3] += this.emberVel[i * 3] * dt;
          this.emberPos[i * 3 + 1] += this.emberVel[i * 3 + 1] * dt;
          this.emberPos[i * 3 + 2] += this.emberVel[i * 3 + 2] * dt;
          this.emberVel[i * 3 + 1] *= 0.97;
        }
        dirty = true;
      }
      if (dirty) (this.emberPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 5) Animate Seine water ripples.
    if (this.waterMat) this.waterMat.uniforms.uTime.value = this.elapsed;
  }

  private tick = (now: number) => {
    if (this.destroyed) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.lastNow) / 1000));
    this.lastNow = now;
    this.elapsed += dt;

    if (this.playing && this.total > 0) {
      // Adaptive duration: 15 s for a short run, up to 36 s for thousands of streets, scaled by 1×/2×/4×.
      const baseDuration = Math.max(15, Math.min(36, 9 + Math.sqrt(this.total) * 0.85));
      const rate = (this.total / baseDuration) * this.speed;
      this.progress = Math.min(this.total, this.progress + rate * dt);
      this.slider.value = this.progress.toFixed(2);
      this.repaintGroundTo(Math.floor(this.progress));
      if (this.progress >= this.total) {
        this.playing = false;
        this.playBtn.textContent = "↻";
        this.camTargetGoal.set(-10, 6, -4); // pull back to full Paris panorama at finish
      }
    }

    this.updateDynamicState(dt);

    // Smooth cinematic orbit & gentle neighbourhood glide (yields immediately when user grabs the scene).
    if (this.cinemaCam && this.camera && this.controls) {
      const target = this.controls.target;
      target.lerp(this.camTargetGoal, Math.min(1, dt * 0.9));
      const offset = this.camera.position.clone().sub(target);
      const ang = dt * 0.09;
      const cos = Math.cos(ang), sin = Math.sin(ang);
      const nx = offset.x * cos - offset.z * sin;
      const nz = offset.x * sin + offset.z * cos;
      offset.x = nx;
      offset.z = nz;
      this.camera.position.copy(target).add(offset);
    }

    this.controls?.update();
    if (this.composer) {
      this.composer.render();
    } else if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }

    this.raf = requestAnimationFrame(this.tick);
  };

  private onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      this.close();
    } else if (e.key === " " && e.target !== this.slider) {
      e.preventDefault();
      this.togglePlay();
    }
  };

  private onResize = () => {
    if (!this.camera || !this.renderer) return;
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.bloomPass?.setSize(w, h);
  };

  private close() {
    this.destroy();
    this.onClose();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.toastTimer);
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("resize", this.onResize);
    this.controls?.dispose();
    this.composer?.dispose();
    this.groundTex?.dispose();
    this.scene?.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    });
    this.renderer?.dispose();
    this.element.remove();
  }
}

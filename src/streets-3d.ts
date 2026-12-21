// Photorealistic + Architectural 3D Paris reconstruction replay:
// - 99,306 real IGN BD TOPO V3 buildings with real footprints, heights, ground elevation & PBR facades
// - 4K official IGN BD ORTHO aerial photography projected pixel-for-pixel onto Paris terrain AND every rooftop
// - Real dynamic camera-following PCFSoftShadowMap sun shadows + procedural PMREM sky environment reflections
// - 429 official Ville de Paris green spaces (Bois de Boulogne, Bois de Vincennes, parks, cemeteries)
// - 11 sculpted architectural hero landmarks with real shadows & volumetric Eiffel Tower spotlight
// - Free unanchored camera navigation: Orbit (pan + double-click fly-to + ZQSD/WASD), True Drone Free-Fly, Cinema Auto, + Landmark Teleport
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { button, h } from "./dom.ts";
import type { MultiPolygon } from "./geometry.ts";
import { tr } from "./i18n.ts";
import buildingsBinUrl from "./maps/paris-buildings.bin?url";
import orthoWebpUrl from "./maps/paris-ortho.webp?url";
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
import type { StreetGroup, Streets } from "./streets.ts";

const pct = (share: number) => `${(share * 100).toFixed(1)}%`;

export interface Paris3DMap {
  width: number;
  height: number;
  land: MultiPolygon;
  water?: MultiPolygon;
  regions: { geometry: MultiPolygon }[];
}

type Atmosphere = "sunset" | "day" | "twilight" | "night";
type VisualStyle = "realistic" | "maquette";
type CameraMode = "auto" | "orbit" | "drone";

interface AtmospherePreset {
  skyZenith: number;
  skyHorizon: number;
  skySun: number;
  sunDir: [number, number, number];
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  envIntensity: number;
  fogColor: number;
  fogDensity: number;
  bloomStrength: number;
  bloomThreshold: number;
  nightGlow: number;
  starsOpacity: number;
  // Realistic aerial tint & street highlight
  orthoTint: string;
  orthoStreetFill: string;
  orthoStreetFresh: string;
  // Maquette stylized palette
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

const ATMOSPHERES: Record<Atmosphere, AtmospherePreset> = {
  sunset: {
    skyZenith: 0x132048,
    skyHorizon: 0xe89b66,
    skySun: 0xffd38c,
    sunDir: [-0.82, 0.30, 0.48],
    sunColor: 0xffc67d,
    sunIntensity: 2.65,
    hemiSky: 0x8ea6d6,
    hemiGround: 0x45352b,
    hemiIntensity: 0.65,
    envIntensity: 0.58,
    fogColor: 0xd99b72,
    fogDensity: 0.00032,
    bloomStrength: 0.22,
    bloomThreshold: 0.85,
    nightGlow: 0.52,
    starsOpacity: 0.18,
    orthoTint: "rgba(255, 165, 92, 0.09)",
    orthoStreetFill: "rgba(255, 148, 38, 0.42)",
    orthoStreetFresh: "rgba(255, 240, 145, 0.90)",
    groundFill: "#40373e",
    boisFill: "#254632",
    parkFill: "#335c3e",
    cemeteryFill: "#2a4434",
    waterFill: "#1a3b5e",
    quayStroke: "#6d5f60",
    borderStroke: "rgba(255, 224, 188, 0.26)",
    blueprintFill: "rgba(225, 200, 180, 0.18)",
    streetFill: "#f57c1f",
    streetFresh: "#fff09c",
    plinthSide: 0x3b3136,
    waterDeep: 0x153152,
    waterShallow: 0x3a6a91,
    waterSpec: 0xffcf7a,
    treeTones: [0x244225, 0x2f542d, 0x3a6234, 0x284a29],
  },
  day: {
    skyZenith: 0x2c6ec2,
    skyHorizon: 0xcbe0f2,
    skySun: 0xfff8e6,
    sunDir: [0.56, 0.66, 0.48],
    sunColor: 0xfff2da,
    sunIntensity: 2.45,
    hemiSky: 0xc8e3ff,
    hemiGround: 0x7a6e5d,
    hemiIntensity: 0.72,
    envIntensity: 0.55,
    fogColor: 0xcfe0ee,
    fogDensity: 0.00024,
    bloomStrength: 0.06,
    bloomThreshold: 0.95,
    nightGlow: 0.0,
    starsOpacity: 0.0,
    orthoTint: "rgba(255, 244, 224, 0.05)",
    orthoStreetFill: "rgba(235, 86, 26, 0.34)",
    orthoStreetFresh: "rgba(255, 204, 42, 0.88)",
    groundFill: "#ebe3d3",
    boisFill: "#4a824b",
    parkFill: "#6ca660",
    cemeteryFill: "#5a8558",
    waterFill: "#3d82b5",
    quayStroke: "#c7bca5",
    borderStroke: "rgba(120, 110, 94, 0.32)",
    blueprintFill: "rgba(135, 126, 110, 0.25)",
    streetFill: "#eb4c0f",
    streetFresh: "#ffb703",
    plinthSide: 0xbcb09b,
    waterDeep: 0x23557a,
    waterShallow: 0x4e8eb5,
    waterSpec: 0xfffdf5,
    treeTones: [0x2f532c, 0x3b6334, 0x47713d, 0x345a2f],
  },
  twilight: {
    skyZenith: 0x0b1536,
    skyHorizon: 0x52487a,
    skySun: 0xd97d6a,
    sunDir: [-0.88, 0.16, 0.42],
    sunColor: 0xe6988a,
    sunIntensity: 1.45,
    hemiSky: 0x6273b0,
    hemiGround: 0x241d30,
    hemiIntensity: 0.58,
    envIntensity: 0.48,
    fogColor: 0x39345c,
    fogDensity: 0.00040,
    bloomStrength: 0.32,
    bloomThreshold: 0.76,
    nightGlow: 0.85,
    starsOpacity: 0.58,
    orthoTint: "rgba(24, 28, 72, 0.42)",
    orthoStreetFill: "rgba(255, 152, 46, 0.50)",
    orthoStreetFresh: "rgba(255, 240, 148, 0.94)",
    groundFill: "#24243b",
    boisFill: "#1a332d",
    parkFill: "#234338",
    cemeteryFill: "#1e332e",
    waterFill: "#122a4d",
    quayStroke: "#464a6b",
    borderStroke: "rgba(180, 185, 235, 0.25)",
    blueprintFill: "rgba(155, 165, 215, 0.18)",
    streetFill: "#f58a24",
    streetFresh: "#fff099",
    plinthSide: 0x1d1d33,
    waterDeep: 0x0c1e3d,
    waterShallow: 0x264c7d,
    waterSpec: 0xffc078,
    treeTones: [0x1b372c, 0x234537, 0x2b5240, 0x1f3f32],
  },
  night: {
    skyZenith: 0x030610,
    skyHorizon: 0x13203d,
    skySun: 0x2b3e6b,
    sunDir: [-0.52, 0.62, -0.58],
    sunColor: 0x7a9ce0,
    sunIntensity: 0.95,
    hemiSky: 0x344a82,
    hemiGround: 0x191526,
    hemiIntensity: 0.60,
    envIntensity: 0.34,
    fogColor: 0x0b1226,
    fogDensity: 0.00044,
    bloomStrength: 0.40,
    bloomThreshold: 0.70,
    nightGlow: 1.0,
    starsOpacity: 0.96,
    orthoTint: "rgba(6, 12, 32, 0.70)",
    orthoStreetFill: "rgba(255, 152, 40, 0.58)",
    orthoStreetFresh: "rgba(255, 242, 150, 0.95)",
    groundFill: "#172036",
    boisFill: "#122d24",
    parkFill: "#18392e",
    cemeteryFill: "#142a23",
    waterFill: "#0d2648",
    quayStroke: "#31486b",
    borderStroke: "rgba(130, 160, 215, 0.25)",
    blueprintFill: "rgba(120, 150, 205, 0.18)",
    streetFill: "#f28c24",
    streetFresh: "#ffe985",
    plinthSide: 0x0f1629,
    waterDeep: 0x0a1e3c,
    waterShallow: 0x1e4a7c,
    waterSpec: 0xffc870,
    treeTones: [0x132e23, 0x193b2d, 0x204736, 0x163428],
  },
};

interface LandmarkCamera {
  id: string;
  en: string;
  fr: string;
  /** Target in Paris map coordinates (x: 0..1000, y: 0..545), or null for full city overview. */
  mapX: number;
  mapY: number;
  /** Offset from target to camera in world units (x, y, z). */
  offset: [number, number, number];
}

const QUICK_VIEWS: readonly LandmarkCamera[] = [
  { id: "paris", en: "Paris", fr: "Paris", mapX: 488, mapY: 268, offset: [-240, 225, 340] },
  { id: "eiffel", en: "Eiffel Tower", fr: "Tour Eiffel", mapX: 290.5, mapY: 275.7, offset: [-58, 52, 82] },
  { id: "notredame", en: "Notre-Dame", fr: "Notre-Dame", mapX: 511.4, mapY: 308.5, offset: [-42, 34, 52] },
  { id: "louvre", en: "Louvre", fr: "Louvre", mapX: 455.6, mapY: 260.0, offset: [-56, 40, 56] },
  { id: "grand_palais", en: "Grand Palais", fr: "Grand Palais", mapX: 362.7, mapY: 228.6, offset: [-48, 34, 58] },
  { id: "triomphe", en: "Étoile", fr: "Étoile", mapX: 292.6, mapY: 182.3, offset: [56, 36, 56] },
  { id: "sacrecoeur", en: "Montmartre", fr: "Montmartre", mapX: 484.3, mapY: 104.2, offset: [-36, 38, 66] },
  { id: "invalides", en: "Invalides", fr: "Invalides", mapX: 362.3, mapY: 295.7, offset: [-46, 38, 60] },
  { id: "boulogne", en: "Bois de Boulogne", fr: "Bois de Boulogne", mapX: 113.4, mapY: 253.2, offset: [-90, 88, 125] },
  { id: "vincennes", en: "Bois de Vincennes", fr: "Bois de Vincennes", mapX: 843.4, mapY: 447.3, offset: [90, 88, 125] },
];

const TEX_W = 3072;
const TEX_H = 1674;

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

let cachedOrthoPromise: Promise<HTMLImageElement | null> | null = null;
function loadParisOrthoImage(): Promise<HTMLImageElement | null> {
  if (!cachedOrthoPromise) {
    cachedOrthoPromise = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = orthoWebpUrl;
    });
  }
  return cachedOrthoPromise;
}

const easeOutBack = (t: number) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c1 = 1.35;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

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

/** Multi-lobed organic Parisian tree crown (3 merged clusters) instead of a single uniform sphere. */
function createTreeCrownGeometry(): THREE.BufferGeometry {
  const parts: { r: number; x: number; y: number; z: number; sy: number }[] = [
    { r: 1.0, x: 0.0, y: 1.25, z: 0.0, sy: 0.92 },
    { r: 0.72, x: 0.56, y: 0.92, z: 0.34, sy: 0.85 },
    { r: 0.68, x: -0.52, y: 0.96, z: -0.36, sy: 0.88 },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  for (const p of parts) {
    const g = new THREE.IcosahedronGeometry(p.r, 1);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i) + p.x, pos.getY(i) * p.sy + p.y, pos.getZ(i) + p.z);
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
    }
    const idx = g.index;
    if (idx) {
      for (let i = 0; i < idx.count; i++) indices.push(idx.getX(i) + vOffset);
    } else {
      for (let i = 0; i < pos.count; i++) indices.push(vOffset + i);
    }
    vOffset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  merged.setIndex(indices);
  return merged;
}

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
    float h = clamp((d.y + 0.15) * 2.15, 0.0, 1.0);
    vec3 col = mix(uHorizon, uZenith, pow(h, 0.68));
    float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
    col += uSunColor * pow(sunDot, 10.0) * 0.30;
    col += uSunColor * pow(sunDot, 180.0) * 1.15;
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
    vec2 p = vWorldPos.xz * 0.16;
    float w1 = sin(p.x * 1.9 + uTime * 1.35 + sin(p.y * 1.3 - uTime * 0.75));
    float w2 = cos(p.y * 2.5 - uTime * 1.05 + cos(p.x * 1.8 + uTime * 0.85));
    vec3 N = normalize(vec3((w1 + w2) * 0.065, 1.0, (w1 - w2) * 0.065));
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    vec3 col = mix(uDeep, uShallow, 0.25 + 0.75 * fresnel);
    float shimmer = pow(max(dot(N, H), 0.0), 96.0);
    col += uSpec * shimmer * 1.15;

    float dist = length(cameraPosition - vWorldPos);
    float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
    gl_FragColor = vec4(col, 0.76);
  }
`;

// Shared vertex rise snippet used by BOTH the PBR building shader AND its customDepthMaterial so
// dynamic shadows rise out of the ground in exact lockstep with every building!
const BUILDING_RISE_GLSL = /* glsl */ `
  float dt = uProgress - aBuild.x;
  float tRise = clamp(dt * 0.45, 0.0, 1.0);
  float rise = 0.0;
  if (tRise > 0.0) {
    float c1 = 1.25;
    float c3 = c1 + 1.0;
    float m1 = tRise - 1.0;
    rise = clamp(1.0 + c3 * m1 * m1 * m1 + c1 * m1 * m1, 0.0, 1.06);
  }
  if (rise <= 0.001) {
    transformed.y -= 180.0;
  } else if (aMeta.x > 0.25) {
    float yBase = position.y - aBuild.y;
    transformed.y = yBase + aBuild.y * rise;
  }
`;

interface BuildingShaderUniforms {
  uProgress: { value: number };
  uNightGlow: { value: number };
  uStyle: { value: number };
  uMapSize: { value: THREE.Vector2 };
  uOrthoMap: { value: THREE.Texture };
  uHasOrtho: { value: number };
}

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
  private pmrem: THREE.PMREMGenerator | null = null;
  private envTextures: Partial<Record<Atmosphere, THREE.Texture>> = {};

  private data: Paris3DData | null = null;
  private city: CityMeshArrays | null = null;
  private orthoImage: HTMLImageElement | null = null;
  private orthoTexture: THREE.Texture | null = null;
  private buildingUniforms: BuildingShaderUniforms | null = null;
  private skyMat: THREE.ShaderMaterial | null = null;
  private waterMat: THREE.ShaderMaterial | null = null;
  private starsMat: THREE.PointsMaterial | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private sunTarget: THREE.Object3D | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private plinthMat: THREE.MeshStandardMaterial | null = null;
  private terrainMesh: THREE.Mesh | null = null;
  private treeMesh: THREE.InstancedMesh | null = null;
  private treePositions: [number, number, number][] = [];
  private monuments = new Map<MonumentId, BuiltMonument>();

  // Progressive ground texture (4K IGN aerial photo or Maquette canvas + progressive discovered streets).
  private baseCanvasKey = "";
  private baseCanvas: HTMLCanvasElement | null = null;
  private groundCanvas: HTMLCanvasElement | null = null;
  private groundCtx: CanvasRenderingContext2D | null = null;
  private groundTex: THREE.CanvasTexture | null = null;
  private paintedCount = 0;
  private streetPaths: Path2D[] = [];

  // Arrival ripple + golden construction embers.
  private pulseRing: THREE.Mesh | null = null;
  private pulseStart = -999;
  private pulseRadius = 8;
  private emberPoints: THREE.Points | null = null;
  private emberPos: Float32Array | null = null;
  private emberVel: Float32Array | null = null;
  private emberLife: Float32Array | null = null;

  // Visual & playback state.
  private atmosphere: Atmosphere = "sunset";
  private visualStyle: VisualStyle = "realistic";
  private cameraMode: CameraMode = "auto";
  private playing = true;
  private speedIdx = 0;
  private readonly speeds = [1, 2, 5, 10];
  private progress = 0;
  private lastWhole = 0;
  private lastNow = 0;
  private elapsed = 0;
  private toastTimer = 0;
  private readonly toasted = new Set<MonumentId>();

  // Smooth fly-to transition (for landmark pills & double-click anywhere on Paris).
  private flyAnim: {
    start: number;
    duration: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
  } | null = null;

  // Free-fly keyboard & Drone look state.
  private readonly keysDown = new Set<string>();
  private droneYaw = 0;
  private dronePitch = -0.35;
  private droneDragging = false;
  private droneLastX = 0;
  private droneLastY = 0;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  // HUD controls.
  private readonly canvasHost: HTMLElement;
  private readonly loadingEl: HTMLElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly speedBtn: HTMLButtonElement;
  private readonly styleBtn: HTMLButtonElement;
  private readonly themeBtn: HTMLButtonElement;
  private readonly camBtn: HTMLButtonElement;
  private readonly slider: HTMLInputElement;
  private readonly nowLabel: HTMLElement;
  private readonly statsLabel: HTMLElement;
  private readonly hintLabel: HTMLElement;
  private readonly toastEl: HTMLElement;

  constructor(
    private readonly streets: Streets,
    private readonly map: Paris3DMap,
    private readonly found: StreetGroup[],
    mount: HTMLElement,
    private readonly onClose: () => void,
  ) {
    this.streetPaths = found.map((g) => {
      const p = new Path2D();
      for (const v of g.voies) p.addPath(new Path2D(v.d));
      return p;
    });

    this.canvasHost = h("div", { class: "replay3d-canvas" });
    this.loadingEl = h(
      "div",
      { class: "replay3d-loading" },
      h("div", { class: "replay3d-spinner" }),
      h(
        "span",
        {},
        tr(
          "Loading real Paris 3D buildings & IGN aerial imagery…",
          "Chargement des vrais bâtiments 3D et photos aériennes IGN…",
        ),
      ),
    );
    this.toastEl = h("div", { class: "replay3d-toast" });
    this.nowLabel = h("div", { class: "replay3d-now" });
    this.statsLabel = h("div", { class: "replay3d-stats" });
    this.hintLabel = h("div", { class: "replay3d-hint" });

    this.playBtn = button("⏸", () => this.togglePlay(), "replay3d-btn");
    this.playBtn.title = tr("Play / Pause (Space)", "Lecture / Pause (Espace)");
    this.speedBtn = button("1×", () => this.cycleSpeed(), "replay3d-btn");
    this.speedBtn.title = tr("Playback speed", "Vitesse");

    this.styleBtn = button(this.styleLabel(), () => this.toggleStyle(), "replay3d-btn");
    this.styleBtn.title = tr("Switch Realistic / Architectural Model", "Basculer Réaliste / Maquette");

    this.themeBtn = button(this.themeLabel(), () => this.cycleAtmosphere(), "replay3d-btn");
    this.themeBtn.title = tr("Switch lighting (Golden hour / Day / Twilight / Night)", "Ambiance lumineuse");

    this.camBtn = button(this.cameraLabel(), () => this.cycleCameraMode(), "replay3d-btn active");
    this.camBtn.title = tr("Camera mode: Auto / Free Orbit / Drone Free-Fly", "Mode caméra : Auto / Orbite libre / Drone libre");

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
      h("span", { class: "replay3d-badge" }, "IGN 3D + ORTHO"),
      this.statsLabel,
    );
    const topRight = h("div", { class: "replay3d-actions" }, this.styleBtn, this.themeBtn, this.camBtn, closeBtn);
    const topBar = h("div", { class: "replay3d-top" }, title, topRight);

    const landmarkBar = h(
      "div",
      { class: "replay3d-landmarks" },
      ...QUICK_VIEWS.map((v) =>
        button(tr(v.en, v.fr), () => this.flyToLandmark(v), "replay3d-chip"),
      ),
    );

    const bottomBar = h(
      "div",
      { class: "replay3d-bottom" },
      h("div", { class: "replay3d-meta" }, this.nowLabel),
      h("div", { class: "replay3d-controls" }, this.playBtn, this.speedBtn, this.slider),
      this.hintLabel,
    );

    this.element = h(
      "div",
      { class: "replay3d sunset", role: "dialog", "aria-modal": "true" },
      this.canvasHost,
      this.loadingEl,
      topBar,
      landmarkBar,
      this.toastEl,
      bottomBar,
    );
    this.updateHint();
    mount.append(this.element);

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("resize", this.onResize);

    void this.initScene();
  }

  private async initScene() {
    try {
      const [data, orthoImg] = await Promise.all([loadParis3DData(), loadParisOrthoImage()]);
      if (this.destroyed) return;
      this.data = data;
      this.orthoImage = orthoImg;
      this.setupThree(data, orthoImg);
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

  private setupThree(data: Paris3DData, orthoImg: HTMLImageElement | null) {
    const { width, height } = data;
    const cx = width / 2;
    const cy = height / 2;

    const voieIndexMap = new Map<string, number>();
    for (let i = 0; i < this.streets.data.voies.length; i++) {
      voieIndexMap.set(this.streets.data.voies[i].n, i);
    }
    const city = buildCityMesh(data, this.found, voieIndexMap);
    this.city = city;

    // Renderer with real PCFSoftShadowMap shadows & ACES Filmic tone mapping!
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvasHost.append(renderer.domElement);
    this.renderer = renderer;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    this.pmrem = pmrem;

    const scene = new THREE.Scene();
    this.scene = scene;

    // Hero architectural perspective view — near=0.6 lets you swoop right down to street level!
    const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.6, 4800);
    camera.position.set(-240, 225, 340);
    this.camera = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.screenSpacePanning = false; // Right-drag / Shift-drag glides horizontally over Paris!
    controls.maxPolarAngle = Math.PI * 0.492; // Street-level swoop!
    controls.minPolarAngle = 0.08;
    controls.minDistance = 8; // Zoom all the way into Rue de Rivoli or next to Notre-Dame!
    controls.maxDistance = 1150;
    controls.target.set(-12, 6, -4);
    controls.addEventListener("start", () => {
      this.flyAnim = null;
      if (this.cameraMode === "auto") this.setCameraMode("orbit");
    });
    this.controls = controls;

    // Double-click anywhere on Paris to smoothly fly right to that spot!
    renderer.domElement.addEventListener("dblclick", this.onDoubleClick);
    // Drone mode pointer look + wheel flight thrust.
    renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    renderer.domElement.addEventListener("wheel", this.onWheel, { passive: false });

    // Post-processing with subtle selective UnrealBloomPass + OutputPass (ACES + linear->sRGB).
    try {
      const composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        ATMOSPHERES[this.atmosphere].bloomStrength,
        0.52,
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

    // 1) Procedural Gradient Sky Dome + Starfield.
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
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(2300, 32, 20), skyMat));

    const starCount = 1500;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.06 + Math.random() * 0.94);
      const r = 1950;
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

    // 2) Sun DirectionalLight with dynamic camera-following 2048x2048 PCFSoftShadowMap + HemisphereLight.
    const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.85);
    scene.add(hemi);
    this.hemiLight = hemi;

    const sunTarget = new THREE.Object3D();
    scene.add(sunTarget);
    this.sunTarget = sunTarget;

    const sun = new THREE.DirectionalLight(0xffffff, 3.0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 1600;
    sun.shadow.camera.left = -450;
    sun.shadow.camera.right = 450;
    sun.shadow.camera.top = 450;
    sun.shadow.camera.bottom = -450;
    sun.shadow.bias = -0.00045;
    sun.shadow.normalBias = 0.22;
    sun.target = sunTarget;
    scene.add(sun);
    this.sunLight = sun;

    // 3) Upload 4K IGN BD ORTHO aerial texture for rooftops (and terrain compositing).
    let orthoTex: THREE.Texture;
    if (orthoImg) {
      orthoTex = new THREE.Texture(orthoImg);
      orthoTex.colorSpace = THREE.SRGBColorSpace;
      orthoTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      orthoTex.wrapS = THREE.ClampToEdgeWrapping;
      orthoTex.wrapT = THREE.ClampToEdgeWrapping;
      orthoTex.needsUpdate = true;
    } else {
      orthoTex = new THREE.DataTexture(new Uint8Array([140, 145, 152, 255]), 1, 1);
      orthoTex.needsUpdate = true;
    }
    this.orthoTexture = orthoTex;

    // 4) Carved limestone perimeter cliff hugging the real IGN topography (no top cap -> never intersects Seine!).
    const landShapes = multiPolygonToShapes(this.map.land, cx, cy);
    const skirtGeo = buildPlinthSkirt(this.map.land, data, cx, cy, -12);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x8f7a65,
      roughness: 0.88,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    this.plinthMat = plinthMat;
    const skirtMesh = new THREE.Mesh(skirtGeo, plinthMat);
    skirtMesh.receiveShadow = true;
    scene.add(skirtMesh);
    const baseCapGeo = new THREE.ShapeGeometry(landShapes);
    baseCapGeo.rotateX(-Math.PI / 2);
    baseCapGeo.translate(0, -12, 0);
    scene.add(new THREE.Mesh(baseCapGeo, plinthMat));

    // 5) Real 3D Hilly Terrain Surface displaced by IGN ground elevation (receives real shadows!).
    const groundCanvas = document.createElement("canvas");
    groundCanvas.width = TEX_W;
    groundCanvas.height = TEX_H;
    this.groundCanvas = groundCanvas;
    this.groundCtx = groundCanvas.getContext("2d")!;
    const groundTex = new THREE.CanvasTexture(groundCanvas);
    groundTex.colorSpace = THREE.SRGBColorSpace;
    groundTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.groundTex = groundTex;

    const terrainGeo = new THREE.PlaneGeometry(width, height, 200, 110);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tPos.count; i++) {
      const mx = tPos.getX(i) + cx;
      const my = tPos.getZ(i) + cy;
      tPos.setY(i, terrainY(data, mx, my));
    }
    terrainGeo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0xe6e0d6,
      map: groundTex,
      roughness: 0.94,
      metalness: 0.02,
      transparent: true,
      alphaTest: 0.45,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.terrainMesh = terrainMesh;
    scene.add(terrainMesh);

    // 6) Animated Shimmering GLSL Seine Water Ribbon.
    const waterShapes = multiPolygonToShapes(this.map.water ?? [], cx, cy);
    if (waterShapes.length > 0) {
      const waterGeo = new THREE.ShapeGeometry(waterShapes, 8);
      waterGeo.rotateX(-Math.PI / 2);
      const wPos = waterGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < wPos.count; i++) {
        const mx = wPos.getX(i) + cx;
        const my = wPos.getZ(i) + cy;
        wPos.setY(i, terrainY(data, mx, my) + 0.16);
      }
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
          uFogDensity: { value: 0.00034 },
        },
      });
      this.waterMat = waterMat;
      scene.add(new THREE.Mesh(waterGeo, waterMat));
    }

    // 7) Organic Multi-Cluster Forest Canopy strictly inside official Ville de Paris Bois & parks!
    this.buildOfficialForestCanopy(scene, data, cx, cy);

    // 8) SINGLE-DRAW-CALL PBR REAL PARIS BUILDINGS (IGN BD TOPO V3 + 4K IGN Aerial Rooftops + Real Cast/Receive Shadows!).
    if (city.buildingCount > 0) {
      const cityGeo = new THREE.BufferGeometry();
      cityGeo.setAttribute("position", new THREE.BufferAttribute(city.positions, 3));
      cityGeo.setAttribute("normal", new THREE.BufferAttribute(city.normals, 3));
      cityGeo.setAttribute("aBuild", new THREE.BufferAttribute(city.buildAttr, 4));
      cityGeo.setAttribute("aMeta", new THREE.BufferAttribute(city.metaAttr, 2));
      cityGeo.setIndex(new THREE.BufferAttribute(city.indices, 1));
      cityGeo.computeBoundingSphere();

      const uniforms: BuildingShaderUniforms = {
        uProgress: { value: 0 },
        uNightGlow: { value: ATMOSPHERES[this.atmosphere].nightGlow },
        uStyle: { value: this.visualStyle === "realistic" ? 0.0 : 1.0 },
        uMapSize: { value: new THREE.Vector2(width, height) },
        uOrthoMap: { value: orthoTex },
        uHasOrtho: { value: orthoImg ? 1.0 : 0.0 },
      };
      this.buildingUniforms = uniforms;

      const buildingMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.72,
        metalness: 0.08,
      });
      buildingMat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
          .replace(
            "#include <common>",
            /* glsl */ `
            #include <common>
            attribute vec4 aBuild;
            attribute vec2 aMeta;
            uniform float uProgress;
            varying vec3 vCityWorldPos;
            varying float vFacadeU;
            varying float vHeightM;
            varying float vHeightFrac;
            varying float vSeed;
            varying float vKind;
            varying float vIsRoof;
            varying float vRiseGlow;
            `,
          )
          .replace(
            "#include <begin_vertex>",
            /* glsl */ `
            #include <begin_vertex>
            ${BUILDING_RISE_GLSL}
            vIsRoof = step(0.75, aMeta.x);
            vHeightFrac = clamp(aMeta.x * 2.0, 0.0, 1.0);
            vHeightM = aBuild.y / ${METRES_TO_WORLD_H.toFixed(4)};
            vFacadeU = aBuild.z * 18.3448;
            vSeed = aBuild.w;
            vKind = aMeta.y;
            vRiseGlow = smoothstep(0.0, 0.25, tRise) * (1.0 - smoothstep(0.50, 1.0, tRise));
            vCityWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
            `,
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            "#include <common>",
            /* glsl */ `
            #include <common>
            uniform float uNightGlow;
            uniform float uStyle;
            uniform vec2 uMapSize;
            uniform sampler2D uOrthoMap;
            uniform float uHasOrtho;
            varying vec3 vCityWorldPos;
            varying float vFacadeU;
            varying float vHeightM;
            varying float vHeightFrac;
            varying float vSeed;
            varying float vKind;
            varying float vIsRoof;
            varying float vRiseGlow;

            float hash21(vec2 p) {
              p = fract(p * vec2(123.34, 456.21));
              p += dot(p, p + 45.32);
              return fract(p.x * p.y);
            }
            `,
          )
          .replace(
            "#include <color_fragment>",
            /* glsl */ `
            #include <color_fragment>
            float pbrRough = 0.72;
            float pbrMetal = 0.06;
            vec3 pbrEmissive = vec3(0.0);
            float camDist = length(cameraPosition - vCityWorldPos);
            float detailFade = 1.0 - smoothstep(140.0, 520.0, camDist);

            if (vIsRoof > 0.5) {
              // ROOFTOPS: in Realistic mode, project the 4K official IGN BD ORTHO aerial photo pixel-for-pixel!
              vec2 orthoUv = vec2(
                (vCityWorldPos.x + uMapSize.x * 0.5) / uMapSize.x,
                1.0 - (vCityWorldPos.z + uMapSize.y * 0.5) / uMapSize.y
              );
              vec3 maqRoof = mix(vec3(0.28, 0.34, 0.42), vec3(0.42, 0.47, 0.53), vSeed);
              if (vKind > 1.5 && vKind < 2.5) maqRoof = vec3(0.24, 0.28, 0.34);
              vec3 linMaqRoof = pow(maqRoof, vec3(2.2));
              if (uStyle < 0.5 && uHasOrtho > 0.5) {
                vec3 orthoRoof = texture2D(uOrthoMap, clamp(orthoUv, 0.001, 0.999)).rgb;
                // Gentle architectural contrast boost + Parisian zinc sheen.
                orthoRoof = clamp((orthoRoof - 0.02) * 1.12, vec3(0.02), vec3(1.0));
                diffuseColor.rgb = mix(orthoRoof, linMaqRoof, 0.10);
                pbrRough = 0.58;
                pbrMetal = 0.14;
              } else {
                diffuseColor.rgb = linMaqRoof;
                pbrRough = 0.52;
                pbrMetal = 0.18;
              }
            } else {
              // FACADES: real-metric Parisian Haussmannian stone, mansard attics, wrought-iron balconies, or glass towers!
              float yM = vHeightFrac * vHeightM;
              vec3 srgbWall;

              if (vKind > 1.5 && vKind < 2.5) {
                // Modern reflective glass curtain-wall high-rise (Tour Montparnasse, Front de Seine, 13e).
                vec3 glassCol = mix(vec3(0.18, 0.26, 0.35), vec3(0.26, 0.35, 0.44), vSeed);
                float spandrel = step(0.80, fract(yM / 3.4));
                float mullion = step(0.86, fract(vFacadeU / 1.8));
                float frame = max(spandrel, mullion) * (0.35 + 0.65 * detailFade);
                srgbWall = mix(glassCol, vec3(0.38, 0.43, 0.49), frame * 0.72);
                pbrRough = mix(0.09, 0.45, frame);
                pbrMetal = mix(0.74, 0.35, frame);

                if (uNightGlow > 0.01 && frame < 0.5) {
                  float fIdx = floor(yM / 3.4);
                  float bIdx = floor(vFacadeU / 1.8);
                  float floorOn = step(0.38, hash21(vec2(fIdx, vSeed * 37.0)));
                  float paneOn = step(0.35, hash21(vec2(bIdx + fIdx * 13.0, vSeed * 91.0)));
                  float warmth = hash21(vec2(bIdx, fIdx + vSeed * 19.0));
                  vec3 winCol = pow(mix(vec3(1.0, 0.76, 0.42), vec3(0.82, 0.92, 1.0), warmth * 0.55), vec3(2.2));
                  float sig = mix(0.24 * floorOn, floorOn * paneOn, 0.35 + 0.65 * detailFade);
                  pbrEmissive += winCol * uNightGlow * sig * 1.45;
                }
              } else {
                // Classic Parisian Pierre de Taille (Haussmannian limestone) + Mansard roof attic band!
                // Hardware derivative anti-aliasing (fwidth) eliminates zebra-stripe moiré at all distances!
                vec3 stoneA = vec3(0.84, 0.78, 0.68);
                vec3 stoneB = vec3(0.90, 0.85, 0.76);
                vec3 stoneC = vec3(0.77, 0.70, 0.60);
                vec3 stone = vSeed < 0.5
                  ? mix(stoneA, stoneB, vSeed * 2.0)
                  : mix(stoneB, stoneC, (vSeed - 0.5) * 2.0);
                if (vKind > 0.5 && vKind < 1.5) stone = vec3(0.92, 0.87, 0.78); // Monument / church limestone

                float isGround = 1.0 - smoothstep(3.1, 3.9, yM);
                float isMansard = step(10.5, vHeightM) * smoothstep(0.81, 0.85, vHeightFrac);
                float floorH = 3.6;
                float bayW = 4.2;
                float uBay = vFacadeU / bayW;
                float vFloor = yM / floorH;
                float fy = fract(vFloor);
                float fx = fract(uBay);
                float fIdx = floor(vFloor);
                float bIdx = floor(uBay);

                // Smooth hardware derivative anti-aliasing: crisp windows up close & mid-range, zero moiré far away!
                float fwX = fwidth(uBay);
                float fwY = fwidth(vFloor);
                float aaFade = 1.0 - smoothstep(0.65, 1.55, max(fwX, fwY));
                float aaX = clamp(fwX * 0.55, 0.03, 0.20);
                float aaY = clamp(fwY * 0.55, 0.03, 0.20);

                // Cornice ledges & subtle wrought-iron balconies (2nd floor étage noble + 5th floor).
                float cornice = smoothstep(0.86 - aaY, 0.96, fy) * (1.0 - isGround) * (1.0 - isMansard);
                float balconyFloor = (abs(fIdx - 1.0) < 0.5 || abs(fIdx - 4.0) < 0.5) ? 1.0 : 0.0;
                float balconyRail = balconyFloor * smoothstep(0.08, 0.14, fy) * (1.0 - smoothstep(0.28, 0.34, fy));

                // Tall recessed French windows (portes-fenêtres) or mansard dormers.
                float wx0 = mix(0.26, 0.31, isMansard);
                float wx1 = 1.0 - wx0;
                float wy0 = mix(0.18, 0.24, isMansard);
                float wy1 = mix(0.80, 0.76, isMansard);
                float inWinX = smoothstep(wx0 - aaX, wx0 + aaX, fx) * (1.0 - smoothstep(wx1 - aaX, wx1 + aaX, fx));
                float inWinY = smoothstep(wy0 - aaY, wy0 + aaY, fy) * (1.0 - smoothstep(wy1 - aaY, wy1 + aaY, fy));
                float inWin = inWinX * inWinY * smoothstep(0.8, 1.5, yM);
                float winMask = mix(0.20 * step(1.2, yM), inWin, aaFade);
                float lintelShade = inWin * smoothstep(wy1 - 0.16, wy1, fy) * aaFade;

                vec3 mansardSlate = mix(vec3(0.32, 0.38, 0.45), vec3(0.41, 0.46, 0.53), vSeed);
                srgbWall = mix(stone, stone * 0.86, isGround * 0.38);
                srgbWall = mix(srgbWall, mansardSlate, isMansard);
                float course = 0.975 + 0.025 * sin(yM * 4.5) * aaFade;
                srgbWall *= course;
                srgbWall = mix(srgbWall, srgbWall * 1.10, cornice * 0.65 * aaFade);

                // Realistic Parisian warm-slate reflective glass panes (soft contrast in daylight, deep at night).
                vec3 winGlass = mix(vec3(0.29, 0.35, 0.43), vec3(0.12, 0.16, 0.23), uNightGlow);
                winGlass *= (1.0 - 0.32 * lintelShade);
                srgbWall = mix(srgbWall, winGlass, winMask * 0.78);
                srgbWall = mix(srgbWall, vec3(0.20, 0.22, 0.26), balconyRail * aaFade * 0.58);

                pbrRough = mix(0.78, 0.13, winMask);
                pbrMetal = mix(0.05, 0.48, winMask);
                pbrRough = mix(pbrRough, 0.48, isMansard * (1.0 - winMask));
                pbrMetal = mix(pbrMetal, 0.22, isMansard * (1.0 - winMask));

                // Warm Parisian apartment & ground-floor café lighting at golden hour / twilight / night!
                if (uNightGlow > 0.01 && inWin > 0.02) {
                  float litProb = mix(0.38, 0.64, isGround);
                  float lit = step(1.0 - litProb, hash21(vec2(bIdx + fIdx * 17.0, vSeed * 83.0)));
                  float farCluster = step(0.62, hash21(vec2(floor(uBay * 0.4) + floor(vFloor * 0.5) * 11.0, vSeed * 41.0)));
                  float warmth = hash21(vec2(bIdx * 3.1 + vSeed * 19.0, fIdx));
                  vec3 winGlow = pow(mix(vec3(1.0, 0.58, 0.16), vec3(1.0, 0.88, 0.54), warmth), vec3(2.2));
                  float sig = mix(farCluster * 0.24, lit * inWin, aaFade);
                  pbrEmissive += winGlow * uNightGlow * sig * (1.25 + 0.75 * warmth + 0.55 * isGround);
                }
              }

              // Street-canyon contact Ambient Occlusion near the pavement so buildings ground physically!
              float contactAo = mix(0.56, 1.0, smoothstep(0.0, 0.24, vHeightFrac));
              diffuseColor.rgb = pow(max(srgbWall, vec3(0.0)), vec3(2.2)) * contactAo;
            }

            // Golden architectural construction wave as each street rises!
            if (vRiseGlow > 0.01) {
              float scan = smoothstep(0.45, 1.0, vHeightFrac);
              pbrEmissive += vec3(1.0, 0.48, 0.08) * vRiseGlow * (0.45 + 1.15 * scan);
            }
            `,
          )
          .replace(
            "#include <roughnessmap_fragment>",
            `#include <roughnessmap_fragment>\nroughnessFactor = pbrRough;`,
          )
          .replace(
            "#include <metalnessmap_fragment>",
            `#include <metalnessmap_fragment>\nmetalnessFactor = pbrMetal;`,
          )
          .replace(
            "#include <emissivemap_fragment>",
            `#include <emissivemap_fragment>\ntotalEmissiveRadiance += pbrEmissive;`,
          );
      };

      // Matching animated shadow-depth material so rising buildings cast live growing shadows!
      const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      depthMat.onBeforeCompile = (shader) => {
        shader.uniforms.uProgress = uniforms.uProgress;
        shader.vertexShader = shader.vertexShader
          .replace(
            "#include <common>",
            `#include <common>\nattribute vec4 aBuild;\nattribute vec2 aMeta;\nuniform float uProgress;`,
          )
          .replace("#include <begin_vertex>", `#include <begin_vertex>\n${BUILDING_RISE_GLSL}`);
      };

      const cityMesh = new THREE.Mesh(cityGeo, buildingMat);
      cityMesh.customDepthMaterial = depthMat;
      cityMesh.castShadow = true;
      cityMesh.receiveShadow = true;
      cityMesh.frustumCulled = false;
      scene.add(cityMesh);
    }

    // 9) 11 Sculpted Architectural Hero Landmarks with real shadows & volumetric Eiffel spotlight!
    this.monuments = createMonuments(PARIS_MONUMENTS, data);
    for (const m of this.monuments.values()) {
      scene.add(m.group, m.ring);
    }

    // 10) Golden Arrival Pulse Ring + Construction Embers.
    const pulseGeo = new THREE.RingGeometry(0.76, 1.0, 40);
    pulseGeo.rotateX(-Math.PI / 2);
    const pulseMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pulseRing = new THREE.Mesh(pulseGeo, pulseMat);
    pulseRing.visible = false;
    scene.add(pulseRing);
    this.pulseRing = pulseRing;

    const emberCount = 120;
    this.emberPos = new Float32Array(emberCount * 3);
    this.emberVel = new Float32Array(emberCount * 3);
    this.emberLife = new Float32Array(emberCount);
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute("position", new THREE.BufferAttribute(this.emberPos, 3));
    const emberMat = new THREE.PointsMaterial({
      color: 0xffd97d,
      size: 3.0,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const emberPoints = new THREE.Points(emberGeo, emberMat);
    emberPoints.frustumCulled = false;
    scene.add(emberPoints);
    this.emberPoints = emberPoints;

    // Apply initial atmosphere, IBL sky reflections, and ground texture!
    this.applyAtmosphere();
    this.syncDroneOrientationFromCamera();
  }

  /** Builds a procedural Sky-Ground environment cubemap (IBL) via PMREMGenerator for physically realistic reflections. */
  private getEnvTexture(atmo: Atmosphere): THREE.Texture | null {
    if (this.envTextures[atmo]) return this.envTextures[atmo]!;
    if (!this.pmrem) return null;
    const p = ATMOSPHERES[atmo];
    const envScene = new THREE.Scene();
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(50, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: {
          uZenith: { value: new THREE.Color(p.skyZenith) },
          uHorizon: { value: new THREE.Color(p.skyHorizon) },
          uGround: { value: new THREE.Color(p.hemiGround) },
          uSunColor: { value: new THREE.Color(p.skySun) },
          uSunDir: { value: new THREE.Vector3(...p.sunDir).normalize() },
        },
        vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uSunColor; uniform vec3 uSunDir;
          varying vec3 vD;
          void main() {
            vec3 d = normalize(vD);
            vec3 col = d.y >= 0.0
              ? mix(uHorizon, uZenith, pow(clamp(d.y, 0.0, 1.0), 0.6))
              : mix(uHorizon * 0.55, uGround, pow(clamp(-d.y, 0.0, 1.0), 0.5));
            float s = max(dot(d, uSunDir), 0.0);
            col += uSunColor * pow(s, 24.0) * 1.4;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    envScene.add(sky);
    const rt = this.pmrem.fromScene(envScene, 0.03);
    sky.geometry.dispose();
    (sky.material as THREE.Material).dispose();
    this.envTextures[atmo] = rt.texture;
    return rt.texture;
  }

  /** Places organic multi-cluster 3D forest canopies strictly inside official Ville de Paris parks & Bois. */
  private buildOfficialForestCanopy(scene: THREE.Scene, data: Paris3DData, cx: number, cy: number) {
    const maskW = 500;
    const maskH = Math.round((maskW * data.height) / data.width);
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = maskW;
    maskCanvas.height = maskH;
    const mctx = maskCanvas.getContext("2d")!;
    mctx.scale(maskW / data.width, maskH / data.height);

    // Paint Paris boundary in green channel, water in red channel, then clip parks inside Paris land!
    mctx.fillStyle = "#000000";
    mctx.fillRect(0, 0, data.width, data.height);
    mctx.fillStyle = "#00ff00";
    drawMultiPolygon(mctx, this.map.land);
    mctx.fill("evenodd");

    mctx.save();
    drawMultiPolygon(mctx, this.map.land);
    mctx.clip("evenodd");
    mctx.fillStyle = "#00ffff";
    for (const park of data.parks) {
      if (park.ring.length < 6) continue;
      mctx.beginPath();
      mctx.moveTo(park.ring[0], park.ring[1]);
      for (let i = 2; i < park.ring.length; i += 2) mctx.lineTo(park.ring[i], park.ring[i + 1]);
      mctx.closePath();
      mctx.fill();
    }
    if (this.map.water) {
      mctx.fillStyle = "#ff0000";
      drawMultiPolygon(mctx, this.map.water);
      mctx.fill("evenodd");
    }
    mctx.restore();

    const img = mctx.getImageData(0, 0, maskW, maskH).data;
    const positions: [number, number, number][] = [];
    let rng = 488566;
    const rand = () => {
      rng = (rng * 1664525 + 1013904223) >>> 0;
      return rng / 4294967296;
    };

    const step = 4.6;
    for (let my = 4; my < data.height - 4; my += step) {
      for (let mx = 4; mx < data.width - 4; mx += step) {
        const jx = mx + (rand() - 0.5) * step * 0.85;
        const jy = my + (rand() - 0.5) * step * 0.85;
        const px = Math.min(maskW - 1, Math.max(0, Math.floor((jx / data.width) * maskW)));
        const py = Math.min(maskH - 1, Math.max(0, Math.floor((jy / data.height) * maskH)));
        const off = (py * maskW + px) * 4;
        const r = img[off], g = img[off + 1], b = img[off + 2];
        // Require BOTH inside Paris land (g >= 128), inside official park/Bois (b >= 128), and not water (r <= 60).
        if (g >= 128 && b >= 128 && r <= 60) {
          const scale = 1.15 + rand() * 1.35;
          positions.push([jx, jy, scale]);
        }
      }
    }
    this.treePositions = positions;
    if (positions.length === 0) return;

    const treeGeo = createTreeCrownGeometry();
    const treeMat = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.02 });
    const mesh = new THREE.InstancedMesh(treeGeo, treeMat, positions.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < positions.length; i++) {
      const [mx, my, sc] = positions[i];
      const y = terrainY(data, mx, my);
      dummy.position.set(mx - cx, y - 0.1, my - cy);
      dummy.rotation.y = (i * 2.39996) % (Math.PI * 2);
      dummy.scale.set(sc * 1.18, sc * 1.05, sc * 1.18);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.treeMesh = mesh;
    scene.add(mesh);
  }

  /** Renders the static terrain base for the current (visualStyle, atmosphere) pair. */
  private renderBaseCanvas(data: Paris3DData, style: VisualStyle, atmo: Atmosphere): HTMLCanvasElement {
    const p = ATMOSPHERES[atmo];
    const canvas = document.createElement("canvas");
    canvas.width = TEX_W;
    canvas.height = TEX_H;
    const ctx = canvas.getContext("2d")!;
    const sx = TEX_W / data.width;
    const sy = TEX_H / data.height;
    ctx.scale(sx, sy);

    ctx.save();
    drawMultiPolygon(ctx, this.map.land);
    ctx.clip("evenodd");

    if (style === "realistic" && this.orthoImage) {
      // Real 4K IGN BD ORTHO aerial photography of Paris!
      ctx.drawImage(this.orthoImage, 0, 0, data.width, data.height);
      // Apply atmospheric light grading (golden hour warmth / twilight blue / deep night).
      if (p.orthoTint !== "rgba(255, 255, 255, 0.0)") {
        ctx.fillStyle = p.orthoTint;
        ctx.fillRect(0, 0, data.width, data.height);
      }
    } else {
      // Architectural Maquette style.
      ctx.fillStyle = p.groundFill;
      ctx.fillRect(0, 0, data.width, data.height);

      for (const park of data.parks) {
        if (park.ring.length < 6) continue;
        ctx.fillStyle = park.kind === 0 ? p.boisFill : park.kind === 2 ? p.cemeteryFill : p.parkFill;
        ctx.beginPath();
        ctx.moveTo(park.ring[0], park.ring[1]);
        for (let i = 2; i < park.ring.length; i += 2) ctx.lineTo(park.ring[i], park.ring[i + 1]);
        ctx.closePath();
        ctx.fill();
      }

      ctx.fillStyle = p.blueprintFill;
      for (const v of this.streets.data.voies) ctx.fill(new Path2D(v.d));
      for (const d of this.streets.data.unnamed) ctx.fill(new Path2D(d));

      ctx.strokeStyle = p.borderStroke;
      ctx.lineWidth = 0.85;
      for (const region of this.map.regions) {
        drawMultiPolygon(ctx, region.geometry);
        ctx.stroke();
      }

      if (this.map.water) {
        ctx.fillStyle = p.waterFill;
        drawMultiPolygon(ctx, this.map.water);
        ctx.fill("evenodd");
        ctx.strokeStyle = p.quayStroke;
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }
    }

    ctx.restore();
    return canvas;
  }

  private paintGroundUpTo(count: number, forceReset = false) {
    if (!this.groundCtx || !this.groundTex || !this.data) return;
    const key = `${this.visualStyle}:${this.atmosphere}`;
    if (forceReset || this.baseCanvasKey !== key || !this.baseCanvas) {
      this.baseCanvas = this.renderBaseCanvas(this.data, this.visualStyle, this.atmosphere);
      this.baseCanvasKey = key;
      forceReset = true;
    }

    const p = ATMOSPHERES[this.atmosphere];
    const fillCol = this.visualStyle === "realistic" && this.orthoImage ? p.orthoStreetFill : p.streetFill;
    const freshCol = this.visualStyle === "realistic" && this.orthoImage ? p.orthoStreetFresh : p.streetFresh;
    const ctx = this.groundCtx;

    if (forceReset || count < this.paintedCount) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, TEX_W, TEX_H);
      ctx.drawImage(this.baseCanvas, 0, 0);
      this.paintedCount = 0;
    }

    if (count > this.paintedCount) {
      ctx.save();
      ctx.scale(TEX_W / this.data.width, TEX_H / this.data.height);
      for (let i = this.paintedCount; i < count; i++) {
        ctx.fillStyle = i >= count - 2 ? freshCol : fillCol;
        ctx.fill(this.streetPaths[i]);
      }
      ctx.restore();
      this.paintedCount = count;
      this.groundTex.needsUpdate = true;
    } else if (forceReset) {
      this.groundTex.needsUpdate = true;
    }
  }

  private applyAtmosphere() {
    const p = ATMOSPHERES[this.atmosphere];
    this.element.className = `replay3d ${this.atmosphere}`;
    this.themeBtn.textContent = this.themeLabel();
    this.styleBtn.textContent = this.styleLabel();

    if (!this.scene) return;
    this.scene.fog = new THREE.FogExp2(p.fogColor, p.fogDensity);
    this.scene.environment = this.getEnvTexture(this.atmosphere);
    this.scene.environmentIntensity = p.envIntensity;

    const sunDir = new THREE.Vector3(...p.sunDir).normalize();

    if (this.skyMat) {
      this.skyMat.uniforms.uZenith.value.setHex(p.skyZenith);
      this.skyMat.uniforms.uHorizon.value.setHex(p.skyHorizon);
      this.skyMat.uniforms.uSunColor.value.setHex(p.skySun);
      this.skyMat.uniforms.uSunDir.value.copy(sunDir);
    }
    if (this.starsMat) {
      this.starsMat.opacity = p.starsOpacity;
      this.starsMat.visible = p.starsOpacity > 0.01;
    }
    if (this.sunLight) {
      this.sunLight.color.setHex(p.sunColor);
      this.sunLight.intensity = p.sunIntensity;
    }
    if (this.hemiLight) {
      this.hemiLight.color.setHex(p.hemiSky);
      this.hemiLight.groundColor.setHex(p.hemiGround);
      this.hemiLight.intensity = p.hemiIntensity;
    }
    if (this.plinthMat) this.plinthMat.color.setHex(p.plinthSide);

    if (this.waterMat) {
      this.waterMat.uniforms.uDeep.value.setHex(p.waterDeep);
      this.waterMat.uniforms.uShallow.value.setHex(p.waterShallow);
      this.waterMat.uniforms.uSpec.value.setHex(p.waterSpec);
      this.waterMat.uniforms.uSunDir.value.copy(sunDir);
      this.waterMat.uniforms.uFogColor.value.setHex(p.fogColor);
      this.waterMat.uniforms.uFogDensity.value = p.fogDensity;
    }
    if (this.buildingUniforms) {
      this.buildingUniforms.uNightGlow.value = p.nightGlow;
      this.buildingUniforms.uStyle.value = this.visualStyle === "realistic" ? 0.0 : 1.0;
    }
    if (this.bloomPass) {
      this.bloomPass.strength = p.bloomStrength;
      this.bloomPass.threshold = p.bloomThreshold;
    }
    if (this.treeMesh) {
      const col = new THREE.Color();
      for (let i = 0; i < this.treePositions.length; i++) {
        col.setHex(p.treeTones[i % p.treeTones.length]);
        this.treeMesh.setColorAt(i, col);
      }
      if (this.treeMesh.instanceColor) this.treeMesh.instanceColor.needsUpdate = true;
    }
    for (const m of this.monuments.values()) {
      for (const mat of m.glowMaterials) {
        mat.emissiveIntensity = p.nightGlow > 0.1 ? 0.10 + 0.20 * p.nightGlow : 0.04;
      }
      if (m.beacon) m.beacon.visible = p.nightGlow > 0.25;
      if (m.sparkles) m.sparkles.visible = p.nightGlow > 0.25;
    }
    this.paintGroundUpTo(Math.floor(this.progress), true);
  }

  /** Dynamically focuses the 2048x2048 directional shadow frustum around the current viewport target for razor-sharp street shadows! */
  private updateDynamicShadowFrustum() {
    if (!this.sunLight || !this.sunTarget || !this.camera) return;
    const p = ATMOSPHERES[this.atmosphere];
    const sunDir = new THREE.Vector3(...p.sunDir).normalize();

    const focus = new THREE.Vector3();
    let dist: number;
    if (this.cameraMode === "drone") {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      focus.copy(this.camera.position).addScaledVector(fwd, Math.min(180, Math.max(45, this.camera.position.y * 1.4)));
      focus.y = 0;
      dist = Math.max(50, this.camera.position.y * 1.8);
    } else if (this.controls) {
      focus.copy(this.controls.target);
      dist = this.camera.position.distanceTo(this.controls.target);
    } else {
      dist = 350;
    }

    const halfSpan = Math.min(540, Math.max(68, dist * 0.92));
    // Snap focus to shadow texel grid so shadows stay rock-solid without swimming during movement.
    const texelSize = (halfSpan * 2) / 2048;
    focus.x = Math.round(focus.x / texelSize) * texelSize;
    focus.z = Math.round(focus.z / texelSize) * texelSize;

    this.sunTarget.position.copy(focus);
    this.sunLight.position.copy(focus).addScaledVector(sunDir, 620);

    const sc = this.sunLight.shadow.camera;
    if (Math.abs(sc.right - halfSpan) > 4) {
      sc.left = -halfSpan;
      sc.right = halfSpan;
      sc.top = halfSpan;
      sc.bottom = -halfSpan;
      sc.updateProjectionMatrix();
    }
  }

  private spawnEmbers(x: number, y: number, z: number, radius: number) {
    if (!this.emberPos || !this.emberVel || !this.emberLife) return;
    let spawned = 0;
    for (let i = 0; i < this.emberLife.length && spawned < 14; i++) {
      if (this.emberLife[i] <= 0) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * radius;
        this.emberPos[i * 3] = x + Math.cos(a) * r;
        this.emberPos[i * 3 + 1] = y + 0.8 + Math.random() * 2.5;
        this.emberPos[i * 3 + 2] = z + Math.sin(a) * r;
        this.emberVel[i * 3] = (Math.random() - 0.5) * 3.5;
        this.emberVel[i * 3 + 1] = 6 + Math.random() * 11;
        this.emberVel[i * 3 + 2] = (Math.random() - 0.5) * 3.5;
        this.emberLife[i] = 1.0;
        spawned++;
      }
    }
  }

  private showToast(text: string) {
    this.toastEl.textContent = `✨ ${text}`;
    this.toastEl.classList.add("show");
    this.toastTimer = 2.6;
  }

  private updateHUD(whole: number) {
    const total = this.found.length;
    const clamped = Math.min(total, Math.max(0, whole));
    this.slider.value = String(this.progress);
    const current = clamped > 0 ? this.found[clamped - 1].name : "";
    this.nowLabel.textContent = current || tr("Ready to rebuild Paris…", "Prêt à reconstruire Paris…");

    let m2 = 0;
    let metres = 0;
    for (let i = 0; i < clamped; i++) {
      m2 += this.found[i].m2;
      metres += this.found[i].metres;
    }
    const km = Math.round(metres / 1000).toLocaleString();
    const bCount =
      clamped > 0 && this.city && this.city.buildingsByFind.length >= clamped
        ? this.city.buildingsByFind[clamped - 1]
        : 0;
    const bStr = bCount.toLocaleString();
    this.statsLabel.textContent = tr(
      `${clamped} / ${total} streets · ${bStr} buildings · ${pct(m2 / this.streets.totalM2)} · ${km} km`,
      `${clamped} / ${total} rues · ${bStr} bâtiments · ${pct(m2 / this.streets.totalM2)} · ${km} km`,
    );
  }

  private syncSceneToProgress() {
    if (this.buildingUniforms) this.buildingUniforms.uProgress.value = this.progress;
    const whole = Math.min(this.found.length, Math.floor(this.progress));

    if (whole !== this.lastWhole) {
      this.paintGroundUpTo(whole);
      if (whole > this.lastWhole && whole > 0 && this.city) {
        const anchor = this.city.anchors[whole - 1];
        if (anchor && this.pulseRing) {
          this.pulseRing.position.set(anchor.x, anchor.y + 0.35, anchor.z);
          this.pulseRadius = Math.max(6, anchor.radius);
          this.pulseStart = this.elapsed;
          this.pulseRing.visible = true;
          this.spawnEmbers(anchor.x, anchor.y, anchor.z, anchor.radius * 0.7);
        }
      }
      this.lastWhole = whole;
      this.updateHUD(whole);
    }

    if (this.city) {
      for (const [id, m] of this.monuments) {
        const unlockAt = this.city.monumentUnlocks.get(id);
        if (unlockAt === undefined || this.progress <= unlockAt) {
          m.group.visible = false;
          m.ring.visible = false;
          continue;
        }
        const t = Math.min(1, (this.progress - unlockAt) / 2.2);
        const s = easeOutBack(t);
        m.group.visible = true;
        m.group.scale.set(1, Math.max(0.01, s), 1);

        if (t < 1) {
          m.ring.visible = true;
          const rScale = 0.6 + t * 3.8;
          m.ring.scale.setScalar(rScale);
          (m.ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
        } else {
          m.ring.visible = false;
        }
        if (t > 0.15 && !this.toasted.has(id)) {
          this.toasted.add(id);
          if (this.playing) this.showToast(tr(m.spec.en, m.spec.fr));
        }
      }
    }
  }

  private syncDroneOrientationFromCamera() {
    if (!this.camera) return;
    const euler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, "YXZ");
    this.droneYaw = euler.y;
    this.dronePitch = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.45, euler.x));
  }

  private setCameraMode(mode: CameraMode) {
    if (this.cameraMode === mode) return;
    this.cameraMode = mode;
    this.flyAnim = null;
    this.camBtn.textContent = this.cameraLabel();
    this.camBtn.classList.toggle("active", mode === "auto" || mode === "drone");
    this.updateHint();

    if (!this.camera || !this.controls) return;
    if (mode === "drone") {
      this.controls.enabled = false;
      this.syncDroneOrientationFromCamera();
      this.element.classList.add("drone");
    } else {
      this.element.classList.remove("drone");
      // Place OrbitControls target naturally ahead of the camera along its current look ray so switching back never jumps!
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      let lookDist = 110;
      if (fwd.y < -0.05) {
        const hitDist = (this.camera.position.y - 4) / -fwd.y;
        lookDist = Math.min(480, Math.max(24, hitDist));
      }
      this.controls.target.copy(this.camera.position).addScaledVector(fwd, lookDist);
      this.controls.target.y = Math.max(0, Math.min(45, this.controls.target.y));
      this.controls.enabled = true;
      this.controls.update();
    }
  }

  private flyToLandmark(v: LandmarkCamera) {
    if (!this.camera || !this.data) return;
    const cx = this.data.width / 2;
    const cy = this.data.height / 2;
    const ty = terrainY(this.data, v.mapX, v.mapY) + 4;
    const toTarget = new THREE.Vector3(v.mapX - cx, ty, v.mapY - cy);
    const toPos = toTarget.clone().add(new THREE.Vector3(...v.offset));
    this.startFlyTo(toPos, toTarget, 1.05);
  }

  private startFlyTo(toPos: THREE.Vector3, toTarget: THREE.Vector3, duration = 0.9) {
    if (!this.camera) return;
    if (this.cameraMode === "auto") this.setCameraMode("orbit");
    const fromTarget = this.controls
      ? this.controls.target.clone()
      : this.camera.position.clone().add(new THREE.Vector3(0, 0, -60).applyQuaternion(this.camera.quaternion));
    this.flyAnim = {
      start: performance.now(),
      duration: duration * 1000,
      fromPos: this.camera.position.clone(),
      toPos,
      fromTarget,
      toTarget,
    };
  }

  /** Smooth WASD / ZQSD / Arrow key free-movement in BOTH Orbit and Drone modes! */
  private updateKeyboardFlight(dt: number) {
    if (!this.camera || this.keysDown.size === 0) return;

    const fwdIn =
      (this.keysDown.has("KeyW") || this.keysDown.has("ArrowUp") ? 1 : 0) -
      (this.keysDown.has("KeyS") || this.keysDown.has("ArrowDown") ? 1 : 0);
    const rightIn =
      (this.keysDown.has("KeyD") || this.keysDown.has("ArrowRight") ? 1 : 0) -
      (this.keysDown.has("KeyA") || this.keysDown.has("ArrowLeft") ? 1 : 0);
    const upIn =
      (this.keysDown.has("KeyE") || this.keysDown.has("KeyR") || this.keysDown.has("PageUp") ? 1 : 0) -
      (this.keysDown.has("KeyQ") || this.keysDown.has("KeyF") || this.keysDown.has("PageDown") ? 1 : 0);

    if (fwdIn === 0 && rightIn === 0 && upIn === 0) return;

    this.flyAnim = null;
    if (this.cameraMode === "auto") this.setCameraMode("orbit");

    const boost = this.keysDown.has("ShiftLeft") || this.keysDown.has("ShiftRight") ? 2.8 : 1.0;
    const altScale = Math.max(28, Math.min(340, this.camera.position.y * 1.15));
    const speed = altScale * boost * dt;

    const move = new THREE.Vector3();
    if (this.cameraMode === "drone") {
      // True 3D free-fly along where you're looking!
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
      move.addScaledVector(fwd, fwdIn * speed);
      move.addScaledVector(right, rightIn * speed);
      move.y += upIn * speed * 0.7;
      this.camera.position.add(move);
      this.enforceGroundClearance();
    } else if (this.controls) {
      // Horizontal ground-plane glide across Paris in Orbit mode (unanchored!).
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      fwd.y = 0;
      if (fwd.lengthSq() > 1e-6) fwd.normalize();
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
      right.y = 0;
      if (right.lengthSq() > 1e-6) right.normalize();
      move.addScaledVector(fwd, fwdIn * speed);
      move.addScaledVector(right, rightIn * speed);
      this.camera.position.add(move);
      this.controls.target.add(move);
      if (upIn !== 0) {
        this.camera.position.y = Math.max(8, Math.min(950, this.camera.position.y + upIn * speed * 0.7));
      }
      this.enforceGroundClearance();
    }
  }

  private enforceGroundClearance() {
    if (!this.camera || !this.data) return;
    const mx = this.camera.position.x + this.data.width / 2;
    const my = this.camera.position.z + this.data.height / 2;
    const groundY =
      mx >= 0 && mx <= this.data.width && my >= 0 && my <= this.data.height ? terrainY(this.data, mx, my) : 0;
    if (this.camera.position.y < groundY + 2.8) this.camera.position.y = groundY + 2.8;
  }

  private tick = (now: number) => {
    if (this.destroyed) return;
    const dt = Math.min(0.05, (now - this.lastNow) / 1000);
    this.lastNow = now;
    this.elapsed += dt;

    if (this.playing && this.found.length > 0) {
      const baseRate = Math.max(2.2, this.found.length / 26);
      this.progress = Math.min(this.found.length, this.progress + baseRate * this.speeds[this.speedIdx] * dt);
      if (this.progress >= this.found.length) {
        this.playing = false;
        this.playBtn.textContent = "↻";
      }
      this.syncSceneToProgress();
    }

    // Animated Seine water & Eiffel Tower spotlight + sparkles.
    if (this.waterMat) this.waterMat.uniforms.uTime.value = this.elapsed;
    const eiffel = this.monuments.get("eiffel");
    if (eiffel?.beacon && eiffel.group.visible) {
      eiffel.beacon.rotation.y = this.elapsed * 0.52;
    }
    if (eiffel?.sparkles && eiffel.group.visible) {
      (eiffel.sparkles.material as THREE.PointsMaterial).opacity = 0.55 + 0.45 * Math.sin(this.elapsed * 9.5);
    }

    // Arrival pulse ring.
    if (this.pulseRing && this.pulseRing.visible) {
      const pt = (this.elapsed - this.pulseStart) / 1.1;
      if (pt >= 1) {
        this.pulseRing.visible = false;
      } else {
        this.pulseRing.scale.setScalar(this.pulseRadius * (0.4 + pt * 1.9));
        (this.pulseRing.material as THREE.MeshBasicMaterial).opacity = (1 - pt) * 0.85;
      }
    }

    // Rising golden embers.
    if (this.emberPoints && this.emberPos && this.emberVel && this.emberLife) {
      let dirty = false;
      for (let i = 0; i < this.emberLife.length; i++) {
        if (this.emberLife[i] > 0) {
          this.emberLife[i] -= dt * 0.85;
          if (this.emberLife[i] <= 0) {
            this.emberPos[i * 3 + 1] = -999;
          } else {
            this.emberPos[i * 3] += this.emberVel[i * 3] * dt;
            this.emberPos[i * 3 + 1] += this.emberVel[i * 3 + 1] * dt;
            this.emberPos[i * 3 + 2] += this.emberVel[i * 3 + 2] * dt;
          }
          dirty = true;
        }
      }
      if (dirty) (this.emberPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // Landmark toast timeout.
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.classList.remove("show");
    }

    // Smooth fly-to transition (wall-clock timed so flights always finish cleanly at any FPS).
    if (this.flyAnim && this.camera) {
      const t = Math.min(1, (now - this.flyAnim.start) / this.flyAnim.duration);
      const e = easeInOutCubic(t);
      this.camera.position.lerpVectors(this.flyAnim.fromPos, this.flyAnim.toPos, e);
      const curTarget = new THREE.Vector3().lerpVectors(this.flyAnim.fromTarget, this.flyAnim.toTarget, e);
      if (this.cameraMode === "drone") {
        this.camera.lookAt(curTarget);
        this.syncDroneOrientationFromCamera();
      } else if (this.controls) {
        this.controls.target.copy(curTarget);
      }
      if (t >= 1) this.flyAnim = null;
    } else {
      this.updateKeyboardFlight(dt);

      // Gentle Cinema Auto orbit & drift toward newly built districts (immediately yields on any user input).
      if (this.cameraMode === "auto" && this.camera && this.controls) {
        const angle = this.elapsed * 0.095;
        const r = 395;
        const desiredPos = new THREE.Vector3(Math.cos(angle + 2.3) * r, 215 + Math.sin(angle * 0.7) * 32, Math.sin(angle + 2.3) * r);
        const target = new THREE.Vector3(-10, 6, -4);
        if (this.city && this.lastWhole > 0) {
          const a = this.city.anchors[this.lastWhole - 1];
          if (a) target.set(a.x * 0.25, a.y + 6, a.z * 0.25);
        }
        this.camera.position.lerp(desiredPos, Math.min(1, dt * 1.1));
        this.controls.target.lerp(target, Math.min(1, dt * 1.4));
      }
    }

    if (this.cameraMode !== "drone" && this.controls) {
      this.controls.update();
    }

    this.updateDynamicShadowFrustum();

    if (this.composer) {
      this.composer.render();
    } else if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }

    this.raf = requestAnimationFrame(this.tick);
  };

  private seekTo(value: number) {
    this.progress = Math.max(0, Math.min(this.found.length, value));
    this.syncSceneToProgress();
    this.updateHUD(Math.floor(this.progress));
  }

  private togglePlay() {
    if (this.progress >= this.found.length) {
      this.progress = 0;
      this.lastWhole = 0;
      this.toasted.clear();
      this.paintGroundUpTo(0, true);
      this.playing = true;
    } else {
      this.playing = !this.playing;
    }
    this.playBtn.textContent = this.playing ? "⏸" : "▶";
  }

  private cycleSpeed() {
    this.speedIdx = (this.speedIdx + 1) % this.speeds.length;
    this.speedBtn.textContent = `${this.speeds[this.speedIdx]}×`;
  }

  private toggleStyle() {
    this.visualStyle = this.visualStyle === "realistic" ? "maquette" : "realistic";
    this.applyAtmosphere();
  }

  private styleLabel(): string {
    return this.visualStyle === "realistic" ? tr("🛰️ Realistic", "🛰️ Réaliste") : tr("🏛️ Model", "🏛️ Maquette");
  }

  private cycleAtmosphere() {
    const order: Atmosphere[] = ["sunset", "day", "twilight", "night"];
    this.atmosphere = order[(order.indexOf(this.atmosphere) + 1) % order.length];
    this.applyAtmosphere();
  }

  private themeLabel(): string {
    if (this.atmosphere === "sunset") return tr("🌇 Golden hour", "🌇 Heure dorée");
    if (this.atmosphere === "day") return tr("☀️ Day", "☀️ Jour");
    if (this.atmosphere === "twilight") return tr("🌆 Twilight", "🌆 Crépuscule");
    return tr("🌙 Night", "🌙 Nuit");
  }

  private cycleCameraMode() {
    const order: CameraMode[] = ["auto", "orbit", "drone"];
    this.setCameraMode(order[(order.indexOf(this.cameraMode) + 1) % order.length]);
  }

  private cameraLabel(): string {
    if (this.cameraMode === "auto") return tr("🎬 Auto", "🎬 Auto");
    if (this.cameraMode === "orbit") return tr("🧭 Free orbit", "🧭 Orbite libre");
    return tr("✈️ Free fly", "✈️ Drone libre");
  }

  private updateHint() {
    if (this.cameraMode === "drone") {
      this.hintLabel.textContent = tr(
        "Drag to look around · WASD/ZQSD/Arrows to fly · E/Q altitude · Shift turbo · Esc close",
        "Glisser pour regarder · ZQSD/Flèches pour voler · E/A altitude · Maj turbo · Échap fermer",
      );
    } else {
      this.hintLabel.textContent = tr(
        "Drag orbit · Right-drag pan · Double-click fly anywhere · WASD/ZQSD move · Scroll zoom · Space pause",
        "Glisser tourner · Clic droit déplacer · Double-clic voler ici · ZQSD/Flèches bouger · Molette zoom · Espace pause",
      );
    }
  }

  private onDoubleClick = (e: MouseEvent) => {
    if (!this.renderer || !this.camera || !this.terrainMesh) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.terrainMesh, false);
    if (hits.length === 0) return;
    const hit = hits[0].point.clone();
    const viewDir = this.camera.position.clone().sub(hit);
    const curDist = viewDir.length();
    const nextDist = Math.max(38, Math.min(130, curDist * 0.45));
    viewDir.normalize().multiplyScalar(nextDist);
    viewDir.y = Math.max(24, viewDir.y);
    this.startFlyTo(hit.clone().add(viewDir), hit.clone().add(new THREE.Vector3(0, 3, 0)), 0.85);
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.cameraMode !== "drone" || e.button !== 0) return;
    this.flyAnim = null;
    this.droneDragging = true;
    this.droneLastX = e.clientX;
    this.droneLastY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.cameraMode !== "drone" || !this.droneDragging || !this.camera) return;
    const dx = e.clientX - this.droneLastX;
    const dy = e.clientY - this.droneLastY;
    this.droneLastX = e.clientX;
    this.droneLastY = e.clientY;
    this.droneYaw -= dx * 0.0042;
    this.dronePitch = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.45, this.dronePitch - dy * 0.0042));
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.dronePitch, this.droneYaw, 0, "YXZ"));
  };

  private onPointerUp = () => {
    this.droneDragging = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.cameraMode !== "drone" || !this.camera) return;
    e.preventDefault();
    this.flyAnim = null;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const step = -Math.sign(e.deltaY) * Math.max(10, Math.min(60, this.camera.position.y * 0.22));
    this.camera.position.addScaledVector(fwd, step);
    this.enforceGroundClearance();
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      this.close();
      return;
    }
    if (e.key === " " && document.activeElement?.tagName !== "BUTTON") {
      e.preventDefault();
      this.togglePlay();
      return;
    }
    if (
      e.code === "KeyW" ||
      e.code === "KeyA" ||
      e.code === "KeyS" ||
      e.code === "KeyD" ||
      e.code === "KeyQ" ||
      e.code === "KeyE" ||
      e.code === "KeyR" ||
      e.code === "KeyF" ||
      e.code === "ArrowUp" ||
      e.code === "ArrowDown" ||
      e.code === "ArrowLeft" ||
      e.code === "ArrowRight" ||
      e.code === "PageUp" ||
      e.code === "PageDown" ||
      e.code === "ShiftLeft" ||
      e.code === "ShiftRight"
    ) {
      if (e.code.startsWith("Arrow") || e.code.startsWith("Page")) e.preventDefault();
      this.keysDown.add(e.code);
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysDown.delete(e.code);
  };

  private onResize = () => {
    if (!this.renderer || !this.camera) return;
    const w = window.innerWidth;
    const hPx = window.innerHeight;
    this.camera.aspect = w / hPx;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, hPx);
    if (this.composer) this.composer.setSize(w, hPx);
    if (this.bloomPass) this.bloomPass.setSize(w, hPx);
  };

  destroy() {
    this.close();
  }

  close() {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    if (this.renderer) {
      this.renderer.domElement.removeEventListener("dblclick", this.onDoubleClick);
      this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
      this.renderer.domElement.removeEventListener("wheel", this.onWheel);
    }
    this.controls?.dispose();
    this.groundTex?.dispose();
    this.orthoTexture?.dispose();
    for (const tex of Object.values(this.envTextures)) tex?.dispose();
    this.pmrem?.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();
    this.element.remove();
    this.onClose();
  }
}

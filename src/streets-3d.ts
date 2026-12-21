// Interactive 3D timelapse that reconstructs Paris as the player's found streets unfold:
// a limestone architectural plinth, reflective Seine, flanking Haussmannian blocks, park trees
// and 12 procedural monuments, with Day / Night lighting and free orbit controls.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { formatKm } from "./awards.ts";
import { button, h } from "./dom.ts";
import type { GameMap } from "./game.ts";
import type { MultiPolygon } from "./geometry.ts";
import { num, percent as pct, tr } from "./i18n.ts";
import type { StreetGroup, Streets } from "./streets.ts";
import { isPark, PARIS_MONUMENTS, PARIS_PARKS, planCity, type BuildingLot, type CityPlan } from "./streets-3d-city.ts";
import { createMonuments, type MonumentVisual } from "./streets-3d-monuments.ts";

type Theme = "day" | "night";

interface ThemePalette {
  bg: number;
  fog: number;
  groundFill: string;
  parkFill: string;
  waterFill: string;
  quayStroke: string;
  borderStroke: string;
  blueprintFill: string;
  streetFill: string;
  streetFresh: string;
  plinthSide: number;
  waterColor: number;
  waterEmissive: number;
  waterOpacity: number;
  floorColor: number;
  roofColor: number;
  treeColor: number;
  ambientSky: number;
  ambientGround: number;
  ambientIntensity: number;
  sunColor: number;
  sunIntensity: number;
  fillColor: number;
  fillIntensity: number;
  beaconColor: number;
}

const THEMES: Record<Theme, ThemePalette> = {
  day: {
    bg: 0xe6edf2,
    fog: 0xe6edf2,
    groundFill: "#f1ebdd",
    parkFill: "#c9d9bc",
    waterFill: "#679fc2",
    quayStroke: "#c7bca5",
    borderStroke: "rgba(138, 129, 112, 0.36)",
    blueprintFill: "rgba(155, 146, 130, 0.30)",
    streetFill: "#fa500f",
    streetFresh: "#ffb703",
    plinthSide: 0xd2c7b2,
    waterColor: 0x7cb5d6,
    waterEmissive: 0x0b2538,
    waterOpacity: 0.42,
    floorColor: 0xdce4ea,
    roofColor: 0x56687a,
    treeColor: 0x6f9963,
    ambientSky: 0xfff8ed,
    ambientGround: 0xc9b99b,
    ambientIntensity: 0.85,
    sunColor: 0xfff0d4,
    sunIntensity: 1.55,
    fillColor: 0xb7d4f0,
    fillIntensity: 0.45,
    beaconColor: 0xff8c24,
  },
  night: {
    bg: 0x0b1220,
    fog: 0x0b1220,
    groundFill: "#1a2233",
    parkFill: "#162624",
    waterFill: "#0e2542",
    quayStroke: "#2b3d59",
    borderStroke: "rgba(125, 145, 180, 0.22)",
    blueprintFill: "rgba(110, 130, 165, 0.16)",
    streetFill: "#ff8822",
    streetFresh: "#ffe380",
    plinthSide: 0x131a29,
    waterColor: 0x183d66,
    waterEmissive: 0x07182b,
    waterOpacity: 0.48,
    floorColor: 0x080e1a,
    roofColor: 0x1d2638,
    treeColor: 0x244234,
    ambientSky: 0x2f436b,
    ambientGround: 0x141824,
    ambientIntensity: 0.55,
    sunColor: 0x8fb4e8,
    sunIntensity: 0.8,
    fillColor: 0xff9b42,
    fillIntensity: 0.35,
    beaconColor: 0xffd166,
  },
};

const SPEEDS = [1, 2, 4] as const;
const TEX_SCALE = 2;
const PLAY_MS = { each: 75, min: 7000, max: 32000 };
const MONUMENT_RISE_FINDS = 3.5;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const easeOutBack = (t: number) => {
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

function multiPolygonToShapes(mp: MultiPolygon, cx: number, cy: number): THREE.Shape[] {
  const shapes: THREE.Shape[] = [];
  for (const [outer, ...holes] of mp) {
    if (outer.length < 3) continue;
    const shape = new THREE.Shape();
    outer.forEach(([x, y], i) => {
      const sx = x - cx;
      const sy = -(y - cy);
      if (i === 0) shape.moveTo(sx, sy);
      else shape.lineTo(sx, sy);
    });
    for (const hole of holes) {
      if (hole.length < 3) continue;
      const path = new THREE.Path();
      hole.forEach(([x, y], i) => {
        const sx = x - cx;
        const sy = -(y - cy);
        if (i === 0) path.moveTo(sx, sy);
        else path.lineTo(sx, sy);
      });
      shape.holes.push(path);
    }
    shapes.push(shape);
  }
  return shapes;
}

function drawMultiPolygon(ctx: CanvasRenderingContext2D, mp: MultiPolygon): void {
  ctx.beginPath();
  for (const poly of mp) {
    for (const ring of poly) {
      ring.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
    }
  }
}

/** Rasterizes Paris land, water and all street footprints onto an offscreen canvas for O(1) lot queries. */
function buildLandMask(map: GameMap, streets: Streets) {
  const w = map.width;
  const h = map.height;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.clearRect(0, 0, w, h);

  // R = land, G = water, B = street (slightly dilated so buildings stand neatly behind the curb).
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = "#ff0000";
  drawMultiPolygon(ctx, map.land);
  ctx.fill("evenodd");

  if (map.water?.length) {
    ctx.fillStyle = "#00ff00";
    drawMultiPolygon(ctx, map.water);
    ctx.fill("evenodd");
  }

  ctx.fillStyle = "#0000ff";
  ctx.strokeStyle = "#0000ff";
  ctx.lineWidth = 1.6;
  ctx.lineJoin = "round";
  const all = new Path2D(streets.data.unnamed + streets.data.voies.map((v) => v.d).join(""));
  ctx.fill(all);
  ctx.stroke(all);

  const data = ctx.getImageData(0, 0, w, h).data;
  return (x: number, y: number) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= w || iy < 0 || iy >= h) return { land: false, water: false, street: false };
    const off = (iy * w + ix) * 4;
    return { land: data[off] > 80, water: data[off + 1] > 80, street: data[off + 2] > 80 };
  };
}

/** Procedural limestone facade textures: subtle cornices & windows by day, warm glowing windows by night. */
function createFacadeTextures(): { dayMap: THREE.CanvasTexture; nightMap: THREE.CanvasTexture; nightEmissive: THREE.CanvasTexture } {
  const make = (mode: "day" | "night" | "emissive") => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 128;
    const ctx = c.getContext("2d")!;
    if (mode === "day") {
      ctx.fillStyle = "#f4ede0";
      ctx.fillRect(0, 0, 64, 128);
      // Horizontal Haussmannian cornice bands.
      ctx.fillStyle = "#e3d9c5";
      ctx.fillRect(0, 18, 64, 3);
      ctx.fillRect(0, 96, 64, 3);
      // Subtle recessed French windows.
      ctx.fillStyle = "#b8b0a2";
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 4; col++) {
          ctx.fillRect(5 + col * 15, 26 + row * 14, 8, 9);
        }
      }
      // Ground-floor shopfront shadow.
      ctx.fillStyle = "#cfc5b4";
      ctx.fillRect(0, 104, 64, 24);
    } else if (mode === "night") {
      ctx.fillStyle = "#263042";
      ctx.fillRect(0, 0, 64, 128);
      ctx.fillStyle = "#1c2433";
      ctx.fillRect(0, 18, 64, 3);
      ctx.fillRect(0, 96, 64, 3);
    } else {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, 64, 128);
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 4; col++) {
          const lit = ((row * 7 + col * 13) % 5) < 3;
          if (!lit) continue;
          ctx.fillStyle = (row + col) % 3 === 0 ? "#ffcf75" : "#ffaa44";
          ctx.fillRect(6 + col * 15, 27 + row * 14, 6, 7);
        }
      }
      // Warm street-level bistro / café glow.
      ctx.fillStyle = "#ff9933";
      for (let col = 0; col < 4; col++) {
        if (col % 2 === 0) ctx.fillRect(5 + col * 15, 108, 10, 11);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  };
  return { dayMap: make("day"), nightMap: make("night"), nightEmissive: make("emissive") };
}

interface ArrivalPulse {
  ring: THREE.Mesh;
  beam: THREE.Mesh;
  age: number;
  maxRadius: number;
}

/** Fullscreen interactive 3D replay overlay reconstructing Paris in find order. */
export class Paris3DReplay {
  readonly element: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly resizeObserver: ResizeObserver;
  private readonly keyHandler: (e: KeyboardEvent) => void;

  private readonly plan: CityPlan;
  private readonly streetPaths: Path2D[];
  private readonly groundCanvas: HTMLCanvasElement;
  private readonly groundCtx: CanvasRenderingContext2D;
  private readonly groundTexture: THREE.CanvasTexture;
  private readonly baseCanvases: Record<Theme, HTMLCanvasElement>;

  private readonly plinthSideMat: THREE.MeshStandardMaterial;
  private readonly waterMat: THREE.MeshStandardMaterial;
  private readonly floorMat: THREE.MeshStandardMaterial;
  private readonly wallMat: THREE.MeshStandardMaterial;
  private readonly roofMat: THREE.MeshStandardMaterial;
  private readonly treeMat: THREE.MeshStandardMaterial;
  private readonly facadeTextures: ReturnType<typeof createFacadeTextures>;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;

  private readonly wallMesh: THREE.InstancedMesh;
  private readonly roofMesh: THREE.InstancedMesh;
  private readonly treeMesh: THREE.InstancedMesh;
  private readonly buildingProgress: Float32Array;
  private readonly treeProgress: Float32Array;
  private readonly monuments: MonumentVisual[];
  private readonly unlockedToasts = new Set<string>();
  private readonly pulses: ArrivalPulse[] = [];

  private readonly statsEl: HTMLElement;
  private readonly currentEl: HTMLElement;
  private readonly monumentBadgeEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly speedBtn: HTMLButtonElement;
  private readonly themeBtn: HTMLButtonElement;
  private readonly orbitBtn: HTMLButtonElement;
  private readonly scrubber: HTMLInputElement;

  private theme: Theme = "day";
  private playing = true;
  private autoOrbit = true;
  private speedIdx = 0;
  private progress = 0;
  private paintedCount = 0;
  private lastAnchorIdx = -1;
  private lastFrame = 0;
  private frameId = 0;
  private toastTimer = 0;
  private disposed = false;

  private readonly durationSec: number;
  private readonly riseSpan: number;

  constructor(
    private readonly streets: Streets,
    private readonly map: GameMap,
    private readonly found: StreetGroup[],
    host: HTMLElement,
    private readonly onClose: () => void,
  ) {
    const cx = map.width / 2;
    const cy = map.height / 2;
    this.durationSec = Math.min(PLAY_MS.max, Math.max(PLAY_MS.min, found.length * PLAY_MS.each)) / 1000;
    this.riseSpan = Math.max(1.8, Math.min(18, found.length * 0.04));

    const mask = buildLandMask(map, streets);
    this.plan = planCity(found, map.width, map.height, mask);
    this.streetPaths = found.map((g) => new Path2D(g.voies.map((v) => v.d).join("")));

    // DOM overlay + HUD.
    const canvasHost = h("div", { class: "replay3d-canvas" });
    this.statsEl = h("p", { class: "replay3d-stats" });
    this.currentEl = h("p", { class: "replay3d-current" }, " ");
    this.toastEl = h("div", { class: "replay3d-toast", role: "status" });
    this.monumentBadgeEl = h("span", { class: "replay3d-monuments" });

    this.themeBtn = button(tr("🌙 Night", "🌙 Nuit"), () => this.toggleTheme(), "replay3d-btn");
    this.orbitBtn = button(tr("🎥 Orbit", "🎥 Orbite"), () => this.toggleOrbit(), "replay3d-btn active");
    const resetBtn = button("⤢", () => this.resetCamera(), "replay3d-btn");
    resetBtn.title = tr("Reset camera", "Recentrer la caméra");
    const closeBtn = button("✕", () => this.close(), "replay3d-btn replay3d-close");
    closeBtn.title = tr("Close (Esc)", "Fermer (Échap)");

    this.playBtn = button("⏸", () => this.togglePlay(), "replay3d-btn replay3d-play");
    this.playBtn.title = tr("Play / Pause (Space)", "Lecture / Pause (Espace)");
    this.speedBtn = button("1×", () => this.cycleSpeed(), "replay3d-btn");
    this.speedBtn.title = tr("Replay speed", "Vitesse du replay");
    this.scrubber = h("input", {
      type: "range",
      class: "replay3d-scrubber",
      min: "0",
      max: String(found.length),
      step: "0.25",
      value: "0",
      "aria-label": tr("Replay timeline", "Chronologie du replay"),
    }) as HTMLInputElement;
    this.scrubber.addEventListener("input", () => {
      this.playing = false;
      this.playBtn.textContent = "▶";
      this.progress = Number(this.scrubber.value);
      this.unlockedToasts.clear();
      this.syncScene(0);
    });

    this.element = h(
      "div",
      { class: "replay3d", role: "dialog", "aria-label": tr("3D Paris replay", "Replay 3D de Paris") },
      canvasHost,
      h(
        "div",
        { class: "replay3d-hud replay3d-top-left" },
        h("strong", { class: "replay3d-title" }, tr("Paris in 3D", "Paris en 3D")),
        this.statsEl,
        this.currentEl,
      ),
      this.toastEl,
      h("div", { class: "replay3d-hud replay3d-top-right" }, this.themeBtn, this.orbitBtn, resetBtn, closeBtn),
      h(
        "div",
        { class: "replay3d-hud replay3d-bottom" },
        this.playBtn,
        this.scrubber,
        this.speedBtn,
        this.monumentBadgeEl,
      ),
      h("p", { class: "replay3d-hint" }, tr("Drag to orbit · Scroll to zoom · Right-drag to pan", "Glisser pour tourner · Molette pour zoomer · Clic droit pour déplacer")),
    );
    host.append(this.element);

    // Three.js scene, renderer & camera.
    this.scene = new THREE.Scene();
    const initial = THEMES.day;
    this.scene.background = new THREE.Color(initial.bg);
    this.scene.fog = new THREE.FogExp2(initial.fog, 0.00072);

    this.camera = new THREE.PerspectiveCamera(40, Math.max(1, canvasHost.clientWidth) / Math.max(1, canvasHost.clientHeight), 1, 3500);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setSize(Math.max(1, canvasHost.clientWidth), Math.max(1, canvasHost.clientHeight));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    canvasHost.append(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.14;
    this.controls.minDistance = 85;
    this.controls.maxDistance = 1150;
    this.controls.addEventListener("start", () => {
      // User grabbed the camera: yield auto-orbit cleanly.
      if (this.autoOrbit) this.setAutoOrbit(false);
    });
    this.resetCamera();

    // Lighting.
    this.hemiLight = new THREE.HemisphereLight(initial.ambientSky, initial.ambientGround, initial.ambientIntensity);
    this.sunLight = new THREE.DirectionalLight(initial.sunColor, initial.sunIntensity);
    this.sunLight.position.set(320, 440, 260);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.left = -560;
    this.sunLight.shadow.camera.right = 560;
    this.sunLight.shadow.camera.top = 360;
    this.sunLight.shadow.camera.bottom = -360;
    this.sunLight.shadow.camera.near = 100;
    this.sunLight.shadow.camera.far = 1200;
    this.sunLight.shadow.bias = -0.0005;
    this.fillLight = new THREE.DirectionalLight(initial.fillColor, initial.fillIntensity);
    this.fillLight.position.set(-280, 180, -240);
    this.scene.add(this.hemiLight, this.sunLight, this.fillLight);

    // Subtle studio floor catching the Paris plinth's floating shadow.
    this.floorMat = new THREE.MeshStandardMaterial({ color: initial.floorColor, roughness: 0.95, metalness: 0.0 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -13.5;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Pre-rendered base ground canvases for both themes + live progressive canvas texture.
    this.baseCanvases = {
      day: this.renderBaseCanvas(THEMES.day),
      night: this.renderBaseCanvas(THEMES.night),
    };
    this.groundCanvas = document.createElement("canvas");
    this.groundCanvas.width = map.width * TEX_SCALE;
    this.groundCanvas.height = map.height * TEX_SCALE;
    this.groundCtx = this.groundCanvas.getContext("2d")!;
    this.groundCtx.drawImage(this.baseCanvases.day, 0, 0);
    this.groundTexture = new THREE.CanvasTexture(this.groundCanvas);
    this.groundTexture.colorSpace = THREE.SRGBColorSpace;
    this.groundTexture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    // Extruded limestone Paris plinth, rotated to match topGeo's North-South frame and shifted under Y = 0.
    const landShapes = multiPolygonToShapes(map.land, cx, cy);
    const plinthGeo = new THREE.ExtrudeGeometry(landShapes, {
      depth: 12,
      bevelEnabled: true,
      bevelThickness: 1.0,
      bevelSize: 0.9,
      bevelSegments: 2,
    });
    plinthGeo.rotateX(-Math.PI / 2);
    plinthGeo.translate(0, -13.0, 0);
    this.plinthSideMat = new THREE.MeshStandardMaterial({ color: initial.plinthSide, roughness: 0.85, metalness: 0.03 });
    const plinthMesh = new THREE.Mesh(plinthGeo, this.plinthSideMat);
    plinthMesh.castShadow = true;
    plinthMesh.receiveShadow = true;
    this.scene.add(plinthMesh);

    // Top surface of Paris carrying the crisp 2048×1116 street & park CanvasTexture.
    const topGeo = new THREE.ShapeGeometry(landShapes);
    const pos = topGeo.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const sx = pos.getX(i);
      const sy = pos.getY(i);
      uv[i * 2] = (sx + cx) / map.width;
      uv[i * 2 + 1] = 1 - (-sy + cy) / map.height;
    }
    topGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    topGeo.rotateX(-Math.PI / 2);
    const topMat = new THREE.MeshStandardMaterial({
      map: this.groundTexture,
      roughness: 0.9,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const topMesh = new THREE.Mesh(topGeo, topMat);
    topMesh.position.y = 0.08;
    topMesh.receiveShadow = true;
    this.scene.add(topMesh);

    // Reflective Seine & canals surface.
    const waterShapes = map.water ? multiPolygonToShapes(map.water, cx, cy) : [];
    this.waterMat = new THREE.MeshStandardMaterial({
      color: initial.waterColor,
      emissive: initial.waterEmissive,
      emissiveIntensity: 0.25,
      roughness: 0.14,
      metalness: 0.45,
      transparent: true,
      opacity: initial.waterOpacity,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    if (waterShapes.length) {
      const waterGeo = new THREE.ShapeGeometry(waterShapes);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
      waterMesh.position.y = 0.16;
      waterMesh.receiveShadow = true;
      this.scene.add(waterMesh);
    }

    // Haussmannian buildings (walls + slate Mansard roof caps) via InstancedMesh.
    this.facadeTextures = createFacadeTextures();
    this.wallMat = new THREE.MeshStandardMaterial({
      map: this.facadeTextures.dayMap,
      roughness: 0.78,
      metalness: 0.04,
    });
    this.roofMat = new THREE.MeshStandardMaterial({
      color: initial.roofColor,
      roughness: 0.52,
      metalness: 0.28,
    });
    const bCount = Math.max(1, this.plan.buildings.length);
    this.wallMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.wallMat, bCount);
    this.roofMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.roofMat, bCount);
    this.wallMesh.castShadow = true;
    this.wallMesh.receiveShadow = true;
    this.roofMesh.castShadow = true;
    this.roofMesh.receiveShadow = true;
    this.buildingProgress = new Float32Array(this.plan.buildings.length).fill(-1);
    this.initBuildingColors();
    this.scene.add(this.wallMesh, this.roofMesh);

    // Stylized park trees via InstancedMesh.
    this.treeMat = new THREE.MeshStandardMaterial({ color: initial.treeColor, roughness: 0.85, metalness: 0.0 });
    const tCount = Math.max(1, this.plan.trees.length);
    this.treeMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.65, 1), this.treeMat, tCount);
    this.treeMesh.castShadow = true;
    this.treeMesh.receiveShadow = true;
    this.treeProgress = new Float32Array(this.plan.trees.length).fill(-1);
    this.initTreeColors();
    this.scene.add(this.treeMesh);

    // Procedural Parisian monuments.
    this.monuments = createMonuments(PARIS_MONUMENTS, map.width, map.height);
    for (const m of this.monuments) this.scene.add(m.group, m.halo);

    // Resize & keyboard listeners.
    this.resizeObserver = new ResizeObserver(() => {
      const w = Math.max(1, canvasHost.clientWidth);
      const ht = Math.max(1, canvasHost.clientHeight);
      this.camera.aspect = w / ht;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, ht);
    });
    this.resizeObserver.observe(canvasHost);

    this.keyHandler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        this.close();
      } else if (e.code === "Space" && e.target !== this.scrubber) {
        e.preventDefault();
        this.togglePlay();
      }
    };
    window.addEventListener("keydown", this.keyHandler);

    this.syncScene(0);
    this.lastFrame = performance.now();
    this.frameId = requestAnimationFrame((now) => this.tick(now));
  }

  private renderBaseCanvas(pal: ThemePalette): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = this.map.width * TEX_SCALE;
    c.height = this.map.height * TEX_SCALE;
    const ctx = c.getContext("2d")!;
    ctx.scale(TEX_SCALE, TEX_SCALE);

    // Base Parisian limestone colour.
    ctx.fillStyle = pal.groundFill;
    ctx.fillRect(0, 0, this.map.width, this.map.height);

    // Soft sage parks & the two Bois.
    ctx.fillStyle = pal.parkFill;
    ctx.fillRect(0, 0, 168, this.map.height);
    ctx.fillRect(772, 0, this.map.width - 772, this.map.height);
    for (const p of PARIS_PARKS) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle arrondissement boundaries.
    ctx.strokeStyle = pal.borderStroke;
    ctx.lineWidth = 0.7;
    ctx.setLineDash([3, 3]);
    for (const r of this.map.regions) {
      drawMultiPolygon(ctx, r.geometry);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Faint blueprint of the entire Parisian street network waiting to be unlocked.
    ctx.fillStyle = pal.blueprintFill;
    ctx.fill(new Path2D(this.streets.data.unnamed + this.streets.data.voies.map((v) => v.d).join("")));

    // Seine & canals with crisp stone quays (bridges painted later shine across the water).
    if (this.map.water?.length) {
      drawMultiPolygon(ctx, this.map.water);
      ctx.fillStyle = pal.waterFill;
      ctx.fill("evenodd");
      ctx.strokeStyle = pal.quayStroke;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
    return c;
  }

  private initBuildingColors(): void {
    const c = new THREE.Color();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    if (this.plan.buildings.length === 0) {
      this.wallMesh.setMatrixAt(0, zero);
      this.roofMesh.setMatrixAt(0, zero);
    }
    for (let i = 0; i < this.plan.buildings.length; i++) {
      const b = this.plan.buildings[i];
      // Subtle limestone & zinc variation per block.
      const shade = 0.9 + b.tone * 0.14;
      c.setRGB(shade, shade * 0.99, shade * 0.96);
      this.wallMesh.setColorAt(i, c);
      const rShade = 0.85 + b.tone * 0.25;
      c.setRGB(rShade, rShade, rShade * 1.04);
      this.roofMesh.setColorAt(i, c);
      this.wallMesh.setMatrixAt(i, zero);
      this.roofMesh.setMatrixAt(i, zero);
    }
    this.wallMesh.instanceMatrix.needsUpdate = true;
    this.roofMesh.instanceMatrix.needsUpdate = true;
    if (this.wallMesh.instanceColor) this.wallMesh.instanceColor.needsUpdate = true;
    if (this.roofMesh.instanceColor) this.roofMesh.instanceColor.needsUpdate = true;
  }

  private initTreeColors(): void {
    const c = new THREE.Color();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    if (this.plan.trees.length === 0) this.treeMesh.setMatrixAt(0, zero);
    for (let i = 0; i < this.plan.trees.length; i++) {
      const t = this.plan.trees[i];
      const shade = 0.82 + t.tone * 0.34;
      c.setRGB(shade * 0.95, shade, shade * 0.88);
      this.treeMesh.setColorAt(i, c);
      this.treeMesh.setMatrixAt(i, zero);
    }
    this.treeMesh.instanceMatrix.needsUpdate = true;
    if (this.treeMesh.instanceColor) this.treeMesh.instanceColor.needsUpdate = true;
  }

  private resetCamera(): void {
    // Classic 3/4 establishing view looking North-Northeast over central Paris & the Seine.
    this.camera.position.set(-140, 315, 420);
    this.controls.target.set(-10, 0, -5);
    this.controls.update();
  }

  private togglePlay(): void {
    if (this.progress >= this.found.length) {
      this.progress = 0;
      this.lastAnchorIdx = -1;
      this.unlockedToasts.clear();
    }
    this.playing = !this.playing;
    this.playBtn.textContent = this.playing ? "⏸" : "▶";
  }

  private cycleSpeed(): void {
    this.speedIdx = (this.speedIdx + 1) % SPEEDS.length;
    this.speedBtn.textContent = `${SPEEDS[this.speedIdx]}×`;
  }

  private setAutoOrbit(on: boolean): void {
    this.autoOrbit = on;
    this.orbitBtn.classList.toggle("active", on);
  }

  private toggleOrbit(): void {
    this.setAutoOrbit(!this.autoOrbit);
  }

  private toggleTheme(): void {
    this.theme = this.theme === "day" ? "night" : "day";
    const pal = THEMES[this.theme];
    const isNight = this.theme === "night";
    this.element.classList.toggle("night", isNight);
    this.themeBtn.textContent = isNight ? tr("☀️ Day", "☀️ Jour") : tr("🌙 Night", "🌙 Nuit");

    this.scene.background = new THREE.Color(pal.bg);
    this.scene.fog = new THREE.FogExp2(pal.fog, isNight ? 0.00085 : 0.00072);
    this.plinthSideMat.color.setHex(pal.plinthSide);
    this.waterMat.color.setHex(pal.waterColor);
    this.waterMat.emissive.setHex(pal.waterEmissive);
    this.waterMat.opacity = pal.waterOpacity;
    this.floorMat.color.setHex(pal.floorColor);
    this.roofMat.color.setHex(pal.roofColor);
    this.treeMat.color.setHex(pal.treeColor);

    this.wallMat.map = isNight ? this.facadeTextures.nightMap : this.facadeTextures.dayMap;
    this.wallMat.emissive = new THREE.Color(isNight ? 0xffffff : 0x000000);
    this.wallMat.emissiveMap = isNight ? this.facadeTextures.nightEmissive : null;
    this.wallMat.emissiveIntensity = isNight ? 0.95 : 0;
    this.wallMat.needsUpdate = true;

    this.hemiLight.color.setHex(pal.ambientSky);
    this.hemiLight.groundColor.setHex(pal.ambientGround);
    this.hemiLight.intensity = pal.ambientIntensity;
    this.sunLight.color.setHex(pal.sunColor);
    this.sunLight.intensity = pal.sunIntensity;
    this.fillLight.color.setHex(pal.fillColor);
    this.fillLight.intensity = pal.fillIntensity;

    for (const m of this.monuments) {
      for (const mat of m.glowMaterials) {
        mat.emissive = new THREE.Color(isNight ? (m.spec.id === "eiffel" ? 0xffb347 : 0xffcc70) : 0x000000);
        mat.emissiveIntensity = isNight ? (m.spec.id === "eiffel" ? 0.55 : 0.28) : 0;
      }
      if (m.beacon) m.beacon.visible = isNight && m.group.visible;
    }

    // Repaint ground canvas cleanly for the new theme.
    this.paintedCount = -1;
    this.paintStreets(Math.floor(this.progress));
  }

  private paintStreets(count: number): void {
    const pal = THEMES[this.theme];
    const clamped = Math.max(0, Math.min(this.found.length, count));
    if (clamped === this.paintedCount) return;

    const ctx = this.groundCtx;
    ctx.save();
    ctx.scale(TEX_SCALE, TEX_SCALE);

    // Full redraw if scrubbing backwards, theme switched, or first draw; incremental otherwise.
    let start = this.paintedCount;
    if (start < 0 || clamped < start) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.baseCanvases[this.theme], 0, 0);
      ctx.restore();
      start = 0;
    }

    // Settle previously highlighted "fresh" streets into the main street colour.
    const freshTail = 5;
    const settleFrom = Math.max(0, start - freshTail);
    const settleTo = Math.max(0, clamped - freshTail);
    ctx.fillStyle = pal.streetFill;
    ctx.strokeStyle = pal.streetFill;
    ctx.lineWidth = this.theme === "night" ? 1.15 : 0.8;
    ctx.lineJoin = "round";
    for (let i = settleFrom; i < settleTo; i++) {
      ctx.fill(this.streetPaths[i]);
      ctx.stroke(this.streetPaths[i]);
    }

    // Draw the newest few finds brighter so the leading edge glows across Paris.
    const leadFrom = Math.max(0, clamped - freshTail);
    for (let i = leadFrom; i < clamped; i++) {
      const isNewest = i >= clamped - 2;
      ctx.fillStyle = isNewest ? pal.streetFresh : pal.streetFill;
      ctx.strokeStyle = isNewest ? pal.streetFresh : pal.streetFill;
      ctx.lineWidth = isNewest ? 1.8 : 1.0;
      ctx.fill(this.streetPaths[i]);
      ctx.stroke(this.streetPaths[i]);
    }
    ctx.restore();
    this.paintedCount = clamped;
    this.groundTexture.needsUpdate = true;
  }

  private spawnPulse(idx: number): void {
    const anchor = this.plan.anchors[idx];
    if (!anchor) return;
    const color = THEMES[this.theme].beaconColor;
    const ringGeo = new THREE.RingGeometry(0.7, 1.0, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(anchor.x, 0.45, anchor.z);

    const beamGeo = new THREE.CylinderGeometry(0.25, 0.7, 22, 8, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(anchor.x, 11, anchor.z);

    this.scene.add(ring, beam);
    this.pulses.push({ ring, beam, age: 0, maxRadius: Math.max(7, anchor.radius * 1.4) });
    // Cap simultaneous pulses during fast-forward so the scene stays crisp.
    while (this.pulses.length > 8) {
      const old = this.pulses.shift()!;
      this.removePulse(old);
    }
  }

  private removePulse(p: ArrivalPulse): void {
    this.scene.remove(p.ring, p.beam);
    p.ring.geometry.dispose();
    (p.ring.material as THREE.Material).dispose();
    p.beam.geometry.dispose();
    (p.beam.material as THREE.Material).dispose();
  }

  private showMonumentToast(name: string): void {
    this.toastEl.textContent = `✨ ${name}`;
    this.toastEl.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove("show"), 2200);
  }

  private syncScene(dt: number): void {
    const shownCount = Math.min(this.found.length, Math.floor(this.progress));
    this.paintStreets(shownCount);

    // Spawn an arrival light pulse on newly reached streets during forward playback.
    if (this.playing && shownCount > 0 && shownCount - 1 > this.lastAnchorIdx) {
      this.spawnPulse(shownCount - 1);
      this.lastAnchorIdx = shownCount - 1;
    } else if (shownCount - 1 < this.lastAnchorIdx) {
      this.lastAnchorIdx = shownCount - 1;
    }

    // Update Haussmannian buildings whose rise progress changed.
    const dummy = new THREE.Object3D();
    let wallsDirty = false;
    for (let i = 0; i < this.plan.buildings.length; i++) {
      const b = this.plan.buildings[i];
      const u = Math.max(0, Math.min(1, (this.progress - b.findIndex) / this.riseSpan));
      if (Math.abs(u - this.buildingProgress[i]) < 0.002) continue;
      this.buildingProgress[i] = u;
      wallsDirty = true;
      if (u <= 0) {
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        this.wallMesh.setMatrixAt(i, dummy.matrix);
        this.roofMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const ease = easeOutBack(u);
      const wallH = Math.max(0.05, b.h * 0.82 * ease);
      const roofH = Math.max(0.05, b.h * 0.2 * ease);
      dummy.position.set(b.x, wallH / 2, b.z);
      dummy.rotation.set(0, b.angle, 0);
      dummy.scale.set(b.w, wallH, b.d);
      dummy.updateMatrix();
      this.wallMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(b.x, wallH + roofH / 2, b.z);
      dummy.scale.set(b.w * 0.92, roofH, b.d * 0.92);
      dummy.updateMatrix();
      this.roofMesh.setMatrixAt(i, dummy.matrix);
    }
    if (wallsDirty) {
      this.wallMesh.instanceMatrix.needsUpdate = true;
      this.roofMesh.instanceMatrix.needsUpdate = true;
    }

    // Update stylized park trees.
    let treesDirty = false;
    for (let i = 0; i < this.plan.trees.length; i++) {
      const t: BuildingLot = this.plan.trees[i];
      const u = Math.max(0, Math.min(1, (this.progress - t.findIndex) / this.riseSpan));
      if (Math.abs(u - this.treeProgress[i]) < 0.002) continue;
      this.treeProgress[i] = u;
      treesDirty = true;
      if (u <= 0) {
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        this.treeMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const s = easeOutBack(u);
      dummy.position.set(t.x, t.h * 0.45 * s, t.z);
      dummy.rotation.set(0, t.angle, 0);
      dummy.scale.set(t.w * s, t.h * 0.55 * s, t.d * s);
      dummy.updateMatrix();
      this.treeMesh.setMatrixAt(i, dummy.matrix);
    }
    if (treesDirty) this.treeMesh.instanceMatrix.needsUpdate = true;

    // Update the 12 Paris monuments & their unlock halos.
    let unlockedCount = 0;
    for (const m of this.monuments) {
      const at = this.plan.monumentUnlocks.get(m.spec.id);
      if (at === undefined || this.progress < at) {
        m.group.visible = false;
        m.halo.visible = false;
        if (m.beacon) m.beacon.visible = false;
        continue;
      }
      unlockedCount++;
      const u = Math.min(1, (this.progress - at) / MONUMENT_RISE_FINDS);
      const scaleY = Math.max(0.01, easeOutBack(u));
      m.group.visible = true;
      m.group.scale.set(1, scaleY, 1);
      if (m.beacon) {
        m.beacon.visible = this.theme === "night" && u > 0.7;
        m.beacon.rotation.y += dt * 0.55;
      }
      if (u < 1) {
        m.halo.visible = true;
        const spread = 0.8 + easeOutCubic(u) * 1.9;
        m.halo.scale.set(spread, 1, spread);
        (m.halo.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.75;
      } else {
        m.halo.visible = false;
      }
      if (this.playing && !this.unlockedToasts.has(m.spec.id)) {
        this.unlockedToasts.add(m.spec.id);
        this.showMonumentToast(tr(m.spec.en, m.spec.fr));
      }
    }

    // Update active arrival light pulses.
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      p.age += dt;
      const t = p.age / 0.85;
      if (t >= 1) {
        this.removePulse(p);
        this.pulses.splice(i, 1);
        continue;
      }
      const r = 1 + easeOutCubic(t) * p.maxRadius;
      p.ring.scale.set(r, 1, r);
      (p.ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      p.beam.scale.set(1 - t * 0.6, 1 - t * 0.4, 1 - t * 0.6);
      (p.beam.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.5;
    }

    // Update HUD counters.
    const active = this.found.slice(0, shownCount);
    const p = this.streets.progress(active);
    const share = p.m2 / this.streets.totalM2;
    this.statsEl.textContent = `${num(shownCount)} / ${num(this.found.length)} ${tr("names", "noms")} · ${pct(share, share < 0.1 ? 2 : 1)} · ${formatKm(p.metres / 1000)}`;
    const latest = shownCount > 0 ? this.found[shownCount - 1] : null;
    this.currentEl.textContent = latest ? capital(latest.voies[0]?.n ?? latest.name) : " ";
    const totalReachable = this.plan.monumentUnlocks.size;
    this.monumentBadgeEl.textContent = `🏛️ ${unlockedCount} / ${Math.max(totalReachable, PARIS_MONUMENTS.length)}`;
    this.monumentBadgeEl.title = tr("Paris landmarks unlocked along your streets", "Monuments de Paris débloqués par tes rues");
    if (document.activeElement !== this.scrubber) this.scrubber.value = this.progress.toFixed(2);
  }

  private tick(now: number): void {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;

    if (this.playing) {
      const rate = (this.found.length / this.durationSec) * SPEEDS[this.speedIdx];
      this.progress = Math.min(this.found.length, this.progress + rate * dt);
      if (this.progress >= this.found.length) {
        this.playing = false;
        this.playBtn.textContent = "▶";
      }
    }

    if (this.autoOrbit) {
      // Gentle cinematic turntable drift around Paris.
      const offset = this.camera.position.clone().sub(this.controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.11);
      this.camera.position.copy(this.controls.target).add(offset);
    }

    // Subtle shimmer on the Seine.
    this.waterMat.emissiveIntensity = (this.theme === "night" ? 0.35 : 0.2) + Math.sin(now * 0.0018) * 0.06;

    this.syncScene(dt);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.frameId = requestAnimationFrame((t) => this.tick(t));
  }

  private close(): void {
    this.destroy();
    this.onClose();
  }

  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.toastTimer);
    window.removeEventListener("keydown", this.keyHandler);
    this.resizeObserver.disconnect();
    this.controls.dispose();

    for (const p of this.pulses) this.removePulse(p);
    this.pulses.length = 0;

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      }
    });
    this.groundTexture.dispose();
    this.facadeTextures.dayMap.dispose();
    this.facadeTextures.nightMap.dispose();
    this.facadeTextures.nightEmissive.dispose();
    this.renderer.dispose();
    this.element.remove();
  }
}

/** Convenience test/debug helper exposed for automated checks. */
export { isPark };

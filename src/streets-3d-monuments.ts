// Procedural 3D miniature landmarks of Paris for the architectural diorama replay.
import * as THREE from "three";
import type { MonumentId, MonumentSpec } from "./streets-3d-city.ts";

export interface MonumentVisual {
  spec: MonumentSpec;
  group: THREE.Group;
  /** Optional night-only rotating beacon (Eiffel Tower summit searchlight). */
  beacon?: THREE.Object3D;
  /** Materials whose emissive glow intensifies in night mode. */
  glowMaterials: THREE.MeshStandardMaterial[];
  /** Ring pulse on the ground when the monument unlocks. */
  halo: THREE.Mesh;
}

interface Palette {
  limestone: THREE.MeshStandardMaterial;
  whiteStone: THREE.MeshStandardMaterial;
  zincRoof: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  verdigris: THREE.MeshStandardMaterial;
  darkGlass: THREE.MeshStandardMaterial;
  crystalGlass: THREE.MeshStandardMaterial;
  bronze: THREE.MeshStandardMaterial;
  pinkGranite: THREE.MeshStandardMaterial;
}

function makePalette(): Palette {
  const std = (color: number, roughness: number, metalness = 0.05) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  return {
    limestone: std(0xf2ead9, 0.78, 0.04),
    whiteStone: std(0xfaf7f0, 0.7, 0.05),
    zincRoof: std(0x526375, 0.58, 0.25),
    iron: std(0x6e594a, 0.55, 0.55),
    gold: std(0xf0b83a, 0.28, 0.82),
    verdigris: std(0x5a9e8c, 0.45, 0.35),
    darkGlass: std(0x2a3545, 0.22, 0.65),
    crystalGlass: new THREE.MeshStandardMaterial({
      color: 0xdcf0ff,
      roughness: 0.12,
      metalness: 0.35,
      transparent: true,
      opacity: 0.78,
    }),
    bronze: std(0x5c6958, 0.42, 0.6),
    pinkGranite: std(0xd9a796, 0.62, 0.08),
  };
}

function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function buildEiffel(p: Palette, glow: THREE.MeshStandardMaterial[]): { root: THREE.Group; beacon: THREE.Object3D } {
  const root = new THREE.Group();
  const iron = p.iron.clone();
  glow.push(iron);
  // 4 sweeping inclined legs meeting at 1st and 2nd platforms.
  const corners: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (const [sx, sz] of corners) {
    const legLow = add(root, new THREE.CylinderGeometry(0.55, 1.05, 8.2, 4), iron, sx * 2.85, 3.8, sz * 2.85);
    legLow.rotation.set(sz * 0.29, Math.PI / 4, -sx * 0.29);
    const legMid = add(root, new THREE.CylinderGeometry(0.38, 0.58, 7.6, 4), iron, sx * 1.35, 10.6, sz * 1.35);
    legMid.rotation.set(sz * 0.16, Math.PI / 4, -sx * 0.16);
  }
  // Base plinth and 1st / 2nd platforms.
  add(root, new THREE.BoxGeometry(7.2, 0.55, 7.2), p.limestone, 0, 0.27, 0);
  add(root, new THREE.BoxGeometry(4.7, 0.8, 4.7), iron, 0, 7.4, 0);
  add(root, new THREE.BoxGeometry(2.9, 0.7, 2.9), iron, 0, 14.2, 0);
  // Tapered upper lattice tower, summit platform and spire.
  const shaft = add(root, new THREE.CylinderGeometry(0.52, 1.4, 15.5, 4), iron, 0, 22.1, 0);
  shaft.rotation.y = Math.PI / 4;
  add(root, new THREE.CylinderGeometry(0.85, 0.85, 0.8, 8), iron, 0, 30.0, 0);
  add(root, new THREE.CylinderGeometry(0.08, 0.3, 5.5, 6), iron, 0, 33.1, 0);

  // Subtle golden summit searchlight beam (visible in night mode).
  const beacon = new THREE.Group();
  beacon.position.set(0, 31.2, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe29a,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const coneGeo = new THREE.ConeGeometry(8.5, 95, 16, 1, true);
  coneGeo.translate(0, -47.5, 0);
  coneGeo.rotateX(Math.PI / 2);
  const beam1 = new THREE.Mesh(coneGeo, beamMat);
  const beam2 = new THREE.Mesh(coneGeo, beamMat);
  beam2.rotation.y = Math.PI;
  beacon.add(beam1, beam2);
  beacon.visible = false;
  root.add(beacon);

  return { root, beacon };
}

function buildTriomphe(p: Palette, glow: THREE.MeshStandardMaterial[]): THREE.Group {
  const root = new THREE.Group();
  const stone = p.limestone.clone();
  glow.push(stone);
  // Circular Étoile plaza base.
  add(root, new THREE.CylinderGeometry(5.6, 5.9, 0.45, 24), stone, 0, 0.22, 0);
  const arch = new THREE.Group();
  // Champs-Élysées / Grande Armée axis.
  arch.rotation.y = -0.44;
  // Two monumental piers framing the central opening.
  add(arch, new THREE.BoxGeometry(2.1, 6.8, 4.0), stone, -2.15, 3.6, 0);
  add(arch, new THREE.BoxGeometry(2.1, 6.8, 4.0), stone, 2.15, 3.6, 0);
  // Upper entablature, cornice and attic.
  add(arch, new THREE.BoxGeometry(6.5, 2.4, 4.1), stone, 0, 8.1, 0);
  add(arch, new THREE.BoxGeometry(7.0, 0.55, 4.5), stone, 0, 9.5, 0);
  add(arch, new THREE.BoxGeometry(6.3, 1.3, 3.9), stone, 0, 10.35, 0);
  root.add(arch);
  return root;
}

function buildNotreDame(p: Palette, glow: THREE.MeshStandardMaterial[]): THREE.Group {
  const root = new THREE.Group();
  const stone = p.limestone.clone();
  glow.push(stone);
  root.rotation.y = -0.35;
  // Twin iconic western towers.
  add(root, new THREE.BoxGeometry(2.1, 11.2, 2.1), stone, -2.2, 5.6, -1.5);
  add(root, new THREE.BoxGeometry(2.1, 11.2, 2.1), stone, -2.2, 5.6, 1.5);
  // Central facade & rose window disc.
  add(root, new THREE.BoxGeometry(1.9, 8.2, 2.4), stone, -2.2, 4.1, 0);
  const rose = add(root, new THREE.CylinderGeometry(0.85, 0.85, 0.25, 16), p.gold, -3.2, 5.6, 0);
  rose.rotation.z = Math.PI / 2;
  // Nave, transept and pitched lead roof.
  add(root, new THREE.BoxGeometry(7.4, 6.6, 4.2), stone, 2.2, 3.3, 0);
  add(root, new THREE.BoxGeometry(2.2, 6.8, 6.6), stone, 2.2, 3.4, 0);
  const roof = add(root, new THREE.CylinderGeometry(0.15, 2.6, 7.6, 4), p.zincRoof, 2.2, 7.5, 0);
  roof.rotation.set(0, Math.PI / 4, Math.PI / 2);
  roof.scale.set(0.65, 1, 1.15);
  // Slender Gothic flèche spire.
  add(root, new THREE.ConeGeometry(0.45, 9.5, 6), p.zincRoof, 2.2, 13.0, 0);
  return root;
}

function buildSacreCoeur(p: Palette, glow: THREE.MeshStandardMaterial[]): THREE.Group {
  const root = new THREE.Group();
  const white = p.whiteStone.clone();
  glow.push(white);
  // Stepped Butte Montmartre limestone terraces.
  add(root, new THREE.CylinderGeometry(7.5, 9.2, 1.8, 12), p.limestone, 0, 0.9, 0);
  add(root, new THREE.CylinderGeometry(5.8, 7.0, 1.8, 12), p.limestone, 0, 2.7, 0);
  add(root, new THREE.CylinderGeometry(4.5, 5.4, 1.2, 12), white, 0, 4.2, 0);
  // Basilica body.
  add(root, new THREE.BoxGeometry(5.4, 4.8, 6.8), white, 0, 7.2, 0);
  // Tall elongated Romano-Byzantine central dome.
  add(root, new THREE.CylinderGeometry(1.7, 1.85, 3.4, 16), white, 0, 11.2, 0);
  const dome = add(root, new THREE.SphereGeometry(1.75, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), white, 0, 12.8, 0);
  dome.scale.set(1, 2.1, 1);
  add(root, new THREE.CylinderGeometry(0.32, 0.45, 2.1, 10), white, 0, 17.2, 0);
  // Four corner cupolas.
  for (const [cx, cz] of [[-1.9, -1.9], [1.9, -1.9], [-1.9, 1.9], [1.9, 1.9]]) {
    const sub = add(root, new THREE.SphereGeometry(0.85, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), white, cx, 9.6, cz);
    sub.scale.set(1, 1.75, 1);
  }
  // Rear campanile tower.
  add(root, new THREE.BoxGeometry(1.6, 8.6, 1.6), white, 0, 9.2, -3.4);
  const campDome = add(root, new THREE.SphereGeometry(0.78, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), white, 0, 13.5, -3.4);
  campDome.scale.set(1, 1.8, 1);
  return root;
}

function buildLouvre(p: Palette, glow: THREE.MeshStandardMaterial[]): THREE.Group {
  const root = new THREE.Group();
  const crystal = p.crystalGlass.clone();
  glow.push(crystal);
  root.rotation.y = -0.34;
  // U-shaped Palais du Louvre wings framing Cour Napoléon.
  add(root, new THREE.BoxGeometry(11.0, 4.0, 2.0), p.limestone, 0, 2.0, -4.6);
  add(root, new THREE.BoxGeometry(11.0, 1.1, 2.1), p.zincRoof, 0, 4.5, -4.6);
  add(root, new THREE.BoxGeometry(11.0, 4.0, 2.0), p.limestone, 0, 2.0, 4.6);
  add(root, new THREE.BoxGeometry(11.0, 1.1, 2.1), p.zincRoof, 0, 4.5, 4.6);
  add(root, new THREE.BoxGeometry(2.2, 4.4, 11.2), p.limestone, 4.8, 2.2, 0);
  add(root, new THREE.BoxGeometry(2.3, 1.2, 11.3), p.zincRoof, 4.8, 4.9, 0);
  // Central glass Pyramid + crisp golden-steel wireframe edges.
  const pyrGeo = new THREE.ConeGeometry(3.4, 4.8, 4);
  const pyr = add(root, pyrGeo, crystal, -0.8, 2.4, 0);
  pyr.rotation.y = Math.PI / 4;
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(pyrGeo), new THREE.LineBasicMaterial({ color: 0xe6c37a }));
  edges.position.copy(pyr.position);
  edges.rotation.copy(pyr.rotation);
  root.add(edges);
  return root;
}

function buildPantheon(p: Palette, glow: THREE.MeshStandardMaterial[]): THREE.Group {
  const root = new THREE.Group();
  const stone = p.limestone.clone();
  glow.push(stone);
  add(root, new THREE.BoxGeometry(7.2, 4.6, 5.2), stone, 0, 2.3, 0);
  add(root, new THREE.BoxGeometry(5.2, 4.6, 7.2), stone, 0, 2.3, 0);
  add(root, new THREE.CylinderGeometry(2.5, 2.6, 4.0, 20), stone, 0, 6.6, 0);
  const dome = add(root, new THREE.SphereGeometry(2.45, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), p.zincRoof, 0, 8.6, 0);
  dome.scale.set(1, 1.25, 1);
  add(root, new THREE.CylinderGeometry(0.45, 0.55, 2.2, 10), stone, 0, 12.2, 0);
  return root;
}

function buildInvalides(p: Palette, glow: THREE.MeshStandardMaterial[]): THREE.Group {
  const root = new THREE.Group();
  const gold = p.gold.clone();
  glow.push(gold);
  add(root, new THREE.BoxGeometry(8.2, 4.4, 8.2), p.limestone, 0, 2.2, 0);
  add(root, new THREE.CylinderGeometry(2.9, 3.1, 4.2, 20), p.limestone, 0, 6.5, 0);
  const dome = add(root, new THREE.SphereGeometry(2.9, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), gold, 0, 8.6, 0);
  dome.scale.set(1, 1.4, 1);
  add(root, new THREE.CylinderGeometry(0.32, 0.55, 2.6, 10), gold, 0, 13.6, 0);
  add(root, new THREE.ConeGeometry(0.25, 1.8, 8), gold, 0, 15.6, 0);
  return root;
}

function buildMontparnasse(p: Palette, glow: THREE.MeshStandardMaterial[]): THREE.Group {
  const root = new THREE.Group();
  const glass = p.darkGlass.clone();
  glow.push(glass);
  root.rotation.y = 0.25;
  add(root, new THREE.BoxGeometry(3.8, 24.5, 2.2), glass, 0, 12.25, 0);
  add(root, new THREE.BoxGeometry(4.0, 0.6, 2.4), p.zincRoof, 0, 24.6, 0);
  return root;
}

function buildOpera(p: Palette, glow: THREE.MeshStandardMaterial[]): THREE.Group {
  const root = new THREE.Group();
  const domeMat = p.verdigris.clone();
  glow.push(domeMat);
  root.rotation.y = -0.1;
  add(root, new THREE.BoxGeometry(6.8, 5.2, 8.4), p.limestone, 0, 2.6, 0);
  add(root, new THREE.BoxGeometry(5.6, 2.4, 2.4), p.limestone, 0, 6.2, -1.8);
  const dome = add(root, new THREE.SphereGeometry(2.4, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeMat, 0, 5.2, 0.8);
  dome.scale.set(1, 1.15, 1);
  add(root, new THREE.SphereGeometry(0.45, 10, 8), p.gold, 0, 8.2, 0.8);
  return root;
}

function buildPompidou(p: Palette, glow: THREE.MeshStandardMaterial[]): THREE.Group {
  const root = new THREE.Group();
  const white = p.whiteStone.clone();
  glow.push(white);
  root.rotation.y = 0.16;
  add(root, new THREE.BoxGeometry(3.6, 7.6, 7.2), white, 0, 3.8, 0);
  // Signature primary colour structural pipes.
  add(root, new THREE.BoxGeometry(0.55, 7.2, 1.2), new THREE.MeshStandardMaterial({ color: 0x1e6bd6, roughness: 0.4 }), 2.0, 3.8, -2.0);
  add(root, new THREE.BoxGeometry(0.55, 7.2, 1.2), new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.4 }), 2.0, 3.8, 0);
  add(root, new THREE.BoxGeometry(0.55, 7.2, 1.2), new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.4 }), 2.0, 3.8, 2.0);
  return root;
}

function buildConcorde(p: Palette, glow: THREE.MeshStandardMaterial[]): THREE.Group {
  const root = new THREE.Group();
  const gold = p.gold.clone();
  glow.push(gold);
  add(root, new THREE.CylinderGeometry(4.2, 4.5, 0.4, 8), p.limestone, 0, 0.2, 0);
  add(root, new THREE.BoxGeometry(1.6, 2.2, 1.6), p.limestone, 0, 1.4, 0);
  const shaft = add(root, new THREE.CylinderGeometry(0.32, 0.58, 7.4, 4), p.pinkGranite, 0, 6.2, 0);
  shaft.rotation.y = Math.PI / 4;
  const tip = add(root, new THREE.ConeGeometry(0.34, 1.1, 4), gold, 0, 10.45, 0);
  tip.rotation.y = Math.PI / 4;
  return root;
}

function buildBastille(p: Palette, glow: THREE.MeshStandardMaterial[]): THREE.Group {
  const root = new THREE.Group();
  const gold = p.gold.clone();
  glow.push(gold);
  add(root, new THREE.CylinderGeometry(3.8, 4.1, 0.5, 20), p.limestone, 0, 0.25, 0);
  add(root, new THREE.CylinderGeometry(1.5, 1.8, 1.8, 12), p.limestone, 0, 1.4, 0);
  add(root, new THREE.CylinderGeometry(0.45, 0.58, 7.6, 12), p.bronze, 0, 6.1, 0);
  add(root, new THREE.SphereGeometry(0.65, 12, 10), gold, 0, 10.5, 0);
  return root;
}

const BUILDERS: Record<MonumentId, (p: Palette, glow: THREE.MeshStandardMaterial[]) => { root: THREE.Group; beacon?: THREE.Object3D }> = {
  eiffel: buildEiffel,
  triomphe: (p, g) => ({ root: buildTriomphe(p, g) }),
  notredame: (p, g) => ({ root: buildNotreDame(p, g) }),
  sacrecoeur: (p, g) => ({ root: buildSacreCoeur(p, g) }),
  louvre: (p, g) => ({ root: buildLouvre(p, g) }),
  pantheon: (p, g) => ({ root: buildPantheon(p, g) }),
  invalides: (p, g) => ({ root: buildInvalides(p, g) }),
  montparnasse: (p, g) => ({ root: buildMontparnasse(p, g) }),
  opera: (p, g) => ({ root: buildOpera(p, g) }),
  pompidou: (p, g) => ({ root: buildPompidou(p, g) }),
  concorde: (p, g) => ({ root: buildConcorde(p, g) }),
  bastille: (p, g) => ({ root: buildBastille(p, g) }),
};

/** Builds all 12 Paris monument meshes positioned in world space, hidden until unlocked. */
export function createMonuments(specs: readonly MonumentSpec[], width: number, height: number): MonumentVisual[] {
  const palette = makePalette();
  const cx = width / 2;
  const cy = height / 2;
  return specs.map((spec) => {
    const glowMaterials: THREE.MeshStandardMaterial[] = [];
    const { root, beacon } = BUILDERS[spec.id](palette, glowMaterials);
    root.position.set(spec.x - cx, 0, spec.y - cy);
    root.scale.set(1, 0.001, 1);
    root.visible = false;

    // Ground ring halo that expands once when the monument unlocks.
    const haloGeo = new THREE.RingGeometry(spec.clear * 0.65, spec.clear * 0.95, 32);
    haloGeo.rotateX(-Math.PI / 2);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.set(spec.x - cx, 0.35, spec.y - cy);
    halo.visible = false;

    return { spec, group: root, beacon, glowMaterials, halo };
  });
}

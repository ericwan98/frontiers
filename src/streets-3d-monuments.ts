// 11 sculpted architectural hero landmarks perched on Paris's real IGN elevation grid,
// casting and receiving real PBR shadows. All other Parisian buildings (Tour Montparnasse,
// Louvre U-wings, Centre Pompidou, BNF, Front de Seine, Hôtel de Ville, gares...) render
// directly from real IGN BD TOPO V3 footprints & heights with real IGN aerial rooftops.
import * as THREE from "three";
import { type MonumentId, type MonumentSpec, type Paris3DData, terrainY } from "./streets-3d-data.ts";

export interface BuiltMonument {
  spec: MonumentSpec;
  group: THREE.Group;
  /** Real terrain base elevation in world units. */
  baseY: number;
  /** Ground halo ring that expands when the landmark unlocks. */
  ring: THREE.Mesh;
  /** Rotating searchlight beam on the Eiffel Tower. */
  beacon?: THREE.Object3D;
  /** Sparkling champagne lights on the Eiffel Tower. */
  sparkles?: THREE.Points;
  /** Materials whose emissive glow ramps up in Golden Hour, Twilight & Night modes. */
  glowMaterials: THREE.MeshStandardMaterial[];
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  castShadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function createMonuments(
  specs: readonly MonumentSpec[],
  data: Paris3DData,
): Map<MonumentId, BuiltMonument> {
  const cx = data.width / 2;
  const cy = data.height / 2;
  const out = new Map<MonumentId, BuiltMonument>();

  const limestone = new THREE.MeshStandardMaterial({
    color: 0xf1e5ce,
    roughness: 0.68,
    metalness: 0.04,
    emissive: new THREE.Color(0x6b4d28),
    emissiveIntensity: 0.12,
  });
  const warmStone = new THREE.MeshStandardMaterial({
    color: 0xe3cfa9,
    roughness: 0.72,
    metalness: 0.04,
    emissive: new THREE.Color(0x634420),
    emissiveIntensity: 0.12,
  });
  const darkRecess = new THREE.MeshStandardMaterial({
    color: 0x3b352e,
    roughness: 0.85,
    metalness: 0.08,
  });
  const whiteMarble = new THREE.MeshStandardMaterial({
    color: 0xfaf7ef,
    roughness: 0.52,
    metalness: 0.05,
    emissive: new THREE.Color(0x6e593d),
    emissiveIntensity: 0.12,
  });
  const slate = new THREE.MeshStandardMaterial({ color: 0x344254, roughness: 0.42, metalness: 0.34 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x7d6148, roughness: 0.44, metalness: 0.66 });
  const greenIron = new THREE.MeshStandardMaterial({ color: 0x5f8575, roughness: 0.42, metalness: 0.48 });
  const verdigris = new THREE.MeshStandardMaterial({ color: 0x4b9987, roughness: 0.4, metalness: 0.38 });
  const gold = new THREE.MeshStandardMaterial({
    color: 0xffd268,
    roughness: 0.18,
    metalness: 0.92,
    emissive: new THREE.Color(0xffb422),
    emissiveIntensity: 0.25,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: 0xc2e9ff,
    roughness: 0.06,
    metalness: 0.82,
    transparent: true,
    opacity: 0.72,
    emissive: new THREE.Color(0xffb84d),
    emissiveIntensity: 0.25,
  });
  const poolMat = new THREE.MeshStandardMaterial({
    color: 0x3b7699,
    roughness: 0.08,
    metalness: 0.65,
  });

  for (const spec of specs) {
    const group = new THREE.Group();
    const baseY = terrainY(data, spec.x, spec.y);
    group.position.set(spec.x - cx, baseY, spec.y - cy);
    group.scale.setScalar(0.0001);
    group.visible = false;

    const glowMaterials: THREE.MeshStandardMaterial[] = [];
    let beacon: THREE.Object3D | undefined;
    let sparkles: THREE.Points | undefined;

    switch (spec.id) {
      case "eiffel": {
        // Real metric proportion (~330 m * 0.24 = ~78 units tall!) with curved lattice legs, cross-bracing, arches & 3 decks.
        const towerMat = iron.clone();
        towerMat.emissive = new THREE.Color(0xffaa38);
        towerMat.emissiveIntensity = 0.2;
        glowMaterials.push(towerMat);

        const tierPts: [number, number][] = [
          [0, 5.4],
          [6.5, 4.1],
          [12.0, 3.2],
          [24.5, 1.85],
          [42.0, 0.92],
          [66.0, 0.36],
        ];
        const upVec = new THREE.Vector3(0, 1, 0);
        const addStrut = (p0: THREE.Vector3, p1: THREE.Vector3, rTop: number, rBot: number) => {
          const dir = p1.clone().sub(p0);
          const len = dir.length();
          if (len < 0.01) return;
          const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 5), towerMat);
          seg.position.copy(p0).addScaledVector(dir, 0.5);
          seg.quaternion.setFromUnitVectors(upVec, dir.normalize());
          seg.castShadow = true;
          seg.receiveShadow = true;
          group.add(seg);
        };

        // 4 concrete pillar plinths at the ground.
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            addMesh(group, new THREE.BoxGeometry(2.1, 1.2, 2.1), warmStone, sx * 5.4, 0.6, sz * 5.4);
          }
        }
        // Parabolic legs + horizontal & X-bracing lattice on all 4 faces.
        for (let t = 0; t < tierPts.length - 1; t++) {
          const [y0, r0] = tierPts[t];
          const [y1, r1] = tierPts[t + 1];
          const radBottom = Math.max(0.16, 0.88 - t * 0.14);
          const radTop = Math.max(0.13, 0.72 - t * 0.12);
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              addStrut(new THREE.Vector3(sx * r0, y0, sz * r0), new THREE.Vector3(sx * r1, y1, sz * r1), radTop, radBottom);
            }
          }
          // X-bracing trusses between corners on all 4 faces above the ground arch!
          if (t >= 2) {
            const corners0 = [
              new THREE.Vector3(-r0, y0, -r0),
              new THREE.Vector3(r0, y0, -r0),
              new THREE.Vector3(r0, y0, r0),
              new THREE.Vector3(-r0, y0, r0),
            ];
            const corners1 = [
              new THREE.Vector3(-r1, y1, -r1),
              new THREE.Vector3(r1, y1, -r1),
              new THREE.Vector3(r1, y1, r1),
              new THREE.Vector3(-r1, y1, r1),
            ];
            const braceR = Math.max(0.08, 0.22 - t * 0.03);
            for (let f = 0; f < 4; f++) {
              const fn = (f + 1) % 4;
              addStrut(corners0[f], corners1[fn], braceR, braceR);
              addStrut(corners0[fn], corners1[f], braceR, braceR);
            }
          }
        }
        // Decorative semi-circular base arches on all 4 faces.
        for (let a = 0; a < 4; a++) {
          const arch = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.36, 8, 18, Math.PI), towerMat);
          arch.position.y = 4.6;
          arch.rotation.y = (a * Math.PI) / 2;
          const dist = 3.85;
          arch.position.x = Math.sin(arch.rotation.y) * dist;
          arch.position.z = Math.cos(arch.rotation.y) * dist;
          arch.castShadow = true;
          group.add(arch);
        }
        // 3 detailed observation decks with recessed gallery + outer balcony ledge.
        const decks: [number, number, number][] = [
          [12.0, 8.2, 1.35],
          [24.5, 5.1, 1.15],
          [65.5, 2.3, 1.5],
        ];
        for (const [dy, w, h] of decks) {
          addMesh(group, new THREE.BoxGeometry(w, h * 0.55, w), towerMat, 0, dy - h * 0.25, 0);
          addMesh(group, new THREE.BoxGeometry(w * 0.86, h * 0.5, w * 0.86), darkRecess, 0, dy + h * 0.2, 0);
          addMesh(group, new THREE.BoxGeometry(w * 1.04, 0.22, w * 1.04), towerMat, 0, dy + h * 0.5, 0);
        }
        // Summit cupola + broadcasting antenna.
        addMesh(group, new THREE.CylinderGeometry(0.65, 1.0, 2.8, 10), towerMat, 0, 67.5, 0);
        addMesh(group, new THREE.CylinderGeometry(0.06, 0.16, 9.2, 6), gold, 0, 73.2, 0);

        // Twinkling champagne sparkle points clustered up the tower.
        const sparkPos = new Float32Array(56 * 3);
        for (let i = 0; i < 56; i++) {
          const u = i / 56;
          const y = 3 + u * 64;
          const spread = 4.6 * Math.pow(1 - u, 1.4) + 0.35;
          const ang = i * 2.39996;
          sparkPos[i * 3] = Math.cos(ang) * spread;
          sparkPos[i * 3 + 1] = y;
          sparkPos[i * 3 + 2] = Math.sin(ang) * spread;
        }
        const sparkGeo = new THREE.BufferGeometry();
        sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
        const sparkMat = new THREE.PointsMaterial({
          color: 0xffe49e,
          size: 2.8,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        sparkles = new THREE.Points(sparkGeo, sparkMat);
        group.add(sparkles);

        // Twin rotating soft-fading volumetric searchlight beams sweeping Paris.
        const beamGroup = new THREE.Group();
        beamGroup.position.y = 67.2;
        const beamMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          uniforms: { uColor: { value: new THREE.Color(0xffe9a8) } },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            varying vec3 vNorm;
            varying vec3 vViewDir;
            void main() {
              vUv = uv;
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vNorm = normalize(mat3(modelMatrix) * normal);
              vViewDir = normalize(cameraPosition - wp.xyz);
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `,
          fragmentShader: /* glsl */ `
            uniform vec3 uColor;
            varying vec2 vUv;
            varying vec3 vNorm;
            varying vec3 vViewDir;
            void main() {
              float axial = pow(clamp(vUv.y, 0.0, 1.0), 1.9) * smoothstep(0.0, 0.14, vUv.y);
              float edge = pow(abs(dot(normalize(vNorm), normalize(vViewDir))), 2.2);
              gl_FragColor = vec4(uColor, axial * edge * 0.34);
            }
          `,
        });
        const beamGeo = new THREE.ConeGeometry(10.5, 130, 24, 1, true);
        beamGeo.translate(0, -65, 0);
        beamGeo.rotateZ(Math.PI / 2);
        const beam1 = new THREE.Mesh(beamGeo, beamMat);
        const beam2 = new THREE.Mesh(beamGeo, beamMat);
        beam2.rotation.y = Math.PI;
        beamGroup.add(beam1, beam2);
        group.add(beamGroup);
        beacon = beamGroup;
        break;
      }

      case "triomphe": {
        const mat = limestone.clone();
        glowMaterials.push(mat);
        // Monumental piers with stepped stone plinths & carved relief panels.
        for (const sx of [-1, 1]) {
          addMesh(group, new THREE.BoxGeometry(3.2, 1.4, 5.8), warmStone, sx * 3.1, 0.7, 0);
          addMesh(group, new THREE.BoxGeometry(2.8, 12.2, 5.2), mat, sx * 3.1, 7.2, 0);
          // Relief sculpture panels on front & back faces.
          addMesh(group, new THREE.BoxGeometry(1.7, 4.2, 5.55), warmStone, sx * 3.1, 4.2, 0);
          // Transverse side arch recesses.
          addMesh(group, new THREE.BoxGeometry(2.95, 5.2, 2.2), darkRecess, sx * 3.1, 3.6, 0);
        }
        // Main arch vault crown + entablature cornice + sculpted attic parapet.
        addMesh(group, new THREE.BoxGeometry(9.4, 3.6, 5.3), mat, 0, 11.4, 0);
        addMesh(group, new THREE.BoxGeometry(10.1, 0.7, 6.0), warmStone, 0, 13.4, 0);
        addMesh(group, new THREE.BoxGeometry(9.3, 1.9, 5.4), mat, 0, 14.6, 0);
        addMesh(group, new THREE.BoxGeometry(9.8, 0.55, 5.8), warmStone, 0, 15.8, 0);
        // Eternal Flame of the Unknown Soldier beneath the vault.
        const flameMat = new THREE.MeshStandardMaterial({
          color: 0xffd166,
          emissive: new THREE.Color(0xff7b00),
          emissiveIntensity: 1.6,
        });
        glowMaterials.push(flameMat);
        addMesh(group, new THREE.CylinderGeometry(1.1, 1.3, 0.25, 16), darkRecess, 0, 0.15, 0, false);
        addMesh(group, new THREE.SphereGeometry(0.5, 10, 10), flameMat, 0, 0.85, 0, false);
        group.rotation.y = -0.34;
        break;
      }

      case "notredame": {
        const mat = warmStone.clone();
        glowMaterials.push(mat);
        // Main nave + semicircular apse choir + pitched dark lead roof.
        addMesh(group, new THREE.BoxGeometry(6.6, 10.2, 16.4), mat, 0, 5.1, 0);
        addMesh(group, new THREE.CylinderGeometry(3.3, 3.3, 10.2, 14), mat, 0, 5.1, 8.2);
        const roof = addMesh(group, new THREE.ConeGeometry(4.6, 4.4, 4), slate, 0, 12.2, 0.5);
        roof.scale.set(0.95, 1, 2.3);
        roof.rotation.y = Math.PI / 4;
        // Crossing transept + gable roofs.
        addMesh(group, new THREE.BoxGeometry(11.8, 9.8, 4.2), mat, 0, 4.9, 1.0);
        const trRoof = addMesh(group, new THREE.ConeGeometry(3.0, 3.6, 4), slate, 0, 11.4, 1.0);
        trRoof.scale.set(2.4, 1, 0.9);
        trRoof.rotation.y = Math.PI / 4;
        // Flying buttresses along both flanks!
        for (const sx of [-1, 1]) {
          for (let b = -4.5; b <= 6.5; b += 2.2) {
            if (Math.abs(b - 1.0) < 1.8) continue;
            addMesh(group, new THREE.BoxGeometry(1.1, 7.6, 0.55), mat, sx * 4.3, 3.8, b);
            const flyer = addMesh(group, new THREE.BoxGeometry(1.8, 0.45, 0.4), mat, sx * 3.8, 7.3, b);
            flyer.rotation.z = sx * 0.42;
          }
        }
        // Twin Gothic West Towers with dark louvered belfries & corner buttresses.
        for (const sx of [-1, 1]) {
          addMesh(group, new THREE.BoxGeometry(2.75, 18.0, 3.1), mat, sx * 2.35, 9.0, -7.8);
          addMesh(group, new THREE.BoxGeometry(1.6, 4.6, 3.25), darkRecess, sx * 2.35, 13.8, -7.8);
          addMesh(group, new THREE.BoxGeometry(3.0, 0.55, 3.35), limestone, sx * 2.35, 18.1, -7.8);
        }
        // West facade triple portals + Gallery of Kings + glowing circular Rose Window!
        addMesh(group, new THREE.BoxGeometry(5.6, 12.2, 1.4), mat, 0, 6.1, -8.3);
        for (const px of [-2.0, 0, 2.0]) {
          addMesh(group, new THREE.BoxGeometry(1.15, 2.8, 0.4), darkRecess, px, 1.4, -8.9);
        }
        addMesh(group, new THREE.BoxGeometry(6.8, 0.75, 0.45), limestone, 0, 4.2, -8.95);
        const roseMat = new THREE.MeshStandardMaterial({
          color: 0xffb703,
          emissive: new THREE.Color(0xff9914),
          emissiveIntensity: 1.35,
        });
        glowMaterials.push(roseMat);
        const rose = addMesh(group, new THREE.CylinderGeometry(1.35, 1.35, 0.35, 18), roseMat, 0, 8.6, -8.95, false);
        rose.rotation.x = Math.PI / 2;
        // Viollet-le-Duc slender Gothic spire + golden cross.
        addMesh(group, new THREE.CylinderGeometry(0.65, 1.0, 3.2, 8), slate, 0, 14.5, 1.0);
        addMesh(group, new THREE.ConeGeometry(0.62, 12.2, 8), slate, 0, 22.0, 1.0);
        addMesh(group, new THREE.OctahedronGeometry(0.55), gold, 0, 28.4, 1.0, false);
        group.rotation.y = 0.42;
        break;
      }

      case "sacrecoeur": {
        const mat = whiteMarble.clone();
        glowMaterials.push(mat);
        // Elevated Montmartre terraced stone plinth + grand front steps.
        addMesh(group, new THREE.CylinderGeometry(7.2, 9.0, 2.6, 18), mat, 0, 1.3, 0);
        addMesh(group, new THREE.BoxGeometry(6.2, 1.8, 3.2), mat, 0, 0.9, 7.2);
        // Main basilica nave + triple-arched portico entrance.
        addMesh(group, new THREE.BoxGeometry(8.8, 8.0, 11.4), mat, 0, 6.4, 0);
        addMesh(group, new THREE.BoxGeometry(6.6, 5.4, 2.2), mat, 0, 5.1, 5.8);
        for (const px of [-2.0, 0, 2.0]) {
          addMesh(group, new THREE.BoxGeometry(1.2, 3.4, 0.5), darkRecess, px, 4.1, 6.75);
        }
        // Central colonnaded drum + tall ovoid Byzantine dome + lantern.
        addMesh(group, new THREE.CylinderGeometry(3.25, 3.45, 3.4, 18), mat, 0, 11.8, 0.4);
        const mainDome = addMesh(group, new THREE.SphereGeometry(3.15, 20, 14), mat, 0, 15.2, 0.4);
        mainDome.scale.set(1, 1.65, 1);
        addMesh(group, new THREE.CylinderGeometry(0.52, 0.85, 4.4, 12), mat, 0, 21.4, 0.4);
        // 4 flanking corner cupolas on miniature drums.
        for (const [dx, dz] of [[-3.1, -2.9], [3.1, -2.9], [-3.1, 3.3], [3.1, 3.3]]) {
          addMesh(group, new THREE.CylinderGeometry(1.45, 1.55, 2.0, 12), mat, dx, 11.2, dz);
          const small = addMesh(group, new THREE.SphereGeometry(1.42, 14, 10), mat, dx, 13.0, dz);
          small.scale.set(1, 1.5, 1);
        }
        // Rear square campanile bell tower with belfry arch & cupola.
        addMesh(group, new THREE.BoxGeometry(2.8, 16.5, 2.8), mat, 0, 10.6, -6.2);
        addMesh(group, new THREE.BoxGeometry(1.5, 3.2, 3.0), darkRecess, 0, 14.8, -6.2);
        const campTop = addMesh(group, new THREE.SphereGeometry(1.25, 12, 10), mat, 0, 19.8, -6.2);
        campTop.scale.set(1, 1.4, 1);
        break;
      }

      case "louvre": {
        const pyrMat = glass.clone();
        glowMaterials.push(pyrMat);
        // Reflecting mirror pools framing Cour Napoléon.
        for (const [px, pz, rot] of [[-4.8, -3.2, 0.3], [4.8, -3.2, -0.3], [0, 5.4, Math.PI]]) {
          const pool = addMesh(group, new THREE.CylinderGeometry(2.6, 2.6, 0.16, 3), poolMat, px, 0.1, pz, false);
          pool.rotation.y = rot;
        }
        // Main crystal-glass Pyramid with fine steel diamond lattice struts & warm atrium glow.
        const pyr = addMesh(group, new THREE.ConeGeometry(5.6, 7.6, 4), pyrMat, 0, 3.8, 0);
        pyr.rotation.y = Math.PI / 4;
        const wire = new THREE.Mesh(
          new THREE.ConeGeometry(5.68, 7.68, 4, 6),
          new THREE.MeshBasicMaterial({ color: 0xfff0c8, wireframe: true, transparent: true, opacity: 0.6 }),
        );
        wire.rotation.y = Math.PI / 4;
        wire.position.y = 3.8;
        group.add(wire);
        addMesh(
          group,
          new THREE.BoxGeometry(3.4, 0.9, 3.4),
          new THREE.MeshBasicMaterial({ color: 0xffcf70 }),
          0,
          0.5,
          0,
          false,
        );
        for (const [dx, dz] of [[-5.2, -3.5], [5.2, -3.5], [0, 5.8]]) {
          const mini = addMesh(group, new THREE.ConeGeometry(1.4, 2.0, 4), pyrMat, dx, 1.0, dz);
          mini.rotation.y = Math.PI / 4;
        }
        group.rotation.y = -0.36;
        break;
      }

      case "pantheon": {
        const mat = limestone.clone();
        glowMaterials.push(mat);
        // Greek-cross sanctuary body.
        addMesh(group, new THREE.BoxGeometry(10.0, 6.8, 12.2), mat, 0, 3.4, 0);
        addMesh(group, new THREE.BoxGeometry(12.6, 6.4, 6.0), mat, 0, 3.2, 0);
        // Projecting Corinthian 6-column portico + triangular classical pediment!
        for (let c = -2.5; c <= 2.5; c += 1.0) {
          addMesh(group, new THREE.CylinderGeometry(0.24, 0.28, 5.8, 8), mat, c * 1.15, 3.0, 7.4);
        }
        const ped = addMesh(group, new THREE.CylinderGeometry(0.1, 4.4, 2.1, 3), mat, 0, 6.9, 7.0);
        ped.rotation.z = Math.PI / 2;
        ped.scale.set(0.55, 1.4, 0.7);
        // Peristyle drum surrounded by 16 fluted columns around a recessed dark rotunda!
        addMesh(group, new THREE.CylinderGeometry(3.1, 3.2, 5.8, 18), darkRecess, 0, 9.6, 0);
        addMesh(group, new THREE.CylinderGeometry(3.9, 4.0, 0.7, 20), mat, 0, 7.0, 0);
        addMesh(group, new THREE.CylinderGeometry(3.85, 3.9, 0.75, 20), mat, 0, 12.4, 0);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          addMesh(group, new THREE.CylinderGeometry(0.2, 0.22, 5.0, 6), mat, Math.cos(a) * 3.55, 9.6, Math.sin(a) * 3.55);
        }
        // Ribbed lead dome + lantern.
        const dome = addMesh(group, new THREE.SphereGeometry(3.55, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), slate, 0, 12.6, 0);
        dome.scale.set(1, 1.32, 1);
        addMesh(group, new THREE.CylinderGeometry(0.55, 0.85, 3.4, 10), mat, 0, 18.2, 0);
        addMesh(group, new THREE.ConeGeometry(0.45, 1.4, 8), gold, 0, 20.5, 0);
        break;
      }

      case "invalides": {
        const mat = limestone.clone();
        const goldMat = gold.clone();
        glowMaterials.push(mat, goldMat);
        // Classical sanctuary base + corner pavilions.
        addMesh(group, new THREE.BoxGeometry(11.4, 7.4, 11.4), mat, 0, 3.7, 0);
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            addMesh(group, new THREE.BoxGeometry(3.2, 8.2, 3.2), warmStone, sx * 4.6, 4.1, sz * 4.6);
          }
        }
        // Double-tiered colonnaded drum with recessed arched windows.
        addMesh(group, new THREE.CylinderGeometry(4.2, 4.5, 4.4, 20), mat, 0, 9.5, 0);
        addMesh(group, new THREE.CylinderGeometry(3.85, 4.0, 2.8, 18), darkRecess, 0, 12.8, 0);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          addMesh(group, new THREE.BoxGeometry(0.55, 6.4, 0.7), mat, Math.cos(a) * 4.15, 10.6, Math.sin(a) * 4.15);
        }
        // Iconic gilded Baroque dome with 12 raised golden ribs + lantern + tall needle spire!
        const dome = addMesh(group, new THREE.SphereGeometry(4.0, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), goldMat, 0, 14.0, 0);
        dome.scale.set(1, 1.45, 1);
        for (let i = 0; i < 12; i++) {
          const rib = addMesh(group, new THREE.TorusGeometry(4.08, 0.14, 6, 14, Math.PI / 2), goldMat, 0, 14.0, 0, false);
          rib.scale.set(1, 1.45, 1);
          rib.rotation.y = (i / 12) * Math.PI * 2;
        }
        addMesh(group, new THREE.CylinderGeometry(0.85, 1.1, 3.0, 12), goldMat, 0, 20.6, 0);
        addMesh(group, new THREE.ConeGeometry(0.68, 6.6, 10), goldMat, 0, 25.0, 0);
        break;
      }

      case "opera": {
        const mat = limestone.clone();
        const domeMat = verdigris.clone();
        glowMaterials.push(mat, domeMat);
        // Grand Beaux-Arts limestone palace + rear stage fly-tower.
        addMesh(group, new THREE.BoxGeometry(10.6, 7.6, 13.8), mat, 0, 3.8, 0);
        addMesh(group, new THREE.BoxGeometry(8.8, 11.0, 5.2), warmStone, 0, 5.5, -4.4);
        const flyRoof = addMesh(group, new THREE.ConeGeometry(5.6, 2.8, 4), slate, 0, 12.2, -4.4);
        flyRoof.rotation.y = Math.PI / 4;
        flyRoof.scale.set(1.15, 1, 0.72);
        // Front 7-arch ground loggia + paired classical colonnade + gilded Apollo pediment.
        for (let i = -3; i <= 3; i++) {
          addMesh(group, new THREE.BoxGeometry(0.85, 2.8, 0.4), darkRecess, i * 1.35, 1.8, 6.95);
          addMesh(group, new THREE.CylinderGeometry(0.22, 0.24, 3.6, 8), mat, i * 1.35, 5.2, 6.95);
        }
        addMesh(group, new THREE.BoxGeometry(10.2, 1.6, 1.8), gold, 0, 8.2, 6.1);
        // Oxidized green-copper dome + golden Apollo crown.
        addMesh(group, new THREE.CylinderGeometry(3.8, 4.0, 1.8, 18), mat, 0, 8.4, 0.6);
        addMesh(group, new THREE.SphereGeometry(3.75, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeMat, 0, 9.2, 0.6);
        addMesh(group, new THREE.OctahedronGeometry(0.95), gold, 0, 13.5, 0.6, false);
        break;
      }

      case "grand_palais": {
        // Iconic Beaux-Arts translucent glass-and-green-iron barrel vault + neoclassical stone colonnade!
        const mat = limestone.clone();
        const vaultGlass = glass.clone();
        vaultGlass.opacity = 0.74;
        glowMaterials.push(mat, vaultGlass);
        // Long limestone perimeter wings.
        addMesh(group, new THREE.BoxGeometry(18.0, 4.8, 8.2), mat, 0, 2.4, 0);
        addMesh(group, new THREE.BoxGeometry(7.6, 5.2, 11.2), mat, 0, 2.6, 0);
        // Classical front colonnade along Avenue Winston-Churchill.
        for (let c = -6; c <= 6; c += 1.5) {
          addMesh(group, new THREE.CylinderGeometry(0.18, 0.2, 3.6, 8), mat, c, 2.4, 4.3);
        }
        // Soaring translucent glass barrel vault + transverse vaulted crossing.
        const mainVault = addMesh(
          group,
          new THREE.CylinderGeometry(3.3, 3.3, 16.5, 16, 1, false, 0, Math.PI),
          vaultGlass,
          0,
          4.8,
          0,
        );
        mainVault.rotation.z = Math.PI / 2;
        const crossVault = addMesh(
          group,
          new THREE.CylinderGeometry(3.35, 3.35, 9.8, 16, 1, false, 0, Math.PI),
          vaultGlass,
          0,
          4.8,
          0,
        );
        crossVault.rotation.x = Math.PI / 2;
        crossVault.rotation.z = Math.PI / 2;
        // Exposed pale green-iron structural ribs arching over the glass vault!
        for (let rx = -7.2; rx <= 7.2; rx += 2.4) {
          const rib = addMesh(group, new THREE.TorusGeometry(3.38, 0.14, 6, 18, Math.PI), greenIron, rx, 4.8, 0);
          rib.rotation.y = Math.PI / 2;
        }
        // Central soaring glass crossing dome + lantern spire.
        const gpDome = addMesh(
          group,
          new THREE.SphereGeometry(3.6, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
          vaultGlass,
          0,
          5.6,
          0,
        );
        gpDome.scale.set(1, 1.35, 1);
        addMesh(group, new THREE.CylinderGeometry(0.45, 0.75, 2.4, 10), greenIron, 0, 11.2, 0);
        // Quadriga corner bronze sculptures at roof corners.
        for (const sx of [-1, 1]) {
          addMesh(group, new THREE.OctahedronGeometry(0.75), verdigris, sx * 8.4, 5.6, 3.6);
        }
        group.rotation.y = -0.35;
        break;
      }

      case "concorde": {
        const pinkGranite = new THREE.MeshStandardMaterial({ color: 0xe3b18d, roughness: 0.56, metalness: 0.08 });
        const tipMat = gold.clone();
        glowMaterials.push(tipMat);
        // Stepped Parisian pedestal + Luxor Obelisk with gleaming gold pyramidion.
        addMesh(group, new THREE.BoxGeometry(3.2, 1.0, 3.2), warmStone, 0, 0.5, 0);
        addMesh(group, new THREE.BoxGeometry(2.4, 2.4, 2.4), limestone, 0, 2.2, 0);
        const shaft = addMesh(group, new THREE.CylinderGeometry(0.48, 0.92, 13.0, 4), pinkGranite, 0, 9.8, 0);
        shaft.rotation.y = Math.PI / 4;
        const cap = addMesh(group, new THREE.ConeGeometry(0.68, 2.2, 4), tipMat, 0, 17.4, 0);
        cap.rotation.y = Math.PI / 4;
        // Twin Place de la Concorde bronze-and-water fountains (north & south of the Obelisk).
        for (const fz of [-7.5, 7.5]) {
          addMesh(group, new THREE.CylinderGeometry(2.4, 2.6, 0.45, 16), poolMat, 0, 0.25, fz, false);
          addMesh(group, new THREE.CylinderGeometry(0.55, 0.85, 2.2, 10), verdigris, 0, 1.3, fz);
          addMesh(group, new THREE.CylinderGeometry(1.4, 0.4, 0.4, 14), verdigris, 0, 2.3, fz);
        }
        break;
      }

      case "bastille": {
        const mat = verdigris.clone();
        const genieMat = gold.clone();
        glowMaterials.push(genieMat);
        // Circular marble base + square bronze-trimmed plinth + fluted Corinthian column + Golden Génie.
        addMesh(group, new THREE.CylinderGeometry(3.8, 4.3, 1.4, 20), warmStone, 0, 0.7, 0);
        addMesh(group, new THREE.BoxGeometry(3.2, 2.8, 3.2), limestone, 0, 2.7, 0);
        addMesh(group, new THREE.CylinderGeometry(0.75, 0.94, 15.2, 16), mat, 0, 11.4, 0);
        addMesh(group, new THREE.CylinderGeometry(1.45, 0.88, 1.1, 16), mat, 0, 19.2, 0);
        addMesh(group, new THREE.OctahedronGeometry(1.15), genieMat, 0, 21.0, 0, false);
        break;
      }
    }

    const ringGeo = new THREE.RingGeometry(4.5, 6.2, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffc857,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(spec.x - cx, baseY + 0.35, spec.y - cy);
    ring.visible = false;

    out.set(spec.id, { spec, group, baseY, ring, beacon, sparkles, glowMaterials });
  }

  return out;
}

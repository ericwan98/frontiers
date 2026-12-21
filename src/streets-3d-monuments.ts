// 10 sculpted hero landmarks perched on Paris's real IGN elevation grid.
// All other famous buildings (Tour Montparnasse, Louvre U-wings, Grand Palais, Centre Pompidou,
// BNF, Front de Seine, Hôtel de Ville, gares...) render directly from real IGN BD TOPO V3 geometry.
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
  /** Materials whose emissive glow ramps up in Golden Hour & Night modes. */
  glowMaterials: THREE.MeshStandardMaterial[];
}

export function createMonuments(
  specs: readonly MonumentSpec[],
  data: Paris3DData,
): Map<MonumentId, BuiltMonument> {
  const cx = data.width / 2;
  const cy = data.height / 2;
  const out = new Map<MonumentId, BuiltMonument>();

  const limestone = new THREE.MeshStandardMaterial({
    color: 0xf4ead6,
    roughness: 0.6,
    metalness: 0.05,
    emissive: new THREE.Color(0x6b4e2b),
    emissiveIntensity: 0.15,
  });
  const warmStone = new THREE.MeshStandardMaterial({
    color: 0xe6d4b3,
    roughness: 0.65,
    metalness: 0.05,
    emissive: new THREE.Color(0x664825),
    emissiveIntensity: 0.15,
  });
  const whiteMarble = new THREE.MeshStandardMaterial({
    color: 0xfbf8f1,
    roughness: 0.45,
    metalness: 0.06,
    emissive: new THREE.Color(0x6e593d),
    emissiveIntensity: 0.15,
  });
  const slate = new THREE.MeshStandardMaterial({ color: 0x3b485b, roughness: 0.48, metalness: 0.3 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x8a6d52, roughness: 0.42, metalness: 0.62 });
  const verdigris = new THREE.MeshStandardMaterial({ color: 0x56a392, roughness: 0.45, metalness: 0.35 });
  const gold = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    roughness: 0.2,
    metalness: 0.88,
    emissive: new THREE.Color(0xffb422),
    emissiveIntensity: 0.35,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: 0xbfe8ff,
    roughness: 0.08,
    metalness: 0.75,
    transparent: true,
    opacity: 0.78,
    emissive: new THREE.Color(0xffb84d),
    emissiveIntensity: 0.35,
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
        // Real metric proportion (~330 m * 0.24 = ~76 units tall!) with curved parabolic iron silhouette.
        const towerMat = iron.clone();
        towerMat.emissive = new THREE.Color(0xffaa38);
        towerMat.emissiveIntensity = 0.22;
        glowMaterials.push(towerMat);

        const tierPts: [number, number][] = [
          [0, 5.2],
          [11, 3.3],
          [24, 1.9],
          [42, 0.95],
          [66, 0.35],
        ];
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            for (let t = 0; t < tierPts.length - 1; t++) {
              const [y0, r0] = tierPts[t];
              const [y1, r1] = tierPts[t + 1];
              const p0 = new THREE.Vector3(sx * r0, y0, sz * r0);
              const p1 = new THREE.Vector3(sx * r1, y1, sz * r1);
              const dir = p1.clone().sub(p0);
              const len = dir.length();
              const radBottom = Math.max(0.18, 0.95 - t * 0.2);
              const radTop = Math.max(0.14, 0.72 - t * 0.16);
              const seg = new THREE.Mesh(new THREE.CylinderGeometry(radTop, radBottom, len, 4), towerMat);
              seg.position.copy(p0).addScaledVector(dir, 0.5);
              seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
              group.add(seg);
            }
          }
        }
        // Decorative base arches between the four legs.
        for (let a = 0; a < 4; a++) {
          const arch = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.38, 6, 16, Math.PI), towerMat);
          arch.position.y = 4.0;
          arch.rotation.y = (a * Math.PI) / 2;
          const dist = 3.7;
          arch.position.x = Math.sin(arch.rotation.y) * dist;
          arch.position.z = Math.cos(arch.rotation.y) * dist;
          group.add(arch);
        }
        const decks: [number, number, number][] = [
          [11.5, 8.2, 1.3],
          [24.5, 5.0, 1.1],
          [65.5, 2.2, 1.5],
        ];
        for (const [dy, w, h] of decks) {
          const d = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), towerMat);
          d.position.y = dy;
          group.add(d);
        }
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.85, 26, 6), towerMat);
        spire.position.y = 53;
        group.add(spire);
        const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 9.5, 6), gold);
        antenna.position.y = 70.5;
        group.add(antenna);

        // Twinkling champagne sparkle points clustered up the tower.
        const sparkPos = new Float32Array(48 * 3);
        for (let i = 0; i < 48; i++) {
          const u = i / 48;
          const y = 3 + u * 64;
          const spread = 4.6 * Math.pow(1 - u, 1.4) + 0.3;
          const ang = i * 2.39996;
          sparkPos[i * 3] = Math.cos(ang) * spread;
          sparkPos[i * 3 + 1] = y;
          sparkPos[i * 3 + 2] = Math.sin(ang) * spread;
        }
        const sparkGeo = new THREE.BufferGeometry();
        sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
        const sparkMat = new THREE.PointsMaterial({
          color: 0xffe49e,
          size: 3.0,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        sparkles = new THREE.Points(sparkGeo, sparkMat);
        group.add(sparkles);

        // Twin rotating soft-fading volumetric searchlight beams sweeping Paris.
        const beamGroup = new THREE.Group();
        beamGroup.position.y = 66.5;
        const beamMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          uniforms: {
            uColor: { value: new THREE.Color(0xffe9a8) },
          },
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
              // ConeGeometry uv.y = 1 at tip (tower), 0 at far open mouth -> smooth falloff to 0 at far end!
              float axial = pow(clamp(vUv.y, 0.0, 1.0), 1.9) * smoothstep(0.0, 0.14, vUv.y);
              float edge = pow(abs(dot(normalize(vNorm), normalize(vViewDir))), 2.2);
              float alpha = axial * edge * 0.34;
              gl_FragColor = vec4(uColor, alpha);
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
        const pillarGeo = new THREE.BoxGeometry(2.6, 13.5, 5.2);
        const pL = new THREE.Mesh(pillarGeo, mat);
        pL.position.set(-2.9, 6.75, 0);
        const pR = new THREE.Mesh(pillarGeo, mat);
        pR.position.set(2.9, 6.75, 0);
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(9.2, 4.4, 5.6), mat);
        lintel.position.y = 12.2;
        const attic = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.4, 5.9), warmStone);
        attic.position.y = 14.9;
        const flameMat = new THREE.MeshStandardMaterial({
          color: 0xffd166,
          emissive: new THREE.Color(0xff7b00),
          emissiveIntensity: 1.6,
        });
        glowMaterials.push(flameMat);
        const flame = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), flameMat);
        flame.position.y = 1.0;
        group.add(pL, pR, lintel, attic, flame);
        group.rotation.y = -0.34;
        break;
      }

      case "notredame": {
        const mat = warmStone.clone();
        glowMaterials.push(mat);
        const nave = new THREE.Mesh(new THREE.BoxGeometry(6.8, 10.5, 16.5), mat);
        nave.position.y = 5.25;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(4.8, 4.5, 4), slate);
        roof.scale.set(0.95, 1, 2.2);
        roof.rotation.y = Math.PI / 4;
        roof.position.y = 12.2;
        const transept = new THREE.Mesh(new THREE.BoxGeometry(12.0, 10.0, 4.4), mat);
        transept.position.set(0, 5.0, 0.8);
        const tGeo = new THREE.BoxGeometry(2.7, 17.5, 2.9);
        const tL = new THREE.Mesh(tGeo, mat);
        tL.position.set(-2.3, 8.75, -7.8);
        const tR = new THREE.Mesh(tGeo, mat);
        tR.position.set(2.3, 8.75, -7.8);
        const roseMat = new THREE.MeshStandardMaterial({
          color: 0xffb703,
          emissive: new THREE.Color(0xff9914),
          emissiveIntensity: 1.3,
        });
        glowMaterials.push(roseMat);
        const rose = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.5, 16), roseMat);
        rose.rotation.x = Math.PI / 2;
        rose.position.set(0, 9.2, -8.35);
        const fleche = new THREE.Mesh(new THREE.ConeGeometry(0.65, 14.0, 6), slate);
        fleche.position.set(0, 19.0, 1.0);
        const cross = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), gold);
        cross.position.set(0, 26.2, 1.0);
        group.add(nave, roof, transept, tL, tR, rose, fleche, cross);
        group.rotation.y = 0.42;
        break;
      }

      case "sacrecoeur": {
        const mat = whiteMarble.clone();
        glowMaterials.push(mat);
        const plinth = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 8.4, 3.0, 16), mat);
        plinth.position.y = 1.5;
        const body = new THREE.Mesh(new THREE.BoxGeometry(8.5, 8.2, 11.2), mat);
        body.position.y = 6.8;
        const mainDome = new THREE.Mesh(new THREE.SphereGeometry(3.2, 18, 14), mat);
        mainDome.scale.set(1, 1.65, 1);
        mainDome.position.y = 13.8;
        const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.75, 4.2, 10), mat);
        lantern.position.y = 19.6;
        group.add(plinth, body, mainDome, lantern);
        for (const [dx, dz] of [[-2.9, -2.9], [2.9, -2.9], [-2.9, 2.9], [2.9, 2.9]]) {
          const small = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 10), mat);
          small.scale.set(1, 1.45, 1);
          small.position.set(dx, 12.2, dz);
          group.add(small);
        }
        const campanile = new THREE.Mesh(new THREE.BoxGeometry(2.6, 15.5, 2.6), mat);
        campanile.position.set(0, 11.0, -5.8);
        group.add(campanile);
        break;
      }

      case "louvre": {
        // Real IGN BD TOPO renders the entire Palais du Louvre U-wings around Cour Napoléon;
        // here we add the crystal-glass Pyramid & glowing museum atrium at its heart.
        const pyrMat = glass.clone();
        glowMaterials.push(pyrMat);
        const pyr = new THREE.Mesh(new THREE.ConeGeometry(5.6, 7.6, 4), pyrMat);
        pyr.rotation.y = Math.PI / 4;
        pyr.position.y = 3.8;
        const wire = new THREE.Mesh(
          new THREE.ConeGeometry(5.68, 7.68, 4),
          new THREE.MeshBasicMaterial({ color: 0xfff0c8, wireframe: true, transparent: true, opacity: 0.65 }),
        );
        wire.rotation.y = Math.PI / 4;
        wire.position.y = 3.8;
        const coreGlow = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 0.8, 3.2),
          new THREE.MeshBasicMaterial({ color: 0xffcf70 }),
        );
        coreGlow.position.y = 0.5;
        group.add(pyr, wire, coreGlow);
        for (const [dx, dz] of [[-5.2, -3.5], [5.2, -3.5], [0, 5.8]]) {
          const mini = new THREE.Mesh(new THREE.ConeGeometry(1.4, 2.0, 4), pyrMat);
          mini.rotation.y = Math.PI / 4;
          mini.position.set(dx, 1.0, dz);
          group.add(mini);
        }
        group.rotation.y = -0.36;
        break;
      }

      case "pantheon": {
        const mat = limestone.clone();
        glowMaterials.push(mat);
        const base = new THREE.Mesh(new THREE.BoxGeometry(9.6, 6.8, 11.4), mat);
        base.position.y = 3.4;
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.7, 5.4, 18), mat);
        drum.position.y = 9.2;
        const dome = new THREE.Mesh(new THREE.SphereGeometry(3.5, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), slate);
        dome.scale.set(1, 1.35, 1);
        dome.position.y = 11.8;
        const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.6, 3.4, 8), gold);
        finial.position.y = 17.5;
        group.add(base, drum, dome, finial);
        break;
      }

      case "invalides": {
        const mat = limestone.clone();
        const goldMat = gold.clone();
        glowMaterials.push(mat, goldMat);
        const base = new THREE.Mesh(new THREE.BoxGeometry(10.8, 7.6, 10.8), mat);
        base.position.y = 3.8;
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.3, 6.2, 18), mat);
        drum.position.y = 10.5;
        const dome = new THREE.Mesh(new THREE.SphereGeometry(4.0, 18, 14, 0, Math.PI * 2, 0, Math.PI / 2), goldMat);
        dome.scale.set(1, 1.45, 1);
        dome.position.y = 13.5;
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.75, 6.8, 10), goldMat);
        spire.position.y = 22.0;
        group.add(base, drum, dome, spire);
        break;
      }

      case "opera": {
        const mat = limestone.clone();
        const domeMat = verdigris.clone();
        glowMaterials.push(mat, domeMat);
        const body = new THREE.Mesh(new THREE.BoxGeometry(10.2, 7.8, 13.2), mat);
        body.position.y = 3.9;
        const pediment = new THREE.Mesh(new THREE.BoxGeometry(9.6, 2.2, 2.2), gold);
        pediment.position.set(0, 8.6, 5.2);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(3.8, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
        dome.position.set(0, 7.8, -0.5);
        const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.95), gold);
        crown.position.set(0, 12.1, -0.5);
        group.add(body, pediment, dome, crown);
        break;
      }

      case "concorde": {
        const mat = new THREE.MeshStandardMaterial({ color: 0xe6b898, roughness: 0.55, metalness: 0.1 });
        const tipMat = gold.clone();
        glowMaterials.push(tipMat);
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.8, 2.8), limestone);
        plinth.position.y = 1.4;
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.95, 12.5, 4), mat);
        shaft.rotation.y = Math.PI / 4;
        shaft.position.y = 9.0;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.72, 2.2, 4), tipMat);
        cap.rotation.y = Math.PI / 4;
        cap.position.y = 16.3;
        group.add(plinth, shaft, cap);
        break;
      }

      case "bastille": {
        const mat = verdigris.clone();
        const genieMat = gold.clone();
        glowMaterials.push(genieMat);
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.3, 3.2, 16), limestone);
        ped.position.y = 1.6;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.92, 15.0, 14), mat);
        col.position.y = 10.6;
        const genie = new THREE.Mesh(new THREE.OctahedronGeometry(1.15), genieMat);
        genie.position.y = 19.0;
        group.add(ped, col, genie);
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

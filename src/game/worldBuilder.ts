import * as THREE from 'three';
import { DistrictId } from './types';
import {
  createAsphaltTexture,
  createBuildingFacadeTextures,
  createConcreteTexture,
  createGarageFloorTexture,
  createWoodBoardwalkTexture,
} from './textures';

export interface FlatSurface {
  kind: 'flat';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
  minYClamp?: number;
}

export interface RampSurface {
  kind: 'ramp';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  axis: 'x' | 'z';
  yStart: number; // at min coordinate
  yEnd: number; // at max coordinate
}

export interface TransitionSurface {
  kind: 'transition'; // Quarterpipe / Halfpipe curved transition
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  axis: 'x' | 'z';
  dir: 1 | -1; // 1: rises toward max; -1: rises toward min
  baseY: number;
  height: number;
}

export type PlaySurface = FlatSurface | RampSurface | TransitionSurface;

export interface SolidCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  blocksCamera: boolean;
}

export interface GrindRail {
  id: string;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  radius: number;
  district: DistrictId;
}

export interface CeilingVolume {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  bottomY: number;
  topY: number;
}

export interface WorldData {
  root: THREE.Group;
  surfaces: PlaySurface[];
  colliders: SolidCollider[];
  rails: GrindRail[];
  ceilings: CeilingVolume[];
  nightLampMats: THREE.MeshStandardMaterial[];
  buildingEmissiveMats: THREE.MeshStandardMaterial[];
  nightLights: THREE.PointLight[];
  oceanUniforms: { uTime: { value: number } };
  dispose: () => void;
}

export function getDistrictAt(x: number, z: number): DistrictId {
  if (x >= 122 || z >= 112) return 'coast';
  if (x >= 15 && z >= 15) return 'garage';
  if (x >= 15 && z < 15) return 'skatepark';
  if (x < 15 && z >= 15) return 'school';
  return 'downtown';
}

export function sampleSurfaceAt(
  surfaces: PlaySurface[],
  x: number,
  z: number,
  currentY: number,
  stepUp = 0.65,
): { y: number; nx: number; ny: number; nz: number } {
  let bestY = -999;
  let bestNx = 0;
  let bestNy = 1;
  let bestNz = 0;

  for (let i = 0; i < surfaces.length; i++) {
    const s = surfaces[i];
    if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;

    let sy = 0;
    let nx = 0;
    let ny = 1;
    let nz = 0;

    if (s.kind === 'flat') {
      sy = s.y;
    } else if (s.kind === 'ramp') {
      const t =
        s.axis === 'x'
          ? (x - s.minX) / Math.max(0.001, s.maxX - s.minX)
          : (z - s.minZ) / Math.max(0.001, s.maxZ - s.minZ);
      const tc = Math.max(0, Math.min(1, t));
      sy = s.yStart + (s.yEnd - s.yStart) * tc;
      const span = s.axis === 'x' ? s.maxX - s.minX : s.maxZ - s.minZ;
      const slope = (s.yEnd - s.yStart) / Math.max(0.001, span);
      if (s.axis === 'x') {
        const len = Math.hypot(slope, 1);
        nx = -slope / len;
        ny = 1 / len;
      } else {
        const len = Math.hypot(slope, 1);
        nz = -slope / len;
        ny = 1 / len;
      }
    } else {
      // Smooth circular/quadratic transition curve
      const rawT =
        s.axis === 'x'
          ? (x - s.minX) / Math.max(0.001, s.maxX - s.minX)
          : (z - s.minZ) / Math.max(0.001, s.maxZ - s.minZ);
      const t = s.dir === 1 ? rawT : 1 - rawT;
      const tc = Math.max(0, Math.min(1, t));
      // Quarter-circle profile: y = baseY + H * (1 - sqrt(1 - tc^2)) approx or smooth power
      const angle = tc * Math.PI * 0.46;
      sy = s.baseY + s.height * (1 - Math.cos(angle));
      const span = s.axis === 'x' ? s.maxX - s.minX : s.maxZ - s.minZ;
      const dYdT = s.height * (Math.PI * 0.46) * Math.sin(angle);
      const slope = (dYdT / Math.max(0.001, span)) * (s.dir === 1 ? 1 : -1);
      const len = Math.hypot(slope, 1);
      if (s.axis === 'x') {
        nx = -slope / len;
        ny = 1 / len;
      } else {
        nz = -slope / len;
        ny = 1 / len;
      }
    }

    if (sy <= currentY + stepUp && sy > bestY) {
      bestY = sy;
      bestNx = nx;
      bestNy = ny;
      bestNz = nz;
    }
  }

  if (bestY < -900) {
    return { y: -10, nx: 0, ny: 1, nz: 0 };
  }
  return { y: bestY, nx: bestNx, ny: bestNy, nz: bestNz };
}

export function buildOpenWorld(anisotropy = 4, isSoftwareGl = false): WorldData {
  const root = new THREE.Group();
  const surfaces: PlaySurface[] = [];
  const colliders: SolidCollider[] = [];
  const rails: GrindRail[] = [];
  const ceilings: CeilingVolume[] = [];
  const nightLampMats: THREE.MeshStandardMaterial[] = [];
  const buildingEmissiveMats: THREE.MeshStandardMaterial[] = [];
  const nightLights: THREE.PointLight[] = [];
  const disposables: { dispose: () => void }[] = [];

  // Shared Textures
  const asphaltTex = createAsphaltTexture(anisotropy);
  const concreteTex = createConcreteTexture('#bcb7ab', 14, anisotropy);
  const plazaTex = createConcreteTexture('#cfc8ba', 10, anisotropy);
  const skateParkTex = createConcreteTexture('#c6c3ba', 12, anisotropy);
  const woodTex = createWoodBoardwalkTexture(anisotropy);
  const garageTex = createGarageFloorTexture(anisotropy);
  disposables.push(asphaltTex, concreteTex, plazaTex, skateParkTex, woodTex, garageTex);

  // Shared Materials (varied roughness & metalness)
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.92,
    metalness: 0.02,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: concreteTex,
    roughness: 0.88,
    metalness: 0.02,
  });
  const plazaMat = new THREE.MeshStandardMaterial({
    map: plazaTex,
    roughness: 0.84,
    metalness: 0.02,
  });
  const skateConcreteMat = new THREE.MeshStandardMaterial({
    map: skateParkTex,
    roughness: 0.72,
    metalness: 0.04,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.86,
    metalness: 0.02,
  });
  const garageFloorMat = new THREE.MeshStandardMaterial({
    map: garageTex,
    roughness: 0.76,
    metalness: 0.05,
  });
  const darkConcreteMat = new THREE.MeshStandardMaterial({
    color: '#46494e',
    roughness: 0.88,
    metalness: 0.04,
  });
  const copingSteelMat = new THREE.MeshStandardMaterial({
    color: '#cfd5dc',
    roughness: 0.22,
    metalness: 0.92,
  });
  const redRailMat = new THREE.MeshStandardMaterial({
    color: '#D92332',
    roughness: 0.28,
    metalness: 0.75,
  });
  const hazardYellowMat = new THREE.MeshStandardMaterial({
    color: '#e0a928',
    roughness: 0.55,
    metalness: 0.12,
  });
  const paintWhiteMat = new THREE.MeshStandardMaterial({
    color: '#e9e6dc',
    roughness: 0.78,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const benchWoodMat = new THREE.MeshStandardMaterial({
    color: '#9b6b43',
    roughness: 0.78,
    metalness: 0.02,
  });
  const lampEmissiveMat = new THREE.MeshStandardMaterial({
    color: '#fff6dc',
    emissive: '#ffcf7a',
    emissiveIntensity: 0.1,
    roughness: 0.3,
  });
  nightLampMats.push(lampEmissiveMat);

  disposables.push(
    asphaltMat,
    sidewalkMat,
    plazaMat,
    skateConcreteMat,
    woodMat,
    garageFloorMat,
    darkConcreteMat,
    copingSteelMat,
    redRailMat,
    hazardYellowMat,
    paintWhiteMat,
    benchWoodMat,
    lampEmissiveMat,
  );

  // Helpers
  const addFlatBox = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    registerSurface = true,
    registerCollider = false,
    blocksCamera = false,
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = !isSoftwareGl && h > 0.25;
    mesh.receiveShadow = true;
    root.add(mesh);
    disposables.push(geo);

    const topY = cy + h * 0.5;
    const botY = cy - h * 0.5;
    if (registerSurface) {
      surfaces.push({
        kind: 'flat',
        minX: cx - w * 0.5,
        maxX: cx + w * 0.5,
        minZ: cz - d * 0.5,
        maxZ: cz + d * 0.5,
        y: topY,
      });
    }
    if (registerCollider) {
      colliders.push({
        minX: cx - w * 0.5,
        maxX: cx + w * 0.5,
        minY: botY,
        maxY: topY,
        minZ: cz - d * 0.5,
        maxZ: cz + d * 0.5,
        blocksCamera,
      });
    }
    return mesh;
  };

  const addRamp = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    axis: 'x' | 'z',
    yStart: number,
    yEnd: number,
    mat: THREE.Material,
    solidSideWalls = true,
  ) => {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const base = Math.min(yStart, yEnd) - 0.12;
    // Build wedge BufferGeometry
    const y00 = axis === 'x' ? yStart : yStart;
    const y10 = axis === 'x' ? yEnd : yStart;
    const y01 = axis === 'x' ? yStart : yEnd;
    const y11 = axis === 'x' ? yEnd : yEnd;

    const verts = new Float32Array([
      // Top quad
      minX, y00, minZ,
      minX, y01, maxZ,
      maxX, y10, minZ,
      maxX, y10, minZ,
      minX, y01, maxZ,
      maxX, y11, maxZ,
      // Side walls
      minX, base, minZ,
      minX, y00, minZ,
      maxX, y10, minZ,
      minX, base, minZ,
      maxX, y10, minZ,
      maxX, base, minZ,

      minX, base, maxZ,
      maxX, y11, maxZ,
      minX, y01, maxZ,
      minX, base, maxZ,
      maxX, base, maxZ,
      maxX, y11, maxZ,

      minX, base, minZ,
      minX, base, maxZ,
      minX, y01, maxZ,
      minX, base, minZ,
      minX, y01, maxZ,
      minX, y00, minZ,

      maxX, base, minZ,
      maxX, y11, maxZ,
      maxX, base, maxZ,
      maxX, base, minZ,
      maxX, y10, minZ,
      maxX, y11, maxZ,
    ]);
    const uvs = new Float32Array(verts.length / 3 * 2);
    for (let i = 0; i < verts.length / 3; i++) {
      uvs[i * 2] = (verts[i * 3] - minX) / Math.max(1, w);
      uvs[i * 2 + 1] = (verts[i * 3 + 2] - minZ) / Math.max(1, d);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = !isSoftwareGl;
    root.add(mesh);
    disposables.push(geo);

    surfaces.push({
      kind: 'ramp',
      minX,
      maxX,
      minZ,
      maxZ,
      axis,
      yStart,
      yEnd,
    });

    if (solidSideWalls && Math.abs(yEnd - yStart) > 0.6) {
      // Back wall collider on the tall edge so player can't walk into underside
      if (axis === 'x') {
        const tallX = yEnd > yStart ? maxX : minX;
        colliders.push({
          minX: tallX - 0.35,
          maxX: tallX + 0.35,
          minY: base,
          maxY: Math.max(yStart, yEnd) - 0.08,
          minZ,
          maxZ,
          blocksCamera: false,
        });
      } else {
        const tallZ = yEnd > yStart ? maxZ : minZ;
        colliders.push({
          minX,
          maxX,
          minY: base,
          maxY: Math.max(yStart, yEnd) - 0.08,
          minZ: tallZ - 0.35,
          maxZ: tallZ + 0.35,
          blocksCamera: false,
        });
      }
    }
  };

  const addTransition = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    axis: 'x' | 'z',
    dir: 1 | -1,
    baseY: number,
    height: number,
    mat: THREE.Material,
    addCoping = true,
    district: DistrictId = 'skatepark',
  ) => {
    const segs = 12;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const span = axis === 'x' ? maxX - minX : maxZ - minZ;
    const ortho = axis === 'x' ? maxZ - minZ : maxX - minX;

    const getY = (t: number) => {
      const tc = dir === 1 ? t : 1 - t;
      return baseY + height * (1 - Math.cos(tc * Math.PI * 0.46));
    };

    // Build curved deck + side skirts
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const y = getY(t);
      if (axis === 'x') {
        const x = minX + span * t;
        positions.push(x, y, minZ, x, y, maxZ);
        uvs.push(t * 2, 0, t * 2, ortho * 0.25);
      } else {
        const z = minZ + span * t;
        positions.push(minX, y, z, maxX, y, z);
        uvs.push(0, t * 2, ortho * 0.25, t * 2);
      }
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (axis === 'x') {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }

    // Back vertical face & base skirt
    const backIdx = positions.length / 3;
    const tallT = dir === 1 ? 1 : 0;
    const tallY = getY(tallT);
    if (axis === 'x') {
      const tx = dir === 1 ? maxX : minX;
      positions.push(tx, baseY, minZ, tx, tallY, minZ, tx, baseY, maxZ, tx, tallY, maxZ);
      uvs.push(0, 0, 0, 1, 1, 0, 1, 1);
      if (dir === 1) indices.push(backIdx, backIdx + 1, backIdx + 2, backIdx + 1, backIdx + 3, backIdx + 2);
      else indices.push(backIdx, backIdx + 2, backIdx + 1, backIdx + 1, backIdx + 2, backIdx + 3);
    } else {
      const tz = dir === 1 ? maxZ : minZ;
      positions.push(minX, baseY, tz, minX, tallY, tz, maxX, baseY, tz, maxX, tallY, tz);
      uvs.push(0, 0, 0, 1, 1, 0, 1, 1);
      if (dir === 1) indices.push(backIdx, backIdx + 2, backIdx + 1, backIdx + 1, backIdx + 2, backIdx + 3);
      else indices.push(backIdx, backIdx + 1, backIdx + 2, backIdx + 1, backIdx + 3, backIdx + 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = !isSoftwareGl;
    root.add(mesh);
    disposables.push(geo);

    surfaces.push({
      kind: 'transition',
      minX,
      maxX,
      minZ,
      maxZ,
      axis,
      dir,
      baseY,
      height,
    });

    // Side visual walls
    const sideThick = 0.4;
    if (axis === 'x') {
      addFlatBox((minX + maxX) * 0.5, baseY + height * 0.42, minZ - sideThick * 0.5, span, height * 0.85, sideThick, darkConcreteMat, false, false);
      addFlatBox((minX + maxX) * 0.5, baseY + height * 0.42, maxZ + sideThick * 0.5, span, height * 0.85, sideThick, darkConcreteMat, false, false);
    } else {
      addFlatBox(minX - sideThick * 0.5, baseY + height * 0.42, (minZ + maxZ) * 0.5, sideThick, height * 0.85, span, darkConcreteMat, false, false);
      addFlatBox(maxX + sideThick * 0.5, baseY + height * 0.42, (minZ + maxZ) * 0.5, sideThick, height * 0.85, span, darkConcreteMat, false, false);
    }

    if (addCoping) {
      const lipY = getY(tallT) + 0.03;
      if (axis === 'x') {
        const tx = dir === 1 ? maxX : minX;
        addGrindRail(`coping_${tx}_${minZ}`, tx, lipY, minZ, tx, lipY, maxZ, 0.06, copingSteelMat, district, false);
      } else {
        const tz = dir === 1 ? maxZ : minZ;
        addGrindRail(`coping_${minX}_${tz}`, minX, lipY, tz, maxX, lipY, tz, 0.06, copingSteelMat, district, false);
      }
    }
  };

  const addGrindRail = (
    id: string,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    radius = 0.045,
    mat: THREE.Material = redRailMat,
    district: DistrictId = 'downtown',
    addPosts = true,
  ) => {
    const start = new THREE.Vector3(ax, ay, az);
    const end = new THREE.Vector3(bx, by, bz);
    const dist = start.distanceTo(end);
    const barGeo = new THREE.CylinderGeometry(radius, radius, dist, 10);
    const bar = new THREE.Mesh(barGeo, mat);
    bar.position.copy(start).lerp(end, 0.5);
    bar.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      end.clone().sub(start).normalize(),
    );
    bar.castShadow = !isSoftwareGl;
    root.add(bar);
    disposables.push(barGeo);

    if (addPosts) {
      [0.08, 0.92].forEach((t) => {
        const p = start.clone().lerp(end, t);
        const postH = Math.max(0.2, p.y - 0.0);
        const postGeo = new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, postH, 8);
        const post = new THREE.Mesh(postGeo, mat);
        post.position.set(p.x, p.y - postH * 0.5, p.z);
        post.castShadow = !isSoftwareGl;
        root.add(post);
        disposables.push(postGeo);
      });
    }

    rails.push({ id, ax, ay, az, bx, by, bz, radius, district });
  };

  const addBench = (cx: number, y: number, cz: number, rotY: number, district: DistrictId) => {
    const len = 3.2;
    const wid = 0.72;
    const seatY = y + 0.44;
    const isZ = Math.abs(Math.sin(rotY)) > 0.7;
    const w = isZ ? wid : len;
    const d = isZ ? len : wid;

    // Seat planks + metal legs
    addFlatBox(cx, seatY - 0.04, cz, w, 0.08, d, benchWoodMat, true, false);
    const legOff = len * 0.36;
    if (isZ) {
      addFlatBox(cx, y + 0.19, cz - legOff, wid * 0.8, 0.38, 0.14, darkConcreteMat, false, true);
      addFlatBox(cx, y + 0.19, cz + legOff, wid * 0.8, 0.38, 0.14, darkConcreteMat, false, true);
      addGrindRail(`bench_${cx}_${cz}`, cx, seatY + 0.01, cz - len * 0.48, cx, seatY + 0.01, cz + len * 0.48, 0.04, copingSteelMat, district, false);
    } else {
      addFlatBox(cx - legOff, y + 0.19, cz, 0.14, 0.38, wid * 0.8, darkConcreteMat, false, true);
      addFlatBox(cx + legOff, y + 0.19, cz, 0.14, 0.38, wid * 0.8, darkConcreteMat, false, true);
      addGrindRail(`bench_${cx}_${cz}`, cx - len * 0.48, seatY + 0.01, cz, cx + len * 0.48, seatY + 0.01, cz, 0.04, copingSteelMat, district, false);
    }
  };

  const addStairSet = (
    cx: number,
    cz: number,
    width: number,
    steps: number,
    stepHeight: number,
    stepDepth: number,
    axis: 'x' | 'z',
    dir: 1 | -1,
    baseY: number,
    district: DistrictId,
    withRails = true,
  ) => {
    // Visual steps + smooth ramp collision so skater rolls smoothly down/up!
    const totalRun = steps * stepDepth;
    const totalRise = steps * stepHeight;

    for (let i = 0; i < steps; i++) {
      const h = (i + 1) * stepHeight;
      const offset = (i + 0.5 - steps * 0.5) * stepDepth * dir;
      if (axis === 'z') {
        addFlatBox(cx, baseY + h * 0.5, cz + offset, width, h, stepDepth + 0.02, plazaMat, false, false);
      } else {
        addFlatBox(cx + offset, baseY + h * 0.5, cz, stepDepth + 0.02, h, width, plazaMat, false, false);
      }
    }

    // Smooth slope proxy for skate physics over stairs
    if (axis === 'z') {
      const minZ = cz - totalRun * 0.5;
      const maxZ = cz + totalRun * 0.5;
      surfaces.push({
        kind: 'ramp',
        minX: cx - width * 0.5,
        maxX: cx + width * 0.5,
        minZ,
        maxZ,
        axis: 'z',
        yStart: dir === 1 ? baseY : baseY + totalRise,
        yEnd: dir === 1 ? baseY + totalRise : baseY,
      });
      if (withRails) {
        const y0 = (dir === 1 ? baseY : baseY + totalRise) + 0.62;
        const y1 = (dir === 1 ? baseY + totalRise : baseY) + 0.62;
        addGrindRail(`stair_l_${cx}_${cz}`, cx - width * 0.48, y0, minZ, cx - width * 0.48, y1, maxZ, 0.045, copingSteelMat, district, true);
        addGrindRail(`stair_r_${cx}_${cz}`, cx + width * 0.48, y0, minZ, cx + width * 0.48, y1, maxZ, 0.045, copingSteelMat, district, true);
      }
    } else {
      const minX = cx - totalRun * 0.5;
      const maxX = cx + totalRun * 0.5;
      surfaces.push({
        kind: 'ramp',
        minX,
        maxX,
        minZ: cz - width * 0.5,
        maxZ: cz + width * 0.5,
        axis: 'x',
        yStart: dir === 1 ? baseY : baseY + totalRise,
        yEnd: dir === 1 ? baseY + totalRise : baseY,
      });
      if (withRails) {
        const y0 = (dir === 1 ? baseY : baseY + totalRise) + 0.62;
        const y1 = (dir === 1 ? baseY + totalRise : baseY) + 0.62;
        addGrindRail(`stair_l_${cx}_${cz}`, minX, y0, cz - width * 0.48, maxX, y1, cz - width * 0.48, 0.045, copingSteelMat, district, true);
        addGrindRail(`stair_r_${cx}_${cz}`, minX, y0, cz + width * 0.48, maxX, y1, cz + width * 0.48, 0.045, copingSteelMat, district, true);
      }
    }
  };

  const addBuilding = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    wallHex: string,
    trimHex: string,
    seed: number,
    baseY = 0,
  ) => {
    const { map, emissiveMap } = createBuildingFacadeTextures(wallHex, trimHex, seed, anisotropy);
    disposables.push(map, emissiveMap);

    const upperMat = new THREE.MeshStandardMaterial({
      map,
      emissiveMap,
      emissive: '#ffffff',
      emissiveIntensity: 0.0,
      roughness: 0.85,
      metalness: 0.05,
    });
    buildingEmissiveMats.push(upperMat);
    disposables.push(upperMat);

    const bGrp = new THREE.Group();
    bGrp.position.set(cx, baseY, cz);

    // 1. Ground floor retail base
    const baseH = Math.min(4.2, h * 0.25);
    const baseGeo = new THREE.BoxGeometry(w + 0.25, baseH, d + 0.25);
    const baseMesh = new THREE.Mesh(baseGeo, darkConcreteMat);
    baseMesh.position.y = baseH * 0.5;
    baseMesh.castShadow = !isSoftwareGl;
    baseMesh.receiveShadow = true;
    bGrp.add(baseMesh);
    disposables.push(baseGeo);

    // Storefront awning trim
    const awnGeo = new THREE.BoxGeometry(w + 0.7, 0.28, d + 0.7);
    const awnMesh = new THREE.Mesh(awnGeo, redRailMat);
    awnMesh.position.y = baseH + 0.12;
    bGrp.add(awnMesh);
    disposables.push(awnGeo);

    // 2. Main upper facade
    const upperH = h - baseH;
    const upperGeo = new THREE.BoxGeometry(w, upperH, d);
    const upperMesh = new THREE.Mesh(upperGeo, upperMat);
    upperMesh.position.y = baseH + upperH * 0.5;
    upperMesh.castShadow = !isSoftwareGl;
    upperMesh.receiveShadow = true;
    bGrp.add(upperMesh);
    disposables.push(upperGeo);

    // 3. Rooftop cornice & HVAC detail
    const roofGeo = new THREE.BoxGeometry(w + 0.4, 0.45, d + 0.4);
    const roofMesh = new THREE.Mesh(roofGeo, darkConcreteMat);
    roofMesh.position.y = h + 0.2;
    bGrp.add(roofMesh);
    disposables.push(roofGeo);

    const acGeo = new THREE.BoxGeometry(w * 0.28, 1.3, d * 0.28);
    const acMesh = new THREE.Mesh(acGeo, copingSteelMat);
    acMesh.position.set(w * 0.16, h + 0.9, -d * 0.14);
    bGrp.add(acMesh);
    disposables.push(acGeo);

    root.add(bGrp);

    colliders.push({
      minX: cx - w * 0.5 - 0.15,
      maxX: cx + w * 0.5 + 0.15,
      minY: baseY,
      maxY: baseY + h + 0.5,
      minZ: cz - d * 0.5 - 0.15,
      maxZ: cz + d * 0.5 + 0.15,
      blocksCamera: true,
    });
  };

  // =========================================================================
  // 0. BASE CITY GROUND & OCEAN
  // =========================================================================
  // Main connected ground plane (leaves an exact cutout for the sunken Underground Garage pit!)
  // Cutout box: x in [24, 106], z in [22, 96]
  addFlatBox(-53, -0.5, -2.5, 154, 1.0, 255, asphaltMat, true, false); // West side x: [-130..24]
  addFlatBox(126, -0.5, -2.5, 40, 1.0, 255, asphaltMat, true, false); // East side x: [106..146]
  addFlatBox(65, -0.5, -54, 82, 1.0, 152, asphaltMat, true, false); // North of garage z: [-130..22]
  addFlatBox(65, -0.5, 110.5, 82, 1.0, 29, asphaltMat, true, false); // South of garage z: [96..125]

  // Animated Ocean Water Plane extending to horizon
  const oceanUniforms = { uTime: { value: 0 } };
  const oceanGeo = new THREE.PlaneGeometry(1400, 1400, 64, 64);
  oceanGeo.rotateX(-Math.PI * 0.5);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: '#1b5a7a',
    roughness: 0.22,
    metalness: 0.35,
  });
  oceanMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = oceanUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.y += sin(transformed.x * 0.09 + uTime * 1.4) * 0.18 + cos(transformed.z * 0.08 + uTime * 1.1) * 0.16;`,
      );
  };
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.set(180, -1.65, 180);
  oceanMesh.receiveShadow = true;
  root.add(oceanMesh);
  disposables.push(oceanGeo, oceanMat);

  // Outer West & North city perimeter hills/retaining greenery so world doesn't end in raw void
  addFlatBox(-142, 4, -5, 24, 8, 280, darkConcreteMat, false, true, true);
  addFlatBox(15, 4, -142, 320, 8, 24, darkConcreteMat, false, true, true);

  // =========================================================================
  // 1. DOWNTOWN (x: [-115, 15], z: [-115, 15])
  // =========================================================================
  // Road lane dashes
  for (let z = -112; z <= 104; z += 12) {
    addFlatBox(-8, 0.015, z, 0.35, 0.01, 5.5, paintWhiteMat, false, false);
  }
  for (let x = -112; x <= 112; x += 12) {
    addFlatBox(x, 0.015, -8, 5.5, 0.01, 0.35, paintWhiteMat, false, false);
  }

  // Downtown Sidewalk Blocks (y = 0.20m)
  addFlatBox(-38, 0.1, -36, 46, 0.2, 46, sidewalkMat, true, false);
  addFlatBox(-86, 0.1, -36, 42, 0.2, 46, sidewalkMat, true, false);
  addFlatBox(-38, 0.1, -86, 46, 0.2, 46, sidewalkMat, true, false);
  addFlatBox(-86, 0.1, -86, 42, 0.2, 46, sidewalkMat, true, false);

  // Curbs/ramps onto sidewalks for smooth riding
  addRamp(-15, -13.5, -59, -13, 'x', 0.2, 0.0, sidewalkMat, false);
  addRamp(-61, -59.5, -59, -13, 'x', 0.0, 0.2, sidewalkMat, false);

  // Downtown Buildings (dense urban skyline)
  addBuilding(-94, -94, 24, 24, 26, '#8b4b3c', '#5e3229', 11);
  addBuilding(-48, -94, 22, 22, 32, '#4c5259', '#2e3237', 12);
  addBuilding(-22, -96, 18, 18, 22, '#a7957c', '#736552', 13);
  addBuilding(-96, -48, 22, 24, 28, '#5f6770', '#393e45', 14);
  addBuilding(-96, -20, 20, 18, 19, '#9f7b58', '#6e5237', 15);
  addBuilding(-22, -72, 16, 16, 20, '#3e444b', '#23272b', 16);
  addBuilding(-54, -74, 18, 16, 24, '#7b4c42', '#4c2c26', 17);
  addBuilding(-74, -22, 16, 16, 17, '#89857b', '#55524b', 18);
  addBuilding(2, -95, 18, 20, 23, '#525c67', '#2f363e', 19);

  // Downtown Plaza Feature (Target of Challenge 1: Downtown Stair Gap!)
  addFlatBox(-36, 0.525, -43, 18, 0.65, 18, plazaMat, true, false); // upper terrace y = 0.85
  addStairSet(-36, -31.5, 12, 5, 0.13, 0.7, 'z', -1, 0.2, 'downtown', true);
  // Plaza ledges & benches
  addFlatBox(-48, 0.42, -22, 2.2, 0.44, 10, plazaMat, true, false);
  addGrindRail('dt_ledge_1', -47.0, 0.65, -26.8, -47.0, 0.65, -17.2, 0.04, copingSteelMat, 'downtown', false);
  addFlatBox(-24, 0.42, -22, 2.2, 0.44, 10, plazaMat, true, false);
  addGrindRail('dt_ledge_2', -25.0, 0.65, -26.8, -25.0, 0.65, -17.2, 0.04, copingSteelMat, 'downtown', false);

  addBench(-36, 0.2, -18, 0, 'downtown');
  addBench(-68, 0.2, -46, Math.PI * 0.5, 'downtown');
  addBench(-68, 0.2, -26, Math.PI * 0.5, 'downtown');
  addBench(-18, 0.2, -48, Math.PI * 0.5, 'downtown');
  addGrindRail('dt_flat_1', -30, 0.52, -56, -20, 0.52, -56, 0.045, redRailMat, 'downtown', true);

  // =========================================================================
  // 2. SKATE PARK (x: [15, 125], z: [-115, 15])
  // =========================================================================
  // Seamless concrete park slab
  addFlatBox(69, 0.04, -52, 104, 0.08, 114, skateConcreteMat, true, false);
  // Smooth perimeter entry banks into park
  addRamp(15, 17, -108, 5, 'x', 0.0, 0.08, skateConcreteMat, false);
  addRamp(17, 121, 5, 7, 'z', 0.08, 0.0, skateConcreteMat, false);

  // Halfpipe (x: 74..108, z: -84..-48)
  addTransition(74, 83, -84, -48, 'x', -1, 0.08, 3.0, skateConcreteMat, true, 'skatepark');
  addFlatBox(91, 0.05, -66, 16, 0.1, 36, skateConcreteMat, true, false);
  addTransition(99, 108, -84, -48, 'x', 1, 0.08, 3.0, skateConcreteMat, true, 'skatepark');
  // Halfpipe top decks
  addFlatBox(71.5, 1.54, -66, 5, 3.08, 36, darkConcreteMat, true, false);
  addFlatBox(110.5, 1.54, -66, 5, 3.08, 36, darkConcreteMat, true, false);

  // North & South Facing Quarterpipes
  addTransition(36, 66, -102, -93, 'z', -1, 0.08, 2.3, skateConcreteMat, true, 'skatepark');
  addFlatBox(51, 1.19, -104, 30, 2.38, 4, darkConcreteMat, true, false);
  addTransition(36, 66, -16, -7, 'z', 1, 0.08, 2.1, skateConcreteMat, true, 'skatepark');
  addFlatBox(51, 1.09, -5, 30, 2.18, 4, darkConcreteMat, true, false);

  // Central Funbox / Pyramid + Hubba + Rails
  addFlatBox(48, 0.54, -56, 12, 1.08, 12, plazaMat, true, false);
  addRamp(36, 42, -62, -50, 'x', 0.08, 1.08, skateConcreteMat, false);
  addRamp(54, 60, -62, -50, 'x', 1.08, 0.08, skateConcreteMat, false);
  addRamp(42, 54, -68, -62, 'z', 0.08, 1.08, skateConcreteMat, false);
  addRamp(42, 54, -50, -44, 'z', 1.08, 0.08, skateConcreteMat, false);

  // Funbox Center Down-Rail & Hubba Ledge
  addGrindRail('sp_funbox_rail', 43, 1.38, -56, 53, 1.38, -56, 0.045, redRailMat, 'skatepark', true);
  addGrindRail('sp_down_rail', 54, 1.38, -49, 60, 0.48, -42, 0.045, copingSteelMat, 'skatepark', true);

  // Launch Kickers & Multi-Height Platforms
  addRamp(24, 30, -40, -32, 'z', 0.08, 1.15, skateConcreteMat, true);
  addFlatBox(27, 0.65, -26, 8, 1.3, 10, plazaMat, true, false);
  addFlatBox(86, 0.45, -26, 14, 0.9, 12, plazaMat, true, false);
  addRamp(73, 79, -32, -20, 'x', 0.08, 0.9, skateConcreteMat, false);
  addGrindRail('sp_long_rail_1', 26, 0.56, -78, 52, 0.56, -78, 0.045, redRailMat, 'skatepark', true);
  addGrindRail('sp_long_rail_2', 74, 0.56, -12, 98, 0.56, -12, 0.045, copingSteelMat, 'skatepark', true);
  addGrindRail('sp_elevated_rail', 80, 1.25, -26, 92, 1.25, -26, 0.045, redRailMat, 'skatepark', true);

  // =========================================================================
  // 3. SCHOOL & PLAZA (x: [-115, 15], z: [15, 115])
  // =========================================================================
  addFlatBox(-48, 0.06, 62, 118, 0.12, 94, plazaMat, true, false);
  addRamp(-107, 11, 13, 15, 'z', 0.0, 0.12, plazaMat, false);

  // Main School Building + Covered Colonnade Breezeway (x: [-106..-62], z: [34..92])
  addBuilding(-90, 63, 30, 54, 16, '#9e5c45', '#6e3d2d', 31, 0.12);
  // Breezeway porch roof & columns (ride-through corridor!)
  addFlatBox(-68, 4.4, 63, 14, 0.6, 48, darkConcreteMat, true, false);
  for (let pz = 42; pz <= 84; pz += 14) {
    addFlatBox(-62, 2.1, pz, 1.1, 4.2, 1.1, plazaMat, false, true, false);
  }
  // Upper school terrace & iconic 8-stair double handrail set (Challenge 3!)
  addFlatBox(-66, 0.56, 63, 16, 0.88, 44, plazaMat, true, false); // top y = 1.0
  addStairSet(-54.8, 63, 16, 8, 0.11, 0.8, 'x', -1, 0.12, 'school', true);
  // Extra school yard flatbar & long benches
  addGrindRail('sch_flat_rail', -38, 0.55, 36, -16, 0.55, 36, 0.045, redRailMat, 'school', true);
  addGrindRail('sch_gap_rail', -38, 0.55, 52, -16, 0.55, 52, 0.045, copingSteelMat, 'school', true);

  // Campus manual pads & concrete benches
  addFlatBox(-30, 0.25, 26, 14, 0.26, 4.5, skateConcreteMat, true, false);
  addFlatBox(-14, 0.34, 44, 6, 0.44, 12, skateConcreteMat, true, false);
  addBench(-44, 0.12, 30, 0, 'school');
  addBench(-44, 0.12, 92, 0, 'school');
  addBench(-12, 0.12, 24, Math.PI * 0.5, 'school');

  // School Basketball / Sports Court (x: [-46..-6], z: [64..102])
  const courtMat = new THREE.MeshStandardMaterial({
    color: '#3c6b58',
    roughness: 0.82,
    metalness: 0.02,
  });
  disposables.push(courtMat);
  addFlatBox(-26, 0.125, 83, 38, 0.02, 26, courtMat, true, false);
  // Court key lines
  addFlatBox(-26, 0.14, 70.3, 37.2, 0.01, 0.2, paintWhiteMat, false, false);
  addFlatBox(-26, 0.14, 95.7, 37.2, 0.01, 0.2, paintWhiteMat, false, false);
  addFlatBox(-26, 0.14, 83, 0.2, 0.01, 25.4, paintWhiteMat, false, false);
  // Hoops (collidable poles + backboards)
  [-44.5, -7.5].forEach((hx) => {
    const dir = hx < -25 ? 1 : -1;
    addFlatBox(hx, 1.8, 83, 0.25, 3.4, 0.25, copingSteelMat, false, true, false);
    addFlatBox(hx + dir * 0.6, 3.3, 83, 0.12, 1.2, 1.8, paintWhiteMat, false, false);
    addFlatBox(hx + dir * 0.95, 2.95, 83, 0.55, 0.06, 0.55, redRailMat, false, false);
  });

  // =========================================================================
  // 4. UNDERGROUND PARKING GARAGE (x: [24, 106], z: [22, 96], subfloor y = -3.0)
  // =========================================================================
  // Sub-level floor
  addFlatBox(65, -3.1, 59, 84, 0.2, 76, garageFloorMat, true, false);

  // Perimeter retaining walls around sunken pit (solid colliders with openings for ramps!)
  // West wall (z: 42..96) & North-West ramp gap (z: 22..42)
  addFlatBox(23.5, -1.5, 69, 1.0, 3.2, 54, darkConcreteMat, false, true, true);
  // North wall (x: 40..106) & ramp gap (x: 24..40)
  addFlatBox(73, -1.5, 21.5, 66, 3.2, 1.0, darkConcreteMat, false, true, true);
  // East wall (z: 22..72) & South-East ramp gap (z: 72..96)
  addFlatBox(106.5, -1.5, 47, 1.0, 3.2, 50, darkConcreteMat, false, true, true);
  // South wall (x: 24..88) & ramp gap (x: 88..106)
  addFlatBox(56, -1.5, 96.5, 64, 3.2, 1.0, darkConcreteMat, false, true, true);

  // Entry Ramp NW (x: 26..39, z: 22..44, descends from y=0 at z=22 to y=-3.0 at z=44)
  addRamp(26, 39, 22, 44, 'z', 0.0, -3.0, skateConcreteMat, false);
  // Exit Ramp SE (x: 89..103, z: 72..96, descends from y=-3.0 at z=72 to y=0 at z=96)
  addRamp(89, 103, 72, 96, 'z', -3.0, 0.0, skateConcreteMat, false);

  // Underground skate obstacles: Central Spine Kicker + Concrete Wheel-Stops + Rail
  addRamp(58, 64, 52, 66, 'x', -3.0, -2.0, skateConcreteMat, false);
  addRamp(64, 70, 52, 66, 'x', -2.0, -3.0, skateConcreteMat, false);
  addGrindRail('gar_rail_1', 46, -2.55, 50, 46, -2.55, 68, 0.045, hazardYellowMat, 'garage', true);
  addGrindRail('gar_rail_2', 80, -2.55, 46, 80, -2.55, 64, 0.045, redRailMat, 'garage', true);

  // Concrete parking wheel-stops (ollie/manual pads)
  for (let px = 42; px <= 82; px += 12) {
    addFlatBox(px, -2.9, 30, 3.4, 0.2, 0.45, hazardYellowMat, true, false);
    addFlatBox(px, -2.9, 88, 3.4, 0.2, 0.45, hazardYellowMat, true, false);
  }

  // Concrete Pillars inside Garage (with yellow hazard collars)
  const pillarCoords = [
    [44, 38], [65, 38], [86, 38],
    [44, 59], [86, 59],
    [44, 80], [65, 80], [86, 80],
  ];
  for (const [px, pz] of pillarCoords) {
    addFlatBox(px, -0.3, pz, 1.3, 5.4, 1.3, darkConcreteMat, false, true, false);
    addFlatBox(px, -2.55, pz, 1.42, 0.9, 1.42, hazardYellowMat, false, false);
  }

  // Garage Overhead Deck / Rooftop Parking (y = +2.4m) with central Atrium Lightwell (x: 54..76, z: 48..70)
  // 4 slabs around the open center lightwell so sunlight & sky enter the underground garage!
  addFlatBox(65, 2.2, 35, 84, 0.4, 26, darkConcreteMat, true, false); // North roof z: 22..48
  addFlatBox(65, 2.2, 83, 84, 0.4, 26, darkConcreteMat, true, false); // South roof z: 70..96
  addFlatBox(39, 2.2, 59, 30, 0.4, 22, darkConcreteMat, true, false); // West roof x: 24..54
  addFlatBox(91, 2.2, 59, 30, 0.4, 22, darkConcreteMat, true, false); // East roof x: 76..106

  // Register ceiling volumes so skater & camera stay safely under roof when inside
  ceilings.push(
    { minX: 24, maxX: 106, minZ: 22, maxZ: 48, bottomY: 2.0, topY: 2.4 },
    { minX: 24, maxX: 106, minZ: 70, maxZ: 96, bottomY: 2.0, topY: 2.4 },
    { minX: 24, maxX: 54, minZ: 48, maxZ: 70, bottomY: 2.0, topY: 2.4 },
    { minX: 76, maxX: 106, minZ: 48, maxZ: 70, bottomY: 2.0, topY: 2.4 },
  );

  // Rooftop Access Ramp along East side (x: 107..116, z: 24..54, rises y=0 -> y=2.4)
  addRamp(107, 116, 24, 54, 'z', 2.4, 0.0, skateConcreteMat, true);
  addFlatBox(111.5, 1.2, 23, 9, 2.4, 4, darkConcreteMat, true, false);
  // Rooftop coping rail around atrium lightwell!
  addGrindRail('gar_roof_rail', 54, 2.45, 48, 76, 2.45, 48, 0.045, copingSteelMat, 'garage', false);

  // Artificial fluorescent strip lighting inside garage (always active, brighter at night)
  const tubeMat = new THREE.MeshStandardMaterial({
    color: '#eef6ff',
    emissive: '#cce5ff',
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  disposables.push(tubeMat);
  for (let gz = 34; gz <= 84; gz += 25) {
    for (let gx = 40; gx <= 90; gx += 25) {
      if (gx > 52 && gx < 78 && gz > 46 && gz < 72) continue;
      const tubeGeo = new THREE.BoxGeometry(4.2, 0.12, 0.35);
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      tube.position.set(gx, 1.94, gz);
      root.add(tube);
      disposables.push(tubeGeo);
    }
  }
  const garageLight1 = new THREE.PointLight('#d8ebff', 22, 42, 1.5);
  garageLight1.position.set(45, 1.4, 60);
  root.add(garageLight1);
  const garageLight2 = new THREE.PointLight('#d8ebff', 22, 42, 1.5);
  garageLight2.position.set(85, 1.4, 60);
  root.add(garageLight2);

  // =========================================================================
  // 5. COASTAL ROAD & BOARDWALK (East x: 122..152 & South z: 112..132)
  // =========================================================================
  // Coastal Asphalt Boulevard (East)
  addFlatBox(131, 0.02, 2, 16, 0.04, 240, asphaltMat, true, false);
  for (let cz = -110; cz <= 110; cz += 14) {
    addFlatBox(131, 0.045, cz, 0.35, 0.01, 6, paintWhiteMat, false, false);
  }
  // Elevated Wooden Coastal Boardwalk Promenade (y = 0.32m)
  addFlatBox(145.5, 0.16, 2, 13, 0.32, 244, woodMat, true, false);
  addRamp(137.5, 139, -110, 110, 'x', 0.04, 0.32, concreteTex ? sidewalkMat : darkConcreteMat, false);

  // South Coastal Promenade (z: 114..132)
  addFlatBox(16, 0.16, 123, 272, 0.32, 18, woodMat, true, false);
  addRamp(-115, 135, 112.5, 114, 'z', 0.04, 0.32, sidewalkMat, false);

  // Concrete Seawall + Long Coastal Grind Rails!
  addFlatBox(152.2, 0.25, 2, 1.2, 0.9, 250, plazaMat, true, true, false);
  addGrindRail('coast_rail_e1', 151.4, 0.72, -90, 151.4, 0.72, 20, 0.045, copingSteelMat, 'coast', true);
  addGrindRail('coast_rail_e2', 151.4, 0.72, 30, 151.4, 0.72, 118, 0.045, copingSteelMat, 'coast', true);

  addFlatBox(16, 0.25, 132.2, 274, 0.9, 1.2, plazaMat, true, true, false);
  addGrindRail('coast_rail_s1', -95, 0.72, 131.4, 15, 0.72, 131.4, 0.045, copingSteelMat, 'coast', true);
  addGrindRail('coast_rail_s2', 35, 0.72, 131.4, 135, 0.72, 131.4, 0.045, copingSteelMat, 'coast', true);

  // Coastal Launch Banks & Benches
  addRamp(141, 148, -48, -40, 'z', 0.32, 1.25, plazaMat, true);
  addRamp(141, 148, 35, 43, 'z', 1.25, 0.32, plazaMat, true);
  addBench(143, 0.32, -12, Math.PI * 0.5, 'coast');
  addBench(143, 0.32, 68, Math.PI * 0.5, 'coast');
  addBench(68, 0.32, 124, 0, 'coast');
  addBench(-30, 0.32, 124, 0, 'coast');

  // =========================================================================
  // INSTANCED TREES, PALM TREES & STREETLIGHTS (High Density + Fast Draw Calls)
  // =========================================================================
  const dummy = new THREE.Object3D();

  // 1. Urban Street Trees (Downtown & School)
  const urbanTreeCoords: [number, number, number][] = [
    [-64, 0.2, -55], [-64, 0.2, -32], [-64, 0.2, -16],
    [-16, 0.2, -56], [-16, 0.2, -20], [-42, 0.2, -64],
    [-76, 0.2, -64], [-24, 0.2, -15], [-52, 0.2, -15],
    [-50, 0.12, 22], [-22, 0.12, 22], [-6, 0.12, 34],
    [-6, 0.12, 56], [-52, 0.12, 102], [-20, 0.12, 102],
  ];
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 2.8, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5b4331', roughness: 0.9 });
  const leafGeo = new THREE.DodecahedronGeometry(1.55, 1);
  const leafMat = new THREE.MeshStandardMaterial({ color: '#457242', roughness: 0.85 });
  disposables.push(trunkGeo, trunkMat, leafGeo, leafMat);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, urbanTreeCoords.length);
  const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, urbanTreeCoords.length);
  trunkInst.castShadow = !isSoftwareGl;
  leafInst.castShadow = !isSoftwareGl;

  urbanTreeCoords.forEach(([tx, ty, tz], i) => {
    const sc = 0.88 + ((i * 37) % 10) * 0.025;
    dummy.position.set(tx, ty + 1.4 * sc, tz);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, ty + 3.4 * sc, tz);
    dummy.scale.set(sc * 1.1, sc * 0.95, sc * 1.1);
    dummy.updateMatrix();
    leafInst.setMatrixAt(i, dummy.matrix);
    leafInst.setColorAt(i, new THREE.Color().setHSL(0.31 + (i % 3) * 0.02, 0.34, 0.34 + (i % 4) * 0.03));

    colliders.push({
      minX: tx - 0.35,
      maxX: tx + 0.35,
      minY: ty,
      maxY: ty + 3.0,
      minZ: tz - 0.35,
      maxZ: tz + 0.35,
      blocksCamera: false,
    });
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  leafInst.instanceMatrix.needsUpdate = true;
  if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  leafInst.computeBoundingSphere();
  root.add(trunkInst, leafInst);

  // 2. Coastal Palm Trees (East & South Boardwalk)
  const palmCoords: [number, number, number][] = [];
  for (let pz = -98; pz <= 106; pz += 24) {
    palmCoords.push([140.2, 0.32, pz]);
  }
  for (let px = -98; px <= 116; px += 26) {
    palmCoords.push([px, 0.32, 117.2]);
  }
  const palmTrunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 5.4, 7);
  const palmLeafGeo = new THREE.ConeGeometry(2.1, 1.3, 6);
  const palmLeafMat = new THREE.MeshStandardMaterial({ color: '#4c8544', roughness: 0.8 });
  disposables.push(palmTrunkGeo, palmLeafGeo, palmLeafMat);

  const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, trunkMat, palmCoords.length);
  const palmCrownInst = new THREE.InstancedMesh(palmLeafGeo, palmLeafMat, palmCoords.length);
  palmTrunkInst.castShadow = !isSoftwareGl;
  palmCrownInst.castShadow = !isSoftwareGl;

  palmCoords.forEach(([px, py, pz], i) => {
    const lean = ((i % 2 === 0 ? 1 : -1) * 0.08);
    dummy.position.set(px, py + 2.65, pz);
    dummy.rotation.set(lean, i * 1.1, lean * 0.5);
    dummy.scale.setScalar(0.92 + (i % 3) * 0.08);
    dummy.updateMatrix();
    palmTrunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px + lean * 2.2, py + 5.3, pz + lean * 1.2);
    dummy.rotation.set(0.1, i * 0.9, Math.PI);
    dummy.scale.set(1.15, 0.6, 1.15);
    dummy.updateMatrix();
    palmCrownInst.setMatrixAt(i, dummy.matrix);

    colliders.push({
      minX: px - 0.3,
      maxX: px + 0.3,
      minY: py,
      maxY: py + 4.5,
      minZ: pz - 0.3,
      maxZ: pz + 0.3,
      blocksCamera: false,
    });
  });
  palmTrunkInst.instanceMatrix.needsUpdate = true;
  palmCrownInst.instanceMatrix.needsUpdate = true;
  palmTrunkInst.computeBoundingSphere();
  palmCrownInst.computeBoundingSphere();
  root.add(palmTrunkInst, palmCrownInst);

  // 3. Instanced Streetlights across Downtown, School, Skate Park, and Coast
  const lampCoords: [number, number, number, number][] = [
    [-12, 0, -90, 0], [-12, 0, -50, 0], [-12, 0, -16, 0],
    [-60, 0.2, -55, Math.PI], [-60, 0.2, -20, Math.PI],
    [18, 0.08, -80, 0], [18, 0.08, -30, 0], [116, 0.08, -80, Math.PI],
    [-55, 0.12, 18, 0], [-10, 0.12, 42, Math.PI], [-10, 0.12, 86, Math.PI],
    [138, 0.04, -75, Math.PI], [138, 0.04, -25, Math.PI],
    [138, 0.04, 25, Math.PI], [138, 0.04, 75, Math.PI],
    [20, 0.32, 115, -Math.PI * 0.5], [-40, 0.32, 115, -Math.PI * 0.5],
  ];
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 5.4, 7);
  const armGeo = new THREE.BoxGeometry(1.3, 0.1, 0.12);
  const bulbGeo = new THREE.BoxGeometry(0.55, 0.14, 0.32);
  disposables.push(poleGeo, armGeo, bulbGeo);

  const poleInst = new THREE.InstancedMesh(poleGeo, darkConcreteMat, lampCoords.length);
  const armInst = new THREE.InstancedMesh(armGeo, darkConcreteMat, lampCoords.length);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, lampEmissiveMat, lampCoords.length);

  lampCoords.forEach(([lx, ly, lz, rotY], i) => {
    dummy.position.set(lx, ly + 2.7, lz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    const dx = Math.cos(rotY) * 0.6;
    const dz = -Math.sin(rotY) * 0.6;
    dummy.position.set(lx + dx, ly + 5.35, lz + dz);
    dummy.updateMatrix();
    armInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx + dx * 1.65, ly + 5.26, lz + dz * 1.65);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);

    colliders.push({
      minX: lx - 0.18,
      maxX: lx + 0.18,
      minY: ly,
      maxY: ly + 5.2,
      minZ: lz - 0.18,
      maxZ: lz + 0.18,
      blocksCamera: false,
    });
  });
  poleInst.instanceMatrix.needsUpdate = true;
  armInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poleInst.computeBoundingSphere();
  armInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  root.add(poleInst, armInst, bulbInst);

  // Nighttime real point light pools at iconic skate zones (toggled on at night)
  const nightPoolSpots: [number, number, number][] = [
    [-36, 5.5, -30], // Downtown Plaza
    [52, 5.5, -56],  // Skate Park Funbox
    [91, 6.0, -66],  // Halfpipe
    [-48, 5.5, 63],  // School Stairs
    [144, 5.5, 0],   // Coastal Boardwalk
  ];
  nightPoolSpots.forEach(([nx, ny, nz]) => {
    const pl = new THREE.PointLight('#ffca7a', 0, 38, 1.4);
    pl.position.set(nx, ny, nz);
    root.add(pl);
    nightLights.push(pl);
  });

  return {
    root,
    surfaces,
    colliders,
    rails,
    ceilings,
    nightLampMats,
    buildingEmissiveMats,
    nightLights,
    oceanUniforms,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

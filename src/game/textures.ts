import * as THREE from 'three';
import { DeckGraphicId } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 4,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

// Deterministic pseudo-random helper for crisp reproducible textures
function seeded(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createAsphaltTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const rand = seeded(101);
  ctx.fillStyle = '#2b2d30';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4200; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const v = 32 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    ctx.fillRect(x, y, rand() > 0.7 ? 2 : 1, rand() > 0.7 ? 2 : 1);
  }

  // Subtle weathered tar seam
  ctx.strokeStyle = 'rgba(18,18,20,0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 96);
  ctx.lineTo(90, 99);
  ctx.lineTo(175, 94);
  ctx.lineTo(256, 97);
  ctx.stroke();

  return finalizeColorTexture(canvas, 28, 28, anisotropy);
}

export function createConcreteTexture(
  baseHex = '#b7b2a6',
  repeat = 12,
  anisotropy = 4,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const rand = seeded(202);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Fine mineral grain
  for (let i = 0; i < 3000; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright ? 'rgba(255,252,245,0.08)' : 'rgba(20,20,22,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Expansion slab joints
  ctx.strokeStyle = 'rgba(30,28,26,0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 126, 126);
  ctx.strokeRect(129, 1, 126, 126);
  ctx.strokeRect(1, 129, 126, 126);
  ctx.strokeRect(129, 129, 126, 126);

  // Subtle highlight bevel along joint
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 129);
  ctx.lineTo(256, 129);
  ctx.moveTo(129, 0);
  ctx.lineTo(129, 256);
  ctx.stroke();

  return finalizeColorTexture(canvas, repeat, repeat, anisotropy);
}

export function createWoodBoardwalkTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const rand = seeded(303);
  ctx.fillStyle = '#8b684b';
  ctx.fillRect(0, 0, 256, 256);

  const plankH = 32;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const shade = Math.floor((rand() - 0.5) * 24);
    ctx.fillStyle = `rgb(${139 + shade}, ${104 + shade}, ${75 + shade})`;
    ctx.fillRect(0, y, 256, plankH - 2);

    // Wood grain streaks
    ctx.fillStyle = 'rgba(42,26,14,0.16)';
    for (let g = 0; g < 6; g++) {
      ctx.fillRect(0, y + 4 + g * 4, 256, 1);
    }

    // Gap between planks
    ctx.fillStyle = '#3c2a1c';
    ctx.fillRect(0, y + plankH - 2, 256, 2);

    // Staggered vertical plank joint
    const jointX = ((row * 97) % 200) + 24;
    ctx.fillRect(jointX, y, 2, plankH);
  }

  return finalizeColorTexture(canvas, 6, 16, anisotropy);
}

export function createGarageFloorTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const rand = seeded(404);
  ctx.fillStyle = '#53565a';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2400; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Painted parking stall stripe & center line
  ctx.fillStyle = '#d9a426';
  ctx.fillRect(10, 0, 8, 256);
  ctx.fillRect(238, 0, 8, 256);

  ctx.fillStyle = 'rgba(244,241,232,0.5)';
  ctx.fillRect(124, 16, 8, 64);
  ctx.fillRect(124, 128, 8, 64);

  return finalizeColorTexture(canvas, 10, 10, anisotropy);
}

export function createBuildingFacadeTextures(
  wallHex: string,
  trimHex: string,
  seedVal: number,
  anisotropy = 4,
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const [canvas, ctx] = makeCanvas(256, 256);
  const [emCanvas, emCtx] = makeCanvas(256, 256);
  const rand = seeded(seedVal);

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 256, 256);

  emCtx.fillStyle = '#000000';
  emCtx.fillRect(0, 0, 256, 256);

  // Subtle horizontal concrete bands
  ctx.fillStyle = trimHex;
  for (let y = 0; y < 256; y += 64) {
    ctx.fillRect(0, y, 256, 6);
  }

  // Window grid: 4 cols x 4 rows
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = 14 + col * 60;
      const wy = 14 + row * 64;
      const ww = 36;
      const wh = 40;

      // Window frame
      ctx.fillStyle = '#202226';
      ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

      // Day glass reflection
      const lit = rand() > 0.48;
      ctx.fillStyle = lit ? '#4f6272' : '#2d3740';
      ctx.fillRect(wx, wy, ww, wh);

      // Mullion cross
      ctx.fillStyle = '#1b1d21';
      ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);

      // Night window glow
      if (lit) {
        emCtx.fillStyle = rand() > 0.35 ? '#ffd48a' : '#d8e9ff';
        emCtx.fillRect(wx, wy, ww, wh);
        emCtx.fillStyle = '#000000';
        emCtx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
      }
    }
  }

  const map = finalizeColorTexture(canvas, 2, 2, anisotropy);
  const emissiveMap = finalizeColorTexture(emCanvas, 2, 2, anisotropy);
  return { map, emissiveMap };
}

export function createGripTapeTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 512);
  const rand = seeded(777);
  ctx.fillStyle = '#151517';
  ctx.fillRect(0, 0, 128, 512);

  for (let i = 0; i < 3600; i++) {
    const x = rand() * 128;
    const y = rand() * 512;
    const g = 25 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgb(${g},${g},${g + 2})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  // Subtle cherry red skate-shop cut line near tail/nose
  ctx.fillStyle = '#D92332';
  ctx.fillRect(0, 118, 128, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createDeckGraphicTexture(
  id: DeckGraphicId,
  anisotropy = 4,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);

  if (id === 'cherry_bomb') {
    ctx.fillStyle = '#111111';
    ctx.fillRect(0, 0, 256, 512);
    // Diagonal cherry red slash
    ctx.fillStyle = '#D92332';
    ctx.beginPath();
    ctx.moveTo(0, 140);
    ctx.lineTo(256, 60);
    ctx.lineTo(256, 220);
    ctx.lineTo(0, 300);
    ctx.closePath();
    ctx.fill();
    // Ivory blocks & wordmark
    ctx.fillStyle = '#F4F1E8';
    ctx.fillRect(24, 330, 208, 44);
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 36px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KICKFLIP', 128, 365);
    ctx.fillStyle = '#F4F1E8';
    ctx.beginPath();
    ctx.arc(128, 175, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 42px sans-serif';
    ctx.fillText('02', 128, 190);
  } else if (id === 'checker_99') {
    ctx.fillStyle = '#F4F1E8';
    ctx.fillRect(0, 0, 256, 512);
    const sz = 32;
    for (let y = 0; y < 512; y += sz) {
      for (let x = 0; x < 256; x += sz) {
        if (((x / sz) + (y / sz)) % 2 === 0) {
          ctx.fillStyle = '#111111';
          ctx.fillRect(x, y, sz, sz);
        }
      }
    }
    ctx.fillStyle = '#D92332';
    ctx.fillRect(0, 210, 256, 92);
    ctx.fillStyle = '#F4F1E8';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('99', 128, 275);
  } else if (id === 'concrete_wave') {
    ctx.fillStyle = '#252a30';
    ctx.fillRect(0, 0, 256, 512);
    ctx.fillStyle = '#d9822b';
    ctx.beginPath();
    ctx.arc(128, 220, 74, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F4F1E8';
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(0, 250 + i * 26, 256, 12);
    }
    ctx.fillStyle = '#111111';
    ctx.fillRect(32, 390, 192, 38);
    ctx.fillStyle = '#F4F1E8';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PACIFIC', 128, 418);
  } else if (id === 'skull_z') {
    ctx.fillStyle = '#19191b';
    ctx.fillRect(0, 0, 256, 512);
    // Bold geometric street emblem
    ctx.fillStyle = '#F4F1E8';
    ctx.beginPath();
    ctx.arc(128, 210, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(88, 252, 80, 36);
    ctx.fillStyle = '#111111';
    ctx.beginPath();
    ctx.arc(104, 206, 15, 0, Math.PI * 2);
    ctx.arc(152, 206, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(102, 258, 10, 24);
    ctx.fillRect(123, 258, 10, 24);
    ctx.fillRect(144, 258, 10, 24);
    ctx.fillStyle = '#D92332';
    ctx.fillRect(0, 84, 256, 18);
    ctx.fillRect(0, 340, 256, 18);
  } else {
    // ivory_stripe
    ctx.fillStyle = '#F4F1E8';
    ctx.fillRect(0, 0, 256, 512);
    ctx.fillStyle = '#111111';
    ctx.fillRect(98, 0, 60, 512);
    ctx.fillStyle = '#D92332';
    ctx.fillRect(80, 0, 12, 512);
    ctx.fillRect(164, 0, 12, 512);
    ctx.fillStyle = '#F4F1E8';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KF', 128, 265);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.65)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

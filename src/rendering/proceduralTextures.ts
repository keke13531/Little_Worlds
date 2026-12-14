import * as THREE from 'three';

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

export interface TexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export interface ProceduralTextureSet {
  paperCard: TexturePair;
  paperCorrugated: TexturePair;
  paperKraft: TexturePair;
  paperEmbossed: TexturePair;
  woodBalsa: TexturePair;
  clayMatte: TexturePair;
  foliageSponge: TexturePair;
  fabricLinen: TexturePair;
  cuttingMat: THREE.CanvasTexture;
  workbenchWood: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context is unavailable for procedural textures.');
  }
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildPaperCardTextures(): TexturePair {
  const size = 256;
  const rand = createSeededRandom(101);
  const [diffCanvas, dCtx] = makeCanvas(size);
  const [bumpCanvas, bCtx] = makeCanvas(size);

  dCtx.fillStyle = '#f5f2eb';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1600; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 3 + rand() * 8;
    const angle = rand() * Math.PI * 2;
    dCtx.strokeStyle =
      rand() > 0.5 ? 'rgba(218, 206, 188, 0.36)' : 'rgba(255, 253, 248, 0.45)';
    dCtx.lineWidth = 0.8 + rand() * 0.7;
    dCtx.beginPath();
    dCtx.moveTo(x, y);
    dCtx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    dCtx.stroke();

    const bumpVal = Math.floor(110 + rand() * 38);
    bCtx.strokeStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
    bCtx.lineWidth = 1;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    bCtx.stroke();
  }

  return {
    map: configureTexture(diffCanvas, true, 2, 2),
    bumpMap: configureTexture(bumpCanvas, false, 2, 2)
  };
}

function buildPaperKraftTextures(): TexturePair {
  const size = 256;
  const rand = createSeededRandom(155);
  const [diffCanvas, dCtx] = makeCanvas(size);
  const [bumpCanvas, bCtx] = makeCanvas(size);

  dCtx.fillStyle = '#e7dac4';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2000; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 4 + rand() * 10;
    const angle = rand() * Math.PI * 2;
    dCtx.strokeStyle =
      rand() > 0.45 ? 'rgba(138, 106, 72, 0.24)' : 'rgba(244, 232, 210, 0.28)';
    dCtx.lineWidth = 1 + rand() * 0.8;
    dCtx.beginPath();
    dCtx.moveTo(x, y);
    dCtx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    dCtx.stroke();

    const bumpVal = Math.floor(104 + rand() * 52);
    bCtx.strokeStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
    bCtx.lineWidth = 1;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    bCtx.stroke();
  }

  for (let i = 0; i < 420; i += 1) {
    dCtx.fillStyle = 'rgba(102, 76, 48, 0.26)';
    dCtx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
  }

  return {
    map: configureTexture(diffCanvas, true, 2, 2),
    bumpMap: configureTexture(bumpCanvas, false, 2, 2)
  };
}

function buildCorrugatedTextures(): TexturePair {
  const size = 256;
  const rand = createSeededRandom(202);
  const [diffCanvas, dCtx] = makeCanvas(size);
  const [bumpCanvas, bCtx] = makeCanvas(size);

  const flutes = 16;
  for (let y = 0; y < size; y += 1) {
    const wave = Math.sin((y / size) * Math.PI * 2 * flutes);
    const diffShade = Math.floor(228 + wave * 22);
    dCtx.fillStyle = `rgb(${diffShade}, ${Math.floor(diffShade * 0.96)}, ${Math.floor(diffShade * 0.9)})`;
    dCtx.fillRect(0, y, size, 1);

    const bumpShade = Math.floor(128 + wave * 96);
    bCtx.fillStyle = `rgb(${bumpShade},${bumpShade},${bumpShade})`;
    bCtx.fillRect(0, y, size, 1);
  }

  for (let i = 0; i < 900; i += 1) {
    dCtx.fillStyle =
      rand() > 0.5 ? 'rgba(155, 130, 100, 0.16)' : 'rgba(255, 250, 240, 0.14)';
    dCtx.fillRect(rand() * size, rand() * size, 2 + rand() * 4, 1);
  }

  return {
    map: configureTexture(diffCanvas, true, 2, 2),
    bumpMap: configureTexture(bumpCanvas, false, 2, 2)
  };
}

function buildWoodBalsaTextures(): TexturePair {
  const size = 256;
  const rand = createSeededRandom(303);
  const [diffCanvas, dCtx] = makeCanvas(size);
  const [bumpCanvas, bCtx] = makeCanvas(size);

  dCtx.fillStyle = '#efe9de';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#848484';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 180; i += 1) {
    const y = (i / 180) * size + (rand() - 0.5) * 3;
    const thickness = 0.8 + rand() * 2.2;
    const darker = rand() > 0.45;
    dCtx.strokeStyle = darker
      ? `rgba(176, 146, 114, ${0.14 + rand() * 0.18})`
      : `rgba(255, 250, 242, ${0.18 + rand() * 0.15})`;
    dCtx.lineWidth = thickness;
    dCtx.beginPath();
    dCtx.moveTo(0, y);
    const wave = (rand() - 0.5) * 6;
    dCtx.bezierCurveTo(size * 0.33, y + wave, size * 0.66, y - wave, size, y);
    dCtx.stroke();

    const bumpVal = darker ? 102 : 148;
    bCtx.strokeStyle = `rgba(${bumpVal},${bumpVal},${bumpVal},0.45)`;
    bCtx.lineWidth = thickness;
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.bezierCurveTo(size * 0.33, y + wave, size * 0.66, y - wave, size, y);
    bCtx.stroke();
  }

  return {
    map: configureTexture(diffCanvas, true, 1, 1),
    bumpMap: configureTexture(bumpCanvas, false, 1, 1)
  };
}

function buildClayTextures(): TexturePair {
  const size = 256;
  const rand = createSeededRandom(404);
  const [diffCanvas, dCtx] = makeCanvas(size);
  const [bumpCanvas, bCtx] = makeCanvas(size);

  dCtx.fillStyle = '#f2eae2';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1100; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 2 + rand() * 6;
    dCtx.fillStyle =
      rand() > 0.5 ? 'rgba(205, 180, 162, 0.18)' : 'rgba(255, 250, 246, 0.16)';
    dCtx.beginPath();
    dCtx.arc(x, y, r, 0, Math.PI * 2);
    dCtx.fill();

    const bump = Math.floor(114 + rand() * 28);
    bCtx.fillStyle = `rgba(${bump},${bump},${bump},0.4)`;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  return {
    map: configureTexture(diffCanvas, true, 2, 2),
    bumpMap: configureTexture(bumpCanvas, false, 2, 2)
  };
}

function buildFoliageSpongeTextures(): TexturePair {
  const size = 256;
  const rand = createSeededRandom(466);
  const [diffCanvas, dCtx] = makeCanvas(size);
  const [bumpCanvas, bCtx] = makeCanvas(size);

  dCtx.fillStyle = '#dce4d2';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2200; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.5 + rand() * 4.5;
    dCtx.fillStyle =
      rand() > 0.45 ? 'rgba(92, 122, 74, 0.35)' : 'rgba(240, 248, 228, 0.32)';
    dCtx.beginPath();
    dCtx.arc(x, y, r, 0, Math.PI * 2);
    dCtx.fill();

    const bump = rand() > 0.5 ? 205 : 65;
    bCtx.fillStyle = `rgba(${bump},${bump},${bump},0.55)`;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  return {
    map: configureTexture(diffCanvas, true, 2, 2),
    bumpMap: configureTexture(bumpCanvas, false, 2, 2)
  };
}

function buildCuttingMatTexture(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size);

  ctx.fillStyle = '#476857';
  ctx.fillRect(0, 0, size, size);

  const step = 32;
  ctx.strokeStyle = 'rgba(235, 242, 228, 0.22)';
  ctx.lineWidth = 1;
  for (let i = step; i < size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 18);
    ctx.lineTo(i, size - 18);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(18, i);
    ctx.lineTo(size - 18, i);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(244, 247, 236, 0.42)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(18, 18, size - 36, size - 36);
  for (let i = step * 4; i < size; i += step * 4) {
    ctx.beginPath();
    ctx.moveTo(i, 18);
    ctx.lineTo(i, size - 18);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(18, i);
    ctx.lineTo(size - 18, i);
    ctx.stroke();
  }

  return configureTexture(canvas, true, 1, 1);
}

function buildWorkbenchWoodTexture(): THREE.CanvasTexture {
  const size = 512;
  const rand = createSeededRandom(505);
  const [canvas, ctx] = makeCanvas(size);

  ctx.fillStyle = '#9c7d5e';
  ctx.fillRect(0, 0, size, size);

  const planks = 4;
  const plankH = size / planks;
  for (let p = 0; p < planks; p += 1) {
    const y0 = p * plankH;
    const toneShift = (rand() - 0.5) * 14;
    ctx.fillStyle = `rgb(${Math.floor(156 + toneShift)}, ${Math.floor(124 + toneShift)}, ${Math.floor(92 + toneShift)})`;
    ctx.fillRect(0, y0, size, plankH);

    for (let g = 0; g < 65; g += 1) {
      const gy = y0 + rand() * plankH;
      ctx.strokeStyle =
        rand() > 0.5 ? 'rgba(92, 68, 46, 0.14)' : 'rgba(210, 182, 146, 0.12)';
      ctx.lineWidth = 1 + rand() * 2;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(size, gy + (rand() - 0.5) * 4);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(72, 52, 34, 0.32)';
    ctx.fillRect(0, y0, size, 2);
  }

  return configureTexture(canvas, true, 2, 2);
}

function buildPaperEmbossedTextures(): TexturePair {
  const size = 256;
  const rand = createSeededRandom(606);
  const [diffCanvas, dCtx] = makeCanvas(size);
  const [bumpCanvas, bCtx] = makeCanvas(size);

  dCtx.fillStyle = '#f2ede3';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const step = 16;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const ox = (y / step) % 2 === 0 ? x : x + step * 0.5;
      dCtx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      dCtx.beginPath();
      dCtx.arc(ox % size, y + step * 0.5, 4.2, 0, Math.PI * 2);
      dCtx.fill();

      dCtx.strokeStyle = 'rgba(130, 118, 102, 0.14)';
      dCtx.lineWidth = 1;
      dCtx.stroke();

      bCtx.fillStyle = 'rgba(215, 215, 215, 0.72)';
      bCtx.beginPath();
      bCtx.arc(ox % size, y + step * 0.5, 4.5, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  for (let i = 0; i < 450; i += 1) {
    dCtx.fillStyle = `rgba(175, 162, 144, ${0.06 + rand() * 0.06})`;
    dCtx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
  }

  return {
    map: configureTexture(diffCanvas, true, 3, 3),
    bumpMap: configureTexture(bumpCanvas, false, 3, 3)
  };
}

function buildFabricLinenTextures(): TexturePair {
  const size = 256;
  const rand = createSeededRandom(707);
  const [diffCanvas, dCtx] = makeCanvas(size);
  const [bumpCanvas, bCtx] = makeCanvas(size);

  dCtx.fillStyle = '#ebe5dc';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7e7e7e';
  bCtx.fillRect(0, 0, size, size);

  const threadStep = 6;
  for (let i = 0; i < size; i += threadStep) {
    const shade = 215 + Math.floor((rand() - 0.5) * 18);
    dCtx.fillStyle = `rgba(${shade}, ${shade - 8}, ${shade - 16}, 0.28)`;
    dCtx.fillRect(i, 0, 2, size);
    dCtx.fillRect(0, i, size, 2);

    const bVal = (i / threadStep) % 2 === 0 ? 175 : 108;
    bCtx.fillStyle = `rgba(${bVal}, ${bVal}, ${bVal}, 0.45)`;
    bCtx.fillRect(i, 0, 3, size);
    bCtx.fillRect(0, i, size, 3);
  }

  return {
    map: configureTexture(diffCanvas, true, 4, 4),
    bumpMap: configureTexture(bumpCanvas, false, 4, 4)
  };
}

export function createProceduralTextureSet(): ProceduralTextureSet {
  const paperCard = buildPaperCardTextures();
  const paperCorrugated = buildCorrugatedTextures();
  const paperKraft = buildPaperKraftTextures();
  const paperEmbossed = buildPaperEmbossedTextures();
  const woodBalsa = buildWoodBalsaTextures();
  const clayMatte = buildClayTextures();
  const foliageSponge = buildFoliageSpongeTextures();
  const fabricLinen = buildFabricLinenTextures();
  const cuttingMat = buildCuttingMatTexture();
  const workbenchWood = buildWorkbenchWoodTexture();

  return {
    paperCard,
    paperCorrugated,
    paperKraft,
    paperEmbossed,
    woodBalsa,
    clayMatte,
    foliageSponge,
    fabricLinen,
    cuttingMat,
    workbenchWood,
    dispose: () => {
      for (const pair of [
        paperCard,
        paperCorrugated,
        paperKraft,
        paperEmbossed,
        woodBalsa,
        clayMatte,
        foliageSponge,
        fabricLinen
      ]) {
        pair.map.dispose();
        pair.bumpMap.dispose();
      }
      cuttingMat.dispose();
      workbenchWood.dispose();
    }
  };
}

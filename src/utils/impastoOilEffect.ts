// Fauvist Palette-Knife Impasto Oil Painting v3.2 — PopPet Studio Engine
// Buttery flat-topped palette-knife slabs, coherent Fauvist color planes,
// center-safe subject/background separation, refined 3D edge-bevel lighting,
// and user-paintable Eyes / Detail Brush mask for razor-sharp portrait features.

export type ImpastoPaletteId =
  | 'fauvist-vivid'
  | 'warm-expressionist'
  | 'nocturne-cobalt'
  | 'true-oil';

export interface ImpastoOilConfig {
  palette: ImpastoPaletteId;
  strokeScale: number;
  impastoRelief: number;
  fauvistMix: number;
  detailPrecision: number;
  contourInk: number;
  backgroundMood: number;
  canvasWeave: number;
  seed: number;
}

export const IMPASTO_OIL_CONFIG: ImpastoOilConfig = {
  palette: 'fauvist-vivid',
  strokeScale: 1.05,
  impastoRelief: 0.78,
  fauvistMix: 0.88,
  detailPrecision: 0.82,
  contourInk: 0.55,
  backgroundMood: 0.72,
  canvasWeave: 0.42,
  seed: 23,
};

type RgbTriplet = [number, number, number];

// Curated 4-luminance-tier gallery oil pigment palettes
const PALETTE_TIERS: Record<Exclude<ImpastoPaletteId, 'true-oil'>, RgbTriplet[][]> = {
  'fauvist-vivid': [
    [
      [24, 42, 118],
      [82, 26, 98],
      [18, 72, 92],
      [126, 22, 48],
    ],
    [
      [34, 96, 224],
      [218, 40, 62],
      [22, 168, 96],
      [158, 52, 174],
      [216, 98, 34],
    ],
    [
      [32, 206, 222],
      [138, 228, 56],
      [246, 124, 168],
      [58, 174, 244],
      [250, 162, 48],
    ],
    [
      [252, 238, 86],
      [254, 246, 218],
      [252, 198, 214],
      [168, 246, 204],
    ],
  ],
  'warm-expressionist': [
    [
      [54, 28, 30],
      [88, 34, 28],
      [38, 42, 82],
      [74, 30, 48],
    ],
    [
      [188, 60, 34],
      [216, 112, 30],
      [158, 68, 48],
      [206, 48, 52],
    ],
    [
      [242, 156, 48],
      [248, 190, 74],
      [238, 122, 84],
      [224, 166, 88],
    ],
    [
      [254, 230, 128],
      [255, 246, 214],
      [250, 210, 160],
      [255, 238, 176],
    ],
  ],
  'nocturne-cobalt': [
    [
      [16, 26, 62],
      [28, 38, 88],
      [20, 56, 78],
      [42, 28, 76],
    ],
    [
      [32, 78, 168],
      [38, 112, 168],
      [74, 70, 162],
      [28, 128, 138],
    ],
    [
      [78, 154, 218],
      [120, 168, 228],
      [228, 176, 74],
      [96, 186, 190],
    ],
    [
      [248, 230, 136],
      [222, 240, 252],
      [252, 244, 210],
      [178, 226, 248],
    ],
  ],
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  if (e1 === e0) return x >= e1 ? 1 : 0;
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const rm = (r1 + r2) * 0.5;
  return Math.sqrt(((2 + rm) * dr * dr + 4 * dg * dg + (3 - rm) * db * db) / 9);
}

function rgbHueNorm(r: number, g: number, b: number): number {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  if (d < 1e-4) return 0;
  let h = 0;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h /= 6;
  return h < 0 ? h + 1 : h;
}

function sampleMaskBilinear(
  mask: Float32Array | null | undefined,
  maskSize: number,
  nx: number,
  ny: number
): number {
  if (!mask || mask.length === 0) return 0;
  const gx = clamp(nx * (maskSize - 1), 0, maskSize - 1.001);
  const gy = clamp(ny * (maskSize - 1), 0, maskSize - 1.001);
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = Math.min(maskSize - 1, x0 + 1);
  const y1 = Math.min(maskSize - 1, y0 + 1);
  const fx = gx - x0;
  const fy = gy - y0;
  const top = mask[y0 * maskSize + x0] * (1 - fx) + mask[y0 * maskSize + x1] * fx;
  const bot = mask[y1 * maskSize + x0] * (1 - fx) + mask[y1 * maskSize + x1] * fx;
  return clamp(top * (1 - fy) + bot * fy, 0, 1);
}

function computeSubjectMask(
  src: Uint8ClampedArray,
  edgeMag: Float32Array,
  w: number,
  h: number
): Float32Array {
  const total = w * h;
  const fg = new Float32Array(total);

  let transCount = 0;
  for (let i = 3; i < src.length; i += 16) {
    if (src[i] < 240) transCount++;
  }
  if (transCount > total / 64) {
    for (let p = 0; p < total; p++) {
      fg[p] = smoothstep(0.15, 0.7, src[p * 4 + 3] / 255);
    }
    return fg;
  }

  const topR = new Float32Array(w), topG = new Float32Array(w), topB = new Float32Array(w);
  const leftR = new Float32Array(h), leftG = new Float32Array(h), leftB = new Float32Array(h);
  const rightR = new Float32Array(h), rightG = new Float32Array(h), rightB = new Float32Array(h);

  for (let x = 0; x < w; x++) {
    const i0 = x * 4;
    const i1 = (w + x) * 4;
    topR[x] = (src[i0] + src[i1]) / 510;
    topG[x] = (src[i0 + 1] + src[i1 + 1]) / 510;
    topB[x] = (src[i0 + 2] + src[i1 + 2]) / 510;
  }
  for (let y = 0; y < h; y++) {
    const l0 = y * w * 4;
    const l1 = (y * w + 1) * 4;
    leftR[y] = (src[l0] + src[l1]) / 510;
    leftG[y] = (src[l0 + 1] + src[l1 + 1]) / 510;
    leftB[y] = (src[l0 + 2] + src[l1 + 2]) / 510;

    const r0 = (y * w + w - 1) * 4;
    const r1 = (y * w + w - 2) * 4;
    rightR[y] = (src[r0] + src[r1]) / 510;
    rightG[y] = (src[r0 + 1] + src[r1 + 1]) / 510;
    rightB[y] = (src[r0 + 2] + src[r1 + 2]) / 510;
  }

  const isBgCand = new Uint8Array(total);
  for (let y = 0; y < h; y++) {
    const fy = y / Math.max(1, h - 1);
    for (let x = 0; x < w; x++) {
      const fx = x / Math.max(1, w - 1);
      const ex = (fx - 0.5) / 0.25;
      const ey = (fy - 0.52) / 0.34;
      if (ex * ex + ey * ey < 1.0) continue;

      const p = y * w + x;
      if (edgeMag[p] > 0.28) continue;

      const tw = (1 - fy) * 0.45;
      const bgR = (leftR[y] * (1 - fx) + rightR[y] * fx) * (1 - tw) + topR[x] * tw;
      const bgG = (leftG[y] * (1 - fx) + rightG[y] * fx) * (1 - tw) + topG[x] * tw;
      const bgB = (leftB[y] * (1 - fx) + rightB[y] * fx) * (1 - tw) + topB[x] * tw;
      const o = p * 4;
      const d = colorDist(src[o] / 255, src[o + 1] / 255, src[o + 2] / 255, bgR, bgG, bgB);
      if (d < 0.16) isBgCand[p] = 1;
    }
  }

  const connectedBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  const seedCell = (idx: number) => {
    if (isBgCand[idx] === 1 && connectedBg[idx] === 0) {
      connectedBg[idx] = 1;
      queue[tail++] = idx;
    }
  };
  for (let x = 0; x < w; x++) seedCell(x);
  for (let y = 0; y < Math.floor(h * 0.78); y++) {
    seedCell(y * w);
    seedCell(y * w + w - 1);
  }
  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur - cx) / w;
    if (cx > 0) seedCell(cur - 1);
    if (cx < w - 1) seedCell(cur + 1);
    if (cy > 0) seedCell(cur - w);
    if (cy < h - 1) seedCell(cur + w);
  }

  for (let p = 0; p < total; p++) {
    fg[p] = connectedBg[p] === 1 ? 0 : 1;
  }

  const tmp = new Float32Array(total);
  for (let iter = 0; iter < 3; iter++) {
    const srcArr = iter % 2 === 0 ? fg : tmp;
    const dstArr = iter % 2 === 0 ? tmp : fg;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        dstArr[i] =
          (srcArr[i - w - 1] +
            srcArr[i - w] +
            srcArr[i - w + 1] +
            srcArr[i - 1] +
            srcArr[i] * 2 +
            srcArr[i + 1] +
            srcArr[i + w - 1] +
            srcArr[i + w] +
            srcArr[i + w + 1]) /
          10;
      }
    }
  }
  fg.set(tmp);
  return fg;
}

function stampKnifeSlab(
  bufR: Float32Array,
  bufG: Float32Array,
  bufB: Float32Array,
  heightMap: Float32Array,
  w: number,
  h: number,
  cx: number,
  cy: number,
  halfLen: number,
  halfThick: number,
  angle: number,
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number,
  opacity: number,
  slabElevation: number,
  phase: number,
  taper: number
): void {
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const extX = Math.abs(halfLen * cosA) + Math.abs(halfThick * sinA) + 2;
  const extY = Math.abs(halfLen * sinA) + Math.abs(halfThick * cosA) + 2;

  const minX = Math.max(0, Math.floor(cx - extX));
  const maxX = Math.min(w - 1, Math.ceil(cx + extX));
  const minY = Math.max(0, Math.floor(cy - extY));
  const maxY = Math.min(h - 1, Math.ceil(cy + extY));

  const invLen = 1 / Math.max(1, halfLen);
  const invThick = 1 / Math.max(1, halfThick);

  for (let y = minY; y <= maxY; y++) {
    const dy = y - cy;
    const rowOff = y * w;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      const u = (dx * cosA + dy * sinA) * invLen;
      const v = (-dx * sinA + dy * cosA) * invThick;

      const absU = Math.abs(u);
      if (absU > 1.04) continue;

      const wobble = 0.05 * Math.sin(u * 2.8 + phase);
      const localHalfV = 1.0 - taper * absU * absU + wobble;
      const absV = Math.abs(v);
      if (absV > localHalfV + 0.08) continue;

      const edgeU = 1 - smoothstep(0.84, 1.02, absU);
      const edgeV = 1 - smoothstep(localHalfV - 0.16, localHalfV + 0.06, absV);
      const mask = edgeU * edgeV;
      if (mask <= 0.01) continue;

      const streak = 0.5 + 0.5 * Math.sin(v * 3.8 + phase);
      const mixT = clamp((0.35 + 0.45 * v) * 0.55 + streak * 0.25, 0, 1);
      const sr = r1 * (1 - mixT) + r2 * mixT;
      const sg = g1 * (1 - mixT) + g2 * mixT;
      const sb = b1 * (1 - mixT) + b2 * mixT;

      const normV = absV / Math.max(0.2, localHalfV);
      const sideLip = Math.exp(-Math.pow((normV - 0.8) / 0.22, 2)) * 0.28;
      const endLip = Math.exp(-Math.pow((u - 0.76) / 0.22, 2)) * 0.24 * (1 - normV * 0.3);
      const softSweep = (streak - 0.5) * 0.06;
      const localHeight = (0.72 + sideLip + endLip + softSweep) * slabElevation;

      const idx = rowOff + x;
      const a = mask * opacity;
      const invA = 1 - a;

      bufR[idx] = bufR[idx] * invA + sr * a;
      bufG[idx] = bufG[idx] * invA + sg * a;
      bufB[idx] = bufB[idx] * invA + sb * a;
      heightMap[idx] = heightMap[idx] * invA + localHeight * a;
    }
  }
}

export function renderImpastoOilPreview(
  canvas: HTMLCanvasElement,
  sourceImage: HTMLImageElement,
  config: ImpastoOilConfig = IMPASTO_OIL_CONFIG,
  detailMask?: Float32Array | null,
  maskSize = 128
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || !sourceImage.complete || sourceImage.naturalWidth === 0) return;

  const w = canvas.width;
  const h = canvas.height;
  const scale = w / 840;

  // Check if user has painted any Eyes/Detail mask
  let hasDetailMask = false;
  if (detailMask && detailMask.length > 0) {
    for (let i = 0; i < detailMask.length; i++) {
      if (detailMask[i] > 0.04) {
        hasDetailMask = true;
        break;
      }
    }
  }

  // Cover-crop rectangle
  const imgRatio = sourceImage.naturalWidth / sourceImage.naturalHeight;
  const dstRatio = w / h;
  let sxCrop = 0;
  let syCrop = 0;
  let swCrop = sourceImage.naturalWidth;
  let shCrop = sourceImage.naturalHeight;
  if (imgRatio > dstRatio) {
    swCrop = shCrop * dstRatio;
    sxCrop = (sourceImage.naturalWidth - swCrop) * 0.5;
  } else {
    shCrop = swCrop / dstRatio;
    syCrop = (sourceImage.naturalHeight - shCrop) * 0.5;
  }

  // 1. Cover-cropped analysis buffer (240px wide)
  const workW = 240;
  const workH = Math.max(1, Math.round(workW * (h / w)));
  const work = document.createElement('canvas');
  work.width = workW;
  work.height = workH;
  const wCtx = work.getContext('2d', { willReadFrequently: true });
  if (!wCtx) return;
  wCtx.drawImage(sourceImage, sxCrop, syCrop, swCrop, shCrop, 0, 0, workW, workH);
  const src = wCtx.getImageData(0, 0, workW, workH).data;

  // Optional full-res cover-cropped source pixels strictly when user painted an Eyes/Detail zone
  let fullSrc: Uint8ClampedArray | null = null;
  if (hasDetailMask) {
    const hiCanvas = document.createElement('canvas');
    hiCanvas.width = w;
    hiCanvas.height = h;
    const hiCtx = hiCanvas.getContext('2d', { willReadFrequently: true });
    if (hiCtx) {
      hiCtx.imageSmoothingEnabled = true;
      hiCtx.imageSmoothingQuality = 'high';
      hiCtx.drawImage(sourceImage, sxCrop, syCrop, swCrop, shCrop, 0, 0, w, h);
      fullSrc = hiCtx.getImageData(0, 0, w, h).data;
    }
  }

  // 2. Luminance, Sobel gradients, and Smoothed Structure Tensor
  const totalWork = workW * workH;
  const luma = new Float32Array(totalWork);
  for (let i = 0; i < totalWork; i++) {
    const o = i * 4;
    luma[i] = (0.299 * src[o] + 0.587 * src[o + 1] + 0.114 * src[o + 2]) / 255;
  }

  const jxx = new Float32Array(totalWork);
  const jxy = new Float32Array(totalWork);
  const jyy = new Float32Array(totalWork);
  const edgeMag = new Float32Array(totalWork);

  for (let y = 1; y < workH - 1; y++) {
    for (let x = 1; x < workW - 1; x++) {
      const i = y * workW + x;
      const gx =
        -luma[i - workW - 1] +
        luma[i - workW + 1] -
        2 * luma[i - 1] +
        2 * luma[i + 1] -
        luma[i + workW - 1] +
        luma[i + workW + 1];
      const gy =
        -luma[i - workW - 1] -
        2 * luma[i - workW] -
        luma[i - workW + 1] +
        luma[i + workW - 1] +
        2 * luma[i + workW] +
        luma[i + workW + 1];
      jxx[i] = gx * gx;
      jxy[i] = gx * gy;
      jyy[i] = gy * gy;
      edgeMag[i] = Math.min(1, Math.hypot(gx, gy) * 1.15);
    }
  }

  const flowAngle = new Float32Array(totalWork);
  for (let y = 3; y < workH - 3; y++) {
    for (let x = 3; x < workW - 3; x++) {
      let sxx = 0;
      let sxy = 0;
      let syy = 0;
      for (let ky = -3; ky <= 3; ky++) {
        const row = (y + ky) * workW + x;
        for (let kx = -3; kx <= 3; kx++) {
          const idx = row + kx;
          sxx += jxx[idx];
          sxy += jxy[idx];
          syy += jyy[idx];
        }
      }
      flowAngle[y * workW + x] = 0.5 * Math.atan2(2 * sxy, sxx - syy) + Math.PI * 0.5;
    }
  }

  // 3. Center-safe Subject / Background Mask
  const fgMask = computeSubjectMask(src, edgeMag, workW, workH);

  // 4. Allocate RGB + Height buffers
  const totalOut = w * h;
  const bufR = new Float32Array(totalOut);
  const bufG = new Float32Array(totalOut);
  const bufB = new Float32Array(totalOut);
  const heightMap = new Float32Array(totalOut);

  const mood = clamp(config.backgroundMood, 0, 1);
  const relief = clamp(config.impastoRelief, 0, 1);
  const paletteTiers =
    config.palette === 'true-oil' ? null : PALETTE_TIERS[config.palette];

  const bgBaseR =
    config.palette === 'nocturne-cobalt'
      ? 24
      : config.palette === 'warm-expressionist'
        ? 54
        : 56;
  const bgBaseG =
    config.palette === 'nocturne-cobalt'
      ? 32
      : config.palette === 'warm-expressionist'
        ? 38
        : 42;
  const bgBaseB =
    config.palette === 'nocturne-cobalt'
      ? 58
      : config.palette === 'warm-expressionist'
        ? 32
        : 46;

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const sx = clamp(Math.floor(nx * workW), 0, workW - 1);
      const sy = clamp(Math.floor(ny * workH), 0, workH - 1);
      const o = (sy * workW + sx) * 4;
      const idx = rowOff + x;
      const fg = fgMask[sy * workW + sx];
      const bgMix = (1 - fg) * mood;
      const nCloud = valueNoise2D(nx * 3.2, ny * 3.2, config.seed + 5);
      const gShade = 0.82 + nCloud * 0.34 - ny * 0.14;
      bufR[idx] = src[o] * (1 - bgMix) + bgBaseR * gShade * bgMix;
      bufG[idx] = src[o + 1] * (1 - bgMix) + bgBaseG * gShade * bgMix;
      bufB[idx] = src[o + 2] * (1 - bgMix) + bgBaseB * gShade * bgMix;
      heightMap[idx] = 0.04;
    }
  }

  let state = (Math.floor(config.seed * 2654435761) ^ 0x9e3779b9) >>> 0;
  const rng = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const pickPigment = (
    nx: number,
    ny: number,
    sr: number,
    sg: number,
    sb: number,
    lum: number,
    fg: number,
    localFauvistScale: number
  ): [number, number, number, number, number, number] => {
    if (fg < 0.35 && mood > 0.12) {
      const n = valueNoise2D(nx * 3.5, ny * 3.5, config.seed + 91);
      const tone = 0.76 + n * 0.38;
      const mr = bgBaseR * tone + (n - 0.5) * 20;
      const mg = bgBaseG * tone + (n - 0.5) * 12;
      const mb = bgBaseB * tone + (0.5 - n) * 14;
      const bW = clamp((1 - fg / 0.35) * (0.35 + mood * 0.65), 0, 1);
      const r = Math.min(sr, 130) * (1 - bW) + mr * bW;
      const g = Math.min(sg, 110) * (1 - bW) + mg * bW;
      const b = Math.min(sb, 120) * (1 - bW) + mb * bW;
      return [
        clamp(r, 0, 255),
        clamp(g, 0, 255),
        clamp(b, 0, 255),
        clamp(r * 1.1 + 8, 0, 255),
        clamp(g * 1.08 + 4, 0, 255),
        clamp(b * 1.05 + 4, 0, 255),
      ];
    }

    if (!paletteTiers || config.fauvistMix <= 0.01) {
      const avg = (sr + sg + sb) / 3;
      const r1 = clamp(avg + (sr - avg) * 1.24, 0, 255);
      const g1 = clamp(avg + (sg - avg) * 1.24, 0, 255);
      const b1 = clamp(avg + (sb - avg) * 1.24, 0, 255);
      const shift = (rng() - 0.45) * 22;
      return [
        r1,
        g1,
        b1,
        clamp(r1 + shift, 0, 255),
        clamp(g1 + shift * 0.9, 0, 255),
        clamp(b1 + shift * 0.8, 0, 255),
      ];
    }

    const liftedLum = Math.pow(clamp(lum, 0, 1), 0.78);
    const tierIdx = clamp(Math.floor(liftedLum * 3.999), 0, 3);
    const tier = paletteTiers[tierIdx];

    const planeNoise = valueNoise2D(nx * 4.4, ny * 4.4, config.seed + 17);
    const hueHint = rgbHueNorm(sr, sg, sb);
    const combined = (planeNoise * 0.8 + hueHint * 0.2 + (rng() - 0.5) * 0.06 + 1) % 1;
    const pIdx = Math.floor(combined * tier.length) % tier.length;
    const pIdx2 = (pIdx + 1) % tier.length;
    const pick1 = tier[pIdx];
    const pick2 = tier[pIdx2];

    const m = clamp(config.fauvistMix * localFauvistScale, 0, 1);
    let r1 = sr * (1 - m) + pick1[0] * m;
    let g1 = sg * (1 - m) + pick1[1] * m;
    let b1 = sb * (1 - m) + pick1[2] * m;

    const pLum = (0.299 * r1 + 0.587 * g1 + 0.114 * b1) / 255;
    const targetLum = pLum * 0.52 + liftedLum * 0.48;
    const lumRatio = clamp((targetLum + 0.06) / (pLum + 0.06), 0.72, 1.38);
    r1 = clamp(r1 * lumRatio, 0, 255);
    g1 = clamp(g1 * lumRatio, 0, 255);
    b1 = clamp(b1 * lumRatio, 0, 255);

    const r2 = clamp(r1 * 0.72 + pick2[0] * 0.28 + 16, 0, 255);
    const g2 = clamp(g1 * 0.72 + pick2[1] * 0.28 + 16, 0, 255);
    const b2 = clamp(b1 * 0.72 + pick2[2] * 0.28 + 12, 0, 255);

    return [r1, g1, b1, r2, g2, b2];
  };

  let slabLayerCounter = 0;

  // PASS 0: Sparse, calm, broad studio background oil dabs
  if (mood > 0.1) {
    const step = Math.max(30, 58 * config.strokeScale * scale);
    const cols = Math.ceil(w / step);
    const rows = Math.ceil(h / step);
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        if (rng() > 0.52) continue;
        const px = (gx + rng()) * step;
        const py = (gy + rng()) * step;
        const nx = clamp(px / w, 0, 0.999);
        const ny = clamp(py / h, 0, 0.999);
        const sx = Math.floor(nx * workW);
        const sy = Math.floor(ny * workH);
        const mapIdx = sy * workW + sx;
        if (fgMask[mapIdx] > 0.55) continue;

        const o = mapIdx * 4;
        const [r1, g1, b1, r2, g2, b2] = pickPigment(
          nx,
          ny,
          src[o],
          src[o + 1],
          src[o + 2],
          luma[mapIdx],
          0,
          0.2
        );
        stampKnifeSlab(
          bufR,
          bufG,
          bufB,
          heightMap,
          w,
          h,
          px,
          py,
          step * (0.95 + rng() * 0.5),
          step * (0.38 + rng() * 0.2),
          -1.2 + (rng() - 0.5) * 0.9,
          r1,
          g1,
          b1,
          r2,
          g2,
          b2,
          0.55,
          0.26 * relief,
          rng() * 6.28,
          0.18
        );
      }
    }
  }

  // PASS 1: Bold Large Palette-Knife Color Planes
  {
    const step = Math.max(13, 27 * config.strokeScale * scale);
    const cols = Math.ceil(w / step);
    const rows = Math.ceil(h / step);
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const px = (gx + rng()) * step;
        const py = (gy + rng()) * step;
        const nx = clamp(px / w, 0, 0.999);
        const ny = clamp(py / h, 0, 0.999);
        const sx = Math.floor(nx * workW);
        const sy = Math.floor(ny * workH);
        const mapIdx = sy * workW + sx;
        const fg = fgMask[mapIdx];
        if (fg < 0.3 && mood > 0.3) continue;

        const o = mapIdx * 4;
        const mag = edgeMag[mapIdx];
        const [r1, g1, b1, r2, g2, b2] = pickPigment(
          nx,
          ny,
          src[o],
          src[o + 1],
          src[o + 2],
          luma[mapIdx],
          fg,
          1.0
        );
        const baseAngle = mag > 0.04 ? flowAngle[mapIdx] : -0.3 + (rng() - 0.5) * 0.6;
        const angle = baseAngle + (rng() - 0.5) * 0.22;
        slabLayerCounter++;
        const elev = (0.65 + (slabLayerCounter % 7) * 0.08) * relief;
        stampKnifeSlab(
          bufR,
          bufG,
          bufB,
          heightMap,
          w,
          h,
          px,
          py,
          step * (1.2 + rng() * 0.32),
          step * (0.56 + rng() * 0.16),
          angle,
          r1,
          g1,
          b1,
          r2,
          g2,
          b2,
          0.96,
          elev,
          rng() * 6.28,
          0.12
        );
      }
    }
  }

  // PASS 2: Medium Sculpting Palette-Knife Slabs
  {
    const step = Math.max(8.5, 17 * config.strokeScale * scale);
    const cols = Math.ceil(w / step);
    const rows = Math.ceil(h / step);
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const px = (gx + rng()) * step;
        const py = (gy + rng()) * step;
        const nx = clamp(px / w, 0, 0.999);
        const ny = clamp(py / h, 0, 0.999);
        const sx = Math.floor(nx * workW);
        const sy = Math.floor(ny * workH);
        const mapIdx = sy * workW + sx;
        const fg = fgMask[mapIdx];
        if (fg < 0.35 && mood > 0.3) continue;

        const o = mapIdx * 4;
        const mag = edgeMag[mapIdx];
        const [r1, g1, b1, r2, g2, b2] = pickPigment(
          nx,
          ny,
          src[o],
          src[o + 1],
          src[o + 2],
          luma[mapIdx],
          fg,
          0.96
        );
        const baseAngle = mag > 0.04 ? flowAngle[mapIdx] : -0.25 + (rng() - 0.5) * 0.45;
        const angle = baseAngle + (rng() - 0.5) * 0.18;
        slabLayerCounter++;
        const elev = (0.95 + (slabLayerCounter % 9) * 0.11) * relief;
        stampKnifeSlab(
          bufR,
          bufG,
          bufB,
          heightMap,
          w,
          h,
          px,
          py,
          step * (1.1 + rng() * 0.28),
          step * (0.5 + rng() * 0.14),
          angle,
          r1,
          g1,
          b1,
          r2,
          g2,
          b2,
          0.92,
          elev,
          rng() * 6.28,
          0.14
        );
      }
    }
  }

  // PASS 3: Precision Feature Strokes (auto high-edge detail)
  if (config.detailPrecision > 0.05) {
    const det = clamp(config.detailPrecision, 0, 1);
    const step = Math.max(4.8, (11.5 - det * 4.5) * config.strokeScale * scale);
    const cols = Math.ceil(w / step);
    const rows = Math.ceil(h / step);
    const edgeGate = Math.max(0.08, 0.3 - det * 0.18);

    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const px = (gx + rng()) * step;
        const py = (gy + rng()) * step;
        const nx = clamp(px / w, 0, 0.999);
        const ny = clamp(py / h, 0, 0.999);
        const sx = Math.floor(nx * workW);
        const sy = Math.floor(ny * workH);
        const mapIdx = sy * workW + sx;
        const fg = fgMask[mapIdx];
        const mag = edgeMag[mapIdx];
        if (fg < 0.4 && mood > 0.3) continue;
        if (mag < edgeGate) continue;

        const o = mapIdx * 4;
        const lum = luma[mapIdx];
        const isFocalDetail = mag > 0.44 || (lum > 0.82 && mag > 0.22);
        const detailFauve = isFocalDetail ? 0.22 : 0.72;
        const [r1, g1, b1, r2, g2, b2] = pickPigment(
          nx,
          ny,
          src[o],
          src[o + 1],
          src[o + 2],
          lum,
          fg,
          detailFauve
        );
        const angle = flowAngle[mapIdx] + (rng() - 0.5) * 0.12;
        stampKnifeSlab(
          bufR,
          bufG,
          bufB,
          heightMap,
          w,
          h,
          px,
          py,
          step * (isFocalDetail ? 0.72 : 0.95 + rng() * 0.2),
          step * (isFocalDetail ? 0.34 : 0.44 + rng() * 0.1),
          angle,
          isFocalDetail ? src[o] * 0.65 + r1 * 0.35 : r1,
          isFocalDetail ? src[o + 1] * 0.65 + g1 * 0.35 : g1,
          isFocalDetail ? src[o + 2] * 0.65 + b1 * 0.35 : b1,
          r2,
          g2,
          b2,
          isFocalDetail ? 0.94 : 0.88,
          (isFocalDetail ? 0.62 : 0.92) * relief,
          rng() * 6.28,
          0.2
        );
      }
    }
  }

  // PASS 3B: USER-PAINTED EYES / DETAIL BRUSH ZONE (Fine Master Portrait Brushwork + Oil Glaze)
  if (hasDetailMask && detailMask && fullSrc && config.detailPrecision > 0.02) {
    const detStrength = clamp(config.detailPrecision, 0, 1);

    // 1. Fine delicate round-brush oil strokes strictly inside user-painted mask
    const fineStep = Math.max(2.6, (5.4 - detStrength * 1.8) * scale);
    const cols = Math.ceil(w / fineStep);
    const rows = Math.ceil(h / fineStep);
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const px = (gx + rng()) * fineStep;
        const py = (gy + rng()) * fineStep;
        const nx = clamp(px / w, 0, 0.999);
        const ny = clamp(py / h, 0, 0.999);
        const mVal = sampleMaskBilinear(detailMask, maskSize, nx, ny);
        if (mVal < 0.08) continue;

        const fx = clamp(Math.floor(px), 0, w - 1);
        const fy = clamp(Math.floor(py), 0, h - 1);
        const fIdx = (fy * w + fx) * 4;
        const hr = fullSrc[fIdx];
        const hg = fullSrc[fIdx + 1];
        const hb = fullSrc[fIdx + 2];

        // Rich portrait oil saturation boost inside painted eye/snout zone
        const avg = (hr + hg + hb) / 3;
        const sat = 1.24;
        const r1 = clamp(avg + (hr - avg) * sat, 0, 255);
        const g1 = clamp(avg + (hg - avg) * sat, 0, 255);
        const b1 = clamp(avg + (hb - avg) * sat, 0, 255);

        const sx = clamp(Math.floor(nx * workW), 0, workW - 1);
        const sy = clamp(Math.floor(ny * workH), 0, workH - 1);
        const angle = flowAngle[sy * workW + sx] + (rng() - 0.5) * 0.1;

        stampKnifeSlab(
          bufR,
          bufG,
          bufB,
          heightMap,
          w,
          h,
          px,
          py,
          fineStep * 1.05,
          fineStep * 0.45,
          angle,
          r1,
          g1,
          b1,
          clamp(r1 * 1.06 + 6, 0, 255),
          clamp(g1 * 1.06 + 6, 0, 255),
          clamp(b1 * 1.05 + 4, 0, 255),
          clamp(mVal * (0.65 + detStrength * 0.3), 0, 0.96),
          0.38 * relief,
          rng() * 6.28,
          0.26
        );
      }
    }

    // 2. Silky crisp oil-glaze detail blend so irises, pupils & catchlights shine with lifelike sharpness
    for (let y = 0; y < h; y++) {
      const ny = y / h;
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const nx = x / w;
        const mVal = sampleMaskBilinear(detailMask, maskSize, nx, ny);
        if (mVal < 0.03) continue;

        const idx = rowOff + x;
        const fOff = idx * 4;
        const hr = fullSrc[fOff];
        const hg = fullSrc[fOff + 1];
        const hb = fullSrc[fOff + 2];

        // Rich warm painterly oil glaze (slight contrast & vibrancy so it harmonizes with Fauvist slabs)
        const avg = (hr + hg + hb) / 3;
        const glazeR = clamp((avg + (hr - avg) * 1.28 - 128) * 1.12 + 128, 0, 255);
        const glazeG = clamp((avg + (hg - avg) * 1.28 - 128) * 1.12 + 128, 0, 255);
        const glazeB = clamp((avg + (hb - avg) * 1.28 - 128) * 1.12 + 128, 0, 255);

        const blend = clamp(smoothstep(0.05, 0.85, mVal) * (0.45 + detStrength * 0.42), 0, 0.86);
        bufR[idx] = bufR[idx] * (1 - blend) + glazeR * blend;
        bufG[idx] = bufG[idx] * (1 - blend) + glazeG * blend;
        bufB[idx] = bufB[idx] * (1 - blend) + glazeB * blend;
        // Gently smooth excessive impasto ridges right over the iris/pupils so eyes stay clean & glossy
        heightMap[idx] *= 1 - blend * 0.58;
      }
    }
  }

  // PASS 4: Selective Expressive Dark Contour Strokes
  if (config.contourInk > 0.04) {
    const ink = clamp(config.contourInk, 0, 1);
    const step = Math.max(4.5, 7.8 * scale);
    const cols = Math.ceil(w / step);
    const rows = Math.ceil(h / step);
    const edgeThresh = 0.5 - ink * 0.18;

    const inkR = config.palette === 'nocturne-cobalt' ? 12 : 20;
    const inkG = config.palette === 'nocturne-cobalt' ? 18 : 18;
    const inkB = config.palette === 'nocturne-cobalt' ? 48 : 38;

    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const px = (gx + 0.5) * step;
        const py = (gy + 0.5) * step;
        const nx = clamp(px / w, 0, 0.999);
        const ny = clamp(py / h, 0, 0.999);
        const sx = Math.floor(nx * workW);
        const sy = Math.floor(ny * workH);
        const mapIdx = sy * workW + sx;
        if (fgMask[mapIdx] < 0.35 && mood > 0.3) continue;

        // Avoid heavy coarse ink over user-painted crisp eyes zone (keep fine delicate framing)
        const mVal = hasDetailMask ? sampleMaskBilinear(detailMask, maskSize, nx, ny) : 0;
        const mag = edgeMag[mapIdx];
        const lum = luma[mapIdx];
        const isDarkFeature = lum < 0.11 && mag > 0.18;
        if (mag < edgeThresh && !isDarkFeature) continue;

        const alpha = clamp(
          ((mag - edgeThresh) * 1.6 + (isDarkFeature ? 0.32 : 0)) * ink * (1 - mVal * 0.65),
          0,
          0.68
        );
        if (alpha < 0.1) continue;

        stampKnifeSlab(
          bufR,
          bufG,
          bufB,
          heightMap,
          w,
          h,
          px,
          py,
          step * (1.1 + rng() * 0.35),
          step * 0.28,
          flowAngle[mapIdx] + (rng() - 0.5) * 0.1,
          inkR,
          inkG,
          inkB,
          inkR + 10,
          inkG + 12,
          inkB + 22,
          alpha,
          0.75 * relief,
          rng() * 6.28,
          0.25
        );
      }
    }
  }

  // Smooth heightMap once (3x3 Gaussian-like kernel)
  const smoothH = new Float32Array(totalOut);
  for (let y = 1; y < h - 1; y++) {
    const r0 = (y - 1) * w;
    const r1 = y * w;
    const r2 = (y + 1) * w;
    for (let x = 1; x < w - 1; x++) {
      smoothH[r1 + x] =
        (heightMap[r0 + x - 1] +
          heightMap[r0 + x] * 2 +
          heightMap[r0 + x + 1] +
          heightMap[r1 + x - 1] * 2 +
          heightMap[r1 + x] * 4 +
          heightMap[r1 + x + 1] * 2 +
          heightMap[r2 + x - 1] +
          heightMap[r2 + x] * 2 +
          heightMap[r2 + x + 1]) /
        16;
    }
  }

  // PASS 5: Silky 3D Impasto Edge-Bevel Lighting + Subtle Linen Canvas Weave
  const outImg = ctx.createImageData(w, h);
  const out = outImg.data;
  const weave = clamp(config.canvasWeave, 0, 1);
  const weaveFreq = (Math.PI * 2) / Math.max(2.8, 3.6 * scale);

  const lx = -0.58;
  const ly = -0.66;
  const lz = 0.48;
  const hx = lx * 0.5;
  const hy = ly * 0.5;
  const hz = (lz + 1.0) * 0.65;
  const hNorm = Math.hypot(hx, hy, hz);
  const nhx = hx / hNorm;
  const nhy = hy / hNorm;
  const nhz = hz / hNorm;

  const bumpGain = (0.75 + relief * 1.45) / Math.max(0.65, scale * 0.9);

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    const yUp = y > 0 ? y - 1 : 0;
    const yDn = y < h - 1 ? y + 1 : h - 1;
    const rowOff = y * w;
    const upOff = yUp * w;
    const dnOff = yDn * w;
    const sinY = weave > 0.02 ? Math.sin(y * weaveFreq) : 0;

    for (let x = 0; x < w; x++) {
      const idx = rowOff + x;
      const xLt = x > 0 ? x - 1 : 0;
      const xRt = x < w - 1 ? x + 1 : w - 1;

      let dHdx = (smoothH[rowOff + xRt] - smoothH[rowOff + xLt]) * bumpGain;
      let dHdy = (smoothH[dnOff + x] - smoothH[upOff + x]) * bumpGain;

      if (weave > 0.02) {
        const thinness = clamp(1.0 - smoothH[idx] * 0.72, 0.2, 1.0);
        const wAmp = weave * 0.24 * thinness;
        dHdx += Math.cos(x * weaveFreq) * wAmp;
        dHdy += Math.cos(y * weaveFreq) * wAmp;
      }

      const invLenN = 1 / Math.sqrt(dHdx * dHdx + dHdy * dHdy + 1);
      const nxN = -dHdx * invLenN;
      const nyN = -dHdy * invLenN;
      const nzN = invLenN;

      const ndotl = nxN * lx + nyN * ly + nzN * lz;
      const diffuse = 1.0 + (ndotl - lz) * (0.45 + relief * 0.62);

      const ndoth = Math.max(0, nxN * nhx + nyN * nhy + nzN * nhz);
      const spec = Math.pow(ndoth, 26) * relief * 54;

      const weaveTint = weave > 0.02 ? Math.sin(x * weaveFreq) * sinY * weave * 4.5 : 0;

      const vx = x / w - 0.5;
      const vy = ny - 0.46;
      const dist2 = vx * vx + vy * vy;
      const vig = 1.0 - clamp((dist2 - 0.16) * mood * 0.55, 0, 0.3);

      const o = idx * 4;
      out[o] = clamp(bufR[idx] * diffuse * vig + spec + weaveTint, 0, 255);
      out[o + 1] = clamp(bufG[idx] * diffuse * vig + spec * 0.98 + weaveTint, 0, 255);
      out[o + 2] = clamp(bufB[idx] * diffuse * vig + spec * 0.94 + weaveTint, 0, 255);
      out[o + 3] = 255;
    }
  }

  ctx.putImageData(outImg, 0, 0);
}

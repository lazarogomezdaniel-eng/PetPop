// Fauvist Palette-Knife Impasto Oil Painting v4.0 — PopPet Studio Engine
// Unified full-canvas 3D palette-knife impasto (zero cutout artifacts or fake brown walls),
// structure-tensor 2D texture awareness for organic gallery background calming using the
// photo's own harmonized tones, museum bevel lighting, and 60fps Eyes/Detail transparency brush.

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
  backgroundMood: 0.55,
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

function getCoverCrop(srcW: number, srcH: number, dstW: number, dstH: number) {
  const imgRatio = srcW / srcH;
  const dstRatio = dstW / dstH;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (imgRatio > dstRatio) {
    sw = sh * dstRatio;
    sx = (srcW - sw) * 0.5;
  } else {
    sh = sw / dstRatio;
    sy = (srcH - sh) * 0.5;
  }
  return { sx, sy, sw, sh };
}

function fastBoxBlurFloat(
  src: Float32Array,
  dst: Float32Array,
  tmp: Float32Array,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.max(1, Math.round(radius));
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = src[row] * (r + 1);
    for (let k = 1; k <= r; k++) sum += src[row + Math.min(w - 1, k)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum * inv;
      sum += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = tmp[x] * (r + 1);
    for (let k = 1; k <= r; k++) sum += tmp[Math.min(h - 1, k) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum * inv;
      sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
}

/**
 * Continuous, cutout-free subject salience field [0..1] combining 2D texture richness
 * (structure-tensor minor eigenvalue: high on fur/eyes/whiskers, near-zero on flat walls
 * and straight architectural door/shadow seams) + soft local contrast + gentle portrait prior.
 * Never creates binary cliffs, broken flood-fill blobs, or jagged halos.
 */
function computeSmoothSubjectSalience(
  src: Uint8ClampedArray,
  texture2D: Float32Array,
  edgeMag: Float32Array,
  w: number,
  h: number
): Float32Array {
  const total = w * h;
  const raw = new Float32Array(total);

  // Check if image actually has a transparent alpha cutout
  let transCount = 0;
  for (let i = 3; i < src.length; i += 16) {
    if (src[i] < 240) transCount++;
  }
  if (transCount > total / 64) {
    for (let p = 0; p < total; p++) {
      raw[p] = smoothstep(0.15, 0.7, src[p * 4 + 3] / 255);
    }
    return raw;
  }

  for (let y = 0; y < h; y++) {
    const ny = y / Math.max(1, h - 1);
    const dyC = (ny - 0.5) / 0.48;
    for (let x = 0; x < w; x++) {
      const nx = x / Math.max(1, w - 1);
      const dxC = (nx - 0.5) / 0.42;
      const p = y * w + x;

      // Soft portrait framing prior (highest in center, smoothly falls off near outer border)
      const centerPrior = Math.exp(-(dxC * dxC + dyC * dyC) * 0.65);

      // 2D multi-directional texture energy ignores straight wall seams & smooth gradients!
      const texSignal = clamp(texture2D[p] * 4.2, 0, 1);
      const edgeSignal = clamp(edgeMag[p] * 1.1, 0, 1);

      // Combine texture energy (strongest signal) with gentle portrait composition prior
      raw[p] = clamp(texSignal * 0.72 + edgeSignal * 0.24 + centerPrior * 0.48, 0, 1);
    }
  }

  const tmp1 = new Float32Array(total);
  const tmp2 = new Float32Array(total);
  const smooth = new Float32Array(total);
  // Wide two-pass blur ensures ultra-organic, painterly gallery transition with ZERO hard seams
  fastBoxBlurFloat(raw, tmp1, tmp2, w, h, 11);
  fastBoxBlurFloat(tmp1, smooth, tmp2, w, h, 11);

  // Normalize smoothly into [0..1]
  for (let i = 0; i < total; i++) {
    smooth[i] = smoothstep(0.24, 0.64, smooth[i]);
  }
  return smooth;
}

const INV_TWO_PI = 1 / (Math.PI * 2);

function fastSin(rad: number): number {
  let t = rad * INV_TWO_PI;
  t -= Math.round(t);
  const y = 8 * t * (1 - 2 * Math.abs(t));
  return y * (0.775 + 0.225 * Math.abs(y));
}

function fastBell(d: number): number {
  const d2 = d * d;
  return 1 / (1 + d2 + 0.5 * d2 * d2);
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
  const duStep = cosA * invLen;
  const dvStep = -sinA * invThick;
  const dxStart = minX - cx;
  const dr = r2 - r1;
  const dg = g2 - g1;
  const db = b2 - b1;

  for (let y = minY; y <= maxY; y++) {
    const dy = y - cy;
    const rowOff = y * w;
    let u = (dxStart * cosA + dy * sinA) * invLen;
    let v = (-dxStart * sinA + dy * cosA) * invThick;

    for (let x = minX; x <= maxX; x++, u += duStep, v += dvStep) {
      const absU = u < 0 ? -u : u;
      if (absU > 1.04) continue;

      const wobble = 0.05 * fastSin(u * 2.8 + phase);
      const localHalfV = 1.0 - taper * absU * absU + wobble;
      const absV = v < 0 ? -v : v;
      if (absV > localHalfV + 0.08) continue;

      const edgeU = 1 - smoothstep(0.84, 1.02, absU);
      const edgeV = 1 - smoothstep(localHalfV - 0.16, localHalfV + 0.06, absV);
      const mask = edgeU * edgeV;
      if (mask <= 0.01) continue;

      const streak = 0.5 + 0.5 * fastSin(v * 3.8 + phase);
      let mixT = (0.35 + 0.45 * v) * 0.55 + streak * 0.25;
      if (mixT < 0) mixT = 0;
      else if (mixT > 1) mixT = 1;

      const sr = r1 + dr * mixT;
      const sg = g1 + dg * mixT;
      const sb = b1 + db * mixT;

      const normV = absV / (localHalfV > 0.2 ? localHalfV : 0.2);
      const sideLip = fastBell((normV - 0.8) * 4.5454545) * 0.28;
      const endLip = fastBell((u - 0.76) * 4.5454545) * 0.24 * (1 - normV * 0.3);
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

/**
 * Renders the crisp fine-brush master portrait oil layer (for Eyes, Nose, Whiskers).
 * Harmonizes with the bold Fauvist impasto slabs via rich oil chroma, subtle warm tonal contrast,
 * gentle painterly glaze, and matching linen canvas weave.
 */
export function buildImpastoDetailOilCanvas(
  sourceImage: HTMLImageElement,
  w: number,
  h: number,
  config: ImpastoOilConfig
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx || !sourceImage.complete || sourceImage.naturalWidth === 0) return c;

  const crop = getCoverCrop(sourceImage.naturalWidth, sourceImage.naturalHeight, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceImage, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const scale = w / 840;
  const weave = clamp(config.canvasWeave, 0, 1);
  const weaveFreq = (Math.PI * 2) / Math.max(2.8, 3.6 * scale);
  const isNocturne = config.palette === 'nocturne-cobalt';
  const isWarm = config.palette === 'warm-expressionist';
  const isFauve = config.palette === 'fauvist-vivid';
  const sinXTable = weave > 0.02 ? new Float32Array(w) : null;
  if (sinXTable) {
    for (let x = 0; x < w; x++) {
      sinXTable[x] = Math.sin(x * weaveFreq) * weave * 3.2;
    }
  }

  for (let y = 0; y < h; y++) {
    const sinY = sinXTable ? Math.sin(y * weaveFreq) : 0;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const o = (rowOff + x) * 4;
      const sr = d[o];
      const sg = d[o + 1];
      const sb = d[o + 2];

      const avg = (sr + sg + sb) * 0.33333334;
      let r = (avg + (sr - avg) * 1.32 - 128) * 1.14 + 128;
      let g = (avg + (sg - avg) * 1.32 - 128) * 1.14 + 128;
      let b = (avg + (sb - avg) * 1.32 - 128) * 1.14 + 128;

      if (isNocturne) {
        r *= 0.94;
        b *= 1.07;
      } else if (isWarm) {
        r *= 1.06;
        g *= 1.01;
        b *= 0.93;
      } else if (isFauve) {
        const lum = avg * 0.003921569;
        if (lum < 0.2) {
          b += (0.2 - lum) * 35;
        }
      }

      const weaveTint = sinXTable ? sinXTable[x] * sinY : 0;
      d[o] = clamp(r + weaveTint, 0, 255);
      d[o + 1] = clamp(g + weaveTint, 0, 255);
      d[o + 2] = clamp(b + weaveTint, 0, 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * Renders the full 3D-lit Fauvist Palette-Knife Impasto base painting (without user brush mask).
 * Uses continuous structure-tensor salience so the whole canvas paints as ONE cohesive gallery
 * oil painting without fake brown background replacement or jagged cutout artifacts.
 */
export function renderImpastoBaseToCanvas(
  canvas: HTMLCanvasElement,
  sourceImage: HTMLImageElement,
  config: ImpastoOilConfig = IMPASTO_OIL_CONFIG,
  maxSimSide = 680
): void {
  const targetCtx = canvas.getContext('2d');
  if (!targetCtx || !sourceImage.complete || sourceImage.naturalWidth === 0) return;

  const targetW = canvas.width;
  const targetH = canvas.height;
  if (targetW <= 0 || targetH <= 0) return;

  const maxTargetDim = Math.max(targetW, targetH);
  const simRatio = maxTargetDim > maxSimSide ? maxSimSide / maxTargetDim : 1;
  const w = simRatio < 1 ? Math.max(64, Math.round(targetW * simRatio)) : targetW;
  const h = simRatio < 1 ? Math.max(64, Math.round(targetH * simRatio)) : targetH;
  const simCanvas = simRatio < 1 ? document.createElement('canvas') : canvas;
  if (simCanvas !== canvas) {
    simCanvas.width = w;
    simCanvas.height = h;
  }
  const ctx = simCanvas === canvas ? targetCtx : simCanvas.getContext('2d');
  if (!ctx) return;
  const scale = w / 840;

  const crop = getCoverCrop(sourceImage.naturalWidth, sourceImage.naturalHeight, w, h);

  // 1. Cover-cropped analysis buffer (240px wide)
  const workW = 240;
  const workH = Math.max(1, Math.round(workW * (h / w)));
  const work = document.createElement('canvas');
  work.width = workW;
  work.height = workH;
  const wCtx = work.getContext('2d', { willReadFrequently: true });
  if (!wCtx) return;
  wCtx.imageSmoothingEnabled = true;
  wCtx.imageSmoothingQuality = 'high';
  wCtx.drawImage(sourceImage, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, workW, workH);
  const src = wCtx.getImageData(0, 0, workW, workH).data;

  // 2. Luminance, Sobel gradients, Smoothed Structure Tensor, and 2D Texture Energy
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
  const texture2D = new Float32Array(totalWork);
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
      const pIdx = y * workW + x;
      flowAngle[pIdx] = 0.5 * Math.atan2(2 * sxy, sxx - syy) + Math.PI * 0.5;
      // Shi-Tomasi minor eigenvalue (high for fur/eyes/hair, near 0 for straight wall seams)
      const invN = 1 / 49;
      const mxx = sxx * invN;
      const mxy = sxy * invN;
      const myy = syy * invN;
      const trace = mxx + myy;
      const disc = Math.sqrt(Math.max(0, (mxx - myy) * (mxx - myy) * 0.25 + mxy * mxy));
      texture2D[pIdx] = Math.sqrt(Math.max(0, trace * 0.5 - disc));
    }
  }

  // 3. Smooth, cutout-free subject salience field [0..1]
  const subjectField = computeSmoothSubjectSalience(src, texture2D, edgeMag, workW, workH);

  // 4. Allocate RGB + Height buffers initialized with photo's own harmonized painterly ground
  const totalOut = w * h;
  const bufR = new Float32Array(totalOut);
  const bufG = new Float32Array(totalOut);
  const bufB = new Float32Array(totalOut);
  const heightMap = new Float32Array(totalOut);

  const mood = clamp(config.backgroundMood, 0, 1);
  const relief = clamp(config.impastoRelief, 0, 1);
  const paletteTiers =
    config.palette === 'true-oil' ? null : PALETTE_TIERS[config.palette];

  // Subtle atmospheric harmony tint (never overrides the photo into flat brown!)
  const atmTintR =
    config.palette === 'nocturne-cobalt'
      ? 0.86
      : config.palette === 'warm-expressionist'
        ? 1.05
        : 0.98;
  const atmTintG =
    config.palette === 'nocturne-cobalt'
      ? 0.94
      : config.palette === 'warm-expressionist'
        ? 0.98
        : 0.99;
  const atmTintB =
    config.palette === 'nocturne-cobalt'
      ? 1.14
      : config.palette === 'warm-expressionist'
        ? 0.90
        : 1.03;

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const sx = clamp(Math.floor(nx * workW), 0, workW - 1);
      const sy = clamp(Math.floor(ny * workH), 0, workH - 1);
      const mapIdx = sy * workW + sx;
      const o = mapIdx * 4;
      const idx = rowOff + x;
      const calm = (1 - subjectField[mapIdx]) * mood;
      const sr = src[o];
      const sg = src[o + 1];
      const sb = src[o + 2];
      const avg = (sr + sg + sb) / 3;
      const satKeep = 1 - calm * 0.32;
      const lumScale = 1 - calm * 0.16;
      bufR[idx] = clamp((avg + (sr - avg) * satKeep) * lumScale * (1 + (atmTintR - 1) * calm), 0, 255);
      bufG[idx] = clamp((avg + (sg - avg) * satKeep) * lumScale * (1 + (atmTintG - 1) * calm), 0, 255);
      bufB[idx] = clamp((avg + (sb - avg) * satKeep) * lumScale * (1 + (atmTintB - 1) * calm), 0, 255);
      heightMap[idx] = 0.06;
    }
  }

  let state = (Math.floor(config.seed * 2654435761) ^ 0x9e3779b9) >>> 0;
  const rng = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /**
   * Continuous pigment picker: smoothly calms outer/background areas using the photo's
   * OWN tones harmonized gently with the active palette, while giving full vibrant Fauvist
   * impasto punch to the textured portrait subject.
   */
  const pickPigment = (
    nx: number,
    ny: number,
    sr: number,
    sg: number,
    sb: number,
    lum: number,
    salience: number,
    localFauvistScale: number
  ): [number, number, number, number, number, number] => {
    const calm = (1 - salience) * mood;

    // Harmonized real-photo base pigment (used fully in true-oil and blended softly in calm zones)
    const avg = (sr + sg + sb) / 3;
    const natSat = 1.24 - calm * 0.56;
    const natDark = 1.0 - calm * 0.18;
    const natR = clamp((avg + (sr - avg) * natSat) * natDark * (1 + (atmTintR - 1) * calm), 0, 255);
    const natG = clamp((avg + (sg - avg) * natSat) * natDark * (1 + (atmTintG - 1) * calm), 0, 255);
    const natB = clamp((avg + (sb - avg) * natSat) * natDark * (1 + (atmTintB - 1) * calm), 0, 255);

    if (!paletteTiers || config.fauvistMix <= 0.01) {
      const shift = (rng() - 0.45) * (22 - calm * 8);
      return [
        natR,
        natG,
        natB,
        clamp(natR + shift, 0, 255),
        clamp(natG + shift * 0.9, 0, 255),
        clamp(natB + shift * 0.8, 0, 255),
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

    // Smoothly attenuate Fauvist intensity in calm background zones so real backdrop stays cohesive
    const calmFauveFactor = 1 - calm * 0.74;
    const m = clamp(config.fauvistMix * localFauvistScale * calmFauveFactor, 0, 1);

    let r1 = natR * (1 - m) + pick1[0] * m;
    let g1 = natG * (1 - m) + pick1[1] * m;
    let b1 = natB * (1 - m) + pick1[2] * m;

    const pLum = (0.299 * r1 + 0.587 * g1 + 0.114 * b1) / 255;
    const targetLum = pLum * 0.52 + (liftedLum * natDark) * 0.48;
    const lumRatio = clamp((targetLum + 0.06) / (pLum + 0.06), 0.72, 1.38);
    r1 = clamp(r1 * lumRatio, 0, 255);
    g1 = clamp(g1 * lumRatio, 0, 255);
    b1 = clamp(b1 * lumRatio, 0, 255);

    const streakMix = 0.28 * calmFauveFactor;
    const r2 = clamp(r1 * (1 - streakMix) + pick2[0] * streakMix + 14 * (1 - calm * 0.5), 0, 255);
    const g2 = clamp(g1 * (1 - streakMix) + pick2[1] * streakMix + 14 * (1 - calm * 0.5), 0, 255);
    const b2 = clamp(b1 * (1 - streakMix) + pick2[2] * streakMix + 10 * (1 - calm * 0.5), 0, 255);

    return [r1, g1, b1, r2, g2, b2];
  };

  let slabLayerCounter = 0;

  // PASS 1: Full-Canvas Bold Palette-Knife Under-Planes (100% continuous, zero cutout holes)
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
        const sal = subjectField[mapIdx];
        const calm = (1 - sal) * mood;

        const o = mapIdx * 4;
        const mag = edgeMag[mapIdx];
        const [r1, g1, b1, r2, g2, b2] = pickPigment(
          nx,
          ny,
          src[o],
          src[o + 1],
          src[o + 2],
          luma[mapIdx],
          sal,
          1.0
        );

        // Calm zones use sweeping diagonal gallery strokes; subject follows local fur/contour flow
        const calmAngle = -0.35 + (valueNoise2D(nx * 2.2, ny * 2.2, config.seed + 31) - 0.5) * 0.6;
        const subjectAngle = mag > 0.04 ? flowAngle[mapIdx] : calmAngle;
        const angle =
          subjectAngle * (1 - calm * 0.7) + calmAngle * (calm * 0.7) + (rng() - 0.5) * 0.22;

        slabLayerCounter++;
        const elev = (0.65 + (slabLayerCounter % 7) * 0.08) * relief * (1 - calm * 0.55);
        const lenMul = 1.2 + calm * 0.55 + rng() * 0.32;
        const thickMul = 0.56 + calm * 0.24 + rng() * 0.16;

        stampKnifeSlab(
          bufR,
          bufG,
          bufB,
          heightMap,
          w,
          h,
          px,
          py,
          step * lenMul,
          step * thickMul,
          angle,
          r1,
          g1,
          b1,
          r2,
          g2,
          b2,
          0.95 - calm * 0.15,
          elev,
          rng() * 6.28,
          0.12
        );
      }
    }
  }

  // PASS 2: Full-Canvas Medium Sculpting Palette-Knife Slabs (smoothly calmer on backdrop)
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
        const sal = subjectField[mapIdx];
        const calm = (1 - sal) * mood;

        // Calm background gets gentler density (organic gallery breathing room, no hard edge!)
        if (calm > 0.2 && rng() < calm * 0.58) continue;

        const o = mapIdx * 4;
        const mag = edgeMag[mapIdx];
        const [r1, g1, b1, r2, g2, b2] = pickPigment(
          nx,
          ny,
          src[o],
          src[o + 1],
          src[o + 2],
          luma[mapIdx],
          sal,
          0.96
        );
        const calmAngle = -0.3 + (valueNoise2D(nx * 2.6, ny * 2.6, config.seed + 53) - 0.5) * 0.55;
        const baseAngle = mag > 0.04 ? flowAngle[mapIdx] : calmAngle;
        const angle = baseAngle * (1 - calm * 0.65) + calmAngle * (calm * 0.65) + (rng() - 0.5) * 0.18;

        slabLayerCounter++;
        const elev = (0.95 + (slabLayerCounter % 9) * 0.11) * relief * (1 - calm * 0.62);
        stampKnifeSlab(
          bufR,
          bufG,
          bufB,
          heightMap,
          w,
          h,
          px,
          py,
          step * (1.1 + calm * 0.4 + rng() * 0.28),
          step * (0.5 + calm * 0.18 + rng() * 0.14),
          angle,
          r1,
          g1,
          b1,
          r2,
          g2,
          b2,
          0.92 - calm * 0.34,
          elev,
          rng() * 6.28,
          0.14
        );
      }
    }
  }

  // PASS 3: Precision Feature Strokes (concentrated organically on high-salience subject details)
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
        const sal = subjectField[mapIdx];
        const mag = edgeMag[mapIdx];
        const localEdgeGate = edgeGate + (1 - sal) * mood * 0.28;
        if (mag < localEdgeGate) continue;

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
          sal,
          detailFauve
        );
        const angle = flowAngle[mapIdx] + (rng() - 0.5) * 0.12;
        const strokeAlpha = (isFocalDetail ? 0.94 : 0.86) * (0.35 + 0.65 * sal);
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
          strokeAlpha,
          (isFocalDetail ? 0.62 : 0.92) * relief * (0.4 + 0.6 * sal),
          rng() * 6.28,
          0.2
        );
      }
    }
  }

  // PASS 4: Selective Expressive Dark Contour Strokes (modulated smoothly by subject salience)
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
        const sal = subjectField[mapIdx];
        const salGate = 1 - (1 - sal) * mood * 0.85;
        if (salGate < 0.22) continue;

        const mag = edgeMag[mapIdx];
        const lum = luma[mapIdx];
        const isDarkFeature = lum < 0.11 && mag > 0.18;
        if (mag < edgeThresh && !isDarkFeature) continue;

        const alpha = clamp(
          ((mag - edgeThresh) * 1.6 + (isDarkFeature ? 0.32 : 0)) * ink * salGate,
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
          0.75 * relief * salGate,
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
  const useWeave = weave > 0.02;
  const cosXWeave = useWeave ? new Float32Array(w) : null;
  const sinXWeave = useWeave ? new Float32Array(w) : null;
  if (cosXWeave && sinXWeave) {
    for (let x = 0; x < w; x++) {
      const wx = x * weaveFreq;
      cosXWeave[x] = Math.cos(wx);
      sinXWeave[x] = Math.sin(wx) * weave * 4.5;
    }
  }
  const diffuseGain = 0.45 + relief * 0.62;
  const specGain = relief * 54;

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    const vy = ny - 0.46;
    const vy2 = vy * vy;
    const yUp = y > 0 ? y - 1 : 0;
    const yDn = y < h - 1 ? y + 1 : h - 1;
    const rowOff = y * w;
    const upOff = yUp * w;
    const dnOff = yDn * w;
    const wy = y * weaveFreq;
    const sinY = useWeave ? Math.sin(wy) : 0;
    const cosY = useWeave ? Math.cos(wy) : 0;

    for (let x = 0; x < w; x++) {
      const idx = rowOff + x;
      const xLt = x > 0 ? x - 1 : 0;
      const xRt = x < w - 1 ? x + 1 : w - 1;

      let dHdx = (smoothH[rowOff + xRt] - smoothH[rowOff + xLt]) * bumpGain;
      let dHdy = (smoothH[dnOff + x] - smoothH[upOff + x]) * bumpGain;

      if (cosXWeave) {
        const thinness = clamp(1.0 - smoothH[idx] * 0.72, 0.2, 1.0);
        const wAmp = weave * 0.24 * thinness;
        dHdx += cosXWeave[x] * wAmp;
        dHdy += cosY * wAmp;
      }

      const invLenN = 1 / Math.sqrt(dHdx * dHdx + dHdy * dHdy + 1);
      const nxN = -dHdx * invLenN;
      const nyN = -dHdy * invLenN;
      const nzN = invLenN;

      const ndotl = nxN * lx + nyN * ly + nzN * lz;
      const diffuse = 1.0 + (ndotl - lz) * diffuseGain;

      const ndoth = nxN * nhx + nyN * nhy + nzN * nhz;
      let spec = 0;
      if (ndoth > 0.65) {
        const s2 = ndoth * ndoth;
        const s4 = s2 * s2;
        const s8 = s4 * s4;
        const s16 = s8 * s8;
        spec = s16 * s8 * s2 * specGain;
      }

      const weaveTint = sinXWeave ? sinXWeave[x] * sinY : 0;

      const vx = x / w - 0.5;
      const dist2 = vx * vx + vy2;
      const vig = 1.0 - clamp((dist2 - 0.16) * mood * 0.48, 0, 0.26);
      const gain = diffuse * vig;

      const o = idx * 4;
      out[o] = clamp(bufR[idx] * gain + spec + weaveTint, 0, 255);
      out[o + 1] = clamp(bufG[idx] * gain + spec * 0.98 + weaveTint, 0, 255);
      out[o + 2] = clamp(bufB[idx] * gain + spec * 0.94 + weaveTint, 0, 255);
      out[o + 3] = 255;
    }
  }

  ctx.putImageData(outImg, 0, 0);
  if (simCanvas !== canvas) {
    targetCtx.clearRect(0, 0, targetW, targetH);
    targetCtx.imageSmoothingEnabled = true;
    targetCtx.imageSmoothingQuality = 'high';
    targetCtx.drawImage(simCanvas, 0, 0, targetW, targetH);
  }
}

/**
 * Hardware-accelerated GPU composite of baseImpasto + fine-brush detailOil via user's detailMask.
 * Runs in <2ms for silky 60fps real-time brush painting & live transparency slider control.
 */
export function compositeImpastoLayers(
  targetCanvas: HTMLCanvasElement,
  baseCanvas: HTMLCanvasElement,
  detailCanvas: HTMLCanvasElement,
  detailMask: Float32Array | null | undefined,
  maskSize: number,
  _detailStrength: number,
  scratchMaskCanvas?: HTMLCanvasElement,
  scratchMaskedDetailCanvas?: HTMLCanvasElement,
  brushTransparency = 0.85
): void {
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const w = targetCanvas.width;
  const h = targetCanvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(baseCanvas, 0, 0, w, h);

  const opacity = clamp(brushTransparency, 0, 1);
  if (!detailMask || detailMask.length === 0 || opacity <= 0.005) return;

  let hasAny = false;
  for (let i = 0; i < detailMask.length; i++) {
    if (detailMask[i] > 0.02) {
      hasAny = true;
      break;
    }
  }
  if (!hasAny) return;

  const mCanvas = scratchMaskCanvas ?? document.createElement('canvas');
  if (mCanvas.width !== maskSize || mCanvas.height !== maskSize) {
    mCanvas.width = maskSize;
    mCanvas.height = maskSize;
  }
  const mCtx = mCanvas.getContext('2d');
  if (!mCtx) return;

  const mImg = mCtx.createImageData(maskSize, maskSize);
  const md = mImg.data;
  for (let i = 0; i < detailMask.length; i++) {
    const v = detailMask[i];
    if (v > 0.01) {
      const a = Math.round(smoothstep(0.02, 0.82, v) * opacity * 255);
      const p = i * 4;
      md[p] = 255;
      md[p + 1] = 255;
      md[p + 2] = 255;
      md[p + 3] = a;
    }
  }
  mCtx.putImageData(mImg, 0, 0);

  const layerCanvas = scratchMaskedDetailCanvas ?? document.createElement('canvas');
  if (layerCanvas.width !== w || layerCanvas.height !== h) {
    layerCanvas.width = w;
    layerCanvas.height = h;
  }
  const lCtx = layerCanvas.getContext('2d');
  if (!lCtx) return;

  lCtx.clearRect(0, 0, w, h);
  lCtx.globalCompositeOperation = 'source-over';
  lCtx.imageSmoothingEnabled = true;
  lCtx.imageSmoothingQuality = 'high';
  lCtx.drawImage(mCanvas, 0, 0, w, h);
  lCtx.globalCompositeOperation = 'source-in';
  lCtx.drawImage(detailCanvas, 0, 0, w, h);
  lCtx.globalCompositeOperation = 'source-over';

  ctx.drawImage(layerCanvas, 0, 0, w, h);
}

/**
 * Full one-shot render (used by HD 2x, Ultra 3x, Story 9:16, and Multi-Frame PDF exports).
 */
export function renderImpastoOilPreview(
  canvas: HTMLCanvasElement,
  sourceImage: HTMLImageElement,
  config: ImpastoOilConfig = IMPASTO_OIL_CONFIG,
  detailMask?: Float32Array | null,
  maskSize = 128,
  brushTransparency = 0.85
): void {
  const w = canvas.width;
  const h = canvas.height;
  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = w;
  baseCanvas.height = h;
  renderImpastoBaseToCanvas(baseCanvas, sourceImage, config, 1440);

  let hasAny = false;
  if (detailMask && detailMask.length > 0 && brushTransparency > 0.005) {
    for (let i = 0; i < detailMask.length; i++) {
      if (detailMask[i] > 0.02) {
        hasAny = true;
        break;
      }
    }
  }

  if (!hasAny) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(baseCanvas, 0, 0);
    }
    return;
  }

  const detailCanvas = buildImpastoDetailOilCanvas(sourceImage, w, h, config);
  compositeImpastoLayers(
    canvas,
    baseCanvas,
    detailCanvas,
    detailMask,
    maskSize,
    config.detailPrecision,
    undefined,
    undefined,
    brushTransparency
  );
}

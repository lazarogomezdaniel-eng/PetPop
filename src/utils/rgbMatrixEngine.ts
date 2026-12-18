// =============================================================================
// RGB Matrix Engine — Standalone Zero-Dependency TypeScript Module
// Ready to drop directly into Antigravity or any Vite / React / Canvas2D project
// =============================================================================

// RGB Chromatic Subpixel Matrix / Micro-Glyph Raster Engine
// Replicates the high-contrast chiaroscuro RGB CRT / LED glyph-matrix portrait aesthetic:
// 1. Pitch-black void backdrop with edge-connected studio-backdrop suppression so bright
//    studio backgrounds drop cleanly to black while bright facial highlights stay intact.
// 2. Spatial 3-channel RGB chromatic dispersion anchored at an interactive optical center:
//    crimson-red fringes left/outward, acid-emerald anchors core planes, cobalt-blue fringes
//    right/outward, and peak highlights combine additively into cyan, mint, and pure white.
// 3. Per-cell ordered + stochastic RGB phosphor breakup producing discrete glowing R/G/B/C/M/W
//    tiles across midtones and isolated floating RGB micro-pixels along shadow edges.
// 4. Crisp 5x5 procedural pixel-bitmap micro-glyphs stamped inside illuminated cells, discrete
//    scan-grid gaps + macro-quadrant CRT seams, additive phosphor bloom, circular matte
//    aperture vignette, optional corner coordinate glyphs, Transparency Brush & Split Compare.

export type MatrixPaletteId = 'rgb-split' | 'photo-rgb' | 'thermal-crt' | 'acid-mono';
export type MatrixGlyphSetId = 'micro-tech' | 'ascii-dense' | 'dots-only';

export interface RgbMatrixParams {
  palette: MatrixPaletteId;
  glyphSet: MatrixGlyphSetId;
  cellDensity: number;    // 40..118 columns across frame
  chromaSpread: number;   // 0..100 RGB spatial chromatic dispersion intensity
  glyphContrast: number;  // 0..1 crisp white micro-glyph core visibility
  shadowCutoff: number;   // 0..1 black void cutoff for dramatic eye/jaw shadows
  ditherBreakup: number;  // 0..1 stochastic per-cell RGB phosphor scatter & edge breakup
  phosphorGlow: number;   // 0..1 additive CRT LED bloom
  gridLines: number;      // 0..1 cell grid gap & macro-quadrant seam crispness
  vignetteHud: number;    // 0..1 circular matte aperture & subtle corner matrix coordinates
  seed: number;           // 1..99 deterministic phosphor speckle & glyph seed
}

export const DEFAULT_MATRIX_PARAMS: RgbMatrixParams = {
  palette: 'rgb-split',
  glyphSet: 'micro-tech',
  cellDensity: 78,
  chromaSpread: 68,
  glyphContrast: 0.78,
  shadowCutoff: 0.34,
  ditherBreakup: 0.62,
  phosphorGlow: 0.54,
  gridLines: 0.64,
  vignetteHud: 0.48,
  seed: 23,
};

export const MATRIX_PALETTES: { id: MatrixPaletteId; name: string }[] = [
  { id: 'rgb-split', name: 'RGB Split' },
  { id: 'photo-rgb', name: 'Photo RGB' },
  { id: 'thermal-crt', name: 'Thermal' },
  { id: 'acid-mono', name: 'Acid Mono' },
];

export const MATRIX_GLYPH_SETS: { id: MatrixGlyphSetId; name: string }[] = [
  { id: 'micro-tech', name: 'Micro Tech' },
  { id: 'ascii-dense', name: 'Dense Glyph' },
  { id: 'dots-only', name: 'Pixel Dots' },
];

export interface AnalyzedMatrixSource {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  luma: Float32Array;
  subjectMask: Float32Array;
  hasUniformBackdrop: boolean;
  lumaLow: number;
  lumaHigh: number;
}

export interface RenderRgbMatrixOptions {
  targetCanvas: HTMLCanvasElement;
  workCanvas: HTMLCanvasElement;
  glowCanvas: HTMLCanvasElement;
  maskCanvas: HTMLCanvasElement;
  sourceImage: HTMLImageElement;
  sourceData: AnalyzedMatrixSource;
  params: RgbMatrixParams;
  focalOrigin: { x: number; y: number };
  transparencyMaskCanvas?: HTMLCanvasElement | null;
  hasTransparencyMask?: boolean;
  showMaskOverlay?: boolean;
  splitRatio?: number | null;
}

// 4x4 Bayer matrix normalized to [-0.5, 0.5] for crisp ordered CRT dither breakup
const BAYER_4X4 = [
  -0.46875,  0.03125, -0.34375,  0.15625,
   0.28125, -0.21875,  0.40625, -0.09375,
  -0.28125,  0.21875, -0.40625,  0.09375,
   0.46875, -0.03125,  0.34375, -0.15625,
];

// Crisp 5x5 procedural pixel-font micro-glyph bitmaps (each string is 25 chars: '1' = lit pixel)
// Ordered from sparse dim dots to dense bright technical rings/crosshairs/blocks
const GLYPH_SETS: Record<MatrixGlyphSetId, string[]> = {
  'micro-tech': [
    '0000000000001000000000000', // center dot ·
    '0000000100000000010000000', // colon :
    '0000000000011100000000000', // dash -
    '0000000100011100010000000', // small plus +
    '0000001010001000101000000', // small x
    '0000001110010100111000000', // tiny ring o
    '0111010001100011000101110', // hollow zero 0
    '0111010001101011000101110', // dotted zero 0·
    '1111110001100011000111111', // crisp square □
    '0010000100111110010000100', // full crosshair +
    '1010101110110110111010101', // dense star ¤
    '1111110101111111010111111', // technical grid ⊞
  ],
  'ascii-dense': [
    '0000000000001000000000000', // .
    '0000000100000000010000000', // :
    '0000001110000000111000000', // =
    '0010000100111110010000100', // +
    '1000101010001000101010001', // X
    '0111010001100011000101110', // O
    '0111010001111111000110001', // A
    '1111010001111101000111110', // B
    '1000110001111111000110001', // H
    '0111010001011101000101110', // 8
    '0101011111010101111101010', // #
    '1111111011101011101111111', // @
  ],
  'dots-only': [
    '0000000000001000000000000', // 1px center dot
    '0000000100001000000000000', // micro vertical
    '0000000000011000110000000', // 2x2 dot
    '0000000100011100010000000', // diamond dot
    '0000001110011100111000000', // 3x3 core
    '0000001110010100111000000', // 3x3 ring
    '0111010001101011000101110', // bullseye
    '0111011111111111111101110', // rounded block
  ],
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function getCoverCrop(srcW: number, srcH: number, targetAspect: number) {
  const imgAspect = srcW / Math.max(1, srcH);
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (imgAspect > targetAspect) {
    sw = srcH * targetAspect;
    sx = (srcW - sw) * 0.5;
  } else {
    sh = srcW / targetAspect;
    sy = (srcH - sh) * 0.5;
  }
  return { sx, sy, sw, sh };
}

/**
 * Analyzes source image for chiaroscuro luminance normalization and performs a fast
 * edge-connected BFS studio-backdrop separation so light studio backdrops drop cleanly
 * to pure black void without ever touching bright forehead or cheek highlights inside the face.
 */
export function analyzeMatrixSource(
  sourceImage: HTMLImageElement,
  analysisCanvas: HTMLCanvasElement,
  targetAspect: number
): AnalyzedMatrixSource {
  const w = 180;
  const h = Math.max(110, Math.round(w / Math.max(0.4, targetAspect)));
  analysisCanvas.width = w;
  analysisCanvas.height = h;

  const ctx = analysisCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    const n = w * h;
    const mask = new Float32Array(n);
    mask.fill(1);
    return {
      width: w,
      height: h,
      rgba: new Uint8ClampedArray(n * 4),
      luma: new Float32Array(n),
      subjectMask: mask,
      hasUniformBackdrop: false,
      lumaLow: 0.04,
      lumaHigh: 0.96,
    };
  }

  const crop = getCoverCrop(sourceImage.naturalWidth, sourceImage.naturalHeight, targetAspect);
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceImage, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);

  const rgba = ctx.getImageData(0, 0, w, h).data;
  const total = w * h;
  const luma = new Float32Array(total);
  const subjectMask = new Float32Array(total);
  subjectMask.fill(1);

  for (let i = 0, p = 0; i < total; i++, p += 4) {
    luma[i] = (0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) / 255;
  }

  // Estimate perimeter color & uniformity (detects clean light/mid studio backgrounds)
  let bR = 0;
  let bG = 0;
  let bB = 0;
  let bCount = 0;
  const borderSamples: number[] = [];

  const pushBorder = (x: number, y: number) => {
    const idx = y * w + x;
    const p = idx * 4;
    bR += rgba[p];
    bG += rgba[p + 1];
    bB += rgba[p + 2];
    borderSamples.push(idx);
    bCount++;
  };

  for (let x = 0; x < w; x += 2) {
    pushBorder(x, 1);
    pushBorder(x, 2);
  }
  for (let y = 0; y < Math.floor(h * 0.72); y += 2) {
    pushBorder(1, y);
    pushBorder(w - 2, y);
  }

  bR /= Math.max(1, bCount);
  bG /= Math.max(1, bCount);
  bB /= Math.max(1, bCount);
  const bgLuma = (0.299 * bR + 0.587 * bG + 0.114 * bB) / 255;

  let varSum = 0;
  for (let i = 0; i < borderSamples.length; i++) {
    const p = borderSamples[i] * 4;
    const dist = Math.hypot(rgba[p] - bR, rgba[p + 1] - bG, rgba[p + 2] - bB) / 441.67;
    varSum += dist;
  }
  const avgBorderDist = varSum / Math.max(1, borderSamples.length);

  // Only suppress studio backdrop if border is relatively uniform AND noticeably lighter than black
  const hasUniformBackdrop = avgBorderDist < 0.14 && bgLuma > 0.24;

  if (hasUniformBackdrop) {
    const visited = new Uint8Array(total);
    const bgFlag = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const tol = clamp(0.11 + avgBorderDist * 1.15, 0.12, 0.24);
    const maxStepDiff = 0.085;

    const trySeed = (x: number, y: number) => {
      const idx = y * w + x;
      if (visited[idx]) return;
      const p = idx * 4;
      const dBg = Math.hypot(rgba[p] - bR, rgba[p + 1] - bG, rgba[p + 2] - bB) / 441.67;
      if (dBg < tol) {
        visited[idx] = 1;
        bgFlag[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      trySeed(x, 0);
      trySeed(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      trySeed(0, y);
      trySeed(w - 1, y);
    }

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % w;
      const cy = (cur - cx) / w;
      const cp = cur * 4;
      const cr = rgba[cp];
      const cg = rgba[cp + 1];
      const cb = rgba[cp + 2];

      const neighbors = [
        cx > 0 ? cur - 1 : -1,
        cx < w - 1 ? cur + 1 : -1,
        cy > 0 ? cur - w : -1,
        cy < h - 1 ? cur + w : -1,
      ];

      for (let k = 0; k < 4; k++) {
        const nIdx = neighbors[k];
        if (nIdx < 0 || visited[nIdx]) continue;
        const np = nIdx * 4;
        const dBg = Math.hypot(rgba[np] - bR, rgba[np + 1] - bG, rgba[np + 2] - bB) / 441.67;
        const dStep = Math.hypot(rgba[np] - cr, rgba[np + 1] - cg, rgba[np + 2] - cb) / 441.67;
        if (dBg < tol && dStep < maxStepDiff) {
          visited[nIdx] = 1;
          bgFlag[nIdx] = 1;
          queue[tail++] = nIdx;
        }
      }
    }

    // Softly feather the subject mask so edges dissolve naturally into RGB scatter pixels
    const rawMask = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      rawMask[i] = bgFlag[i] ? 0 : 1;
    }

    const tmp = new Float32Array(total);
    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        let sum = 0;
        let cnt = 0;
        for (let dx = -2; dx <= 2; dx++) {
          const sx = clamp(x + dx, 0, w - 1);
          sum += rawMask[rowOff + sx];
          cnt++;
        }
        tmp[rowOff + x] = sum / cnt;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        let cnt = 0;
        for (let dy = -2; dy <= 2; dy++) {
          const sy = clamp(y + dy, 0, h - 1);
          sum += tmp[sy * w + x];
          cnt++;
        }
        subjectMask[y * w + x] = sum / cnt;
      }
    }
  }

  // Compute 4th and 96th percentiles strictly across the subject region for crisp chiaroscuro contrast
  const hist = new Uint32Array(256);
  let subjectPixels = 0;
  for (let i = 0; i < total; i++) {
    if (subjectMask[i] > 0.35) {
      hist[clamp(Math.floor(luma[i] * 255), 0, 255)]++;
      subjectPixels++;
    }
  }

  let lumaLow = 0.04;
  let lumaHigh = 0.96;
  if (subjectPixels > 80) {
    let acc = 0;
    for (let b = 0; b < 256; b++) {
      acc += hist[b];
      if (acc >= subjectPixels * 0.04) {
        lumaLow = b / 255;
        break;
      }
    }
    acc = 0;
    for (let b = 0; b < 256; b++) {
      acc += hist[b];
      if (acc >= subjectPixels * 0.96) {
        lumaHigh = b / 255;
        break;
      }
    }
  }

  return {
    width: w,
    height: h,
    rgba,
    luma,
    subjectMask,
    hasUniformBackdrop,
    lumaLow,
    lumaHigh,
  };
}

function sampleFieldBilinear(arr: Float32Array, w: number, h: number, nx: number, ny: number): number {
  const gx = clamp(nx * (w - 1), 0, w - 1.001);
  const gy = clamp(ny * (h - 1), 0, h - 1.001);
  const x0 = gx | 0;
  const y0 = gy | 0;
  const fx = gx - x0;
  const fy = gy - y0;
  const i00 = y0 * w + x0;
  const top = arr[i00] + (arr[i00 + 1] - arr[i00]) * fx;
  const bot = arr[i00 + w] + (arr[i00 + w + 1] - arr[i00 + w]) * fx;
  return top + (bot - top) * fy;
}

function sampleRgbBilinear(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  nx: number,
  ny: number,
  out: [number, number, number]
): void {
  const gx = clamp(nx * (w - 1), 0, w - 1.001);
  const gy = clamp(ny * (h - 1), 0, h - 1.001);
  const x0 = gx | 0;
  const y0 = gy | 0;
  const fx = gx - x0;
  const fy = gy - y0;
  const p00 = (y0 * w + x0) * 4;
  const p10 = p00 + 4;
  const p01 = p00 + w * 4;
  const p11 = p01 + 4;
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;
  out[0] = (rgba[p00] * w00 + rgba[p10] * w10 + rgba[p01] * w01 + rgba[p11] * w11) / 255;
  out[1] = (rgba[p00 + 1] * w00 + rgba[p10 + 1] * w10 + rgba[p01 + 1] * w01 + rgba[p11 + 1] * w11) / 255;
  out[2] = (rgba[p00 + 2] * w00 + rgba[p10 + 2] * w10 + rgba[p01 + 2] * w01 + rgba[p11 + 2] * w11) / 255;
}

function mapThermalColor(t: number): [number, number, number] {
  const v = clamp(t, 0, 1);
  if (v < 0.25) {
    const k = v / 0.25;
    return [45 + k * 140, 10 + k * 20, 120 + k * 135];
  }
  if (v < 0.55) {
    const k = (v - 0.25) / 0.3;
    return [185 + k * 70, 30 + k * 90, 255 - k * 215];
  }
  if (v < 0.82) {
    const k = (v - 0.55) / 0.27;
    return [255 - k * 165, 120 + k * 135, 40 + k * 85];
  }
  const k = (v - 0.82) / 0.18;
  return [90 + k * 165, 255, 125 + k * 130];
}

/**
 * Renders the RGB Chromatic Subpixel Matrix / Micro-Glyph portrait onto targetCanvas.
 */
export function renderRgbMatrix({
  targetCanvas,
  workCanvas,
  glowCanvas,
  maskCanvas,
  sourceImage,
  sourceData,
  params,
  focalOrigin,
  transparencyMaskCanvas = null,
  hasTransparencyMask = false,
  showMaskOverlay = false,
  splitRatio = null,
}: RenderRgbMatrixOptions): void {
  const ctx = targetCanvas.getContext('2d');
  if (!ctx || !sourceImage.complete || sourceImage.naturalWidth === 0) return;

  const width = targetCanvas.width;
  const height = targetCanvas.height;
  const targetAspect = width / Math.max(1, height);
  const crop = getCoverCrop(sourceImage.naturalWidth, sourceImage.naturalHeight, targetAspect);

  const cols = clamp(Math.round(params.cellDensity), 36, 128);
  const cellSize = width / cols;
  const rows = Math.ceil(height / cellSize);

  const chromaNorm = clamp(params.chromaSpread, 0, 100) / 100;
  const glyphContrast = clamp(params.glyphContrast, 0, 1);
  const shadowCutoff = clamp(params.shadowCutoff, 0, 0.92);
  const ditherBreakup = clamp(params.ditherBreakup, 0, 1);
  const phosphorGlow = clamp(params.phosphorGlow, 0, 1);
  const gridLines = clamp(params.gridLines, 0, 1);
  const vignetteHud = clamp(params.vignetteHud, 0, 1);
  const seedInt = Math.round(params.seed) * 43 + 17;

  // Prepare matrix raster buffer on workCanvas so we can apply an additive bloom copy cleanly
  if (workCanvas.width !== width || workCanvas.height !== height) {
    workCanvas.width = width;
    workCanvas.height = height;
  }
  const wCtx = workCanvas.getContext('2d');
  if (!wCtx) return;

  // Pure pitch-black CRT void
  wCtx.fillStyle = '#020204';
  wCtx.fillRect(0, 0, width, height);

  const sw = sourceData.width;
  const sh = sourceData.height;
  const lumaRange = Math.max(0.22, sourceData.lumaHigh - sourceData.lumaLow);

  // Horizontal & subtle radial chromatic dispersion offsets:
  // Red samples right -> projects crimson fringe onto the LEFT silhouette edge!
  // Blue samples left -> projects cobalt fringe onto the RIGHT silhouette edge!
  const spreadX = 0.006 + chromaNorm * 0.036;
  const spreadY = chromaNorm * 0.009;

  const glyphs = GLYPH_SETS[params.glyphSet] ?? GLYPH_SETS['micro-tech'];
  const glyphCount = glyphs.length;

  // Gap between cells & macro-quadrant crosshair seam cadence (every 14 cells)
  const baseGap = Math.max(0.6, cellSize * (0.06 + gridLines * 0.14));
  const majorCadence = Math.max(10, Math.round(cols / 5.5));
  const centerCol = Math.round(focalOrigin.x * cols);
  const centerRow = Math.round(focalOrigin.y * rows);

  const rgbSampleR: [number, number, number] = [0, 0, 0];
  const rgbSampleG: [number, number, number] = [0, 0, 0];
  const rgbSampleB: [number, number, number] = [0, 0, 0];

  const evalNormalizedLuma = (nx: number, ny: number): number => {
    const rawL = sampleFieldBilinear(sourceData.luma, sw, sh, nx, ny);
    const subj = sampleFieldBilinear(sourceData.subjectMask, sw, sh, nx, ny);
    // Normalize into dramatic chiaroscuro curve (deep eye sockets -> bright forehead/cheeks)
    const norm = clamp((rawL - sourceData.lumaLow) / lumaRange, 0, 1);
    const curved = Math.pow(norm, 1.18);
    return curved * (sourceData.hasUniformBackdrop ? smoothstep(0.08, 0.72, subj) : 1);
  };

  for (let row = 0; row < rows; row++) {
    const ny = (row + 0.5) / rows;
    const isMajorRow = gridLines > 0.25 && Math.abs(row - centerRow) % majorCadence === 0;

    for (let col = 0; col < cols; col++) {
      const nx = (col + 0.5) / cols;
      const isMajorCol = gridLines > 0.25 && Math.abs(col - centerCol) % majorCadence === 0;

      // Circular matte aperture mask (matches the subtle dark circular frame in the reference)
      const vigDist = Math.hypot((nx - 0.5) * 1.06, (ny - 0.5) * 0.96);
      const apertureMask =
        vignetteHud > 0.02
          ? 1 - smoothstep(0.49 - vignetteHud * 0.06, 0.57 - vignetteHud * 0.02, vigDist)
          : 1;
      if (apertureMask <= 0.02) continue;

      // Vector from interactive optical center adds dynamic radial chromatic tilt
      const dx = nx - focalOrigin.x;
      const dy = ny - focalOrigin.y;
      const radialBoost = 0.65 + clamp(Math.hypot(dx, dy) * 1.35, 0, 0.85);

      const rx = clamp(nx + spreadX * radialBoost + dx * chromaNorm * 0.014, 0, 1);
      const ry = clamp(ny + spreadY * 0.35 + dy * chromaNorm * 0.012, 0, 1);
      const gx = nx;
      const gy = clamp(ny - spreadY * 0.22, 0, 1);
      const bx = clamp(nx - spreadX * radialBoost - dx * chromaNorm * 0.014, 0, 1);
      const by = clamp(ny - spreadY * 0.35 - dy * chromaNorm * 0.012, 0, 1);

      const lR0 = evalNormalizedLuma(rx, ry) * apertureMask;
      const lG0 = evalNormalizedLuma(gx, gy) * apertureMask;
      const lB0 = evalNormalizedLuma(bx, by) * apertureMask;

      const peakRaw = Math.max(lR0, lG0, lB0);
      if (peakRaw < shadowCutoff * 0.42) continue;

      // Per-cell Bayer ordered dither + 3-channel stochastic hash breakup
      const bayer = BAYER_4X4[((row & 3) << 2) | (col & 3)];
      const hR = hash2D(col, row, seedInt + 11) - 0.5;
      const hG = hash2D(col, row, seedInt + 47) - 0.5;
      const hB = hash2D(col, row, seedInt + 89) - 0.5;
      const hCell = hash2D(col, row, seedInt + 131);

      // Subtle CRT triad subpixel bias so midtones sparkle with distinct R/G/B/C/M/W tiles
      const triad = (col + (row & 1) * 2) % 3;
      const triadAmp = ditherBreakup * 0.22 * (1 - smoothstep(0.68, 0.94, peakRaw));
      const biasR = (triad === 0 ? triadAmp : -triadAmp * 0.32) + (bayer * 0.48 + hR * 0.52) * ditherBreakup * 0.46;
      const biasG = (triad === 1 ? triadAmp : -triadAmp * 0.32) + (bayer * 0.48 + hG * 0.52) * ditherBreakup * 0.46;
      const biasB = (triad === 2 ? triadAmp : -triadAmp * 0.32) + (bayer * 0.48 + hB * 0.52) * ditherBreakup * 0.46;

      // Soft-hard shadow threshold creates crisp black eye sockets & isolated floating RGB dots at edges
      const cutLo = shadowCutoff * 0.88;
      const cutHi = clamp(shadowCutoff * 0.88 + 0.16 + (1 - ditherBreakup) * 0.14, cutLo + 0.06, 0.98);

      let cR = smoothstep(cutLo, cutHi, lR0 + biasR) * (0.45 + lR0 * 0.72);
      let cG = smoothstep(cutLo, cutHi, lG0 + biasG) * (0.45 + lG0 * 0.72);
      let cB = smoothstep(cutLo, cutHi, lB0 + biasB) * (0.45 + lB0 * 0.72);

      // Add high-luminance core convergence so forehead/nose bridge/cheeks glow vivid mint-cyan & white
      const coreBoost = smoothstep(0.54, 0.92, lG0);
      if (params.palette === 'rgb-split') {
        // Slightly boost emerald-mint & cyan energy in upper midtones (iconic signature of the reference!)
        cG = clamp(cG * 1.12 + coreBoost * 0.24, 0, 1);
        cR = clamp(cR * 1.06 + coreBoost * 0.16, 0, 1);
        cB = clamp(cB * 1.10 + coreBoost * 0.22, 0, 1);

        // Reinforce vivid left-red / right-blue edge purity where only one channel is active
        const sideSign = clamp(dx * 2.4, -1, 1);
        if (sideSign < -0.15) {
          cR = clamp(cR * (1 + Math.abs(sideSign) * chromaNorm * 0.32), 0, 1);
        } else if (sideSign > 0.15) {
          cB = clamp(cB * (1 + sideSign * chromaNorm * 0.32), 0, 1);
        }
      }

      let outR = 0;
      let outG = 0;
      let outB = 0;
      let energy = 0;

      if (params.palette === 'rgb-split') {
        // Phosphor quantization punch: crisp vivid CRT LED primaries + white hot core
        const q = (v: number) => (v < 0.08 ? 0 : clamp(Math.pow(v, 0.82), 0, 1));
        const qR = q(cR);
        const qG = q(cG);
        const qB = q(cB);
        energy = Math.max(qR, qG, qB);
        if (energy < 0.08) continue;

        outR = Math.round(qR * 255);
        outG = Math.round(qG * 255);
        outB = Math.round(qB * 255);
      } else if (params.palette === 'photo-rgb') {
        sampleRgbBilinear(sourceData.rgba, sw, sh, rx, ry, rgbSampleR);
        sampleRgbBilinear(sourceData.rgba, sw, sh, gx, gy, rgbSampleG);
        sampleRgbBilinear(sourceData.rgba, sw, sh, bx, by, rgbSampleB);

        const pR = clamp(rgbSampleR[0] * cR * 1.48, 0, 1);
        const pG = clamp(rgbSampleG[1] * cG * 1.48, 0, 1);
        const pB = clamp(rgbSampleB[2] * cB * 1.48, 0, 1);
        energy = Math.max(pR, pG, pB);
        if (energy < 0.08) continue;

        // Boost neon phosphor saturation
        const avg = (pR + pG + pB) / 3;
        const sat = 1.45;
        outR = Math.round(clamp(avg + (pR - avg) * sat, 0, 1) * 255);
        outG = Math.round(clamp(avg + (pG - avg) * sat, 0, 1) * 255);
        outB = Math.round(clamp(avg + (pB - avg) * sat, 0, 1) * 255);
      } else if (params.palette === 'thermal-crt') {
        const thermalVal = clamp((cR * 0.34 + cG * 0.42 + cB * 0.24) + (hCell - 0.5) * ditherBreakup * 0.14, 0, 1);
        energy = thermalVal;
        if (energy < 0.09) continue;
        const [tr, tg, tb] = mapThermalColor(thermalVal);
        outR = Math.round(tr);
        outG = Math.round(tg);
        outB = Math.round(tb);
      } else {
        // Acid Mono phosphor emerald + crisp white peak core
        const mono = clamp(cG * 0.65 + (cR + cB) * 0.22, 0, 1);
        energy = mono;
        if (energy < 0.08) continue;
        const hot = smoothstep(0.72, 1.0, mono);
        outR = Math.round(clamp(mono * 62 + hot * 193, 0, 255));
        outG = Math.round(clamp(mono * 255, 0, 255));
        outB = Math.round(clamp(mono * 112 + hot * 143, 0, 255));
      }

      // Compute exact cell rectangle with crisp dark scan-grid gaps & macro-quadrant seams
      const seamExtraX = isMajorCol ? Math.max(1, cellSize * 0.12) : 0;
      const seamExtraY = isMajorRow ? Math.max(1, cellSize * 0.12) : 0;
      const gapX = baseGap + seamExtraX;
      const gapY = baseGap + seamExtraY;

      const x0 = Math.floor(col * cellSize + gapX * 0.5);
      const y0 = Math.floor(row * cellSize + gapY * 0.5);
      const bw = Math.max(1, Math.floor(cellSize - gapX));
      const bh = Math.max(1, Math.floor(cellSize - gapY));

      // Draw colored glowing phosphor cell body (slightly dimmed so crisp white micro-glyph pops inside!)
      const bodyScale = 1 - glyphContrast * 0.16;
      wCtx.fillStyle = `rgb(${Math.round(outR * bodyScale)},${Math.round(outG * bodyScale)},${Math.round(outB * bodyScale)})`;
      wCtx.fillRect(x0, y0, bw, bh);

      // Stamp razor-sharp 5x5 procedural micro-glyph bitmap inside the cell
      if (glyphContrast > 0.04 && bw >= 3 && bh >= 3) {
        const gIdx = clamp(
          Math.floor((energy * 0.78 + hCell * 0.28) * glyphCount),
          0,
          glyphCount - 1
        );
        const bitmap = glyphs[gIdx];
        const glyphAlpha = clamp(glyphContrast * (0.42 + energy * 0.58), 0.18, 0.96);

        // Luminous white-tinted glyph core (slightly tinted by cell's own phosphor hue!)
        const gr = Math.round(outR * 0.28 + 255 * 0.72);
        const gg = Math.round(outG * 0.28 + 255 * 0.72);
        const gb = Math.round(outB * 0.28 + 255 * 0.72);
        wCtx.fillStyle = `rgba(${gr},${gg},${gb},${glyphAlpha.toFixed(2)})`;

        const pad = bw >= 7 ? 1 : 0;
        const innerW = Math.max(2, bw - pad * 2);
        const innerH = Math.max(2, bh - pad * 2);
        const pxW = innerW / 5;
        const pxH = innerH / 5;

        for (let gyi = 0; gyi < 5; gyi++) {
          const rowOff = gyi * 5;
          for (let gxi = 0; gxi < 5; gxi++) {
            if (bitmap.charCodeAt(rowOff + gxi) === 49) {
              const rx0 = x0 + pad + Math.floor(gxi * pxW);
              const ry0 = y0 + pad + Math.floor(gyi * pxH);
              const rw = Math.max(1, Math.ceil(pxW));
              const rh = Math.max(1, Math.ceil(pxH));
              wCtx.fillRect(rx0, ry0, rw, rh);
            }
          }
        }
      }
    }
  }

  // Subtle dark horizontal CRT macro-scanline modulation (keeps grid tactile & authentic)
  if (gridLines > 0.15) {
    wCtx.save();
    wCtx.fillStyle = `rgba(0, 0, 0, ${(gridLines * 0.28).toFixed(2)})`;
    for (let row = 0; row < rows; row += majorCadence) {
      const ly = Math.floor(row * cellSize);
      wCtx.fillRect(0, ly, width, 1);
    }
    for (let col = 0; col < cols; col += majorCadence) {
      const lx = Math.floor(col * cellSize);
      wCtx.fillRect(lx, 0, 1, height);
    }
    wCtx.restore();
  }

  // Composite sharp raster onto targetCanvas
  ctx.save();
  ctx.fillStyle = '#020204';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(workCanvas, 0, 0);

  // Additive CRT Phosphor Bloom pass (makes neon R/G/B/cyan/white glow without blurring crisp glyphs)
  if (phosphorGlow > 0.04) {
    const gw = Math.max(120, Math.round(width * 0.35));
    const gh = Math.max(120, Math.round(height * 0.35));
    if (glowCanvas.width !== gw || glowCanvas.height !== gh) {
      glowCanvas.width = gw;
      glowCanvas.height = gh;
    }
    const gCtx = glowCanvas.getContext('2d');
    if (gCtx) {
      gCtx.clearRect(0, 0, gw, gh);
      gCtx.save();
      gCtx.filter = `blur(${(2.4 + phosphorGlow * 4.6).toFixed(1)}px)`;
      gCtx.drawImage(workCanvas, 0, 0, gw, gh);
      gCtx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp(phosphorGlow * 0.46, 0.05, 0.56);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(glowCanvas, 0, 0, width, height);
      ctx.restore();
    }
  }

  // Subtle circular matte aperture edge + crisp minimalist corner telemetry coordinates (B / A 1 / A 2 D)
  if (vignetteHud > 0.05) {
    const cx = width * 0.5;
    const cy = height * 0.5;
    const outerR = Math.max(width, height) * 0.66;
    const innerR = Math.min(width, height) * (0.42 - vignetteHud * 0.06);
    const vigGrad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    vigGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vigGrad.addColorStop(0.72, `rgba(0, 0, 0, ${(vignetteHud * 0.35).toFixed(2)})`);
    vigGrad.addColorStop(1, `rgba(0, 0, 0, ${(0.58 + vignetteHud * 0.38).toFixed(2)})`);
    ctx.fillStyle = vigGrad;
    ctx.fillRect(0, 0, width, height);

    if (vignetteHud > 0.22) {
      const fontSize = Math.max(11, Math.round(width * 0.02));
      const padX = Math.round(width * 0.055);
      const padY = Math.round(height * 0.085);
      const stepX = Math.round(fontSize * 1.45);
      const stepY = Math.round(fontSize * 1.42);
      const hudAlpha = clamp((vignetteHud - 0.2) * 1.18, 0.15, 0.92);

      const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
      const c1 = letters[seedInt % letters.length];
      const c2 = letters[(seedInt + 1) % letters.length];
      const c3 = letters[(seedInt + 3) % letters.length];
      const n1 = String((Math.round(focalOrigin.x * 9) % 8) + 1);
      const n2 = String((Math.round(focalOrigin.y * 9) % 8) + 1);

      ctx.save();
      ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.fillStyle = `rgba(248, 250, 252, ${hudAlpha.toFixed(2)})`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const baseX = width - padX;
      const baseY = height - padY;

      // Exact minimalist triangular corner matrix cluster matching the reference (B / A 1 / A 2 D)
      ctx.fillText(c2, baseX, baseY - stepY * 2);
      ctx.fillText(c1, baseX - stepX, baseY - stepY);
      ctx.fillText(n1, baseX, baseY - stepY);
      ctx.fillText(c1, baseX - stepX * 2, baseY);
      ctx.fillText(n2, baseX - stepX, baseY);
      ctx.fillText(c3, baseX, baseY);
      ctx.restore();
    }
  }

  // Native Transparency Brush reveal mask (reveals crisp original photo smoothly where painted)
  if (hasTransparencyMask && transparencyMaskCanvas) {
    if (maskCanvas.width !== width || maskCanvas.height !== height) {
      maskCanvas.width = width;
      maskCanvas.height = height;
    }
    const mCtx = maskCanvas.getContext('2d');
    if (mCtx) {
      mCtx.globalCompositeOperation = 'source-over';
      mCtx.clearRect(0, 0, width, height);
      mCtx.drawImage(sourceImage, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
      mCtx.globalCompositeOperation = 'destination-in';
      mCtx.drawImage(transparencyMaskCanvas, 0, 0, width, height);
      mCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(maskCanvas, 0, 0);

      if (showMaskOverlay) {
        mCtx.clearRect(0, 0, width, height);
        mCtx.fillStyle = 'rgba(245, 158, 11, 0.30)';
        mCtx.fillRect(0, 0, width, height);
        mCtx.globalCompositeOperation = 'destination-in';
        mCtx.drawImage(transparencyMaskCanvas, 0, 0, width, height);
        mCtx.globalCompositeOperation = 'source-over';
        ctx.drawImage(maskCanvas, 0, 0);
      }
    }
  }

  // Optional Split Compare overlay (Original Photo on Left / RGB Matrix on Right)
  if (splitRatio !== null) {
    const splitX = Math.round(width * clamp(splitRatio, 0, 1));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, height);
    ctx.clip();
    ctx.drawImage(sourceImage, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(splitX + 0.5, 0);
    ctx.lineTo(splitX + 0.5, height);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

// =============================================================================
// Current Studio Configuration & Drop-In Helpers
// =============================================================================

export const rgbMatrixConfig: RgbMatrixParams = {
  palette: 'rgb-split',
  glyphSet: 'micro-tech',
  cellDensity: 78,
  chromaSpread: 68,
  glyphContrast: 0.78,
  shadowCutoff: 0.34,
  ditherBreakup: 0.62,
  phosphorGlow: 0.54,
  gridLines: 0.64,
  vignetteHud: 0.48,
  seed: 23,
};

export const matrixOpticalAnchor = {
  x: 0.500,
  y: 0.440,
};

/**
 * Stateful reusable engine for real-time interactive sliders & optical center anchors.
 * Reuses internal offscreen canvases and caches image/backdrop analysis automatically.
 */
export function createRgbMatrixEngine() {
  const analysisCanvas = document.createElement('canvas');
  const workCanvas = document.createElement('canvas');
  const glowCanvas = document.createElement('canvas');
  const maskCanvas = document.createElement('canvas');

  let cachedImg: HTMLImageElement | null = null;
  let cachedAspect = 0;
  let cachedData: AnalyzedMatrixSource | null = null;

  return {
    render(
      targetCanvas: HTMLCanvasElement,
      sourceImage: HTMLImageElement,
      overrides: Partial<RgbMatrixParams> = {},
      focal: { x: number; y: number } = matrixOpticalAnchor,
      extras?: {
        transparencyMaskCanvas?: HTMLCanvasElement | null;
        hasTransparencyMask?: boolean;
        showMaskOverlay?: boolean;
        splitRatio?: number | null;
      }
    ): void {
      const aspect = targetCanvas.width / Math.max(1, targetCanvas.height);
      if (cachedImg !== sourceImage || Math.abs(cachedAspect - aspect) > 0.002 || !cachedData) {
        cachedData = analyzeMatrixSource(sourceImage, analysisCanvas, aspect);
        cachedImg = sourceImage;
        cachedAspect = aspect;
      }

      renderRgbMatrix({
        targetCanvas,
        workCanvas,
        glowCanvas,
        maskCanvas,
        sourceImage,
        sourceData: cachedData,
        params: { ...rgbMatrixConfig, ...overrides },
        focalOrigin: focal,
        ...extras,
      });
    },
  };
}

/**
 * One-shot convenience helper to render RGB Matrix onto any HTMLCanvasElement.
 */
export function applyRgbMatrix(
  canvas: HTMLCanvasElement,
  sourceImage: HTMLImageElement,
  overrides: Partial<RgbMatrixParams> = {},
  focal: { x: number; y: number } = matrixOpticalAnchor
): void {
  const engine = createRgbMatrixEngine();
  engine.render(canvas, sourceImage, overrides, focal);
}

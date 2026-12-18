// =============================================================================
// Displace Tear Engine — Standalone Zero-Dependency TypeScript Module
// Ready to drop directly into Antigravity or any Vite / React / Canvas2D project
// =============================================================================

// Displace Tear / Acrylic Collage Engine
// Replicates the high-key monochrome Photoshop Displacement Map + Torn Acrylic Collage aesthetic:
// 1. Editorial high-key silver-gelatin darkroom grade (or warm baryta plate / original color)
//    with edge-preserving porcelain skin smoothing while keeping hair strands & eyelashes razor sharp.
// 2. Terraced organic fluid displacement map (multi-octave domain-warped acrylic/ink-wash strata)
//    producing intact displaced strips, crisp torn boundaries, and iconic top-edge vertical clamp streaks.
// 3. Saliency-guided Echoed Feature Cutouts (duplicated eyes/brows/dark-hair splashes masked by
//    fractal torn-paint silhouettes with detached micro-flecks and subtle wet-ink rims).
// 4. Creamy porcelain wet-acrylic smears, bright alabaster gesso tears cutting into the collar/hair,
//    crisp ink-peel fracture lines, native Transparency Brush support, and live GLSL / TypeScript exports.

export type CollageGradeId = 'silver-bw' | 'warm-plate' | 'original-color';

export interface DisplaceCollageParams {
  grade: CollageGradeId;
  displaceAmount: number; // 0..100 px displacement intensity
  tearScale: number; // 0.5..2.0 scale of organic torn acrylic islands
  echoFragments: number; // 0..1 echoed facial/subject torn collage cutouts
  smearCream: number; // 0..1 creamy porcelain paint smears & smooth skin contrast
  whitePeel: number; // 0..1 bright alabaster gesso cutouts & hair flecks
  inkEdges: number; // 0..1 crisp dark wet-ink tear contours & fracture droplets
  edgeStretch: number; // 0..1 top-border Photoshop Displace clamp-to-edge streaks
  seed: number; // 1..99 deterministic tear & cutout layout seed
}

export const DEFAULT_COLLAGE_PARAMS: DisplaceCollageParams = {
  grade: 'silver-bw',
  displaceAmount: 58,
  tearScale: 1.0,
  echoFragments: 0.78,
  smearCream: 0.62,
  whitePeel: 0.58,
  inkEdges: 0.72,
  edgeStretch: 0.68,
  seed: 17,
};

export const COLLAGE_GRADES: { id: CollageGradeId; name: string }[] = [
  { id: 'silver-bw', name: 'Silver B&W' },
  { id: 'warm-plate', name: 'Warm Plate' },
  { id: 'original-color', name: 'Color' },
];

export interface CollageSaliencyAnchor {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  energy: number;
  isDark: boolean;
}

export interface AnalyzedCollageSource {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  luma: Float32Array;
  edgeMag: Float32Array;
  anchors: CollageSaliencyAnchor[];
  darkAnchors: CollageSaliencyAnchor[];
  lumaLow: number;
  lumaHigh: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createRng(seed: number): () => number {
  let state = (Math.floor(seed * 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

function fbm4(x: number, y: number, seed: number): number {
  let val = 0;
  let amp = 0.52;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < 4; i++) {
    val += amp * valueNoise2D(x * freq, y * freq, seed + i * 37);
    norm += amp;
    freq *= 2.04;
    amp *= 0.5;
  }
  return val / norm;
}

function warpedAcrylicNoise(x: number, y: number, seed: number): number {
  const wx = fbm4(x * 0.92 + 3.1, y * 0.92 + 1.7, seed + 101) - 0.5;
  const wy = fbm4(x * 0.92 + 7.4, y * 0.92 + 5.2, seed + 211) - 0.5;
  return fbm4(x + wx * 1.45, y + wy * 1.45, seed + 307);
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
 * Analyzes source image for luminance normalization, edge saliency (eyes, brows, lips),
 * and dark hair/shadow anchors for organic torn collage fragments.
 */
export function analyzeCollageSource(
  sourceImage: HTMLImageElement,
  analysisCanvas: HTMLCanvasElement,
  targetAspect: number
): AnalyzedCollageSource {
  const w = 240;
  const h = Math.max(140, Math.round(w / Math.max(0.4, targetAspect)));
  analysisCanvas.width = w;
  analysisCanvas.height = h;

  const ctx = analysisCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    const n = w * h;
    return {
      width: w,
      height: h,
      rgba: new Uint8ClampedArray(n * 4),
      luma: new Float32Array(n),
      edgeMag: new Float32Array(n),
      anchors: [],
      darkAnchors: [],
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
  const edgeMag = new Float32Array(total);
  const hist = new Uint32Array(256);

  for (let i = 0, p = 0; i < total; i++, p += 4) {
    const l = (0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) / 255;
    luma[i] = l;
    hist[clamp(Math.floor(l * 255), 0, 255)]++;
  }

  // 3rd and 97th percentiles for high-key silver-gelatin contrast range
  let acc = 0;
  let lumaLow = 0.03;
  let lumaHigh = 0.97;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= total * 0.03) {
      lumaLow = b / 255;
      break;
    }
  }
  acc = 0;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= total * 0.97) {
      lumaHigh = b / 255;
      break;
    }
  }

  // Sobel edge magnitude
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const gx =
        -luma[idx - w - 1] -
        2 * luma[idx - 1] -
        luma[idx + w - 1] +
        luma[idx - w + 1] +
        2 * luma[idx + 1] +
        luma[idx + w + 1];
      const gy =
        -luma[idx - w - 1] -
        2 * luma[idx - w] -
        luma[idx - w + 1] +
        luma[idx + w - 1] +
        2 * luma[idx + w] +
        luma[idx + w + 1];
      edgeMag[idx] = clamp(Math.hypot(gx, gy) * 1.15, 0, 1);
    }
  }

  // Extract regional saliency anchors on a 10x12 grid to locate facial features (eyes, brows, lips)
  // and dark dramatic hair/shadow pockets cleanly on ANY photo
  const gridCols = 10;
  const gridRows = 12;
  const featureCandidates: CollageSaliencyAnchor[] = [];
  const darkCandidates: CollageSaliencyAnchor[] = [];

  for (let gy = 1; gy < gridRows - 1; gy++) {
    for (let gx = 1; gx < gridCols - 1; gx++) {
      const x0 = Math.floor((gx / gridCols) * w);
      const x1 = Math.floor(((gx + 1) / gridCols) * w);
      const y0 = Math.floor((gy / gridRows) * h);
      const y1 = Math.floor(((gy + 1) / gridRows) * h);

      let edgeSum = 0;
      let lumaSum = 0;
      let minL = 1;
      let maxL = 0;
      let count = 0;

      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = y * w + x;
          const l = luma[idx];
          edgeSum += edgeMag[idx];
          lumaSum += l;
          if (l < minL) minL = l;
          if (l > maxL) maxL = l;
          count++;
        }
      }
      if (count === 0) continue;

      const avgEdge = edgeSum / count;
      const avgLuma = lumaSum / count;
      const localContrast = maxL - minL;
      const nx = (gx + 0.5) / gridCols;
      const ny = (gy + 0.5) / gridRows;

      // Central portrait weighting favors eyes/brows/mouth over background clutter
      const centerWeight = 1 - smoothstep(0.28, 0.62, Math.hypot((nx - 0.5) * 1.15, (ny - 0.44) * 0.95));
      const featureScore = (avgEdge * 0.55 + localContrast * 0.45) * (0.45 + centerWeight * 0.85);

      if (avgLuma > 0.16 && avgLuma < 0.84) {
        featureCandidates.push({
          x: nx,
          y: ny,
          energy: featureScore,
          isDark: false,
        });
      }
      if (avgLuma < 0.36) {
        darkCandidates.push({
          x: nx,
          y: ny,
          energy: (0.42 - avgLuma) * 1.6 + avgEdge * 0.65,
          isDark: true,
        });
      }
    }
  }

  featureCandidates.sort((a, b) => b.energy - a.energy);
  darkCandidates.sort((a, b) => b.energy - a.energy);

  // Pick well-separated top anchors
  const pickSpaced = (list: CollageSaliencyAnchor[], limit: number, minDist: number) => {
    const picked: CollageSaliencyAnchor[] = [];
    for (const item of list) {
      if (picked.every((p) => Math.hypot(p.x - item.x, p.y - item.y) >= minDist)) {
        picked.push(item);
        if (picked.length >= limit) break;
      }
    }
    return picked;
  };

  const anchors = pickSpaced(featureCandidates, 8, 0.14);
  const darkAnchors = pickSpaced(darkCandidates, 4, 0.16);

  return {
    width: w,
    height: h,
    rgba,
    luma,
    edgeMag,
    anchors,
    darkAnchors,
    lumaLow,
    lumaHigh,
  };
}

/**
 * Applies editorial Silver-Gelatin High-Key B&W, Warm Baryta Plate, or Crisp Color grading
 * onto an RGBA buffer in-place, with subtle edge-preserving porcelain skin softening.
 */
function gradePortraitPixels(
  data: Uint8ClampedArray,
  smoothData: Uint8ClampedArray | null,
  width: number,
  height: number,
  grade: CollageGradeId,
  lumaLow: number,
  lumaHigh: number,
  smearCream: number
): void {
  const range = Math.max(0.24, lumaHigh - lumaLow);
  const porcelainAmt = clamp(smearCream * 0.72, 0, 0.78);

  for (let i = 0, total = width * height; i < total; i++) {
    const p = i * 4;
    let r = data[p];
    let g = data[p + 1];
    let b = data[p + 2];

    // Edge-preserving porcelain smoothing: smooth flat midtone skin while keeping hair/eyes sharp
    if (smoothData && porcelainAmt > 0.01) {
      const sr = smoothData[p];
      const sg = smoothData[p + 1];
      const sb = smoothData[p + 2];
      const diff = (Math.abs(r - sr) + Math.abs(g - sg) + Math.abs(b - sb)) / (3 * 255);
      // Only blend where local contrast is gentle (skin planes, cheeks, chin), never across dark hair strands/eyelashes
      const smoothMask = (1 - smoothstep(0.035, 0.14, diff)) * porcelainAmt;
      r = r + (sr - r) * smoothMask;
      g = g + (sg - g) * smoothMask;
      b = b + (sb - b) * smoothMask;
    }

    const rawLum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const normL = clamp((rawLum - lumaLow) / range, 0, 1);

    // Editorial high-key silver S-curve: luminous porcelain midtones, clean alabaster paper whites, velvety ink blacks
    const lifted = Math.pow(normL, 0.86);
    const sCurve = lifted * lifted * (3 - 2 * lifted);
    const highKeyL = clamp(lifted * 0.42 + sCurve * 0.58, 0, 1);
    const paperMapped = 10 + highKeyL * 238; // deep ink #0A0A0D -> crisp gallery paper #F8F8FA

    if (grade === 'silver-bw') {
      data[p] = clamp(paperMapped, 0, 255);
      data[p + 1] = clamp(paperMapped, 0, 255);
      data[p + 2] = clamp(paperMapped + (1 - highKeyL) * 2.5, 0, 255);
      data[p + 3] = 255;
    } else if (grade === 'warm-plate') {
      data[p] = clamp(paperMapped + 5 * highKeyL, 0, 255);
      data[p + 1] = clamp(paperMapped + 1.5 * highKeyL, 0, 255);
      data[p + 2] = clamp(paperMapped - 7 * (0.3 + highKeyL * 0.7), 0, 255);
      data[p + 3] = 255;
    } else {
      // Original color with matching high-key editorial lift & clean contrast
      const lumScale = rawLum > 0.02 ? (paperMapped / 255) / rawLum : 1;
      const safeScale = clamp(lumScale, 0.65, 1.48);
      const nr = r * safeScale;
      const ng = g * safeScale;
      const nb = b * safeScale;
      const nLum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
      const sat = 1.08;
      data[p] = clamp(nLum + (nr - nLum) * sat, 0, 255);
      data[p + 1] = clamp(nLum + (ng - nLum) * sat, 0, 255);
      data[p + 2] = clamp(nLum + (nb - nLum) * sat, 0, 255);
      data[p + 3] = 255;
    }
  }
}

/**
 * Generates an organic fractal torn-acrylic cutout patch on a dedicated scratch canvas
 * (sharp ink-blot / torn-paint silhouette + tiny detached satellite paint flecks).
 */
function buildTornCutoutPatch(
  patchCanvas: HTMLCanvasElement,
  gradedCanvas: HTMLCanvasElement,
  srcCenterX: number,
  srcCenterY: number,
  patchW: number,
  patchH: number,
  seedInt: number,
  edgeCrispness: number,
  inkRimStrength: number,
  isWhitePeel: boolean
): void {
  const pw = Math.max(32, Math.round(patchW));
  const ph = Math.max(32, Math.round(patchH));
  patchCanvas.width = pw;
  patchCanvas.height = ph;

  const pCtx = patchCanvas.getContext('2d', { willReadFrequently: true });
  if (!pCtx) return;

  pCtx.clearRect(0, 0, pw, ph);
  if (isWhitePeel) {
    // Alabaster gallery paper / gesso white paint body
    const grad = pCtx.createLinearGradient(0, 0, pw, ph);
    grad.addColorStop(0, '#F7F7F8');
    grad.addColorStop(0.55, '#EFEFF2');
    grad.addColorStop(1, '#FAFAFB');
    pCtx.fillStyle = grad;
    pCtx.fillRect(0, 0, pw, ph);
  } else {
    const sx = clamp(Math.round(srcCenterX - pw * 0.5), 0, Math.max(0, gradedCanvas.width - pw));
    const sy = clamp(Math.round(srcCenterY - ph * 0.5), 0, Math.max(0, gradedCanvas.height - ph));
    pCtx.drawImage(gradedCanvas, sx, sy, pw, ph, 0, 0, pw, ph);
  }

  const imgData = pCtx.getImageData(0, 0, pw, ph);
  const d = imgData.data;

  // Anisotropic organic shape parameters
  const freqX = 3.2 + (seedInt % 5) * 0.42;
  const freqY = 4.1 + ((seedInt * 3) % 5) * 0.38;
  const offX = (seedInt * 1.37) % 19;
  const offY = (seedInt * 2.19) % 23;
  const thresh = 0.48;
  const feather = clamp(0.022 + (1 - edgeCrispness) * 0.035, 0.014, 0.06);

  for (let y = 0; y < ph; y++) {
    const ny = (y / ph) * 2 - 1;
    for (let x = 0; x < pw; x++) {
      const nx = (x / pw) * 2 - 1;
      const radial = Math.hypot(nx * 0.96, ny * 1.06);

      // Skip far outside corners early
      if (radial > 1.25) {
        d[(y * pw + x) * 4 + 3] = 0;
        continue;
      }

      // Organic warped tear contour + high-frequency jagged acrylic fringe
      const macroNoise = warpedAcrylicNoise((nx + 1) * freqX * 0.5 + offX, (ny + 1) * freqY * 0.5 + offY, seedInt);
      const microJagged = valueNoise2D((nx + 1) * freqX * 2.7 + offX, (ny + 1) * freqY * 2.7 + offY, seedInt + 59);
      const fleckNoise = valueNoise2D((nx + 1) * freqX * 5.2 + offX * 2, (ny + 1) * freqY * 5.2 + offY * 2, seedInt + 131);

      const field = 1.0 - radial * 0.88 + (macroNoise - 0.5) * 0.78 + (microJagged - 0.5) * 0.24;

      // Tiny detached satellite paint flecks just outside the torn edge
      const inHalo = radial > 0.55 && radial < 1.08 && field > thresh - 0.14 && field < thresh;
      const isFleck = inHalo && fleckNoise > 0.76;

      let alpha = isFleck ? 0.92 : smoothstep(thresh - feather, thresh + feather, field);

      const p = (y * pw + x) * 4;
      if (alpha <= 0.01) {
        d[p + 3] = 0;
        continue;
      }

      // Crisp wet-ink / peeled-paint rim along the exact torn boundary
      if (!isWhitePeel && inkRimStrength > 0.05 && !isFleck) {
        const edgeBand = Math.abs(field - (thresh + feather * 1.2));
        if (edgeBand < 0.028) {
          const rimFactor = (1 - edgeBand / 0.028) * inkRimStrength;
          const curLum = (0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) / 255;
          if (curLum > 0.38) {
            // Crisp dark wet-ink fissure edge on light torn acrylic
            const darkPull = rimFactor * 0.78;
            d[p] = clamp(d[p] * (1 - darkPull) + 12 * darkPull, 0, 255);
            d[p + 1] = clamp(d[p + 1] * (1 - darkPull) + 12 * darkPull, 0, 255);
            d[p + 2] = clamp(d[p + 2] * (1 - darkPull) + 15 * darkPull, 0, 255);
          } else {
            // Subtle peeled-gesso bright paper highlight on dark torn edges
            const brightPull = rimFactor * 0.55;
            d[p] = clamp(d[p] + (246 - d[p]) * brightPull, 0, 255);
            d[p + 1] = clamp(d[p + 1] + (246 - d[p + 1]) * brightPull, 0, 255);
            d[p + 2] = clamp(d[p + 2] + (248 - d[p + 2]) * brightPull, 0, 255);
          }
        }
      } else if (isWhitePeel && inkRimStrength > 0.05 && !isFleck) {
        // Subtle graphite paper-tear contour along white gesso edge
        const edgeBand = Math.abs(field - (thresh + feather));
        if (edgeBand < 0.022 && microJagged > 0.42) {
          const rim = (1 - edgeBand / 0.022) * inkRimStrength * 0.52;
          d[p] = clamp(d[p] * (1 - rim) + 38 * rim, 0, 255);
          d[p + 1] = clamp(d[p + 1] * (1 - rim) + 38 * rim, 0, 255);
          d[p + 2] = clamp(d[p + 2] * (1 - rim) + 42 * rim, 0, 255);
        }
      }

      d[p + 3] = Math.round(alpha * 255);
    }
  }

  pCtx.putImageData(imgData, 0, 0);
}

export interface RenderDisplaceCollageOptions {
  targetCanvas: HTMLCanvasElement;
  workCanvas: HTMLCanvasElement;
  gradedCanvas: HTMLCanvasElement;
  patchCanvas: HTMLCanvasElement;
  sourceImage: HTMLImageElement;
  sourceData: AnalyzedCollageSource;
  params: DisplaceCollageParams;
  focalOrigin: { x: number; y: number };
  transparencyMaskCanvas?: HTMLCanvasElement | null;
  hasTransparencyMask?: boolean;
  showMaskOverlay?: boolean;
  splitRatio?: number | null;
}

/**
 * Renders the Displace Tear / Torn Acrylic Collage portrait onto targetCanvas.
 */
export function renderDisplaceCollage({
  targetCanvas,
  workCanvas,
  gradedCanvas,
  patchCanvas,
  sourceImage,
  sourceData,
  params,
  focalOrigin,
  transparencyMaskCanvas = null,
  hasTransparencyMask = false,
  showMaskOverlay = false,
  splitRatio = null,
}: RenderDisplaceCollageOptions): void {
  const ctx = targetCanvas.getContext('2d');
  if (!ctx || !sourceImage.complete || sourceImage.naturalWidth === 0) return;

  const width = targetCanvas.width;
  const height = targetCanvas.height;
  const targetAspect = width / Math.max(1, height);
  const crop = getCoverCrop(sourceImage.naturalWidth, sourceImage.naturalHeight, targetAspect);

  const displacePx = clamp(params.displaceAmount, 0, 100) * (width / 840);
  const tearScale = clamp(params.tearScale, 0.45, 2.2);
  const echoFragments = clamp(params.echoFragments, 0, 1);
  const smearCream = clamp(params.smearCream, 0, 1);
  const whitePeel = clamp(params.whitePeel, 0, 1);
  const inkEdges = clamp(params.inkEdges, 0, 1);
  const edgeStretch = clamp(params.edgeStretch, 0, 1);
  const seedInt = Math.round(params.seed) * 37 + 13;
  const rng = createRng(params.seed * 41.3 + 7.9);

  // ---------------------------------------------------------------------------
  // PASS 1: Prepare full-resolution editorial graded portrait + porcelain skin pass
  // ---------------------------------------------------------------------------
  if (gradedCanvas.width !== width || gradedCanvas.height !== height) {
    gradedCanvas.width = width;
    gradedCanvas.height = height;
  }
  const gCtx = gradedCanvas.getContext('2d', { willReadFrequently: true });
  if (!gCtx) return;

  gCtx.imageSmoothingEnabled = true;
  gCtx.imageSmoothingQuality = 'high';
  gCtx.drawImage(sourceImage, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);

  // Optional softly blurred copy for edge-preserving porcelain skin smoothing
  let smoothPixels: Uint8ClampedArray | null = null;
  if (smearCream > 0.03) {
    if (workCanvas.width !== width || workCanvas.height !== height) {
      workCanvas.width = width;
      workCanvas.height = height;
    }
    const sCtx = workCanvas.getContext('2d', { willReadFrequently: true });
    if (sCtx) {
      sCtx.save();
      sCtx.filter = `blur(${(2.4 + smearCream * 4.2).toFixed(1)}px)`;
      sCtx.drawImage(gradedCanvas, 0, 0);
      sCtx.restore();
      smoothPixels = sCtx.getImageData(0, 0, width, height).data;
    }
  }

  const gradedImg = gCtx.getImageData(0, 0, width, height);
  gradePortraitPixels(
    gradedImg.data,
    smoothPixels,
    width,
    height,
    params.grade,
    sourceData.lumaLow,
    sourceData.lumaHigh,
    smearCream
  );
  gCtx.putImageData(gradedImg, 0, 0);

  // ---------------------------------------------------------------------------
  // PASS 2: Terraced Organic Photoshop Displacement Map + Top-Edge Clamp Streaks
  // Computed on an intermediate crisp buffer (520px wide) for smooth interactive speed
  // with bilinear sampling & crisp terrace cliffs.
  // ---------------------------------------------------------------------------
  const procW = Math.min(width, 540);
  const procH = Math.max(120, Math.round((procW * height) / width));

  if (workCanvas.width !== procW || workCanvas.height !== procH) {
    workCanvas.width = procW;
    workCanvas.height = procH;
  }
  const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wCtx) return;

  wCtx.imageSmoothingEnabled = true;
  wCtx.imageSmoothingQuality = 'high';
  wCtx.drawImage(gradedCanvas, 0, 0, procW, procH);
  const srcBuf = wCtx.getImageData(0, 0, procW, procH).data;
  const outImg = wCtx.createImageData(procW, procH);
  const outBuf = outImg.data;

  // Coarse 1/2-res scalar acrylic displacement map for snappy multi-octave warped noise
  const mapW = Math.ceil(procW * 0.5);
  const mapH = Math.ceil(procH * 0.5);
  const tearField = new Float32Array(mapW * mapH);
  const streakField = new Float32Array(mapW * mapH);

  const fxScale = (3.4 / tearScale) * (focalOrigin.x * 0.25 + 0.88);
  const fyScale = (4.6 / tearScale) * (focalOrigin.y * 0.25 + 0.88);
  const seedOffX = (seedInt % 29) * 0.73 + (focalOrigin.x - 0.5) * 2.2;
  const seedOffY = ((seedInt * 3) % 31) * 0.61 + (focalOrigin.y - 0.5) * 2.2;

  for (let my = 0; my < mapH; my++) {
    const ny = my / mapH;
    for (let mx = 0; mx < mapW; mx++) {
      const nx = mx / mapW;
      const idx = my * mapW + mx;
      // Domain-warped organic acrylic plate height
      const wv = warpedAcrylicNoise(nx * fxScale + seedOffX, ny * fyScale + seedOffY, seedInt);
      // Horizontal/diagonal paint-drag streak modulation
      const drag = fbm4(nx * fxScale * 0.55 + seedOffX, ny * fyScale * 1.9 + seedOffY, seedInt + 73);
      tearField[idx] = clamp(wv * 0.72 + drag * 0.28, 0, 1);
      streakField[idx] = valueNoise2D(nx * 18 / tearScale + seedOffX, ny * 2.6, seedInt + 157);
    }
  }

  // Distinct cohesive shift vectors for 4 organic displaced strata (intact fragments, not mushy wobble)
  const scaleToProc = procW / width;
  const dAmp = displacePx * scaleToProc;
  const strataDx = [
    0,
    -dAmp * 0.52,
    dAmp * 0.68,
    -dAmp * 0.24,
  ];
  const strataDy = [
    0,
    -dAmp * 0.76, // shifts upper features cleanly downward into lower cheek!
    dAmp * 0.34,
    -dAmp * 1.18, // bold vertical tear & top-border clamp stretch
  ];

  // Store stratum index per pixel to detect crisp torn-acrylic seam cliffs
  const strataIds = new Uint8Array(procW * procH);

  const sampleMap = (arr: Float32Array, nx: number, ny: number): number => {
    const gx = clamp(nx * (mapW - 1), 0, mapW - 1.001);
    const gy = clamp(ny * (mapH - 1), 0, mapH - 1.001);
    const x0 = gx | 0;
    const y0 = gy | 0;
    const fx = gx - x0;
    const fy = gy - y0;
    const i00 = y0 * mapW + x0;
    const v0 = arr[i00] + (arr[i00 + 1] - arr[i00]) * fx;
    const v1 = arr[i00 + mapW] + (arr[i00 + mapW + 1] - arr[i00 + mapW]) * fx;
    return v0 + (v1 - v0) * fy;
  };

  for (let y = 0; y < procH; y++) {
    const ny = y / procH;
    // Focus displacement strongest across the face/mid-portrait while keeping outer silhouette grounded
    const topBand = 1 - smoothstep(0.015, 0.085, ny);

    for (let x = 0; x < procW; x++) {
      const nx = x / procW;
      const mVal = sampleMap(tearField, nx, ny);
      const sVal = sampleMap(streakField, nx, ny);

      // Crisp organic strata assignment (keeps eyes, lips & hair intact inside each torn island)
      const faceProximity = 1 - smoothstep(0.24, 0.66, Math.hypot((nx - focalOrigin.x) * 1.05, (ny - focalOrigin.y) * 0.92));
      const modulated = clamp(mVal + (faceProximity - 0.35) * 0.14, 0, 1);

      let sId = 0;
      if (modulated > 0.72) sId = 3;
      else if (modulated > 0.56) sId = 2;
      else if (modulated > 0.41) sId = 1;
      else sId = 0;

      // Iconic Photoshop Displace top-margin vertical pixel stretch (clamp-to-edge streaks above hair)
      let dx = strataDx[sId];
      let dy = strataDy[sId];

      // Subtle liquid micro-flow inside non-zero strata so edges feel painted rather than digital boxes
      if (sId !== 0 && dAmp > 0.5) {
        dx += (sVal - 0.5) * dAmp * 0.24;
        dy += (mVal - 0.5) * dAmp * 0.18;
      }

      if (topBand > 0.01 && edgeStretch > 0.02) {
        const stretchPull = topBand * edgeStretch * (0.35 + sVal * 0.95) * (procH * 0.085);
        dy -= stretchPull;
      }

      const idx = y * procW + x;
      strataIds[idx] = sId;

      // Bilinear sample from graded portrait with clamp-to-edge (creates authentic vertical edge streaks!)
      const sx = clamp(x + dx, 0, procW - 1.001);
      const sy = clamp(y + dy, 0, procH - 1.001);
      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;

      const p00 = (y0 * procW + x0) * 4;
      const p10 = p00 + 4;
      const p01 = p00 + procW * 4;
      const p11 = p01 + 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const outP = idx * 4;
      outBuf[outP] = srcBuf[p00] * w00 + srcBuf[p10] * w10 + srcBuf[p01] * w01 + srcBuf[p11] * w11;
      outBuf[outP + 1] =
        srcBuf[p00 + 1] * w00 + srcBuf[p10 + 1] * w10 + srcBuf[p01 + 1] * w01 + srcBuf[p11 + 1] * w11;
      outBuf[outP + 2] =
        srcBuf[p00 + 2] * w00 + srcBuf[p10 + 2] * w10 + srcBuf[p01 + 2] * w01 + srcBuf[p11 + 2] * w11;
      outBuf[outP + 3] = 255;
    }
  }

  // Etch crisp dark wet-ink fissure edges & peeled-paint highlights right along stratum cliffs!
  if (inkEdges > 0.03 && displacePx > 2) {
    for (let y = 1; y < procH - 1; y++) {
      for (let x = 1; x < procW - 1; x++) {
        const idx = y * procW + x;
        const cur = strataIds[idx];
        const diffLeft = strataIds[idx - 1] !== cur;
        const diffUp = strataIds[idx - procW] !== cur;
        const diffRight = strataIds[idx + 1] !== cur;
        const diffDown = strataIds[idx + procW] !== cur;

        if (diffLeft || diffUp || diffRight || diffDown) {
          const outP = idx * 4;
          const lum = (0.299 * outBuf[outP] + 0.587 * outBuf[outP + 1] + 0.114 * outBuf[outP + 2]) / 255;
          // Organic break-up so seam lines look hand-torn like wet ink rather than uniform wireframes
          const breakNoise = valueNoise2D(x * 0.09, y * 0.09, seedInt + 389);
          if (breakNoise < 0.24) continue;

          const strength = inkEdges * (0.45 + breakNoise * 0.55);
          if (lum > 0.34) {
            // Sharp dark charcoal/ink crackle edge
            const pull = clamp(strength * 0.82, 0, 0.9);
            outBuf[outP] = outBuf[outP] * (1 - pull) + 14 * pull;
            outBuf[outP + 1] = outBuf[outP + 1] * (1 - pull) + 14 * pull;
            outBuf[outP + 2] = outBuf[outP + 2] * (1 - pull) + 17 * pull;
          } else {
            // Thin white torn-paint lip on dark hair/shadow seams
            const lift = clamp(strength * 0.62, 0, 0.78);
            outBuf[outP] = outBuf[outP] + (246 - outBuf[outP]) * lift;
            outBuf[outP + 1] = outBuf[outP + 1] + (246 - outBuf[outP + 1]) * lift;
            outBuf[outP + 2] = outBuf[outP + 2] + (248 - outBuf[outP + 2]) * lift;
          }
        }
      }
    }
  }

  wCtx.putImageData(outImg, 0, 0);

  // Draw base full-res sharp portrait first, then composite displaced canvas seamlessly
  // (keeps untouched regions razor sharp while displaced regions bring full terraced drama)
  ctx.save();
  ctx.fillStyle = '#F5F5F7';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(workCanvas, 0, 0, width, height);

  // ---------------------------------------------------------------------------
  // PASS 3: Creamy Porcelain Wet-Acrylic Paint Smears (nose bridge / cheek / chin veils)
  // ---------------------------------------------------------------------------
  if (smearCream > 0.04) {
    const smearCount = Math.round(3 + smearCream * 5);
    for (let s = 0; s < smearCount; s++) {
      const fx = clamp(focalOrigin.x + (rng() - 0.5) * 0.44, 0.16, 0.84);
      const fy = clamp(focalOrigin.y + (rng() - 0.42) * 0.48, 0.22, 0.82);
      const sx = fx * width;
      const sy = fy * height;
      const smearW = width * (0.14 + rng() * 0.18) * tearScale;
      const smearH = height * (0.045 + rng() * 0.085) * tearScale;

      // Sample local light tone from graded canvas so the smear feels like dragged wet paint
      const sampleX = clamp(Math.floor(fx * sourceData.width), 0, sourceData.width - 1);
      const sampleY = clamp(Math.floor(fy * sourceData.height), 0, sourceData.height - 1);
      const sampleL = sourceData.luma[sampleY * sourceData.width + sampleX];
      const mappedL = clamp(
        180 + smoothstep(0.18, 0.92, sampleL) * 66,
        165,
        246
      );

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate((rng() - 0.5) * 0.28);

      const grad = ctx.createRadialGradient(0, 0, smearH * 0.12, 0, 0, smearW * 0.62);
      const smearAlpha = clamp(smearCream * (0.28 + rng() * 0.28), 0.08, 0.64);
      if (params.grade === 'warm-plate') {
        grad.addColorStop(0, `rgba(${Math.round(mappedL + 4)}, ${Math.round(mappedL)}, ${Math.round(mappedL - 8)}, ${smearAlpha.toFixed(3)})`);
        grad.addColorStop(0.65, `rgba(${Math.round(mappedL + 2)}, ${Math.round(mappedL - 2)}, ${Math.round(mappedL - 10)}, ${(smearAlpha * 0.48).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(236, 232, 224, 0)');
      } else {
        const v = Math.round(mappedL);
        grad.addColorStop(0, `rgba(${v}, ${v}, ${Math.min(255, v + 2)}, ${smearAlpha.toFixed(3)})`);
        grad.addColorStop(0.65, `rgba(${v}, ${v}, ${Math.min(255, v + 2)}, ${(smearAlpha * 0.45).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${v}, ${v}, ${v}, 0)`);
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, smearW * 0.6, smearH * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // PASS 4: Full-Resolution Echoed Facial Feature Cutouts & Dark Torn Ink Splashes
  // (Reproduces the iconic duplicated right eye/brow & left-cheek dark torn splash!)
  // ---------------------------------------------------------------------------
  if (echoFragments > 0.04) {
    // 4a. Dramatic dark hair/shadow torn splashes pulled across cheek/face
    const darkCount = Math.max(1, Math.round(echoFragments * 2.4));
    const darkPool = sourceData.darkAnchors;
    for (let i = 0; i < darkCount; i++) {
      const anchor = darkPool[i % Math.max(1, darkPool.length)] ?? {
        x: clamp(focalOrigin.x - 0.22, 0.14, 0.86),
        y: clamp(focalOrigin.y - 0.14, 0.14, 0.86),
        energy: 0.8,
        isDark: true,
      };
      const pw = width * (0.18 + rng() * 0.14) * tearScale;
      const ph = height * (0.14 + rng() * 0.12) * tearScale;
      const srcX = anchor.x * width;
      const srcY = anchor.y * height;

      // Pull toward cheek / mid-face off-center from focal point
      const destX = clamp(
        (focalOrigin.x + (i === 0 ? -0.18 : 0.19) + (rng() - 0.5) * 0.12) * width,
        pw * 0.35,
        width - pw * 0.35
      );
      const destY = clamp(
        (focalOrigin.y + 0.08 + (rng() - 0.4) * 0.18) * height,
        ph * 0.35,
        height - ph * 0.35
      );

      buildTornCutoutPatch(
        patchCanvas,
        gradedCanvas,
        srcX,
        srcY,
        pw,
        ph,
        seedInt + 410 + i * 71,
        0.92,
        inkEdges,
        false
      );

      ctx.save();
      ctx.globalAlpha = clamp(0.76 + echoFragments * 0.22, 0, 0.98);
      ctx.translate(destX, destY);
      ctx.rotate((rng() - 0.5) * 0.14);
      ctx.drawImage(patchCanvas, -patchCanvas.width * 0.5, -patchCanvas.height * 0.5);
      ctx.restore();
    }

    // 4b. Crisp duplicated facial/feature torn islands (eyes, brows, lips echoed downward!)
    const featureCount = Math.max(2, Math.round(2 + echoFragments * 4));
    const anchors = sourceData.anchors;
    for (let i = 0; i < featureCount; i++) {
      const anchor =
        i === 0
          ? // Guarantee a hero echoed feature near focalOrigin (typically eye/brow area)
            anchors.reduce(
              (best, cand) =>
                Math.hypot(cand.x - focalOrigin.x, cand.y - focalOrigin.y) <
                Math.hypot(best.x - focalOrigin.x, best.y - focalOrigin.y)
                  ? cand
                  : best,
              anchors[0] ?? { x: focalOrigin.x + 0.12, y: focalOrigin.y - 0.06, energy: 1, isDark: false }
            )
          : anchors[i % Math.max(1, anchors.length)] ?? {
              x: clamp(focalOrigin.x + (rng() - 0.5) * 0.34, 0.2, 0.8),
              y: clamp(focalOrigin.y + (rng() - 0.5) * 0.26, 0.22, 0.72),
              energy: 0.7,
              isDark: false,
            };

      const isHero = i === 0 || i === 1;
      const pw = width * (isHero ? 0.24 + rng() * 0.1 : 0.16 + rng() * 0.1) * tearScale;
      const ph = height * (isHero ? 0.13 + rng() * 0.07 : 0.09 + rng() * 0.06) * tearScale;
      const srcX = anchor.x * width;
      const srcY = anchor.y * height;

      // Iconic downward vertical + slight diagonal echo shift (like the echoed right eye in the reference!)
      const shiftY = (isHero ? 0.095 + rng() * 0.065 : (rng() - 0.3) * 0.11) * height * (0.55 + echoFragments * 0.65);
      const shiftX = (rng() - 0.46) * 0.08 * width;

      const destX = clamp(srcX + shiftX, pw * 0.3, width - pw * 0.3);
      const destY = clamp(srcY + shiftY, ph * 0.3, height - ph * 0.3);

      buildTornCutoutPatch(
        patchCanvas,
        gradedCanvas,
        srcX,
        srcY,
        pw,
        ph,
        seedInt + 700 + i * 89,
        0.95,
        inkEdges,
        false
      );

      ctx.save();
      ctx.globalAlpha = clamp(0.84 + echoFragments * 0.16, 0, 1);
      ctx.translate(destX, destY);
      ctx.rotate((rng() - 0.5) * 0.08);
      ctx.drawImage(patchCanvas, -patchCanvas.width * 0.5, -patchCanvas.height * 0.5);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // PASS 5: Bright Alabaster White Gesso Tears & Paper Cutouts (lower collar & hair flecks)
  // ---------------------------------------------------------------------------
  if (whitePeel > 0.04) {
    // Bold organic white paper tears eating into lower collar / shoulder / perimeter
    const peelZones = [
      { x: 0.18, y: 0.78, w: 0.34, h: 0.32 },
      { x: 0.84, y: 0.66, w: 0.22, h: 0.24 },
      { x: 0.52, y: 0.48, w: 0.19, h: 0.11 }, // porcelain bridge highlight peel
      { x: 0.14, y: 0.48, w: 0.16, h: 0.18 },
    ];
    const peelCount = Math.max(1, Math.round(1 + whitePeel * 3));

    for (let i = 0; i < peelCount; i++) {
      const z = peelZones[i % peelZones.length];
      const pw = width * z.w * (0.75 + whitePeel * 0.45) * tearScale;
      const ph = height * z.h * (0.75 + whitePeel * 0.45) * tearScale;
      const dx = (z.x + (rng() - 0.5) * 0.08) * width;
      const dy = (z.y + (rng() - 0.5) * 0.08) * height;

      buildTornCutoutPatch(
        patchCanvas,
        gradedCanvas,
        dx,
        dy,
        pw,
        ph,
        seedInt + 1100 + i * 97,
        0.94,
        inkEdges * 0.7,
        true
      );

      ctx.save();
      ctx.globalAlpha = i === 2 ? clamp(whitePeel * 0.62, 0.15, 0.72) : clamp(0.74 + whitePeel * 0.24, 0, 0.96);
      ctx.drawImage(patchCanvas, dx - patchCanvas.width * 0.5, dy - patchCanvas.height * 0.5);
      ctx.restore();
    }

    // Crisp scattered white paint specks across hair and portrait edges
    const speckCount = Math.round(28 + whitePeel * 75);
    ctx.save();
    for (let i = 0; i < speckCount; i++) {
      const sx = rng() * width;
      const sy = rng() * height;
      const r = (0.7 + Math.pow(rng(), 2.2) * 3.2) * (width / 840);
      ctx.fillStyle = `rgba(248, 248, 250, ${(0.55 + rng() * 0.42).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * (0.8 + rng() * 1.1), r * (0.6 + rng() * 0.7), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // PASS 6: Delicate Organic Ink Fracture Threads & Micro-Droplets
  // (Reproduces the diagonal hairline ink-tear cracks & tiny splatter dots across the face!)
  // ---------------------------------------------------------------------------
  if (inkEdges > 0.05) {
    const threadCount = Math.round(3 + inkEdges * 6);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let t = 0; t < threadCount; t++) {
      let x = (focalOrigin.x + (rng() - 0.5) * 0.55) * width;
      let y = (focalOrigin.y + (rng() - 0.5) * 0.55) * height;
      let ang = (t % 2 === 0 ? 0.52 : -0.18) + (rng() - 0.5) * 0.55;
      const segs = Math.round(12 + rng() * 18);
      const stepLen = (6 + rng() * 8) * (width / 840) * tearScale;

      ctx.strokeStyle = `rgba(14, 14, 18, ${(0.35 + inkEdges * 0.48).toFixed(2)})`;
      ctx.lineWidth = (0.65 + rng() * 1.15) * (width / 840);
      ctx.beginPath();
      ctx.moveTo(x, y);

      for (let s = 0; s < segs; s++) {
        ang += (rng() - 0.5) * 0.52;
        x += Math.cos(ang) * stepLen;
        y += Math.sin(ang) * stepLen;
        ctx.lineTo(x, y);

        // Occasional tiny crisp ink bead clinging to the tear thread
        if (rng() > 0.78) {
          const br = (0.9 + rng() * 2.1) * (width / 840);
          ctx.fillStyle = `rgba(12, 12, 16, ${(0.55 + inkEdges * 0.4).toFixed(2)})`;
          ctx.fillRect(x - br * 0.5, y - br * 0.5, br, br * (0.7 + rng() * 0.8));
        }
      }
      ctx.stroke();
    }

    // Fine scattered crisp black ink micro-flecks around the subject
    const dotCount = Math.round(24 + inkEdges * 64);
    for (let d = 0; d < dotCount; d++) {
      const px = clamp(focalOrigin.x + (rng() - 0.5) * 0.86, 0.04, 0.96) * width;
      const py = clamp(focalOrigin.y + (rng() - 0.5) * 0.86, 0.04, 0.96) * height;
      const r = (0.65 + Math.pow(rng(), 2.6) * 2.8) * (width / 840);
      ctx.fillStyle = `rgba(12, 12, 16, ${(0.5 + rng() * 0.45).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(px, py, r * (0.7 + rng() * 0.9), r * (0.6 + rng() * 0.8), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // PASS 7: Native Transparency Brush Reveal Mask (reveals clean graded portrait smoothly)
  // ---------------------------------------------------------------------------
  if (hasTransparencyMask && transparencyMaskCanvas) {
    if (patchCanvas.width !== width || patchCanvas.height !== height) {
      patchCanvas.width = width;
      patchCanvas.height = height;
    }
    const mCtx = patchCanvas.getContext('2d');
    if (mCtx) {
      mCtx.globalCompositeOperation = 'source-over';
      mCtx.clearRect(0, 0, width, height);
      mCtx.drawImage(gradedCanvas, 0, 0, width, height);
      mCtx.globalCompositeOperation = 'destination-in';
      mCtx.drawImage(transparencyMaskCanvas, 0, 0, width, height);
      mCtx.globalCompositeOperation = 'source-over';

      ctx.drawImage(patchCanvas, 0, 0);

      if (showMaskOverlay) {
        mCtx.clearRect(0, 0, width, height);
        mCtx.fillStyle = 'rgba(245, 158, 11, 0.30)';
        mCtx.fillRect(0, 0, width, height);
        mCtx.globalCompositeOperation = 'destination-in';
        mCtx.drawImage(transparencyMaskCanvas, 0, 0, width, height);
        mCtx.globalCompositeOperation = 'source-over';
        ctx.drawImage(patchCanvas, 0, 0);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // PASS 8: Split Compare Overlay (Original Photo on Left / Displace Tear on Right)
  // ---------------------------------------------------------------------------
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

export const displaceCollageConfig: DisplaceCollageParams = {
  grade: 'silver-bw',
  displaceAmount: 58,
  tearScale: 1.00,
  echoFragments: 0.78,
  smearCream: 0.62,
  whitePeel: 0.58,
  inkEdges: 0.72,
  edgeStretch: 0.68,
  seed: 17,
};

export const collageFocalOrigin = {
  x: 0.540,
  y: 0.420,
};

/**
 * Stateful reusable engine for real-time interactive sliders & pointer anchors.
 * Reuses internal offscreen canvases and caches image analysis automatically.
 */
export function createDisplaceTearEngine() {
  const analysisCanvas = document.createElement('canvas');
  const workCanvas = document.createElement('canvas');
  const gradedCanvas = document.createElement('canvas');
  const patchCanvas = document.createElement('canvas');

  let cachedImg: HTMLImageElement | null = null;
  let cachedAspect = 0;
  let cachedData: AnalyzedCollageSource | null = null;

  return {
    render(
      targetCanvas: HTMLCanvasElement,
      sourceImage: HTMLImageElement,
      overrides: Partial<DisplaceCollageParams> = {},
      focal: { x: number; y: number } = collageFocalOrigin,
      extras?: {
        transparencyMaskCanvas?: HTMLCanvasElement | null;
        hasTransparencyMask?: boolean;
        showMaskOverlay?: boolean;
        splitRatio?: number | null;
      }
    ): void {
      const aspect = targetCanvas.width / Math.max(1, targetCanvas.height);
      if (cachedImg !== sourceImage || Math.abs(cachedAspect - aspect) > 0.002 || !cachedData) {
        cachedData = analyzeCollageSource(sourceImage, analysisCanvas, aspect);
        cachedImg = sourceImage;
        cachedAspect = aspect;
      }

      renderDisplaceCollage({
        targetCanvas,
        workCanvas,
        gradedCanvas,
        patchCanvas,
        sourceImage,
        sourceData: cachedData,
        params: { ...displaceCollageConfig, ...overrides },
        focalOrigin: focal,
        ...extras,
      });
    },
  };
}

/**
 * One-shot convenience helper to render Displace Tear onto any HTMLCanvasElement.
 */
export function applyDisplaceTear(
  canvas: HTMLCanvasElement,
  sourceImage: HTMLImageElement,
  overrides: Partial<DisplaceCollageParams> = {},
  focal: { x: number; y: number } = collageFocalOrigin
): void {
  const engine = createDisplaceTearEngine();
  engine.render(canvas, sourceImage, overrides, focal);
}

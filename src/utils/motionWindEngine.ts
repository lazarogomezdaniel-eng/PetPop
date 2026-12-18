// =============================================================================
// Motion Wind Engine — Standalone Zero-Dependency TypeScript Module
// Ready to drop directly into Antigravity or any Vite / React / Canvas2D project
// =============================================================================

// Kinetic Motion Shred / Wind Drift Portrait Engine
// Transforms any portrait or photograph into staggered, windswept motion-blurred ribbons
// streaming off the subject while preserving a razor-sharp leading profile edge:
// 1. Automatic subject-vs-backdrop affinity map so the subject streams across the background
//    with luminous warm-skin & deep-shadow trails without muddying clean studio space.
// 2. Irregular multi-band staggered ribbon profile along the perpendicular axis (jagged
//    wind-swept gusts, silky shutter-drag blur, and stacked layer echoes).
// 3. Directional Sharp Leading-Edge protection anchored around the interactive focal point
//    (keeps nose, lips, eyes, or front silhouette crisp while dissolving the trailing side).
// 4. Native Transparency Brush reveal mask, Split Compare, and live GLSL / TypeScript exports.

export type MotionGradeId = 'editorial-cool' | 'original' | 'silver-noir';

export interface MotionShredParams {
  grade: MotionGradeId;
  angle: number; // 0..360 deg (180 = streaming left, matching classic wind-shred portrait)
  trailLength: number; // 20..260 px maximum ribbon sweep length
  bandCount: number; // 12..85 number of staggered ribbon bands across the frame
  jaggedness: number; // 0..1 irregularity of ribbon lengths (gusty staggered silhouette)
  motionBlur: number; // 0..1 silky directional shutter-drag smoothness
  dissolveDepth: number; // 0..1 how far inward the ribbons eat into the trailing side of the subject
  echoSteps: number; // 0..1 stacked painterly echo shelves inside the ribbons
  seed: number; // 1..99 deterministic gust & ribbon layout seed
}

export const DEFAULT_MOTION_PARAMS: MotionShredParams = {
  grade: 'editorial-cool',
  angle: 180,
  trailLength: 162,
  bandCount: 38,
  jaggedness: 0.78,
  motionBlur: 0.72,
  dissolveDepth: 0.58,
  echoSteps: 0.56,
  seed: 29,
};

export const MOTION_GRADES: { id: MotionGradeId; name: string }[] = [
  { id: 'editorial-cool', name: 'Editorial' },
  { id: 'original', name: 'Original' },
  { id: 'silver-noir', name: 'Noir B&W' },
];

export interface AnalyzedMotionSource {
  width: number;
  height: number;
  subjectMask: Float32Array;
  bgColor: [number, number, number];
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

function hash1D(i: number, seed: number): number {
  let n = Math.imul(i, 374761393) + Math.imul(seed, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function noise1D(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash1D(i, seed);
  const b = hash1D(i + 1, seed);
  return a + (b - a) * u;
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
 * Extracts soft subject-vs-backdrop affinity and tonal bounds so motion ribbons
 * sweep subject pixels cleanly over the studio background without smearing empty backdrop.
 */
export function analyzeMotionSubject(
  sourceImage: HTMLImageElement,
  analysisCanvas: HTMLCanvasElement,
  targetAspect: number
): AnalyzedMotionSource {
  const w = 220;
  const h = Math.max(130, Math.round(w / Math.max(0.4, targetAspect)));
  analysisCanvas.width = w;
  analysisCanvas.height = h;

  const ctx = analysisCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      width: w,
      height: h,
      subjectMask: new Float32Array(w * h).fill(1),
      bgColor: [204, 210, 212],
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
  const hist = new Uint32Array(256);

  // Sample border perimeter to estimate dominant studio backdrop color
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let bgCount = 0;
  const band = Math.max(4, Math.round(w * 0.045));

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      luma[idx] = l;
      hist[clamp(Math.floor(l * 255), 0, 255)]++;

      if (y < band || x < band || x >= w - band) {
        bgR += r;
        bgG += g;
        bgB += b;
        bgCount++;
      }
    }
  }

  if (bgCount > 0) {
    bgR /= bgCount;
    bgG /= bgCount;
    bgB /= bgCount;
  }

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

  // Compute local edge energy + color separation from perimeter backdrop
  const rawMask = new Float32Array(total);
  for (let y = 1; y < h - 1; y++) {
    const ny = y / h;
    for (let x = 1; x < w - 1; x++) {
      const nx = x / w;
      const idx = y * w + x;
      const p = idx * 4;
      const dr = rgba[p] - bgR;
      const dg = rgba[p + 1] - bgG;
      const db = rgba[p + 2] - bgB;
      const colorDist = Math.hypot(dr, dg, db) / 255;

      const gx = luma[idx + 1] - luma[idx - 1];
      const gy = luma[idx + w] - luma[idx - w];
      const edge = Math.hypot(gx, gy);

      // Gentle portrait prior so interior flat skin tones near the center are still recognized as subject
      const centerBias = 1 - smoothstep(0.32, 0.72, Math.hypot((nx - 0.5) * 1.15, (ny - 0.55) * 0.9));
      const score = colorDist * 2.35 + edge * 1.6 + centerBias * 0.28;
      rawMask[idx] = smoothstep(0.22, 0.54, score);
    }
  }

  // 3x3 box blur smooth on subjectMask so ribbon alphas have zero aliasing chatter
  const subjectMask = new Float32Array(total);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const sum =
        rawMask[idx - w - 1] +
        rawMask[idx - w] +
        rawMask[idx - w + 1] +
        rawMask[idx - 1] +
        rawMask[idx] +
        rawMask[idx + 1] +
        rawMask[idx + w - 1] +
        rawMask[idx + w] +
        rawMask[idx + w + 1];
      subjectMask[idx] = sum / 9;
    }
  }

  return {
    width: w,
    height: h,
    subjectMask,
    bgColor: [bgR, bgG, bgB],
    lumaLow,
    lumaHigh,
  };
}

/**
 * Applies editorial color grade matching the reference's cool slate studio atmosphere +
 * muted warm skin highlights + deep ink-charcoal shadows (or Original / Noir B&W).
 */
function applyMotionEditorialGrade(
  data: Uint8ClampedArray,
  totalPixels: number,
  grade: MotionGradeId,
  lumaLow: number,
  lumaHigh: number
): void {
  if (grade === 'original') return;

  const range = Math.max(0.22, lumaHigh - lumaLow);
  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];

    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const normL = clamp((lum - lumaLow) / range, 0, 1);

    if (grade === 'silver-noir') {
      const sCurve = normL * normL * (3 - 2 * normL);
      const v = clamp(10 + (normL * 0.35 + sCurve * 0.65) * 236, 0, 255);
      data[p] = v;
      data[p + 1] = v;
      data[p + 2] = clamp(v + (1 - normL) * 4, 0, 255);
      continue;
    }

    // 'editorial-cool': muted slate-teal shadows & highlights with subtly warm desaturated skin midtones
    const sat = 0.68;
    const l255 = lum * 255;
    let nr = l255 + (r - l255) * sat;
    let ng = l255 + (g - l255) * sat;
    let nb = l255 + (b - l255) * sat;

    // Gentle S-curve contrast lift for velvety shadows & clean studio highlights
    const sCurve = normL * normL * (3 - 2 * normL);
    const targetL = clamp(normL * 0.45 + sCurve * 0.55, 0.02, 0.96);
    const scale = lum > 0.02 ? targetL / lum : 1;
    const safeScale = clamp(scale, 0.72, 1.28);
    nr *= safeScale;
    ng *= safeScale;
    nb *= safeScale;

    // Cool slate atmospheric tint in deep shadows & high lights, subtle warm beige in midtones
    const midBell = Math.sin(normL * Math.PI);
    const coolTint = 1 - midBell * 0.75;
    data[p] = clamp(nr - 5 * coolTint + 6 * midBell, 0, 255);
    data[p + 1] = clamp(ng + 1 * coolTint + 1 * midBell, 0, 255);
    data[p + 2] = clamp(nb + 7 * coolTint - 5 * midBell, 0, 255);
  }
}

export interface RenderMotionShredOptions {
  targetCanvas: HTMLCanvasElement;
  workCanvas: HTMLCanvasElement;
  baseCanvas: HTMLCanvasElement;
  maskSampleCanvas: HTMLCanvasElement;
  sourceImage: HTMLImageElement;
  sourceData: AnalyzedMotionSource;
  params: MotionShredParams;
  focalOrigin: { x: number; y: number };
  transparencyMaskCanvas?: HTMLCanvasElement | null;
  hasTransparencyMask?: boolean;
  showMaskOverlay?: boolean;
  splitRatio?: number | null;
}

/**
 * Renders the Kinetic Motion Shred / Windswept Ribbon Portrait onto targetCanvas.
 */
export function renderMotionShred({
  targetCanvas,
  workCanvas,
  baseCanvas,
  maskSampleCanvas,
  sourceImage,
  sourceData,
  params,
  focalOrigin,
  transparencyMaskCanvas = null,
  hasTransparencyMask = false,
  showMaskOverlay = false,
  splitRatio = null,
}: RenderMotionShredOptions): void {
  const ctx = targetCanvas.getContext('2d');
  if (!ctx || !sourceImage.complete || sourceImage.naturalWidth === 0) return;

  const width = targetCanvas.width;
  const height = targetCanvas.height;
  const targetAspect = width / Math.max(1, height);
  const crop = getCoverCrop(sourceImage.naturalWidth, sourceImage.naturalHeight, targetAspect);

  // Full-resolution graded sharp base portrait (keeps leading profile & Transparency Brush reveals razor sharp)
  if (baseCanvas.width !== width || baseCanvas.height !== height) {
    baseCanvas.width = width;
    baseCanvas.height = height;
  }
  const bCtx = baseCanvas.getContext('2d', { willReadFrequently: true });
  if (!bCtx) return;

  bCtx.imageSmoothingEnabled = true;
  bCtx.imageSmoothingQuality = 'high';
  bCtx.drawImage(sourceImage, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);

  if (params.grade !== 'original') {
    const fullImg = bCtx.getImageData(0, 0, width, height);
    applyMotionEditorialGrade(
      fullImg.data,
      width * height,
      params.grade,
      sourceData.lumaLow,
      sourceData.lumaHigh
    );
    bCtx.putImageData(fullImg, 0, 0);
  }

  // Intermediate high-detail working buffer for fast silky directional shutter-drag integration
  const procW = Math.min(width, 520);
  const procH = Math.max(120, Math.round((procW * height) / width));
  if (workCanvas.width !== procW || workCanvas.height !== procH) {
    workCanvas.width = procW;
    workCanvas.height = procH;
  }
  const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wCtx) return;

  wCtx.imageSmoothingEnabled = true;
  wCtx.imageSmoothingQuality = 'high';
  wCtx.drawImage(baseCanvas, 0, 0, procW, procH);

  const srcData = wCtx.getImageData(0, 0, procW, procH).data;
  const outImg = wCtx.createImageData(procW, procH);
  const outData = outImg.data;

  // Direction of trailing wind/ribbons
  const rad = (params.angle * Math.PI) / 180;
  const dirX = Math.cos(rad); // e.g., -1 for 180 deg (streaming left)
  const dirY = Math.sin(rad);
  // Perpendicular axis along which staggered ribbons are stacked
  const perpX = -dirY;
  const perpY = dirX;

  const scaleToProc = procW / 840;
  const maxTrailPx = clamp(params.trailLength, 0, 280) * scaleToProc;
  const bandCount = clamp(params.bandCount, 10, 90);
  const jagged = clamp(params.jaggedness, 0, 1);
  const blurAmt = clamp(params.motionBlur, 0, 1);
  const dissolve = clamp(params.dissolveDepth, 0, 1);
  const echoSteps = clamp(params.echoSteps, 0, 1);
  const seedInt = Math.round(params.seed) * 43 + 17;

  // Precompute 1D staggered ribbon lookup table along the perpendicular coordinate `v`
  // Covers diagonal range [-diag, +diag]
  const diag = Math.ceil(Math.hypot(procW, procH));
  const lutLen = diag * 2 + 4;
  const bandTrailLen = new Float32Array(lutLen);
  const bandEatShift = new Float32Array(lutLen);
  const bandPerpJitter = new Float32Array(lutLen);
  const bandShelfPhase = new Float32Array(lutLen);

  for (let i = 0; i < lutLen; i++) {
    const vNorm = (i - diag) / Math.max(1, diag); // -1..1
    const bandCoord = (vNorm + 1) * bandCount * 0.5;
    const bandIdx = Math.floor(bandCoord);
    const bandFrac = bandCoord - bandIdx;

    // Crisp-yet-silky step transition between adjacent motion ribbons (prevents blurry mush!)
    const blendEdge = smoothstep(0.76, 1.0, bandFrac);

    const hCur = hash1D(bandIdx, seedInt);
    const hNext = hash1D(bandIdx + 1, seedInt);
    const steppedRand = hCur + (hNext - hCur) * blendEdge;

    // Broad macro wind gusts so head, shoulder, and arm break into dramatic uneven clusters
    const gustMacro = noise1D(vNorm * 4.5 + 3.2, seedInt + 91);
    const gustFine = noise1D(vNorm * bandCount * 1.45 + 7.1, seedInt + 181);

    const irreg = clamp(
      (1 - jagged) * 0.72 +
        jagged * (steppedRand * 0.56 + gustMacro * 0.3 + gustFine * 0.24),
      0.08,
      1.38
    );

    bandTrailLen[i] = maxTrailPx * irreg;

    // How far each ribbon eats inward into the trailing half of the subject
    const eatCur = hash1D(bandIdx, seedInt + 277);
    const eatNext = hash1D(bandIdx + 1, seedInt + 277);
    const eatStep = eatCur + (eatNext - eatCur) * blendEdge;
    bandEatShift[i] = (eatStep - 0.5) * 0.28 * (0.4 + jagged * 0.6);

    // Subtle vertical/perpendicular stagger per ribbon for stacked-slice realism
    const jCur = hash1D(bandIdx, seedInt + 409) - 0.5;
    const jNext = hash1D(bandIdx + 1, seedInt + 409) - 0.5;
    bandPerpJitter[i] = (jCur + (jNext - jCur) * blendEdge) * (1.2 + echoSteps * 3.8) * scaleToProc;

    bandShelfPhase[i] = steppedRand * Math.PI * 2;
  }

  // Upsample analyzed subjectMask to procW x procH once for O(1) inner-loop access
  const subjBuf = new Float32Array(procW * procH);
  const sw = sourceData.width;
  const sh = sourceData.height;
  for (let y = 0; y < procH; y++) {
    const sy = clamp((y / procH) * (sh - 1), 0, sh - 1.001);
    const y0 = sy | 0;
    const fy = sy - y0;
    for (let x = 0; x < procW; x++) {
      const sx = clamp((x / procW) * (sw - 1), 0, sw - 1.001);
      const x0 = sx | 0;
      const fx = sx - x0;
      const i00 = y0 * sw + x0;
      const v0 = sourceData.subjectMask[i00] + (sourceData.subjectMask[i00 + 1] - sourceData.subjectMask[i00]) * fx;
      const v1 =
        sourceData.subjectMask[i00 + sw] +
        (sourceData.subjectMask[i00 + sw + 1] - sourceData.subjectMask[i00 + sw]) * fx;
      subjBuf[y * procW + x] = v0 + (v1 - v0) * fy;
    }
  }

  // Anchor coordinates in proc space
  const anchorX = focalOrigin.x * procW;
  const anchorY = focalOrigin.y * procH;
  const spanProj = Math.max(1, procW * Math.abs(dirX) + procH * Math.abs(dirY));

  const tapCount = 16;

  // Main Kinetic Ribbon Shutter-Drag Pass
  for (let y = 0; y < procH; y++) {
    for (let x = 0; x < procW; x++) {
      const idx = y * procW + x;
      const p = idx * 4;
      const baseR = srcData[p];
      const baseG = srcData[p + 1];
      const baseB = srcData[p + 2];
      const baseSubj = subjBuf[idx];

      if (maxTrailPx < 1) {
        outData[p] = baseR;
        outData[p + 1] = baseG;
        outData[p + 2] = baseB;
        outData[p + 3] = 255;
        continue;
      }

      // Perpendicular ribbon coordinate & lookup
      const vCoord = Math.round((x - procW * 0.5) * perpX + (y - procH * 0.5) * perpY) + diag;
      const lutIdx = clamp(vCoord, 0, lutLen - 1);
      const ribbonLen = bandTrailLen[lutIdx];
      const eatOffset = bandEatShift[lutIdx];
      const perpJit = bandPerpJitter[lutIdx];
      const shelfPhase = bandShelfPhase[lutIdx];

      // Signed distance along wind direction relative to the Sharp Leading-Edge Anchor:
      // Negative = ahead of anchor (leading profile -> stays razor sharp!)
      // Positive = behind anchor (trailing half & trailing background -> dissolves into ribbons!)
      const projAlongWind = ((x - anchorX) * dirX + (y - anchorY) * dirY) / spanProj;

      // Leading-edge preservation zone controlled by dissolveDepth
      const threshold = (0.36 - dissolve * 0.52) + eatOffset;
      const trailZone = smoothstep(threshold - 0.14, threshold + 0.14, projAlongWind);

      // Even slightly ahead of threshold, allow outgoing ribbons to paint onto pure background!
      const effectiveZone = Math.max(trailZone, (1 - baseSubj) * smoothstep(threshold - 0.28, threshold + 0.04, projAlongWind));

      if (effectiveZone < 0.005 || ribbonLen < 1.2) {
        outData[p] = baseR;
        outData[p + 1] = baseG;
        outData[p + 2] = baseB;
        outData[p + 3] = 255;
        continue;
      }

      // Upstream directional shutter-drag sampling (-dir marches back toward the subject!)
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accW = 0;
      let maxSubjHit = 0;
      let closestHitT = 1;

      // Slight horizontal/angled smear offset so internal dissolved subject pixels also slide smoothly
      const inwardShift = baseSubj * trailZone * ribbonLen * (0.14 + blurAmt * 0.18);

      for (let tIdx = 0; tIdx < tapCount; tIdx++) {
        const t = tIdx / (tapCount - 1); // 0 = near current pixel, 1 = far upstream
        // Non-linear tap spacing concentrates crisp echoes near the head of the ribbon & smooth fade at tip
        const dist = (t * (0.35 + 0.65 * t)) * ribbonLen + inwardShift * (1 - t * 0.5);

        // Upstream position toward the source subject
        const sx = x - dirX * dist + perpX * perpJit * (0.35 + t * 0.65);
        const sy = y - dirY * dist + perpY * perpJit * (0.35 + t * 0.65);

        if (sx < 0 || sx >= procW - 1 || sy < 0 || sy >= procH - 1) continue;

        const ix = sx | 0;
        const iy = sy | 0;
        const fx = sx - ix;
        const fy = sy - iy;
        const sIdx = iy * procW + ix;

        // Subject presence at upstream tap
        const tapSubj = subjBuf[sIdx];

        // Bilinear sample RGB for silky motion-blur interpolation (zero blocky stepping!)
        const sp00 = sIdx * 4;
        const sp10 = sp00 + 4;
        const sp01 = sp00 + procW * 4;
        const sp11 = sp01 + 4;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const tr = srcData[sp00] * w00 + srcData[sp10] * w10 + srcData[sp01] * w01 + srcData[sp11] * w11;
        const tg =
          srcData[sp00 + 1] * w00 + srcData[sp10 + 1] * w10 + srcData[sp01 + 1] * w01 + srcData[sp11 + 1] * w11;
        const tb =
          srcData[sp00 + 2] * w00 + srcData[sp10 + 2] * w10 + srcData[sp01 + 2] * w01 + srcData[sp11 + 2] * w11;

        // Shutter-drag falloff + stacked echo shelves (recreates the layered fluttering face/shoulder slices!)
        const falloffExp = 1.15 - blurAmt * 0.55;
        let envelope = Math.pow(1 - t * 0.92, falloffExp);

        if (echoSteps > 0.04) {
          const shelfWave = 0.5 + 0.5 * Math.cos(t * Math.PI * 5.2 + shelfPhase);
          envelope *= 1 - echoSteps * 0.52 + echoSteps * 0.72 * shelfWave;
        }

        // Strongly prioritize subject pixels so dark silhouette & warm skin stream boldly over pale backdrop
        const subjGain = baseSubj > 0.45 ? 0.35 + tapSubj * 1.15 : Math.pow(tapSubj, 1.35) * 1.65;
        const tapWeight = envelope * subjGain;

        if (tapSubj > 0.24 && t < closestHitT) {
          closestHitT = t;
        }
        if (tapSubj > maxSubjHit) {
          maxSubjHit = tapSubj;
        }

        accR += tr * tapWeight;
        accG += tg * tapWeight;
        accB += tb * tapWeight;
        accW += tapWeight;
      }

      if (accW > 0.002 && maxSubjHit > 0.14) {
        const trailR = accR / accW;
        const trailG = accG / accW;
        const trailB = accB / accW;

        // Ribbon tip dissolves softly & organically into the studio background
        const tipFade = Math.pow(clamp(1 - closestHitT * 0.96, 0, 1), 0.72 + (1 - blurAmt) * 0.45);
        const coverage = clamp(
          (baseSubj > 0.4 ? 0.88 : tipFade * smoothstep(0.14, 0.58, maxSubjHit) * 1.12) * effectiveZone,
          0,
          1
        );

        outData[p] = baseR + (trailR - baseR) * coverage;
        outData[p + 1] = baseG + (trailG - baseG) * coverage;
        outData[p + 2] = baseB + (trailB - baseB) * coverage;
        outData[p + 3] = 255;
      } else {
        outData[p] = baseR;
        outData[p + 1] = baseG;
        outData[p + 2] = baseB;
        outData[p + 3] = 255;
      }
    }
  }

  wCtx.putImageData(outImg, 0, 0);

  // Composite final frame onto targetCanvas:
  // Draw shutter-dragged workCanvas, then blend full-resolution razor-sharp leading edge from baseCanvas!
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(workCanvas, 0, 0, width, height);

  // Crisp full-res leading-edge sharpness lock (guarantees nose/lips/eyes ahead of the focal anchor are 100% native sharp!)
  if (maskSampleCanvas.width !== width || maskSampleCanvas.height !== height) {
    maskSampleCanvas.width = width;
    maskSampleCanvas.height = height;
  }
  const sCtx = maskSampleCanvas.getContext('2d');
  if (sCtx) {
    sCtx.globalCompositeOperation = 'source-over';
    sCtx.clearRect(0, 0, width, height);
    sCtx.drawImage(baseCanvas, 0, 0, width, height);

    const gx0 = focalOrigin.x * width - dirX * width * 0.24;
    const gy0 = focalOrigin.y * height - dirY * height * 0.24;
    const gx1 = focalOrigin.x * width + dirX * width * (0.28 - dissolve * 0.34);
    const gy1 = focalOrigin.y * height + dirY * height * (0.28 - dissolve * 0.34);

    const sharpGrad = sCtx.createLinearGradient(gx0, gy0, gx1, gy1);
    sharpGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    sharpGrad.addColorStop(0.58, 'rgba(255, 255, 255, 0.85)');
    sharpGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

    sCtx.globalCompositeOperation = 'destination-in';
    sCtx.fillStyle = sharpGrad;
    sCtx.fillRect(0, 0, width, height);
    sCtx.globalCompositeOperation = 'source-over';

    ctx.drawImage(maskSampleCanvas, 0, 0);
  }

  // Native Transparency Brush Reveal Mask (paints back 100% crisp graded portrait anywhere!)
  if (hasTransparencyMask && transparencyMaskCanvas && sCtx) {
    sCtx.globalCompositeOperation = 'source-over';
    sCtx.clearRect(0, 0, width, height);
    sCtx.drawImage(baseCanvas, 0, 0, width, height);
    sCtx.globalCompositeOperation = 'destination-in';
    sCtx.drawImage(transparencyMaskCanvas, 0, 0, width, height);
    sCtx.globalCompositeOperation = 'source-over';
    ctx.drawImage(maskSampleCanvas, 0, 0);

    if (showMaskOverlay) {
      sCtx.clearRect(0, 0, width, height);
      sCtx.fillStyle = 'rgba(245, 158, 11, 0.30)';
      sCtx.fillRect(0, 0, width, height);
      sCtx.globalCompositeOperation = 'destination-in';
      sCtx.drawImage(transparencyMaskCanvas, 0, 0, width, height);
      sCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(maskSampleCanvas, 0, 0);
    }
  }

  // Split Compare Overlay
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

export const motionShredConfig: MotionShredParams = {
  grade: 'editorial-cool',
  angle: 180,
  trailLength: 162,
  bandCount: 38,
  jaggedness: 0.78,
  motionBlur: 0.72,
  dissolveDepth: 0.58,
  echoSteps: 0.56,
  seed: 29,
};

export const sharpLeadingAnchor = {
  x: 0.620,
  y: 0.420,
};

/**
 * Stateful reusable engine for real-time interactive sliders & sharp leading-edge anchors.
 * Reuses internal offscreen canvases and caches subject/backdrop analysis automatically.
 */
export function createMotionWindEngine() {
  const analysisCanvas = document.createElement('canvas');
  const workCanvas = document.createElement('canvas');
  const baseCanvas = document.createElement('canvas');
  const maskSampleCanvas = document.createElement('canvas');

  let cachedImg: HTMLImageElement | null = null;
  let cachedAspect = 0;
  let cachedData: AnalyzedMotionSource | null = null;

  return {
    render(
      targetCanvas: HTMLCanvasElement,
      sourceImage: HTMLImageElement,
      overrides: Partial<MotionShredParams> = {},
      focal: { x: number; y: number } = sharpLeadingAnchor,
      extras?: {
        transparencyMaskCanvas?: HTMLCanvasElement | null;
        hasTransparencyMask?: boolean;
        showMaskOverlay?: boolean;
        splitRatio?: number | null;
      }
    ): void {
      const aspect = targetCanvas.width / Math.max(1, targetCanvas.height);
      if (cachedImg !== sourceImage || Math.abs(cachedAspect - aspect) > 0.002 || !cachedData) {
        cachedData = analyzeMotionSubject(sourceImage, analysisCanvas, aspect);
        cachedImg = sourceImage;
        cachedAspect = aspect;
      }

      renderMotionShred({
        targetCanvas,
        workCanvas,
        baseCanvas,
        maskSampleCanvas,
        sourceImage,
        sourceData: cachedData,
        params: { ...motionShredConfig, ...overrides },
        focalOrigin: focal,
        ...extras,
      });
    },
  };
}

/**
 * One-shot convenience helper to render Motion Wind onto any HTMLCanvasElement.
 */
export function applyMotionWindEffect(
  canvas: HTMLCanvasElement,
  sourceImage: HTMLImageElement,
  overrides: Partial<MotionShredParams> = {},
  focal: { x: number; y: number } = sharpLeadingAnchor
): void {
  const engine = createMotionWindEngine();
  engine.render(canvas, sourceImage, overrides, focal);
}

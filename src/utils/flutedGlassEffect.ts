// Editorial Optical Fluted Glass — True Cylindrical Lens Refraction & Vertical Glass Arches
// Designed for PopPet Studio: semicircular Snell cylinder displacement (zero zig-zag artifacts),
// contrast-reactive Fresnel seams & caustics (clean backgrounds), 5-tap silky glass diffusion,
// pillar-feathered focal clarity & organic multi-scale analog film grain.

export type FlutedProfileId = 'cylinder' | 'reeded' | 'sawtooth';
export type FlutedGradeId = 'editorial-cyan' | 'original' | 'silver-noir';

export interface FlutedGlassConfig {
  profile: FlutedProfileId;
  grade: FlutedGradeId;
  ribCount: number;
  streakLength: number;
  gradientOpacity: number;
  refractionShift: number;
  ribAngle: number;
  ribShading: number;
  focusClear: number;
  filmGrain: number;
  chromaticShift: number;
  focalOrigin: { x: number; y: number };
}

export const FLUTED_GLASS_CONFIG: FlutedGlassConfig = {
  profile: 'cylinder',
  grade: 'editorial-cyan',
  ribCount: 22,
  streakLength: 74,
  gradientOpacity: 0.96,
  refractionShift: 38,
  ribAngle: 0,
  ribShading: 0.52,
  focusClear: 0.48,
  filmGrain: 0.34,
  chromaticShift: 0.24,
  focalOrigin: { x: 0.5, y: 0.36 },
};

const LUT_SIZE = 256;

interface RibSampleLUT {
  hDisp: Float32Array;
  vDisp: Float32Array;
  seamDark: Float32Array;
  specRidge: Float32Array;
  sideShade: Float32Array;
  edgeStretch: Float32Array;
}

const profileLutCache: Partial<Record<FlutedProfileId, RibSampleLUT>> = {};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / Math.max(1e-5, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Fast deterministic integer hash in [-0.5, 0.5] with zero diagonal moire artifacts */
function hash2i(x: number, y: number): number {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295 - 0.5;
}

function getProfileLUT(profile: FlutedProfileId): RibSampleLUT {
  const cached = profileLutCache[profile];
  if (cached) return cached;

  const hDisp = new Float32Array(LUT_SIZE);
  const vDisp = new Float32Array(LUT_SIZE);
  const seamDark = new Float32Array(LUT_SIZE);
  const specRidge = new Float32Array(LUT_SIZE);
  const sideShade = new Float32Array(LUT_SIZE);
  const edgeStretch = new Float32Array(LUT_SIZE);

  for (let i = 0; i < LUT_SIZE; i++) {
    const u = (i + 0.5) / LUT_SIZE;
    const s = u * 2 - 1; // -1 (left seam) .. 0 (center) .. +1 (right seam)
    const t = Math.abs(s); // 0 (center) .. 1 (seam)
    const cylBase = Math.max(0, 1 - s * s);

    if (profile === 'sawtooth') {
      // Curved glass prism blade: sleek asymmetric optical slice
      const lead = smoothstep(0.0, 0.04, u);
      const trail = 1 - smoothstep(0.95, 1.0, u);
      hDisp[i] = (u * 2 - 1) * (0.76 + 0.24 * t) * trail;
      vDisp[i] = (Math.pow(Math.max(0, 1 - u), 0.62) * 2 - 1) * lead;
      seamDark[i] = Math.max(Math.pow(smoothstep(0.84, 1.0, u), 1.6), 1 - smoothstep(0.0, 0.08, u));
      specRidge[i] = Math.exp(-Math.pow((u - 0.13) / 0.11, 2));
      sideShade[i] = smoothstep(0.3, 0.96, u);
      edgeStretch[i] = 0.25 + 0.75 * smoothstep(0.55, 1.0, u);
    } else if (profile === 'reeded') {
      // Architectural half-round optical lens rod (strong glossy lens repetition)
      const lens = Math.sin(s * Math.PI * 0.5);
      hDisp[i] = lens * (0.54 + 0.46 * s * s) * 1.18;
      // Smooth full cylindrical dome: flat/glossy across center, near-vertical drop at seam
      vDisp[i] = Math.pow(cylBase, 0.42) * 2 - 1;
      seamDark[i] = Math.pow(smoothstep(0.8, 1.0, t), 1.8);
      specRidge[i] =
        Math.exp(-Math.pow((s + 0.34) / 0.22, 2)) +
        0.35 * Math.exp(-Math.pow((s - 0.56) / 0.16, 2));
      sideShade[i] = smoothstep(0.18, 0.96, s);
      edgeStretch[i] = 0.15 + 0.85 * smoothstep(0.58, 1.0, t);
    } else {
      // 'cylinder' (Default): authentic Photoshop editorial fluted glass
      // Strictly monotonic Snell horizontal refraction -> compressed repeating portrait strips
      hDisp[i] = s * (0.6 + 0.4 * s * s);
      // True semicircular cylinder vertical profile -> glossy arches + razor-thin vertical walls
      vDisp[i] = Math.pow(cylBase, 0.52) * 2 - 1;
      // Thin Fresnel dark joint right at rib boundary (never paints wide bars)
      seamDark[i] = Math.pow(smoothstep(0.76, 1.0, t), 1.7);
      // Clean glass specular ridge on the lit slope + delicate caustic rim
      specRidge[i] =
        Math.exp(-Math.pow((s + 0.3) / 0.24, 2)) +
        0.24 * Math.exp(-Math.pow((s - 0.52) / 0.18, 2));
      sideShade[i] = smoothstep(0.16, 0.96, s);
      edgeStretch[i] = 0.22 + 0.78 * smoothstep(0.45, 1.0, t);
    }
  }

  const lut: RibSampleLUT = { hDisp, vDisp, seamDark, specRidge, sideShade, edgeStretch };
  profileLutCache[profile] = lut;
  return lut;
}

function sampleBilinearRGB(
  px: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  outRgb: Float32Array
): void {
  const cx = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x;
  const cy = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y;
  const x0 = cx | 0;
  const y0 = cy | 0;
  const x1 = x0 + 1 < w ? x0 + 1 : x0;
  const y1 = y0 + 1 < h ? y0 + 1 : y0;
  const fx = cx - x0;
  const fy = cy - y0;
  const ifx = 1 - fx;
  const ify = 1 - fy;

  const w00 = ifx * ify;
  const w10 = fx * ify;
  const w01 = ifx * fy;
  const w11 = fx * fy;

  const i00 = (y0 * w + x0) * 4;
  const i10 = (y0 * w + x1) * 4;
  const i01 = (y1 * w + x0) * 4;
  const i11 = (y1 * w + x1) * 4;

  outRgb[0] = px[i00] * w00 + px[i10] * w10 + px[i01] * w01 + px[i11] * w11;
  outRgb[1] = px[i00 + 1] * w00 + px[i10 + 1] * w10 + px[i01 + 1] * w01 + px[i11 + 1] * w11;
  outRgb[2] = px[i00 + 2] * w00 + px[i10 + 2] * w10 + px[i01 + 2] * w01 + px[i11 + 2] * w11;
}

function sampleSingleCh(
  px: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  ch: number
): number {
  const cx = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x;
  const cy = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y;
  const x0 = cx | 0;
  const y0 = cy | 0;
  const x1 = x0 + 1 < w ? x0 + 1 : x0;
  const y1 = y0 + 1 < h ? y0 + 1 : y0;
  const fx = cx - x0;
  const fy = cy - y0;
  const top =
    px[(y0 * w + x0) * 4 + ch] +
    (px[(y0 * w + x1) * 4 + ch] - px[(y0 * w + x0) * 4 + ch]) * fx;
  const bot =
    px[(y1 * w + x0) * 4 + ch] +
    (px[(y1 * w + x1) * 4 + ch] - px[(y1 * w + x0) * 4 + ch]) * fx;
  return top + (bot - top) * fy;
}

export function renderFlutedGlassEffect(
  canvas: HTMLCanvasElement,
  sourceImage: HTMLImageElement,
  config: FlutedGlassConfig = FLUTED_GLASS_CONFIG,
  subtletyMaskCanvas?: HTMLCanvasElement | null
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || !sourceImage.complete || sourceImage.naturalWidth === 0) return;

  const w = canvas.width;
  const h = canvas.height;
  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const wCtx = work.getContext('2d', { willReadFrequently: true });
  if (!wCtx) return;

  const imgRatio = sourceImage.naturalWidth / sourceImage.naturalHeight;
  const dstRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = sourceImage.naturalWidth;
  let sh = sourceImage.naturalHeight;
  if (imgRatio > dstRatio) {
    sw = sh * dstRatio;
    sx = (sourceImage.naturalWidth - sw) * 0.5;
  } else {
    sh = sw / dstRatio;
    sy = (sourceImage.naturalHeight - sh) * 0.5;
  }
  wCtx.imageSmoothingEnabled = true;
  wCtx.imageSmoothingQuality = 'high';
  wCtx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, w, h);
  const src = wCtx.getImageData(0, 0, w, h).data;

  let maskData: Uint8ClampedArray | null = null;
  if (subtletyMaskCanvas) {
    const mc = document.createElement('canvas');
    mc.width = w;
    mc.height = h;
    const mCtx = mc.getContext('2d', { willReadFrequently: true });
    if (mCtx) {
      mCtx.drawImage(subtletyMaskCanvas, 0, 0, w, h);
      maskData = mCtx.getImageData(0, 0, w, h).data;
    }
  }

  const outImg = wCtx.createImageData(w, h);
  const out = outImg.data;
  const lut = getProfileLUT(config.profile);

  const scale = w / 840;
  const rad = (config.ribAngle * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const fluteAxisX = -sinA;
  const fluteAxisY = cosA;

  const focusW = smoothstep(0, 0.08, config.focusClear);
  const innerR = config.focusClear * 0.14;
  const outerR = 0.11 + config.focusClear * 0.39;
  const hasGrain = config.filmGrain > 0.005;
  const hasChroma = config.chromaticShift > 0.005;
  const hasShading = config.ribShading > 0.005;
  const isCyan = config.grade === 'editorial-cyan';
  const isNoir = config.grade === 'silver-noir';

  const baseHShift = config.refractionShift * scale;
  const baseVShift = config.streakLength * scale;
  const chromaAmp = config.chromaticShift * 4.8 * scale;
  const smearBase = config.streakLength * 0.18 * scale;

  const tap0 = new Float32Array(3);
  const tap1 = new Float32Array(3);
  const tap2 = new Float32Array(3);
  const tap3 = new Float32Array(3);
  const tap4 = new Float32Array(3);

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    const dyFocus = (ny - config.focalOrigin.y) * 0.9;
    const vigY = (ny - 0.48) * 1.15;
    const yWaveA = ny * 14.5;
    const yWaveB = ny * 6.0;
    const yHalf = y >> 1;

    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const idx = (y * w + x) * 4;

      const origR = src[idx];
      const origG = src[idx + 1];
      const origB = src[idx + 2];

      // Rotated rib coordinates
      const rx = (nx - 0.5) * cosA - (ny - 0.5) * sinA + 0.5;
      const ribPos = rx * config.ribCount;
      const colIdx = Math.floor(ribPos);
      const u = ribPos - colIdx;
      const lutIdx = clamp((u * LUT_SIZE) | 0, 0, LUT_SIZE - 1);

      const hDisp = lut.hDisp[lutIdx];
      const vDisp = lut.vDisp[lutIdx];
      const edgeStretch = lut.edgeStretch[lutIdx];

      // Pillar-feathered focal clarity mask (melts organically along glass ribs)
      let clarity = 0;
      if (focusW > 0.001) {
        const dxFocus = (nx - config.focalOrigin.x) * 1.24;
        const d = Math.hypot(dxFocus, dyFocus);
        const ribFeather = vDisp * 0.026 * focusW;
        clarity = (1 - smoothstep(innerR, outerR, d + ribFeather)) * focusW;
      }
      if (maskData) {
        const m = maskData[idx + 3] / 255;
        if (m > clarity) clarity = m;
      }

      const glassMask = 1 - clarity;
      const layerAlpha = clamp(glassMask * config.gradientOpacity, 0, 1);

      let r = origR;
      let g = origG;
      let b = origB;

      if (layerAlpha > 0.003) {
        // Organic rib-to-rib rhythm + subtle kiln-rolled glass ripple along Y
        const colRhythm =
          0.94 +
          0.18 * Math.sin(colIdx * 2.17 + 0.4) +
          0.09 * Math.cos(colIdx * 4.83 + 1.9);
        const colBias = 0.1 * Math.sin(colIdx * 3.41 + 2.1);
        const glassRipple =
          Math.sin(yWaveA + colIdx * 1.55) * 0.075 +
          Math.cos(yWaveB - colIdx * 0.8) * 0.045;

        // Smooth progressive displacement ramp around the focal face zone
        const dispGain = focusW > 0.001 ? 0.2 + 0.8 * smoothstep(0.0, 0.78, glassMask) : 1.0;

        const localDx = hDisp * baseHShift * (1 + glassRipple * 0.22) * dispGain;
        const localDy =
          (vDisp * colRhythm + colBias) * baseVShift * (1 + glassRipple * 0.14) * dispGain;

        const dx = localDx * cosA - localDy * sinA;
        const dy = localDx * sinA + localDy * cosA;

        const sxBase = x + dx;
        const syBase = y + dy;

        let fR: number;
        let fG: number;
        let fB: number;

        // Silky 5-tap directional optical glass diffusion along the flute axis
        const smearPx = smearBase * edgeStretch * dispGain;
        if (smearPx > 1.8) {
          const s1 = smearPx * 0.55;
          const s2 = smearPx * 1.15;
          sampleBilinearRGB(src, w, h, sxBase, syBase, tap0);
          sampleBilinearRGB(src, w, h, sxBase - fluteAxisX * s1, syBase - fluteAxisY * s1, tap1);
          sampleBilinearRGB(src, w, h, sxBase + fluteAxisX * s1, syBase + fluteAxisY * s1, tap2);
          sampleBilinearRGB(src, w, h, sxBase - fluteAxisX * s2, syBase - fluteAxisY * s2, tap3);
          sampleBilinearRGB(src, w, h, sxBase + fluteAxisX * s2, syBase + fluteAxisY * s2, tap4);
          fR = tap0[0] * 0.36 + (tap1[0] + tap2[0]) * 0.22 + (tap3[0] + tap4[0]) * 0.1;
          fG = tap0[1] * 0.36 + (tap1[1] + tap2[1]) * 0.22 + (tap3[1] + tap4[1]) * 0.1;
          fB = tap0[2] * 0.36 + (tap1[2] + tap2[2]) * 0.22 + (tap3[2] + tap4[2]) * 0.1;
        } else {
          sampleBilinearRGB(src, w, h, sxBase, syBase, tap0);
          fR = tap0[0];
          fG = tap0[1];
          fB = tap0[2];
        }

        // Optical prism chromatic aberration along horizontal & vertical refraction
        if (hasChroma) {
          const cMag = chromaAmp * dispGain;
          const cLocalX = hDisp * cMag;
          const cLocalY = vDisp * cMag * 0.28;
          const cDx = cLocalX * cosA - cLocalY * sinA;
          const cDy = cLocalX * sinA + cLocalY * cosA;
          const rDisp = sampleSingleCh(src, w, h, sxBase + cDx, syBase + cDy, 0);
          const bDisp = sampleSingleCh(src, w, h, sxBase - cDx, syBase - cDy, 2);
          fR = fR * 0.4 + rDisp * 0.6;
          fB = fB * 0.4 + bDisp * 0.6;
        }

        // Contrast-reactive 3D cylindrical glass shading:
        // Keeps empty flat backdrops clean and quiet while sculpting rich 3D seams & highlights on the subject
        if (hasShading) {
          const origL = (0.299 * origR + 0.587 * origG + 0.114 * origB) / 255;
          const flutL = clamp((0.299 * fR + 0.587 * fG + 0.114 * fB) / 255, 0, 1);
          const refractDelta = Math.abs(flutL - origL);
          // Only reveal strong glass grooves/spec where optical refraction bends real contrast
          const activity = 0.08 + 0.92 * smoothstep(0.015, 0.22, refractDelta);

          const seam = lut.seamDark[lutIdx];
          const specRidge = lut.specRidge[lutIdx];
          const sideShade = lut.sideShade[lutIdx];
          const shadeAmt = config.ribShading * activity;

          const shadeMul =
            (1.0 - seam * 0.56 * shadeAmt) * (1.0 - sideShade * 0.16 * shadeAmt);
          const caustic =
            specRidge * (0.12 + flutL * flutL * 0.88) * shadeAmt * 52;

          fR = clamp(fR * shadeMul + caustic * (isCyan ? 0.9 : 1.0), 0, 255);
          fG = clamp(fG * shadeMul + caustic, 0, 255);
          fB = clamp(fB * shadeMul + caustic * (isCyan ? 1.08 : 1.03), 0, 255);
        }

        r = origR * (1 - layerAlpha) + fR * layerAlpha;
        g = origG * (1 - layerAlpha) + fG * layerAlpha;
        b = origB * (1 - layerAlpha) + fB * layerAlpha;
      }

      // Editorial Color Grading
      if (isCyan) {
        const vigX = (nx - 0.5) * 1.3;
        const vig = 1 - clamp((vigX * vigX + vigY * vigY) * 0.22, 0, 0.28);
        const rawL = clamp(((0.299 * r + 0.587 * g + 0.114 * b) / 255) * vig, 0, 1);
        // Deep moody toe + crisp high-contrast editorial S-curve
        const cL = clamp((rawL - 0.05) / 0.92, 0, 1);
        const sC = cL * cL * (3 - 2 * cL);
        const tone = Math.pow(clamp(cL * 0.3 + sC * 0.7, 0, 1), 1.12);
        const hi = tone * tone;
        // Obsidian-slate shadows -> moody steel-cyan midtones -> icy silver highlights
        const tR = 4 + tone * 116 + hi * 132;
        const tG = 9 + tone * 176 + hi * 68;
        const tB = 14 + tone * 196 + hi * 44;
        r = tR * 0.95 + r * 0.05;
        g = tG * 0.95 + g * 0.05;
        b = tB * 0.95 + b * 0.05;
      } else if (isNoir) {
        const vigX = (nx - 0.5) * 1.25;
        const vig = 1 - clamp((vigX * vigX + vigY * vigY) * 0.2, 0, 0.24);
        const rawL = clamp(((0.299 * r + 0.587 * g + 0.114 * b) / 255) * vig, 0, 1);
        const cL = clamp((rawL - 0.05) / 0.92, 0, 1);
        const sC = cL * cL * (3 - 2 * cL);
        const v = clamp(Math.pow(cL * 0.32 + sC * 0.68, 1.08) * 255, 0, 255);
        r = 3 + v * 0.97;
        g = 4 + v * 0.97;
        b = 6 + v * 0.98;
      } else {
        // Rich crisp micro-contrast in 'original' full-color glass mode
        const boost = 1.05;
        r = (r - 128) * boost + 128;
        g = (g - 128) * boost + 128;
        b = (b - 128) * boost + 128;
      }

      // Organic multi-scale analog film grain (1px fine + 2px clumped halide)
      if (hasGrain) {
        const lumN = clamp((0.299 * r + 0.587 * g + 0.114 * b) / 255, 0, 1);
        const fine = hash2i(x, y);
        const coarse = hash2i(x >> 1, yHalf);
        const grainEnv = 0.52 + 0.72 * (1 - Math.abs(lumN * 2 - 0.85) * 0.65);
        const noise = (fine * 0.62 + coarse * 0.38) * config.filmGrain * 60 * grainEnv;
        r += noise;
        g += noise;
        b += noise * (isCyan ? 1.05 : 1.0);
      }

      out[idx] = clamp(r, 0, 255);
      out[idx + 1] = clamp(g, 0, 255);
      out[idx + 2] = clamp(b, 0, 255);
      out[idx + 3] = 255;
    }
  }

  wCtx.putImageData(outImg, 0, 0);
  ctx.drawImage(work, 0, 0);
}

// Editorial Two-Layer Fluted Glass — Standalone TypeScript for PopPet Studio
// Supports optional transparency brush mask + deterministic analog film grain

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
  ribCount: 16,
  streakLength: 44,
  gradientOpacity: 0.66,
  refractionShift: 6,
  ribAngle: 0,
  ribShading: 0.3,
  focusClear: 0.54,
  filmGrain: 0.3,
  chromaticShift: 0.16,
  focalOrigin: { x: 0.658, y: 0.396 },
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / Math.max(1e-5, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function softLight(base: number, blend: number): number {
  if (blend < 0.5) return base - (1 - 2 * blend) * base * (1 - base);
  const d = base <= 0.25 ? ((16 * base - 12) * base + 4) * base : Math.sqrt(base);
  return base + (2 * blend - 1) * (d - base);
}

function sampleCh(
  px: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  ch: number
): number {
  const cx = clamp(x, 0, w - 1.001);
  const cy = clamp(y, 0, h - 1.001);
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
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

function evaluateBar(u: number, profile: FlutedProfileId) {
  if (profile === 'sawtooth') {
    const eIn = smoothstep(0, 0.06, u);
    const eOut = 1 - smoothstep(0.94, 1, u);
    const grad = (1 - u) * eIn;
    const signed = grad * 2 - 1;
    return { grad, signed, hCurve: (0.5 - u) * 1.15 * eIn * eOut };
  }
  const s = Math.max(0, Math.sin(u * Math.PI));
  if (profile === 'reeded') {
    const grad = Math.pow(s, 1.35);
    const signed = grad * 2 - 1;
    return { grad, signed, hCurve: -Math.cos(u * Math.PI) * Math.pow(s, 0.5) };
  }
  const grad = Math.pow(s, 0.76);
  const signed = grad * 2 - 1;
  return { grad, signed, hCurve: -Math.cos(u * Math.PI) * Math.pow(s, 0.4) };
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
  const wCtx = work.getContext('2d');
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
  wCtx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, w, h);
  const src = wCtx.getImageData(0, 0, w, h).data;

  let maskData: Uint8ClampedArray | null = null;
  if (subtletyMaskCanvas) {
    const mc = document.createElement('canvas');
    mc.width = w;
    mc.height = h;
    const mCtx = mc.getContext('2d');
    if (mCtx) {
      mCtx.drawImage(subtletyMaskCanvas, 0, 0, w, h);
      maskData = mCtx.getImageData(0, 0, w, h).data;
    }
  }

  const outImg = wCtx.createImageData(w, h);
  const out = outImg.data;
  const scale = w / 840;
  const rad = (config.ribAngle * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const innerR = config.focusClear * 0.16;
  const outerR = 0.1 + config.focusClear * 0.38;
  const focusW = smoothstep(0, 0.1, config.focusClear);
  const hasGrain = config.filmGrain > 0.005;

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const idx = (y * w + x) * 4;

      let clarity = 0;
      if (config.focusClear > 0.005) {
        const d = Math.hypot(
          (nx - config.focalOrigin.x) * 1.18,
          (ny - config.focalOrigin.y) * 0.88
        );
        clarity = Math.max(clarity, (1 - smoothstep(innerR, outerR, d)) * focusW);
      }
      if (maskData) clarity = Math.max(clarity, maskData[idx + 3] / 255);
      const layerAlpha = clamp((1 - clarity) * config.gradientOpacity, 0, 1);

      const origR = src[idx];
      const origG = src[idx + 1];
      const origB = src[idx + 2];
      let r = origR;
      let g = origG;
      let b = origB;

      if (layerAlpha > 0.003) {
        const rx = (nx - 0.5) * cosA - (ny - 0.5) * sinA + 0.5;
        const colIdx = Math.floor(rx * config.ribCount);
        const u = rx * config.ribCount - colIdx;
        const { grad, signed, hCurve } = evaluateBar(u, config.profile);
        const colRhythm =
          0.88 + 0.16 * Math.sin(colIdx * 2.31 + 0.7) + 0.06 * Math.cos(colIdx * 5.1);

        const localDx = hCurve * config.refractionShift * scale;
        const localDy = signed * config.streakLength * scale * colRhythm;
        const dx = localDx * cosA - localDy * sinA;
        const dy = localDx * sinA + localDy * cosA;
        const cPx = config.chromaticShift * 2.5 * scale;
        const cDx = hCurve * cPx * cosA - signed * cPx * 0.4 * sinA;
        const cDy = hCurve * cPx * sinA + signed * cPx * 0.4 * cosA;

        let fR = sampleCh(src, w, h, x + dx + cDx, y + dy + cDy, 0);
        let fG = sampleCh(src, w, h, x + dx, y + dy, 1);
        let fB = sampleCh(src, w, h, x + dx - cDx, y + dy - cDy, 2);

        if (config.ribShading > 0.005) {
          const origL = (0.299 * origR + 0.587 * origG + 0.114 * origB) / 255;
          const flutL = (0.299 * fR + 0.587 * fG + 0.114 * fB) / 255;
          const edgeAct = clamp(Math.abs(flutL - origL) * 3.2 + Math.pow(flutL, 2) * 0.65, 0.18, 1);
          const blend = clamp(0.5 + signed * 0.42 * config.ribShading * edgeAct, 0, 1);
          fR = softLight(fR / 255, blend) * 255;
          fG = softLight(fG / 255, blend) * 255;
          fB = softLight(fB / 255, blend) * 255;
          const spec =
            Math.pow(grad, 3) * Math.pow(clamp(flutL, 0, 1), 1.6) * config.ribShading * 34;
          fR = clamp(fR + spec, 0, 255);
          fG = clamp(fG + spec, 0, 255);
          fB = clamp(fB + spec * 1.06, 0, 255);
        }

        r = origR * (1 - layerAlpha) + fR * layerAlpha;
        g = origG * (1 - layerAlpha) + fG * layerAlpha;
        b = origB * (1 - layerAlpha) + fB * layerAlpha;
      }

      if (config.grade === 'editorial-cyan') {
        const rawL = clamp((0.299 * r + 0.587 * g + 0.114 * b) / 255, 0, 1);
        const sC = rawL * rawL * (3 - 2 * rawL);
        const lifted = clamp(Math.pow(rawL * 0.58 + sC * 0.42, 0.96) * 1.04, 0, 1);
        r = (12 + lifted * 214) * 0.9 + r * 0.1;
        g = (20 + lifted * 228) * 0.9 + g * 0.1;
        b = (28 + lifted * 236) * 0.9 + b * 0.1;
      } else if (config.grade === 'silver-noir') {
        const rawL = clamp((0.299 * r + 0.587 * g + 0.114 * b) / 255, 0, 1);
        const sC = rawL * rawL * (3 - 2 * rawL);
        const v = clamp((rawL * 0.62 + sC * 0.38) * 255, 0, 255);
        r = v;
        g = v;
        b = clamp(v * 1.02, 0, 255);
      }

      if (hasGrain) {
        const hVal = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const noise = (hVal - Math.floor(hVal) - 0.5) * config.filmGrain * 38;
        r += noise;
        g += noise;
        b += noise;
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

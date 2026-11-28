export interface SilhouetteEchoOptions {
  layerCount?: number;          // default: 13
  stepDistance?: number;        // default: 21 px
  echoAngle?: number;           // default: 176 deg
  scaleSpread?: number;         // default: 0.16
  silhouetteThreshold?: number; // default: 0.31
  shadowDepth?: number;         // default: 0.65
  photoShading?: number;        // default: 0.55
  rimGlow?: number;             // default: 0.72
  grainAmount?: number;         // default: 0.09
  bgTop?: string;               // default: '#DE4B24'
  bgBottom?: string;            // default: '#EE7634'
  /** Mascara externa opcional (blanco/opaco = sujeto) para fotos con fondos complejos */
  externalMask?: HTMLCanvasElement | HTMLImageElement | null;
}

const PALETTE_STOPS: { t: number; rgb: [number, number, number] }[] = [{"t":0,"rgb":[12,24,54]},{"t":0.14,"rgb":[16,44,72]},{"t":0.28,"rgb":[24,84,98]},{"t":0.42,"rgb":[74,150,146]},{"t":0.53,"rgb":[228,198,134]},{"t":0.65,"rgb":[232,96,46]},{"t":0.76,"rgb":[192,42,36]},{"t":0.88,"rgb":[20,62,72]},{"t":1,"rgb":[14,32,82]}];
const RIM_RGB: [number, number, number] = [242, 74, 52];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function colorDistance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number) {
  const dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
  const rm = (r1 + r2) * 0.5;
  return Math.sqrt(((2 + rm) * dr * dr + 4 * dg * dg + (3 - rm) * db * db) / 9);
}

function getCoverRect(srcW: number, srcH: number, dstW: number, dstH: number) {
  const imgRatio = srcW / srcH, dstRatio = dstW / dstH;
  const sw = imgRatio > dstRatio ? srcH * dstRatio : srcW;
  const sh = imgRatio > dstRatio ? srcH : srcW / dstRatio;
  return { sx: (srcW - sw) * 0.5, sy: (srcH - sh) * 0.5, sw, sh };
}

function sampleStrataColor(t: number): [number, number, number] {
  const c = clamp01(t);
  for (let i = 0; i < PALETTE_STOPS.length - 1; i++) {
    const a = PALETTE_STOPS[i], b = PALETTE_STOPS[i + 1];
    if (c >= a.t && c <= b.t) {
      const f = (c - a.t) / Math.max(0.0001, b.t - a.t);
      return [
        a.rgb[0] + (b.rgb[0] - a.rgb[0]) * f,
        a.rgb[1] + (b.rgb[1] - a.rgb[1]) * f,
        a.rgb[2] + (b.rgb[2] - a.rgb[2]) * f,
      ];
    }
  }
  return PALETTE_STOPS[PALETTE_STOPS.length - 1].rgb;
}

/**
 * Transforma una foto original en una cascada de siluetas escalonadas con paleta
 * cromatica, sombras de profundidad entre capas, halo de contorno y grano analogico.
 */
export function renderSilhouetteEchoEffect(
  source: HTMLImageElement | HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  options: SilhouetteEchoOptions = {}
): void {
  const {
    layerCount = 13,
    stepDistance = 21,
    echoAngle = 176,
    scaleSpread = 0.16,
    silhouetteThreshold = 0.31,
    shadowDepth = 0.65,
    photoShading = 0.55,
    rimGlow = 0.72,
    grainAmount = 0.09,
    bgTop = '#DE4B24',
    bgBottom = '#EE7634',
    externalMask = null,
  } = options;

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  if (!srcW || !srcH) return;

  const { width, height } = targetCanvas;
  const w = 320;
  const h = Math.max(100, Math.round(w * (height / width)));
  const total = w * h;

  // 1. Extraer mascara suavizada de silueta y mapa de luminancia de la foto original
  const off = document.createElement('canvas');
  off.width = w; off.height = h;
  const oCtx = off.getContext('2d', { willReadFrequently: true });
  if (!oCtx) return;

  const crop = getCoverRect(srcW, srcH, w, h);
  oCtx.imageSmoothingEnabled = true;
  oCtx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
  const data = oCtx.getImageData(0, 0, w, h).data;

  const luma = new Float32Array(total);
  const rawMask = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    luma[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
  }

  if (externalMask) {
    const mc = document.createElement('canvas');
    mc.width = w; mc.height = h;
    const mCtx = mc.getContext('2d', { willReadFrequently: true });
    if (mCtx) {
      const mW = externalMask instanceof HTMLImageElement ? externalMask.naturalWidth : externalMask.width;
      const mH = externalMask instanceof HTMLImageElement ? externalMask.naturalHeight : externalMask.height;
      const mCrop = getCoverRect(mW, mH, w, h);
      mCtx.drawImage(externalMask, mCrop.sx, mCrop.sy, mCrop.sw, mCrop.sh, 0, 0, w, h);
      const md = mCtx.getImageData(0, 0, w, h).data;
      for (let i = 0; i < total; i++) {
        rawMask[i] = smoothstep(0.2, 0.72, ((md[i * 4] + md[i * 4 + 1] + md[i * 4 + 2]) / 765) * (md[i * 4 + 3] / 255));
      }
    }
  } else {
    let transparent = 0;
    for (let i = 3; i < data.length; i += 16) if (data[i] < 240) transparent++;
    if (transparent > total / 64) {
      for (let i = 0; i < total; i++) rawMask[i] = smoothstep(0.15, 0.72, data[i * 4 + 3] / 255);
    } else {
      const bgCand = new Uint8Array(total);
      for (let y = 0; y < h; y++) {
        const fy = y / Math.max(1, h - 1);
        const l0 = y * w * 4, r0 = (y * w + w - 1) * 4;
        for (let x = 0; x < w; x++) {
          const fx = x / Math.max(1, w - 1);
          const t0 = x * 4, tw = (1 - fy) * 0.45;
          const bgR = ((data[l0] * (1 - fx) + data[r0] * fx) * (1 - tw) + data[t0] * tw) / 255;
          const bgG = ((data[l0 + 1] * (1 - fx) + data[r0 + 1] * fx) * (1 - tw) + data[t0 + 1] * tw) / 255;
          const bgB = ((data[l0 + 2] * (1 - fx) + data[r0 + 2] * fx) * (1 - tw) + data[t0 + 2] * tw) / 255;
          const p = y * w + x, idx = p * 4;
          const d = colorDistance(data[idx] / 255, data[idx + 1] / 255, data[idx + 2] / 255, bgR, bgG, bgB);
          const fg = smoothstep(silhouetteThreshold - 0.055, silhouetteThreshold + 0.055, d);
          rawMask[p] = fg;
          bgCand[p] = fg < 0.48 ? 1 : 0;
        }
      }
      // Flood-fill desde bordes para mantener solido el interior del sujeto
      const conn = new Uint8Array(total), q = new Int32Array(total);
      let head = 0, tail = 0;
      const seed = (p: number) => { if (bgCand[p] && !conn[p]) { conn[p] = 1; q[tail++] = p; } };
      for (let x = 0; x < w; x++) seed(x);
      for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
      while (head < tail) {
        const cur = q[head++], cy = Math.floor(cur / w), cx = cur - cy * w;
        if (cx > 0) seed(cur - 1); if (cx < w - 1) seed(cur + 1);
        if (cy > 0) seed(cur - w); if (cy < h - 1) seed(cur + w);
      }
      for (let i = 0; i < total; i++) if (bgCand[i] && !conn[i]) rawMask[i] = 1;
    }
  }

  // Suavizado organico del contorno + mascara de borde
  const tmp = new Float32Array(total), mask = new Float32Array(total), rimMask = new Float32Array(total);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      tmp[row + x] = (rawMask[row + Math.max(0, x - 2)] + 2 * rawMask[row + Math.max(0, x - 1)] + 3 * rawMask[row + x] + 2 * rawMask[row + Math.min(w - 1, x + 1)] + rawMask[row + Math.min(w - 1, x + 2)]) / 9;
    }
  }
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - 2) * w, y1 = Math.max(0, y - 1) * w, y2 = y * w, y3 = Math.min(h - 1, y + 1) * w, y4 = Math.min(h - 1, y + 2) * w;
    for (let x = 0; x < w; x++) {
      mask[y2 + x] = smoothstep(0.38, 0.62, (tmp[y0 + x] + 2 * tmp[y1 + x] + 3 * tmp[y2 + x] + 2 * tmp[y3 + x] + tmp[y4 + x]) / 9);
    }
  }
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (mask[i] >= 0.2) {
        rimMask[i] = clamp01(Math.hypot(mask[i + 2] - mask[i - 2], mask[i + 2 * w] - mask[i - 2 * w]) * 1.35) * mask[i];
      }
    }
  }

  // 2. Fondo degradado calido
  ctx.globalCompositeOperation = 'source-over';
  const bgGrad = ctx.createLinearGradient(0, 0, width * 0.25, height);
  bgGrad.addColorStop(0, bgTop);
  bgGrad.addColorStop(1, bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // 3. Dibujar capas escalonadas de atras hacia adelante
  const stamp = document.createElement('canvas');
  stamp.width = w; stamp.height = h;
  const sCtx = stamp.getContext('2d');
  if (!sCtx) return;

  const rad = (echoAngle * Math.PI) / 180;
  const dirX = Math.cos(rad), dirY = Math.sin(rad);
  const count = Math.max(2, Math.round(layerCount));
  const scaledStep = stepDistance * (width / 840);
  const anchorX = -dirX * scaledStep * Math.min(count * 0.16, 3.2);
  const anchorY = -dirY * scaledStep * Math.min(count * 0.12, 2.0);

  for (let i = count - 1; i >= 0; i--) {
    const t = count > 1 ? i / (count - 1) : 0;
    const isFront = i === 0;
    const [br, bg, bb] = sampleStrataColor(t);

    const img = sCtx.createImageData(w, h);
    const out = img.data;
    for (let y = 0; y < h; y++) {
      const vLift = 0.78 + 0.34 * Math.sin((y / (h - 1)) * Math.PI * 0.92 + 0.15);
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const a = mask[idx];
        if (a <= 0.004) continue;
        const shade = vLift * (1 - photoShading * 0.45 + luma[idx] * photoShading * 0.78) * (isFront ? 0.92 : 1 - t * 0.06);
        let r = br * shade, g = bg * shade, b = bb * shade;
        const rim = rimMask[idx];
        if (rim > 0.02 && rimGlow > 0.01) {
          const rs = clamp01(rim * rimGlow * (isFront ? 0.95 : 0.22 * (1 - t)));
          r = r * (1 - rs) + RIM_RGB[0] * rs;
          g = g * (1 - rs) + RIM_RGB[1] * rs;
          b = b * (1 - rs) + RIM_RGB[2] * rs;
        }
        const p = idx * 4;
        out[p] = Math.min(255, Math.round(r));
        out[p + 1] = Math.min(255, Math.round(g));
        out[p + 2] = Math.min(255, Math.round(b));
        out[p + 3] = Math.round(a * 255);
      }
    }
    sCtx.putImageData(img, 0, 0);

    const easeDist = i * (1 + t * 0.18);
    const scale = 1 + t * scaleSpread;
    ctx.save();
    if (shadowDepth > 0.01) {
      ctx.shadowColor = `rgba(6,10,24,${(shadowDepth * (isFront ? 0.62 : 0.44)).toFixed(2)})`;
      ctx.shadowBlur = Math.max(4, scaledStep * 0.85 * shadowDepth);
      ctx.shadowOffsetX = dirX * scaledStep * 0.28;
      ctx.shadowOffsetY = dirY * scaledStep * 0.28;
    }
    ctx.translate(width * 0.5 + anchorX + dirX * scaledStep * easeDist, height * 0.5 + anchorY + dirY * scaledStep * easeDist);
    ctx.scale(scale, scale);
    ctx.drawImage(stamp, -width * 0.5, -height * 0.5, width, height);
    ctx.restore();
  }

  // 4. Grano analogico fino (overlay)
  if (grainAmount > 0.005) {
    const gSize = 128;
    const grain = document.createElement('canvas');
    grain.width = gSize; grain.height = gSize;
    const gCtx = grain.getContext('2d');
    if (gCtx) {
      const gImg = gCtx.createImageData(gSize, gSize);
      let seed = 133791;
      for (let i = 0; i < gImg.data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const val = (seed >>> 24) & 255;
        gImg.data[i] = val; gImg.data[i + 1] = val; gImg.data[i + 2] = val; gImg.data[i + 3] = 255;
      }
      gCtx.putImageData(gImg, 0, 0);
      const pat = ctx.createPattern(grain, 'repeat');
      if (pat) {
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = clamp01(grainAmount * 1.9);
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    }
  }
}

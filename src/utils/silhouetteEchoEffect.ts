export interface SilhouetteEchoOptions {
  layerCount?: number;          // default: 18
  stepDistance?: number;        // default: 13 px
  echoAngle?: number;           // default: 176 deg
  scaleSpread?: number;         // default: -0.13
  silhouetteThreshold?: number; // default: 0.18
  shadowDepth?: number;         // default: 0.65
  photoShading?: number;        // default: 0.55
  rimGlow?: number;             // default: 0.72
  grainAmount?: number;         // default: 0.09
  frontPhotoMix?: number;       // default: 0.78 (claridad de la silueta/foto original en primer plano)
  bgTop?: string;               // default: '#DE4B24'
  bgBottom?: string;            // default: '#EE7634'
  /** Mascara externa opcional (blanco/opaco = sujeto) para fotos con fondos complejos */
  externalMask?: HTMLCanvasElement | HTMLImageElement | null;
}

const PALETTE_STOPS: { t: number; rgb: [number, number, number] }[] = [
  { t: 0, rgb: [18, 34, 68] },
  { t: 0.14, rgb: [20, 52, 82] },
  { t: 0.28, rgb: [24, 88, 102] },
  { t: 0.42, rgb: [74, 150, 146] },
  { t: 0.53, rgb: [228, 198, 134] },
  { t: 0.65, rgb: [232, 96, 46] },
  { t: 0.76, rgb: [192, 42, 36] },
  { t: 0.88, rgb: [22, 66, 78] },
  { t: 1, rgb: [14, 32, 82] },
];
const RIM_RGB: [number, number, number] = [248, 112, 68];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function colorDistance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const rm = (r1 + r2) * 0.5;
  return Math.sqrt(((2 + rm) * dr * dr + 4 * dg * dg + (3 - rm) * db * db) / 9);
}

function getCoverRect(srcW: number, srcH: number, dstW: number, dstH: number) {
  const imgRatio = srcW / srcH;
  const dstRatio = dstW / dstH;
  const sw = imgRatio > dstRatio ? srcH * dstRatio : srcW;
  const sh = imgRatio > dstRatio ? srcH : srcW / dstRatio;
  return { sx: (srcW - sw) * 0.5, sy: (srcH - sh) * 0.5, sw, sh };
}

function sampleStrataColor(t: number): [number, number, number] {
  const c = clamp01(t);
  for (let i = 0; i < PALETTE_STOPS.length - 1; i++) {
    const a = PALETTE_STOPS[i];
    const b = PALETTE_STOPS[i + 1];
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

function sampleRegionAvg(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): [number, number, number] {
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let n = 0;
  const xa = Math.max(0, Math.min(w - 1, Math.floor(x0)));
  const xb = Math.max(xa + 1, Math.min(w, Math.ceil(x1)));
  const ya = Math.max(0, Math.min(h - 1, Math.floor(y0)));
  const yb = Math.max(ya + 1, Math.min(h, Math.ceil(y1)));
  for (let y = ya; y < yb; y++) {
    for (let x = xa; x < xb; x++) {
      const idx = (y * w + x) * 4;
      sr += data[idx];
      sg += data[idx + 1];
      sb += data[idx + 2];
      n++;
    }
  }
  if (!n) return [0.5, 0.5, 0.5];
  return [sr / (n * 255), sg / (n * 255), sb / (n * 255)];
}

/**
 * Transforma una foto original en una cascada de siluetas escalonadas con paleta
 * cromatica, sombras de profundidad entre capas, sujeto original nitido en primer
 * plano, halo de contorno y grano analogico.
 */
export function renderSilhouetteEchoEffect(
  source: HTMLImageElement | HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  options: SilhouetteEchoOptions = {}
): void {
  const {
    layerCount = 18,
    stepDistance = 13,
    echoAngle = 176,
    scaleSpread = -0.13,
    silhouetteThreshold = 0.18,
    shadowDepth = 0.65,
    photoShading = 0.55,
    rimGlow = 0.72,
    grainAmount = 0.09,
    frontPhotoMix = 0.78,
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
  const w = Math.min(520, Math.max(360, Math.round(width * 0.65)));
  const h = Math.max(120, Math.round(w * (height / width)));
  const total = w * h;

  // 1. Extraer mascara suavizada de silueta y mapa de luminancia de la foto original
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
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
    mc.width = w;
    mc.height = h;
    const mCtx = mc.getContext('2d', { willReadFrequently: true });
    if (mCtx) {
      const mW =
        externalMask instanceof HTMLImageElement ? externalMask.naturalWidth : externalMask.width;
      const mH =
        externalMask instanceof HTMLImageElement ? externalMask.naturalHeight : externalMask.height;
      const mCrop = getCoverRect(mW, mH, w, h);
      mCtx.drawImage(externalMask, mCrop.sx, mCrop.sy, mCrop.sw, mCrop.sh, 0, 0, w, h);
      const md = mCtx.getImageData(0, 0, w, h).data;
      for (let i = 0; i < total; i++) {
        rawMask[i] = smoothstep(
          0.2,
          0.72,
          ((md[i * 4] + md[i * 4 + 1] + md[i * 4 + 2]) / 765) * (md[i * 4 + 3] / 255)
        );
      }
    }
  } else {
    let transparent = 0;
    for (let i = 3; i < data.length; i += 16) if (data[i] < 240) transparent++;
    if (transparent > total / 64) {
      for (let i = 0; i < total; i++) rawMask[i] = smoothstep(0.15, 0.72, data[i * 4 + 3] / 255);
    } else {
      const patch = Math.max(4, Math.round(w * 0.05));
      const bgTL = sampleRegionAvg(data, w, h, 0, 0, patch, patch);
      const bgTC = sampleRegionAvg(data, w, h, w * 0.42, 0, w * 0.58, patch);
      const bgTR = sampleRegionAvg(data, w, h, w - patch, 0, w, patch);
      const bgML = sampleRegionAvg(data, w, h, 0, h * 0.25, patch, h * 0.45);
      const bgMR = sampleRegionAvg(data, w, h, w - patch, h * 0.25, w, h * 0.45);
      const bgSwatches: [number, number, number][] = [bgTL, bgTC, bgTR, bgML, bgMR];

      const bgCand = new Uint8Array(total);
      const edgeBand = 0.055;
      for (let y = 0; y < h; y++) {
        const fy = y / Math.max(1, h - 1);
        const sampleY = Math.min(y, Math.round(h * 0.55));
        const l0 = sampleY * w * 4;
        const r0 = (sampleY * w + w - 1) * 4;
        for (let x = 0; x < w; x++) {
          const fx = x / Math.max(1, w - 1);
          const t0 = x * 4;
          const tw = (1 - fy) * 0.42;
          const bgR = ((data[l0] * (1 - fx) + data[r0] * fx) * (1 - tw) + data[t0] * tw) / 255;
          const bgG =
            ((data[l0 + 1] * (1 - fx) + data[r0 + 1] * fx) * (1 - tw) + data[t0 + 1] * tw) / 255;
          const bgB =
            ((data[l0 + 2] * (1 - fx) + data[r0 + 2] * fx) * (1 - tw) + data[t0 + 2] * tw) / 255;

          const p = y * w + x;
          const idx = p * 4;
          const pr = data[idx] / 255;
          const pg = data[idx + 1] / 255;
          const pb = data[idx + 2] / 255;

          let d = colorDistance(pr, pg, pb, bgR, bgG, bgB);
          for (let s = 0; s < bgSwatches.length; s++) {
            const sw = bgSwatches[s];
            const ds = colorDistance(pr, pg, pb, sw[0], sw[1], sw[2]) * 1.12;
            if (ds < d) d = ds;
          }

          const fg = smoothstep(silhouetteThreshold - edgeBand, silhouetteThreshold + edgeBand, d);
          rawMask[p] = fg;
          bgCand[p] = fg < 0.48 ? 1 : 0;
        }
      }

      const conn = new Uint8Array(total);
      const q = new Int32Array(total);
      let head = 0;
      let tail = 0;
      const seed = (p: number) => {
        if (bgCand[p] && !conn[p]) {
          conn[p] = 1;
          q[tail++] = p;
        }
      };
      for (let x = 0; x < w; x++) seed(x);
      for (let y = 0; y < h; y++) {
        seed(y * w);
        seed(y * w + w - 1);
      }
      while (head < tail) {
        const cur = q[head++];
        const cy = Math.floor(cur / w);
        const cx = cur - cy * w;
        if (cx > 0) seed(cur - 1);
        if (cx < w - 1) seed(cur + 1);
        if (cy > 0) seed(cur - w);
        if (cy < h - 1) seed(cur + w);
      }
      for (let i = 0; i < total; i++) {
        if (bgCand[i] && !conn[i]) rawMask[i] = 1;
      }
    }
  }

  // Suavizado organico del contorno + mascara de borde
  const tmp = new Float32Array(total);
  const mask = new Float32Array(total);
  const rimMask = new Float32Array(total);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      tmp[row + x] =
        (rawMask[row + Math.max(0, x - 2)] +
          2 * rawMask[row + Math.max(0, x - 1)] +
          4 * rawMask[row + x] +
          2 * rawMask[row + Math.min(w - 1, x + 1)] +
          rawMask[row + Math.min(w - 1, x + 2)]) /
        10;
    }
  }
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - 2) * w;
    const y1 = Math.max(0, y - 1) * w;
    const y2 = y * w;
    const y3 = Math.min(h - 1, y + 1) * w;
    const y4 = Math.min(h - 1, y + 2) * w;
    for (let x = 0; x < w; x++) {
      mask[y2 + x] = smoothstep(
        0.36,
        0.64,
        (tmp[y0 + x] + 2 * tmp[y1 + x] + 4 * tmp[y2 + x] + 2 * tmp[y3 + x] + tmp[y4 + x]) / 10
      );
    }
  }
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (mask[i] >= 0.2) {
        rimMask[i] =
          clamp01(Math.hypot(mask[i + 2] - mask[i - 2], mask[i + 2 * w] - mask[i - 2 * w]) * 1.4) *
          mask[i];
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

  // 3. Dibujar capas de eco de atras hacia adelante (i = count - 1 .. 1)
  const stamp = document.createElement('canvas');
  stamp.width = w;
  stamp.height = h;
  const sCtx = stamp.getContext('2d');
  if (!sCtx) return;

  const rad = (echoAngle * Math.PI) / 180;
  const dirX = Math.cos(rad);
  const dirY = Math.sin(rad);
  const count = Math.max(2, Math.round(layerCount));
  const scaledStep = stepDistance * (width / 840);
  const maxAnchorX = width * 0.16;
  const maxAnchorY = height * 0.12;
  const anchorX = Math.max(
    -maxAnchorX,
    Math.min(maxAnchorX, -dirX * scaledStep * Math.min(count * 0.22, 4.0))
  );
  const anchorY = Math.max(
    -maxAnchorY,
    Math.min(maxAnchorY, -dirY * scaledStep * Math.min(count * 0.15, 2.5))
  );

  for (let i = count - 1; i >= 1; i--) {
    const t = count > 1 ? i / (count - 1) : 0;
    const [br, bg, bb] = sampleStrataColor(t);
    const layerAlpha = 0.96 - t * 0.14;

    const img = sCtx.createImageData(w, h);
    const out = img.data;
    for (let y = 0; y < h; y++) {
      const vLift = 0.8 + 0.32 * Math.sin((y / (h - 1)) * Math.PI * 0.92 + 0.15);
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const a = mask[idx];
        if (a <= 0.004) continue;
        const shade =
          vLift * (1 - photoShading * 0.45 + luma[idx] * photoShading * 0.82) * (1 - t * 0.06);
        let r = br * shade;
        let g = bg * shade;
        let b = bb * shade;
        const rim = rimMask[idx];
        if (rim > 0.02 && rimGlow > 0.01) {
          const rs = clamp01(rim * rimGlow * (0.28 * (1 - t)));
          r = r * (1 - rs) + RIM_RGB[0] * rs;
          g = g * (1 - rs) + RIM_RGB[1] * rs;
          b = b * (1 - rs) + RIM_RGB[2] * rs;
        }
        const p = idx * 4;
        out[p] = Math.min(255, Math.round(r));
        out[p + 1] = Math.min(255, Math.round(g));
        out[p + 2] = Math.min(255, Math.round(b));
        out[p + 3] = Math.round(a * layerAlpha * 255);
      }
    }
    sCtx.putImageData(img, 0, 0);

    const easeDist = i * (1 + t * 0.15);
    const scale = Math.max(0.35, 1 + t * scaleSpread);
    ctx.save();
    if (shadowDepth > 0.01) {
      ctx.shadowColor = `rgba(6,10,24,${(shadowDepth * 0.44).toFixed(2)})`;
      ctx.shadowBlur = Math.max(4, scaledStep * 0.85 * shadowDepth);
      ctx.shadowOffsetX = dirX * scaledStep * 0.28;
      ctx.shadowOffsetY = dirY * scaledStep * 0.28;
    }
    ctx.translate(
      width * 0.5 + anchorX + dirX * scaledStep * easeDist,
      height * 0.5 + anchorY + dirY * scaledStep * easeDist
    );
    ctx.scale(scale, scale);
    ctx.drawImage(stamp, -width * 0.5, -height * 0.5, width, height);
    ctx.restore();
  }

  // 4. Capa frontal (i === 0): silueta original nitida y reconocible de donde sale el eco
  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = width;
  frontCanvas.height = height;
  const fCtx = frontCanvas.getContext('2d');
  if (fCtx) {
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = w;
    maskCanvas.height = h;
    const mCtx = maskCanvas.getContext('2d');
    if (mCtx) {
      const mImg = mCtx.createImageData(w, h);
      const mOut = mImg.data;
      for (let i = 0; i < total; i++) {
        const p = i * 4;
        mOut[p] = 255;
        mOut[p + 1] = 255;
        mOut[p + 2] = 255;
        mOut[p + 3] = Math.round(mask[i] * 255);
      }
      mCtx.putImageData(mImg, 0, 0);
    }

    const photoBlend = clamp01(frontPhotoMix);

    const [fbr, fbg, fbb] = sampleStrataColor(0);
    const frontStyledImg = sCtx.createImageData(w, h);
    const fOut = frontStyledImg.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const a = mask[idx];
        if (a <= 0.004) continue;
        const lum = clamp01((luma[idx] - 0.12) * 1.25);
        const hi = lum * lum;
        const sr = fbr * (0.55 + lum * 1.4) + hi * 175;
        const sg = fbg * (0.55 + lum * 1.35) + hi * 160;
        const sb = fbb * (0.55 + lum * 1.25) + hi * 135;
        const p = idx * 4;
        fOut[p] = Math.min(255, Math.round(sr));
        fOut[p + 1] = Math.min(255, Math.round(sg));
        fOut[p + 2] = Math.min(255, Math.round(sb));
        fOut[p + 3] = Math.round(a * 255);
      }
    }
    sCtx.putImageData(frontStyledImg, 0, 0);

    fCtx.imageSmoothingEnabled = true;
    fCtx.drawImage(stamp, 0, 0, width, height);

    if (photoBlend > 0.01) {
      const hiResPhoto = document.createElement('canvas');
      hiResPhoto.width = width;
      hiResPhoto.height = height;
      const pCtx = hiResPhoto.getContext('2d');
      if (pCtx) {
        const fullCrop = getCoverRect(srcW, srcH, width, height);
        pCtx.imageSmoothingEnabled = true;
        pCtx.drawImage(
          source,
          fullCrop.sx,
          fullCrop.sy,
          fullCrop.sw,
          fullCrop.sh,
          0,
          0,
          width,
          height
        );
        pCtx.globalCompositeOperation = 'destination-in';
        pCtx.drawImage(maskCanvas, 0, 0, width, height);

        fCtx.save();
        fCtx.globalAlpha = photoBlend;
        fCtx.drawImage(hiResPhoto, 0, 0);
        fCtx.restore();
      }
    }

    if (rimGlow > 0.01) {
      const rimImg = sCtx.createImageData(w, h);
      const rOut = rimImg.data;
      for (let i = 0; i < total; i++) {
        const rim = rimMask[i];
        if (rim <= 0.02) continue;
        const p = i * 4;
        rOut[p] = RIM_RGB[0];
        rOut[p + 1] = RIM_RGB[1];
        rOut[p + 2] = RIM_RGB[2];
        rOut[p + 3] = Math.round(clamp01(rim * rimGlow * 0.92) * 255);
      }
      sCtx.putImageData(rimImg, 0, 0);
      fCtx.save();
      fCtx.globalCompositeOperation = 'screen';
      fCtx.drawImage(stamp, 0, 0, width, height);
      fCtx.restore();
    }

    ctx.save();
    if (shadowDepth > 0.01) {
      ctx.shadowColor = `rgba(6,10,24,${(shadowDepth * 0.72).toFixed(2)})`;
      ctx.shadowBlur = Math.max(6, scaledStep * 1.1 * shadowDepth);
      ctx.shadowOffsetX = dirX * scaledStep * 0.35;
      ctx.shadowOffsetY = dirY * scaledStep * 0.35;
    }
    ctx.translate(width * 0.5 + anchorX, height * 0.5 + anchorY);
    ctx.drawImage(frontCanvas, -width * 0.5, -height * 0.5, width, height);
    ctx.restore();
  }

  // 5. Grano analogico fino (overlay)
  if (grainAmount > 0.005) {
    const gSize = 128;
    const grain = document.createElement('canvas');
    grain.width = gSize;
    grain.height = gSize;
    const gCtx = grain.getContext('2d');
    if (gCtx) {
      const gImg = gCtx.createImageData(gSize, gSize);
      let seed = 133791;
      for (let i = 0; i < gImg.data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const val = (seed >>> 24) & 255;
        gImg.data[i] = val;
        gImg.data[i + 1] = val;
        gImg.data[i + 2] = val;
        gImg.data[i + 3] = 255;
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

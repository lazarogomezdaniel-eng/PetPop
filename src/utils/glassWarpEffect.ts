export type GlassTextureId = 'water-ripples' | 'liquid-swirls' | 'pond-drops' | 'ocean-waves';

export interface FluidDropPoint {
  x: number;
  y: number;
  phaseOffset?: number;
}

export interface GlassWarpOptions {
  /** Tipo de patron de ondas de agua / cristal */
  texture?: GlassTextureId;
  /** Distorsion (0 - 40, por defecto 19) */
  distortion?: number;
  /** Suavizado de las ondas de agua (1 - 20, por defecto 13) */
  smoothness?: number;
  /** Escala de las ondas en % (25 - 200, por defecto 76) */
  scale?: number;
  /** Invierte la direccion de las ondas/refraccion */
  invert?: boolean;
  /** Curvatura organica del flujo de agua (0 - 1) */
  waveFlow?: number;
  /** Preservacion de la imagen interior (0 - 1, mantiene el rostro/imagen nitido debajo) */
  preservation?: number;
  /** Brillo optico sutil de las crestas de agua sobre el sujeto (0 - 1) */
  waterSheen?: number;
  /** Dispersion cromatica optica RGB (0 - 1) */
  dispersion?: number;
  /** Transparencia global del efecto fluido sobre la foto original (0 - 1) */
  transparency?: number;
  /** De 1 a 5 puntos concentricos de gotas con fisica de interferencia de fluido real */
  dropOrigins?: FluidDropPoint[];
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / Math.max(0.0001, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function getCoverRect(srcW: number, srcH: number, dstW: number, dstH: number) {
  const imgRatio = srcW / srcH, dstRatio = dstW / dstH;
  const sw = imgRatio > dstRatio ? srcH * dstRatio : srcW;
  const sh = imgRatio > dstRatio ? srcH : srcW / dstRatio;
  return { sx: (srcW - sw) * 0.5, sy: (srcH - sh) * 0.5, sw, sh };
}

function hash2(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise2D(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fastBoxBlur(src: Float32Array, dst: Float32Array, tmp: Float32Array, w: number, h: number, radius: number) {
  const r = Math.max(1, Math.round(radius)), inv = 1 / (2 * r + 1);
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

function sampleBilinearRGB(rgba: Uint8ClampedArray, w: number, h: number, fx: number, fy: number, ch: number) {
  const cx = clamp(fx, 0, w - 1.001), cy = clamp(fy, 0, h - 1.001);
  const x0 = cx | 0, y0 = cy | 0;
  const x1 = x0 + 1 < w ? x0 + 1 : x0, y1 = y0 + 1 < h ? y0 + 1 : y0;
  const tx = cx - x0, ty = cy - y0;
  const i00 = (y0 * w + x0) * 4 + ch, i10 = (y0 * w + x1) * 4 + ch;
  const i01 = (y1 * w + x0) * 4 + ch, i11 = (y1 * w + x1) * 4 + ch;
  return (rgba[i00] + (rgba[i10] - rgba[i00]) * tx) * (1 - ty) + (rgba[i01] + (rgba[i11] - rgba[i01]) * tx) * ty;
}

/**
 * Aplica el efecto de ondas de agua / cristal con fisica de fluido real multi-gota
 * (hasta 5 puntos concentricos con atenuacion cilindrica, dispersion capilar e interferencia).
 */
/**
 * Builds the crisp cover-fitted clear photo layer once for 60fps transparency brush compositing.
 */
export function buildFluidClearCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  width: number,
  height: number
): HTMLCanvasElement {
  const clearCanvas = document.createElement('canvas');
  clearCanvas.width = Math.max(1, Math.round(width));
  clearCanvas.height = Math.max(1, Math.round(height));
  const ctx = clearCanvas.getContext('2d');
  if (!ctx) return clearCanvas;

  const srcW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  if (!srcW || !srcH) return clearCanvas;

  const crop = getCoverRect(srcW, srcH, clearCanvas.width, clearCanvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, clearCanvas.width, clearCanvas.height);
  return clearCanvas;
}

function drawMaskedClearOver(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clearCanvas: HTMLCanvasElement,
  brushMask: Float32Array | null | undefined,
  maskSize: number,
  brushTransparency: number,
  scratchMaskCanvas?: HTMLCanvasElement,
  scratchMaskedClearCanvas?: HTMLCanvasElement
): void {
  const alphaCap = clamp(brushTransparency, 0, 1);
  if (!brushMask || brushMask.length === 0 || alphaCap <= 0.005) return;

  let hasAny = false;
  for (let i = 0; i < brushMask.length; i++) {
    if (brushMask[i] > 0.02) {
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
  for (let i = 0; i < brushMask.length; i++) {
    const v = brushMask[i];
    if (v > 0.01) {
      const a = Math.round(smoothstep(0.02, 0.85, v) * alphaCap * 255);
      const p = i * 4;
      md[p] = 255;
      md[p + 1] = 255;
      md[p + 2] = 255;
      md[p + 3] = a;
    }
  }
  mCtx.putImageData(mImg, 0, 0);

  const layerCanvas = scratchMaskedClearCanvas ?? document.createElement('canvas');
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
  lCtx.drawImage(clearCanvas, 0, 0, w, h);
  lCtx.globalCompositeOperation = 'destination-in';
  lCtx.drawImage(mCanvas, 0, 0, w, h);
  lCtx.globalCompositeOperation = 'source-over';

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(layerCanvas, 0, 0, w, h);
  ctx.restore();
}

/**
 * Hardware-accelerated <2ms GPU composite of fluid refraction canvas + crisp clear photo
 * via user's transparency brush mask and brushTransparency slider (0..1).
 */
export function compositeFluidLayers(
  targetCanvas: HTMLCanvasElement,
  fluidCanvas: HTMLCanvasElement,
  clearCanvas: HTMLCanvasElement,
  brushMask: Float32Array | null | undefined,
  maskSize: number,
  brushTransparency: number,
  scratchMaskCanvas?: HTMLCanvasElement,
  scratchMaskedClearCanvas?: HTMLCanvasElement
): void {
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const w = targetCanvas.width;
  const h = targetCanvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(fluidCanvas, 0, 0, w, h);

  drawMaskedClearOver(
    ctx,
    w,
    h,
    clearCanvas,
    brushMask,
    maskSize,
    brushTransparency,
    scratchMaskCanvas,
    scratchMaskedClearCanvas
  );
}

export function renderGlassWarpEffect(
  source: HTMLImageElement | HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  options: GlassWarpOptions = {},
  timeSeconds = 0,
  brushMask?: Float32Array | null,
  maskSize = 128,
  brushTransparency = 1
): void {
  const {
    texture = 'water-ripples',
    distortion = 19,
    smoothness = 13,
    scale = 76,
    invert = false,
    waveFlow = 0.55,
    preservation = 0.72,
    waterSheen = 0.30,
    dispersion = 0.06,
    transparency = 0,
    dropOrigins = [
      { x: 0.500, y: 0.420, phaseOffset: 0.00 }
    ],
  } = options;

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  if (!srcW || !srcH) return;

  const { width: outW, height: outH } = targetCanvas;
  const w = Math.min(640, outW);
  const h = Math.max(180, Math.round(w * (outH / outW)));
  const total = w * h;

  const work = document.createElement('canvas');
  work.width = w; work.height = h;
  const wCtx = work.getContext('2d', { willReadFrequently: true });
  if (!wCtx) return;

  const crop = getCoverRect(srcW, srcH, w, h);
  wCtx.imageSmoothingEnabled = true;
  wCtx.imageSmoothingQuality = 'high';
  wCtx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
  const rgba = wCtx.getImageData(0, 0, w, h).data;

  // 1. Mascara suave del sujeto y banda de contorno exterior
  let bgR = 0, bgG = 0, bgB = 0, samples = 0;
  for (let x = 0; x < w; x += 2) {
    bgR += rgba[x * 4]; bgG += rgba[x * 4 + 1]; bgB += rgba[x * 4 + 2]; samples++;
  }
  bgR /= Math.max(1, samples); bgG /= Math.max(1, samples); bgB /= Math.max(1, samples);

  const rawMatte = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const dist = Math.hypot(rgba[p] - bgR, rgba[p + 1] - bgG, rgba[p + 2] - bgB) / 255;
    rawMatte[i] = smoothstep(0.08, 0.24, dist);
  }
  const subjectMatte = new Float32Array(total);
  const tmp1 = new Float32Array(total), tmp2 = new Float32Array(total);
  fastBoxBlur(rawMatte, tmp1, tmp2, w, h, 4);
  fastBoxBlur(tmp1, subjectMatte, tmp2, w, h, 4);

  const rawContour = new Float32Array(total);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      rawContour[idx] = clamp(Math.hypot(subjectMatte[idx + 1] - subjectMatte[idx - 1], subjectMatte[idx + w] - subjectMatte[idx - w]) * 6.5, 0, 1);
    }
  }
  const contourBand = new Float32Array(total);
  fastBoxBlur(rawContour, tmp1, tmp2, w, h, 10);
  fastBoxBlur(tmp1, contourBand, tmp2, w, h, 10);

  // 2. Fisica de ondas de fluido multi-gota (hasta 5 puntos concentricos)
  const drops = dropOrigins.length > 0 ? dropOrigins.slice(0, 5) : [{ x: 0.5, y: 0.42, phaseOffset: 0 }];
  const dropCount = drops.length;
  const invSqrtDrops = 1 / Math.sqrt(dropCount);
  const rawH = new Float32Array(total);
  const scaleInv = 100 / Math.max(25, scale);
  const smoothNorm = clamp(smoothness / 20, 0, 1);
  const freqScale = scaleInv * (1.12 - smoothNorm * 0.24);
  const harmonic = 0.2 - smoothNorm * 0.1;
  const aspect = w / h;
  const phaseT = timeSeconds * 1.65;
  const swellFreq = 1.35 * Math.sqrt(scaleInv);
  const damping = dropCount === 1 ? 0.55 : 1.35 + (dropCount - 1) * 0.22;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const wx = (smoothNoise2D(u * swellFreq + 1.9, v * swellFreq + 0.6) * 2 - 1) * 0.24 * waveFlow;
      const wy = (smoothNoise2D(u * swellFreq + 7.4, v * swellFreq - 3.8) * 2 - 1) * 0.24 * waveFlow;

      let hVal = 0;
      if (texture === 'pond-drops' || (texture === 'water-ripples' && dropCount > 1)) {
        const drift = texture === 'pond-drops' ? 0.24 : 0.42;
        const kWave = (texture === 'pond-drops' ? 118.0 : 114.0) * freqScale;
        let sumH = 0;
        for (let k = 0; k < dropCount; k++) {
          const dxk = (u - drops[k].x) * aspect + wx * drift;
          const dyk = v - drops[k].y + wy * drift;
          const r = Math.sqrt(dxk * dxk + dyk * dyk + 0.000256);
          const atten = 1 / Math.sqrt(1 + r * damping);
          const centerSmooth = r / (r + 0.014);
          const ph = drops[k].phaseOffset ?? 0;
          const p1 = r * kWave - phaseT + ph;
          const p2 = 2 * r * kWave - 2.34 * phaseT + ph * 2;
          sumH += atten * centerSmooth * (Math.sin(p1) + harmonic * Math.sin(p2));
        }
        hVal = sumH * invSqrtDrops;
      } else {
        const dx0 = (u - drops[0].x) * aspect, dy0 = v - drops[0].y;
        const arc = Math.hypot(dx0 + 0.46 * aspect + wx, dy0 + 0.2 + wy);
        const bend = Math.sin(u * 3.4 * Math.sqrt(scaleInv) + wy * 3.5) * 1.45 * waveFlow;
        const p1 = arc * 116.0 * freqScale + bend - phaseT;
        hVal = Math.sin(p1) + harmonic * Math.sin(2 * p1 - 0.34 * phaseT);
      }
      rawH[y * w + x] = hVal;
    }
  }

  const smoothH = new Float32Array(total);
  const blurRad = Math.max(1, Math.round(smoothNorm * 2.5));
  if (smoothness > 2) {
    fastBoxBlur(rawH, tmp1, tmp2, w, h, blurRad);
    fastBoxBlur(tmp1, smoothH, tmp2, w, h, blurRad);
  } else {
    smoothH.set(rawH);
  }

  const gradX = new Float32Array(total), gradY = new Float32Array(total);
  let sumSq = 0;
  for (let y = 0; y < h; y++) {
    const ym = y > 0 ? y - 1 : 0, yp = y + 1 < h ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0, xp = x + 1 < w ? x + 1 : w - 1;
      const idx = y * w + x;
      const gx = (smoothH[y * w + xp] - smoothH[y * w + xm]) * 0.5;
      const gy = (smoothH[yp * w + x] - smoothH[ym * w + x]) * 0.5;
      gradX[idx] = gx; gradY[idx] = gy;
      sumSq += gx * gx + gy * gy;
    }
  }

  const invNorm = 1 / (Math.max(0.0001, Math.sqrt(sumSq / total)) * 1.45);
  const sign = invert ? -1 : 1;
  const maxContourDispPx = (distortion / 20) * (w * 0.044) * sign;
  const interiorRatio = clamp(1.0 - preservation * 0.76, 0.16, 1.0);
  const chroma = dispersion * 0.14;
  const sheenStrength = waterSheen * 0.22 * Math.min(1.2, distortion / 16);
  const effectAlpha = 1 - clamp(transparency, 0, 1);

  const outImg = wCtx.createImageData(w, h);
  const out = outImg.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const nx = Math.tanh(gradX[idx] * invNorm);
      const ny = Math.tanh(gradY[idx] * invNorm);
      const dispScale = maxContourDispPx * (interiorRatio + (1.0 - interiorRatio) * clamp(contourBand[idx] * 2.2, 0, 1));
      const dx = nx * dispScale, dy = ny * dispScale;

      let r = sampleBilinearRGB(rgba, w, h, x + dx * (1 + chroma), y + dy * (1 + chroma), 0);
      let g = sampleBilinearRGB(rgba, w, h, x + dx, y + dy, 1);
      let b = sampleBilinearRGB(rgba, w, h, x + dx * (1 - chroma), y + dy * (1 - chroma), 2);

      const matte = subjectMatte[idx];
      if (sheenStrength > 0.003 && matte > 0.01) {
        const slopeLight = (nx * 0.65 - ny * 0.76) * sign;
        const gain = 1.0 + slopeLight * sheenStrength * matte;
        const hi = Math.max(0, slopeLight - 0.35) * 18.0 * waterSheen * matte;
        r = clamp(r * gain + hi, 0, 255);
        g = clamp(g * gain + hi, 0, 255);
        b = clamp(b * gain + hi, 0, 255);
      }

      const p = idx * 4;
      if (effectAlpha < 0.999) {
        r = rgba[p] * (1 - effectAlpha) + r * effectAlpha;
        g = rgba[p + 1] * (1 - effectAlpha) + g * effectAlpha;
        b = rgba[p + 2] * (1 - effectAlpha) + b * effectAlpha;
      }
      out[p] = r; out[p + 1] = g; out[p + 2] = b; out[p + 3] = 255;
    }
  }

  wCtx.putImageData(outImg, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(work, 0, 0, outW, outH);

  if (brushMask && brushMask.length > 0 && brushTransparency > 0.005) {
    const clearCanvas = buildFluidClearCanvas(source, outW, outH);
    drawMaskedClearOver(ctx, outW, outH, clearCanvas, brushMask, maskSize, brushTransparency);
  }
}

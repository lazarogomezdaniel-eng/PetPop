export interface ScanlineRefractionOptions {
  /** Cantidad de líneas horizontales (recomendado: 110 - 150) */
  lineCount?: number;
  /** Amplitud de la onda topográfica de fondo en px (recomendado: 10 - 18) */
  waveAmplitude?: number;
  /** Altura del relieve vertical 3D guiado por la luz de la foto en px (recomendado: 18 - 28) */
  reliefHeight?: number;
  /** Frecuencia de las ondas a lo ancho (recomendado: 4.5 - 7.0) */
  waveFrequency?: number;
  /** Desplazamiento cromático coral/violeta en px (recomendado: 5 - 10) */
  chromaticShift?: number;
  /** Intensidad de los reflejos iridiscentes en los contornos/relieves (0 - 1.5) */
  reflectionIntensity?: number;
  /** Cantidad de arrastre líquido horizontal en zonas brillantes (0 - 1) */
  smearAmount?: number;
  /** Contraste y grosor luminoso de las líneas (0.5 - 2.0) */
  lineGlow?: number;
  /** Mezcla con el color real de la foto original (0 = paleta iridiscente pura, 1 = color foto) */
  colorMix?: number;
  /** Fondo base violeta profundo */
  bgColor?: string;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function getCoverRect(srcW: number, srcH: number, dstW: number, dstH: number) {
  const imgRatio = srcW / srcH;
  const dstRatio = dstW / dstH;
  let sx = 0, sy = 0, sw = srcW, sh = srcH;
  if (imgRatio > dstRatio) {
    sw = srcH * dstRatio;
    sx = (srcW - sw) * 0.5;
  } else {
    sh = srcW / dstRatio;
    sy = (srcH - sh) * 0.5;
  }
  return { sx, sy, sw, sh };
}

/**
 * Paleta espectral iridiscente:
 * Sombras -> violeta profundo / índigo
 * Medios/luces -> cian menta luminoso
 * Pendientes/reflejos Sobel -> destellos coral-salmón y violeta eléctrico
 */
function sampleIridescentColor(
  l: number,
  gx: number,
  gy: number,
  chromaDelta: number,
  reflectionIntensity: number,
  origR: number,
  origG: number,
  origB: number,
  colorMix: number
): [number, number, number] {
  let r: number, g: number, b: number;

  if (l < 0.24) {
    const t = l / 0.24;
    r = lerp(0.20, 0.34, t);
    g = lerp(0.06, 0.13, t);
    b = lerp(0.36, 0.58, t);
  } else if (l < 0.52) {
    const t = (l - 0.24) / 0.28;
    r = lerp(0.34, 0.18, t);
    g = lerp(0.13, 0.66, t);
    b = lerp(0.58, 0.70, t);
  } else if (l < 0.82) {
    const t = (l - 0.52) / 0.30;
    r = lerp(0.18, 0.36, t);
    g = lerp(0.66, 0.94, t);
    b = lerp(0.70, 0.82, t);
  } else {
    const t = (l - 0.82) / 0.18;
    r = lerp(0.36, 0.86, t);
    g = lerp(0.94, 0.99, t);
    b = lerp(0.82, 0.96, t);
  }

  // Reflejos iridiscentes direccionales (thin-film) según la pendiente Sobel de la foto
  const slope = Math.hypot(gx, gy);
  const specMask = clamp01((slope * 3.1 + Math.abs(chromaDelta) * 1.4) * reflectionIntensity);
  if (specMask > 0.02) {
    const warm = clamp01(0.5 + (-gy * 2.2 + gx * 1.6 + chromaDelta * 2.4) * 0.65);
    const cool = 1 - warm;
    const blend = clamp01(specMask * (0.28 + l * 0.62));
    r = lerp(r, warm * 1.0 + cool * 0.52, blend);
    g = lerp(g, warm * 0.44 + cool * 0.22, blend);
    b = lerp(b, warm * 0.48 + cool * 1.0, blend);
  }

  if (colorMix > 0.001) {
    r = lerp(r, clamp01(origR * 1.15), colorMix);
    g = lerp(g, clamp01(origG * 1.15), colorMix);
    b = lerp(b, clamp01(origB * 1.15), colorMix);
  }

  return [clamp01(r), clamp01(g), clamp01(b)];
}

/**
 * Aplica la transformación de líneas moduladas + reflejos iridiscentes
 * directamente sobre cualquier foto original.
 */
export function renderScanlineRefractionEffect(
  source: HTMLImageElement | HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  options: ScanlineRefractionOptions = {},
  timeSeconds = 0
): void {
  const {
    lineCount = 126,
    waveAmplitude = 13,
    reliefHeight = 22,
    waveFrequency = 5.5,
    chromaticShift = 7,
    reflectionIntensity = 1.0,
    smearAmount = 0.48,
    lineGlow = 1.25,
    colorMix = 0.14,
    bgColor = '#0B0316',
  } = options;

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  if (!srcW || !srcH) return;

  const { width, height } = targetCanvas;

  // 1. Muestrear foto original en buffer de análisis y calcular luminancia + normales Sobel
  const fw = 240;
  const fh = Math.max(80, Math.round(fw * (height / width)));
  const off = document.createElement('canvas');
  off.width = fw;
  off.height = fh;
  const oCtx = off.getContext('2d', { willReadFrequently: true });
  if (!oCtx) return;

  const crop = getCoverRect(srcW, srcH, fw, fh);
  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';
  oCtx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, fw, fh);

  const px = oCtx.getImageData(0, 0, fw, fh).data;
  const total = fw * fh;
  const rgb = new Float32Array(total * 3);
  const luma = new Float32Array(total);
  const smoothLuma = new Float32Array(total);
  const gradX = new Float32Array(total);
  const gradY = new Float32Array(total);

  let minL = 1, maxL = 0;
  for (let i = 0; i < total; i++) {
    const r = px[i * 4] / 255;
    const g = px[i * 4 + 1] / 255;
    const b = px[i * 4 + 2] / 255;
    rgb[i * 3] = r;
    rgb[i * 3 + 1] = g;
    rgb[i * 3 + 2] = b;
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    luma[i] = l;
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
  }
  const span = Math.max(0.25, maxL - minL);
  for (let i = 0; i < total; i++) {
    luma[i] = clamp01((luma[i] - minL) / span);
  }

  // Suavizado separable para relieve limpio y gradientes Sobel sin ruido
  const tmp = new Float32Array(total);
  for (let y = 0; y < fh; y++) {
    const row = y * fw;
    for (let x = 0; x < fw; x++) {
      tmp[row + x] = (
        luma[row + Math.max(0, x - 2)] +
        2 * luma[row + Math.max(0, x - 1)] +
        3 * luma[row + x] +
        2 * luma[row + Math.min(fw - 1, x + 1)] +
        luma[row + Math.min(fw - 1, x + 2)]
      ) / 9;
    }
  }
  for (let y = 0; y < fh; y++) {
    const y0 = Math.max(0, y - 2) * fw;
    const y1 = Math.max(0, y - 1) * fw;
    const y2 = y * fw;
    const y3 = Math.min(fh - 1, y + 1) * fw;
    const y4 = Math.min(fh - 1, y + 2) * fw;
    for (let x = 0; x < fw; x++) {
      smoothLuma[y2 + x] = (tmp[y0 + x] + 2 * tmp[y1 + x] + 3 * tmp[y2 + x] + 2 * tmp[y3 + x] + tmp[y4 + x]) / 9;
    }
  }
  for (let y = 1; y < fh - 1; y++) {
    for (let x = 1; x < fw - 1; x++) {
      const i = y * fw + x;
      gradX[i] = (
        -smoothLuma[i - fw - 1] + smoothLuma[i - fw + 1]
        - 2 * smoothLuma[i - 1] + 2 * smoothLuma[i + 1]
        - smoothLuma[i + fw - 1] + smoothLuma[i + fw + 1]
      ) * 0.5;
      gradY[i] = (
        -smoothLuma[i - fw - 1] - 2 * smoothLuma[i - fw] - smoothLuma[i - fw + 1]
        + smoothLuma[i + fw - 1] + 2 * smoothLuma[i + fw] + smoothLuma[i + fw + 1]
      ) * 0.5;
    }
  }

  const sampleIdx = (u: number, v: number) =>
    Math.min(fh - 1, Math.max(0, Math.round(v * (fh - 1)))) * fw +
    Math.min(fw - 1, Math.max(0, Math.round(u * (fw - 1))));

  // 2. Fondo base violeta nocturno
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, width, height);

  const phase = timeSeconds * 0.55;
  const shiftU = chromaticShift / Math.max(1, width);

  // 3. Capa inferior de reflejos líquidos horizontales y halo cromático (screen)
  if (smearAmount > 0.02 || reflectionIntensity > 0.05) {
    const gw = 160;
    const gh = Math.max(60, Math.round(gw * (height / width)));
    const glow = document.createElement('canvas');
    glow.width = gw;
    glow.height = gh;
    const gCtx = glow.getContext('2d');
    if (gCtx) {
      const gImg = gCtx.createImageData(gw, gh);
      const gd = gImg.data;
      const smearSpan = 0.015 + smearAmount * 0.075;

      for (let y = 0; y < gh; y++) {
        const v = (y + 0.5) / gh;
        const streakScale = smearSpan * (0.55 + 0.9 * (Math.sin(v * 38 + phase * 1.4) * 0.5 + 0.5));
        for (let x = 0; x < gw; x++) {
          const u = (x + 0.5) / gw;
          const idxC = sampleIdx(u, v);
          const lSmeared =
            luma[idxC] * 0.42 +
            (luma[sampleIdx(u - streakScale, v)] + luma[sampleIdx(u + streakScale, v)]) * 0.21 +
            (luma[sampleIdx(u - streakScale * 2.1, v)] + luma[sampleIdx(u + streakScale * 2.1, v)]) * 0.08;

          const lR = luma[sampleIdx(u - shiftU * 2.2 - streakScale * 0.5, v)];
          const lB = luma[sampleIdx(u + shiftU * 2.2 + streakScale * 0.5, v)];

          const [cr, cg, cb] = sampleIridescentColor(
            clamp01(Math.pow(lSmeared, 1.05) * lineGlow * 0.85),
            gradX[idxC] * 1.3,
            gradY[idxC] * 1.3,
            lR - lB,
            reflectionIntensity * 1.15,
            rgb[idxC * 3],
            rgb[idxC * 3 + 1],
            rgb[idxC * 3 + 2],
            colorMix
          );

          const strength = clamp01(
            (Math.pow(lSmeared, 1.35) * 0.72 + Math.hypot(gradX[idxC], gradY[idxC]) * 1.1) *
            (0.28 + smearAmount * 0.52)
          );
          const p = (y * gw + x) * 4;
          gd[p] = Math.round(cr * strength * 255);
          gd[p + 1] = Math.round(cg * strength * 255);
          gd[p + 2] = Math.round(cb * strength * 255);
          gd[p + 3] = 255;
        }
      }
      gCtx.putImageData(gImg, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.72;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(glow, 0, 0, width, height);
      ctx.restore();
    }
  }

  // 4. Líneas horizontales moduladas con ondas topográficas, relieve 3D y eco cromático
  const safeLines = Math.max(40, Math.round(lineCount));
  const segCount = Math.min(200, Math.max(100, Math.round(width / 4.5)));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let line = 0; line < safeLines; line++) {
    const v = (line + 0.5) / safeLines;
    const baseY = v * height;
    let prevX = 0, prevY = baseY;

    for (let s = 0; s <= segCount; s++) {
      const u = s / segCount;
      const x = u * width;

      const wave =
        Math.sin(u * waveFrequency * Math.PI * 2 + Math.sin(v * 7.5 + phase * 0.6) * 1.55 + v * 4.2) * 0.68 +
        Math.cos(u * waveFrequency * 1.85 * Math.PI - v * 6.4 + phase * 0.45) * 0.32;

      const su = clamp01(u + smearAmount * 0.022 * wave * (0.4 + 0.6 * Math.sin(v * 24 + phase)));
      const idx = sampleIdx(su, v);
      const smL = smoothLuma[idx];
      const shapedL = clamp01(Math.pow(luma[idx], 1 / Math.max(0.4, lineGlow)));
      const y = baseY + wave * waveAmplitude * (1 - smL * 0.52) - smL * reliefHeight;

      if (s > 0) {
        const chromaDelta =
          luma[sampleIdx(clamp01(su - shiftU), v)] - luma[sampleIdx(clamp01(su + shiftU), v)];
        const [r, g, b] = sampleIridescentColor(
          shapedL,
          gradX[idx],
          gradY[idx],
          chromaDelta,
          reflectionIntensity,
          rgb[idx * 3],
          rgb[idx * 3 + 1],
          rgb[idx * 3 + 2],
          colorMix
        );

        const alpha = clamp01(0.32 + shapedL * 0.68 + Math.hypot(gradX[idx], gradY[idx]) * 0.45);
        const lw = Math.max(0.65, (height / safeLines) * (0.16 + Math.pow(shapedL, 1.15) * 0.42));

        // Eco cromático coral y violeta en crestas luminosas
        if (chromaticShift > 1.5 && (shapedL > 0.34 || Math.abs(chromaDelta) > 0.08)) {
          const eco = chromaticShift * 0.65;
          ctx.lineWidth = Math.max(0.7, lw * 0.85);
          ctx.strokeStyle = `rgba(255,92,118,${(alpha * 0.38).toFixed(2)})`;
          ctx.beginPath(); ctx.moveTo(prevX + eco, prevY - 0.6); ctx.lineTo(x + eco, y - 0.6); ctx.stroke();

          ctx.strokeStyle = `rgba(124,58,237,${(alpha * 0.42).toFixed(2)})`;
          ctx.beginPath(); ctx.moveTo(prevX - eco, prevY + 0.6); ctx.lineTo(x - eco, y + 0.6); ctx.stroke();
        }

        ctx.strokeStyle = `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${alpha.toFixed(2)})`;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      prevX = x;
      prevY = y;
    }
  }
}

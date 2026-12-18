export type ScanlineColorPaletteId =
  | 'iridescent'
  | 'true-photo'
  | 'cyber-neon'
  | 'solar-gold'
  | 'arctic-aurora'
  | 'silver-mono';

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
  /** Paleta de tratamiento cromático ('iridescent' por defecto = motor original 100% intacto) */
  colorPalette?: ScanlineColorPaletteId;
  /** Rotación de matiz espectral en grados (-180 .. 180, defecto 0) */
  hueShift?: number;
  /** Saturación espectral (0 .. 2, defecto 1) */
  colorSaturation?: number;
  /** Contraste lumínico del color (0.5 .. 1.6, defecto 1) */
  colorContrast?: number;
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

function applyRgbHueSatContrast(
  r: number,
  g: number,
  b: number,
  hueDeg: number,
  saturation: number,
  contrast: number
): [number, number, number] {
  let or = r;
  let og = g;
  let ob = b;

  if (Math.abs(hueDeg) >= 0.5) {
    const rad = (hueDeg * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const y = 0.299 * or + 0.587 * og + 0.114 * ob;
    const i = 0.5959 * or - 0.2746 * og - 0.3213 * ob;
    const q = 0.2115 * or - 0.5227 * og + 0.3112 * ob;
    const ni = i * cosA - q * sinA;
    const nq = i * sinA + q * cosA;
    or = y + 0.956 * ni + 0.619 * nq;
    og = y - 0.272 * ni - 0.647 * nq;
    ob = y - 1.106 * ni + 1.703 * nq;
  }

  if (Math.abs(saturation - 1) >= 0.01) {
    const lum = 0.299 * or + 0.587 * og + 0.114 * ob;
    or = lum + (or - lum) * saturation;
    og = lum + (og - lum) * saturation;
    ob = lum + (ob - lum) * saturation;
  }

  if (Math.abs(contrast - 1) >= 0.01) {
    or = (or - 0.5) * contrast + 0.5;
    og = (og - 0.5) * contrast + 0.5;
    ob = (ob - 0.5) * contrast + 0.5;
  }

  return [clamp01(or), clamp01(og), clamp01(ob)];
}

function sampleScanlinePaletteColor(
  palette: ScanlineColorPaletteId,
  l: number,
  gx: number,
  gy: number,
  chromaDelta: number,
  reflectionIntensity: number,
  origR: number,
  origG: number,
  origB: number,
  colorMix: number,
  hueShift: number,
  colorSaturation: number,
  colorContrast: number
): [number, number, number] {
  const isNeutralGrade =
    Math.abs(hueShift) < 0.5 &&
    Math.abs(colorSaturation - 1) < 0.01 &&
    Math.abs(colorContrast - 1) < 0.01;

  // 100% bit-exact original engine path when default 'iridescent' + neutral sliders!
  if (palette === 'iridescent') {
    const [ir, ig, ib] = sampleIridescentColor(
      l,
      gx,
      gy,
      chromaDelta,
      reflectionIntensity,
      origR,
      origG,
      origB,
      colorMix
    );
    return isNeutralGrade
      ? [ir, ig, ib]
      : applyRgbHueSatContrast(ir, ig, ib, hueShift, colorSaturation, colorContrast);
  }

  let r: number;
  let g: number;
  let b: number;
  let specWarm: [number, number, number] = [1.0, 0.44, 0.48];
  let specCool: [number, number, number] = [0.52, 0.22, 1.0];

  if (palette === 'true-photo') {
    const lift = 0.16 + l * 1.02;
    r = clamp01(origR * lift);
    g = clamp01(origG * lift);
    b = clamp01(origB * lift);
    specWarm = [1.0, 0.88, 0.72];
    specCool = [0.72, 0.9, 1.0];
  } else if (palette === 'cyber-neon') {
    if (l < 0.26) {
      const t = l / 0.26;
      r = lerp(0.05, 0.42, t);
      g = lerp(0.06, 0.08, t);
      b = lerp(0.24, 0.62, t);
    } else if (l < 0.56) {
      const t = (l - 0.26) / 0.3;
      r = lerp(0.42, 0.96, t);
      g = lerp(0.08, 0.16, t);
      b = lerp(0.62, 0.64, t);
    } else if (l < 0.84) {
      const t = (l - 0.56) / 0.28;
      r = lerp(0.96, 0.06, t);
      g = lerp(0.16, 0.96, t);
      b = lerp(0.64, 0.88, t);
    } else {
      const t = (l - 0.84) / 0.16;
      r = lerp(0.06, 0.92, t);
      g = lerp(0.96, 1.0, t);
      b = lerp(0.88, 0.98, t);
    }
    specWarm = [1.0, 0.18, 0.68];
    specCool = [0.0, 0.98, 0.92];
  } else if (palette === 'solar-gold') {
    if (l < 0.26) {
      const t = l / 0.26;
      r = lerp(0.16, 0.48, t);
      g = lerp(0.04, 0.12, t);
      b = lerp(0.08, 0.12, t);
    } else if (l < 0.58) {
      const t = (l - 0.26) / 0.32;
      r = lerp(0.48, 0.92, t);
      g = lerp(0.12, 0.44, t);
      b = lerp(0.12, 0.12, t);
    } else if (l < 0.84) {
      const t = (l - 0.58) / 0.26;
      r = lerp(0.92, 0.99, t);
      g = lerp(0.44, 0.8, t);
      b = lerp(0.12, 0.3, t);
    } else {
      const t = (l - 0.84) / 0.16;
      r = lerp(0.99, 1.0, t);
      g = lerp(0.8, 0.97, t);
      b = lerp(0.3, 0.82, t);
    }
    specWarm = [1.0, 0.86, 0.36];
    specCool = [0.96, 0.28, 0.24];
  } else if (palette === 'arctic-aurora') {
    if (l < 0.26) {
      const t = l / 0.26;
      r = lerp(0.03, 0.06, t);
      g = lerp(0.1, 0.34, t);
      b = lerp(0.2, 0.42, t);
    } else if (l < 0.58) {
      const t = (l - 0.26) / 0.32;
      r = lerp(0.06, 0.08, t);
      g = lerp(0.34, 0.78, t);
      b = lerp(0.42, 0.58, t);
    } else if (l < 0.84) {
      const t = (l - 0.58) / 0.26;
      r = lerp(0.08, 0.48, t);
      g = lerp(0.78, 0.98, t);
      b = lerp(0.58, 0.9, t);
    } else {
      const t = (l - 0.84) / 0.16;
      r = lerp(0.48, 0.92, t);
      g = lerp(0.98, 1.0, t);
      b = lerp(0.9, 0.99, t);
    }
    specWarm = [0.42, 1.0, 0.76];
    specCool = [0.58, 0.38, 1.0];
  } else {
    // silver-mono
    const v = clamp01(Math.pow(l, 0.96));
    r = lerp(0.08, 0.96, v);
    g = lerp(0.09, 0.97, v);
    b = lerp(0.11, 0.99, v);
    specWarm = [0.98, 0.96, 0.92];
    specCool = [0.76, 0.82, 0.94];
  }

  const slope = Math.hypot(gx, gy);
  const specMask = clamp01((slope * 3.1 + Math.abs(chromaDelta) * 1.4) * reflectionIntensity);
  if (specMask > 0.02 && palette !== 'true-photo') {
    const warm = clamp01(0.5 + (-gy * 2.2 + gx * 1.6 + chromaDelta * 2.4) * 0.65);
    const cool = 1 - warm;
    const blend = clamp01(specMask * (0.26 + l * 0.58));
    r = lerp(r, warm * specWarm[0] + cool * specCool[0], blend);
    g = lerp(g, warm * specWarm[1] + cool * specCool[1], blend);
    b = lerp(b, warm * specWarm[2] + cool * specCool[2], blend);
  }

  if (colorMix > 0.001 && palette !== 'true-photo') {
    r = lerp(r, clamp01(origR * 1.15), colorMix);
    g = lerp(g, clamp01(origG * 1.15), colorMix);
    b = lerp(b, clamp01(origB * 1.15), colorMix);
  }

  return isNeutralGrade
    ? [clamp01(r), clamp01(g), clamp01(b)]
    : applyRgbHueSatContrast(r, g, b, hueShift, colorSaturation, colorContrast);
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
    colorPalette = 'iridescent',
    hueShift = 0,
    colorSaturation = 1,
    colorContrast = 1,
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

          const [cr, cg, cb] = sampleScanlinePaletteColor(
            colorPalette,
            clamp01(Math.pow(lSmeared, 1.05) * lineGlow * 0.85),
            gradX[idxC] * 1.3,
            gradY[idxC] * 1.3,
            lR - lB,
            reflectionIntensity * 1.15,
            rgb[idxC * 3],
            rgb[idxC * 3 + 1],
            rgb[idxC * 3 + 2],
            colorMix,
            hueShift,
            colorSaturation,
            colorContrast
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
        const [r, g, b] = sampleScanlinePaletteColor(
          colorPalette,
          shapedL,
          gradX[idx],
          gradY[idx],
          chromaDelta,
          reflectionIntensity,
          rgb[idx * 3],
          rgb[idx * 3 + 1],
          rgb[idx * 3 + 2],
          colorMix,
          hueShift,
          colorSaturation,
          colorContrast
        );

        const alpha = clamp01(0.32 + shapedL * 0.68 + Math.hypot(gradX[idx], gradY[idx]) * 0.45);
        const lw = Math.max(0.65, (height / safeLines) * (0.16 + Math.pow(shapedL, 1.15) * 0.42));

        // Eco cromático en crestas luminosas (100% coral/violeta original por defecto, armonizado en nuevas paletas)
        if (chromaticShift > 1.5 && (shapedL > 0.34 || Math.abs(chromaDelta) > 0.08)) {
          const eco = chromaticShift * 0.65;
          ctx.lineWidth = Math.max(0.7, lw * 0.85);
          if (
            colorPalette === 'iridescent' &&
            Math.abs(hueShift) < 0.5 &&
            Math.abs(colorSaturation - 1) < 0.01 &&
            Math.abs(colorContrast - 1) < 0.01
          ) {
            ctx.strokeStyle = `rgba(255,92,118,${(alpha * 0.38).toFixed(2)})`;
            ctx.beginPath(); ctx.moveTo(prevX + eco, prevY - 0.6); ctx.lineTo(x + eco, y - 0.6); ctx.stroke();

            ctx.strokeStyle = `rgba(124,58,237,${(alpha * 0.42).toFixed(2)})`;
            ctx.beginPath(); ctx.moveTo(prevX - eco, prevY + 0.6); ctx.lineTo(x - eco, y + 0.6); ctx.stroke();
          } else {
            const rawE1: [number, number, number] =
              colorPalette === 'solar-gold'
                ? [1.0, 0.76, 0.22]
                : colorPalette === 'cyber-neon'
                  ? [1.0, 0.14, 0.62]
                  : colorPalette === 'arctic-aurora'
                    ? [0.24, 1.0, 0.74]
                    : colorPalette === 'silver-mono'
                      ? [0.92, 0.94, 0.98]
                      : colorPalette === 'true-photo'
                        ? [clamp01(r * 1.12), clamp01(g * 0.92), clamp01(b * 0.88)]
                        : [1.0, 0.36, 0.46];
            const rawE2: [number, number, number] =
              colorPalette === 'solar-gold'
                ? [0.9, 0.22, 0.16]
                : colorPalette === 'cyber-neon'
                  ? [0.0, 0.94, 0.96]
                  : colorPalette === 'arctic-aurora'
                    ? [0.52, 0.32, 1.0]
                    : colorPalette === 'silver-mono'
                      ? [0.58, 0.64, 0.76]
                      : colorPalette === 'true-photo'
                        ? [clamp01(r * 0.85), clamp01(g * 0.96), clamp01(b * 1.12)]
                        : [0.486, 0.227, 0.929];
            const [e1r, e1g, e1b] = applyRgbHueSatContrast(
              rawE1[0],
              rawE1[1],
              rawE1[2],
              hueShift,
              colorSaturation,
              colorContrast
            );
            const [e2r, e2g, e2b] = applyRgbHueSatContrast(
              rawE2[0],
              rawE2[1],
              rawE2[2],
              hueShift,
              colorSaturation,
              colorContrast
            );
            ctx.strokeStyle = `rgba(${Math.round(e1r * 255)},${Math.round(e1g * 255)},${Math.round(e1b * 255)},${(alpha * 0.38).toFixed(2)})`;
            ctx.beginPath(); ctx.moveTo(prevX + eco, prevY - 0.6); ctx.lineTo(x + eco, y - 0.6); ctx.stroke();

            ctx.strokeStyle = `rgba(${Math.round(e2r * 255)},${Math.round(e2g * 255)},${Math.round(e2b * 255)},${(alpha * 0.42).toFixed(2)})`;
            ctx.beginPath(); ctx.moveTo(prevX - eco, prevY + 0.6); ctx.lineTo(x - eco, y + 0.6); ctx.stroke();
          }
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

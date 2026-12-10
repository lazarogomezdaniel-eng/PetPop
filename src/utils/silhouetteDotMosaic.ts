export type SilhouetteMode = 'preserve' | 'emphasis' | 'cutout';

export interface SilhouetteDotMosaicOptions {
  /** Columnas de círculos a lo ancho (recomendado: 40-48) */
  cols?: number;
  /** Radio mínimo en sombras como proporción de cellSize (0.20 - 0.50) */
  minRadius?: number;
  /** Radio máximo en luces como proporción de cellSize (0.25 - 0.50) */
  maxRadius?: number;
  /** Saturación de color (recomendado: 1.25) */
  saturation?: number;
  /** Contraste (recomendado: 1.12) */
  contrast?: number;
  /** Sombreado radial sutil tipo LED/cuenta en cada círculo (0 - 0.45) */
  shading?: number;
  /** Umbral de distancia perceptual al fondo para detectar la silueta (0.08 - 0.40) */
  silhouetteThreshold?: number;
  /** Atenuación del fondo fuera de la silueta (0 - 0.95) */
  backgroundDim?: number;
  /** Nitidez de brillos y contornos dentro de la silueta (0 - 1) */
  edgeSharpness?: number;
  /** preserve: imagen completa nítida | emphasis: resalta silueta | cutout: solo silueta */
  silhouetteMode?: SilhouetteMode;
  /** Color de fondo entre los círculos */
  bgColor?: string;
  /** Bokeh óptico aplicado directamente sobre los propios puntos: difumina bordes y enciende las luces (0 = intacto, 0..1) */
  dotBokehAmount?: number;
  /** Intensidad del resplandor e incandescencia en los puntos luminosos (0..1, defecto: 0.72) */
  dotBokehGlow?: number;
  /** Intensidad opcional de halos ópticos Bokeh de ambiente (0 = desactivado intacto, 0..1) */
  bokehAmount?: number;
  /** Escala de los halos ópticos Bokeh respecto a la celda (0.7 - 2.4, defecto: 1.35) */
  bokehSize?: number;
  /** Máscara externa opcional (blanco/opaco = sujeto, negro/transparente = fondo) para fondos complejos */
  externalMask?: HTMLCanvasElement | HTMLImageElement | null;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function colorDistance(
  r1: number, g1: number, b1: number,
  r2: number, g2: number, b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const rm = (r1 + r2) * 0.5;
  return Math.sqrt(((2 + rm) * dr * dr + 4 * dg * dg + (3 - rm) * db * db) / 9);
}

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

function createBeadShadingTile(cellSize: number, shading: number): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  const px = Math.max(4, Math.ceil(cellSize));
  tile.width = px;
  tile.height = px;
  const ctx = tile.getContext('2d');
  if (!ctx) return tile;

  const half = px / 2;
  const edge = Math.round(255 * clamp01(1 - shading));
  const mid = Math.round(255 - (255 - edge) * 0.25);
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgb(255,255,255)');
  grad.addColorStop(0.55, `rgb(${mid},${mid},${mid})`);
  grad.addColorStop(1, `rgb(${edge},${edge},${edge})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, px, px);
  return tile;
}

/**
 * Renderiza una imagen original como mosaico de puntos circulares
 * manteniendo nítida la silueta del sujeto.
 */
export function renderSilhouetteDotMosaic(
  source: HTMLImageElement | HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  options: SilhouetteDotMosaicOptions = {}
): void {
  const {
    cols = 42,
    minRadius = 0.45,
    maxRadius = 0.49,
    saturation = 1.25,
    contrast = 1.12,
    shading = 0.18,
    silhouetteThreshold = 0.19,
    backgroundDim = 0.22,
    edgeSharpness = 0.45,
    silhouetteMode = 'preserve',
    bgColor = '#000000',
    dotBokehAmount = 0,
    dotBokehGlow = 0.72,
    bokehAmount = 0,
    bokehSize = 1.35,
    externalMask = null,
  } = options;

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  if (!srcW || !srcH) return;

  const { width, height } = targetCanvas;
  const safeCols = Math.max(8, Math.round(cols));
  const cellSize = width / safeCols;
  const rows = Math.ceil(height / cellSize);

  // 1. Sobremuestreo 4x4 por celda para detectar contornos sin difuminar la silueta
  const SUB = 4;
  const subW = safeCols * SUB;
  const subH = rows * SUB;
  const off = document.createElement('canvas');
  off.width = subW;
  off.height = subH;
  const oCtx = off.getContext('2d', { willReadFrequently: true });
  if (!oCtx) return;

  const crop = getCoverRect(srcW, srcH, safeCols, rows);
  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';
  oCtx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, subW, subH);
  const data = oCtx.getImageData(0, 0, subW, subH).data;

  // 2. Calcular mapa de silueta (máscara externa > canal alfa > distancia al fondo + flood-fill)
  const subFg = new Float32Array(subW * subH);

  if (externalMask) {
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = subW;
    maskCanvas.height = subH;
    const mCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (mCtx) {
      const mW = externalMask instanceof HTMLImageElement ? externalMask.naturalWidth : externalMask.width;
      const mH = externalMask instanceof HTMLImageElement ? externalMask.naturalHeight : externalMask.height;
      const mCrop = getCoverRect(mW, mH, safeCols, rows);
      mCtx.drawImage(externalMask, mCrop.sx, mCrop.sy, mCrop.sw, mCrop.sh, 0, 0, subW, subH);
      const mData = mCtx.getImageData(0, 0, subW, subH).data;
      for (let p = 0; p < subW * subH; p++) {
        const lum = (mData[p * 4] + mData[p * 4 + 1] + mData[p * 4 + 2]) / 765;
        const alpha = mData[p * 4 + 3] / 255;
        subFg[p] = smoothstep(0.2, 0.7, lum * alpha);
      }
    }
  } else {
    let transparentCount = 0;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] < 240) transparentCount++;
    }
    const hasAlpha = transparentCount > (subW * subH) / 64;

    if (hasAlpha) {
      for (let p = 0; p < subW * subH; p++) {
        subFg[p] = smoothstep(0.15, 0.7, data[p * 4 + 3] / 255);
      }
    } else {
      // Estimar color de fondo degradado desde bordes superior, izquierdo y derecho
      const topR = new Float32Array(subW), topG = new Float32Array(subW), topB = new Float32Array(subW);
      const leftR = new Float32Array(subH), leftG = new Float32Array(subH), leftB = new Float32Array(subH);
      const rightR = new Float32Array(subH), rightG = new Float32Array(subH), rightB = new Float32Array(subH);

      for (let x = 0; x < subW; x++) {
        const i0 = x * 4, i1 = (subW + x) * 4;
        topR[x] = (data[i0] + data[i1]) / 510;
        topG[x] = (data[i0 + 1] + data[i1 + 1]) / 510;
        topB[x] = (data[i0 + 2] + data[i1 + 2]) / 510;
      }
      for (let y = 0; y < subH; y++) {
        const l0 = (y * subW) * 4, l1 = (y * subW + 1) * 4;
        leftR[y] = (data[l0] + data[l1]) / 510;
        leftG[y] = (data[l0 + 1] + data[l1 + 1]) / 510;
        leftB[y] = (data[l0 + 2] + data[l1 + 2]) / 510;

        const r0 = (y * subW + subW - 1) * 4, r1 = (y * subW + subW - 2) * 4;
        rightR[y] = (data[r0] + data[r1]) / 510;
        rightG[y] = (data[r0 + 1] + data[r1 + 1]) / 510;
        rightB[y] = (data[r0 + 2] + data[r1 + 2]) / 510;
      }

      for (let y = 0; y < subH; y++) {
        const fy = y / Math.max(1, subH - 1);
        for (let x = 0; x < subW; x++) {
          const fx = x / Math.max(1, subW - 1);
          const tw = (1 - fy) * 0.45;
          const bgR = (leftR[y] * (1 - fx) + rightR[y] * fx) * (1 - tw) + topR[x] * tw;
          const bgG = (leftG[y] * (1 - fx) + rightG[y] * fx) * (1 - tw) + topG[x] * tw;
          const bgB = (leftB[y] * (1 - fx) + rightB[y] * fx) * (1 - tw) + topB[x] * tw;
          const p = y * subW + x;
          const i = p * 4;
          const d = colorDistance(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, bgR, bgG, bgB);
          subFg[p] = smoothstep(silhouetteThreshold - 0.06, silhouetteThreshold + 0.06, d);
        }
      }

      // Flood-fill desde los bordes para evitar perforar zonas interiores de la silueta
      const totalCells = safeCols * rows;
      const cellBg = new Uint8Array(totalCells);
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < safeCols; col++) {
          let sum = 0;
          for (let sy = 0; sy < SUB; sy++) {
            for (let sx = 0; sx < SUB; sx++) {
              sum += subFg[(row * SUB + sy) * subW + (col * SUB + sx)];
            }
          }
          cellBg[row * safeCols + col] = sum / (SUB * SUB) < 0.42 ? 1 : 0;
        }
      }

      const connectedBg = new Uint8Array(totalCells);
      const queue = new Int32Array(totalCells);
      let head = 0, tail = 0;
      const seed = (idx: number) => {
        if (cellBg[idx] === 1 && connectedBg[idx] === 0) {
          connectedBg[idx] = 1;
          queue[tail++] = idx;
        }
      };
      for (let c = 0; c < safeCols; c++) seed(c);
      for (let r = 0; r < rows; r++) {
        seed(r * safeCols);
        seed(r * safeCols + safeCols - 1);
      }
      while (head < tail) {
        const cur = queue[head++];
        const r = Math.floor(cur / safeCols);
        const c = cur - r * safeCols;
        if (c > 0) seed(cur - 1);
        if (c < safeCols - 1) seed(cur + 1);
        if (r > 0) seed(cur - safeCols);
        if (r < rows - 1) seed(cur + safeCols);
      }
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < safeCols; col++) {
          const idx = row * safeCols + col;
          if (cellBg[idx] === 1 && connectedBg[idx] === 0) {
            for (let sy = 0; sy < SUB; sy++) {
              for (let sx = 0; sx < SUB; sx++) {
                subFg[(row * SUB + sy) * subW + (col * SUB + sx)] = 1;
              }
            }
          }
        }
      }
    }
  }

  // 3. Renderizar matriz ortogonal de puntos (nítidos al 0%, o puntos Bokeh difuminados y brillantes si dotBokehAmount > 0)
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, width, height);

  const dBokeh = clamp01(dotBokehAmount);
  const dGlow = clamp01(dotBokehGlow);
  const useDotBokeh = dBokeh > 0.005;

  const dotLightBlooms: {
    cx: number;
    cy: number;
    diffRad: number;
    r: number;
    g: number;
    b: number;
    outLuma: number;
    lightPower: number;
    highSpec: number;
  }[] = [];

  for (let row = 0; row < rows; row++) {
    const cy = (row + 0.5) * cellSize;
    for (let col = 0; col < safeCols; col++) {
      let fgSum = 0, fgCount = 0, bgCount = 0;
      let fgR = 0, fgG = 0, fgB = 0, bgR = 0, bgG = 0, bgB = 0;
      let peakScore = -1, peakR = 0, peakG = 0, peakB = 0;
      let maxSubLum = 0;

      for (let sy = 0; sy < SUB; sy++) {
        for (let sx = 0; sx < SUB; sx++) {
          const p = (row * SUB + sy) * subW + (col * SUB + sx);
          const i = p * 4;
          const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
          const subL = 0.299 * r + 0.587 * g + 0.114 * b;
          if (subL > maxSubLum) maxSubLum = subL;
          const fg = subFg[p];
          fgSum += fg;
          if (fg >= 0.5) {
            fgCount++; fgR += r; fgG += g; fgB += b;
            const sc = (Math.max(r, g, b) - Math.min(r, g, b)) * 0.7 + subL * 0.55;
            if (sc > peakScore) { peakScore = sc; peakR = r; peakG = g; peakB = b; }
          } else {
            bgCount++; bgR += r; bgG += g; bgB += b;
          }
        }
      }

      const cov = fgSum / (SUB * SUB);
      const sil = smoothstep(0.32, 0.62, cov);
      if (silhouetteMode === 'cutout' && sil < 0.35) continue;

      const inSilhouette = cov >= 0.48 && fgCount > 0;
      let r = inSilhouette ? fgR / fgCount : bgR / Math.max(1, bgCount);
      let g = inSilhouette ? fgG / fgCount : bgG / Math.max(1, bgCount);
      let b = inSilhouette ? fgB / fgCount : bgB / Math.max(1, bgCount);

      if (inSilhouette && peakScore > 0.35 && edgeSharpness > 0) {
        const k = edgeSharpness * 0.38;
        r = r * (1 - k) + peakR * k;
        g = g * (1 - k) + peakG * k;
        b = b * (1 - k) + peakB * k;
      }

      const rawLuma = 0.299 * r + 0.587 * g + 0.114 * b;
      const localSat = silhouetteMode === 'emphasis'
        ? saturation * (0.45 + 0.55 * sil)
        : saturation * (0.85 + 0.15 * sil);
      r = clamp01((rawLuma + (r - rawLuma) * localSat - 0.5) * contrast + 0.5);
      g = clamp01((rawLuma + (g - rawLuma) * localSat - 0.5) * contrast + 0.5);
      b = clamp01((rawLuma + (b - rawLuma) * localSat - 0.5) * contrast + 0.5);

      const bgFactor = silhouetteMode === 'cutout'
        ? sil
        : silhouetteMode === 'emphasis'
          ? (1 - backgroundDim * 0.92) + sil * (backgroundDim * 0.92)
          : (1 - backgroundDim * 0.55) + sil * (backgroundDim * 0.55);
      r *= bgFactor; g *= bgFactor; b *= bgFactor;

      const outLuma = 0.299 * r + 0.587 * g + 0.114 * b;
      let normRad = minRadius + (maxRadius - minRadius) * outLuma;
      if (silhouetteMode === 'emphasis') normRad *= 1 - (1 - sil) * backgroundDim * 0.32;
      if (silhouetteMode === 'cutout') normRad *= smoothstep(0.32, 0.72, sil);

      const cx = (col + 0.5) * cellSize;
      const baseRad = Math.max(0.5, cellSize * normRad);

      if (!useDotBokeh) {
        ctx.fillStyle = `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, baseRad, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Óptica Bokeh f/1.4 sobre el propio punto:
        // - Los puntos oscuros/medios mantienen su identidad circular con borde difuminado sedoso (sin emplastar la rejilla).
        // - Los puntos de luz (altas luces, brillos de ojos, pelaje iluminado) se expanden y brillan como luces Bokeh reales.
        const effPeak = Math.max(outLuma, maxSubLum * bgFactor * (inSilhouette ? 0.96 : 0.75));
        const lightPower = smoothstep(0.40, 0.90, effPeak);
        const highSpec = smoothstep(0.60, 0.95, effPeak);

        const expand = 0.11 + lightPower * (0.26 + dGlow * 0.44);
        const diffRad = Math.max(0.75, baseRad * (1 + dBokeh * expand));
        const dotShade = shading * dBokeh;

        // Contraste rico: sombras profundas aterciopeladas y núcleo luminoso en puntos claros
        const coreLift = dBokeh * lightPower * (0.14 + dGlow * 0.28);
        const satBoost = 1 + dBokeh * (0.12 + 0.22 * lightPower);

        const baseVr = clamp01(outLuma + (r - outLuma) * satBoost);
        const baseVg = clamp01(outLuma + (g - outLuma) * satBoost);
        const baseVb = clamp01(outLuma + (b - outLuma) * satBoost);

        const cR = Math.min(255, Math.round((baseVr + (1 - baseVr) * coreLift) * 255));
        const cG = Math.min(255, Math.round((baseVg + (1 - baseVg) * coreLift * 0.97) * 255));
        const cB = Math.min(255, Math.round((baseVb + (1 - baseVb) * coreLift * 0.91) * 255));

        // Sutil anillo óptico de lente Bokeh (aberración esférica suave antes del difuminado exterior)
        const rimBoost = 1 + dBokeh * (0.05 + 0.14 * lightPower);
        const rR = Math.min(255, Math.round(baseVr * (1 - dotShade * 0.22) * rimBoost * 255));
        const rG = Math.min(255, Math.round(baseVg * (1 - dotShade * 0.22) * rimBoost * 255));
        const rB = Math.min(255, Math.round(baseVb * (1 - dotShade * 0.22) * rimBoost * 255));

        const eR = Math.round(baseVr * (1 - dotShade * 0.45) * 255);
        const eG = Math.round(baseVg * (1 - dotShade * 0.45) * 255);
        const eB = Math.round(baseVb * (1 - dotShade * 0.45) * 255);

        const innerCore = clamp01(0.86 - dBokeh * 0.44);
        const bokehRim = clamp01(innerCore + (1 - innerCore) * 0.34);
        const softShoulder = clamp01(innerCore + (1 - innerCore) * 0.68);

        const aCore = (1 - dBokeh * 0.04).toFixed(3);
        const aRim = (0.95 - dBokeh * (0.14 - 0.08 * lightPower)).toFixed(3);
        const aShoulder = (0.58 - dBokeh * 0.24).toFixed(3);

        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, diffRad);
        grad.addColorStop(0, `rgba(${cR},${cG},${cB},${aCore})`);
        grad.addColorStop(innerCore, `rgba(${eR},${eG},${eB},${(0.92 - dBokeh * 0.12).toFixed(3)})`);
        grad.addColorStop(bokehRim, `rgba(${rR},${rG},${rB},${aRim})`);
        grad.addColorStop(softShoulder, `rgba(${eR},${eG},${eB},${aShoulder})`);
        grad.addColorStop(1, `rgba(${eR},${eG},${eB},0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, diffRad, 0, Math.PI * 2);
        ctx.fill();

        if (lightPower > 0.04 && dGlow > 0.01) {
          dotLightBlooms.push({
            cx,
            cy,
            diffRad,
            r: baseVr,
            g: baseVg,
            b: baseVb,
            outLuma,
            lightPower,
            highSpec,
          });
        }
      }
    }
  }

  // 4. Sombreado radial sutil tipo cuenta/LED (se atenúa suavemente cuando el punto pasa a óptica Bokeh difuminada)
  const effectiveTileShading = shading * (1 - dBokeh);
  if (effectiveTileShading > 0.005) {
    const tile = createBeadShadingTile(cellSize, effectiveTileShading);
    const pattern = ctx.createPattern(tile, 'repeat');
    if (pattern) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      pattern.setTransform(new DOMMatrix().scale(cellSize / tile.width, cellSize / tile.height));
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  }

  // 4B. Resplandor fotográfico e incandescencia Bokeh centrado exactamente sobre los propios puntos de luz
  if (useDotBokeh && dotLightBlooms.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    for (let k = 0; k < dotLightBlooms.length; k++) {
      const pt = dotLightBlooms[k];
      const glowEnergy = clamp01(
        dBokeh * dGlow * (0.30 * pt.lightPower + 0.78 * Math.pow(pt.lightPower, 1.45))
      );
      if (glowEnergy < 0.015) continue;

      const chromaBoost = 1.35;
      const vr = clamp01(pt.outLuma + (pt.r - pt.outLuma) * chromaBoost);
      const vg = clamp01(pt.outLuma + (pt.g - pt.outLuma) * chromaBoost);
      const vb = clamp01(pt.outLuma + (pt.b - pt.outLuma) * chromaBoost);

      const gR = Math.round(vr * 255);
      const gG = Math.round(vg * 255);
      const gB = Math.round(vb * 255);

      // Corazón incandescente cálido-cristalino en los puntos más brillantes (como luces desenfocadas en fotografía)
      const incMix = 0.46 + 0.46 * pt.highSpec;
      const hR = Math.min(255, Math.round(gR * (1 - incMix) + 255 * incMix));
      const hG = Math.min(255, Math.round(gG * (1 - incMix) + 251 * incMix));
      const hB = Math.min(255, Math.round(gB * (1 - incMix) + 238 * incMix));

      const auraRad = pt.diffRad * (1.22 + dGlow * (0.62 + 0.55 * pt.highSpec));
      const rimPos = clamp01(pt.diffRad / auraRad * 0.78);

      const auraGrad = ctx.createRadialGradient(pt.cx, pt.cy, 0, pt.cx, pt.cy, auraRad);
      auraGrad.addColorStop(
        0,
        `rgba(${hR},${hG},${hB},${(glowEnergy * (0.68 + 0.30 * pt.highSpec)).toFixed(3)})`
      );
      auraGrad.addColorStop(
        rimPos * 0.55,
        `rgba(${gR},${gG},${gB},${(glowEnergy * 0.42).toFixed(3)})`
      );
      auraGrad.addColorStop(
        rimPos,
        `rgba(${hR},${hG},${hB},${(glowEnergy * (0.34 + 0.16 * pt.highSpec)).toFixed(3)})`
      );
      auraGrad.addColorStop(
        clamp01(rimPos + (1 - rimPos) * 0.45),
        `rgba(${gR},${gG},${gB},${(glowEnergy * 0.14).toFixed(3)})`
      );
      auraGrad.addColorStop(1, `rgba(${gR},${gG},${gB},0)`);

      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(pt.cx, pt.cy, auraRad, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // 5. Efecto Óptico Bokeh (100% aditivo y opcional: 0% = salida original intacta al píxel)
  if (bokehAmount > 0.005) {
    const bAmt = clamp01(bokehAmount);
    const bScale = Math.max(0.6, Math.min(2.6, bokehSize));
    const cellHash = (r: number, c: number, salt: number): number => {
      let h = Math.imul(r * 131 + c * 313 + salt * 977 + 17, 0x9e3779b1) >>> 0;
      h ^= h >>> 16;
      h = Math.imul(h, 0x85ebca6b) >>> 0;
      h ^= h >>> 13;
      return (h >>> 0) / 4294967296;
    };

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < safeCols; col++) {
        let fgSum = 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let maxLum = 0;
        for (let sy = 0; sy < SUB; sy++) {
          for (let sx = 0; sx < SUB; sx++) {
            const p = (row * SUB + sy) * subW + (col * SUB + sx);
            const i = p * 4;
            const pr = data[i] / 255;
            const pg = data[i + 1] / 255;
            const pb = data[i + 2] / 255;
            fgSum += subFg[p];
            sumR += pr;
            sumG += pg;
            sumB += pb;
            const pl = 0.299 * pr + 0.587 * pg + 0.114 * pb;
            if (pl > maxLum) maxLum = pl;
          }
        }

        const invSub = 1 / (SUB * SUB);
        const cov = fgSum * invSub;
        const sil = smoothstep(0.32, 0.62, cov);
        if (silhouetteMode === 'cutout' && sil < 0.22) continue;

        let cr = sumR * invSub;
        let cg = sumG * invSub;
        let cb = sumB * invSub;
        const avgLum = 0.299 * cr + 0.587 * cg + 0.114 * cb;

        const chroma = Math.max(cr, cg, cb) - Math.min(cr, cg, cb);
        const isInteriorSubject = sil > 0.68;

        // Dentro del retrato mantenemos nítida la cara/mirada y solo emitimos micro-brillos selectivos;
        // en contornos y fondo desplegamos halos Bokeh definidos con matices prismáticos sin velar a blanco.
        const emitProb = isInteriorSubject
          ? (maxLum > 0.62 ? 0.055 + chroma * 0.1 : 0.015)
          : 0.11 + maxLum * 0.14 + chroma * 0.12;
        if (cellHash(row, col, 1) > emitProb) continue;

        // Matices cromáticos ricos de óptica luminosa (ámbar dorado, rosa coral, cian zafiro)
        const nuancePick = cellHash(row, col, 2);
        let tintR = 1.0;
        let tintG = 0.94;
        let tintB = 0.78;
        if (nuancePick < 0.34) {
          // Matiz ámbar-dorado cálido
          tintR = 1.18;
          tintG = 0.96;
          tintB = 0.68;
        } else if (nuancePick < 0.67) {
          // Matiz rosa-coral / magenta suave
          tintR = 1.16;
          tintG = 0.82;
          tintB = 1.06;
        } else {
          // Matiz aguamarina / cian cristalino
          tintR = 0.78;
          tintG = 1.1;
          tintB = 1.2;
        }

        const boostedR = avgLum + (cr - avgLum) * Math.max(1.35, saturation * 1.25);
        const boostedG = avgLum + (cg - avgLum) * Math.max(1.35, saturation * 1.25);
        const boostedB = avgLum + (cb - avgLum) * Math.max(1.35, saturation * 1.25);

        cr = clamp01(boostedR * 0.58 * tintR + 0.34 * (tintR * 0.82));
        cg = clamp01(boostedG * 0.58 * tintG + 0.34 * (tintG * 0.82));
        cb = clamp01(boostedB * 0.58 * tintB + 0.34 * (tintB * 0.82));

        const jx = (cellHash(row, col, 3) - 0.5) * 0.92;
        const jy = (cellHash(row, col, 4) - 0.5) * 0.92;
        const bx = (col + 0.5 + jx) * cellSize;
        const by = (row + 0.5 + jy) * cellSize;

        const depthExpand = isInteriorSubject ? 0.82 : 1.05 + (1 - sil) * 0.55;
        const sizeRoll = Math.pow(cellHash(row, col, 5), 1.35);
        const orbRad = Math.max(3, cellSize * bScale * (0.85 + sizeRoll * 1.55) * depthExpand);

        const subjectAtten = isInteriorSubject ? 0.55 : 0.95;
        const energy = clamp01((0.36 + maxLum * 0.48 + chroma * 0.24) * bAmt * subjectAtten);
        if (energy < 0.03) continue;

        const R = Math.round(cr * 255);
        const G = Math.round(cg * 255);
        const B = Math.round(cb * 255);
        const rimR = Math.min(255, R + 34);
        const rimG = Math.min(255, G + 30);
        const rimB = Math.min(255, B + 34);

        // Disco Bokeh de lente real: interior ultra-translúcido (no lava la foto) + anillo exterior nítido
        const grad = ctx.createRadialGradient(bx, by, orbRad * 0.08, bx, by, orbRad);
        grad.addColorStop(0, `rgba(${R},${G},${B},${(energy * 0.1).toFixed(3)})`);
        grad.addColorStop(0.72, `rgba(${R},${G},${B},${(energy * 0.08).toFixed(3)})`);
        grad.addColorStop(0.89, `rgba(${rimR},${rimG},${rimB},${(energy * 0.54).toFixed(3)})`);
        grad.addColorStop(0.96, `rgba(${rimR},${rimG},${rimB},${(energy * 0.24).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${rimR},${rimG},${rimB},0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(bx, by, orbRad, 0, Math.PI * 2);
        ctx.fill();

        // Brillo joya puntual en reflejos altos
        if (maxLum > 0.64 && cellHash(row, col, 6) < 0.45) {
          const glintR = Math.max(1.5, orbRad * 0.22);
          const glintGrad = ctx.createRadialGradient(bx, by, 0, bx, by, glintR);
          glintGrad.addColorStop(0, `rgba(255,250,235,${(energy * 0.62).toFixed(3)})`);
          glintGrad.addColorStop(1, 'rgba(255,250,235,0)');
          ctx.fillStyle = glintGrad;
          ctx.beginPath();
          ctx.arc(bx, by, glintR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();
  }
}

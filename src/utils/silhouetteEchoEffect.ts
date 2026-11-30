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

/**
 * Extrae una silueta limpia del sujeto principal mediante flood-fill geodésico desde los bordes
 * con barrera de gradiente + cierre morfológico + selección del componente principal centrado.
 * Evita agujeros internos (p. ej. pelaje blanco sobre fondo claro) y recorta objetos laterales.
 */
function extractSubjectMask(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  silhouetteThreshold: number
): Float32Array {
  const total = w * h;
  const rawMask = new Float32Array(total);

  // 1. Calcular mapa de bordes locales (gradiente de color) para frenar fugas hacia el sujeto
  const grad = new Float32Array(total);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const p = row + x;
      const l = (p - 1) * 4;
      const r = (p + 1) * 4;
      const u = (p - w) * 4;
      const d = (p + w) * 4;
      const gx = colorDistance(
        data[l] / 255,
        data[l + 1] / 255,
        data[l + 2] / 255,
        data[r] / 255,
        data[r + 1] / 255,
        data[r + 2] / 255
      );
      const gy = colorDistance(
        data[u] / 255,
        data[u + 1] / 255,
        data[u + 2] / 255,
        data[d] / 255,
        data[d + 1] / 255,
        data[d + 2] / 255
      );
      grad[p] = Math.hypot(gx, gy);
    }
  }

  // 2. Estimar color dominante del fondo en el perímetro superior/lateral (mediana robusta)
  const borderPixels: { p: number; r: number; g: number; b: number; l: number }[] = [];
  for (let x = 0; x < w; x += 2) {
    const idx = x * 4;
    const r = data[idx] / 255, g = data[idx + 1] / 255, b = data[idx + 2] / 255;
    borderPixels.push({ p: x, r, g, b, l: 0.299 * r + 0.587 * g + 0.114 * b });
  }
  const sideSampleH = Math.round(h * 0.65);
  for (let y = 2; y < sideSampleH; y += 2) {
    for (const x of [0, w - 1]) {
      const p = y * w + x;
      const idx = p * 4;
      const r = data[idx] / 255, g = data[idx + 1] / 255, b = data[idx + 2] / 255;
      borderPixels.push({ p, r, g, b, l: 0.299 * r + 0.587 * g + 0.114 * b });
    }
  }
  borderPixels.sort((a, b) => a.l - b.l);
  const med = borderPixels[Math.floor(borderPixels.length * 0.5)] ?? { r: 0.5, g: 0.5, b: 0.5 };
  const domBgR = med.r;
  const domBgG = med.g;
  const domBgB = med.b;

  // Flood-fill de fondo desde los bordes exteriores SIN deriva de color (seed fijo)
  const bgVisited = new Uint8Array(total);
  const seedR = new Float32Array(total);
  const seedG = new Float32Array(total);
  const seedB = new Float32Array(total);
  const q = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const borderAcceptDist = Math.max(0.16, silhouetteThreshold * 1.45);
  const enqueueBorder = (p: number) => {
    if (bgVisited[p]) return;
    const idx = p * 4;
    const r = data[idx] / 255;
    const g = data[idx + 1] / 255;
    const b = data[idx + 2] / 255;
    // Solo sembrar píxeles de borde compatibles con el fondo (evita sembrar pelaje que toque el borde)
    if (colorDistance(r, g, b, domBgR, domBgG, domBgB) > borderAcceptDist) return;
    bgVisited[p] = 1;
    seedR[p] = r;
    seedG[p] = g;
    seedB[p] = b;
    q[tail++] = p;
  };

  for (let x = 0; x < w; x++) enqueueBorder(x);
  const sideMaxY = Math.round(h * 0.85);
  for (let y = 0; y < sideMaxY; y++) {
    enqueueBorder(y * w);
    enqueueBorder(y * w + (w - 1));
  }

  // Si casi ningún borde coincidió (fondo muy heterogéneo), sembrar las 2 esquinas superiores
  if (tail < 10) {
    for (const p of [0, w - 1]) {
      if (!bgVisited[p]) {
        const idx = p * 4;
        bgVisited[p] = 1;
        seedR[p] = data[idx] / 255;
        seedG[p] = data[idx + 1] / 255;
        seedB[p] = data[idx + 2] / 255;
        q[tail++] = p;
      }
    }
  }

  const maxSeedDist = Math.max(0.06, silhouetteThreshold * 1.05);
  const maxDomDist = Math.max(0.12, silhouetteThreshold * 1.35);
  const maxStepDist = Math.max(0.04, silhouetteThreshold * 0.48);
  const maxGradBarrier = Math.max(0.09, silhouetteThreshold * 0.85);

  while (head < tail) {
    const cur = q[head++];
    const cy = Math.floor(cur / w);
    const cx = cur - cy * w;
    const cIdx = cur * 4;
    const cr = data[cIdx] / 255;
    const cg = data[cIdx + 1] / 255;
    const cb = data[cIdx + 2] / 255;
    const sr = seedR[cur];
    const sg = seedG[cur];
    const sb = seedB[cur];

    // Protección del núcleo central (rostro/cuerpo de la mascota)
    const nx = (cx / w - 0.5) * 2;
    const ny = (cy / h - 0.52) * 2;
    const centerDist = Math.hypot(nx * 1.1, ny * 0.9);
    const centerFactor = centerDist < 0.58 ? 0.55 : 1.0;

    const tryNeighbor = (nxt: number) => {
      if (bgVisited[nxt]) return;
      if (grad[nxt] > maxGradBarrier * centerFactor) return;
      const nIdx = nxt * 4;
      const nr = data[nIdx] / 255;
      const ng = data[nIdx + 1] / 255;
      const nb = data[nIdx + 2] / 255;

      if (colorDistance(nr, ng, nb, sr, sg, sb) > maxSeedDist * centerFactor) return;
      if (colorDistance(nr, ng, nb, domBgR, domBgG, domBgB) > maxDomDist) return;
      if (colorDistance(nr, ng, nb, cr, cg, cb) > maxStepDist * centerFactor) return;

      bgVisited[nxt] = 1;
      // Mantener fijo el color semilla original del borde (cero deriva hacia el sujeto)
      seedR[nxt] = sr;
      seedG[nxt] = sg;
      seedB[nxt] = sb;
      q[tail++] = nxt;
    };

    if (cx > 0) tryNeighbor(cur - 1);
    if (cx < w - 1) tryNeighbor(cur + 1);
    if (cy > 0) tryNeighbor(cur - w);
    if (cy < h - 1) tryNeighbor(cur + w);
  }

  // 3. Construir máscara binaria inicial del sujeto (todo lo no visitado como fondo)
  const fgBin = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    fgBin[i] = bgVisited[i] ? 0 : 1;
  }

  // 4. Quedarse solo con el componente conectado principal más cercano al centro
  //    (elimina columnas, muebles o esquinas aisladas en el fondo)
  const compId = new Int32Array(total);
  let bestComp = 0;
  let bestScore = -1;
  let nextComp = 1;

  for (let i = 0; i < total; i++) {
    if (!fgBin[i] || compId[i] !== 0) continue;
    const cid = nextComp++;
    let cHead = 0;
    let cTail = 0;
    compId[i] = cid;
    q[cTail++] = i;
    let area = 0;
    let centerHits = 0;

    while (cHead < cTail) {
      const cur = q[cHead++];
      area++;
      const cy = Math.floor(cur / w);
      const cx = cur - cy * w;
      if (cx > w * 0.25 && cx < w * 0.75 && cy > h * 0.2 && cy < h * 0.85) {
        centerHits++;
      }
      if (cx > 0 && fgBin[cur - 1] && !compId[cur - 1]) {
        compId[cur - 1] = cid;
        q[cTail++] = cur - 1;
      }
      if (cx < w - 1 && fgBin[cur + 1] && !compId[cur + 1]) {
        compId[cur + 1] = cid;
        q[cTail++] = cur + 1;
      }
      if (cy > 0 && fgBin[cur - w] && !compId[cur - w]) {
        compId[cur - w] = cid;
        q[cTail++] = cur - w;
      }
      if (cy < h - 1 && fgBin[cur + w] && !compId[cur + w]) {
        compId[cur + w] = cid;
        q[cTail++] = cur + w;
      }
    }

    const score = centerHits * 3 + area;
    if (score > bestScore) {
      bestScore = score;
      bestComp = cid;
    }
  }

  const mainFg = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    mainFg[i] = compId[i] === bestComp ? 1 : 0;
  }

  // 5. Rellenar cualquier agujero interno dentro del sujeto principal (flood-fill desde bordes sobre !mainFg)
  const extBg = new Uint8Array(total);
  head = 0;
  tail = 0;
  const seedExt = (p: number) => {
    if (!mainFg[p] && !extBg[p]) {
      extBg[p] = 1;
      q[tail++] = p;
    }
  };
  for (let x = 0; x < w; x++) {
    seedExt(x);
    seedExt((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    seedExt(y * w);
    seedExt(y * w + (w - 1));
  }
  while (head < tail) {
    const cur = q[head++];
    const cy = Math.floor(cur / w);
    const cx = cur - cy * w;
    if (cx > 0) seedExt(cur - 1);
    if (cx < w - 1) seedExt(cur + 1);
    if (cy > 0) seedExt(cur - w);
    if (cy < h - 1) seedExt(cur + w);
  }

  for (let i = 0; i < total; i++) {
    rawMask[i] = extBg[i] ? 0 : 1;
  }

  return rawMask;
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
  let rawMask: Float32Array = new Float32Array(total);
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
      rawMask = extractSubjectMask(data, w, h, silhouetteThreshold);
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
        0.34,
        0.66,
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

    // Base estilizada de la silueta frontal (duotono legible cuando photoBlend < 1)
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

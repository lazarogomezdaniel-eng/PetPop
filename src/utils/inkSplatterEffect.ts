// High-Key Ink Wash, Calligraphic Brush & Expressive Splatter Engine

export type InkMediumId = 'sumi-ink' | 'crimson-ink' | 'color-wash';
export type InkSplatterStyleId = 'whip' | 'burst' | 'drips';

export interface InkSplatterConfig {
  medium: InkMediumId;
  inkBleed: number;
  inkContrast: number;
  splatterStyle: InkSplatterStyleId;
  splatterDensity: number;
  splatterSize: number;
  splatterSpread: number;
  splatterAngle: number;
  splatterOpacity: number;
  splatterPrimaryColor: string;
  splatterSecondaryColor: string;
  splatterColorMix: number;
  splatterUsePhotoColor: boolean;
  strokeEnergy: number;
  impastoFlecks: number;
  paperGrain: number;
  seed: number;
  focalOrigin: { x: number; y: number };
}

export const INK_SPLATTER_CONFIG: InkSplatterConfig = {
  medium: 'sumi-ink',
  inkBleed: 2.5,
  inkContrast: 1.24,
  splatterStyle: 'whip',
  splatterDensity: 0.78,
  splatterSize: 1,
  splatterSpread: 1,
  splatterAngle: -32,
  splatterOpacity: 0.9,
  splatterPrimaryColor: '#121316',
  splatterSecondaryColor: '#C81E28',
  splatterColorMix: 0.16,
  splatterUsePhotoColor: false,
  strokeEnergy: 0.72,
  impastoFlecks: 0.5,
  paperGrain: 0.54,
  seed: 19,
  focalOrigin: { x: 0.660, y: 0.560 },
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function createRng(seed: number): () => number {
  let state = (Math.floor(seed * 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawCometDroplet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  tailLen: number,
  angle: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.arc(0, 0, radius, -Math.PI * 0.5, Math.PI * 0.5, false);
  ctx.quadraticCurveTo(-tailLen * 0.45, radius * 0.75, -tailLen, 0);
  ctx.quadraticCurveTo(-tailLen * 0.45, -radius * 0.75, 0, -radius);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Draws an organic multi-lobed ink impact pool with irregular radial spines
 * and satellite micro-droplets, mimicking wet ink hitting textured cotton paper.
 */
function drawInkImpactPool(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rng: () => number,
  withSpines = true
): void {
  const lobes = 10 + Math.floor(rng() * 6);
  ctx.beginPath();
  for (let i = 0; i <= lobes; i++) {
    const a = (i / lobes) * Math.PI * 2;
    const spike = withSpines && rng() < 0.28 ? 1.35 + rng() * 0.95 : 0.68 + rng() * 0.52;
    const r = radius * spike;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      const prevA = ((i - 0.5) / lobes) * Math.PI * 2;
      const midR = radius * (0.65 + rng() * 0.42);
      ctx.quadraticCurveTo(x + Math.cos(prevA) * midR, y + Math.sin(prevA) * midR, px, py);
    }
  }
  ctx.closePath();
  ctx.fill();

  // Radial micro-spines shooting off impact edge
  if (withSpines && radius > 2.2) {
    const spines = 2 + Math.floor(rng() * 4);
    for (let s = 0; s < spines; s++) {
      const sa = rng() * Math.PI * 2;
      const dist = radius * (1.1 + rng() * 1.4);
      const sx = x + Math.cos(sa) * dist;
      const sy = y + Math.sin(sa) * dist;
      const sr = Math.max(0.45, radius * (0.14 + rng() * 0.2));
      drawCometDroplet(ctx, sx, sy, sr, sr * (2.6 + rng() * 3.8), sa);
    }
  }
}

/**
 * Draws a tapered calligraphic whip-flick stroke that narrows to a razor tip.
 */
function drawTaperedFlick(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  baseWidth: number
): void {
  const steps = 10;
  const leftPts: Array<[number, number]> = [];
  const rightPts: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const px = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
    const py = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
    const tx = 2 * mt * (cx - x0) + 2 * t * (x1 - cx);
    const ty = 2 * mt * (cy - y0) + 2 * t * (y1 - cy);
    const len = Math.max(1e-4, Math.hypot(tx, ty));
    const nx = -ty / len;
    const ny = tx / len;
    // Taper from baseWidth -> sharp tip
    const w = baseWidth * Math.pow(1 - t, 1.35) * (0.4 + 0.6 * Math.sin(t * Math.PI * 0.85 + 0.25));
    leftPts.push([px + nx * w, py + ny * w]);
    rightPts.push([px - nx * w, py - ny * w]);
  }
  ctx.beginPath();
  ctx.moveTo(leftPts[0][0], leftPts[0][1]);
  for (let i = 1; i < leftPts.length; i++) ctx.lineTo(leftPts[i][0], leftPts[i][1]);
  for (let i = rightPts.length - 1; i >= 0; i--) ctx.lineTo(rightPts[i][0], rightPts[i][1]);
  ctx.closePath();
  ctx.fill();
}

function samplePhotoColor(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  nx: number,
  ny: number
): string {
  const px = clamp(Math.round(nx * (w - 1)), 0, w - 1);
  const py = clamp(Math.round(ny * (h - 1)), 0, h - 1);
  const idx = (py * w + px) * 4;
  const r = clamp(Math.round((data[idx] - 128) * 1.22 + 116), 10, 245);
  const g = clamp(Math.round((data[idx + 1] - 128) * 1.22 + 116), 10, 245);
  const b = clamp(Math.round((data[idx + 2] - 128) * 1.22 + 116), 10, 245);
  return `rgb(${r}, ${g}, ${b})`;
}

export function renderInkSplatterEffect(
  canvas: HTMLCanvasElement,
  sourceImage: HTMLImageElement,
  config: InkSplatterConfig = INK_SPLATTER_CONFIG
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || !sourceImage.complete || sourceImage.naturalWidth === 0) return;

  const width = canvas.width;
  const height = canvas.height;
  const imgAspect = sourceImage.naturalWidth / sourceImage.naturalHeight;
  const dstAspect = width / height;
  let sx = 0, sy = 0, sw = sourceImage.naturalWidth, sh = sourceImage.naturalHeight;
  if (imgAspect > dstAspect) {
    sw = sh * dstAspect;
    sx = (sourceImage.naturalWidth - sw) * 0.5;
  } else {
    sh = sw / dstAspect;
    sy = (sourceImage.naturalHeight - sh) * 0.5;
  }

  const workW = Math.min(840, width);
  const workH = Math.max(1, Math.round(workW / dstAspect));

  const sharpCanvas = document.createElement('canvas');
  sharpCanvas.width = workW;
  sharpCanvas.height = workH;
  const sCtx = sharpCanvas.getContext('2d', { willReadFrequently: true });
  if (!sCtx) return;
  sCtx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, workW, workH);
  const sharpData = sCtx.getImageData(0, 0, workW, workH).data;

  const bleedCanvas = document.createElement('canvas');
  bleedCanvas.width = workW;
  bleedCanvas.height = workH;
  const bCtx = bleedCanvas.getContext('2d', { willReadFrequently: true });
  if (!bCtx) return;

  bCtx.save();
  if (config.inkBleed > 0.15) {
    bCtx.filter = `blur(${(config.inkBleed * (workW / width) * 1.35).toFixed(2)}px)`;
  }
  bCtx.drawImage(sharpCanvas, 0, 0);
  bCtx.restore();
  bCtx.save();
  bCtx.globalAlpha = 0.62;
  bCtx.drawImage(sharpCanvas, 0, 0);
  bCtx.restore();

  const imgData = bCtx.getImageData(0, 0, workW, workH);
  const d = imgData.data;

  const lumaBuf = new Float32Array(workW * workH);
  for (let i = 0, p = 0; i < lumaBuf.length; i++, p += 4) {
    lumaBuf[i] = (0.299 * sharpData[p] + 0.587 * sharpData[p + 1] + 0.114 * sharpData[p + 2]) / 255;
  }

  const edgeMag = new Float32Array(workW * workH);
  const edgeAng = new Float32Array(workW * workH);
  const strokeAnchorPts: Array<{ x: number; y: number; ang: number; mag: number }> = [];

  for (let y = 1; y < workH - 1; y++) {
    const row = y * workW;
    for (let x = 1; x < workW - 1; x++) {
      const idx = row + x;
      const gx =
        -lumaBuf[idx - workW - 1] + lumaBuf[idx - workW + 1] -
        2 * lumaBuf[idx - 1] + 2 * lumaBuf[idx + 1] -
        lumaBuf[idx + workW - 1] + lumaBuf[idx + workW + 1];
      const gy =
        -lumaBuf[idx - workW - 1] - 2 * lumaBuf[idx - workW] - lumaBuf[idx - workW + 1] +
        lumaBuf[idx + workW - 1] + 2 * lumaBuf[idx + workW] + lumaBuf[idx + workW + 1];
      const mag = Math.min(1, Math.hypot(gx, gy) * 1.38);
      edgeMag[idx] = mag;
      edgeAng[idx] = Math.atan2(gx, -gy);
      if (mag > 0.24 && (x % 7 === 0) && (y % 7 === 0)) {
        strokeAnchorPts.push({ x: x / workW, y: y / workH, ang: edgeAng[idx], mag });
      }
    }
  }

  const paper =
    config.medium === 'crimson-ink'
      ? [232, 224, 214]
      : config.medium === 'color-wash'
        ? [238, 235, 228]
        : [218, 219, 213];

  const inkDark =
    config.medium === 'crimson-ink'
      ? [22, 16, 18]
      : [16, 17, 20];

  const grainAmt = clamp(config.paperGrain, 0, 1);
  const grainRng = createRng(config.seed * 7.7 + 31);

  for (let y = 0; y < workH; y++) {
    for (let x = 0; x < workW; x++) {
      const idx = y * workW + x;
      const p = idx * 4;

      const fiber = Math.sin(x * 0.14 + y * 0.03) * 0.35 + Math.cos(y * 0.18 - x * 0.04) * 0.35;
      const tooth = (grainRng() - 0.5) * 2;
      const paperNoise = (tooth * 0.72 + fiber * 0.28) * grainAmt * 20;

      const pR = clamp(paper[0] + paperNoise, 0, 255);
      const pG = clamp(paper[1] + paperNoise, 0, 255);
      const pB = clamp(paper[2] + paperNoise * 0.9, 0, 255);

      const luma = (0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) / 255;
      const lifted = Math.pow(clamp(luma, 0, 1), 0.76);
      const shaped = clamp((lifted - 0.45) * config.inkContrast + 0.55, 0, 1);
      const washInk = Math.pow(clamp(1 - shaped, 0, 1), 1.15) * 0.88;
      const contourInk = Math.pow(edgeMag[idx], 1.25) * 0.74;
      const totalInk = clamp(washInk + contourInk * (1 - washInk * 0.45), 0, 0.96);

      if (config.medium === 'color-wash') {
        const mix = clamp(0.28 + totalInk * 0.66, 0, 0.95);
        const satR = clamp(sharpData[p] * 0.55 + d[p] * 0.52, 0, 255);
        const satG = clamp(sharpData[p + 1] * 0.55 + d[p + 1] * 0.52, 0, 255);
        const satB = clamp(sharpData[p + 2] * 0.55 + d[p + 2] * 0.52, 0, 255);
        const edgeDarken = 1 - contourInk * 0.55;
        d[p] = clamp(pR * (1 - mix) + satR * edgeDarken * mix, 0, 255);
        d[p + 1] = clamp(pG * (1 - mix) + satG * edgeDarken * mix, 0, 255);
        d[p + 2] = clamp(pB * (1 - mix) + satB * edgeDarken * mix, 0, 255);
      } else if (config.medium === 'crimson-ink') {
        const midCrimson = Math.sin(clamp(washInk, 0, 1) * Math.PI) * 0.34;
        const tR = inkDark[0] * (1 - midCrimson) + 158 * midCrimson;
        const tG = inkDark[1] * (1 - midCrimson) + 28 * midCrimson;
        const tB = inkDark[2] * (1 - midCrimson) + 34 * midCrimson;
        d[p] = clamp(pR * (1 - totalInk) + tR * totalInk, 0, 255);
        d[p + 1] = clamp(pG * (1 - totalInk) + tG * totalInk, 0, 255);
        d[p + 2] = clamp(pB * (1 - totalInk) + tB * totalInk, 0, 255);
      } else {
        d[p] = clamp(pR * (1 - totalInk) + inkDark[0] * totalInk, 0, 255);
        d[p + 1] = clamp(pG * (1 - totalInk) + inkDark[1] * totalInk, 0, 255);
        d[p + 2] = clamp(pB * (1 - totalInk) + inkDark[2] * totalInk, 0, 255);
      }
      d[p + 3] = 255;
    }
  }

  bCtx.putImageData(imgData, 0, 0);
  ctx.drawImage(bleedCanvas, 0, 0, width, height);

  const scale = width / 840;
  const rng = createRng(config.seed * 19.3 + 7.1);

  // 1. Calligraphic dry-brush contour strokes (strokeEnergy)
  if (config.strokeEnergy > 0.02 && strokeAnchorPts.length > 0) {
    const strokeCount = Math.min(
      strokeAnchorPts.length,
      Math.round(45 + config.strokeEnergy * 175)
    );
    ctx.save();
    for (let i = 0; i < strokeCount; i++) {
      const pt = strokeAnchorPts[Math.floor(rng() * strokeAnchorPts.length)];
      const px = pt.x * width;
      const py = pt.y * height;
      const len = (12 + rng() * 32 * pt.mag) * (0.5 + config.strokeEnergy) * scale;
      const lw = (0.7 + rng() * 2.2 * pt.mag) * scale;
      const ang = pt.ang + (rng() - 0.5) * 0.28;
      const useSec = rng() < config.splatterColorMix * 0.4;
      ctx.fillStyle = config.splatterUsePhotoColor
        ? samplePhotoColor(sharpData, workW, workH, pt.x, pt.y)
        : useSec
          ? config.splatterSecondaryColor
          : config.splatterPrimaryColor;
      ctx.globalAlpha = clamp(0.2 + pt.mag * 0.52 * config.strokeEnergy, 0.08, 0.8);
      const x0 = px - Math.cos(ang) * len * 0.5;
      const y0 = py - Math.sin(ang) * len * 0.5;
      const x1 = px + Math.cos(ang) * len * 0.5;
      const y1 = py + Math.sin(ang) * len * 0.5;
      const cx = px + Math.cos(ang + Math.PI * 0.5) * (rng() - 0.5) * len * 0.35;
      const cy = py + Math.sin(ang + Math.PI * 0.5) * (rng() - 0.5) * len * 0.35;
      drawTaperedFlick(ctx, x0, y0, cx, cy, x1, y1, lw);
    }
    ctx.restore();
  }

  // 2. Multi-scale Expressive Splatters: whip | burst | drips
  const ox = config.focalOrigin.x * width;
  const oy = config.focalOrigin.y * height;
  const baseRad = (config.splatterAngle * Math.PI) / 180;

  const pickColor = (nx: number, ny: number): string => {
    if (config.splatterUsePhotoColor) {
      return samplePhotoColor(sharpData, workW, workH, nx, ny);
    }
    return rng() < config.splatterColorMix
      ? config.splatterSecondaryColor
      : config.splatterPrimaryColor;
  };

  // Pick a few subject contour anchors so splatters also burst organically off the subject
  const subjectOrigins: Array<{ x: number; y: number }> = [{ x: ox, y: oy }];
  if (strokeAnchorPts.length > 0) {
    const extraCount = Math.min(4, Math.floor(1 + config.splatterDensity * 3));
    for (let k = 0; k < extraCount; k++) {
      const a = strokeAnchorPts[Math.floor(rng() * strokeAnchorPts.length)];
      subjectOrigins.push({ x: a.x * width, y: a.y * height });
    }
  }

  ctx.save();
  if (config.splatterStyle === 'burst') {
    const rays = Math.round(18 + config.splatterDensity * 36);
    // Central wet-ink splash pool at focalOrigin
    ctx.globalAlpha = config.splatterOpacity * 0.85;
    ctx.fillStyle = pickColor(config.focalOrigin.x, config.focalOrigin.y);
    drawInkImpactPool(ctx, ox, oy, (7 + rng() * 9) * config.splatterSize * scale, rng, true);

    for (let rIdx = 0; rIdx < rays; rIdx++) {
      const origin = rIdx % 4 === 0 && subjectOrigins.length > 1
        ? subjectOrigins[1 + (rIdx % (subjectOrigins.length - 1))]
        : subjectOrigins[0];
      const rayAng = baseRad + (rng() - 0.5) * Math.PI * 1.9;
      const maxDist = (95 + rng() * 360) * config.splatterSpread * scale;
      const color = pickColor(clamp(origin.x / width, 0, 1), clamp(origin.y / height, 0, 1));
      ctx.fillStyle = color;

      // Tapered radial whip-streak
      if (rng() < 0.65) {
        const innerR = (4 + rng() * 18) * scale;
        const streakLen = innerR + (14 + rng() * 44) * config.splatterSpread * scale;
        const x0 = origin.x + Math.cos(rayAng) * innerR;
        const y0 = origin.y + Math.sin(rayAng) * innerR;
        const x1 = origin.x + Math.cos(rayAng) * streakLen;
        const y1 = origin.y + Math.sin(rayAng) * streakLen;
        const cx = (x0 + x1) * 0.5 + Math.cos(rayAng + Math.PI * 0.5) * (rng() - 0.5) * 18 * scale;
        const cy = (y0 + y1) * 0.5 + Math.sin(rayAng + Math.PI * 0.5) * (rng() - 0.5) * 18 * scale;
        ctx.globalAlpha = config.splatterOpacity * (0.55 + rng() * 0.4);
        drawTaperedFlick(ctx, x0, y0, cx, cy, x1, y1, (1.2 + rng() * 2.8) * config.splatterSize * scale);
      }

      const drops = Math.round(7 + config.splatterDensity * 15);
      for (let dIdx = 0; dIdx < drops; dIdx++) {
        const dist = (0.1 + Math.pow(rng(), 0.72) * 0.9) * maxDist;
        const jitter = (rng() - 0.5) * 30 * config.splatterSpread * scale;
        const dx = origin.x + Math.cos(rayAng) * dist + Math.cos(rayAng + Math.PI * 0.5) * jitter;
        const dy = origin.y + Math.sin(rayAng) * dist + Math.sin(rayAng + Math.PI * 0.5) * jitter;
        const rad = (0.6 + Math.pow(rng(), 1.6) * 5.2) * config.splatterSize * scale;
        ctx.globalAlpha = config.splatterOpacity * (0.45 + rng() * 0.55);
        if (rad > 2.6 * scale) {
          drawInkImpactPool(ctx, dx, dy, rad, rng, true);
        } else {
          drawCometDroplet(ctx, dx, dy, rad, rad * (2.6 + rng() * 5.4), rayAng + (rng() - 0.5) * 0.22);
        }
      }
    }
  } else if (config.splatterStyle === 'drips') {
    const dripStreams = Math.round(12 + config.splatterDensity * 26);
    for (let sIdx = 0; sIdx < dripStreams; sIdx++) {
      const origin = sIdx % 3 === 0 && subjectOrigins.length > 1
        ? subjectOrigins[1 + (sIdx % (subjectOrigins.length - 1))]
        : subjectOrigins[0];
      const startX = clamp(
        origin.x + (rng() - 0.5) * width * 0.62 * config.splatterSpread,
        width * 0.04,
        width * 0.96
      );
      const startY = clamp(
        origin.y + (rng() - 0.55) * height * 0.48 * config.splatterSpread,
        height * 0.04,
        height * 0.82
      );
      const color = pickColor(startX / width, startY / height);
      ctx.fillStyle = color;
      ctx.strokeStyle = color;

      const headR = (2.8 + Math.pow(rng(), 1.3) * 7.2) * config.splatterSize * scale;
      ctx.globalAlpha = config.splatterOpacity * (0.65 + rng() * 0.35);
      drawInkImpactPool(ctx, startX, startY, headR, rng, true);

      const dripLen = (55 + rng() * 240) * config.splatterSpread * scale;
      const lean = Math.sin(baseRad) * 16 * scale;
      const endX = startX + lean + (rng() - 0.5) * 7 * scale;
      const endY = Math.min(height * 0.97, startY + dripLen);

      ctx.lineWidth = Math.max(0.9, headR * (0.35 + rng() * 0.32));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(
        startX + lean * 0.25,
        startY + dripLen * 0.35,
        endX - lean * 0.2,
        startY + dripLen * 0.7,
        endX,
        endY
      );
      ctx.stroke();

      drawInkImpactPool(ctx, endX, endY, headR * 0.62, rng, false);

      // Fine aerosol mist along drip
      const mistCount = Math.round(6 + config.splatterDensity * 14);
      for (let m = 0; m < mistCount; m++) {
        const mx = startX + (rng() - 0.5) * 44 * config.splatterSpread * scale;
        const my = startY + (rng() - 0.25) * dripLen * 0.78;
        const mr = (0.4 + rng() * 1.9) * config.splatterSize * scale;
        ctx.globalAlpha = config.splatterOpacity * (0.3 + rng() * 0.6);
        drawInkImpactPool(ctx, mx, my, mr, rng, false);
      }
    }
  } else {
    // 'whip' — tapered brush-flick arcs + wet ink impact pools + fine aerosol mist
    const arcs = Math.round(8 + config.splatterDensity * 16);
    for (let a = 0; a < arcs; a++) {
      const origin = a % 3 === 0 && subjectOrigins.length > 1
        ? subjectOrigins[1 + (a % (subjectOrigins.length - 1))]
        : subjectOrigins[0];
      const angle = baseRad + (rng() - 0.5) * 1.15;
      const span = (160 + rng() * 320) * config.splatterSpread * scale;
      const mx = origin.x + (rng() - 0.5) * width * 0.36 * config.splatterSpread;
      const my = origin.y + (rng() - 0.5) * height * 0.36 * config.splatterSpread;
      const sxPt = mx - Math.cos(angle) * span * 0.8, syPt = my - Math.sin(angle) * span * 0.8;
      const exPt = mx + Math.cos(angle) * span, eyPt = my + Math.sin(angle) * span;
      const bow = (rng() - 0.5) * 210 * config.splatterSpread * scale;
      const cxPt = mx + Math.cos(angle + Math.PI * 0.5) * bow;
      const cyPt = my + Math.sin(angle + Math.PI * 0.5) * bow;

      ctx.fillStyle = pickColor(clamp(mx / width, 0, 1), clamp(my / height, 0, 1));

      // Short punchy brush-flick tail at arc start (never a long line across the portrait)
      if (rng() < 0.45) {
        const flickLen = (18 + rng() * 38) * config.splatterSize * scale;
        const fx1 = sxPt + Math.cos(angle) * flickLen;
        const fy1 = syPt + Math.sin(angle) * flickLen;
        ctx.globalAlpha = config.splatterOpacity * (0.45 + rng() * 0.4);
        drawTaperedFlick(
          ctx,
          sxPt,
          syPt,
          (sxPt + fx1) * 0.5,
          (syPt + fy1) * 0.5 + (rng() - 0.5) * 8 * scale,
          fx1,
          fy1,
          (1.4 + rng() * 2.2) * config.splatterSize * scale
        );
      }

      // 1-2 large wet-ink impact pools along the whip arc
      const pools = 1 + Math.floor(rng() * 2);
      for (let pIdx = 0; pIdx < pools; pIdx++) {
        const t = 0.15 + rng() * 0.7;
        const mt = 1 - t;
        const px = mt * mt * sxPt + 2 * mt * t * cxPt + t * t * exPt;
        const py = mt * mt * syPt + 2 * mt * t * cyPt + t * t * eyPt;
        const pr = (3.4 + rng() * 6.8) * config.splatterSize * scale;
        ctx.globalAlpha = config.splatterOpacity * (0.68 + rng() * 0.3);
        drawInkImpactPool(ctx, px, py, pr, rng, true);
      }

      // Comet droplets + fine aerosol mist
      const drops = Math.round(24 + config.splatterDensity * 44);
      for (let i = 0; i < drops; i++) {
        const t = rng(), mt = 1 - t;
        const px = mt * mt * sxPt + 2 * mt * t * cxPt + t * t * exPt;
        const py = mt * mt * syPt + 2 * mt * t * cyPt + t * t * eyPt;
        const tx = 2 * mt * (cxPt - sxPt) + 2 * t * (exPt - cxPt);
        const ty = 2 * mt * (cyPt - syPt) + 2 * t * (eyPt - cyPt);
        const tang = Math.atan2(ty, tx);
        const spread = (rng() - 0.5) * (10 + t * 44) * config.splatterSpread * scale;
        const dx = px + Math.cos(tang + Math.PI * 0.5) * spread;
        const dy = py + Math.sin(tang + Math.PI * 0.5) * spread;
        const r = (0.45 + Math.pow(rng(), 1.7) * 3.4) * config.splatterSize * scale;
        ctx.globalAlpha = config.splatterOpacity * (0.35 + rng() * 0.65);
        if (rng() < 0.25) {
          drawInkImpactPool(ctx, dx, dy, r * 1.15, rng, false);
        } else {
          drawCometDroplet(ctx, dx, dy, r, r * (2.8 + rng() * 5.2), tang + (rng() - 0.5) * 0.24);
        }
      }
    }
  }
  ctx.restore();

  // 3. Impasto highlight & accent flecks (impastoFlecks)
  if (config.impastoFlecks > 0.02) {
    const fleckCount = Math.round(18 + config.impastoFlecks * 64);
    ctx.save();
    for (let f = 0; f < fleckCount; f++) {
      const fx = ox + (rng() - 0.5) * width * 0.88 * config.splatterSpread;
      const fy = oy + (rng() - 0.5) * height * 0.88 * config.splatterSpread;
      const fr = (0.8 + Math.pow(rng(), 1.4) * 3.2) * config.splatterSize * scale;
      const isHighlight = rng() < 0.66;
      ctx.fillStyle = isHighlight ? '#f6f3ea' : config.splatterSecondaryColor;
      ctx.globalAlpha = clamp(0.35 + config.impastoFlecks * 0.55, 0, 0.94);
      if (rng() < 0.5) {
        drawInkImpactPool(ctx, fx, fy, fr, rng, false);
      } else {
        drawCometDroplet(ctx, fx, fy, fr * 0.8, fr * 3.3, baseRad + (rng() - 0.5) * 0.9);
      }
    }
    ctx.restore();
  }
}

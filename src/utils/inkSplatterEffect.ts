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
  splatterColorMix: 0.12,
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
  ctx.quadraticCurveTo(-tailLen * 0.45, radius * 0.72, -tailLen, 0);
  ctx.quadraticCurveTo(-tailLen * 0.45, -radius * 0.72, 0, -radius);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawOrganicBlob(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rng: () => number
): void {
  const lobes = 7;
  ctx.beginPath();
  for (let i = 0; i <= lobes; i++) {
    const a = (i / lobes) * Math.PI * 2;
    const r = radius * (0.72 + rng() * 0.56);
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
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
  // Boost contrast/saturation slightly so splatters read vividly against paper
  const r = clamp(Math.round((data[idx] - 128) * 1.18 + 118), 10, 245);
  const g = clamp(Math.round((data[idx + 1] - 128) * 1.18 + 118), 10, 245);
  const b = clamp(Math.round((data[idx + 2] - 128) * 1.18 + 118), 10, 245);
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

  // Sharp crisp working buffer for edge detection & photo color sampling
  const workW = Math.min(960, width);
  const workH = Math.max(1, Math.round(workW / dstAspect));

  const sharpCanvas = document.createElement('canvas');
  sharpCanvas.width = workW;
  sharpCanvas.height = workH;
  const sCtx = sharpCanvas.getContext('2d', { willReadFrequently: true });
  if (!sCtx) return;
  sCtx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, workW, workH);
  const sharpData = sCtx.getImageData(0, 0, workW, workH).data;

  // Bleed working buffer (wet-on-wet ink diffusion)
  const bleedCanvas = document.createElement('canvas');
  bleedCanvas.width = workW;
  bleedCanvas.height = workH;
  const bCtx = bleedCanvas.getContext('2d', { willReadFrequently: true });
  if (!bCtx) return;

  bCtx.save();
  if (config.inkBleed > 0.15) {
    bCtx.filter = `blur(${(config.inkBleed * (workW / width) * 1.4).toFixed(2)}px)`;
  }
  bCtx.drawImage(sharpCanvas, 0, 0);
  bCtx.restore();
  bCtx.save();
  bCtx.globalAlpha = 0.62;
  bCtx.drawImage(sharpCanvas, 0, 0);
  bCtx.restore();

  const imgData = bCtx.getImageData(0, 0, workW, workH);
  const d = imgData.data;

  // Compute Sobel gradient magnitude + direction from sharpData for crisp ink contours & brushstrokes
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
      const mag = Math.min(1, Math.hypot(gx, gy) * 1.35);
      edgeMag[idx] = mag;
      edgeAng[idx] = Math.atan2(gx, -gy); // tangent along contour
      if (mag > 0.24 && (x % 7 === 0) && (y % 7 === 0)) {
        strokeAnchorPts.push({ x: x / workW, y: y / workH, ang: edgeAng[idx], mag });
      }
    }
  }

  // Paper tone per medium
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

      // Multi-frequency paper grain (fiber + fine tooth)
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
      const contourInk = Math.pow(edgeMag[idx], 1.25) * 0.72;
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
        // Warm crimson midtone bleed + deep sumi shadows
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
      Math.round(35 + config.strokeEnergy * 160)
    );
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < strokeCount; i++) {
      const pt = strokeAnchorPts[Math.floor(rng() * strokeAnchorPts.length)];
      const px = pt.x * width;
      const py = pt.y * height;
      const len = (10 + rng() * 28 * pt.mag) * (0.5 + config.strokeEnergy) * scale;
      const lw = (0.7 + rng() * 2.1 * pt.mag) * scale;
      const ang = pt.ang + (rng() - 0.5) * 0.28;
      const useSec = rng() < config.splatterColorMix * 0.45;
      ctx.strokeStyle = config.splatterUsePhotoColor
        ? samplePhotoColor(sharpData, workW, workH, pt.x, pt.y)
        : useSec
          ? config.splatterSecondaryColor
          : config.splatterPrimaryColor;
      ctx.globalAlpha = clamp(0.18 + pt.mag * 0.48 * config.strokeEnergy, 0.08, 0.78);
      ctx.lineWidth = lw;
      ctx.beginPath();
      const x1 = px - Math.cos(ang) * len * 0.5;
      const y1 = py - Math.sin(ang) * len * 0.5;
      const x2 = px + Math.cos(ang) * len * 0.5;
      const y2 = py + Math.sin(ang) * len * 0.5;
      const cx = px + Math.cos(ang + Math.PI * 0.5) * (rng() - 0.5) * len * 0.35;
      const cy = py + Math.sin(ang + Math.PI * 0.5) * (rng() - 0.5) * len * 0.35;
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Expressive Splatters: whip | burst | drips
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

  ctx.save();
  ctx.globalAlpha = config.splatterOpacity;

  if (config.splatterStyle === 'burst') {
    const rays = Math.round(14 + config.splatterDensity * 30);
    for (let rIdx = 0; rIdx < rays; rIdx++) {
      const rayAng = baseRad + (rng() - 0.5) * Math.PI * 1.85;
      const maxDist = (90 + rng() * 340) * config.splatterSpread * scale;
      const color = pickColor(config.focalOrigin.x, config.focalOrigin.y);
      ctx.fillStyle = color;
      ctx.strokeStyle = color;

      // Impact streak near focal origin
      if (rng() < 0.55) {
        const innerR = (6 + rng() * 24) * scale;
        const streakLen = innerR + (24 + rng() * 95) * config.splatterSpread * scale;
        ctx.lineWidth = (0.8 + rng() * 2.4) * config.splatterSize * scale;
        ctx.beginPath();
        ctx.moveTo(ox + Math.cos(rayAng) * innerR, oy + Math.sin(rayAng) * innerR);
        ctx.lineTo(ox + Math.cos(rayAng) * streakLen, oy + Math.sin(rayAng) * streakLen);
        ctx.stroke();
      }

      const drops = Math.round(6 + config.splatterDensity * 14);
      for (let dIdx = 0; dIdx < drops; dIdx++) {
        const dist = (0.12 + Math.pow(rng(), 0.78) * 0.88) * maxDist;
        const jitter = (rng() - 0.5) * 26 * config.splatterSpread * scale;
        const dx = ox + Math.cos(rayAng) * dist + Math.cos(rayAng + Math.PI * 0.5) * jitter;
        const dy = oy + Math.sin(rayAng) * dist + Math.sin(rayAng + Math.PI * 0.5) * jitter;
        const rad = (0.6 + rng() * 3.2) * config.splatterSize * scale;
        if (rng() < 0.3) {
          drawOrganicBlob(ctx, dx, dy, rad * 1.15, rng);
        } else {
          drawCometDroplet(ctx, dx, dy, rad, rad * (2.6 + rng() * 5.2), rayAng + (rng() - 0.5) * 0.18);
        }
      }
    }
  } else if (config.splatterStyle === 'drips') {
    const dripStreams = Math.round(10 + config.splatterDensity * 24);
    for (let sIdx = 0; sIdx < dripStreams; sIdx++) {
      const startX = clamp(
        ox + (rng() - 0.5) * width * 0.72 * config.splatterSpread,
        width * 0.04,
        width * 0.96
      );
      const startY = clamp(
        oy + (rng() - 0.55) * height * 0.52 * config.splatterSpread,
        height * 0.04,
        height * 0.82
      );
      const nx = startX / width;
      const ny = startY / height;
      const color = pickColor(nx, ny);
      ctx.fillStyle = color;
      ctx.strokeStyle = color;

      // Anchor ink blot
      const headR = (2.2 + rng() * 5.2) * config.splatterSize * scale;
      drawOrganicBlob(ctx, startX, startY, headR, rng);

      // Gravity drip trail with slight angle lean
      const dripLen = (45 + rng() * 210) * config.splatterSpread * scale;
      const lean = Math.sin(baseRad) * 14 * scale;
      const endX = startX + lean + (rng() - 0.5) * 6 * scale;
      const endY = Math.min(height * 0.97, startY + dripLen);

      ctx.lineWidth = Math.max(0.8, headR * (0.42 + rng() * 0.35));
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

      // Pooling teardrop at tip
      drawCometDroplet(ctx, endX, endY, headR * 0.65, headR * 2.2, Math.PI * 0.5);

      // Fine side mist droplets
      const mistCount = Math.round(4 + config.splatterDensity * 10);
      for (let m = 0; m < mistCount; m++) {
        const mx = startX + (rng() - 0.5) * 34 * config.splatterSpread * scale;
        const my = startY + (rng() - 0.3) * dripLen * 0.7;
        const mr = (0.4 + rng() * 1.6) * config.splatterSize * scale;
        drawOrganicBlob(ctx, mx, my, mr, rng);
      }
    }
  } else {
    // 'whip' — expressive brush-flick arcs + organic ink pools + fine spray
    const arcs = Math.round(6 + config.splatterDensity * 14);
    for (let a = 0; a < arcs; a++) {
      const angle = baseRad + (rng() - 0.5) * 1.15;
      const span = (170 + rng() * 310) * config.splatterSpread * scale;
      const mx = ox + (rng() - 0.5) * width * 0.46 * config.splatterSpread;
      const my = oy + (rng() - 0.5) * height * 0.46 * config.splatterSpread;
      const sxPt = mx - Math.cos(angle) * span, syPt = my - Math.sin(angle) * span;
      const exPt = mx + Math.cos(angle) * span, eyPt = my + Math.sin(angle) * span;
      const bow = (rng() - 0.5) * 200 * config.splatterSpread * scale;
      const cxPt = mx + Math.cos(angle + Math.PI * 0.5) * bow;
      const cyPt = my + Math.sin(angle + Math.PI * 0.5) * bow;

      ctx.fillStyle = pickColor(clamp(mx / width, 0, 1), clamp(my / height, 0, 1));
      const drops = Math.round(20 + config.splatterDensity * 38);
      for (let i = 0; i < drops; i++) {
        const t = rng(), mt = 1 - t;
        const px = mt * mt * sxPt + 2 * mt * t * cxPt + t * t * exPt;
        const py = mt * mt * syPt + 2 * mt * t * cyPt + t * t * eyPt;
        const tx = 2 * mt * (cxPt - sxPt) + 2 * t * (exPt - cxPt);
        const ty = 2 * mt * (cyPt - syPt) + 2 * t * (eyPt - cyPt);
        const tang = Math.atan2(ty, tx);
        const spread = (rng() - 0.5) * (8 + t * 34) * config.splatterSpread * scale;
        const dx = px + Math.cos(tang + Math.PI * 0.5) * spread;
        const dy = py + Math.sin(tang + Math.PI * 0.5) * spread;
        const r = (0.5 + rng() * 2.5) * config.splatterSize * scale;
        if (rng() < 0.22) {
          drawOrganicBlob(ctx, dx, dy, r * 1.2, rng);
        } else {
          drawCometDroplet(ctx, dx, dy, r, r * (2.8 + rng() * 4.8), tang + (rng() - 0.5) * 0.22);
        }
      }
    }
  }
  ctx.restore();

  // 3. Impasto highlight & accent flecks (impastoFlecks)
  if (config.impastoFlecks > 0.02) {
    const fleckCount = Math.round(14 + config.impastoFlecks * 54);
    ctx.save();
    for (let f = 0; f < fleckCount; f++) {
      const fx = ox + (rng() - 0.5) * width * 0.85 * config.splatterSpread;
      const fy = oy + (rng() - 0.5) * height * 0.85 * config.splatterSpread;
      const fr = (0.8 + rng() * 2.6) * config.splatterSize * scale;
      const isHighlight = rng() < 0.68;
      ctx.fillStyle = isHighlight ? '#f6f3ea' : config.splatterSecondaryColor;
      ctx.globalAlpha = clamp(0.35 + config.impastoFlecks * 0.55, 0, 0.92);
      if (rng() < 0.5) {
        drawOrganicBlob(ctx, fx, fy, fr, rng);
      } else {
        drawCometDroplet(ctx, fx, fy, fr * 0.8, fr * 3.1, baseRad + (rng() - 0.5) * 0.9);
      }
    }
    ctx.restore();
  }
}

// Customizable High-Key Ink Wash & Brush-Flick Splatter — Standalone TypeScript for Antigravity
// Generated with live DotMatrix Studio parameters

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
  if (imgAspect > dstAspect) { sw = sh * dstAspect; sx = (sourceImage.naturalWidth - sw) * 0.5; }
  else { sh = sw / dstAspect; sy = (sourceImage.naturalHeight - sh) * 0.5; }

  const work = document.createElement('canvas');
  work.width = Math.min(560, width);
  work.height = Math.round(work.width / dstAspect);
  const wCtx = work.getContext('2d');
  if (!wCtx) return;

  wCtx.save();
  if (config.inkBleed > 0.2) wCtx.filter = `blur(${(config.inkBleed * (work.width / width)).toFixed(2)}px)`;
  wCtx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, work.width, work.height);
  wCtx.restore();
  wCtx.save();
  wCtx.globalAlpha = 0.68;
  wCtx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, work.width, work.height);
  wCtx.restore();

  const imgData = wCtx.getImageData(0, 0, work.width, work.height);
  const d = imgData.data;
  const paper = config.medium === 'crimson-ink' ? [228, 223, 215] : config.medium === 'color-wash' ? [236, 234, 228] : [212, 213, 208];

  for (let i = 0; i < d.length; i += 4) {
    const luma = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    const lifted = Math.pow(clamp(luma, 0, 1), 0.72);
    const shaped = clamp((lifted - 0.46) * config.inkContrast + 0.54, 0, 1);
    const ink = Math.pow(clamp(1 - shaped, 0, 1), 1.18) * 0.92;
    if (config.medium === 'color-wash') {
      const mix = clamp(0.42 + ink * 0.52, 0, 0.94);
      d[i] = clamp(paper[0] * (1 - mix) + d[i] * 1.08 * mix, 0, 255);
      d[i + 1] = clamp(paper[1] * (1 - mix) + d[i + 1] * 1.08 * mix, 0, 255);
      d[i + 2] = clamp(paper[2] * (1 - mix) + d[i + 2] * 1.08 * mix, 0, 255);
    } else {
      d[i] = clamp(paper[0] * (1 - ink) + 18 * ink, 0, 255);
      d[i + 1] = clamp(paper[1] * (1 - ink) + 19 * ink, 0, 255);
      d[i + 2] = clamp(paper[2] * (1 - ink) + 22 * ink, 0, 255);
    }
    d[i + 3] = 255;
  }
  wCtx.putImageData(imgData, 0, 0);
  ctx.drawImage(work, 0, 0, width, height);

  // Expressive customizable splatter arcs
  const rng = createRng(config.seed * 19.3 + 7.1);
  const scale = width / 840;
  const ox = config.focalOrigin.x * width;
  const oy = config.focalOrigin.y * height;
  const baseRad = (config.splatterAngle * Math.PI) / 180;
  const arcs = Math.round(5 + config.splatterDensity * 12);

  ctx.save();
  ctx.globalAlpha = config.splatterOpacity;
  for (let a = 0; a < arcs; a++) {
    const angle = baseRad + (rng() - 0.5) * 1.1;
    const span = (180 + rng() * 300) * config.splatterSpread * scale;
    const mx = ox + (rng() - 0.5) * width * 0.45 * config.splatterSpread;
    const my = oy + (rng() - 0.5) * height * 0.45 * config.splatterSpread;
    const sxPt = mx - Math.cos(angle) * span, syPt = my - Math.sin(angle) * span;
    const exPt = mx + Math.cos(angle) * span, eyPt = my + Math.sin(angle) * span;
    const bow = (rng() - 0.5) * 190 * config.splatterSpread * scale;
    const cxPt = mx + Math.cos(angle + Math.PI * 0.5) * bow;
    const cyPt = my + Math.sin(angle + Math.PI * 0.5) * bow;
    const useSec = rng() < config.splatterColorMix;

    ctx.fillStyle = useSec ? config.splatterSecondaryColor : config.splatterPrimaryColor;
    const drops = Math.round(18 + config.splatterDensity * 36);
    for (let i = 0; i < drops; i++) {
      const t = rng(), mt = 1 - t;
      const px = mt * mt * sxPt + 2 * mt * t * cxPt + t * t * exPt;
      const py = mt * mt * syPt + 2 * mt * t * cyPt + t * t * eyPt;
      const tx = 2 * mt * (cxPt - sxPt) + 2 * t * (exPt - cxPt);
      const ty = 2 * mt * (cyPt - syPt) + 2 * t * (eyPt - cyPt);
      const tang = Math.atan2(ty, tx);
      const spread = (rng() - 0.5) * (8 + t * 30) * config.splatterSpread * scale;
      const dx = px + Math.cos(tang + Math.PI * 0.5) * spread;
      const dy = py + Math.sin(tang + Math.PI * 0.5) * spread;
      const r = (0.5 + rng() * 2.2) * config.splatterSize * scale;
      drawCometDroplet(ctx, dx, dy, r, r * (2.8 + rng() * 4.5), tang + (rng() - 0.5) * 0.2);
    }
  }
  ctx.restore();
}

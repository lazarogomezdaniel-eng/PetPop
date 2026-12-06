// Fauvist Palette-Knife Impasto Oil Painting — PopPet Studio Engine
// Resolution-independent cover-crop, Sobel flow-field strokes, 4 palettes,
// specular impasto relief, contour ink, background mood & linen canvas weave.

export type ImpastoPaletteId =
  | 'fauvist-vivid'
  | 'warm-expressionist'
  | 'nocturne-cobalt'
  | 'true-oil';

export interface ImpastoOilConfig {
  palette: ImpastoPaletteId;
  strokeScale: number;
  impastoRelief: number;
  fauvistMix: number;
  detailPrecision: number;
  contourInk: number;
  backgroundMood: number;
  canvasWeave: number;
  seed: number;
}

export const IMPASTO_OIL_CONFIG: ImpastoOilConfig = {
  palette: 'true-oil',
  strokeScale: 1.25,
  impastoRelief: 0.78,
  fauvistMix: 0.82,
  detailPrecision: 0.78,
  contourInk: 0.64,
  backgroundMood: 0.42,
  canvasWeave: 0.46,
  seed: 23,
};

type RgbTriplet = [number, number, number];

const PALETTE_TIERS: Record<Exclude<ImpastoPaletteId, 'true-oil'>, RgbTriplet[][]> = {
  'fauvist-vivid': [
    [
      [17, 34, 77],
      [52, 18, 54],
      [12, 51, 66],
    ],
    [
      [30, 70, 184],
      [200, 30, 46],
      [18, 138, 84],
      [122, 40, 138],
    ],
    [
      [24, 184, 216],
      [116, 214, 46],
      [235, 110, 158],
      [46, 150, 232],
    ],
    [
      [247, 232, 74],
      [250, 242, 204],
      [249, 184, 200],
      [143, 240, 196],
    ],
  ],
  'warm-expressionist': [
    [
      [44, 24, 22],
      [68, 30, 24],
      [34, 34, 58],
    ],
    [
      [168, 58, 32],
      [196, 98, 28],
      [138, 62, 44],
      [184, 46, 42],
    ],
    [
      [232, 146, 48],
      [240, 178, 72],
      [226, 114, 78],
      [212, 156, 84],
    ],
    [
      [252, 224, 126],
      [254, 242, 206],
      [248, 204, 154],
      [255, 234, 168],
    ],
  ],
  'nocturne-cobalt': [
    [
      [11, 18, 42],
      [18, 28, 62],
      [16, 40, 56],
    ],
    [
      [26, 62, 138],
      [34, 92, 146],
      [54, 58, 132],
      [22, 106, 118],
    ],
    [
      [68, 136, 198],
      [104, 152, 212],
      [208, 162, 68],
      [88, 168, 174],
    ],
    [
      [242, 222, 132],
      [214, 232, 248],
      [248, 240, 202],
      [168, 216, 240],
    ],
  ],
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function renderImpastoOilPreview(
  canvas: HTMLCanvasElement,
  sourceImage: HTMLImageElement,
  config: ImpastoOilConfig = IMPASTO_OIL_CONFIG
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || !sourceImage.complete || sourceImage.naturalWidth === 0) return;

  const w = canvas.width;
  const h = canvas.height;
  const scale = w / 840;

  // Prepare cover-cropped analysis buffer
  const workW = 220;
  const workH = Math.max(1, Math.round(workW * (h / w)));
  const work = document.createElement('canvas');
  work.width = workW;
  work.height = workH;
  const wCtx = work.getContext('2d');
  if (!wCtx) return;

  const imgRatio = sourceImage.naturalWidth / sourceImage.naturalHeight;
  const dstRatio = w / h;
  let sxCrop = 0;
  let syCrop = 0;
  let swCrop = sourceImage.naturalWidth;
  let shCrop = sourceImage.naturalHeight;
  if (imgRatio > dstRatio) {
    swCrop = shCrop * dstRatio;
    sxCrop = (sourceImage.naturalWidth - swCrop) * 0.5;
  } else {
    shCrop = swCrop / dstRatio;
    syCrop = (sourceImage.naturalHeight - shCrop) * 0.5;
  }
  wCtx.drawImage(sourceImage, sxCrop, syCrop, swCrop, shCrop, 0, 0, workW, workH);
  const src = wCtx.getImageData(0, 0, workW, workH).data;

  // Precompute luminance and Sobel flow field (tangent angle + edge strength)
  const totalPx = workW * workH;
  const luma = new Float32Array(totalPx);
  for (let i = 0; i < totalPx; i++) {
    const o = i * 4;
    luma[i] = (0.299 * src[o] + 0.587 * src[o + 1] + 0.114 * src[o + 2]) / 255;
  }

  const flowAngle = new Float32Array(totalPx);
  const edgeMag = new Float32Array(totalPx);
  for (let y = 1; y < workH - 1; y++) {
    for (let x = 1; x < workW - 1; x++) {
      const i = y * workW + x;
      const gx =
        -luma[i - workW - 1] +
        luma[i - workW + 1] -
        2 * luma[i - 1] +
        2 * luma[i + 1] -
        luma[i + workW - 1] +
        luma[i + workW + 1];
      const gy =
        -luma[i - workW - 1] -
        2 * luma[i - workW] -
        luma[i - workW + 1] +
        luma[i + workW - 1] +
        2 * luma[i + workW] +
        luma[i + workW + 1];
      edgeMag[i] = Math.min(1, Math.hypot(gx, gy) * 1.15);
      flowAngle[i] = Math.atan2(gy, gx) + Math.PI * 0.5;
    }
  }

  // Underpainting ground modulated by backgroundMood & palette
  const mood = clamp(config.backgroundMood, 0, 1);
  const groundTop =
    config.palette === 'nocturne-cobalt'
      ? `rgb(${Math.round(18 + mood * 18)}, ${Math.round(28 + mood * 24)}, ${Math.round(54 + mood * 34)})`
      : config.palette === 'warm-expressionist'
        ? `rgb(${Math.round(62 + mood * 36)}, ${Math.round(38 + mood * 24)}, ${Math.round(28 + mood * 16)})`
        : `rgb(${Math.round(52 + mood * 28)}, ${Math.round(42 + mood * 22)}, ${Math.round(44 + mood * 24)})`;
  const groundBot =
    config.palette === 'nocturne-cobalt'
      ? `rgb(${Math.round(10 + mood * 10)}, ${Math.round(16 + mood * 14)}, ${Math.round(32 + mood * 22)})`
      : `rgb(${Math.round(34 + mood * 20)}, ${Math.round(26 + mood * 16)}, ${Math.round(28 + mood * 18)})`;

  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, groundTop);
  bgGrad.addColorStop(1, groundBot);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Deterministic PRNG (Mulberry32)
  let state = (Math.floor(config.seed * 2654435761) ^ 0x9e3779b9) >>> 0;
  const rng = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const paletteTiers =
    config.palette === 'true-oil' ? null : PALETTE_TIERS[config.palette];

  const passes = [
    {
      step: Math.max(8, 26 * config.strokeScale * scale),
      len: 2.25,
      thick: 0.96,
      minEdge: 0,
      alpha: 0.96,
    },
    {
      step: Math.max(5, 14 * config.strokeScale * scale),
      len: 1.9,
      thick: 0.78,
      minEdge: 0,
      alpha: 0.94,
    },
    {
      step: Math.max(3.5, (12 - config.detailPrecision * 5.2) * config.strokeScale * scale),
      len: 1.65,
      thick: 0.58,
      minEdge: Math.max(0, 0.22 - config.detailPrecision * 0.16),
      alpha: 0.92,
    },
  ];

  const relief = clamp(config.impastoRelief, 0, 1);

  for (let pIdx = 0; pIdx < passes.length; pIdx++) {
    const pass = passes[pIdx];
    const cols = Math.ceil(w / pass.step);
    const rows = Math.ceil(h / pass.step);

    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const px = (gx + rng()) * pass.step;
        const py = (gy + rng()) * pass.step;
        const sx = clamp(Math.floor((px / w) * workW), 0, workW - 1);
        const sy = clamp(Math.floor((py / h) * workH), 0, workH - 1);
        const mapIdx = sy * workW + sx;
        const mag = edgeMag[mapIdx];

        // On the fine detail pass, focus strokes around features & edges
        if (pIdx === 2 && mag < pass.minEdge && rng() > 0.32) continue;

        const o = mapIdx * 4;
        const sr = src[o];
        const sg = src[o + 1];
        const sb = src[o + 2];
        const lum = luma[mapIdx];

        let r = sr;
        let g = sg;
        let b = sb;

        if (paletteTiers) {
          const tier = paletteTiers[Math.min(3, Math.floor(lum * 4))];
          const pick = tier[Math.floor(rng() * tier.length)];
          const m = clamp(config.fauvistMix, 0, 1);
          r = sr * (1 - m) + pick[0] * m;
          g = sg * (1 - m) + pick[1] * m;
          b = sb * (1 - m) + pick[2] * m;
        } else {
          // Subtle rich oil pigment boost in true-oil mode
          const avg = (sr + sg + sb) / 3;
          const satBoost = 1.14;
          r = avg + (sr - avg) * satBoost;
          g = avg + (sg - avg) * satBoost;
          b = avg + (sb - avg) * satBoost;
        }

        // Slight organic pigment variation per knife dab
        const dabVar = (rng() - 0.5) * 14;
        r = clamp(Math.round(r + dabVar), 0, 255);
        g = clamp(Math.round(g + dabVar), 0, 255);
        b = clamp(Math.round(b + dabVar), 0, 255);

        // Follow Sobel tangent where edges exist, fallback to gentle diagonal brushwork
        const baseAngle = mag > 0.08 ? flowAngle[mapIdx] : -0.35 + (rng() - 0.5) * 0.55;
        const angle = baseAngle + (rng() - 0.5) * (mag > 0.12 ? 0.28 : 0.65);

        const len = pass.step * pass.len * (0.85 + rng() * 0.3);
        const thick = pass.step * pass.thick * (0.85 + rng() * 0.28);

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(angle);
        ctx.globalAlpha = pass.alpha;

        // 3D Impasto drop shadow
        if (relief > 0.04) {
          const shadowOff = Math.max(1, 1.8 * scale * relief);
          ctx.fillStyle = `rgba(10, 8, 14, ${(0.34 * relief).toFixed(2)})`;
          ctx.fillRect(-len * 0.5 + shadowOff, -thick * 0.5 + shadowOff * 1.25, len, thick);
        }

        // Main oil paint dab
        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        ctx.fillRect(-len * 0.5, -thick * 0.5, len, thick);

        // Specular impasto ridge highlight along upper knife edge
        if (relief > 0.08) {
          const hlR = clamp(r + 42, 0, 255);
          const hlG = clamp(g + 42, 0, 255);
          const hlB = clamp(b + 38, 0, 255);
          ctx.fillStyle = `rgba(${hlR}, ${hlG}, ${hlB}, ${(0.28 * relief).toFixed(2)})`;
          ctx.fillRect(-len * 0.46, -thick * 0.48, len * 0.92, Math.max(1, thick * 0.22));
        }

        ctx.restore();
      }
    }
  }

  // Expressive contour ink pass along strong Sobel edges
  if (config.contourInk > 0.04) {
    const inkStrength = clamp(config.contourInk, 0, 1);
    const inkStep = Math.max(3, 6.5 * scale);
    const cols = Math.ceil(w / inkStep);
    const rows = Math.ceil(h / inkStep);
    const edgeThresh = 0.44 - inkStrength * 0.22;

    ctx.save();
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const px = (gx + 0.5) * inkStep;
        const py = (gy + 0.5) * inkStep;
        const sx = clamp(Math.floor((px / w) * workW), 0, workW - 1);
        const sy = clamp(Math.floor((py / h) * workH), 0, workH - 1);
        const mapIdx = sy * workW + sx;
        const mag = edgeMag[mapIdx];
        if (mag < edgeThresh) continue;

        const inkAlpha = clamp((mag - edgeThresh) * 1.8 * inkStrength, 0, 0.72);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(flowAngle[mapIdx] + (rng() - 0.5) * 0.16);
        ctx.fillStyle =
          config.palette === 'nocturne-cobalt'
            ? `rgba(8, 14, 34, ${inkAlpha.toFixed(2)})`
            : `rgba(22, 16, 20, ${inkAlpha.toFixed(2)})`;
        const inkLen = inkStep * (1.8 + rng() * 0.9);
        const inkThick = Math.max(1, inkStep * 0.34);
        ctx.fillRect(-inkLen * 0.5, -inkThick * 0.5, inkLen, inkThick);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // Subtle ambient vignette modulated by backgroundMood
  if (mood > 0.05) {
    const vig = ctx.createRadialGradient(
      w * 0.5,
      h * 0.46,
      Math.min(w, h) * 0.28,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(10, 8, 14, ${(mood * 0.32).toFixed(2)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  // Procedural linen canvas weave overlay
  if (config.canvasWeave > 0.04) {
    const weaveAlpha = clamp(config.canvasWeave, 0, 1) * 0.14;
    const thread = Math.max(3, Math.round(4 * scale));
    ctx.save();
    ctx.lineWidth = Math.max(1, scale * 0.9);
    ctx.strokeStyle = `rgba(255, 248, 236, ${weaveAlpha.toFixed(3)})`;
    ctx.beginPath();
    for (let x = 0; x < w; x += thread) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    ctx.stroke();

    ctx.strokeStyle = `rgba(14, 10, 12, ${(weaveAlpha * 0.95).toFixed(3)})`;
    ctx.beginPath();
    for (let y = 0; y < h; y += thread) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    ctx.restore();
  }
}

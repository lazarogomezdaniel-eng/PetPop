import type { LabColor, PaletteId, RGB } from './types';

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
}

/**
 * Perceptual RGB (sRGB) to CIE Lab (D65) conversion
 */
export function rgbToLab(r: number, g: number, b: number): LabColor {
  let sr = r / 255;
  let sg = g / 255;
  let sb = b / 255;

  sr = sr > 0.04045 ? Math.pow((sr + 0.055) / 1.055, 2.4) : sr / 12.92;
  sg = sg > 0.04045 ? Math.pow((sg + 0.055) / 1.055, 2.4) : sg / 12.92;
  sb = sb > 0.04045 ? Math.pow((sb + 0.055) / 1.055, 2.4) : sb / 12.92;

  const x = (sr * 0.4124564 + sg * 0.3575761 + sb * 0.1804375) / 0.95047;
  const y = (sr * 0.2126729 + sg * 0.7151522 + sb * 0.072175) / 1.0;
  const z = (sr * 0.0193339 + sg * 0.119192 + sb * 0.9503041) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return {
    L: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

function labToLinearSrgb(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116;
  const fx = a / 500 + fy;
  const fz = fy - b / 200;

  const inv = (t: number) => {
    const t3 = t * t * t;
    return t3 > 0.008856 ? t3 : (t - 16 / 116) / 7.787;
  };

  const x = inv(fx) * 0.95047;
  const y = inv(fy) * 1.0;
  const z = inv(fz) * 1.08883;

  const sr = x * 3.2404542 - y * 1.5371385 - z * 0.4985314;
  const sg = -x * 0.969266 + y * 1.8760108 + z * 0.041556;
  const sb = x * 0.0556434 - y * 0.2040259 + z * 1.0572252;
  return [sr, sg, sb];
}

function linearToByte(u: number): number {
  const clamped = Math.max(0, Math.min(1, u));
  const g = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(g * 255)));
}

/**
 * CIE Lab (D65) back to sRGB
 */
export function labToRgb(L: number, a: number, b: number): RGB {
  const [sr, sg, sb] = labToLinearSrgb(L, a, b);
  return {
    r: linearToByte(sr),
    g: linearToByte(sg),
    b: linearToByte(sb),
  };
}

/**
 * Gamut-safe CIE LCh -> sRGB conversion.
 * Preserves the EXACT target perceptual Lightness (L*) and Hue (hueDeg) while finding
 * the maximum physically valid sRGB Chroma <= targetChroma via 7-step binary search.
 * This guarantees ZERO muddy gray cancellation AND ZERO luminance distortion so the
 * pet's silhouette, eyes, snout, and 3D lighting stay 100% crisp!
 */
export function lchToRgbGamutSafe(L: number, targetChroma: number, hueDeg: number): RGB {
  const clampedL = Math.max(0, Math.min(100, L));
  const rad = ((hueDeg % 360) * Math.PI) / 180;
  const cosH = Math.cos(rad);
  const sinH = Math.sin(rad);

  const inGamut = (c: number): boolean => {
    const [r, g, b] = labToLinearSrgb(clampedL, c * cosH, c * sinH);
    return r >= -0.001 && r <= 1.001 && g >= -0.001 && g <= 1.001 && b >= -0.001 && b <= 1.001;
  };

  if (targetChroma <= 0.1) {
    return labToRgb(clampedL, 0, 0);
  }

  let lo = 0;
  let hi = targetChroma;

  if (inGamut(hi)) {
    return labToRgb(clampedL, hi * cosH, hi * sinH);
  }

  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) * 0.5;
    if (inGamut(mid)) lo = mid;
    else hi = mid;
  }

  return labToRgb(clampedL, lo * cosH, lo * sinH);
}

export function labDistanceSq(c1: LabColor, c2: LabColor): number {
  const dL = c1.L - c2.L;
  const da = c1.a - c2.a;
  const db = c1.b - c2.b;
  return dL * dL + da * da + db * db;
}

export interface PaletteDefinition {
  id: PaletteId;
  swatches: string[]; // preview swatches shown in UI
}

export const ARTISTIC_PALETTES: Record<PaletteId, PaletteDefinition> = {
  natural: {
    id: 'natural',
    swatches: ['#3B2F2F', '#8B5E3C', '#D4A373', '#F2E8DC'],
  },
  facet: {
    id: 'facet',
    swatches: ['#1E1B5E', '#00C2E0', '#FF3D77', '#FFB830'],
  },
  wpap: {
    id: 'wpap',
    swatches: ['#231B82', '#F72585', '#00D2B8', '#FFD60A'],
  },
  popart: {
    id: 'popart',
    swatches: ['#1842D6', '#E5258C', '#FF6B00', '#FFE01B'],
  },
  editorial: {
    id: 'editorial',
    swatches: ['#22333B', '#B84A27', '#E09F5A', '#F5EDE0'],
  },
  pastel: {
    id: 'pastel',
    swatches: ['#5E6B8C', '#F28F9B', '#84C9B8', '#F8DDA4'],
  },
  sunset: {
    id: 'sunset',
    swatches: ['#241446', '#B51763', '#FF6B35', '#FFD166'],
  },
  graphite: {
    id: 'graphite',
    swatches: ['#121318', '#4A4E5A', '#9EA4B3', '#F4F5F8'],
  },
};

export interface PaletteToneContext {
  minL: number;
  maxL: number;
  avgWarmth: number;
}

export interface PolyFinishParams {
  facetTilt?: number;
  facetRelief?: number;
  colorVibrance?: number;
  tonalContrast?: number;
}

function lerpHue(h1: number, h2: number, u: number): number {
  const diff = ((h2 - h1 + 540) % 360) - 180;
  return (h1 + diff * u + 360) % 360;
}

function sampleHueStops(stops: [number, number][], t: number): number {
  const c = Math.max(0, Math.min(1, t));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, h0] = stops[i];
    const [t1, h1] = stops[i + 1];
    if (c >= t0 && c <= t1) {
      const u = (c - t0) / Math.max(1e-5, t1 - t0);
      return lerpHue(h0, h1, u);
    }
  }
  return stops[stops.length - 1][1];
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const u = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return u * u * (3 - 2 * u);
}

function softQuantizeTone(t: number, bands: number, crispness: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * bands;
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  const smoothFrac = smoothstep(0.5 - (1 - crispness) * 0.45, 0.5 + (1 - crispness) * 0.45, frac);
  return Math.max(0, Math.min(1, (idx + smoothFrac) / bands));
}

const POPART_WARM_HUES: [number, number][] = [
  [0.0, 352],
  [0.3, 34],
  [0.62, 64],
  [0.86, 88],
  [1.0, 95],
];

const POPART_COOL_HUES: [number, number][] = [
  [0.0, 286],
  [0.24, 266],
  [0.52, 232],
  [0.78, 202],
  [1.0, 190],
];

export function applyPolySculpturalFinish(
  rgb: RGB,
  ctx?: PaletteToneContext,
  finish?: PolyFinishParams
): RGB {
  const reliefNorm = Math.max(0, Math.min(1, (finish?.facetRelief ?? 38) / 100));
  const vibranceDelta = ((finish?.colorVibrance ?? 58) - 50) / 50;
  const contrastDelta = ((finish?.tonalContrast ?? 52) - 50) / 50;
  const tilt = Math.max(-1, Math.min(1, finish?.facetTilt ?? 0));

  if (
    reliefNorm < 0.01 &&
    Math.abs(vibranceDelta) < 0.02 &&
    Math.abs(contrastDelta) < 0.02
  ) {
    return rgb;
  }

  const lab = rgbToLab(rgb.r, rgb.g, rgb.b);
  const minL = ctx ? ctx.minL : 4;
  const maxL = ctx ? ctx.maxL : 96;
  const spanL = Math.max(20, maxL - minL);
  const t = Math.max(0, Math.min(1, (lab.L - minL) / spanL));

  let nextL = lab.L;
  if (Math.abs(contrastDelta) >= 0.01) {
    const gamma = Math.pow(2, contrastDelta * 0.58);
    const curvedT =
      t < 0.5
        ? 0.5 * Math.pow(t * 2, gamma)
        : 1 - 0.5 * Math.pow((1 - t) * 2, gamma);
    const targetL = minL + curvedT * spanL;
    nextL = lab.L * 0.25 + targetL * 0.75;
  }

  let nextA = lab.a;
  let nextB = lab.b;
  if (reliefNorm > 0.005 && Math.abs(tilt) > 0.001) {
    const pupilGuard = smoothstep(3, 15, nextL);
    const deltaL = tilt * reliefNorm * 11.8 * pupilGuard;
    nextL = Math.max(1, Math.min(99.2, nextL + deltaL));
    nextB += tilt * reliefNorm * 2.8 * pupilGuard;
  }

  const chroma = Math.hypot(nextA, nextB);
  if (chroma > 0.4 && Math.abs(vibranceDelta) >= 0.01) {
    const hueDeg = ((Math.atan2(nextB, nextA) * 180) / Math.PI + 360) % 360;
    const satNorm = Math.min(1, chroma / 78);
    const gain =
      vibranceDelta >= 0
        ? 1 + vibranceDelta * (0.68 * (1 - satNorm * 0.55))
        : Math.max(0.08, 1 + vibranceDelta * 0.85);
    return lchToRgbGamutSafe(nextL, chroma * gain, hueDeg);
  }

  return labToRgb(Math.max(0, Math.min(100, nextL)), nextA, nextB);
}

export function mapColorToPalette(
  r: number,
  g: number,
  b: number,
  paletteId: PaletteId,
  ctx?: PaletteToneContext,
  _normX = 0.5,
  _normY = 0.5,
  opacityPercent = 84,
  finish?: PolyFinishParams
): RGB {
  if (paletteId === 'natural') {
    return applyPolySculpturalFinish({ r, g, b }, ctx, finish);
  }

  const alpha = Math.max(0, Math.min(1, opacityPercent / 100));
  if (alpha <= 0.005) {
    return applyPolySculpturalFinish({ r, g, b }, ctx, finish);
  }

  const origLab = rgbToLab(r, g, b);
  const origC = Math.hypot(origLab.a, origLab.b);
  const origHue360 = ((Math.atan2(origLab.b, origLab.a) * 180) / Math.PI + 360) % 360;

  const minL = ctx ? ctx.minL : 2;
  const maxL = ctx ? ctx.maxL : 98;
  const spanL = Math.max(18, maxL - minL);
  const t = Math.max(0, Math.min(1, (origLab.L - minL) / spanL));
  const tilt = Math.max(-1, Math.min(1, finish?.facetTilt ?? 0));

  const sculpturalT =
    t < 0.5 ? 0.5 * Math.pow(t * 2, 1.1) : 1 - 0.5 * Math.pow((1 - t) * 2, 1.1);
  const baseL = Math.max(2, Math.min(98.5, origLab.L * 0.76 + sculpturalT * 96 * 0.24));

  const labGlazeBlend = (paint: RGB, glazeAlpha: number): RGB => {
    let out: RGB;
    if (glazeAlpha >= 0.995) {
      out = paint;
    } else {
      const pLab = rgbToLab(paint.r, paint.g, paint.b);
      out = labToRgb(
        origLab.L * (1 - glazeAlpha) + pLab.L * glazeAlpha,
        origLab.a * (1 - glazeAlpha) + pLab.a * glazeAlpha,
        origLab.b * (1 - glazeAlpha) + pLab.b * glazeAlpha
      );
    }
    return applyPolySculpturalFinish(out, ctx, finish);
  };

  if (paletteId === 'graphite') {
    const silverHue = t < 0.48 ? 255 : 78;
    const silverChroma = t < 0.48 ? (0.48 - t) * 5.2 : (t - 0.48) * 3.4;
    const paint = lchToRgbGamutSafe(baseL, silverChroma, silverHue);
    return labGlazeBlend(paint, alpha);
  }

  const rawWarmth = origLab.a * 0.55 + origLab.b * 0.9;
  const refWarmth = ctx ? ctx.avgWarmth : 6;

  const warmWeight =
    smoothstep(3.5, 17, origLab.b) *
    smoothstep(4.5, 16, origC) *
    smoothstep(Math.max(3.5, refWarmth - 1.5), Math.max(13, refWarmth + 8.5), rawWarmth);

  const rosyWeight =
    smoothstep(8.5, 19.5, origLab.a) *
    smoothstep(0.45, 0.9, origLab.a / Math.max(1, Math.abs(origLab.b))) *
    smoothstep(14, 28, origLab.L);

  const arcHueCoolToWarm = (coolH: number, warmH: number, w: number): number => {
    const target = warmH < coolH ? warmH + 360 : warmH;
    return (coolH + (target - coolH) * w) % 360;
  };

  // --- CRISTAL FACET (Justin Maller inspired dichroic jewel-cut low-poly) ---
  if (paletteId === 'facet') {
    const uL = baseL / 100;
    const jewelL = Math.max(
      2,
      Math.min(98.5, baseL + 10 * Math.sin(Math.PI * uL) * Math.pow(1 - uL, 1.15))
    );
    const FACET_COOL: [number, number][] = [
      [0.0, 278],
      [0.26, 252],
      [0.54, 206],
      [0.8, 176],
      [1.0, 188],
    ];
    const FACET_WARM: [number, number][] = [
      [0.0, 316],
      [0.28, 352],
      [0.56, 32],
      [0.84, 76],
      [1.0, 92],
    ];

    const coolH = sampleHueStops(FACET_COOL, t);
    const warmH = sampleHueStops(FACET_WARM, t);
    let hue = arcHueCoolToWarm(coolH, warmH, warmWeight);
    hue = lerpHue(hue, 344, rosyWeight * 0.85);
    hue = (hue + tilt * 15 + 360) % 360;

    const highlightFade = jewelL > 91 ? (100 - jewelL) / 9 : 1;
    const shadowTaper = jewelL < 12 ? 0.3 + (jewelL / 12) * 0.7 : 1;
    const paint = lchToRgbGamutSafe(jewelL, 108 * highlightFade * shadowTaper, hue);
    return labGlazeBlend(paint, alpha);
  }

  // --- WPAP POP (Wedha Abdul Rasyid stepped geometric Pop-Art planes) ---
  if (paletteId === 'wpap') {
    const steppedT = softQuantizeTone(t, 6, 0.72);
    const uL = baseL / 100;
    const wpapL = Math.max(
      2,
      Math.min(
        98.5,
        (baseL * 0.58 + (6 + steppedT * 90) * 0.42) +
          11 * Math.sin(Math.PI * uL) * Math.pow(1 - uL, 1.2)
      )
    );

    const WPAP_COOL_STOPS: [number, number][] = [
      [0.0, 284],
      [0.2, 326],
      [0.4, 256],
      [0.6, 204],
      [0.8, 156],
      [0.94, 92],
      [1.0, 102],
    ];
    const WPAP_WARM_STOPS: [number, number][] = [
      [0.0, 336],
      [0.28, 16],
      [0.56, 52],
      [0.82, 86],
      [1.0, 96],
    ];

    const coolHue = sampleHueStops(WPAP_COOL_STOPS, steppedT);
    const warmHue = sampleHueStops(WPAP_WARM_STOPS, steppedT);
    let hue = arcHueCoolToWarm(coolHue, warmHue, warmWeight);
    hue = lerpHue(hue, 348, rosyWeight);
    hue = (hue + tilt * 7 + 360) % 360;

    const highlightFade = wpapL > 92 ? (100 - wpapL) / 8 : 1;
    const shadowTaper = wpapL < 12 ? 0.32 + (wpapL / 12) * 0.68 : 1;
    const paint = lchToRgbGamutSafe(wpapL, 126 * highlightFade * shadowTaper, hue);
    return labGlazeBlend(paint, alpha);
  }

  // --- WARHOL POP-ART ---
  if (paletteId === 'popart') {
    const steppedT = softQuantizeTone(t, 5, 0.58);
    const uL = baseL / 100;
    const popL = Math.max(
      2,
      Math.min(98.5, baseL + 12 * Math.sin(Math.PI * uL) * Math.pow(1 - uL, 1.22))
    );

    const coolHue = sampleHueStops(POPART_COOL_HUES, steppedT);
    const warmHue = sampleHueStops(POPART_WARM_HUES, steppedT);
    let hue = arcHueCoolToWarm(coolHue, warmHue, warmWeight);
    const shadowVioletCue =
      (1 - warmWeight) *
      smoothstep(0.08, 0.22, t) *
      (1 - smoothstep(0.3, 0.48, t));
    hue = lerpHue(hue, 324, shadowVioletCue * 0.78);
    hue = lerpHue(hue, 348, rosyWeight);

    const highlightFade = popL > 90 ? (100 - popL) / 10 : 1;
    const shadowTaper = popL < 13 ? 0.32 + (popL / 13) * 0.68 : 1;
    const paint = lchToRgbGamutSafe(popL, 120 * highlightFade * shadowTaper, hue);
    return labGlazeBlend(paint, alpha);
  }

  // --- ATARDECER DORADO / GOLDEN SUNSET ---
  if (paletteId === 'sunset') {
    const uL = baseL / 100;
    const sunL = Math.max(
      2,
      Math.min(98.5, baseL + 9 * Math.sin(Math.PI * uL) * Math.pow(1 - uL, 1.2))
    );
    const SUN_COOL: [number, number][] = [
      [0.0, 286],
      [0.32, 322],
      [0.64, 18],
      [0.88, 74],
      [1.0, 90],
    ];
    const SUN_WARM: [number, number][] = [
      [0.0, 342],
      [0.3, 26],
      [0.62, 58],
      [0.88, 84],
      [1.0, 94],
    ];
    const coolH = sampleHueStops(SUN_COOL, sculpturalT);
    const warmH = sampleHueStops(SUN_WARM, sculpturalT);
    let hue = arcHueCoolToWarm(coolH, warmH, warmWeight * 0.8 + 0.2);
    hue = (hue + tilt * 10 + 360) % 360;

    const highlightFade = sunL > 91 ? (100 - sunL) / 9 : 1;
    const shadowTaper = sunL < 12 ? 0.35 + (sunL / 12) * 0.65 : 1;
    const paint = lchToRgbGamutSafe(sunL, 96 * highlightFade * shadowTaper, hue);
    return labGlazeBlend(paint, alpha);
  }

  // --- TERRACOTA EDITORIAL (Charis Tsevis split-toned slate-teal & burnt sienna) ---
  if (paletteId === 'editorial') {
    const warmHue = sampleHueStops(
      [
        [0.0, 28],
        [0.38, 42],
        [0.72, 64],
        [1.0, 84],
      ],
      sculpturalT
    );
    const coolHue = sampleHueStops(
      [
        [0.0, 232],
        [0.42, 206],
        [0.78, 86],
        [1.0, 88],
      ],
      sculpturalT
    );
    const targetHue = lerpHue(coolHue, warmHue, warmWeight * 0.82 + 0.18);
    const blendedHue = origC > 6 ? lerpHue(targetHue, origHue360, 0.24) : targetHue;
    const bell = Math.sin(Math.min(1, Math.max(0, sculpturalT)) * Math.PI);
    const targetChroma = (10 + bell * 22) * (1 - warmWeight) + (18 + bell * 52) * warmWeight;
    const paint = lchToRgbGamutSafe(baseL, targetChroma, blendedHue);
    return labGlazeBlend(paint, alpha);
  }

  // --- NÓRDICO PASTEL ---
  const pastelL = Math.min(98.5, 14 + baseL * 0.84);
  const warmPastel = sampleHueStops(
    [
      [0.0, 338],
      [0.4, 22],
      [0.76, 66],
      [1.0, 86],
    ],
    sculpturalT
  );
  const coolPastel = sampleHueStops(
    [
      [0.0, 266],
      [0.46, 206],
      [0.78, 166],
      [1.0, 152],
    ],
    sculpturalT
  );
  let pastelHue = arcHueCoolToWarm(coolPastel, warmPastel, warmWeight);
  pastelHue = lerpHue(pastelHue, 350, rosyWeight);
  const pastelBell = Math.sin(Math.min(1, Math.max(0, sculpturalT)) * Math.PI);
  const paint = lchToRgbGamutSafe(pastelL, 20 + pastelBell * 36, pastelHue);
  return labGlazeBlend(paint, alpha);
}

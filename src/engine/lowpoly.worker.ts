import Delaunator from 'delaunator';
import {
  applyPolySculpturalFinish,
  labToRgb,
  mapColorToPalette,
  rgbToLab,
  type PaletteToneContext,
  type PolyFinishParams,
} from './palettes';
import { quantizePaintByNumbers } from './paintByNumbers';
import { computeSobelMap } from './sobel';
import type { PaletteColorEntry, TriangleData, WorkerRequest, WorkerResponse } from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Cache Sobel map between brush strokes & slider tweaks on the same cropped image
let cachedWidth = 0;
let cachedHeight = 0;
let cachedSobel: Float32Array | null = null;
let cachedPixelsHash = 0;

function quickPixelSignature(pixels: Uint8ClampedArray): number {
  let h = pixels.length;
  const step = Math.max(4, Math.floor(pixels.length / 256) * 4);
  for (let i = 0; i < pixels.length; i += step) {
    h = (Math.imul(h, 31) + pixels[i]) | 0;
  }
  return h;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const start = performance.now();
  const {
    requestId,
    width,
    height,
    pixels,
    brushMap,
    bgMaskMap,
    brushWidth,
    brushHeight,
    params,
    computePbn,
  } = event.data;

  // Step 1: Sobel edge magnitude map (cached when image pixels are unchanged)
  const sig = quickPixelSignature(pixels);
  if (
    !cachedSobel ||
    cachedWidth !== width ||
    cachedHeight !== height ||
    cachedPixelsHash !== sig
  ) {
    cachedSobel = computeSobelMap(pixels, width, height);
    cachedWidth = width;
    cachedHeight = height;
    cachedPixelsHash = sig;
  }

  const sobel = cachedSobel;
  const globalRng = mulberry32(params.seed);
  const detailRng = mulberry32((params.seed ^ 0x9e3779b9) >>> 0);

  // Step 1B: Direct manual Single-Tone Zone Unification (zero broken auto flood-fill!)
  let hasManualBgUnify = false;
  for (let i = 0; i < bgMaskMap.length; i++) {
    if (bgMaskMap[i] < -0.02) {
      hasManualBgUnify = true;
      break;
    }
  }
  const unifyStrengthNorm = Math.max(0, Math.min(1, (params.unifyStrength ?? 92) / 100));
  const unifyBgActive = hasManualBgUnify && unifyStrengthNorm > 0.005;

  let unifyField: Float32Array | null = null;
  let unifyTargetRgb: { r: number; g: number; b: number } | null = null;
  let unifyTargetLab: { L: number; a: number; b: number } | null = null;
  const boundaryPoints: number[] = [];

  const uW = brushWidth > 0 ? brushWidth : 128;
  const uH = brushHeight > 0 ? brushHeight : 128;

  if (unifyBgActive) {
    const rawField = new Float32Array(uW * uH);
    for (let i = 0; i < rawField.length && i < bgMaskMap.length; i++) {
      const mVal = bgMaskMap[i];
      if (mVal < -0.02) {
        rawField[i] = Math.min(1, -mVal);
      }
    }

    const field = new Float32Array(uW * uH);
    for (let by = 0; by < uH; by++) {
      for (let bx = 0; bx < uW; bx++) {
        const cVal = rawField[by * uW + bx];
        let sum = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = by + dy;
          if (ny < 0 || ny >= uH) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = bx + dx;
            if (nx < 0 || nx >= uW) continue;
            sum += rawField[ny * uW + nx];
            cnt++;
          }
        }
        field[by * uW + bx] = Math.max(cVal, (cVal + sum / cnt) * 0.5);
      }
    }

    for (let by = 1; by < uH - 1; by++) {
      const row = by * uW;
      for (let bx = 1; bx < uW - 1; bx++) {
        const c = field[row + bx] >= 0.35 ? 1 : 0;
        if (
          c !== (field[row + bx + 1] >= 0.35 ? 1 : 0) ||
          c !== (field[row + bx - 1] >= 0.35 ? 1 : 0) ||
          c !== (field[(by + 1) * uW + bx] >= 0.35 ? 1 : 0) ||
          c !== (field[(by - 1) * uW + bx] >= 0.35 ? 1 : 0)
        ) {
          boundaryPoints.push(((bx + 0.5) / uW) * width, ((by + 0.5) / uH) * height);
        }
      }
    }

    if (params.unifyBgTone === 'white') {
      unifyTargetRgb = { r: 250, g: 250, b: 248 };
    } else if (params.unifyBgTone === 'paper') {
      unifyTargetRgb = { r: 240, g: 235, b: 225 };
    } else if (params.unifyBgTone === 'dark') {
      unifyTargetRgb = { r: 26, g: 28, b: 34 };
    } else if (params.unifySampleRgb) {
      unifyTargetRgb = params.unifySampleRgb;
    } else {
      let sumL = 0;
      let sumA = 0;
      let sumB = 0;
      let wTotal = 0;
      for (let by = 0; by < uH; by++) {
        const py = Math.min(height - 1, Math.floor(((by + 0.5) / uH) * height));
        const pRow = py * width;
        const bRow = by * uW;
        for (let bx = 0; bx < uW; bx++) {
          const u = field[bRow + bx];
          if (u <= 0.05) continue;
          const px = Math.min(width - 1, Math.floor(((bx + 0.5) / uW) * width));
          const off = (pRow + px) * 4;
          const lab = rgbToLab(pixels[off], pixels[off + 1], pixels[off + 2]);
          sumL += lab.L * u;
          sumA += lab.a * u;
          sumB += lab.b * u;
          wTotal += u;
        }
      }
      unifyTargetRgb =
        wTotal > 1e-4
          ? labToRgb(sumL / wTotal, sumA / wTotal, sumB / wTotal)
          : { r: 236, g: 232, b: 224 };
    }

    unifyTargetLab = rgbToLab(unifyTargetRgb.r, unifyTargetRgb.g, unifyTargetRgb.b);
    unifyField = field;
  }

  const sampleUnifyAt = (fx: number, fy: number): number => {
    if (!unifyField) return 0;
    const gx = Math.min(uW - 1, Math.max(0, Math.floor((fx / width) * uW)));
    const gy = Math.min(uH - 1, Math.max(0, Math.floor((fy / height) * uH)));
    return unifyField[gy * uW + gx];
  };

  // Step 2: Combine Sobel edges with manual Detail (+1) / Simplify (-1) brush map
  const edgeAlpha = 0.25 + (params.edgeSensitivity / 100) * 1.15;
  const baseWeight = 0.045;

  const sampleBrush = (x: number, y: number): number => {
    if (brushWidth <= 0 || brushHeight <= 0 || brushMap.length === 0) return 0;
    const bx = Math.min(brushWidth - 1, Math.max(0, Math.floor((x / width) * brushWidth)));
    const by = Math.min(brushHeight - 1, Math.max(0, Math.floor((y / height) * brushHeight)));
    return brushMap[by * brushWidth + bx];
  };

  // Spatial hash grid for fast variable-radius separation check
  const targetInterior = Math.max(200, Math.min(2400, Math.round(params.density)));
  const avgSpacing = Math.sqrt((width * height) / targetInterior);
  const cellSize = Math.max(6, avgSpacing * 0.45);
  const gridCols = Math.ceil(width / cellSize);
  const gridRows = Math.ceil(height / cellSize);
  const grid: number[][] = new Array(gridCols * gridRows);

  const points: number[] = [];

  const insertPoint = (px: number, py: number) => {
    const idx = points.length / 2;
    points.push(px, py);
    const cx = Math.min(gridCols - 1, Math.max(0, Math.floor(px / cellSize)));
    const cy = Math.min(gridRows - 1, Math.max(0, Math.floor(py / cellSize)));
    const cellIdx = cy * gridCols + cx;
    if (!grid[cellIdx]) grid[cellIdx] = [idx];
    else grid[cellIdx].push(idx);
  };

  const isTooClose = (px: number, py: number, minDist: number): boolean => {
    const minDistSq = minDist * minDist;
    const cx = Math.floor(px / cellSize);
    const cy = Math.floor(py / cellSize);
    const span = Math.max(1, Math.ceil(minDist / cellSize));

    const xMin = Math.max(0, cx - span);
    const xMax = Math.min(gridCols - 1, cx + span);
    const yMin = Math.max(0, cy - span);
    const yMax = Math.min(gridRows - 1, cy + span);

    for (let gy = yMin; gy <= yMax; gy++) {
      const rowOffset = gy * gridCols;
      for (let gx = xMin; gx <= xMax; gx++) {
        const bucket = grid[rowOffset + gx];
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const pIdx = bucket[k] * 2;
          const dx = points[pIdx] - px;
          const dy = points[pIdx + 1] - py;
          if (dx * dx + dy * dy < minDistSq) return true;
        }
      }
    }
    return false;
  };

  // Step 3A: Fixed 4 corners + perimeter vertices
  insertPoint(0, 0);
  insertPoint(width, 0);
  insertPoint(width, height);
  insertPoint(0, height);

  const edgeStep = Math.max(18, avgSpacing * 1.15);
  const xCount = Math.max(4, Math.round(width / edgeStep));
  const yCount = Math.max(4, Math.round(height / edgeStep));

  for (let i = 1; i < xCount; i++) {
    const x = (i / xCount) * width;
    insertPoint(x, 0);
    insertPoint(x, height);
  }
  for (let j = 1; j < yCount; j++) {
    const y = (j / yCount) * height;
    insertPoint(0, y);
    insertPoint(width, y);
  }

  // Step 3A-2: Inject crisp contour vertices along the pet/exterior boundary so Delaunay edges
  // align directly onto the animal's silhouette instead of straddling fur and backdrop!
  if (unifyBgActive && boundaryPoints.length > 0) {
    const boundaryMinR = Math.max(4.5, avgSpacing * 0.42);
    const bCount = boundaryPoints.length / 2;
    const stepOffset = Math.max(1, Math.floor(bCount / 480));
    for (let i = 0; i < bCount; i += stepOffset) {
      const bx = boundaryPoints[i * 2];
      const by = boundaryPoints[i * 2 + 1];
      if (!isTooClose(bx, by, boundaryMinR)) {
        insertPoint(bx, by);
      }
    }
  }

  const fixedPrefixPointCount = points.length / 2;

  // Step 3B: Global weighted rejection sampling (runs FIRST with globalRng and ZERO dependence on
  // params.detailIntensity, guaranteeing that moving the eye/detail triangle-size slider NEVER
  // moves or scrambles a single vertex outside the painted detail zone!)
  let interiorAdded = 0;
  const maxAttempts = targetInterior * 28;

  for (let attempt = 0; attempt < maxAttempts && interiorAdded < targetInterior; attempt++) {
    const px = 2 + globalRng() * (width - 4);
    const py = 2 + globalRng() * (height - 4);
    const acceptRoll = globalRng();

    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const g = sobel[iy * width + ix];
    const m = sampleBrush(px, py);
    const u = unifyBgActive ? sampleUnifyAt(px, py) : 0;

    let weight: number;
    let minR: number;

    if (u > 0.2) {
      const calm = Math.min(1, u * (0.35 + 0.65 * unifyStrengthNorm));
      weight = Math.max(0.025, (edgeAlpha * g * (1 - calm * 0.94) + baseWeight) * (1 - calm * 0.72));
      minR = avgSpacing * (1.02 + calm * 1.18);
    } else if (m < -0.05) {
      const simp = -m;
      weight = Math.max(0.015, (edgeAlpha * g + baseWeight) * (1 - simp * 0.88));
      minR = avgSpacing * (1.05 + simp * 1.45);
    } else {
      weight = Math.max(0.02, Math.min(1, edgeAlpha * g + baseWeight));
      minR = avgSpacing * (0.98 - g * 0.56);
    }

    if (acceptRoll > weight) continue;
    if (isTooClose(px, py, minR)) continue;

    insertPoint(px, py);
    interiorAdded++;
  }

  // Step 3C: Dedicated local pass strictly inside painted Detail Brush zones (eyes / nose).
  // Driven solely by params.detailIntensity (0..100) and detailRng so triangles inside the
  // selected zone scale smoothly from large (0%) to ultra-fine (100%) while the rest of the
  // portrait remains 100% frozen.
  let detailCells = 0;
  const detailCoords: number[] = [];
  for (let by = 0; by < brushHeight; by++) {
    for (let bx = 0; bx < brushWidth; bx++) {
      const val = brushMap[by * brushWidth + bx];
      if (val > 0.1) {
        detailCells++;
        detailCoords.push(bx, by, val);
      }
    }
  }

  if (detailCells > 0) {
    // Remove only Step 3B global interior points inside the painted detail zone (depends only on
    // brushMap, NOT on detailIntensity) so detailIntensity has full control from large -> ultra-fine
    // inside the selected zone while every vertex outside remains bit-for-bit identical.
    const keptPoints: number[] = [];
    const totalPts = points.length / 2;
    for (let i = 0; i < totalPts; i++) {
      const px = points[i * 2];
      const py = points[i * 2 + 1];
      if (
        i < fixedPrefixPointCount ||
        sampleBrush(px, py) <= 0.12 ||
        (unifyBgActive && sampleUnifyAt(px, py) > 0.3)
      ) {
        keptPoints.push(px, py);
      }
    }

    points.length = 0;
    for (let i = 0; i < grid.length; i++) {
      grid[i] = undefined as unknown as number[];
    }
    for (let i = 0; i < keptPoints.length; i += 2) {
      insertPoint(keptPoints[i], keptPoints[i + 1]);
    }

    const detailNorm = Math.max(0, Math.min(1, (params.detailIntensity ?? 62) / 100));
    const cellW = width / brushWidth;
    const cellH = height / brushHeight;
    const detailArea = detailCells * cellW * cellH;

    // Exponential spacing inside selected zone:
    // 0% -> ~1.45*avgSpacing (visibly larger facets); 62% -> crisp facial detail; 100% -> ~2.1px micro-facets
    const maxZoneR = Math.max(14, avgSpacing * 1.45);
    const minZoneR = Math.max(2.1, avgSpacing * 0.08);
    const zoneBaseR = maxZoneR * Math.pow(minZoneR / maxZoneR, detailNorm);

    const detailQuota = Math.min(
      2200,
      Math.max(4, Math.round((detailArea / (zoneBaseR * zoneBaseR)) * 0.85))
    );

    let addedDetail = 0;
    const maxDetailAttempts = detailQuota * 24;

    for (let attempt = 0; attempt < maxDetailAttempts && addedDetail < detailQuota; attempt++) {
      const pick = Math.floor(detailRng() * detailCells) * 3;
      const bx = detailCoords[pick];
      const by = detailCoords[pick + 1];
      const bVal = detailCoords[pick + 2];

      const px = Math.min(width - 2, Math.max(2, (bx + detailRng()) * cellW));
      const py = Math.min(height - 2, Math.max(2, (by + detailRng()) * cellH));
      const acceptRoll = detailRng();
      if (unifyBgActive && sampleUnifyAt(px, py) > 0.3) continue;

      const ix = Math.floor(px);
      const iy = Math.floor(py);
      const g = sobel[iy * width + ix];

      const acceptProb = Math.min(1, 0.35 + g * 0.65 + bVal * 0.45);
      if (acceptRoll > acceptProb) continue;

      const minR = Math.max(
        2.0,
        zoneBaseR * (1.06 - g * 0.24 - Math.max(0, bVal - 0.1) * 0.12)
      );
      if (!isTooClose(px, py, minR)) {
        insertPoint(px, py);
        addedDetail++;
      }
    }
  }

  // Step 4: Delaunay triangulation
  const delaunay = new Delaunator(points);
  const triIndices = delaunay.triangles;
  const triangles: TriangleData[] = [];

  const samplePixel = (fx: number, fy: number): [number, number, number] => {
    const x = Math.min(width - 1, Math.max(0, Math.round(fx)));
    const y = Math.min(height - 1, Math.max(0, Math.round(fy)));
    const off = (y * width + x) * 4;
    return [pixels[off], pixels[off + 1], pixels[off + 2]];
  };

  // Precompute smooth 96x96 portrait elevation field for 3D triangle normal crystal lighting (<0.2ms)
  const elevSize = 96;
  const rawElev = new Float32Array(elevSize * elevSize);
  for (let ey = 0; ey < elevSize; ey++) {
    const py = Math.min(height - 1, Math.floor(((ey + 0.5) / elevSize) * height));
    const pRow = py * width;
    const eRow = ey * elevSize;
    for (let ex = 0; ex < elevSize; ex++) {
      const px = Math.min(width - 1, Math.floor(((ex + 0.5) / elevSize) * width));
      const off = (pRow + px) * 4;
      rawElev[eRow + ex] =
        (pixels[off] * 0.299 + pixels[off + 1] * 0.587 + pixels[off + 2] * 0.114) / 255;
    }
  }
  const tmpElev = new Float32Array(elevSize * elevSize);
  const elevField = new Float32Array(elevSize * elevSize);
  const eRad = 3;
  for (let y = 0; y < elevSize; y++) {
    const row = y * elevSize;
    for (let x = 0; x < elevSize; x++) {
      let s = 0;
      let c = 0;
      for (let k = Math.max(0, x - eRad); k <= Math.min(elevSize - 1, x + eRad); k++) {
        s += rawElev[row + k];
        c++;
      }
      tmpElev[row + x] = s / c;
    }
  }
  for (let x = 0; x < elevSize; x++) {
    for (let y = 0; y < elevSize; y++) {
      let s = 0;
      let c = 0;
      for (let k = Math.max(0, y - eRad); k <= Math.min(elevSize - 1, y + eRad); k++) {
        s += tmpElev[k * elevSize + x];
        c++;
      }
      elevField[y * elevSize + x] = s / c;
    }
  }
  const sampleElev = (fx: number, fy: number): number => {
    const gx = Math.min(elevSize - 1, Math.max(0, Math.floor((fx / width) * elevSize)));
    const gy = Math.min(elevSize - 1, Math.max(0, Math.floor((fy / height) * elevSize)));
    return elevField[gy * elevSize + gx];
  };
  const elevHeightScale = avgSpacing * 1.45;

  const triUnifyWeights: number[] = [];
  const triFacetTilts: number[] = [];

  for (let i = 0; i < triIndices.length; i += 3) {
    const i0 = triIndices[i] * 2;
    const i1 = triIndices[i + 1] * 2;
    const i2 = triIndices[i + 2] * 2;

    const x0 = points[i0];
    const y0 = points[i0 + 1];
    const x1 = points[i1];
    const y1 = points[i1 + 1];
    const x2 = points[i2];
    const y2 = points[i2 + 1];

    const z0 = sampleElev(x0, y0) * elevHeightScale;
    const z1 = sampleElev(x1, y1) * elevHeightScale;
    const z2 = sampleElev(x2, y2) * elevHeightScale;
    const ux = x1 - x0;
    const uy = y1 - y0;
    const uz = z1 - z0;
    const vx = x2 - x0;
    const vy = y2 - y0;
    const vz = z2 - z0;
    const crossZ = ux * vy - uy * vx;
    const signZ = crossZ >= 0 ? 1 : -1;
    const nx = (uy * vz - uz * vy) * signZ;
    const ny = (uz * vx - ux * vz) * signZ;
    const nz = Math.abs(crossZ) + 1e-4;
    const invN = 1 / Math.hypot(nx, ny, nz);
    const lambert = (nx * -0.55 + ny * -0.62 + nz * 0.56) * invN - 0.56;
    const edgeAngle = Math.atan2(uy, ux);
    const prismWave = Math.sin(edgeAngle * 3.0 + (x0 + y0) * 0.015) * 0.24;
    const rawTilt = Math.max(-1, Math.min(1, lambert * 1.95 + prismWave));

    const cx = (x0 + x1 + x2) / 3;
    const cy = (y0 + y1 + y2) / 3;

    const m0x = (cx + x0) * 0.5;
    const m0y = (cy + y0) * 0.5;
    const m1x = (cx + x1) * 0.5;
    const m1y = (cy + y1) * 0.5;
    const m2x = (cx + x2) * 0.5;
    const m2y = (cy + y2) * 0.5;

    if (unifyBgActive && unifyTargetLab) {
      const uC = sampleUnifyAt(cx, cy);
      const u0 = sampleUnifyAt(m0x, m0y);
      const u1 = sampleUnifyAt(m1x, m1y);
      const u2 = sampleUnifyAt(m2x, m2y);
      const avgU = (uC * 2 + u0 + u1 + u2) / 5;

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let wSum = 0;

      const isPetEdge = avgU < 0.28 && (uC > 0.42 || u0 > 0.42 || u1 > 0.42 || u2 > 0.42);
      const addSample = (px: number, py: number, uVal: number, weight: number) => {
        if (isPetEdge && uVal > 0.42) return;
        const p = samplePixel(px, py);
        sumR += p[0] * weight;
        sumG += p[1] * weight;
        sumB += p[2] * weight;
        wSum += weight;
      };

      addSample(cx, cy, uC, 2);
      addSample(m0x, m0y, u0, 1);
      addSample(m1x, m1y, u1, 1);
      addSample(m2x, m2y, u2, 1);

      let avgR = Math.round(sumR / Math.max(1, wSum));
      let avgG = Math.round(sumG / Math.max(1, wSum));
      let avgB = Math.round(sumB / Math.max(1, wSum));

      const effU = Math.max(uC * 0.96, avgU);
      const tU = Math.max(0, Math.min(1, (effU - 0.03) / 0.24));
      const smoothU = tU * tU * (3 - 2 * tU);
      const blend = Math.min(1, smoothU * unifyStrengthNorm);

      if (blend > 0.01) {
        const origLab = rgbToLab(avgR, avgG, avgB);
        const outRgb = labToRgb(
          origLab.L * (1 - blend) + unifyTargetLab.L * blend,
          origLab.a * (1 - blend) + unifyTargetLab.a * blend,
          origLab.b * (1 - blend) + unifyTargetLab.b * blend
        );
        avgR = outRgb.r;
        avgG = outRgb.g;
        avgB = outRgb.b;
      }

      triangles.push({
        x0,
        y0,
        x1,
        y1,
        x2,
        y2,
        r: avgR,
        g: avgG,
        b: avgB,
        isUnifiedBg: smoothU >= 0.45,
      });
      triUnifyWeights.push(blend);
      triFacetTilts.push(rawTilt * (1 - blend * 0.92));
      continue;
    }

    const pC = samplePixel(cx, cy);
    const p0 = samplePixel(m0x, m0y);
    const p1 = samplePixel(m1x, m1y);
    const p2 = samplePixel(m2x, m2y);

    const avgR = Math.round((pC[0] * 2 + p0[0] + p1[0] + p2[0]) / 5);
    const avgG = Math.round((pC[1] * 2 + p0[1] + p1[1] + p2[1]) / 5);
    const avgB = Math.round((pC[2] * 2 + p0[2] + p1[2] + p2[2]) / 5);

    triangles.push({
      x0,
      y0,
      x1,
      y1,
      x2,
      y2,
      r: avgR,
      g: avgG,
      b: avgB,
    });
    triUnifyWeights.push(0);
    triFacetTilts.push(rawTilt);
  }

  // Step 5B: Foreground-anchored Tone Histogram + Master Palette & 3D Facet Sculpting (ALL 8 palettes!)
  if (triangles.length > 0) {
    const sampleGrid = 48;
    const fgL: number[] = [];
    const allL: number[] = [];
    let fgWarmth = 0;
    let allWarmth = 0;

    for (let gy = 0; gy < sampleGrid; gy++) {
      const py = Math.min(height - 1, Math.floor(((gy + 0.5) / sampleGrid) * height));
      for (let gx = 0; gx < sampleGrid; gx++) {
        const px = Math.min(width - 1, Math.floor(((gx + 0.5) / sampleGrid) * width));
        const off = (py * width + px) * 4;
        const lab = rgbToLab(pixels[off], pixels[off + 1], pixels[off + 2]);
        const warmth = lab.a * 0.65 + lab.b * 0.85;
        allL.push(lab.L);
        allWarmth += warmth;
        if (!unifyBgActive || sampleUnifyAt(px, py) < 0.45) {
          fgL.push(lab.L);
          fgWarmth += warmth;
        }
      }
    }

    const useFg = fgL.length >= 24;
    const lVals = Float32Array.from(useFg ? fgL : allL);
    const warmthAvg = useFg ? fgWarmth / fgL.length : allWarmth / Math.max(1, allL.length);

    lVals.sort();
    const minIdx = Math.floor(lVals.length * 0.02);
    const maxIdx = Math.min(lVals.length - 1, Math.floor(lVals.length * 0.98));

    const toneCtx: PaletteToneContext = {
      minL: lVals[minIdx],
      maxL: Math.max(lVals[minIdx] + 20, lVals[maxIdx]),
      avgWarmth: warmthAvg,
    };

    const baseFinish: PolyFinishParams = {
      facetRelief: params.facetRelief ?? 38,
      colorVibrance: params.colorVibrance ?? 58,
      tonalContrast: params.tonalContrast ?? 52,
    };
    const glazeOpacity = params.paletteOpacity ?? 84;

    const unifiedFinalRgb = unifyTargetRgb
      ? params.unifyBgTone !== 'exterior'
        ? unifyTargetRgb
        : params.palette === 'natural'
          ? applyPolySculpturalFinish(unifyTargetRgb, toneCtx, { ...baseFinish, facetTilt: 0 })
          : mapColorToPalette(
              unifyTargetRgb.r,
              unifyTargetRgb.g,
              unifyTargetRgb.b,
              params.palette,
              toneCtx,
              0.5,
              0.5,
              glazeOpacity,
              { ...baseFinish, facetTilt: 0 }
            )
      : null;

    for (let i = 0; i < triangles.length; i++) {
      const t = triangles[i];
      const uBlend = triUnifyWeights[i] ?? 0;
      const triFinish: PolyFinishParams = {
        ...baseFinish,
        facetTilt: triFacetTilts[i] ?? 0,
      };

      const mapped = mapColorToPalette(
        t.r,
        t.g,
        t.b,
        params.palette,
        toneCtx,
        0.5,
        0.5,
        glazeOpacity,
        triFinish
      );

      if (unifiedFinalRgb && uBlend > 0.01) {
        t.r = Math.round(mapped.r * (1 - uBlend) + unifiedFinalRgb.r * uBlend);
        t.g = Math.round(mapped.g * (1 - uBlend) + unifiedFinalRgb.g * uBlend);
        t.b = Math.round(mapped.b * (1 - uBlend) + unifiedFinalRgb.b * uBlend);
      } else {
        t.r = mapped.r;
        t.g = mapped.g;
        t.b = mapped.b;
      }
    }
  }

  // Step 6: Optional Paint by Numbers CIE Lab K-Means++ quantization (100% focused on the pet!)
  let pbnPalette: PaletteColorEntry[] = [];
  if (computePbn) {
    const pbnResult = quantizePaintByNumbers(triangles, params.pbnColors, params.seed);
    pbnPalette = pbnResult.palette;
  }

  const response: WorkerResponse = {
    requestId,
    width,
    height,
    triangles,
    pbnPalette,
    computeTimeMs: Math.round(performance.now() - start),
  };

  self.postMessage(response);
};

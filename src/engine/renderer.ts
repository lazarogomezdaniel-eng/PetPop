import { rgbToHex } from './palettes';
import type { EraseBgFill, StudioMode, TriangleData } from './types';

export const ERASE_BG_FILL_HEX: Record<EraseBgFill, string | null> = {
  transparent: null,
  night: '#0b0d13',
  black: '#000000',
  white: '#FFFFFF',
  paper: '#F4EFE6',
};

export interface RenderEraseOptions {
  eraseMask?: Float32Array | null;
  eraseMaskSize?: number;
  eraseOpacity?: number; // 0 .. 1
  eraseBgFill?: EraseBgFill;
  showCheckerboard?: boolean;
}

export interface RenderOptions extends RenderEraseOptions {
  triangles: TriangleData[];
  width: number;
  height: number;
  mode: StudioMode;
  showMesh: boolean;
  pbnShowColorRef?: boolean;
  highlightPbnIndex?: number | null;
  watermarkText?: string;
}

export function hasActiveEraseMask(
  eraseMask?: Float32Array | null,
  eraseOpacity = 1
): boolean {
  if (!eraseMask || eraseMask.length === 0 || eraseOpacity <= 0.004) return false;
  for (let i = 0; i < eraseMask.length; i++) {
    if (eraseMask[i] > 0.005) return true;
  }
  return false;
}

export function drawStudioCheckerboard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tileSize = 14
): void {
  const step = Math.max(8, Math.round(tileSize));
  ctx.fillStyle = '#10141f';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1b2234';
  for (let y = 0, ry = 0; y < h; y += step, ry++) {
    const ch = Math.min(step, h - y);
    for (let x = (ry % 2 === 0 ? step : 0); x < w; x += step * 2) {
      ctx.fillRect(x, y, Math.min(step, w - x), ch);
    }
  }
}

export function updateEraseAlphaCanvas(
  eraseMask: Float32Array,
  maskSize: number,
  eraseOpacity: number,
  targetCanvas?: HTMLCanvasElement | null
): HTMLCanvasElement {
  const c = targetCanvas ?? document.createElement('canvas');
  if (c.width !== maskSize || c.height !== maskSize) {
    c.width = maskSize;
    c.height = maskSize;
  }
  const mCtx = c.getContext('2d');
  if (!mCtx) return c;

  const imgData = mCtx.createImageData(maskSize, maskSize);
  const data = imgData.data;
  const total = maskSize * maskSize;
  const op = Math.max(0, Math.min(1, eraseOpacity));

  for (let i = 0; i < total; i++) {
    const a = Math.max(0, Math.min(1, (eraseMask[i] ?? 0) * op));
    const p = i * 4;
    data[p] = 0;
    data[p + 1] = 0;
    data[p + 2] = 0;
    data[p + 3] = Math.round(a * 255);
  }
  mCtx.putImageData(imgData, 0, 0);
  return c;
}

/**
 * Fast <1ms compositor used by StudioCanvas for 60fps live background erasing/restoring
 * without re-rasterizing the underlying Low-Poly triangle geometry!
 */
export function compositeBaseWithEraseMask(
  ctx: CanvasRenderingContext2D,
  baseCanvas: HTMLCanvasElement,
  targetW: number,
  targetH: number,
  eraseMask: Float32Array | null | undefined,
  eraseMaskSize: number,
  eraseOpacity: number,
  eraseBgFill: EraseBgFill,
  showCheckerboard: boolean,
  scratchLayerCanvas?: HTMLCanvasElement | null,
  scratchAlphaCanvas?: HTMLCanvasElement | null
): void {
  if (!hasActiveEraseMask(eraseMask, eraseOpacity) || !eraseMask || eraseMaskSize <= 0) {
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(baseCanvas, 0, 0, targetW, targetH);
    return;
  }

  const layer = scratchLayerCanvas ?? document.createElement('canvas');
  if (layer.width !== targetW || layer.height !== targetH) {
    layer.width = targetW;
    layer.height = targetH;
  }
  const lCtx = layer.getContext('2d');
  if (!lCtx) return;

  lCtx.clearRect(0, 0, targetW, targetH);
  lCtx.drawImage(baseCanvas, 0, 0, targetW, targetH);

  const alphaCanvas = updateEraseAlphaCanvas(
    eraseMask,
    eraseMaskSize,
    eraseOpacity,
    scratchAlphaCanvas
  );

  lCtx.save();
  lCtx.globalCompositeOperation = 'destination-out';
  lCtx.imageSmoothingEnabled = true;
  lCtx.imageSmoothingQuality = 'high';
  lCtx.drawImage(alphaCanvas, 0, 0, targetW, targetH);
  lCtx.restore();

  ctx.clearRect(0, 0, targetW, targetH);
  const fillHex = ERASE_BG_FILL_HEX[eraseBgFill];
  if (fillHex) {
    ctx.fillStyle = fillHex;
    ctx.fillRect(0, 0, targetW, targetH);
  } else if (showCheckerboard) {
    drawStudioCheckerboard(
      ctx,
      targetW,
      targetH,
      Math.max(10, Math.round(Math.min(targetW, targetH) / 38))
    );
  }

  ctx.drawImage(layer, 0, 0, targetW, targetH);
}

function drawColorTrianglesRaw(
  ctx: CanvasRenderingContext2D,
  targetWidth: number,
  targetHeight: number,
  triangles: TriangleData[],
  width: number,
  height: number,
  mode: StudioMode,
  showMesh: boolean,
  pbnShowColorRef: boolean
): void {
  const scaleX = targetWidth / width;
  const scaleY = targetHeight / height;
  const scale = (scaleX + scaleY) * 0.5;

  ctx.fillStyle = '#F8F7F4';
  ctx.fillRect(0, 0, targetWidth, targetHeight);

  ctx.lineJoin = 'round';
  const seamStroke = Math.max(0.65, 0.75 * scale);

  for (let i = 0; i < triangles.length; i++) {
    const t = triangles[i];
    const usePbnColor = mode === 'pbn' && pbnShowColorRef && t.pbnR !== undefined;
    const r = usePbnColor ? (t.pbnR ?? t.r) : t.r;
    const g = usePbnColor ? (t.pbnG ?? t.g) : t.g;
    const b = usePbnColor ? (t.pbnB ?? t.b) : t.b;

    const color = rgbToHex(r, g, b);

    ctx.beginPath();
    ctx.moveTo(t.x0 * scaleX, t.y0 * scaleY);
    ctx.lineTo(t.x1 * scaleX, t.y1 * scaleY);
    ctx.lineTo(t.x2 * scaleX, t.y2 * scaleY);
    ctx.closePath();

    ctx.fillStyle = color;
    ctx.fill();

    ctx.strokeStyle = color;
    ctx.lineWidth = seamStroke;
    ctx.stroke();

    if (showMesh) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = Math.max(0.45, 0.55 * scale);
      ctx.stroke();
    }
  }
}

/**
 * Renders the triangulated artwork onto a Canvas 2D context at any scale,
 * including non-destructive background erasing (transparent alpha or studio backdrop fill).
 */
export function renderTrianglesToCanvas(
  ctx: CanvasRenderingContext2D,
  targetWidth: number,
  targetHeight: number,
  options: RenderOptions
): void {
  const {
    triangles,
    width,
    height,
    mode,
    showMesh,
    pbnShowColorRef = false,
    highlightPbnIndex = null,
    watermarkText,
    eraseMask,
    eraseMaskSize = 0,
    eraseOpacity = 1,
    eraseBgFill = 'transparent',
    showCheckerboard = false,
  } = options;

  if (width <= 0 || height <= 0) return;

  const scaleX = targetWidth / width;
  const scaleY = targetHeight / height;
  const scale = (scaleX + scaleY) * 0.5;
  const eraseActive = hasActiveEraseMask(eraseMask, eraseOpacity) && eraseMaskSize > 0;

  const isTriangleErasedLive = (t: TriangleData): boolean => {
    if (t.isErasedBg) return true;
    if (!eraseActive || !eraseMask) return false;
    const cx = (t.x0 + t.x1 + t.x2) / 3;
    const cy = (t.y0 + t.y1 + t.y2) / 3;
    const gx = Math.min(eraseMaskSize - 1, Math.max(0, Math.floor((cx / width) * eraseMaskSize)));
    const gy = Math.min(eraseMaskSize - 1, Math.max(0, Math.floor((cy / height) * eraseMaskSize)));
    return eraseMask[gy * eraseMaskSize + gx] * eraseOpacity >= 0.5;
  };

  ctx.save();
  ctx.clearRect(0, 0, targetWidth, targetHeight);

  if (mode === 'pbn' && !pbnShowColorRef) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (let i = 0; i < triangles.length; i++) {
      const t = triangles[i];
      if (isTriangleErasedLive(t)) continue;

      const x0 = t.x0 * scaleX;
      const y0 = t.y0 * scaleY;
      const x1 = t.x1 * scaleX;
      const y1 = t.y1 * scaleY;
      const x2 = t.x2 * scaleX;
      const y2 = t.y2 * scaleY;

      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.closePath();

      if (highlightPbnIndex !== null && t.pbnIndex === highlightPbnIndex && t.pbnR !== undefined) {
        ctx.fillStyle = `rgba(${t.pbnR}, ${t.pbnG}, ${t.pbnB}, 0.88)`;
        ctx.fill();
      } else if (highlightPbnIndex !== null) {
        ctx.fillStyle = '#FAFAFA';
        ctx.fill();
      }

      ctx.strokeStyle =
        highlightPbnIndex !== null && t.pbnIndex === highlightPbnIndex ? '#18181B' : '#94A3B8';
      ctx.lineWidth = Math.max(0.6, 0.8 * scale);
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < triangles.length; i++) {
      const t = triangles[i];
      if (isTriangleErasedLive(t)) continue;
      if (!t.pbnIndex || t.incenterX === undefined || t.incenterY === undefined || !t.inradius) {
        continue;
      }

      const scaledInradius = t.inradius * scale;
      if (scaledInradius < 3.4) continue;

      const label = String(t.pbnIndex);
      const digitFactor = label.length > 1 ? 0.84 : 1.05;
      const fontSize = Math.max(5.5, Math.min(14 * scale, scaledInradius * digitFactor));

      const isHighlighted = highlightPbnIndex !== null && t.pbnIndex === highlightPbnIndex;
      if (isHighlighted && t.pbnR !== undefined && t.pbnG !== undefined && t.pbnB !== undefined) {
        const lum = 0.2126 * t.pbnR + 0.7152 * t.pbnG + 0.0722 * t.pbnB;
        ctx.fillStyle = lum > 140 ? '#18181B' : '#FFFFFF';
      } else {
        ctx.fillStyle = highlightPbnIndex !== null ? '#CBD5E1' : '#475569';
      }

      ctx.font = `500 ${fontSize.toFixed(1)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(label, t.incenterX * scaleX, t.incenterY * scaleY + fontSize * 0.04);
    }
  } else if (!eraseActive) {
    drawColorTrianglesRaw(
      ctx,
      targetWidth,
      targetHeight,
      triangles,
      width,
      height,
      mode,
      showMesh,
      pbnShowColorRef
    );
  } else {
    const baseCanvas = document.createElement('canvas');
    baseCanvas.width = targetWidth;
    baseCanvas.height = targetHeight;
    const baseCtx = baseCanvas.getContext('2d');
    if (baseCtx) {
      drawColorTrianglesRaw(
        baseCtx,
        targetWidth,
        targetHeight,
        triangles,
        width,
        height,
        mode,
        showMesh,
        pbnShowColorRef
      );
      compositeBaseWithEraseMask(
        ctx,
        baseCanvas,
        targetWidth,
        targetHeight,
        eraseMask,
        eraseMaskSize,
        eraseOpacity,
        eraseBgFill,
        showCheckerboard
      );
    }
  }

  if (watermarkText) {
    ctx.save();
    ctx.translate(targetWidth / 2, targetHeight / 2);
    ctx.rotate(-Math.PI / 6);
    const wmSize = Math.max(18, Math.round(targetWidth * 0.045));
    ctx.font = `600 ${wmSize}px "Fraunces", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const stepX = wmSize * 9;
    const stepY = wmSize * 5.2;
    const cols = Math.ceil((targetWidth * 1.6) / stepX);
    const rows = Math.ceil((targetHeight * 1.6) / stepY);

    for (let ry = -rows; ry <= rows; ry++) {
      for (let rx = -cols; rx <= cols; rx++) {
        const px = rx * stepX + (ry % 2 === 0 ? 0 : stepX * 0.5);
        const py = ry * stepY;
        ctx.fillStyle =
          mode === 'pbn' && !pbnShowColorRef ? 'rgba(24,24,27,0.09)' : 'rgba(255,255,255,0.22)';
        ctx.fillText(watermarkText, px, py);
      }
    }
    ctx.restore();
  }

  ctx.restore();
}

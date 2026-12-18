import React, { useCallback, useEffect, useRef, useState } from 'react';
import { exportCanvasNativeOrWeb } from '../lib/capacitorBridge';
import {
  createDisplaceTearEngine,
  type DisplaceCollageParams,
} from '../utils/displaceTearEngine';
import type { BrushPolarity } from '../engine/types';

interface DisplaceTearCanvasProps {
  sourceImage: HTMLImageElement | null;
  workWidth: number;
  workHeight: number;
  params: DisplaceCollageParams;
  focalOrigin: { x: number; y: number };
  onFocalOriginChange?: (origin: { x: number; y: number }) => void;
  transparencyMaskRef: React.MutableRefObject<Float32Array>;
  maskSize: number;
  maskVersion: number;
  brushActive: boolean;
  brushPolarity: BrushPolarity;
  brushRadiusNorm: number;
  brushTransparency: number;
  showMask: boolean;
  onBrushStrokeStart?: () => void;
  onBrushStrokeEnd?: () => void;
  showOriginal: boolean;
  splitCompare: boolean;
  splitPos: number;
  onSplitPosChange: (pos: number) => void;
  onFileDrop: (file: File) => void;
  dropHintText: string;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dstW: number,
  dstH: number
) {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const imgRatio = srcW / srcH;
  const dstRatio = dstW / dstH;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (imgRatio > dstRatio) {
    sw = srcH * dstRatio;
    sx = (srcW - sw) * 0.5;
  } else {
    sh = srcW / dstRatio;
    sy = (srcH - sh) * 0.5;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dstW, dstH);
}

export function buildTearMaskCanvas(
  mask: Float32Array | null | undefined,
  maskSize: number,
  brushTransparency: number
): { canvas: HTMLCanvasElement | null; hasMask: boolean } {
  if (!mask || mask.length === 0 || brushTransparency <= 0.01) {
    return { canvas: null, hasMask: false };
  }
  let hasMask = false;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] > 0.02) {
      hasMask = true;
      break;
    }
  }
  if (!hasMask) return { canvas: null, hasMask: false };

  const mc = document.createElement('canvas');
  mc.width = maskSize;
  mc.height = maskSize;
  const mCtx = mc.getContext('2d');
  if (!mCtx) return { canvas: null, hasMask: false };
  const imgData = mCtx.createImageData(maskSize, maskSize);
  const d = imgData.data;
  for (let i = 0; i < mask.length; i++) {
    const a = Math.round(Math.min(1, Math.max(0, mask[i] * brushTransparency)) * 255);
    const p = i * 4;
    d[p] = 255;
    d[p + 1] = 255;
    d[p + 2] = 255;
    d[p + 3] = a;
  }
  mCtx.putImageData(imgData, 0, 0);
  return { canvas: mc, hasMask: true };
}

export const DisplaceTearCanvas: React.FC<DisplaceTearCanvasProps> = ({
  sourceImage,
  workWidth,
  workHeight,
  params,
  focalOrigin,
  onFocalOriginChange,
  transparencyMaskRef,
  maskSize,
  maskVersion,
  brushActive,
  brushPolarity,
  brushRadiusNorm,
  brushTransparency,
  showMask,
  onBrushStrokeStart,
  onBrushStrokeEnd,
  showOriginal,
  splitCompare,
  splitPos,
  onSplitPosChange,
  onFileDrop,
  dropHintText,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ReturnType<typeof createDisplaceTearEngine> | null>(null);
  const overlayMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cursorNormRef = useRef<{ x: number; y: number } | null>(null);
  const lastPaintNormRef = useRef<{ x: number; y: number } | null>(null);
  const strokeRafRef = useRef<number | null>(null);

  const [draggingSplit, setDraggingSplit] = useState(false);
  const [draggingOrigin, setDraggingOrigin] = useState(false);
  const [paintingBrush, setPaintingBrush] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const renderMain = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sourceImage) return;
    canvas.width = workWidth;
    canvas.height = workHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (showOriginal) {
      ctx.clearRect(0, 0, workWidth, workHeight);
      drawCoverImage(ctx, sourceImage, workWidth, workHeight);
      return;
    }

    if (!engineRef.current) {
      engineRef.current = createDisplaceTearEngine();
    }

    const { canvas: maskCanvas, hasMask } = buildTearMaskCanvas(
      transparencyMaskRef.current,
      maskSize,
      brushTransparency
    );

    engineRef.current.render(canvas, sourceImage, params, focalOrigin, {
      transparencyMaskCanvas: maskCanvas,
      hasTransparencyMask: hasMask,
      showMaskOverlay: false,
      splitRatio: splitCompare ? splitPos : null,
    });

    if (splitCompare) {
      const splitX = Math.round(workWidth * splitPos);
      ctx.save();
      ctx.strokeStyle = '#5fa4f9';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(splitX, 0);
      ctx.lineTo(splitX, workHeight);
      ctx.stroke();
      ctx.restore();
    }
  }, [
    sourceImage,
    workWidth,
    workHeight,
    params,
    focalOrigin,
    transparencyMaskRef,
    maskSize,
    brushTransparency,
    showOriginal,
    splitCompare,
    splitPos,
  ]);

  const drawOverlay = useCallback(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    if (overlay.width !== workWidth || overlay.height !== workHeight) {
      overlay.width = workWidth;
      overlay.height = workHeight;
    }
    const oCtx = overlay.getContext('2d');
    if (!oCtx) return;
    oCtx.clearRect(0, 0, workWidth, workHeight);

    if (showOriginal || splitCompare) return;

    const mask = transparencyMaskRef.current;
    if (showMask) {
      let mc = overlayMaskCanvasRef.current;
      if (!mc) {
        mc = document.createElement('canvas');
        overlayMaskCanvasRef.current = mc;
      }
      if (mc.width !== maskSize || mc.height !== maskSize) {
        mc.width = maskSize;
        mc.height = maskSize;
      }
      const mCtx = mc.getContext('2d');
      if (mCtx) {
        const imgData = mCtx.createImageData(maskSize, maskSize);
        const d = imgData.data;
        for (let i = 0; i < mask.length; i++) {
          const val = mask[i];
          if (val > 0.04) {
            const p = i * 4;
            d[p] = 95;
            d[p + 1] = 164;
            d[p + 2] = 249;
            d[p + 3] = Math.round(Math.min(1, val) * 115);
          }
        }
        mCtx.putImageData(imgData, 0, 0);
        oCtx.save();
        oCtx.imageSmoothingEnabled = true;
        oCtx.drawImage(mc, 0, 0, workWidth, workHeight);
        oCtx.restore();
      }
    }

    const pointer = cursorNormRef.current;
    if (brushActive && pointer) {
      const cx = pointer.x * workWidth;
      const cy = pointer.y * workHeight;
      const rad = Math.max(8, brushRadiusNorm * Math.min(workWidth, workHeight));
      oCtx.save();
      oCtx.strokeStyle = brushPolarity === 'add' ? '#5fa4f9' : '#f59f33';
      oCtx.lineWidth = 2.4;
      oCtx.setLineDash(brushPolarity === 'add' ? [] : [6, 4]);
      oCtx.beginPath();
      oCtx.arc(cx, cy, rad, 0, Math.PI * 2);
      oCtx.stroke();

      oCtx.strokeStyle = 'rgba(0,0,0,0.45)';
      oCtx.lineWidth = 1;
      oCtx.setLineDash([]);
      oCtx.beginPath();
      oCtx.arc(cx, cy, Math.max(2, rad - 2), 0, Math.PI * 2);
      oCtx.stroke();
      oCtx.restore();
    }
  }, [
    workWidth,
    workHeight,
    showOriginal,
    splitCompare,
    transparencyMaskRef,
    showMask,
    maskSize,
    brushActive,
    brushRadiusNorm,
    brushPolarity,
  ]);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      renderMain();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [renderMain, maskVersion]);

  useEffect(() => {
    drawOverlay();
  }, [drawOverlay, maskVersion]);

  useEffect(() => {
    return () => {
      if (strokeRafRef.current !== null) {
        cancelAnimationFrame(strokeRafRef.current);
      }
    };
  }, []);

  const scheduleMainRedraw = () => {
    if (strokeRafRef.current !== null) return;
    strokeRafRef.current = requestAnimationFrame(() => {
      strokeRafRef.current = null;
      renderMain();
    });
  };

  const paintBrushAt = (nx: number, ny: number) => {
    const mask = transparencyMaskRef.current;
    const radCells = Math.max(2, brushRadiusNorm * maskSize);
    const r2 = radCells * radCells;
    const cx = nx * maskSize;
    const cy = ny * maskSize;
    const x0 = Math.max(0, Math.floor(cx - radCells));
    const x1 = Math.min(maskSize - 1, Math.ceil(cx + radCells));
    const y0 = Math.max(0, Math.floor(cy - radCells));
    const y1 = Math.min(maskSize - 1, Math.ceil(cy + radCells));

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 <= r2) {
          const falloff = Math.pow(1 - Math.sqrt(d2) / radCells, 1.45);
          const idx = y * maskSize + x;
          if (brushPolarity === 'add') {
            mask[idx] = Math.min(1, mask[idx] + falloff * 0.55);
          } else {
            mask[idx] = Math.max(0, mask[idx] - falloff * 0.65);
          }
        }
      }
    }
  };

  const getNormFromPointer = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  const updateSplitFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const norm = Math.max(0.05, Math.min(0.95, (clientX - rect.left) / rect.width));
    onSplitPosChange(norm);
  };

  return (
    <div
      ref={containerRef}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) {
          onFileDrop(file);
        }
      }}
      onPointerDown={(e) => {
        if (splitCompare) {
          setDraggingSplit(true);
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          updateSplitFromClientX(e.clientX);
          return;
        }
        const norm = getNormFromPointer(e.clientX, e.clientY);
        if (!norm || showOriginal) return;

        if (brushActive) {
          onBrushStrokeStart?.();
          setPaintingBrush(true);
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          cursorNormRef.current = norm;
          lastPaintNormRef.current = norm;
          paintBrushAt(norm.x, norm.y);
          drawOverlay();
          scheduleMainRedraw();
          return;
        }

        if (onFocalOriginChange) {
          setDraggingOrigin(true);
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          onFocalOriginChange({
            x: Math.max(0.05, Math.min(0.95, norm.x)),
            y: Math.max(0.05, Math.min(0.95, norm.y)),
          });
        }
      }}
      onPointerMove={(e) => {
        if (splitCompare && draggingSplit) {
          updateSplitFromClientX(e.clientX);
          return;
        }
        const norm = getNormFromPointer(e.clientX, e.clientY);
        if (!norm) return;
        cursorNormRef.current = norm;

        if (brushActive && paintingBrush && !showOriginal) {
          const prev = lastPaintNormRef.current ?? norm;
          const dist = Math.hypot(norm.x - prev.x, norm.y - prev.y);
          const steps = Math.max(1, Math.ceil(dist / Math.max(0.008, brushRadiusNorm * 0.35)));
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            paintBrushAt(prev.x + (norm.x - prev.x) * t, prev.y + (norm.y - prev.y) * t);
          }
          lastPaintNormRef.current = norm;
          drawOverlay();
          scheduleMainRedraw();
          return;
        }

        if (brushActive && !showOriginal) {
          drawOverlay();
        }

        if (draggingOrigin && !showOriginal && onFocalOriginChange) {
          onFocalOriginChange({
            x: Math.max(0.05, Math.min(0.95, norm.x)),
            y: Math.max(0.05, Math.min(0.95, norm.y)),
          });
        }
      }}
      onPointerUp={() => {
        setDraggingSplit(false);
        setDraggingOrigin(false);
        if (paintingBrush) {
          setPaintingBrush(false);
          lastPaintNormRef.current = null;
          onBrushStrokeEnd?.();
          renderMain();
          drawOverlay();
        }
      }}
      onPointerCancel={() => {
        setDraggingSplit(false);
        setDraggingOrigin(false);
        if (paintingBrush) {
          setPaintingBrush(false);
          lastPaintNormRef.current = null;
          onBrushStrokeEnd?.();
        }
      }}
      onPointerLeave={() => {
        cursorNormRef.current = null;
        if (!paintingBrush) drawOverlay();
      }}
      style={{ touchAction: 'none', cursor: brushActive ? 'crosshair' : undefined }}
      className={`relative inline-flex items-center justify-center max-w-full studio-canvas-fit mx-auto rounded-lg overflow-hidden bg-[#07080c] border shadow-2xl ${
        dragOver ? 'border-[#5fa4f9] ring-2 ring-[#5fa4f9]/40' : 'border-[#2b334b]'
      }`}
    >
      <canvas
        ref={canvasRef}
        className="max-w-full studio-canvas-fit w-auto h-auto block"
      />
      <canvas
        ref={overlayRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />
      {dragOver && (
        <div className="absolute inset-0 bg-[#0b0d13]/80 flex items-center justify-center text-xs font-semibold text-[#5fa4f9]">
          {dropHintText}
        </div>
      )}
    </div>
  );
};

export function downloadDisplaceTearPng(
  sourceImage: HTMLImageElement,
  workWidth: number,
  workHeight: number,
  params: DisplaceCollageParams,
  focalOrigin: { x: number; y: number },
  highResScale = 2,
  brushMask?: Float32Array | null,
  maskSize = 128,
  brushTransparency = 1
): void {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(workWidth * highResScale);
  canvas.height = Math.round(workHeight * highResScale);
  const { canvas: maskCanvas, hasMask } = buildTearMaskCanvas(brushMask, maskSize, brushTransparency);
  const engine = createDisplaceTearEngine();
  engine.render(canvas, sourceImage, params, focalOrigin, {
    transparencyMaskCanvas: maskCanvas,
    hasTransparencyMask: hasMask,
  });

  exportCanvasNativeOrWeb(canvas, `poppet-tear-${highResScale}x-${Date.now()}.png`, 'save');
}

export function downloadDisplaceTearStoryPng(
  sourceImage: HTMLImageElement,
  workWidth: number,
  workHeight: number,
  params: DisplaceCollageParams,
  focalOrigin: { x: number; y: number },
  signature: string,
  brushMask?: Float32Array | null,
  maskSize = 128,
  brushTransparency = 1
): void {
  const storyW = 1080;
  const storyH = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = storyW;
  canvas.height = storyH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const bgTop =
    params.grade === 'warm-plate'
      ? '#191410'
      : params.grade === 'original-color'
        ? '#0f121a'
        : '#0c0d11';
  const bgBottom =
    params.grade === 'warm-plate'
      ? '#2b231c'
      : params.grade === 'original-color'
        ? '#1a202e'
        : '#1a1c24';

  const bgGrad = ctx.createLinearGradient(0, 0, storyW * 0.25, storyH);
  bgGrad.addColorStop(0, bgTop);
  bgGrad.addColorStop(1, bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, storyW, storyH);

  const artCanvas = document.createElement('canvas');
  const targetW = 960;
  const targetH = Math.round((targetW * workHeight) / Math.max(1, workWidth));
  const maxArtH = 1480;
  const finalH = Math.min(maxArtH, targetH);
  const finalW = Math.round((finalH * workWidth) / Math.max(1, workHeight));
  artCanvas.width = finalW;
  artCanvas.height = finalH;

  const { canvas: maskCanvas, hasMask } = buildTearMaskCanvas(brushMask, maskSize, brushTransparency);
  const engine = createDisplaceTearEngine();
  engine.render(artCanvas, sourceImage, params, focalOrigin, {
    transparencyMaskCanvas: maskCanvas,
    hasTransparencyMask: hasMask,
  });

  const dx = Math.round((storyW - finalW) / 2);
  const dy = Math.round((storyH - finalH) / 2) - 40;
  ctx.drawImage(artCanvas, dx, dy);

  ctx.fillStyle = '#f0f2f8';
  ctx.font = '600 32px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PopPet · Displace Tear', storyW / 2, dy + finalH + 78);

  ctx.fillStyle = '#9aa2b8';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(signature, storyW / 2, dy + finalH + 116);

  exportCanvasNativeOrWeb(canvas, `poppet-tear-story-${Date.now()}.png`, 'share');
}

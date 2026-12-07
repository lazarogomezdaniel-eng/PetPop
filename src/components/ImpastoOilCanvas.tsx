import React, { useEffect, useRef, useState } from 'react';
import { exportCanvasNativeOrWeb } from '../lib/capacitorBridge';
import type { BrushPolarity } from '../engine/types';
import {
  renderImpastoOilPreview,
  type ImpastoOilConfig,
} from '../utils/impastoOilEffect';

interface ImpastoOilCanvasProps {
  sourceImage: HTMLImageElement | null;
  workWidth: number;
  workHeight: number;
  config: ImpastoOilConfig;
  detailMask: Float32Array;
  maskSize: number;
  maskVersion: number;
  brushActive: boolean;
  brushPolarity: BrushPolarity;
  brushRadiusNorm: number;
  showMask: boolean;
  onBrushPaint: (normX: number, normY: number, polarity: BrushPolarity) => void;
  onBrushStrokeEnd: () => void;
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

export const ImpastoOilCanvas: React.FC<ImpastoOilCanvasProps> = ({
  sourceImage,
  workWidth,
  workHeight,
  config,
  detailMask,
  maskSize,
  maskVersion,
  brushActive,
  brushPolarity,
  brushRadiusNorm,
  showMask,
  onBrushPaint,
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
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [isPainting, setIsPainting] = useState(false);
  const [cursorNorm, setCursorNorm] = useState<{ x: number; y: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Main Impasto Oil render (runs cleanly on config / committed maskVersion change)
  useEffect(() => {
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

    renderImpastoOilPreview(canvas, sourceImage, config, detailMask, maskSize);

    if (splitCompare) {
      const splitX = Math.round(workWidth * splitPos);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, workHeight);
      ctx.clip();
      drawCoverImage(ctx, sourceImage, workWidth, workHeight);
      ctx.restore();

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
    config,
    detailMask,
    maskSize,
    maskVersion,
    showOriginal,
    splitCompare,
    splitPos,
  ]);

  // Lightweight 60fps overlay canvas for painted Eyes/Detail zone + live brush ring
  const drawOverlay = (
    pointer: { x: number; y: number } | null,
    paintingNow: boolean
  ) => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    overlay.width = workWidth;
    overlay.height = workHeight;
    const oCtx = overlay.getContext('2d');
    if (!oCtx) return;
    oCtx.clearRect(0, 0, workWidth, workHeight);

    if (showOriginal || splitCompare) return;

    // Render translucent cyan-blue mask whenever "Ver zona" is toggled or while actively painting
    if (showMask || paintingNow) {
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = maskSize;
      maskCanvas.height = maskSize;
      const mCtx = maskCanvas.getContext('2d');
      if (mCtx) {
        const imgData = mCtx.createImageData(maskSize, maskSize);
        const d = imgData.data;
        for (let i = 0; i < detailMask.length; i++) {
          const val = detailMask[i];
          if (val > 0.04) {
            const p = i * 4;
            d[p] = 95;
            d[p + 1] = 164;
            d[p + 2] = 249;
            d[p + 3] = Math.round(Math.min(1, val) * 120);
          }
        }
        mCtx.putImageData(imgData, 0, 0);
        oCtx.save();
        oCtx.imageSmoothingEnabled = true;
        oCtx.drawImage(maskCanvas, 0, 0, workWidth, workHeight);
        oCtx.restore();
      }
    }

    // Crisp brush cursor ring
    if (brushActive && pointer) {
      const cx = pointer.x * workWidth;
      const cy = pointer.y * workHeight;
      const rad = Math.max(8, brushRadiusNorm * Math.min(workWidth, workHeight));
      oCtx.save();
      oCtx.strokeStyle = brushPolarity === 'add' ? '#5fa4f9' : '#f59f33';
      oCtx.lineWidth = 2.2;
      oCtx.setLineDash(brushPolarity === 'add' ? [] : [5, 4]);
      oCtx.beginPath();
      oCtx.arc(cx, cy, rad, 0, Math.PI * 2);
      oCtx.stroke();
      oCtx.restore();
    }
  };

  useEffect(() => {
    drawOverlay(cursorNorm, isPainting);
  });

  const getPointerNorm = (clientX: number, clientY: number) => {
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
        if (!brushActive || showOriginal) return;
        const pos = getPointerNorm(e.clientX, e.clientY);
        if (!pos) return;
        const effectivePolarity: BrushPolarity = e.altKey
          ? brushPolarity === 'add'
            ? 'subtract'
            : 'add'
          : brushPolarity;
        setIsPainting(true);
        setCursorNorm(pos);
        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        onBrushPaint(pos.x, pos.y, effectivePolarity);
        drawOverlay(pos, true);
      }}
      onPointerMove={(e) => {
        if (splitCompare && draggingSplit) {
          updateSplitFromClientX(e.clientX);
          return;
        }
        const pos = getPointerNorm(e.clientX, e.clientY);
        setCursorNorm(pos);
        if (isPainting && pos && brushActive && !showOriginal) {
          const effectivePolarity: BrushPolarity = e.altKey
            ? brushPolarity === 'add'
              ? 'subtract'
              : 'add'
            : brushPolarity;
          onBrushPaint(pos.x, pos.y, effectivePolarity);
          drawOverlay(pos, true);
        } else {
          drawOverlay(pos, false);
        }
      }}
      onPointerUp={() => {
        setDraggingSplit(false);
        if (isPainting) {
          setIsPainting(false);
          onBrushStrokeEnd();
        }
      }}
      onPointerCancel={() => {
        setDraggingSplit(false);
        if (isPainting) {
          setIsPainting(false);
          onBrushStrokeEnd();
        }
      }}
      onPointerLeave={() => {
        if (!isPainting) setCursorNorm(null);
      }}
      style={{ touchAction: 'none' }}
      className={`relative inline-flex items-center justify-center max-w-full max-h-[50dvh] lg:max-h-[80dvh] mx-auto rounded-lg overflow-hidden bg-[#07080c] border shadow-2xl ${
        dragOver ? 'border-[#5fa4f9] ring-2 ring-[#5fa4f9]/40' : 'border-[#2b334b]'
      } ${brushActive && !splitCompare && !showOriginal ? 'cursor-crosshair' : ''}`}
    >
      <canvas
        ref={canvasRef}
        className="max-w-full max-h-[50dvh] lg:max-h-[80dvh] w-auto h-auto block"
      />
      <canvas
        ref={overlayRef}
        className="pointer-events-none absolute inset-0 w-full h-full block"
      />
      {dragOver && (
        <div className="absolute inset-0 bg-[#0b0d13]/80 flex items-center justify-center text-xs font-semibold text-[#5fa4f9]">
          {dropHintText}
        </div>
      )}
    </div>
  );
};

export function downloadImpastoOilPng(
  sourceImage: HTMLImageElement,
  workWidth: number,
  workHeight: number,
  config: ImpastoOilConfig,
  highResScale = 2,
  detailMask?: Float32Array | null,
  maskSize = 128
): void {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(workWidth * highResScale);
  canvas.height = Math.round(workHeight * highResScale);
  renderImpastoOilPreview(canvas, sourceImage, config, detailMask, maskSize);
  exportCanvasNativeOrWeb(canvas, `poppet-oil-${highResScale}x-${Date.now()}.png`, 'save');
}

export function downloadImpastoOilStoryPng(
  sourceImage: HTMLImageElement,
  workWidth: number,
  workHeight: number,
  config: ImpastoOilConfig,
  signature: string,
  detailMask?: Float32Array | null,
  maskSize = 128
): void {
  const storyW = 1080;
  const storyH = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = storyW;
  canvas.height = storyH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const bgTop =
    config.palette === 'nocturne-cobalt'
      ? '#0d1528'
      : config.palette === 'warm-expressionist'
        ? '#2a1814'
        : '#1a1417';
  const bgBottom =
    config.palette === 'nocturne-cobalt'
      ? '#172744'
      : config.palette === 'warm-expressionist'
        ? '#3f2319'
        : '#2b2225';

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
  renderImpastoOilPreview(artCanvas, sourceImage, config, detailMask, maskSize);

  const dx = Math.round((storyW - finalW) / 2);
  const dy = Math.round((storyH - finalH) / 2) - 40;
  ctx.drawImage(artCanvas, dx, dy);

  ctx.fillStyle = '#f0f2f8';
  ctx.font = '600 32px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PopPet · Impasto Oil', storyW / 2, dy + finalH + 78);

  ctx.fillStyle = '#9aa2b8';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(signature, storyW / 2, dy + finalH + 116);

  exportCanvasNativeOrWeb(canvas, `poppet-oil-story-9x16-${Date.now()}.png`, 'save');
}

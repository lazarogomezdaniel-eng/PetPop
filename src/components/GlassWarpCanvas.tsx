import React, { useEffect, useRef, useState } from 'react';
import {
  renderGlassWarpEffect,
  type FluidDropPoint,
  type GlassWarpOptions,
} from '../utils/glassWarpEffect';

interface GlassWarpCanvasProps {
  sourceImage: HTMLImageElement | null;
  workWidth: number;
  workHeight: number;
  options: GlassWarpOptions;
  animate: boolean;
  showOriginal: boolean;
  splitCompare: boolean;
  splitPos: number;
  onSplitPosChange: (pos: number) => void;
  onAddDropOrigin?: (point: FluidDropPoint) => void;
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

export const GlassWarpCanvas: React.FC<GlassWarpCanvasProps> = ({
  sourceImage,
  workWidth,
  workHeight,
  options,
  animate,
  showOriginal,
  splitCompare,
  splitPos,
  onSplitPosChange,
  onAddDropOrigin,
  onFileDrop,
  dropHintText,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sourceImage) return;

    canvas.width = workWidth;
    canvas.height = workHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawFrame = (timeSec: number) => {
      if (showOriginal) {
        ctx.clearRect(0, 0, workWidth, workHeight);
        drawCoverImage(ctx, sourceImage, workWidth, workHeight);
        return;
      }

      renderGlassWarpEffect(sourceImage, canvas, options, timeSec);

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
    };

    if (!animate || showOriginal) {
      drawFrame(0);
      return;
    }

    let rafId = 0;
    const startTs = performance.now();
    const tick = (now: number) => {
      drawFrame((now - startTs) / 1000);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [sourceImage, workWidth, workHeight, options, animate, showOriginal, splitCompare, splitPos]);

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
        if (!showOriginal && onAddDropOrigin) {
          const rect = containerRef.current?.getBoundingClientRect();
          if (rect && rect.width > 0 && rect.height > 0) {
            const x = Math.max(0.04, Math.min(0.96, (e.clientX - rect.left) / rect.width));
            const y = Math.max(0.04, Math.min(0.96, (e.clientY - rect.top) / rect.height));
            onAddDropOrigin({ x, y });
          }
        }
      }}
      onPointerMove={(e) => {
        if (!splitCompare || !draggingSplit) return;
        updateSplitFromClientX(e.clientX);
      }}
      onPointerUp={() => setDraggingSplit(false)}
      onPointerCancel={() => setDraggingSplit(false)}
      style={{ touchAction: 'none' }}
      className={`relative inline-flex items-center justify-center max-w-full max-h-[50dvh] lg:max-h-[80dvh] mx-auto rounded-lg overflow-hidden bg-[#07080c] border shadow-2xl ${
        dragOver ? 'border-[#5fa4f9] ring-2 ring-[#5fa4f9]/40' : 'border-[#2b334b]'
      } ${!splitCompare && !showOriginal ? 'cursor-crosshair' : ''}`}
    >
      <canvas
        ref={canvasRef}
        className="max-w-full max-h-[50dvh] lg:max-h-[80dvh] w-auto h-auto block"
      />
      {dragOver && (
        <div className="absolute inset-0 bg-[#0b0d13]/80 flex items-center justify-center text-xs font-semibold text-[#5fa4f9]">
          {dropHintText}
        </div>
      )}
    </div>
  );
};

export function downloadGlassWarpPng(
  sourceImage: HTMLImageElement,
  workWidth: number,
  workHeight: number,
  options: GlassWarpOptions,
  highResScale = 2
): void {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(workWidth * highResScale);
  canvas.height = Math.round(workHeight * highResScale);
  renderGlassWarpEffect(sourceImage, canvas, options, 0);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `poppet-fluid-${highResScale}x-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}

export function downloadGlassWarpStoryPng(
  sourceImage: HTMLImageElement,
  workWidth: number,
  workHeight: number,
  options: GlassWarpOptions,
  signature: string
): void {
  const storyW = 1080;
  const storyH = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = storyW;
  canvas.height = storyH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#0b0d13';
  ctx.fillRect(0, 0, storyW, storyH);

  const artCanvas = document.createElement('canvas');
  const targetW = 960;
  const targetH = Math.round((targetW * workHeight) / Math.max(1, workWidth));
  const maxArtH = 1480;
  const finalH = Math.min(maxArtH, targetH);
  const finalW = Math.round((finalH * workWidth) / Math.max(1, workHeight));
  artCanvas.width = finalW;
  artCanvas.height = finalH;
  renderGlassWarpEffect(sourceImage, artCanvas, options, 0);

  const dx = Math.round((storyW - finalW) / 2);
  const dy = Math.round((storyH - finalH) / 2) - 40;
  ctx.drawImage(artCanvas, dx, dy);

  ctx.fillStyle = '#f0f2f8';
  ctx.font = '600 32px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PopPet · Fluid Glass', storyW / 2, dy + finalH + 78);

  ctx.fillStyle = '#9aa2b8';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(signature, storyW / 2, dy + finalH + 116);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `poppet-fluid-story-9x16-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}

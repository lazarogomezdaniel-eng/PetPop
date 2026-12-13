import React, { useEffect, useRef, useState } from 'react';
import { exportCanvasNativeOrWeb } from '../lib/capacitorBridge';
import {
  renderInkSplatterEffect,
  type InkSplatterConfig,
} from '../utils/inkSplatterEffect';

interface InkSplatterCanvasProps {
  sourceImage: HTMLImageElement | null;
  workWidth: number;
  workHeight: number;
  config: InkSplatterConfig;
  onFocalOriginChange?: (origin: { x: number; y: number }) => void;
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

export const InkSplatterCanvas: React.FC<InkSplatterCanvasProps> = ({
  sourceImage,
  workWidth,
  workHeight,
  config,
  onFocalOriginChange,
  showOriginal,
  splitCompare,
  splitPos,
  onSplitPosChange,
  onFileDrop,
  dropHintText,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [draggingOrigin, setDraggingOrigin] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sourceImage) return;

    const rafId = window.requestAnimationFrame(() => {
      canvas.width = workWidth;
      canvas.height = workHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (showOriginal) {
        ctx.clearRect(0, 0, workWidth, workHeight);
        drawCoverImage(ctx, sourceImage, workWidth, workHeight);
        return;
      }

      renderInkSplatterEffect(canvas, sourceImage, config);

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
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [sourceImage, workWidth, workHeight, config, showOriginal, splitCompare, splitPos]);

  const updateSplitFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const norm = Math.max(0.05, Math.min(0.95, (clientX - rect.left) / rect.width));
    onSplitPosChange(norm);
  };

  const updateOriginFromPointer = (clientX: number, clientY: number) => {
    if (!onFocalOriginChange) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0.05, Math.min(0.95, (clientX - rect.left) / rect.width));
    const y = Math.max(0.05, Math.min(0.95, (clientY - rect.top) / rect.height));
    onFocalOriginChange({ x, y });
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
        if (!showOriginal && onFocalOriginChange) {
          setDraggingOrigin(true);
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          updateOriginFromPointer(e.clientX, e.clientY);
        }
      }}
      onPointerMove={(e) => {
        if (splitCompare && draggingSplit) {
          updateSplitFromClientX(e.clientX);
          return;
        }
        if (draggingOrigin && !showOriginal) {
          updateOriginFromPointer(e.clientX, e.clientY);
        }
      }}
      onPointerUp={() => {
        setDraggingSplit(false);
        setDraggingOrigin(false);
      }}
      onPointerCancel={() => {
        setDraggingSplit(false);
        setDraggingOrigin(false);
      }}
      style={{ touchAction: 'none' }}
      className={`relative inline-flex items-center justify-center max-w-full studio-canvas-fit mx-auto rounded-lg overflow-hidden bg-[#07080c] border shadow-2xl ${
        dragOver ? 'border-[#5fa4f9] ring-2 ring-[#5fa4f9]/40' : 'border-[#2b334b]'
      }`}
    >
      <canvas
        ref={canvasRef}
        className="max-w-full studio-canvas-fit w-auto h-auto block"
      />
      {dragOver && (
        <div className="absolute inset-0 bg-[#0b0d13]/80 flex items-center justify-center text-xs font-semibold text-[#5fa4f9]">
          {dropHintText}
        </div>
      )}
    </div>
  );
};

export function downloadInkSplatterPng(
  sourceImage: HTMLImageElement,
  workWidth: number,
  workHeight: number,
  config: InkSplatterConfig,
  highResScale = 2
): void {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(workWidth * highResScale);
  canvas.height = Math.round(workHeight * highResScale);
  renderInkSplatterEffect(canvas, sourceImage, config);

  exportCanvasNativeOrWeb(canvas, `poppet-ink-${highResScale}x-${Date.now()}.png`, 'save');
}

export function downloadInkSplatterStoryPng(
  sourceImage: HTMLImageElement,
  workWidth: number,
  workHeight: number,
  config: InkSplatterConfig,
  signature: string
): void {
  const storyW = 1080;
  const storyH = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = storyW;
  canvas.height = storyH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const bgTop =
    config.medium === 'crimson-ink'
      ? '#1a0c10'
      : config.medium === 'color-wash'
        ? '#12151d'
        : '#0b0c0f';
  const bgBottom =
    config.medium === 'crimson-ink'
      ? '#2b1318'
      : config.medium === 'color-wash'
        ? '#1d222e'
        : '#171920';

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
  renderInkSplatterEffect(artCanvas, sourceImage, config);

  const dx = Math.round((storyW - finalW) / 2);
  const dy = Math.round((storyH - finalH) / 2) - 40;
  ctx.drawImage(artCanvas, dx, dy);

  ctx.fillStyle = '#f0f2f8';
  ctx.font = '600 32px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PopPet · Ink Splatter', storyW / 2, dy + finalH + 78);

  ctx.fillStyle = '#9aa2b8';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(signature, storyW / 2, dy + finalH + 116);

  exportCanvasNativeOrWeb(canvas, `poppet-ink-story-${Date.now()}.png`, 'share');
}

import React, { useEffect, useRef, useState } from 'react';
import {
  renderSilhouetteDotMosaic,
  type SilhouetteDotMosaicOptions,
} from '../utils/silhouetteDotMosaic';

interface DotMosaicCanvasProps {
  sourceImage: HTMLImageElement | null;
  workWidth: number;
  workHeight: number;
  options: SilhouetteDotMosaicOptions;
  showOriginal: boolean;
  splitCompare: boolean;
  splitPos: number;
  onSplitPosChange: (pos: number) => void;
  onFileDrop: (file: File) => void;
  dropHintText: string;
}

export const DotMosaicCanvas: React.FC<DotMosaicCanvasProps> = ({
  sourceImage,
  workWidth,
  workHeight,
  options,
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
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sourceImage) return;

    canvas.width = workWidth;
    canvas.height = workHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (showOriginal) {
      ctx.clearRect(0, 0, workWidth, workHeight);
      const srcW = sourceImage.naturalWidth || sourceImage.width;
      const srcH = sourceImage.naturalHeight || sourceImage.height;
      const imgRatio = srcW / srcH;
      const dstRatio = workWidth / workHeight;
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
      ctx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, workWidth, workHeight);
      return;
    }

    renderSilhouetteDotMosaic(sourceImage, canvas, options);

    if (splitCompare) {
      const splitX = Math.round(workWidth * splitPos);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, workHeight);
      ctx.clip();
      const srcW = sourceImage.naturalWidth || sourceImage.width;
      const srcH = sourceImage.naturalHeight || sourceImage.height;
      const imgRatio = srcW / srcH;
      const dstRatio = workWidth / workHeight;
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
      ctx.drawImage(sourceImage, sx, sy, sw, sh, 0, 0, workWidth, workHeight);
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
  }, [sourceImage, workWidth, workHeight, options, showOriginal, splitCompare, splitPos]);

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
        if (!splitCompare) return;
        setDraggingSplit(true);
        (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        updateSplitFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (!splitCompare || !draggingSplit) return;
        updateSplitFromClientX(e.clientX);
      }}
      onPointerUp={() => setDraggingSplit(false)}
      onPointerCancel={() => setDraggingSplit(false)}
      style={{
        touchAction: 'none',
      }}
      className={`relative inline-flex items-center justify-center max-w-full max-h-[50dvh] lg:max-h-[80dvh] mx-auto rounded-lg overflow-hidden bg-black border shadow-2xl ${
        dragOver ? 'border-[#5fa4f9] ring-2 ring-[#5fa4f9]/40' : 'border-[#2b334b]'
      }`}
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

export function downloadDotMosaicPng(
  sourceImage: HTMLImageElement,
  workWidth: number,
  workHeight: number,
  options: SilhouetteDotMosaicOptions,
  highResScale = 2
): void {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(workWidth * highResScale);
  canvas.height = Math.round(workHeight * highResScale);
  renderSilhouetteDotMosaic(sourceImage, canvas, options);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `petpop-dots-${options.silhouetteMode ?? 'preserve'}-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}

export function downloadDotMosaicStoryPng(
  sourceImage: HTMLImageElement,
  workWidth: number,
  workHeight: number,
  options: SilhouetteDotMosaicOptions,
  signature: string
): void {
  const storyW = 1080;
  const storyH = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = storyW;
  canvas.height = storyH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#07080c';
  ctx.fillRect(0, 0, storyW, storyH);

  const artCanvas = document.createElement('canvas');
  const targetW = 960;
  const targetH = Math.round((targetW * workHeight) / Math.max(1, workWidth));
  const maxArtH = 1480;
  const finalH = Math.min(maxArtH, targetH);
  const finalW = Math.round((finalH * workWidth) / Math.max(1, workHeight));
  artCanvas.width = finalW;
  artCanvas.height = finalH;
  renderSilhouetteDotMosaic(sourceImage, artCanvas, options);

  const dx = Math.round((storyW - finalW) / 2);
  const dy = Math.round((storyH - finalH) / 2) - 40;
  ctx.drawImage(artCanvas, dx, dy);

  ctx.fillStyle = '#f0f2f8';
  ctx.font = '600 32px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PetPop · Dot Mosaic', storyW / 2, dy + finalH + 78);

  ctx.fillStyle = '#9aa2b8';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(signature, storyW / 2, dy + finalH + 116);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `petpop-dots-story-9x16-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}

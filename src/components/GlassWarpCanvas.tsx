import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { BrushPolarity } from '../engine/types';
import { exportCanvasNativeOrWeb } from '../lib/capacitorBridge';
import {
  buildFluidClearCanvas,
  compositeFluidLayers,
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
  transparencyMaskRef: React.MutableRefObject<Float32Array>;
  maskSize: number;
  maskVersion: number;
  brushActive: boolean;
  brushPolarity: BrushPolarity;
  brushRadiusNorm: number;
  brushTransparency: number;
  showMask: boolean;
  onBrushStrokeStart?: () => void;
  onBrushStrokeEnd: () => void;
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

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export const GlassWarpCanvas: React.FC<GlassWarpCanvasProps> = ({
  sourceImage,
  workWidth,
  workHeight,
  options,
  animate,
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
  onAddDropOrigin,
  onFileDrop,
  dropHintText,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Cached offscreen canvases for instant 60fps transparency brush compositing
  const fluidCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const clearCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchMaskedClearRef = useRef<HTMLCanvasElement | null>(null);
  const overlayMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const isPaintingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const cursorNormRef = useRef<{ x: number; y: number } | null>(null);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Refs for latest live values inside requestAnimationFrame without restarting the animation loop
  const brushTransparencyRef = useRef(brushTransparency);
  brushTransparencyRef.current = brushTransparency;
  const splitCompareRef = useRef(splitCompare);
  splitCompareRef.current = splitCompare;
  const splitPosRef = useRef(splitPos);
  splitPosRef.current = splitPos;
  const showOriginalRef = useRef(showOriginal);
  showOriginalRef.current = showOriginal;

  const compositeLive = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sourceImage) return;
    if (canvas.width !== workWidth || canvas.height !== workHeight) {
      canvas.width = workWidth;
      canvas.height = workHeight;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (showOriginalRef.current) {
      ctx.clearRect(0, 0, workWidth, workHeight);
      drawCoverImage(ctx, sourceImage, workWidth, workHeight);
      return;
    }

    const fluid = fluidCanvasRef.current;
    const clear = clearCanvasRef.current;
    if (!fluid || !clear) return;

    if (!scratchMaskCanvasRef.current) {
      scratchMaskCanvasRef.current = document.createElement('canvas');
    }
    if (!scratchMaskedClearRef.current) {
      scratchMaskedClearRef.current = document.createElement('canvas');
    }

    compositeFluidLayers(
      canvas,
      fluid,
      clear,
      transparencyMaskRef.current,
      maskSize,
      brushTransparencyRef.current,
      scratchMaskCanvasRef.current,
      scratchMaskedClearRef.current
    );

    if (splitCompareRef.current) {
      const splitX = Math.round(workWidth * splitPosRef.current);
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
  }, [sourceImage, workWidth, workHeight, transparencyMaskRef, maskSize]);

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
    transparencyMaskRef,
    maskSize,
    showMask,
    brushActive,
    brushRadiusNorm,
    brushPolarity,
    showOriginal,
    splitCompare,
  ]);

  // Rebuild crisp clear photo cache ONLY when image or dimensions change
  useEffect(() => {
    if (!sourceImage) return;
    clearCanvasRef.current = buildFluidClearCanvas(sourceImage, workWidth, workHeight);
  }, [sourceImage, workWidth, workHeight]);

  const compositeLiveRef = useRef(compositeLive);
  compositeLiveRef.current = compositeLive;
  const drawOverlayRef = useRef(drawOverlay);
  drawOverlayRef.current = drawOverlay;

  // Render fluid base (static or animated) ONLY when image, dimensions, fluid options, or animate change!
  useEffect(() => {
    if (!sourceImage) return;

    if (!fluidCanvasRef.current) {
      fluidCanvasRef.current = document.createElement('canvas');
    }
    const fluid = fluidCanvasRef.current;
    if (fluid.width !== workWidth || fluid.height !== workHeight) {
      fluid.width = workWidth;
      fluid.height = workHeight;
    }

    if (!clearCanvasRef.current || clearCanvasRef.current.width !== workWidth || clearCanvasRef.current.height !== workHeight) {
      clearCanvasRef.current = buildFluidClearCanvas(sourceImage, workWidth, workHeight);
    }

    if (!animate || showOriginal) {
      if (!showOriginal) {
        renderGlassWarpEffect(sourceImage, fluid, options, 0);
      }
      compositeLiveRef.current();
      drawOverlayRef.current();
      return;
    }

    let rafId = 0;
    const startTs = performance.now();
    const tick = (now: number) => {
      renderGlassWarpEffect(sourceImage, fluid, options, (now - startTs) / 1000);
      compositeLiveRef.current();
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [sourceImage, workWidth, workHeight, options, animate, showOriginal]);

  // Instant <2ms live re-composite on transparency slider, mask clear/reset, or split change
  useEffect(() => {
    compositeLive();
    drawOverlay();
  }, [compositeLive, drawOverlay, maskVersion, brushTransparency, showOriginal, splitCompare, splitPos]);

  const paintDab = useCallback(
    (nx: number, ny: number, polarity: BrushPolarity) => {
      const mask = transparencyMaskRef.current;
      const cx = nx * maskSize;
      const cy = ny * maskSize;
      const rad = Math.max(2.2, brushRadiusNorm * maskSize);
      const r2 = rad * rad;

      const x0 = Math.max(0, Math.floor(cx - rad));
      const x1 = Math.min(maskSize - 1, Math.ceil(cx + rad));
      const y0 = Math.max(0, Math.floor(cy - rad));
      const y1 = Math.min(maskSize - 1, Math.ceil(cy + rad));

      const strength = polarity === 'add' ? 0.56 : 0.65;
      for (let gy = y0; gy <= y1; gy++) {
        const dy = gy - cy;
        const row = gy * maskSize;
        for (let gx = x0; gx <= x1; gx++) {
          const dx = gx - cx;
          const d2 = dx * dx + dy * dy;
          if (d2 > r2) continue;
          const falloff = 1 - smoothstep(0.12, 1.0, Math.sqrt(d2) / rad);
          const idx = row + gx;
          if (polarity === 'add') {
            mask[idx] = Math.min(1, mask[idx] + falloff * strength);
          } else {
            mask[idx] = Math.max(0, mask[idx] - falloff * strength);
          }
        }
      }
    },
    [transparencyMaskRef, maskSize, brushRadiusNorm]
  );

  const paintSegment = useCallback(
    (from: { x: number; y: number } | null, to: { x: number; y: number }, polarity: BrushPolarity) => {
      if (!from) {
        paintDab(to.x, to.y, polarity);
        return;
      }
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      const step = Math.max(0.008, brushRadiusNorm * 0.3);
      const steps = Math.max(1, Math.ceil(dist / step));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        paintDab(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, polarity);
      }
    },
    [paintDab, brushRadiusNorm]
  );

  const getNormCoords = (clientX: number, clientY: number) => {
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
          try { (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
          updateSplitFromClientX(e.clientX);
          return;
        }
        if (showOriginal) return;

        const pt = getNormCoords(e.clientX, e.clientY);
        if (!pt) return;

        if (brushActive) {
          onBrushStrokeStart?.();
          isPaintingRef.current = true;
          lastPointRef.current = pt;
          cursorNormRef.current = pt;
          try { (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
          const effectivePolarity: BrushPolarity = e.altKey
            ? brushPolarity === 'add'
              ? 'subtract'
              : 'add'
            : brushPolarity;
          paintSegment(null, pt, effectivePolarity);
          compositeLive();
          drawOverlay();
          return;
        }

        if (onAddDropOrigin) {
          onAddDropOrigin({
            x: Math.max(0.04, Math.min(0.96, pt.x)),
            y: Math.max(0.04, Math.min(0.96, pt.y)),
          });
        }
      }}
      onPointerMove={(e) => {
        if (splitCompare && draggingSplit) {
          updateSplitFromClientX(e.clientX);
          return;
        }
        const pt = getNormCoords(e.clientX, e.clientY);
        cursorNormRef.current = pt;

        if (isPaintingRef.current && brushActive && pt && !showOriginal && !splitCompare) {
          const effectivePolarity: BrushPolarity = e.altKey
            ? brushPolarity === 'add'
              ? 'subtract'
              : 'add'
            : brushPolarity;
          paintSegment(lastPointRef.current, pt, effectivePolarity);
          lastPointRef.current = pt;
          compositeLive();
          drawOverlay();
          return;
        }

        if (brushActive && !showOriginal && !splitCompare) {
          drawOverlay();
        }
      }}
      onPointerUp={(e) => {
        setDraggingSplit(false);
        if (e.pointerType !== 'mouse') {
          cursorNormRef.current = null;
          drawOverlay();
        }
        if (isPaintingRef.current) {
          isPaintingRef.current = false;
          lastPointRef.current = null;
          onBrushStrokeEnd();
        }
      }}
      onPointerCancel={(e) => {
        setDraggingSplit(false);
        if (e.pointerType !== 'mouse') {
          cursorNormRef.current = null;
          drawOverlay();
        }
        if (isPaintingRef.current) {
          isPaintingRef.current = false;
          lastPointRef.current = null;
          onBrushStrokeEnd();
        }
      }}
      onPointerLeave={() => {
        if (!isPaintingRef.current) {
          cursorNormRef.current = null;
          drawOverlay();
        }
      }}
      style={{ touchAction: 'none' }}
      className={`relative inline-flex items-center justify-center max-w-full max-h-[50dvh] lg:max-h-[80dvh] mx-auto rounded-lg overflow-hidden bg-[#07080c] border shadow-2xl ${
        dragOver ? 'border-[#5fa4f9] ring-2 ring-[#5fa4f9]/40' : 'border-[#2b334b]'
      } ${!splitCompare && !showOriginal ? 'cursor-crosshair' : ''}`}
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

export function downloadGlassWarpPng(
  sourceImage: HTMLImageElement,
  workWidth: number,
  workHeight: number,
  options: GlassWarpOptions,
  highResScale = 2,
  brushMask?: Float32Array | null,
  maskSize = 128,
  brushTransparency = 1
): void {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(workWidth * highResScale);
  canvas.height = Math.round(workHeight * highResScale);
  renderGlassWarpEffect(sourceImage, canvas, options, 0, brushMask, maskSize, brushTransparency);

  exportCanvasNativeOrWeb(canvas, `poppet-fluid-${highResScale}x-${Date.now()}.png`, 'save');
}

export function downloadGlassWarpStoryPng(
  sourceImage: HTMLImageElement,
  workWidth: number,
  workHeight: number,
  options: GlassWarpOptions,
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
  renderGlassWarpEffect(sourceImage, artCanvas, options, 0, brushMask, maskSize, brushTransparency);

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

  exportCanvasNativeOrWeb(canvas, `poppet-fluid-story-9x16-${Date.now()}.png`, 'save');
}

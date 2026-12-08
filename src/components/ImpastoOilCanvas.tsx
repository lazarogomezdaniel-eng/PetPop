import React, { useCallback, useEffect, useRef, useState } from 'react';
import { exportCanvasNativeOrWeb } from '../lib/capacitorBridge';
import type { BrushPolarity } from '../engine/types';
import {
  buildImpastoDetailOilCanvas,
  compositeImpastoLayers,
  renderImpastoBaseToCanvas,
  renderImpastoOilPreview,
  type ImpastoOilConfig,
} from '../utils/impastoOilEffect';

interface ImpastoOilCanvasProps {
  sourceImage: HTMLImageElement | null;
  workWidth: number;
  workHeight: number;
  config: ImpastoOilConfig;
  detailMaskRef: React.MutableRefObject<Float32Array>;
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

export const ImpastoOilCanvas: React.FC<ImpastoOilCanvasProps> = ({
  sourceImage,
  workWidth,
  workHeight,
  config,
  detailMaskRef,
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

  // Cached offscreen canvases for instant 60fps real-time brush compositing!
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const detailCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchMaskedDetailRef = useRef<HTMLCanvasElement | null>(null);
  const overlayMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const isPaintingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const cursorNormRef = useRef<{ x: number; y: number } | null>(null);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Fast <2ms GPU composite of cached impasto base + crisp fine-oil detail via live mask
  const compositeLive = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sourceImage) return;
    if (canvas.width !== workWidth || canvas.height !== workHeight) {
      canvas.width = workWidth;
      canvas.height = workHeight;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (showOriginal) {
      ctx.clearRect(0, 0, workWidth, workHeight);
      drawCoverImage(ctx, sourceImage, workWidth, workHeight);
      return;
    }

    const base = baseCanvasRef.current;
    const detail = detailCanvasRef.current;
    if (!base || !detail) return;

    if (!scratchMaskCanvasRef.current) {
      scratchMaskCanvasRef.current = document.createElement('canvas');
    }
    if (!scratchMaskedDetailRef.current) {
      scratchMaskedDetailRef.current = document.createElement('canvas');
    }

    compositeImpastoLayers(
      canvas,
      base,
      detail,
      detailMaskRef.current,
      maskSize,
      config.detailPrecision,
      scratchMaskCanvasRef.current,
      scratchMaskedDetailRef.current,
      brushTransparency
    );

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
    config.detailPrecision,
    detailMaskRef,
    maskSize,
    brushTransparency,
    showOriginal,
    splitCompare,
    splitPos,
  ]);

  // Fast 60fps overlay renderer (NO canvas reallocation per pointer move!)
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

    const mask = detailMaskRef.current;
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

      // Subtle inner ring for high contrast over both bright yellow and dark indigo paint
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
    detailMaskRef,
    maskSize,
    showMask,
    brushActive,
    brushRadiusNorm,
    brushPolarity,
    showOriginal,
    splitCompare,
  ]);

  const compositeLiveRef = useRef(compositeLive);
  compositeLiveRef.current = compositeLive;
  const drawOverlayRef = useRef(drawOverlay);
  drawOverlayRef.current = drawOverlay;
  const prevSourceKeyRef = useRef<string>('');

  // Rebuild heavy 3D base + fine-detail cache ONLY when image, size, or oil config changes!
  // Never depends on compositeLive/drawOverlay, so brush size, transparency, polarity, mask, and split stay <2ms!
  useEffect(() => {
    if (!sourceImage) return;
    const sourceKey = `${sourceImage.src}|${workWidth}x${workHeight}`;

    const runRebuild = () => {
      const base = baseCanvasRef.current ?? document.createElement('canvas');
      if (base.width !== workWidth || base.height !== workHeight) {
        base.width = workWidth;
        base.height = workHeight;
      }
      renderImpastoBaseToCanvas(base, sourceImage, config, 680);
      baseCanvasRef.current = base;

      detailCanvasRef.current = buildImpastoDetailOilCanvas(
        sourceImage,
        workWidth,
        workHeight,
        config
      );

      compositeLiveRef.current();
      drawOverlayRef.current();
    };

    if (prevSourceKeyRef.current !== sourceKey || !baseCanvasRef.current) {
      prevSourceKeyRef.current = sourceKey;
      runRebuild();
      return;
    }

    let rafId = 0;
    const timerId = window.setTimeout(() => {
      rafId = window.requestAnimationFrame(runRebuild);
    }, 24);

    return () => {
      window.clearTimeout(timerId);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [sourceImage, workWidth, workHeight, config]);

  // Re-composite immediately when maskVersion, showMask, split, or original toggles change
  useEffect(() => {
    compositeLive();
    drawOverlay();
  }, [maskVersion, compositeLive, drawOverlay]);

  // Aspect-accurate circular brush stamp directly into detailMaskRef.current
  const stampBrushCircle = useCallback(
    (normX: number, normY: number, polarity: BrushPolarity) => {
      const mask = detailMaskRef.current;
      const minDim = Math.min(workWidth, workHeight);
      const radPx = Math.max(8, brushRadiusNorm * minDim);
      const cxPx = normX * workWidth;
      const cyPx = normY * workHeight;

      const radGridX = (radPx / workWidth) * maskSize;
      const radGridY = (radPx / workHeight) * maskSize;
      const centerGx = normX * (maskSize - 1);
      const centerGy = normY * (maskSize - 1);

      const minX = Math.max(0, Math.floor(centerGx - radGridX - 1));
      const maxX = Math.min(maskSize - 1, Math.ceil(centerGx + radGridX + 1));
      const minY = Math.max(0, Math.floor(centerGy - radGridY - 1));
      const maxY = Math.min(maskSize - 1, Math.ceil(centerGy + radGridY + 1));

      for (let gy = minY; gy <= maxY; gy++) {
        const py = (gy / (maskSize - 1)) * workHeight;
        const dy = py - cyPx;
        const rowOff = gy * maskSize;
        for (let gx = minX; gx <= maxX; gx++) {
          const px = (gx / (maskSize - 1)) * workWidth;
          const dx = px - cxPx;
          const dist = Math.hypot(dx, dy);
          if (dist <= radPx) {
            // Soft feathered core with smooth progressive build-up & full erasure to 0
            const strength = 1 - smoothstep(radPx * 0.25, radPx, dist);
            const idx = rowOff + gx;
            if (polarity === 'add') {
              mask[idx] = Math.min(1, mask[idx] + strength * 0.56);
            } else {
              mask[idx] = Math.max(0, mask[idx] - strength * 0.68);
            }
          }
        }
      }
    },
    [detailMaskRef, workWidth, workHeight, brushRadiusNorm, maskSize]
  );

  // Smoothly interpolate between consecutive pointer coordinates (no dotted gaps on fast drags!)
  const paintStrokeSegment = useCallback(
    (
      from: { x: number; y: number } | null,
      to: { x: number; y: number },
      polarity: BrushPolarity
    ) => {
      if (!from) {
        stampBrushCircle(to.x, to.y, polarity);
      } else {
        const dxPx = (to.x - from.x) * workWidth;
        const dyPx = (to.y - from.y) * workHeight;
        const distPx = Math.hypot(dxPx, dyPx);
        const stepPx = Math.max(3, brushRadiusNorm * Math.min(workWidth, workHeight) * 0.28);
        const steps = Math.max(1, Math.ceil(distPx / stepPx));
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          stampBrushCircle(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, polarity);
        }
      }
      // LIVE 60fps feedback: immediately reveal crisp eyes/detail under finger!
      compositeLive();
      drawOverlay();
    },
    [stampBrushCircle, workWidth, workHeight, brushRadiusNorm, compositeLive, drawOverlay]
  );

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
          try { (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
          updateSplitFromClientX(e.clientX);
          return;
        }
        if (!brushActive || showOriginal) return;
        const pos = getPointerNorm(e.clientX, e.clientY);
        if (!pos) return;
        onBrushStrokeStart?.();
        const effectivePolarity: BrushPolarity = e.altKey
          ? brushPolarity === 'add'
            ? 'subtract'
            : 'add'
          : brushPolarity;
        isPaintingRef.current = true;
        lastPointRef.current = pos;
        cursorNormRef.current = pos;
        try { (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
        paintStrokeSegment(null, pos, effectivePolarity);
      }}
      onPointerMove={(e) => {
        if (splitCompare && draggingSplit) {
          updateSplitFromClientX(e.clientX);
          return;
        }
        const pos = getPointerNorm(e.clientX, e.clientY);
        cursorNormRef.current = pos;
        if (isPaintingRef.current && pos && brushActive && !showOriginal) {
          const effectivePolarity: BrushPolarity = e.altKey
            ? brushPolarity === 'add'
              ? 'subtract'
              : 'add'
            : brushPolarity;
          paintStrokeSegment(lastPointRef.current, pos, effectivePolarity);
          lastPointRef.current = pos;
        } else {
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
  maskSize = 128,
  brushTransparency = 0.85
): void {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(workWidth * highResScale);
  canvas.height = Math.round(workHeight * highResScale);
  renderImpastoOilPreview(canvas, sourceImage, config, detailMask, maskSize, brushTransparency);
  exportCanvasNativeOrWeb(canvas, `poppet-oil-${highResScale}x-${Date.now()}.png`, 'save');
}

export function downloadImpastoOilStoryPng(
  sourceImage: HTMLImageElement,
  workWidth: number,
  workHeight: number,
  config: ImpastoOilConfig,
  signature: string,
  detailMask?: Float32Array | null,
  maskSize = 128,
  brushTransparency = 0.85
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
  renderImpastoOilPreview(artCanvas, sourceImage, config, detailMask, maskSize, brushTransparency);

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

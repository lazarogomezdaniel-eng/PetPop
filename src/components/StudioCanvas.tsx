import React, { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import {
  compositeBaseWithEraseMask,
  renderTrianglesToCanvas,
} from '../engine/renderer';
import type {
  BrushPolarity,
  BrushTool,
  EraseBgFill,
  StudioMode,
  TriangleData,
} from '../engine/types';

interface StudioCanvasProps {
  triangles: TriangleData[];
  workWidth: number;
  workHeight: number;
  sourceCanvas: HTMLCanvasElement | null;
  brushMap: Float32Array;
  brushWidth: number;
  brushHeight: number;
  eraseMaskRef: React.MutableRefObject<Float32Array>;
  eraseMaskSize: number;
  eraseMaskVersion: number;
  eraseOpacity: number; // 0..1
  eraseBgFill: EraseBgFill;
  brushTool: BrushTool;
  brushPolarity: BrushPolarity;
  brushRadiusNorm: number; // normalized 0.02 .. 0.22
  showBrushMask: boolean;
  mode: StudioMode;
  showMesh: boolean;
  pbnShowColorRef: boolean;
  highlightPbnIndex: number | null;
  showOriginal: boolean;
  splitCompare: boolean;
  splitPos: number; // 0..1
  onSplitPosChange: (pos: number) => void;
  onBrushStrokeStart: () => void;
  onBrushPaint: (normX: number, normY: number, polarity: BrushPolarity) => void;
  onBrushStrokeEnd: () => void;
  onFileDrop: (file: File) => void;
  dropHintText: string;
}

export const StudioCanvas: React.FC<StudioCanvasProps> = ({
  triangles,
  workWidth,
  workHeight,
  sourceCanvas,
  brushMap,
  brushWidth,
  brushHeight,
  eraseMaskRef,
  eraseMaskSize,
  eraseMaskVersion,
  eraseOpacity,
  eraseBgFill,
  brushTool,
  brushPolarity,
  brushRadiusNorm,
  showBrushMask,
  mode,
  showMesh,
  pbnShowColorRef,
  highlightPbnIndex,
  showOriginal,
  splitCompare,
  splitPos,
  onSplitPosChange,
  onBrushStrokeStart,
  onBrushPaint,
  onBrushStrokeEnd,
  onFileDrop,
  dropHintText,
}) => {
  const artCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Cached un-erased Low-Poly triangle render + reusable scratch buffers for <1ms 60fps erasing
  const baseTriCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchLayerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchAlphaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositeLiveRef = useRef<() => void>(() => {});
  const drawOverlayRef = useRef<() => void>(() => {});

  const [isPainting, setIsPainting] = useState(false);
  const lastPaintPosRef = useRef<{ nx: number; ny: number } | null>(null);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [altHeld, setAltHeld] = useState(false);

  // Track Alt key so holding Alt temporarily swaps + <-> − like Photoshop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltHeld(false);
    };
    const onBlur = () => setAltHeld(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const resolvePolarity = (altKey: boolean): BrushPolarity => {
    if (!altKey) return brushPolarity;
    return brushPolarity === 'add' ? 'subtract' : 'add';
  };

  const getTargetDimensions = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const displayMax = 900;
    const scale = Math.min(1, displayMax / Math.max(1, workWidth, workHeight));
    const cssW = Math.round(workWidth * scale);
    const cssH = Math.round(workHeight * scale);
    return {
      dpr,
      targetW: Math.max(1, Math.round(cssW * dpr)),
      targetH: Math.max(1, Math.round(cssH * dpr)),
    };
  };

  // Re-rasterize un-erased triangles ONLY when actual triangle geometry or style changes
  useEffect(() => {
    if (workWidth <= 0 || workHeight <= 0) return;
    if (mode === 'pbn' && !pbnShowColorRef) return;

    const { targetW, targetH } = getTargetDimensions();
    if (!baseTriCanvasRef.current) {
      baseTriCanvasRef.current = document.createElement('canvas');
    }
    const base = baseTriCanvasRef.current;
    if (base.width !== targetW || base.height !== targetH) {
      base.width = targetW;
      base.height = targetH;
    }
    const bCtx = base.getContext('2d');
    if (!bCtx) return;

    renderTrianglesToCanvas(bCtx, targetW, targetH, {
      triangles,
      width: workWidth,
      height: workHeight,
      mode,
      showMesh,
      pbnShowColorRef,
      highlightPbnIndex,
    });
  }, [
    triangles,
    workWidth,
    workHeight,
    mode,
    showMesh,
    pbnShowColorRef,
    highlightPbnIndex,
  ]);

  // Fast <1ms live compositor (runs on mount, prop updates, AND directly on 60fps pointermove!)
  const compositeLive = () => {
    const canvas = artCanvasRef.current;
    if (!canvas || workWidth <= 0 || workHeight <= 0) return;

    const { dpr, targetW, targetH } = getTargetDimensions();
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (showOriginal && sourceCanvas) {
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
      return;
    }

    if (mode === 'pbn' && !pbnShowColorRef) {
      renderTrianglesToCanvas(ctx, targetW, targetH, {
        triangles,
        width: workWidth,
        height: workHeight,
        mode,
        showMesh,
        pbnShowColorRef,
        highlightPbnIndex,
        eraseMask: eraseMaskRef.current,
        eraseMaskSize,
        eraseOpacity,
      });
    } else {
      if (!scratchLayerCanvasRef.current) {
        scratchLayerCanvasRef.current = document.createElement('canvas');
      }
      if (!scratchAlphaCanvasRef.current) {
        scratchAlphaCanvasRef.current = document.createElement('canvas');
      }
      const base = baseTriCanvasRef.current;
      if (base && base.width === targetW && base.height === targetH) {
        compositeBaseWithEraseMask(
          ctx,
          base,
          targetW,
          targetH,
          eraseMaskRef.current,
          eraseMaskSize,
          eraseOpacity,
          eraseBgFill,
          true,
          scratchLayerCanvasRef.current,
          scratchAlphaCanvasRef.current
        );
      } else {
        renderTrianglesToCanvas(ctx, targetW, targetH, {
          triangles,
          width: workWidth,
          height: workHeight,
          mode,
          showMesh,
          pbnShowColorRef,
          highlightPbnIndex,
          eraseMask: eraseMaskRef.current,
          eraseMaskSize,
          eraseOpacity,
          eraseBgFill,
          showCheckerboard: true,
        });
      }
    }

    if (splitCompare && sourceCanvas) {
      const splitX = Math.round(targetW * splitPos);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, targetH);
      ctx.clip();
      ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = '#5fa4f9';
      ctx.lineWidth = Math.max(2, 2.5 * dpr);
      ctx.beginPath();
      ctx.moveTo(splitX, 0);
      ctx.lineTo(splitX, targetH);
      ctx.stroke();
      ctx.restore();
    }
  };
  compositeLiveRef.current = compositeLive;

  useEffect(() => {
    compositeLiveRef.current();
  }, [
    triangles,
    workWidth,
    workHeight,
    sourceCanvas,
    mode,
    showMesh,
    pbnShowColorRef,
    highlightPbnIndex,
    showOriginal,
    splitCompare,
    splitPos,
    eraseMaskVersion,
    eraseOpacity,
    eraseBgFill,
  ]);

  const effectivePolarity = resolvePolarity(altHeld);
  const isSubtracting = effectivePolarity === 'subtract';
  const isEraseBgTool = brushTool === 'eraseBg';
  // For eraseBg, keep the live canvas unobstructed while painting unless Ver zona (showBrushMask) is toggled ON!
  const showMaskOverlay = isEraseBgTool
    ? showBrushMask
    : isPainting ||
      showBrushMask ||
      (isSubtracting &&
        cursorPos !== null &&
        !splitCompare &&
        !showOriginal &&
        brushTool !== 'none');

  const drawOverlay = () => {
    const overlay = overlayCanvasRef.current;
    const oW = eraseMaskSize > 0 ? eraseMaskSize : brushWidth;
    const oH = eraseMaskSize > 0 ? eraseMaskSize : brushHeight;
    if (!overlay || oW <= 0 || oH <= 0) return;

    if (overlay.width !== oW || overlay.height !== oH) {
      overlay.width = oW;
      overlay.height = oH;
    }

    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, oW, oH);

    if (!showMaskOverlay) return;

    const imgData = ctx.createImageData(oW, oH);
    const data = imgData.data;
    const eMask = eraseMaskRef.current;

    for (let oy = 0; oy < oH; oy++) {
      const by = Math.min(brushHeight - 1, Math.floor((oy / oH) * brushHeight));
      for (let ox = 0; ox < oW; ox++) {
        const idx = oy * oW + ox;
        const p = idx * 4;

        const eVal = eMask && idx < eMask.length ? eMask[idx] : 0;
        if ((isEraseBgTool || showBrushMask) && eVal > 0.02) {
          // Coral-rose highlight for Erase Background zone
          data[p] = 244;
          data[p + 1] = 63;
          data[p + 2] = 94;
          data[p + 3] = Math.round(Math.min(1, eVal) * 124);
          continue;
        }

        if (isEraseBgTool) continue;

        const bx = Math.min(brushWidth - 1, Math.floor((ox / oW) * brushWidth));
        const v = brushMap[by * brushWidth + bx] ?? 0;
        if (Math.abs(v) < 0.04) continue;
        if (v > 0) {
          data[p] = 95;
          data[p + 1] = 164;
          data[p + 2] = 249;
          data[p + 3] = Math.round(Math.min(1, v) * (isPainting ? 115 : 88));
        } else {
          data[p] = 245;
          data[p + 1] = 159;
          data[p + 2] = 51;
          data[p + 3] = Math.round(Math.min(1, -v) * (isPainting ? 110 : 84));
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
  };
  drawOverlayRef.current = drawOverlay;

  useEffect(() => {
    drawOverlayRef.current();
  }, [
    brushMap,
    brushWidth,
    brushHeight,
    eraseMaskVersion,
    eraseMaskSize,
    brushTool,
    isPainting,
    showMaskOverlay,
    showBrushMask,
  ]);

  // Direct aspect-accurate circular stamp into 256x256 eraseMaskRef for 0-worker 60fps painting!
  const stampEraseBgDab = (normX: number, normY: number, pol: BrushPolarity): boolean => {
    const mask = eraseMaskRef.current;
    const size = eraseMaskSize;
    if (!mask || size <= 0 || mask.length < size * size) return false;

    const minSide = Math.max(1, Math.min(workWidth, workHeight));
    const radX = Math.max(1.5, ((brushRadiusNorm * minSide) / Math.max(1, workWidth)) * size);
    const radY = Math.max(1.5, ((brushRadiusNorm * minSide) / Math.max(1, workHeight)) * size);

    const cx = normX * size;
    const cy = normY * size;
    const minX = Math.max(0, Math.floor(cx - radX));
    const maxX = Math.min(size - 1, Math.ceil(cx + radX));
    const minY = Math.max(0, Math.floor(cy - radY));
    const maxY = Math.min(size - 1, Math.ceil(cy + radY));

    let changed = false;
    for (let y = minY; y <= maxY; y++) {
      const ny = (y + 0.5 - cy) / radY;
      const ny2 = ny * ny;
      if (ny2 > 1) continue;
      const row = y * size;
      for (let x = minX; x <= maxX; x++) {
        const nx = (x + 0.5 - cx) / radX;
        const d2 = nx * nx + ny2;
        if (d2 > 1) continue;

        const dist = Math.sqrt(d2);
        // Solid inner core (0..0.52) + silky cubic smoothstep feather (0.52..1.0)
        const t = dist <= 0.52 ? 0 : (dist - 0.52) / 0.48;
        const falloff = 1 - t * t * (3 - 2 * t);
        const idx = row + x;
        const prev = mask[idx];
        const next =
          pol === 'add'
            ? Math.min(1, prev + falloff * 0.76)
            : Math.max(0, prev - falloff * 0.84);
        if (next !== prev) {
          mask[idx] = next;
          changed = true;
        }
      }
    }
    return changed;
  };

  const getNormalizedCoords = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { nx, ny, px: e.clientX - rect.left, py: e.clientY - rect.top, rectW: rect.width };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const coords = getNormalizedCoords(e);
    if (!coords) return;

    if (splitCompare) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointer */
      }
      setIsDraggingSplit(true);
      onSplitPosChange(coords.nx);
      return;
    }

    if (brushTool === 'none' || showOriginal) return;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
    setIsPainting(true);
    lastPaintPosRef.current = { nx: coords.nx, ny: coords.ny };
    onBrushStrokeStart();

    const pol = resolvePolarity(e.altKey);
    if (brushTool === 'eraseBg') {
      if (stampEraseBgDab(coords.nx, coords.ny, pol)) {
        compositeLiveRef.current();
        if (showBrushMask) drawOverlayRef.current();
      }
    } else {
      onBrushPaint(coords.nx, coords.ny, pol);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const coords = getNormalizedCoords(e);
    if (!coords) return;

    setCursorPos({ x: coords.px, y: coords.py });

    if (isDraggingSplit && splitCompare) {
      onSplitPosChange(coords.nx);
      return;
    }

    if (isPainting && brushTool !== 'none') {
      const pol = resolvePolarity(e.altKey);
      const prev = lastPaintPosRef.current;

      if (brushTool === 'eraseBg') {
        let anyChanged = false;
        if (!prev) {
          anyChanged = stampEraseBgDab(coords.nx, coords.ny, pol);
        } else {
          const dist = Math.hypot(coords.nx - prev.nx, coords.ny - prev.ny);
          const step = Math.max(0.004, brushRadiusNorm * 0.22);
          const steps = Math.max(1, Math.ceil(dist / step));
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            if (
              stampEraseBgDab(
                prev.nx + (coords.nx - prev.nx) * t,
                prev.ny + (coords.ny - prev.ny) * t,
                pol
              )
            ) {
              anyChanged = true;
            }
          }
        }
        if (anyChanged) {
          compositeLiveRef.current();
          if (showBrushMask) drawOverlayRef.current();
        }
      } else {
        if (!prev) {
          onBrushPaint(coords.nx, coords.ny, pol);
        } else {
          const dist = Math.hypot(coords.nx - prev.nx, coords.ny - prev.ny);
          const step = Math.max(0.008, brushRadiusNorm * 0.28);
          const steps = Math.max(1, Math.ceil(dist / step));
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            onBrushPaint(
              prev.nx + (coords.nx - prev.nx) * t,
              prev.ny + (coords.ny - prev.ny) * t,
              pol
            );
          }
        }
      }
      lastPaintPosRef.current = { nx: coords.nx, ny: coords.ny };
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') {
      setCursorPos(null);
    }
    if (isDraggingSplit) {
      setIsDraggingSplit(false);
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        /* synthetic pointer */
      }
      return;
    }

    if (isPainting) {
      setIsPainting(false);
      lastPaintPosRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        /* synthetic pointer */
      }
      onBrushStrokeEnd();
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onFileDrop(file);
    }
  };

  const cursorSizePx = containerRef.current
    ? Math.max(
        18,
        brushRadiusNorm *
          2 *
          Math.min(containerRef.current.clientWidth, containerRef.current.clientHeight)
      )
    : 48;

  const canPaint = !splitCompare && !showOriginal && brushTool !== 'none';

  const cursorBorderColor = isSubtracting
    ? brushTool === 'eraseBg'
      ? '#1fd88a'
      : '#f59f33'
    : brushTool === 'detail'
      ? '#5fa4f9'
      : brushTool === 'eraseBg'
        ? '#f43f5e'
        : '#9aa2b8';

  const cursorBgColor = isSubtracting
    ? brushTool === 'eraseBg'
      ? 'rgba(31, 216, 138, 0.14)'
      : 'rgba(245, 159, 51, 0.14)'
    : brushTool === 'detail'
      ? 'rgba(95, 164, 249, 0.14)'
      : brushTool === 'eraseBg'
        ? 'rgba(244, 63, 94, 0.14)'
        : 'rgba(154, 162, 184, 0.14)';

  return (
    <div
      ref={containerRef}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => setCursorPos(null)}
      style={{ touchAction: 'none' }}
      className={`relative inline-flex items-center justify-center max-w-full max-h-[50dvh] lg:max-h-[80dvh] mx-auto rounded-lg overflow-hidden bg-[#07080c] border shadow-2xl select-none ${
        isDragOver ? 'border-[#5fa4f9] ring-2 ring-[#5fa4f9]/40' : 'border-[#2b334b]'
      } ${
        splitCompare
          ? 'cursor-ew-resize'
          : canPaint
            ? 'cursor-none'
            : 'cursor-default'
      }`}
    >
      <canvas
        ref={artCanvasRef}
        className="max-w-full max-h-[50dvh] lg:max-h-[80dvh] w-auto h-auto block"
      />

      {/* Brush density visual overlay */}
      <canvas
        ref={overlayCanvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full transition-opacity duration-150"
        style={{
          opacity: showMaskOverlay ? 1 : 0,
          imageRendering: 'auto',
        }}
      />

      {/* Interactive Split Curtain Handle */}
      {splitCompare && (
        <div
          className="pointer-events-none absolute top-0 bottom-0 flex items-center"
          style={{ left: `${splitPos * 100}%`, transform: 'translateX(-50%)' }}
        >
          <div className="w-7 h-7 rounded-full bg-[#141822]/90 text-[#5fa4f9] shadow-lg border border-[#5fa4f9] flex items-center justify-center text-xs font-bold">
            ↔
          </div>
        </div>
      )}

      {/* Crisp brush preview ring on desktop hover */}
      {canPaint && cursorPos && (
        <div
          className={`pointer-events-none absolute rounded-full border-2 flex items-center justify-center transition-transform duration-75 ${
            isSubtracting ? 'border-dashed' : 'border-solid'
          }`}
          style={{
            width: `${cursorSizePx}px`,
            height: `${cursorSizePx}px`,
            left: `${cursorPos.x}px`,
            top: `${cursorPos.y}px`,
            transform: 'translate(-50%, -50%)',
            borderColor: cursorBorderColor,
            backgroundColor: cursorBgColor,
            boxShadow: '0 0 0 1px rgba(7, 8, 12, 0.65)',
          }}
        >
          <span
            className="w-4 h-4 rounded-full flex items-center justify-center text-[11px] font-bold leading-none shadow-sm"
            style={{
              backgroundColor: '#141822',
              color: cursorBorderColor,
              border: `1px solid ${cursorBorderColor}`,
            }}
          >
            {isSubtracting ? '−' : '+'}
          </span>
        </div>
      )}

      {/* Drag & drop overlay */}
      {isDragOver && (
        <div className="pointer-events-none absolute inset-0 bg-[#0b0d13]/85 flex flex-col items-center justify-center gap-2 text-[#5fa4f9]">
          <Upload className="w-5 h-5 text-[#5fa4f9]" />
          <p className="text-xs font-semibold">{dropHintText}</p>
        </div>
      )}
    </div>
  );
};

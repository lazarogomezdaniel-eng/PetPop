import React, { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { renderTrianglesToCanvas } from '../engine/renderer';
import type {
  BrushPolarity,
  BrushTool,
  StudioMode,
  TriangleData,
} from '../engine/types';

interface StudioCanvasProps {
  triangles: TriangleData[];
  workWidth: number;
  workHeight: number;
  sourceCanvas: HTMLCanvasElement | null;
  brushMap: Float32Array;
  bgMaskMap: Float32Array;
  brushWidth: number;
  brushHeight: number;
  brushTool: BrushTool;
  brushPolarity: BrushPolarity;
  brushRadiusNorm: number; // normalized 0.03 .. 0.16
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
  bgMaskMap,
  brushWidth,
  brushHeight,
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

  const [isPainting, setIsPainting] = useState(false);
  const lastPaintPosRef = useRef<{ nx: number; ny: number } | null>(null);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [altHeld, setAltHeld] = useState(false);

  // Track Alt key so holding Alt temporarily swaps White (+) <-> Black (−) like Photoshop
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

  // Render geometric artwork (or original photo / split curtain)
  useEffect(() => {
    const canvas = artCanvasRef.current;
    if (!canvas || workWidth <= 0 || workHeight <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const displayMax = 900;
    const scale = Math.min(1, displayMax / Math.max(workWidth, workHeight));
    const cssW = Math.round(workWidth * scale);
    const cssH = Math.round(workHeight * scale);

    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);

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

    renderTrianglesToCanvas(ctx, targetW, targetH, {
      triangles,
      width: workWidth,
      height: workHeight,
      mode,
      showMesh,
      pbnShowColorRef,
      highlightPbnIndex,
    });

    if (splitCompare && sourceCanvas) {
      const splitX = Math.round(targetW * splitPos);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, targetH);
      ctx.clip();
      ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
      ctx.restore();

      // Clean vertical hairline divider matching all studio modes
      ctx.save();
      ctx.strokeStyle = '#5fa4f9';
      ctx.lineWidth = Math.max(2, 2.5 * dpr);
      ctx.beginPath();
      ctx.moveTo(splitX, 0);
      ctx.lineTo(splitX, targetH);
      ctx.stroke();
      ctx.restore();
    }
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
  ]);

  const effectivePolarity = resolvePolarity(altHeld);
  const isSubtracting = effectivePolarity === 'subtract';
  const showMaskOverlay =
    isPainting || showBrushMask || (isSubtracting && cursorPos !== null && !splitCompare && !showOriginal && brushTool !== 'none');

  // Render translucent brush density map overlay while painting, hovering in subtract mode, or when Show Map is enabled
  useEffect(() => {
    const overlay = overlayCanvasRef.current;
    if (!overlay || brushWidth <= 0 || brushHeight <= 0) return;

    if (overlay.width !== brushWidth || overlay.height !== brushHeight) {
      overlay.width = brushWidth;
      overlay.height = brushHeight;
    }

    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, brushWidth, brushHeight);

    if (!showMaskOverlay) return;

    const imgData = ctx.createImageData(brushWidth, brushHeight);
    const data = imgData.data;
    const isBgTool = brushTool === 'unifyBg';

    for (let i = 0; i < brushMap.length; i++) {
      const p = i * 4;
      const bgVal = bgMaskMap[i] ?? 0;

      if ((isBgTool || showBrushMask) && bgVal < -0.03) {
        data[p] = 31;
        data[p + 1] = 216;
        data[p + 2] = 138;
        data[p + 3] = Math.round(Math.min(1, -bgVal) * (isPainting ? 128 : 94));
        continue;
      }

      const v = brushMap[i];
      if (Math.abs(v) < 0.04) continue;
      if (v > 0) {
        // Detail brush: LolyLine studio blue highlight (matches Oil & Fluted masks)
        data[p] = 95;
        data[p + 1] = 164;
        data[p + 2] = 249;
        data[p + 3] = Math.round(Math.min(1, v) * (isPainting ? 115 : 88));
      } else {
        // Simplify brush: LolyLine amber highlight
        data[p] = 245;
        data[p + 1] = 159;
        data[p + 2] = 51;
        data[p + 3] = Math.round(Math.min(1, -v) * (isPainting ? 110 : 84));
      }
    }

    ctx.putImageData(imgData, 0, 0);
  }, [brushMap, bgMaskMap, brushWidth, brushHeight, brushTool, isPainting, showMaskOverlay]);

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
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      setIsDraggingSplit(true);
      onSplitPosChange(coords.nx);
      return;
    }

    if (brushTool === 'none' || showOriginal) return;

    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    setIsPainting(true);
    lastPaintPosRef.current = { nx: coords.nx, ny: coords.ny };
    onBrushStrokeStart();
    onBrushPaint(coords.nx, coords.ny, resolvePolarity(e.altKey));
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
      } catch { /* synthetic pointer */ }
      return;
    }

    if (isPainting) {
      setIsPainting(false);
      lastPaintPosRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch { /* synthetic pointer */ }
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
    ? Math.max(18, brushRadiusNorm * 2 * Math.min(containerRef.current.clientWidth, containerRef.current.clientHeight))
    : 48;

  const canPaint = !splitCompare && !showOriginal && brushTool !== 'none';

  const cursorBorderColor = isSubtracting
    ? '#f59f33'
    : brushTool === 'detail'
      ? '#5fa4f9'
      : brushTool === 'unifyBg'
        ? '#1fd88a'
        : '#9aa2b8';

  const cursorBgColor = isSubtracting
    ? 'rgba(245, 159, 51, 0.14)'
    : brushTool === 'detail'
      ? 'rgba(95, 164, 249, 0.14)'
      : brushTool === 'unifyBg'
        ? 'rgba(31, 216, 138, 0.14)'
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

      {/* Crisp brush preview ring on desktop hover (Solid + for Add, Dashed − for Subtract) */}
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

import React from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import type { BrushPolarity } from '../engine/types';

interface StudioBrushPanelProps {
  sectionTitle: string;
  activeBadge: string;
  polarity: BrushPolarity;
  onPolarityChange: (polarity: BrushPolarity) => void;
  addLabel: string;
  eraseLabel: string;
  brushSize: number;
  minSizePct?: number;
  maxSizePct?: number;
  brushSizeLabel: string;
  onBrushSizeChange: (normSize: number) => void;
  transparency?: number;
  transparencyLabel?: string;
  onTransparencyChange?: (alpha: number) => void;
  showMask: boolean;
  showMaskLabel: string;
  onToggleShowMask: () => void;
  canUndo: boolean;
  undoLabel: string;
  onUndo: () => void;
  canClear: boolean;
  clearLabel: string;
  onClear: () => void;
  hint: string;
  topSlot?: React.ReactNode;
  extraControlsSlot?: React.ReactNode;
}

export const StudioBrushPanel: React.FC<StudioBrushPanelProps> = ({
  sectionTitle,
  activeBadge,
  polarity,
  onPolarityChange,
  addLabel,
  eraseLabel,
  brushSize,
  minSizePct = 2,
  maxSizePct = 22,
  brushSizeLabel,
  onBrushSizeChange,
  transparency,
  transparencyLabel,
  onTransparencyChange,
  showMask,
  showMaskLabel,
  onToggleShowMask,
  canUndo,
  undoLabel,
  onUndo,
  canClear,
  clearLabel,
  onClear,
  hint,
  topSlot,
  extraControlsSlot,
}) => {
  return (
    <div className="bg-[#1b2030] border border-[#2b334b] rounded-xl p-3 space-y-3">
      {/* Unified Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9] truncate">
            {sectionTitle}
          </span>
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#1e5236]/80 border border-[#1fd88a]/60 text-[9.5px] font-semibold text-[#1fd88a] shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[#1fd88a]" />
            <span>{activeBadge}</span>
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleShowMask}
            className={`px-2 py-1.5 rounded-lg border text-[10px] font-semibold transition-colors cursor-pointer ${
              showMask
                ? 'bg-[#1f3b60] border-[#5fa4f9] text-white'
                : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
            }`}
          >
            {showMaskLabel}
          </button>
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title={undoLabel}
            aria-label={undoLabel}
            className="p-1.5 rounded-lg bg-[#141822] border border-[#2b334b] text-[#9aa2b8] hover:text-white hover:border-[#5fa4f9] disabled:opacity-35 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canClear}
            onClick={onClear}
            title={clearLabel}
            aria-label={clearLabel}
            className="p-1.5 rounded-lg bg-[#141822] border border-[#2b334b] text-[#9aa2b8] hover:text-[#e05252] hover:border-[#e05252]/70 disabled:opacity-35 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Optional Tool Selector (e.g. Poly 3 geometric brushes) */}
      {topSlot}

      {/* Unified + Paint / - Erase Touch Buttons */}
      <div className="flex items-center gap-1.5">
        <div className="grid grid-cols-2 gap-1.5 flex-1">
          <button
            type="button"
            onClick={() => onPolarityChange('add')}
            className={`py-2 px-2.5 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
              polarity === 'add'
                ? 'bg-[#1f3b60] border-[#5fa4f9] text-white shadow-sm'
                : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
            }`}
          >
            {addLabel}
          </button>
          <button
            type="button"
            onClick={() => onPolarityChange('subtract')}
            className={`py-2 px-2.5 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
              polarity === 'subtract'
                ? 'bg-[#5a3c14] border-[#f59f33] text-white shadow-sm'
                : 'bg-[#141822] border-[#2b334b] text-[#9aa2b8] hover:text-white'
            }`}
          >
            {eraseLabel}
          </button>
        </div>
        <span
          title="X"
          className="hidden lg:inline-flex items-center justify-center px-2 py-2 rounded-lg bg-[#141822] border border-[#2b334b] text-[10px] font-mono-num text-[#9aa2b8] shrink-0"
        >
          X
        </span>
      </div>

      {/* Unified Brush Size + Optional Brush Transparency */}
      <div className="space-y-2.5">
        <div>
          <div className="flex justify-between text-[11px] mb-1">
            <span className="text-[#9aa2b8]">{brushSizeLabel}</span>
            <span className="font-mono-num font-semibold text-white">
              {Math.round(brushSize * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={minSizePct}
            max={maxSizePct}
            step={1}
            value={Math.round(brushSize * 100)}
            onChange={(e) => onBrushSizeChange(Number(e.target.value) / 100)}
            className="loly-slider"
          />
        </div>

        {transparency !== undefined && transparencyLabel && onTransparencyChange && (
          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-[#9aa2b8]">{transparencyLabel}</span>
              <span className="font-mono-num font-semibold text-[#1fd88a]">
                {Math.round(transparency * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={transparency}
              onChange={(e) => onTransparencyChange(Number(e.target.value))}
              className="loly-slider loly-slider-green"
            />
          </div>
        )}
      </div>

      {/* Optional Engine-Specific Brush Sub-Controls (e.g. Poly Detail / Unify Zone) */}
      {extraControlsSlot}

      {/* Concise Hint */}
      <p className="text-[10.5px] text-[#9aa2b8] leading-snug">{hint}</p>
    </div>
  );
};

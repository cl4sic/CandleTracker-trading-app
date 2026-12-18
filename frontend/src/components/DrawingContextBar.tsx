import React from 'react';
import { Copy, Lock, Pencil, Trash2, Unlock } from 'lucide-react';
import type { DrawingLineStyle, DrawingObject } from '@candletracker/shared';
import { useI18n } from '../i18n/I18nContext';

export interface DrawingContextBarProps {
  drawing: DrawingObject;
  onUpdateDrawing: (updated: DrawingObject) => void;
  onEditText: (drawing: DrawingObject) => void;
  onDuplicate: (drawing: DrawingObject) => void;
  onDelete: (id: string) => void;
}

const COLOR_SWATCHES = [
  '#2962FF',
  '#00E676',
  '#FF5252',
  '#FF9800',
  '#00FFFF',
  '#E6EDF3',
] as const;

export const DrawingContextBar: React.FC<DrawingContextBarProps> = ({
  drawing,
  onUpdateDrawing,
  onEditText,
  onDuplicate,
  onDelete,
}) => {
  const { t } = useI18n();
  const lineStyles: ReadonlyArray<{ value: DrawingLineStyle; label: string }> = [
    { value: 'solid', label: t.lineSolid },
    { value: 'dashed', label: t.lineDashed },
    { value: 'dotted', label: t.lineDotted },
  ];

  const updateStyle = (patch: Partial<DrawingObject['style']>) => {
    onUpdateDrawing({
      ...drawing,
      style: { ...drawing.style, ...patch },
      updatedAt: Date.now(),
    });
  };

  const toolLabelMap: Record<DrawingObject['tool'], string> = {
    trendline: t.toolTrendline,
    hline: t.toolHline,
    vline: t.toolVline,
    channel: t.toolChannel,
    long_position: t.toolLongPosition,
    short_position: t.toolShortPosition,
    brush: t.toolBrush,
    ruler: t.toolRuler,
    text: t.toolText,
  };

  return (
    <div
      data-testid="drawing-context-bar"
      className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1E222D]/95 backdrop-blur border border-[#2A2E39] shadow-2xl text-xs"
    >
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E6EDF3] px-1">
        <span>{toolLabelMap[drawing.tool] ?? drawing.tool}</span>
        <span className="sr-only">{drawing.tool}</span>
      </span>

      <div className="h-4 w-px bg-[#2A2E39]" />

      {/* Color Swatches */}
      <div className="flex items-center gap-1">
        {COLOR_SWATCHES.map((hex) => (
          <button
            key={hex}
            type="button"
            aria-label={`Color ${hex}`}
            onClick={() => updateStyle({ color: hex })}
            className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
              drawing.style.color.toLowerCase() === hex.toLowerCase()
                ? 'border-white scale-110'
                : 'border-[#2A2E39]'
            }`}
            style={{ backgroundColor: hex }}
          />
        ))}
        <input
          type="color"
          data-testid="drawing-style-color"
          aria-label="Color"
          value={drawing.style.color}
          onChange={(e) => updateStyle({ color: e.target.value })}
          className="w-5 h-5 bg-transparent border-0 cursor-pointer p-0"
        />
      </div>

      <div className="h-4 w-px bg-[#2A2E39]" />

      {/* Line Width */}
      <div className="flex items-center gap-0.5">
        {[1, 2, 3, 4].map((w) => (
          <button
            key={w}
            type="button"
            data-testid={`drawing-style-width-${w}`}
            aria-label={`${w}px`}
            onClick={() => updateStyle({ lineWidth: w })}
            className={`px-1.5 py-0.5 rounded text-[11px] tabular-nums cursor-pointer ${
              drawing.style.lineWidth === w
                ? 'bg-[#2962FF] text-white'
                : 'bg-[#131722] text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            {w}px
          </button>
        ))}
      </div>

      <div className="h-4 w-px bg-[#2A2E39]" />

      {/* Line Style */}
      <div className="flex items-center gap-0.5">
        {lineStyles.map((st) => (
          <button
            key={st.value}
            type="button"
            data-testid={`drawing-style-line-${st.value}`}
            aria-label={st.label}
            onClick={() => updateStyle({ lineStyle: st.value })}
            className={`px-1.5 py-0.5 rounded text-[11px] cursor-pointer ${
              drawing.style.lineStyle === st.value
                ? 'bg-[#2962FF] text-white'
                : 'bg-[#131722] text-[#8B949E] hover:text-[#E6EDF3]'
            }`}
          >
            {st.label}
          </button>
        ))}
      </div>

      {drawing.tool === 'text' && (
        <>
          <div className="h-4 w-px bg-[#2A2E39]" />
          <button
            type="button"
            data-testid="drawing-edit-text"
            aria-label={t.textEditBtn}
            onClick={() => onEditText(drawing)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#131722] hover:bg-[#2A2E39] text-[#E6EDF3] cursor-pointer"
          >
            <Pencil className="w-3 h-3" />
            <span>{t.textEditBtn}</span>
          </button>
        </>
      )}

      <div className="h-4 w-px bg-[#2A2E39]" />

      {/* Duplicate */}
      <button
        type="button"
        data-testid="drawing-duplicate-btn"
        aria-label={t.duplicateDrawingTitle}
        title={t.duplicateDrawingTitle}
        onClick={() => onDuplicate(drawing)}
        className="p-1 rounded text-[#8B949E] hover:bg-[#131722] hover:text-[#E6EDF3] cursor-pointer"
      >
        <Copy className="w-3.5 h-3.5" />
      </button>

      {/* Lock Toggle */}
      <button
        type="button"
        data-testid="drawing-toggle-lock"
        aria-label={drawing.locked ? t.unlockDrawing : t.lockDrawing}
        title={drawing.locked ? t.unlockDrawing : t.lockDrawing}
        onClick={() =>
          onUpdateDrawing({
            ...drawing,
            locked: !drawing.locked,
            updatedAt: Date.now(),
          })
        }
        className={`p-1 rounded cursor-pointer ${
          drawing.locked
            ? 'bg-[#FF9800]/20 text-[#FF9800]'
            : 'text-[#8B949E] hover:bg-[#131722] hover:text-[#E6EDF3]'
        }`}
      >
        {drawing.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
      </button>

      {/* Delete */}
      <button
        type="button"
        data-testid="drawing-delete-btn"
        aria-label={t.deleteDrawing}
        title={t.deleteDrawing}
        onClick={() => onDelete(drawing.id)}
        className="p-1 rounded text-[#EF5350] hover:bg-[#F44336]/20 cursor-pointer"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

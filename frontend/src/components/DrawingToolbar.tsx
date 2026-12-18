import React from 'react';
import {
  ArrowDownFromLine,
  ArrowUpFromLine,
  Brush,
  Columns2,
  Eye,
  EyeOff,
  Magnet,
  Minus,
  MousePointer,
  Redo2,
  Ruler,
  SeparatorVertical,
  Trash2,
  TrendingUp,
  Type,
  Undo2,
} from 'lucide-react';
import type { DrawingToolType } from '@candletracker/shared';
import { useI18n } from '../i18n/I18nContext';

export interface DrawingToolbarProps {
  activeTool: DrawingToolType | null;
  magnetEnabled: boolean;
  drawingsVisible: boolean;
  hasSelectedDrawing: boolean;
  hasAnyDrawings: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  orientation?: 'vertical' | 'grid';
  onSelectTool: (tool: DrawingToolType | null) => void;
  onToggleMagnet: () => void;
  onToggleDrawingsVisible: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onDeleteSelected: () => void;
  onClearAllDrawings?: () => void;
}

interface ToolItem {
  id: DrawingToolType | 'pointer';
  tool: DrawingToolType | null;
  label: string;
  shortLabel: string;
  testId: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const DrawingToolbar: React.FC<DrawingToolbarProps> = ({
  activeTool,
  magnetEnabled,
  drawingsVisible,
  hasSelectedDrawing,
  hasAnyDrawings,
  canUndo = false,
  canRedo = false,
  orientation = 'vertical',
  onSelectTool,
  onToggleMagnet,
  onToggleDrawingsVisible,
  onUndo,
  onRedo,
  onDeleteSelected,
  onClearAllDrawings,
}) => {
  const { t } = useI18n();
  const toolItems: readonly ToolItem[] = [
    { id: 'pointer', tool: null, label: t.toolPointer, shortLabel: t.toolPointerShort, testId: 'tool-pointer', icon: MousePointer },
    { id: 'trendline', tool: 'trendline', label: t.toolTrendline, shortLabel: t.toolTrendlineShort, testId: 'tool-trendline', icon: TrendingUp },
    { id: 'hline', tool: 'hline', label: t.toolHline, shortLabel: t.toolHlineShort, testId: 'tool-hline', icon: Minus },
    { id: 'vline', tool: 'vline', label: t.toolVline, shortLabel: t.toolVlineShort, testId: 'tool-vline', icon: SeparatorVertical },
    { id: 'channel', tool: 'channel', label: t.toolChannel, shortLabel: t.toolChannelShort, testId: 'tool-channel', icon: Columns2 },
    { id: 'long_position', tool: 'long_position', label: t.toolLongPosition, shortLabel: t.toolLongPositionShort, testId: 'tool-long-position', icon: ArrowUpFromLine },
    { id: 'short_position', tool: 'short_position', label: t.toolShortPosition, shortLabel: t.toolShortPositionShort, testId: 'tool-short-position', icon: ArrowDownFromLine },
    { id: 'brush', tool: 'brush', label: t.toolBrush, shortLabel: t.toolBrushShort, testId: 'tool-brush', icon: Brush },
    { id: 'ruler', tool: 'ruler', label: t.toolRuler, shortLabel: t.toolRulerShort, testId: 'tool-ruler', icon: Ruler },
    { id: 'text', tool: 'text', label: t.toolText, shortLabel: t.toolTextShort, testId: 'tool-text', icon: Type },
  ];

  if (orientation === 'grid') {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {toolItems.map((item) => {
            const Icon = item.icon;
            const active = activeTool === item.tool;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`${item.testId}-mobile`}
                aria-label={item.label}
                aria-pressed={active}
                onClick={() => onSelectTool(item.tool)}
                className={`flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2962FF]/20 border-[#2962FF] text-[#E6EDF3]'
                    : 'bg-[#1E222D] border-[#2A2E39] text-[#8B949E] hover:text-[#E6EDF3]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-full text-[11px]">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#2A2E39]">
          <button
            type="button"
            data-testid="tool-magnet-mobile"
            aria-pressed={magnetEnabled}
            onClick={onToggleMagnet}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg border text-xs cursor-pointer ${
              magnetEnabled
                ? 'bg-[#2962FF]/20 border-[#2962FF] text-[#E6EDF3]'
                : 'bg-[#1E222D] border-[#2A2E39] text-[#8B949E]'
            }`}
          >
            <Magnet className="w-4 h-4" />
            <span>{t.magnetLabel}</span>
          </button>

          <button
            type="button"
            data-testid="tool-toggle-drawings-mobile"
            aria-pressed={!drawingsVisible}
            onClick={onToggleDrawingsVisible}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg border text-xs cursor-pointer ${
              !drawingsVisible
                ? 'bg-[#FF9800]/15 border-[#FF9800]/50 text-[#FF9800]'
                : 'bg-[#1E222D] border-[#2A2E39] text-[#8B949E]'
            }`}
          >
            {drawingsVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            <span>{drawingsVisible ? t.visibleLabel : t.hiddenLabel}</span>
          </button>

          <button
            type="button"
            data-testid="tool-delete-selected-mobile"
            disabled={!hasSelectedDrawing && !hasAnyDrawings}
            onClick={hasSelectedDrawing ? onDeleteSelected : onClearAllDrawings}
            className="flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg border border-[#2A2E39] bg-[#1E222D] text-[#EF5350] disabled:opacity-40 text-xs cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>{hasSelectedDrawing ? t.deleteLabel : t.clearLabel}</span>
          </button>
        </div>

        {(onUndo || onRedo) && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="tool-undo-mobile"
              disabled={!canUndo}
              onClick={onUndo}
              className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg border border-[#2A2E39] bg-[#1E222D] text-[#E6EDF3] disabled:opacity-40 text-xs cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
              <span>{t.undoLabel}</span>
            </button>
            <button
              type="button"
              data-testid="tool-redo-mobile"
              disabled={!canRedo}
              onClick={onRedo}
              className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg border border-[#2A2E39] bg-[#1E222D] text-[#E6EDF3] disabled:opacity-40 text-xs cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
              <span>{t.redoLabel}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <aside
      aria-label="Drawing toolbar"
      data-testid="drawing-toolbar-desktop"
      className="hidden lg:flex w-11 shrink-0 bg-[#131722] border-r border-[#2A2E39] flex-col items-center py-2 gap-1 overflow-y-auto no-scrollbar"
    >
      {toolItems.map((item) => {
        const Icon = item.icon;
        const active = activeTool === item.tool;
        return (
          <button
            key={item.id}
            type="button"
            data-testid={item.testId}
            aria-label={item.label}
            aria-pressed={active}
            title={item.label}
            onClick={() => onSelectTool(item.tool)}
            className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer ${
              active
                ? 'bg-[#2962FF] text-white shadow-sm'
                : 'text-[#8B949E] hover:bg-[#1E222D] hover:text-[#E6EDF3]'
            }`}
          >
            <Icon className="w-4 h-4" />
          </button>
        );
      })}

      <div className="w-6 h-px bg-[#2A2E39] my-1.5" />

      <button
        type="button"
        data-testid="tool-magnet"
        aria-label={t.magnetLabel}
        aria-pressed={magnetEnabled}
        title={`${t.magnetTitle} (M)`}
        onClick={onToggleMagnet}
        className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer ${
          magnetEnabled
            ? 'bg-[#2962FF]/25 text-[#2962FF] border border-[#2962FF]/60'
            : 'text-[#8B949E] hover:bg-[#1E222D] hover:text-[#E6EDF3]'
        }`}
      >
        <Magnet className="w-4 h-4" />
      </button>

      <button
        type="button"
        data-testid="tool-toggle-drawings"
        aria-label={drawingsVisible ? t.hideDrawingsTitle : t.showDrawingsTitle}
        aria-pressed={!drawingsVisible}
        title={drawingsVisible ? t.hideDrawingsTitle : t.showDrawingsTitle}
        onClick={onToggleDrawingsVisible}
        className={`w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer ${
          !drawingsVisible
            ? 'bg-[#FF9800]/20 text-[#FF9800]'
            : 'text-[#8B949E] hover:bg-[#1E222D] hover:text-[#E6EDF3]'
        }`}
      >
        {drawingsVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
      </button>

      {onUndo && (
        <button
          type="button"
          data-testid="tool-undo"
          aria-label={t.undoTitle}
          title={t.undoTitle}
          disabled={!canUndo}
          onClick={onUndo}
          className="w-8 h-8 rounded flex items-center justify-center text-[#8B949E] hover:bg-[#1E222D] hover:text-[#E6EDF3] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <Undo2 className="w-4 h-4" />
        </button>
      )}

      {onRedo && (
        <button
          type="button"
          data-testid="tool-redo"
          aria-label={t.redoTitle}
          title={t.redoTitle}
          disabled={!canRedo}
          onClick={onRedo}
          className="w-8 h-8 rounded flex items-center justify-center text-[#8B949E] hover:bg-[#1E222D] hover:text-[#E6EDF3] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <Redo2 className="w-4 h-4" />
        </button>
      )}

      <button
        type="button"
        data-testid="tool-delete-selected"
        aria-label={
          hasSelectedDrawing
            ? t.deleteSelectedTitle
            : t.clearAllTitle
        }
        title={
          hasSelectedDrawing
            ? t.deleteSelectedTitle
            : t.clearAllTitle
        }
        disabled={!hasSelectedDrawing && !hasAnyDrawings}
        onClick={hasSelectedDrawing ? onDeleteSelected : onClearAllDrawings}
        className="w-8 h-8 rounded flex items-center justify-center text-[#8B949E] hover:bg-[#F44336]/15 hover:text-[#EF5350] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
      >
        <Trash2 className="w-4 h-4" />
      </button>
    </aside>
  );
};

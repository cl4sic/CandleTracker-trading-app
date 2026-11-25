import React from 'react';
import {
  Brush,
  Columns2,
  Eye,
  EyeOff,
  Magnet,
  Minus,
  MousePointer,
  Ruler,
  Trash2,
  TrendingUp,
  Type,
} from 'lucide-react';
import type { DrawingToolType } from '@aries/shared';
import { useI18n } from '../i18n/I18nContext';

export interface DrawingToolbarProps {
  activeTool: DrawingToolType | null;
  magnetEnabled: boolean;
  drawingsVisible: boolean;
  hasSelectedDrawing: boolean;
  hasAnyDrawings: boolean;
  orientation?: 'vertical' | 'grid';
  onSelectTool: (tool: DrawingToolType | null) => void;
  onToggleMagnet: () => void;
  onToggleDrawingsVisible: () => void;
  onDeleteSelected: () => void;
  onClearAllDrawings?: () => void;
}

interface ToolItem {
  id: DrawingToolType | 'pointer';
  tool: DrawingToolType | null;
  label: string;
  testId: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const DrawingToolbar: React.FC<DrawingToolbarProps> = ({
  activeTool,
  magnetEnabled,
  drawingsVisible,
  hasSelectedDrawing,
  hasAnyDrawings,
  orientation = 'vertical',
  onSelectTool,
  onToggleMagnet,
  onToggleDrawingsVisible,
  onDeleteSelected,
  onClearAllDrawings,
}) => {
  const { t } = useI18n();
  const toolItems: readonly ToolItem[] = [
    { id: 'pointer', tool: null, label: t.toolPointer, testId: 'tool-pointer', icon: MousePointer },
    { id: 'trendline', tool: 'trendline', label: t.toolTrendline, testId: 'tool-trendline', icon: TrendingUp },
    { id: 'hline', tool: 'hline', label: t.toolHline, testId: 'tool-hline', icon: Minus },
    { id: 'channel', tool: 'channel', label: t.toolChannel, testId: 'tool-channel', icon: Columns2 },
    { id: 'brush', tool: 'brush', label: t.toolBrush, testId: 'tool-brush', icon: Brush },
    { id: 'ruler', tool: 'ruler', label: t.toolRuler, testId: 'tool-ruler', icon: Ruler },
    { id: 'text', tool: 'text', label: t.toolText, testId: 'tool-text', icon: Type },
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
                <span className="truncate max-w-full text-[11px]">{item.label.split(' ')[0]}</span>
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
      </div>
    );
  }

  return (
    <aside
      aria-label="Drawing toolbar"
      data-testid="drawing-toolbar-desktop"
      className="hidden lg:flex w-11 shrink-0 bg-[#131722] border-r border-[#2A2E39] flex-col items-center py-2 gap-1"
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
        title={t.magnetTitle}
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

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  Layers,
  Maximize2,
  Minimize2,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import type {
  BacktestTrade,
  Candle,
  ChartSeriesMode,
  DrawingObject,
  DrawingStyle,
  DrawingToolType,
  IndicatorDefinition,
  IndicatorInstanceConfig,
  IndicatorResult,
  PriceScaleModeType,
  Timeframe,
} from '@candletracker/shared';
import { useI18n } from '../i18n/I18nContext';
import { useCandleTrackerChart, type IndicatorLegendReadout } from './useCandleTrackerChart';

export interface CandleTrackerChartProps {
  symbol: string;
  displayName?: string;
  timeframe: Timeframe;
  candles: readonly Candle[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  seriesMode: ChartSeriesMode;
  priceScaleMode: PriceScaleModeType;
  autoScaleEnabled?: boolean;
  activeTool: DrawingToolType | null;
  magnetEnabled: boolean;
  drawingsVisible: boolean;
  drawings: DrawingObject[];
  selectedDrawingId: string | null;
  defaultDrawingStyle: DrawingStyle;
  indicators: IndicatorInstanceConfig[];
  indicatorResults: ReadonlyMap<string, IndicatorResult>;
  indicatorDefinitions: ReadonlyMap<string, IndicatorDefinition>;
  backtestTrades?: BacktestTrade[];
  highlightedBacktestTradeId?: string | null;
  focusTradeTime?: number | null;
  onConsumeFocusTrade?: () => void;
  pricePrecision?: number;
  onSelectDrawing: (id: string | null) => void;
  onSaveDrawing: (drawing: DrawingObject) => void;
  onDeleteDrawing: (id: string) => void;
  onDuplicateDrawing?: (id: string) => void;
  onActiveToolComplete?: () => void;
  onToggleIndicatorVisibility: (instanceId: string) => void;
  onEditIndicator: (instanceId: string) => void;
  onMoveIndicator: (instanceId: string, direction: 'up' | 'down') => void;
  onRemoveIndicator: (instanceId: string) => void;
  onMergeIndicator?: (instanceId: string, targetHostInstanceId: string | null) => void;
  onToggleIndicatorScaleSide?: (instanceId: string) => void;
  chartFullscreen?: boolean;
  onToggleChartFullscreen?: () => void;
  onRequestEditTextRef?: React.MutableRefObject<((drawing: DrawingObject) => void) | null>;
}

function formatReadoutNumber(value: number | null, precision = 2): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1000) {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: Math.min(2, precision),
      maximumFractionDigits: Math.min(2, precision),
    });
  }
  if (abs >= 1) return value.toFixed(Math.max(2, Math.min(4, precision)));
  return value.toFixed(Math.max(4, precision));
}

export const CandleTrackerChart: React.FC<CandleTrackerChartProps> = ({
  symbol,
  displayName,
  timeframe,
  candles,
  loading = false,
  error = null,
  onRetry,
  seriesMode,
  priceScaleMode,
  autoScaleEnabled = false,
  activeTool,
  magnetEnabled,
  drawingsVisible,
  drawings,
  selectedDrawingId,
  defaultDrawingStyle,
  indicators,
  indicatorResults,
  indicatorDefinitions,
  backtestTrades = [],
  highlightedBacktestTradeId = null,
  focusTradeTime = null,
  onConsumeFocusTrade,
  pricePrecision = 2,
  onSelectDrawing,
  onSaveDrawing,
  onDeleteDrawing,
  onDuplicateDrawing,
  onActiveToolComplete,
  onToggleIndicatorVisibility,
  onEditIndicator,
  onMoveIndicator,
  onRemoveIndicator,
  onMergeIndicator,
  onToggleIndicatorScaleSide,
  chartFullscreen = false,
  onToggleChartFullscreen,
  onRequestEditTextRef,
}) => {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const [textInputValue, setTextInputValue] = useState('');
  const [openMergeMenuForId, setOpenMergeMenuForId] = useState<string | null>(null);

  useEffect(() => {
    if (!openMergeMenuForId) return;
    const closeMenu = () => setOpenMergeMenuForId(null);
    window.addEventListener('pointerdown', closeMenu);
    return () => window.removeEventListener('pointerdown', closeMenu);
  }, [openMergeMenuForId]);

  const {
    paneRects,
    priceLegend,
    indicatorLegends,
    indicatorTables,
    textDraft,
    setTextDraft,
    commitTextDraft,
    openTextEditorForDrawing,
    fitChartContent,
    maximizedPaneIndex,
    toggleMaximizePane,
    cursorStyle,
  } = useCandleTrackerChart({
    containerRef,
    symbol,
    timeframe,
    candles,
    loading,
    seriesMode,
    priceScaleMode,
    autoScaleEnabled,
    activeTool,
    magnetEnabled,
    drawingsVisible,
    drawings,
    selectedDrawingId,
    defaultDrawingStyle,
    indicators,
    indicatorResults,
    indicatorDefinitions,
    backtestTrades,
    highlightedBacktestTradeId,
    focusTradeTime,
    onConsumeFocusTrade,
    pricePrecision,
    onSelectDrawing,
    onSaveDrawing,
    onDeleteDrawing,
    onDuplicateDrawing,
    onActiveToolComplete,
    onToggleChartFullscreen,
  });

  useEffect(() => {
    if (onRequestEditTextRef) {
      onRequestEditTextRef.current = openTextEditorForDrawing;
    }
  }, [onRequestEditTextRef, openTextEditorForDrawing]);

  useEffect(() => {
    if (textDraft) {
      setTextInputValue(textDraft.initialText);
      requestAnimationFrame(() => {
        textInputRef.current?.focus();
        textInputRef.current?.select();
      });
    }
  }, [textDraft]);

  const overlayLegends = indicatorLegends.filter((l) => l.pane === 'overlay');
  const separateLegends = indicatorLegends.filter((l) => l.pane === 'separate');
  const separateHostLegends = separateLegends.filter((l) => !l.mergedIntoInstanceId);
  const hostIdsWithChildren = new Set(
    separateLegends
      .map((l) => l.mergedIntoInstanceId)
      .filter((id): id is string => Boolean(id))
  );

  const isPositiveBar =
    (priceLegend.change ?? 0) >= 0;

  const renderIndicatorControls = (
    legend: IndicatorLegendReadout,
    sepIdx?: number,
    sepTotal?: number
  ) => {
    const canQuickUnmerge = Boolean(legend.mergedIntoInstanceId) && Boolean(onMergeIndicator);
    const otherHosts = separateHostLegends.filter((h) => h.instanceId !== legend.instanceId);
    const canQuickMerge =
      legend.pane === 'separate' &&
      !legend.mergedIntoInstanceId &&
      !hostIdsWithChildren.has(legend.instanceId) &&
      otherHosts.length > 0 &&
      Boolean(onMergeIndicator);
    const quickMergeTarget = canQuickMerge
      ? otherHosts[0]!
      : null;

    return (
      <div className="inline-flex items-center gap-0.5 ml-1 pointer-events-auto">
        <button
          type="button"
          data-testid={`pane-toggle-visibility-${legend.instanceId}`}
          aria-label={`${legend.visible ? t.hideIndicator : t.showIndicator} ${legend.title}`}
          title={legend.visible ? t.hideIndicator : t.showIndicator}
          onClick={(e) => {
            e.stopPropagation();
            onToggleIndicatorVisibility(legend.instanceId);
          }}
          className="p-1 rounded hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] transition-colors cursor-pointer"
        >
          {legend.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          data-testid={`pane-settings-${legend.instanceId}`}
          aria-label={`${t.parameters} ${legend.title}`}
          title={t.parameters}
          onClick={(e) => {
            e.stopPropagation();
            onEditIndicator(legend.instanceId);
          }}
          className="p-1 rounded hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] transition-colors cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
        {canQuickMerge && otherHosts.length === 1 && quickMergeTarget && (
          <button
            type="button"
            data-testid={`pane-quick-merge-${legend.instanceId}`}
            aria-label={`${legend.title} -> ${quickMergeTarget.title}`}
            title={t.overlapWith(quickMergeTarget.title)}
            onClick={(e) => {
              e.stopPropagation();
              onMergeIndicator?.(legend.instanceId, quickMergeTarget.instanceId);
            }}
            className="p-1 rounded hover:bg-[#1E222D] text-[#8AB4F8] hover:text-[#E6EDF3] transition-colors cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
          </button>
        )}
        {canQuickMerge && otherHosts.length > 1 && (
          <div
            className="relative inline-flex"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              data-testid={`pane-quick-merge-${legend.instanceId}`}
              aria-label={`${t.overlapMenuPrompt} ${legend.title}`}
              aria-expanded={openMergeMenuForId === legend.instanceId}
              title={t.overlapMenuPrompt}
              onClick={(e) => {
                e.stopPropagation();
                setOpenMergeMenuForId((cur) =>
                  cur === legend.instanceId ? null : legend.instanceId
                );
              }}
              className="p-1 rounded hover:bg-[#1E222D] text-[#8AB4F8] hover:text-[#E6EDF3] transition-colors cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
            </button>
            {openMergeMenuForId === legend.instanceId && (
              <div
                data-testid={`pane-merge-menu-${legend.instanceId}`}
                className="absolute left-0 top-full mt-1 z-30 min-w-[168px] py-1 rounded-md bg-[#131722] border border-[#2A2E39] shadow-xl flex flex-col"
              >
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#8B949E] border-b border-[#2A2E39]/70">
                  {t.overlapInPanel}
                </div>
                {otherHosts.map((host) => (
                  <button
                    key={host.instanceId}
                    type="button"
                    data-testid={`pane-merge-option-${legend.instanceId}-${host.instanceId}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenMergeMenuForId(null);
                      onMergeIndicator?.(legend.instanceId, host.instanceId);
                    }}
                    className="w-full text-left px-2.5 py-1.5 text-[11px] text-[#E6EDF3] hover:bg-[#2962FF]/20 hover:text-white cursor-pointer flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{host.title}</span>
                    <span className="text-[10px] text-[#8AB4F8] shrink-0">{t.leftShort}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {canQuickUnmerge && (
          <button
            type="button"
            data-testid={`pane-quick-unmerge-${legend.instanceId}`}
            aria-label={`${t.separateToOwnPane} ${legend.title}`}
            title={t.separateToOwnPane}
            onClick={(e) => {
              e.stopPropagation();
              onMergeIndicator?.(legend.instanceId, null);
            }}
            className="px-1 py-0.5 rounded bg-[#2962FF]/15 hover:bg-[#2962FF]/30 text-[10px] text-[#8AB4F8] transition-colors cursor-pointer"
          >
            {t.separateBtn}
          </button>
        )}
        {legend.pane === 'separate' && !legend.mergedIntoInstanceId && paneRects.length > 1 && (
          <button
            type="button"
            data-testid={`pane-maximize-${legend.instanceId}`}
            aria-label={
              maximizedPaneIndex === legend.paneIndex
                ? `${t.restoreNormalTitle} ${legend.title}`
                : `${t.maximizePaneTitle} ${legend.title}`
            }
            title={
              maximizedPaneIndex === legend.paneIndex
                ? t.restoreNormalTitle
                : t.maximizePaneTitle
            }
            onClick={(e) => {
              e.stopPropagation();
              toggleMaximizePane(legend.paneIndex);
            }}
            className="p-1 rounded hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] transition-colors cursor-pointer"
          >
            {maximizedPaneIndex === legend.paneIndex ? (
              <Minimize2 className="w-3.5 h-3.5 text-[#2962FF]" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        )}
        {sepIdx !== undefined && sepTotal !== undefined && sepTotal > 1 && (
          <>
            <button
              type="button"
              disabled={sepIdx === 0}
              data-testid={`pane-move-up-${legend.instanceId}`}
              aria-label={`${t.moveUp} ${legend.title}`}
              title={t.moveUp}
              onClick={(e) => {
                e.stopPropagation();
                onMoveIndicator(legend.instanceId, 'up');
              }}
              className="p-1 rounded hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={sepIdx === sepTotal - 1}
              data-testid={`pane-move-down-${legend.instanceId}`}
              aria-label={`${t.moveDown} ${legend.title}`}
              title={t.moveDown}
              onClick={(e) => {
                e.stopPropagation();
                onMoveIndicator(legend.instanceId, 'down');
              }}
              className="p-1 rounded hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </>
        )}
        <button
          type="button"
          data-testid={`pane-remove-${legend.instanceId}`}
          aria-label={`${t.removeIndicator} ${legend.title}`}
          title={t.removeIndicator}
          onClick={(e) => {
            e.stopPropagation();
            onRemoveIndicator(legend.instanceId);
          }}
          className="p-1 rounded hover:bg-[#F44336]/20 text-[#8B949E] hover:text-[#EF5350] transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  const pane0Rect = paneRects[0];
  const pane0Left = (pane0Rect?.leftOffset ?? 0) + 8;

  return (
    <div
      data-testid="candletracker-chart-wrapper"
      data-maximized-pane={maximizedPaneIndex !== null ? String(maximizedPaneIndex) : ''}
      data-chart-fullscreen={chartFullscreen ? 'true' : 'false'}
      className="relative w-full h-full bg-[#0B0E14] select-none overflow-hidden"
      style={{ touchAction: activeTool !== null ? 'none' : 'pan-y' }}
    >
      {/* Lightweight Charts Canvas Mount */}
      <div
        ref={containerRef}
        data-testid="candletracker-chart-canvas-host"
        className="w-full h-full"
        style={{ cursor: cursorStyle }}
      />

      {/* Panel 0 Legend (Symbol, OHLCV & Overlay Indicators) */}
      {(maximizedPaneIndex === null || maximizedPaneIndex === 0) && (
      <div
        data-testid="pane-0-legend"
        data-pane-scale={pane0Rect?.scaleMode ?? priceScaleMode}
        style={{ left: `${pane0Left}px`, top: '6px', maxWidth: 'calc(100% - 88px)' }}
        className="absolute z-10 pointer-events-none flex flex-col gap-1"
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-2 py-1 rounded bg-[#0B0E14]/75 backdrop-blur-[2px] border border-[#2A2E39]/60 text-[11px] leading-tight">
          <div className="flex items-center gap-1.5 font-semibold text-[#E6EDF3]">
            <span>{symbol}</span>
            <span className="text-[#8B949E] font-normal">{timeframe}</span>
            {displayName && (
              <span className="hidden md:inline text-[#8B949E] font-normal truncate max-w-[160px]">
                · {displayName}
              </span>
            )}
            {priceLegend.isHeikinAshi && (
              <span className="px-1 py-0.2 rounded bg-[#2962FF]/20 text-[#2962FF] text-[10px]">
                HA
              </span>
            )}
            {priceScaleMode === 'logarithmic' && (
              <span className="px-1 py-0.2 rounded bg-[#1E222D] text-[#8B949E] border border-[#2A2E39] text-[10px]">
                LOG
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums text-[11px]">
            <span className="text-[#8B949E]">
              O <span className={isPositiveBar ? 'text-[#26A69A]' : 'text-[#EF5350]'}>{formatReadoutNumber(priceLegend.open, pricePrecision)}</span>
            </span>
            <span className="text-[#8B949E]">
              H <span className={isPositiveBar ? 'text-[#26A69A]' : 'text-[#EF5350]'}>{formatReadoutNumber(priceLegend.high, pricePrecision)}</span>
            </span>
            <span className="text-[#8B949E]">
              L <span className={isPositiveBar ? 'text-[#26A69A]' : 'text-[#EF5350]'}>{formatReadoutNumber(priceLegend.low, pricePrecision)}</span>
            </span>
            <span className="text-[#8B949E]">
              C <span className={isPositiveBar ? 'text-[#26A69A]' : 'text-[#EF5350]'}>{formatReadoutNumber(priceLegend.close, pricePrecision)}</span>
            </span>
            {priceLegend.change !== null && priceLegend.changePct !== null && (
              <span className={isPositiveBar ? 'text-[#26A69A]' : 'text-[#EF5350]'}>
                {priceLegend.change >= 0 ? '+' : ''}
                {formatReadoutNumber(priceLegend.change, pricePrecision)} (
                {priceLegend.changePct >= 0 ? '+' : ''}
                {priceLegend.changePct.toFixed(2)}%)
              </span>
            )}
          </div>

          <button
            type="button"
            data-testid="chart-fit-content-btn"
            aria-label={t.fitView}
            title={t.fitView}
            onClick={fitChartContent}
            className="pointer-events-auto p-0.5 rounded hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
          {(maximizedPaneIndex === 0 || chartFullscreen) && (
            <button
              type="button"
              data-testid="pane-0-restore-btn"
              aria-label={t.restoreNormalTitle}
              title={t.restoreNormalTitle}
              onClick={() => toggleMaximizePane(0)}
              className="pointer-events-auto inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#2962FF]/20 hover:bg-[#2962FF]/35 text-[#8AB4F8] text-[10px] font-medium cursor-pointer"
            >
              <Minimize2 className="w-3 h-3" />
              <span>{t.normalViewBtn}</span>
            </button>
          )}
        </div>

        {/* Overlay Indicators Legend Rows */}
        {overlayLegends.map((legend) => (
          <div
            key={legend.instanceId}
            data-testid={`indicator-legend-${legend.instanceId}`}
            className="inline-flex items-center flex-wrap gap-x-2 gap-y-0.5 px-2 py-0.5 rounded bg-[#0B0E14]/75 border border-[#2A2E39]/50 text-[11px] w-fit"
          >
            <span
              className={`font-medium ${
                legend.visible ? 'text-[#E6EDF3]' : 'text-[#8B949E] line-through'
              }`}
            >
              {legend.title}
            </span>
            {legend.items.map((item) => (
              <span key={item.id} className="inline-flex items-center gap-1 tabular-nums text-[11px]">
                <span
                  className="w-1.5 h-1.5 rounded-full inline-block"
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-[#8B949E]">{item.label}:</span>
                <span className="text-[#E6EDF3] font-medium">
                  {formatReadoutNumber(item.value, 2)}
                </span>
              </span>
            ))}
            {renderIndicatorControls(legend)}
          </div>
        ))}
      </div>
      )}

      {/* Separate Indicator Panes Legends & Controls (Panes 1..N, supports merged left/right indicators) */}
      {(() => {
        const groupedByPane = new Map<number, IndicatorLegendReadout[]>();
        for (const leg of separateLegends) {
          const list = groupedByPane.get(leg.paneIndex) ?? [];
          list.push(leg);
          groupedByPane.set(leg.paneIndex, list);
        }
        return Array.from(groupedByPane.entries()).map(([paneIndex, paneLegs]) => {
          if (maximizedPaneIndex !== null && maximizedPaneIndex !== paneIndex) {
            return null;
          }
          const rect = paneRects[paneIndex];
          if (!rect) return null;
          const isMergedPane = paneLegs.length > 1;

          return (
            <div
              key={`pane-legends-${paneIndex}`}
              data-testid={`pane-legends-group-${paneIndex}`}
              style={{
                left: `${rect.leftOffset + 8}px`,
                top: `${rect.top + 4}px`,
                maxWidth: 'calc(100% - 96px)',
              }}
              className="absolute z-10 pointer-events-none flex flex-col gap-1"
            >
              {paneLegs.map((legend) => {
                const sepIdx = separateLegends.findIndex(
                  (s) => s.instanceId === legend.instanceId
                );
                return (
                  <div
                    key={legend.instanceId}
                    data-testid={`indicator-pane-legend-${legend.instanceId}`}
                    data-indicator-id={legend.indicatorId}
                    data-pane-scale={rect.scaleMode}
                    data-price-scale-side={legend.priceScaleSide}
                    className="w-fit flex items-center flex-wrap gap-x-2 gap-y-0.5 px-2 py-0.5 rounded bg-[#0B0E14]/80 backdrop-blur-[2px] border border-[#2A2E39]/60 text-[11px]"
                  >
                    <span
                      className={`font-semibold ${
                        legend.visible ? 'text-[#E6EDF3]' : 'text-[#8B949E]'
                      }`}
                    >
                      {legend.title}
                    </span>
                    {isMergedPane && (
                      <button
                        type="button"
                        data-testid={`pane-axis-badge-${legend.instanceId}`}
                        title={t.flipScaleSideTitle}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleIndicatorScaleSide?.(legend.instanceId);
                        }}
                        className="pointer-events-auto text-[10px] px-1 rounded bg-[#2962FF]/20 hover:bg-[#2962FF]/35 text-[#8AB4F8] border border-[#2962FF]/40 cursor-pointer"
                      >
                        {legend.priceScaleSide === 'left' ? t.leftShort : t.rightShort}
                      </button>
                    )}
                    {!legend.visible && (
                      <span className="text-[10px] px-1 rounded bg-[#1E222D] text-[#8B949E]">
                        {t.hiddenBadge}
                      </span>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                      {legend.items.map((item) => (
                        <span
                          key={item.id}
                          data-testid={`legend-item-${legend.indicatorId}-${item.id}`}
                          className={`inline-flex items-center gap-1 ${
                            item.display === 'data-window'
                              ? 'px-1.5 py-0.2 rounded bg-[#1E222D] border border-[#2A2E39]'
                              : ''
                          }`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full inline-block"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="text-[#8B949E]">{item.label}:</span>
                          <span className="text-[#E6EDF3] font-medium">
                            {formatReadoutNumber(item.value, 2)}
                          </span>
                        </span>
                      ))}
                    </div>
                    {renderIndicatorControls(legend, sepIdx, separateLegends.length)}
                  </div>
                );
              })}
            </div>
          );
        });
      })()}

      {/* Pine-Style Indicator HUD Tables (e.g. Trend Speed Analyzer Wave Statistics) */}
      {indicatorTables.map((entry) => {
        if (maximizedPaneIndex !== null && maximizedPaneIndex !== entry.paneIndex) {
          return null;
        }
        const rect = paneRects[entry.paneIndex];
        const pos = entry.table.position ?? 'top-right';
        const isBottom = pos.startsWith('bottom');
        const isLeft = pos.endsWith('left');
        const topPx = rect ? rect.top + 8 : 8;
        const bottomPx = rect ? rect.top + Math.max(24, rect.height - 8) : undefined;
        return (
          <div
            key={`ind-table-${entry.instanceId}`}
            data-testid={`indicator-table-${entry.indicatorId}`}
            style={{
              ...(isBottom && bottomPx !== undefined
                ? { top: `${bottomPx}px`, transform: 'translateY(-100%)' }
                : { top: `${topPx}px` }),
              ...(isLeft
                ? { left: `${(rect?.leftOffset ?? 0) + 10}px` }
                : { right: '76px' }),
            }}
            className="absolute z-10 pointer-events-auto rounded-md bg-[#0B0E14]/85 backdrop-blur-[3px] border border-[#2A2E39]/80 shadow-lg overflow-hidden text-[10.5px] leading-tight"
          >
            <table className="border-collapse tabular-nums">
              <tbody>
                {entry.table.rows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className={rIdx > 0 ? 'border-t border-[#2A2E39]/60' : ''}
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        title={cell.tooltip}
                        style={{
                          color: cell.textColor || '#E6EDF3',
                          backgroundColor: cell.bgColor,
                          textAlign: cell.align ?? (cIdx === 0 ? 'left' : 'right'),
                        }}
                        className={`px-2 py-1 whitespace-nowrap ${
                          cIdx > 0 ? 'border-l border-[#2A2E39]/50' : ''
                        } ${cell.bold || rIdx === 0 || cIdx === 0 ? 'font-semibold' : 'font-medium'}`}
                      >
                        {cell.text}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}

      {/* In-Place HTML Popover for Text Drawing Tool (Never window.prompt) */}
      {textDraft && (
        <div
          data-testid="drawing-text-popover"
          style={{
            left: `${Math.max(12, Math.min((pane0Rect?.width ?? 400) - 250, textDraft.screenPoint.x))}px`,
            top: `${Math.max(40, Math.min((pane0Rect?.height ?? 300) - 64, textDraft.screenPoint.y - 22))}px`,
          }}
          className="absolute z-30 flex items-center gap-1.5 p-1.5 rounded-lg bg-[#1E222D] border border-[#2962FF] shadow-xl"
        >
          <input
            ref={textInputRef}
            type="text"
            data-testid="drawing-text-input"
            aria-label={t.annotationPlaceholder}
            placeholder={t.annotationPlaceholder}
            value={textInputValue}
            onChange={(e) => setTextInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitTextDraft(textInputValue);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setTextDraft(null);
              }
            }}
            className="w-44 px-2 py-1 text-xs rounded bg-[#0B0E14] border border-[#2A2E39] text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
          />
          <button
            type="button"
            data-testid="drawing-text-save"
            aria-label={t.saveText}
            onClick={() => commitTextDraft(textInputValue)}
            className="p-1.5 rounded bg-[#2962FF] hover:bg-[#1E53E5] text-white cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="drawing-text-cancel"
            aria-label={t.cancelText}
            onClick={() => setTextDraft(null)}
            className="p-1.5 rounded bg-[#131722] hover:bg-[#2A2E39] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Loading / Error Overlay */}
      {loading && candles.length === 0 && (
        <div
          data-testid="chart-loading-overlay"
          className="absolute inset-0 z-20 flex items-center justify-center bg-[#0B0E14]/70 backdrop-blur-[1px]"
        >
          <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-[#131722] border border-[#2A2E39] text-xs text-[#E6EDF3]">
            <span className="w-3.5 h-3.5 rounded-full border-2 border-[#2962FF] border-t-transparent animate-spin" />
            {t.loadingSymbol(symbol, timeframe)}
          </div>
        </div>
      )}

      {error && candles.length === 0 && (
        <div
          data-testid="chart-error-overlay"
          className="absolute inset-0 z-20 flex items-center justify-center bg-[#0B0E14]/85 backdrop-blur-[2px] p-4"
        >
          <div className="max-w-sm w-full rounded-xl bg-[#131722] border border-[#F44336]/50 shadow-2xl p-5 text-center space-y-2.5">
            <div className="text-sm font-semibold text-[#EF5350]">
              {t.loadErrorSymbol(symbol)}
            </div>
            <div className="text-xs text-[#8B949E] leading-relaxed">{error}</div>
            {onRetry && (
              <div className="pt-1">
                <button
                  type="button"
                  data-testid="chart-retry-btn"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#2962FF] hover:bg-[#1E53E5] text-white transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t.retryBtn}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

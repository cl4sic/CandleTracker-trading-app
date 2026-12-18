import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { WatchlistItem } from '@candletracker/shared';
import { useI18n } from '../i18n/I18nContext';

export interface WatchlistQuote {
  price: number;
  changePct: number;
}

export interface WatchlistPanelProps {
  items: WatchlistItem[];
  activeSymbol: string;
  quotes: ReadonlyMap<string, WatchlistQuote>;
  onSelectSymbol: (item: WatchlistItem) => void;
  onRemoveItem: (id: string) => void;
  onOpenSearch: () => void;
}

function formatWatchlistPrice(price: number): string {
  if (!Number.isFinite(price)) return '—';
  if (Math.abs(price) >= 1000) {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (Math.abs(price) >= 1) return price.toFixed(2);
  return price.toFixed(4);
}

export const WatchlistPanel: React.FC<WatchlistPanelProps> = ({
  items,
  activeSymbol,
  quotes,
  onSelectSymbol,
  onRemoveItem,
  onOpenSearch,
}) => {
  const { t } = useI18n();
  return (
    <div className="flex flex-col h-full bg-[#131722]">
      <div className="h-10 px-3 border-b border-[#2A2E39] flex items-center justify-between shrink-0 bg-[#131722]">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#8B949E]">
            {t.watchlistTitle}
          </span>
          <span className="px-1.5 py-0.2 rounded-full bg-[#0B0E14] border border-[#2A2E39] text-[10px] font-semibold text-[#8B949E] tabular-nums">
            {items.length}
          </span>
        </div>
        <button
          type="button"
          data-testid="watchlist-add-btn"
          aria-label={t.addBtn}
          onClick={onOpenSearch}
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-[#1E222D] hover:bg-[#2A2E39] text-[#E6EDF3] border border-[#2A2E39] transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-[#2962FF]" />
          <span>{t.addBtn}</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[#2A2E39]/60">
        {items.length === 0 ? (
          <div className="p-4 text-center text-xs text-[#8B949E]">
            {t.emptyWatchlist}
          </div>
        ) : (
          items.map((item) => {
            const isActive = item.symbol.toUpperCase() === activeSymbol.toUpperCase();
            const quote = quotes.get(item.symbol.toUpperCase());
            const isUp = (quote?.changePct ?? 0) >= 0;

            return (
              <div
                key={item.id}
                data-testid={`watchlist-item-${item.symbol}`}
                className={`group flex items-center justify-between gap-2 px-3 py-2.5 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#2962FF]/15 border-l-2 border-l-[#2962FF]'
                    : 'hover:bg-[#1E222D]'
                }`}
                onClick={() => onSelectSymbol(item)}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-xs text-[#E6EDF3] truncate">
                      {item.symbol}
                    </span>
                    <span className="text-[10px] uppercase px-1 py-0.2 rounded bg-[#0B0E14] text-[#8B949E] border border-[#2A2E39]">
                      {item.provider === 'binance' ? 'CRYPTO' : item.category.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#8B949E] truncate mt-0.5">
                    {item.displayName}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right tabular-nums">
                    <div className="text-xs font-medium text-[#E6EDF3]">
                      {quote ? formatWatchlistPrice(quote.price) : '—'}
                    </div>
                    <div
                      className={`text-[10px] ${
                        quote
                          ? isUp
                            ? 'text-[#26A69A]'
                            : 'text-[#EF5350]'
                          : 'text-[#8B949E]'
                      }`}
                    >
                      {quote
                        ? `${quote.changePct >= 0 ? '+' : ''}${quote.changePct.toFixed(2)}%`
                        : item.exchange ?? item.provider}
                    </div>
                  </div>

                  {items.length > 1 && (
                    <button
                      type="button"
                      data-testid={`watchlist-remove-${item.symbol}`}
                      aria-label={t.removeSymbol(item.symbol)}
                      title={t.removeSymbol(item.symbol)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveItem(item.id);
                      }}
                      className="p-1 rounded opacity-70 lg:opacity-0 lg:group-hover:opacity-100 hover:bg-[#F44336]/20 text-[#8B949E] hover:text-[#EF5350] transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

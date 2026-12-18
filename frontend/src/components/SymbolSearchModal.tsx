import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, Search, X } from 'lucide-react';
import type { SymbolSearchResult, WatchlistItem } from '@candletracker/shared';
import {
  createDebouncedSymbolSearch,
  defaultMarketDataClient,
} from '../market/marketDataClient';
import { useI18n } from '../i18n/I18nContext';

export interface SymbolSearchModalProps {
  open: boolean;
  watchlist: WatchlistItem[];
  onClose: () => void;
  onSelectSymbol: (asset: SymbolSearchResult) => void;
  onToggleWatchlist: (asset: SymbolSearchResult) => void;
}

export const SymbolSearchModal: React.FC<SymbolSearchModalProps> = ({
  open,
  watchlist,
  onClose,
  onSelectSymbol,
  onToggleWatchlist,
}) => {
  const { lang, t } = useI18n();
  const isEs = lang === 'es';
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SymbolSearchResult[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const debounced = useMemo(
    () => createDebouncedSymbolSearch(defaultMarketDataClient, 240),
    []
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSelectedIndex(0);
    requestAnimationFrame(() => inputRef.current?.focus());

    let cancelled = false;
    setLoading(true);
    defaultMarketDataClient
      .searchSymbols(query, { limit: 25 })
      .then((res) => {
        if (!cancelled) {
          setResults(res);
          setSelectedIndex(0);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : isEs
                ? 'Error buscando símbolos'
                : 'Error searching symbols'
          );
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleQueryChange = (next: string) => {
    setQuery(next);
    setLoading(true);
    setError(null);

    debounced
      .search(next, 25)
      .then((res) => {
        setResults(res);
        setSelectedIndex(0);
        setLoading(false);
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(
          err instanceof Error
            ? err.message
            : isEs
              ? 'Error buscando símbolos'
              : 'Error searching symbols'
        );
        setLoading(false);
      });
  };

  useEffect(() => {
    return () => debounced.cancel();
  }, [debounced]);

  if (!open) return null;

  const watchlistSymbols = new Set(watchlist.map((w) => w.symbol.toUpperCase()));

  return (
    <div
      data-testid="symbol-search-modal"
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/70 backdrop-blur-[2px] p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl bg-[#131722] border border-[#2A2E39] shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#2A2E39] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[#8B949E] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            data-testid="symbol-search-input"
            aria-label={t.searchPlaceholder}
            placeholder={t.searchPlaceholder}
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((idx) =>
                  results.length === 0 ? 0 : (idx + 1) % results.length
                );
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((idx) =>
                  results.length === 0
                    ? 0
                    : (idx - 1 + results.length) % results.length
                );
              } else if (e.key === 'Enter' && results[selectedIndex]) {
                onSelectSymbol(results[selectedIndex]!);
                onClose();
              }
            }}
            className="flex-1 bg-transparent text-sm text-[#E6EDF3] placeholder:text-[#8B949E] focus:outline-none"
          />
          <button
            type="button"
            data-testid="symbol-search-close"
            aria-label="Close"
            onClick={onClose}
            className="p-1 rounded hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#2A2E39]/60">
          {loading && results.length === 0 && (
            <div className="p-6 text-center text-xs text-[#8B949E]">
              {t.searchingMarkets}
            </div>
          )}

          {error && (
            <div className="p-4 text-center text-xs text-[#EF5350]">{error}</div>
          )}

          {!loading && !error && results.length === 0 && (
            <div className="p-6 text-center text-xs text-[#8B949E]">
              {t.noSymbolsFound(query)}
            </div>
          )}

          {results.map((item, idx) => {
            const inWatchlist = watchlistSymbols.has(item.symbol.toUpperCase());
            const isHighlighted = idx === selectedIndex;
            return (
              <div
                key={`${item.provider}:${item.upstreamSymbol}:${item.symbol}`}
                data-testid={`symbol-result-${item.symbol}`}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => {
                  onSelectSymbol(item);
                  onClose();
                }}
                className={`flex items-center justify-between gap-3 px-4 py-2.5 transition-colors cursor-pointer ${
                  isHighlighted ? 'bg-[#2962FF]/15' : 'hover:bg-[#1E222D]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-[#E6EDF3]">
                      {item.symbol}
                    </span>
                    <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-[#8B949E]">
                      {item.provider}
                    </span>
                    <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-[#1E222D] text-[#8B949E]">
                      {item.category}
                    </span>
                  </div>
                  <div className="text-xs text-[#8B949E] truncate mt-0.5">
                    {item.displayName} {item.exchange ? `· ${item.exchange}` : ''}
                  </div>
                </div>

                <button
                  type="button"
                  data-testid={`symbol-watchlist-toggle-${item.symbol}`}
                  aria-label={
                    inWatchlist
                      ? isEs
                        ? `Quitar ${item.symbol} de watchlist`
                        : `Remove ${item.symbol} from watchlist`
                      : isEs
                        ? `Añadir ${item.symbol} a watchlist`
                        : `Add ${item.symbol} to watchlist`
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleWatchlist(item);
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
                    inWatchlist
                      ? 'bg-[#009688]/20 border-[#009688]/50 text-[#26A69A]'
                      : 'bg-[#1E222D] border-[#2A2E39] text-[#E6EDF3] hover:border-[#2962FF]'
                  }`}
                >
                  {inWatchlist ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>{t.inWatchlist}</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5 text-[#2962FF]" />
                      <span>Watchlist</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>

        <div className="px-4 py-2 border-t border-[#2A2E39] bg-[#0B0E14]/60 flex items-center justify-between text-[10px] text-[#8B949E]">
          <div className="flex items-center gap-3">
            <span>↑↓ {isEs ? 'Navegar' : 'Navigate'}</span>
            <span>↵ {isEs ? 'Abrir gráfico' : 'Open chart'}</span>
            <span>Esc {isEs ? 'Cerrar' : 'Close'}</span>
          </div>
          <span>Binance · Yahoo Finance</span>
        </div>
      </div>
    </div>
  );
};

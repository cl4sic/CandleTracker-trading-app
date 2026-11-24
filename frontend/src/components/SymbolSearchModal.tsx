import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, Search, X } from 'lucide-react';
import type { SymbolSearchResult, WatchlistItem } from '@aries/shared';
import {
  createDebouncedSymbolSearch,
  defaultMarketDataClient,
} from '../market/marketDataClient';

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
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SymbolSearchResult[]>([]);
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
    requestAnimationFrame(() => inputRef.current?.focus());

    let cancelled = false;
    setLoading(true);
    defaultMarketDataClient
      .searchSymbols(query, { limit: 25 })
      .then((res) => {
        if (!cancelled) {
          setResults(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Error buscando símbolos');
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
        setLoading(false);
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Error buscando símbolos');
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
            aria-label="Buscar ticker cripto, índice o materia prima"
            placeholder="Buscar símbolo (ej. ETHUSDT, SOLUSDT, GOLD, USOIL, NASDAQ, NVDA)..."
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && results[0]) {
                onSelectSymbol(results[0]);
                onClose();
              }
            }}
            className="flex-1 bg-transparent text-sm text-[#E6EDF3] placeholder:text-[#8B949E] focus:outline-none"
          />
          <button
            type="button"
            data-testid="symbol-search-close"
            aria-label="Cerrar buscador"
            onClick={onClose}
            className="p-1 rounded hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#2A2E39]/60">
          {loading && results.length === 0 && (
            <div className="p-6 text-center text-xs text-[#8B949E]">
              Buscando mercados...
            </div>
          )}

          {error && (
            <div className="p-4 text-center text-xs text-[#EF5350]">{error}</div>
          )}

          {!loading && !error && results.length === 0 && (
            <div className="p-6 text-center text-xs text-[#8B949E]">
              No se encontraron símbolos para &ldquo;{query}&rdquo;.
            </div>
          )}

          {results.map((item) => {
            const inWatchlist = watchlistSymbols.has(item.symbol.toUpperCase());
            return (
              <div
                key={`${item.provider}:${item.upstreamSymbol}:${item.symbol}`}
                data-testid={`symbol-result-${item.symbol}`}
                onClick={() => {
                  onSelectSymbol(item);
                  onClose();
                }}
                className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[#1E222D] transition-colors cursor-pointer"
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
                      ? `Quitar ${item.symbol} de watchlist`
                      : `Añadir ${item.symbol} a watchlist`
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
                      <span>En Watchlist</span>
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
      </div>
    </div>
  );
};

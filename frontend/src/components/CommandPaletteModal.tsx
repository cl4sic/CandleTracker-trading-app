import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';

export interface CommandPaletteAction {
  id: string;
  label: string;
  subtitle?: string;
  group: string;
  keywords?: string;
  shortcut?: string;
  badge?: string;
  active?: boolean;
  icon?: React.ReactNode;
  onSelect: () => void;
}

export interface CommandPaletteModalProps {
  open: boolean;
  actions: readonly CommandPaletteAction[];
  onClose: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  actions,
  onClose,
}) => {
  const { lang } = useI18n();
  const isEs = lang === 'es';
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    const tokens = q.split(/\s+/).filter(Boolean);
    return actions.filter((action) => {
      const haystack = `${action.label} ${action.subtitle ?? ''} ${action.group} ${action.keywords ?? ''}`.toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [actions, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-cmd-idx="${activeIndex}"]`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  if (!open) return null;

  const grouped = new Map<string, Array<{ action: CommandPaletteAction; flatIndex: number }>>();
  filtered.forEach((action, flatIndex) => {
    const bucket = grouped.get(action.group) ?? [];
    bucket.push({ action, flatIndex });
    grouped.set(action.group, bucket);
  });

  const runAction = (action: CommandPaletteAction | undefined) => {
    if (!action) return;
    onClose();
    action.onSelect();
  };

  return (
    <div
      data-testid="command-palette-modal"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 backdrop-blur-[2px] pt-[8vh] sm:pt-[12vh] px-3 sm:px-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEs ? 'Paleta de Comandos' : 'Command Palette'}
        className="w-full max-w-xl rounded-xl bg-[#131722] border border-[#2A2E39] shadow-2xl overflow-hidden flex flex-col max-h-[74vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Input Header */}
        <div className="px-4 py-3 border-b border-[#2A2E39] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[#2962FF] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            data-testid="command-palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((idx) =>
                  filtered.length === 0 ? 0 : (idx + 1) % filtered.length
                );
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((idx) =>
                  filtered.length === 0
                    ? 0
                    : (idx - 1 + filtered.length) % filtered.length
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                runAction(filtered[activeIndex]);
              }
            }}
            placeholder={
              isEs
                ? 'Escribe un comando, símbolo, temporalidad, indicador o herramienta...'
                : 'Type a command, symbol, timeframe, indicator, or tool...'
            }
            className="flex-1 bg-transparent text-sm text-[#E6EDF3] placeholder:text-[#8B949E] focus:outline-none"
          />
          <button
            type="button"
            data-testid="command-palette-close"
            aria-label={isEs ? 'Cerrar' : 'Close'}
            onClick={onClose}
            className="p-1 rounded hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div ref={listRef} className="flex-1 overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#8B949E]">
              {isEs
                ? `Sin comandos para "${query}".`
                : `No commands matched "${query}".`}
            </div>
          ) : (
            Array.from(grouped.entries()).map(([groupName, entries]) => (
              <div key={groupName} className="mb-2 last:mb-0">
                <div className="px-4 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#8B949E]">
                  {groupName}
                </div>
                {entries.map(({ action, flatIndex }) => {
                  const isFocused = flatIndex === activeIndex;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      data-cmd-idx={flatIndex}
                      data-testid={`command-item-${action.id}`}
                      onMouseEnter={() => setActiveIndex(flatIndex)}
                      onClick={() => runAction(action)}
                      className={`w-full px-4 py-2 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        isFocused
                          ? 'bg-[#2962FF]/20 text-[#E6EDF3]'
                          : 'text-[#C9D1D9] hover:bg-[#1E222D]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {action.icon && (
                          <span className="text-[#8B949E] shrink-0">{action.icon}</span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium truncate">
                              {action.label}
                            </span>
                            {action.active && (
                              <span className="px-1.5 py-0.2 rounded bg-[#26A69A]/20 text-[#26A69A] text-[9.5px] font-semibold uppercase">
                                {isEs ? 'Activo' : 'Active'}
                              </span>
                            )}
                            {action.badge && (
                              <span className="px-1.5 py-0.2 rounded bg-[#0B0E14] border border-[#2A2E39] text-[#8B949E] text-[9.5px] uppercase">
                                {action.badge}
                              </span>
                            )}
                          </div>
                          {action.subtitle && (
                            <div className="text-[11px] text-[#8B949E] truncate">
                              {action.subtitle}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {action.shortcut && (
                          <kbd className="px-1.5 py-0.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-[10px] font-mono text-[#8B949E]">
                            {action.shortcut}
                          </kbd>
                        )}
                        {isFocused && (
                          <CornerDownLeft className="w-3.5 h-3.5 text-[#5B8DEF]" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer hints */}
        <div className="px-4 py-2 border-t border-[#2A2E39] bg-[#0B0E14]/60 flex items-center justify-between text-[10px] text-[#8B949E]">
          <div className="flex items-center gap-3">
            <span>↑↓ {isEs ? 'Navegar' : 'Navigate'}</span>
            <span>↵ {isEs ? 'Ejecutar' : 'Run'}</span>
            <span>Esc {isEs ? 'Cerrar' : 'Close'}</span>
          </div>
          <span className="tabular-nums">
            {filtered.length} {isEs ? 'acciones' : 'actions'}
          </span>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Globe,
  Keyboard,
  Lightbulb,
  Search,
  X,
} from 'lucide-react';
import type { AppLanguage } from '@candletracker/shared';
import { useI18n } from '../i18n/I18nContext';
import { getManualContent, type ShortcutEntry } from '../manual/manualContent';

export type ManualModalTab = 'manual' | 'shortcuts';

export interface UserManualModalProps {
  open: boolean;
  initialTab?: ManualModalTab;
  language: AppLanguage;
  onToggleLanguage: () => void;
  onClose: () => void;
}

const SHORTCUT_CATEGORY_ORDER: readonly ShortcutEntry['category'][] = [
  'navigation',
  'chart',
  'drawings',
  'workspace',
];

export const UserManualModal: React.FC<UserManualModalProps> = ({
  open,
  initialTab = 'manual',
  language,
  onToggleLanguage,
  onClose,
}) => {
  const { lang, t } = useI18n();
  const content = useMemo(() => getManualContent(lang), [lang]);
  const [activeTab, setActiveTab] = useState<ManualModalTab>(initialTab);
  const [selectedChapterId, setSelectedChapterId] = useState<string>(
    content.chapters[0]?.id ?? 'getting-started'
  );
  const [query, setQuery] = useState('');
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setQuery('');
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredChapters = useMemo(() => {
    if (!normalizedQuery) return content.chapters;
    return content.chapters.filter((ch) => {
      if (
        ch.title.toLowerCase().includes(normalizedQuery) ||
        ch.summary.toLowerCase().includes(normalizedQuery) ||
        ch.keywords.some((k) => k.toLowerCase().includes(normalizedQuery))
      ) {
        return true;
      }
      return ch.blocks.some((b) => {
        if (b.heading?.toLowerCase().includes(normalizedQuery)) return true;
        if (b.tip?.toLowerCase().includes(normalizedQuery)) return true;
        if (b.paragraphs?.some((p) => p.toLowerCase().includes(normalizedQuery))) return true;
        if (b.bullets?.some((li) => li.toLowerCase().includes(normalizedQuery))) return true;
        if (
          b.table?.rows.some((row) =>
            row.some((cell) => cell.toLowerCase().includes(normalizedQuery))
          )
        ) {
          return true;
        }
        return false;
      });
    });
  }, [content.chapters, normalizedQuery]);

  const activeChapter = useMemo(() => {
    const found = filteredChapters.find((c) => c.id === selectedChapterId);
    return found ?? filteredChapters[0] ?? null;
  }, [filteredChapters, selectedChapterId]);

  const filteredShortcuts = useMemo(() => {
    if (!normalizedQuery) return content.shortcuts;
    return content.shortcuts.filter(
      (s) =>
        s.description.toLowerCase().includes(normalizedQuery) ||
        s.keys.join(' ').toLowerCase().includes(normalizedQuery)
    );
  }, [content.shortcuts, normalizedQuery]);

  if (!open) return null;

  const isEs = lang === 'es';

  return (
    <div
      data-testid="user-manual-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-[2px] p-0 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEs ? 'Manual de Usuario y Atajos' : 'User Manual & Shortcuts'}
        className="w-full sm:max-w-5xl h-[92dvh] sm:h-[86vh] rounded-t-2xl sm:rounded-xl bg-[#131722] border border-[#2A2E39] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-4 py-3 border-b border-[#2A2E39] bg-[#131722] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#2962FF]/15 border border-[#2962FF]/40 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 text-[#5B8DEF]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-semibold text-sm text-[#E6EDF3] truncate">
                {isEs ? 'Manual de Usuario y Referencia' : 'User Manual & Quick Reference'}
              </h2>
              <p className="text-[11px] text-[#8B949E] hidden sm:block">
                {isEs
                  ? 'Guía completa offline de CandleTracker (EN / ES)'
                  : 'Complete offline guide for CandleTracker (EN / ES)'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Tab Switcher */}
            <div className="flex items-center bg-[#0B0E14] rounded-lg border border-[#2A2E39] p-0.5">
              <button
                type="button"
                data-testid="manual-tab-guide"
                onClick={() => setActiveTab('manual')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === 'manual'
                    ? 'bg-[#2962FF] text-white'
                    : 'text-[#8B949E] hover:text-[#E6EDF3]'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>{isEs ? 'Manual' : 'Manual'}</span>
              </button>
              <button
                type="button"
                data-testid="manual-tab-shortcuts"
                onClick={() => setActiveTab('shortcuts')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === 'shortcuts'
                    ? 'bg-[#2962FF] text-white'
                    : 'text-[#8B949E] hover:text-[#E6EDF3]'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span>{isEs ? 'Atajos' : 'Shortcuts'}</span>
              </button>
            </div>

            <button
              type="button"
              data-testid="manual-lang-toggle"
              onClick={onToggleLanguage}
              title={t.switchLanguageTitle}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#E6EDF3] cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#2962FF]" />
              <span>{language.toUpperCase()}</span>
            </button>

            <button
              type="button"
              data-testid="user-manual-close"
              aria-label={isEs ? 'Cerrar manual' : 'Close manual'}
              onClick={onClose}
              className="p-1.5 rounded-md hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="px-4 py-2 border-b border-[#2A2E39] bg-[#0B0E14]/50 flex items-center gap-2 shrink-0">
          <Search className="w-3.5 h-3.5 text-[#8B949E] shrink-0" />
          <input
            type="text"
            data-testid="manual-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              activeTab === 'manual'
                ? isEs
                  ? 'Buscar en el manual (ej. Log, Imán, Webhooks, Bots, MTF, Scripts, JSON)...'
                  : 'Search manual (e.g. Log, Magnet, Webhooks, Bots, MTF, Scripts, JSON)...'
                : isEs
                  ? 'Filtrar atajos de teclado...'
                  : 'Filter keyboard shortcuts...'
            }
            className="flex-1 bg-transparent text-xs text-[#E6EDF3] placeholder:text-[#8B949E] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-[11px] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
            >
              {isEs ? 'Limpiar' : 'Clear'}
            </button>
          )}
        </div>

        {/* Body */}
        {activeTab === 'manual' ? (
          <div className="flex-1 min-h-0 flex flex-col md:flex-row">
            {/* Chapter Navigation */}
            <aside className="md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-[#2A2E39] bg-[#0B0E14]/45 p-2 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto no-scrollbar">
              {filteredChapters.map((ch) => {
                const isSelected = activeChapter?.id === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    data-testid={`manual-chapter-${ch.id}`}
                    onClick={() => {
                      setSelectedChapterId(ch.id);
                      bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`shrink-0 text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#2962FF]/15 border-[#2962FF]/70 text-[#E6EDF3] font-semibold'
                        : 'bg-transparent border-transparent text-[#8B949E] hover:bg-[#1E222D]/70 hover:text-[#E6EDF3]'
                    }`}
                  >
                    <div className="truncate">{ch.title}</div>
                  </button>
                );
              })}
            </aside>

            {/* Chapter Content */}
            <div
              ref={bodyScrollRef}
              className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6 space-y-5"
            >
              {!activeChapter ? (
                <div className="p-6 text-center text-xs text-[#8B949E] rounded-lg border border-dashed border-[#2A2E39]">
                  {isEs
                    ? `No se encontraron secciones para "${query}".`
                    : `No manual sections matched "${query}".`}
                </div>
              ) : (
                <>
                  <div className="border-b border-[#2A2E39] pb-3">
                    <h3 className="text-base sm:text-lg font-bold text-[#E6EDF3]">
                      {activeChapter.title}
                    </h3>
                    <p className="text-xs text-[#8B949E] mt-1">{activeChapter.summary}</p>
                  </div>

                  {activeChapter.blocks.map((block, bIdx) => (
                    <section key={bIdx} className="space-y-3">
                      {block.heading && (
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8AB4F8]">
                          {block.heading}
                        </h4>
                      )}

                      {block.paragraphs?.map((p, pIdx) => (
                        <p key={pIdx} className="text-xs sm:text-[13px] leading-relaxed text-[#C9D1D9]">
                          {p}
                        </p>
                      ))}

                      {block.table && (
                        <div className="overflow-x-auto rounded-lg border border-[#2A2E39]">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-[#1E222D] text-[#8B949E] border-b border-[#2A2E39]">
                                {block.table.headers.map((h, hIdx) => (
                                  <th key={hIdx} className="px-3 py-2 font-semibold whitespace-nowrap">
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#2A2E39]/70 bg-[#0B0E14]/50">
                              {block.table.rows.map((row, rIdx) => (
                                <tr key={rIdx} className="hover:bg-[#1E222D]/40">
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className={`px-3 py-2 align-top ${
                                        cIdx === 0
                                          ? 'font-semibold text-[#E6EDF3] whitespace-nowrap'
                                          : 'text-[#C9D1D9]'
                                      }`}
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {block.bullets && (
                        <ul className="space-y-2">
                          {block.bullets.map((item, liIdx) => {
                            const colonIdx = item.indexOf(':');
                            const hasLead = colonIdx > 0 && colonIdx < 48;
                            return (
                              <li
                                key={liIdx}
                                className="flex items-start gap-2 text-xs sm:text-[13px] leading-relaxed text-[#C9D1D9]"
                              >
                                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#2962FF] shrink-0" />
                                <span>
                                  {hasLead ? (
                                    <>
                                      <strong className="text-[#E6EDF3] font-semibold">
                                        {item.slice(0, colonIdx + 1)}
                                      </strong>
                                      {item.slice(colonIdx + 1)}
                                    </>
                                  ) : (
                                    item
                                  )}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}

                      {block.code && (
                        <pre className="p-3 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-[11px] font-mono text-[#E6EDF3] overflow-x-auto leading-relaxed">
                          <code>{block.code}</code>
                        </pre>
                      )}

                      {block.tip && (
                        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#2962FF]/10 border border-[#2962FF]/35 text-xs text-[#C9D1D9]">
                          <Lightbulb className="w-4 h-4 text-[#5B8DEF] shrink-0 mt-0.5" />
                          <span className="leading-relaxed">{block.tip}</span>
                        </div>
                      )}
                    </section>
                  ))}
                </>
              )}
            </div>
          </div>
        ) : (
          /* Keyboard Shortcuts View */
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {SHORTCUT_CATEGORY_ORDER.map((cat) => {
                const items = filteredShortcuts.filter((s) => s.category === cat);
                if (items.length === 0) return null;
                return (
                  <div
                    key={cat}
                    className="rounded-xl bg-[#0B0E14]/60 border border-[#2A2E39] p-3.5 space-y-2.5"
                  >
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8AB4F8]">
                      {content.shortcutCategories[cat]}
                    </h3>
                    <div className="divide-y divide-[#2A2E39]/60">
                      {items.map((item, idx) => (
                        <div
                          key={idx}
                          className="py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <span className="text-[#C9D1D9]">{item.description}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            {item.keys.map((k, kIdx) =>
                              k === '–' ? (
                                <span key={kIdx} className="text-[#8B949E] text-[10px]">
                                  –
                                </span>
                              ) : (
                                <kbd
                                  key={kIdx}
                                  className="px-1.5 py-0.5 rounded bg-[#1E222D] border border-[#363C4B] text-[10px] font-mono font-semibold text-[#E6EDF3] shadow-inner"
                                >
                                  {k}
                                </kbd>
                              )
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

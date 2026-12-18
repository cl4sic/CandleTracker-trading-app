import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Copy,
  Play,
  Plus,
  Save,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  compileUserScript,
  createDefaultUserScriptTemplate,
  runUserScript,
  type Candle,
  type IndicatorInputSchema,
  type IndicatorPaneTarget,
  type UserScript,
  type UserScriptError,
} from '@candletracker/shared';
import { useI18n } from '../i18n/I18nContext';

export interface UserScriptEditorModalProps {
  open: boolean;
  scripts: UserScript[];
  candles: readonly Candle[];
  onClose: () => void;
  onSaveAndApplyScript: (script: UserScript) => Promise<void> | void;
  onDeleteScript: (id: string) => Promise<void> | void;
}

interface ConsoleOutput {
  ok: boolean;
  summary?: string;
  errors?: UserScriptError[];
}

function makeScriptId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `script-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `script-${Date.now().toString(36)}`;
}

export const UserScriptEditorModal: React.FC<UserScriptEditorModalProps> = ({
  open,
  scripts,
  candles,
  onClose,
  onSaveAndApplyScript,
  onDeleteScript,
}) => {
  const { lang, t } = useI18n();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<UserScript>(() =>
    createDefaultUserScriptTemplate(makeScriptId())
  );
  const [consoleOut, setConsoleOut] = useState<ConsoleOutput | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConsoleOut(null);
    if (scripts.length > 0) {
      const target =
        (selectedId ? scripts.find((s) => s.id === selectedId) : undefined) ?? scripts[0]!;
      setSelectedId(target.id);
      setDraft({
        ...target,
        inputs: target.inputs.map((inp) => ({ ...inp })),
      });
    } else {
      const tpl = createDefaultUserScriptTemplate(makeScriptId());
      setSelectedId(null);
      setDraft(tpl);
    }
  }, [open]);

  if (!open) return null;

  const handleCreateNew = () => {
    const tpl = createDefaultUserScriptTemplate(makeScriptId());
    tpl.name = `Custom Script ${scripts.length + 1}`;
    setSelectedId(null);
    setDraft(tpl);
    setConsoleOut(null);
  };

  const handleDuplicate = () => {
    const now = Date.now();
    const copy: UserScript = {
      ...draft,
      id: makeScriptId(),
      name: `${draft.name} ${t.copySuffix}`,
      inputs: draft.inputs.map((i) => ({ ...i })),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    setSelectedId(null);
    setDraft(copy);
    setConsoleOut(null);
  };

  const handleSelectExisting = (script: UserScript) => {
    setSelectedId(script.id);
    setDraft({
      ...script,
      inputs: script.inputs.map((i) => ({ ...i })),
    });
    setConsoleOut(null);
  };

  const validateAndTest = (): boolean => {
    const compiled = compileUserScript(draft);
    if (!compiled.ok) {
      setConsoleOut({ ok: false, errors: compiled.errors });
      return false;
    }

    if (candles.length === 0) {
      setConsoleOut({
        ok: true,
        summary:
          lang === 'es'
            ? 'Compilación TypeScript válida (sin velas cargadas para prueba en vivo).'
            : 'TypeScript compiled cleanly (no candles loaded for live test).',
      });
      return true;
    }

    const res = runUserScript(draft, candles);
    if (!res.ok) {
      setConsoleOut({ ok: false, errors: res.errors });
      return false;
    }

    const sigCount = res.result.signals
      ? Object.keys(res.result.signals).length
      : 0;
    setConsoleOut({
      ok: true,
      summary:
        lang === 'es'
          ? `OK: ${res.result.plots.length} serie(s), ${sigCount} señal(es), pane="${res.result.pane}" en ${res.result.computeTimeMs ?? 0}ms sobre ${candles.length} velas.`
          : `OK: ${res.result.plots.length} plot(s), ${sigCount} signal(s), pane="${res.result.pane}" in ${res.result.computeTimeMs ?? 0}ms across ${candles.length} candles.`,
    });
    return true;
  };

  const handleSaveAndApply = async () => {
    if (!validateAndTest()) return;
    setSaving(true);
    try {
      const now = Date.now();
      const toSave: UserScript = {
        ...draft,
        name: draft.name.trim() || (lang === 'es' ? 'Script sin nombre' : 'Untitled Script'),
        enabled: true,
        updatedAt: now,
        createdAt: draft.createdAt || now,
        deletedAt: null,
      };
      await onSaveAndApplyScript(toSave);
      setSelectedId(toSave.id);
      setDraft(toSave);
    } finally {
      setSaving(false);
    }
  };

  const handleAddInputParam = () => {
    const idx = draft.inputs.length + 1;
    const nextInput: IndicatorInputSchema = {
      key: `param${idx}`,
      label: `Param ${idx}`,
      type: 'number',
      defaultValue: 14,
      min: 1,
      max: 500,
      step: 1,
    };
    setDraft((prev) => ({ ...prev, inputs: [...prev.inputs, nextInput] }));
  };

  const handleUpdateInputParam = (
    idx: number,
    patch: Partial<IndicatorInputSchema>
  ) => {
    setDraft((prev) => ({
      ...prev,
      inputs: prev.inputs.map((inp, i) => (i === idx ? { ...inp, ...patch } : inp)),
    }));
  };

  const handleRemoveInputParam = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      inputs: prev.inputs.filter((_, i) => i !== idx),
    }));
  };

  return (
    <div
      data-testid="user-script-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-5xl h-[92vh] sm:h-[86vh] rounded-t-2xl sm:rounded-xl bg-[#131722] border border-[#2A2E39] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#2A2E39] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-[#2962FF]" />
            <span className="font-semibold text-sm text-[#E6EDF3]">
              {t.scriptsModalTitle}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="script-new-btn"
              onClick={handleCreateNew}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#E6EDF3] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#2962FF]" />
              <span>{t.newScriptBtn}</span>
            </button>
            <button
              type="button"
              data-testid="script-duplicate-btn"
              onClick={handleDuplicate}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#E6EDF3] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.duplicateBtn}</span>
            </button>
            {selectedId && (
              <button
                type="button"
                data-testid="script-delete-btn"
                onClick={async () => {
                  await onDeleteScript(selectedId);
                  handleCreateNew();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-[#F44336]/15 hover:bg-[#F44336]/25 border border-[#F44336]/40 text-[#EF5350] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.deleteLabel}</span>
              </button>
            )}
            <button
              type="button"
              data-testid="script-modal-close"
              aria-label={t.scriptsModalTitle}
              onClick={onClose}
              className="p-1 rounded hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Split */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Saved Scripts List */}
          <aside className="md:w-56 shrink-0 border-b md:border-b-0 md:border-r border-[#2A2E39] bg-[#0B0E14]/60 overflow-x-auto md:overflow-y-auto p-2 flex md:flex-col gap-1.5">
            {scripts.length === 0 ? (
              <div className="text-[11px] text-[#8B949E] px-2 py-1">
                {t.noSavedScripts}
              </div>
            ) : (
              scripts.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  data-testid={`script-list-item-${s.id}`}
                  onClick={() => handleSelectExisting(s)}
                  className={`shrink-0 text-left px-2.5 py-2 rounded border text-xs transition-colors cursor-pointer ${
                    selectedId === s.id
                      ? 'bg-[#2962FF]/20 border-[#2962FF] text-[#E6EDF3]'
                      : 'bg-[#131722] border-[#2A2E39] text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  <div className="font-medium truncate">{s.name}</div>
                  <div className="text-[10px] text-[#8B949E] mt-0.5">
                    {s.pane === 'overlay' ? t.overlayTag : t.subpaneTag} · {s.inputs.length} inputs
                  </div>
                </button>
              ))
            )}
          </aside>

          {/* Main Script Form */}
          <div className="flex-1 min-w-0 flex flex-col min-h-0 p-3 sm:p-4 gap-3 overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0">
              <div className="space-y-1">
                <label className="text-[11px] text-[#8B949E]">{t.scriptNameLabel}</label>
                <input
                  type="text"
                  data-testid="script-name-input"
                  value={draft.name}
                  onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-[#8B949E]">{t.scriptDescLabel}</label>
                <input
                  type="text"
                  data-testid="script-description-input"
                  value={draft.description ?? ''}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, description: e.target.value }))
                  }
                  placeholder={t.scriptDescPlaceholder}
                  className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-[#8B949E]">{t.targetPaneLabel}</label>
                <select
                  data-testid="script-pane-select"
                  value={draft.pane}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      pane: e.target.value as IndicatorPaneTarget,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
                >
                  <option value="overlay">{t.paneOverlayOption}</option>
                  <option value="separate">{t.paneSeparateOption}</option>
                </select>
              </div>
            </div>

            {/* Inputs Schema Editor */}
            <div className="rounded-lg bg-[#0B0E14]/70 border border-[#2A2E39] p-2.5 space-y-2 shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]">
                  {t.paramInputsHeading(draft.inputs.length)}
                </span>
                <button
                  type="button"
                  data-testid="script-add-input-btn"
                  onClick={handleAddInputParam}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#E6EDF3] cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-[#2962FF]" />
                  <span>{t.addInputBtn}</span>
                </button>
              </div>

              {draft.inputs.length > 0 && (
                <div className="space-y-1.5 max-h-28 overflow-y-auto">
                  {draft.inputs.map((inp, idx) => (
                    <div
                      key={`${idx}-${inp.key}`}
                      className="grid grid-cols-12 gap-1.5 items-center text-xs"
                    >
                      <input
                        type="text"
                        value={inp.key}
                        placeholder="key"
                        onChange={(e) =>
                          handleUpdateInputParam(idx, { key: e.target.value })
                        }
                        className="col-span-3 px-2 py-1 rounded bg-[#131722] border border-[#2A2E39] text-[#E6EDF3]"
                      />
                      <input
                        type="text"
                        value={inp.label}
                        placeholder={lang === 'es' ? 'Etiqueta' : 'Label'}
                        onChange={(e) =>
                          handleUpdateInputParam(idx, { label: e.target.value })
                        }
                        className="col-span-3 px-2 py-1 rounded bg-[#131722] border border-[#2A2E39] text-[#E6EDF3]"
                      />
                      <select
                        value={inp.type}
                        onChange={(e) => {
                          const nextType = e.target.value as IndicatorInputSchema['type'];
                          const nextDefault =
                            nextType === 'number'
                              ? 14
                              : nextType === 'boolean'
                                ? true
                                : nextType === 'color'
                                  ? '#2962FF'
                                  : 'close';
                          handleUpdateInputParam(idx, {
                            type: nextType,
                            defaultValue: nextDefault,
                          });
                        }}
                        className="col-span-2 px-1.5 py-1 rounded bg-[#131722] border border-[#2A2E39] text-[#E6EDF3]"
                      >
                        <option value="number">number</option>
                        <option value="boolean">boolean</option>
                        <option value="color">color</option>
                        <option value="string">string</option>
                      </select>
                      <input
                        type="text"
                        value={String(inp.defaultValue)}
                        placeholder="Default"
                        onChange={(e) => {
                          const raw = e.target.value;
                          const val =
                            inp.type === 'number'
                              ? Number(raw) || 0
                              : inp.type === 'boolean'
                                ? raw === 'true'
                                : raw;
                          handleUpdateInputParam(idx, { defaultValue: val });
                        }}
                        className="col-span-3 px-2 py-1 rounded bg-[#131722] border border-[#2A2E39] text-[#E6EDF3] tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveInputParam(idx)}
                        className="col-span-1 p-1 rounded text-[#8B949E] hover:text-[#EF5350] cursor-pointer justify-self-end"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* TypeScript Code Editor */}
            <div className="flex-1 min-h-[200px] flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px] text-[#8B949E]">
                <span>
                  {t.requiredFnHint}{' '}
                  <code className="text-[#E6EDF3]">export function compute(ctx, params)</code>{' '}
                  (<code className="text-[#E6EDF3]">sma, ema, wma, rma, hma, alma, rsi, stdev, vwma, mfi, stoch, adx, ao, crossover, crossunder</code>)
                </span>
              </div>
              <textarea
                data-testid="script-code-textarea"
                spellCheck={false}
                value={draft.code}
                onChange={(e) => setDraft((p) => ({ ...p, code: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    const el = e.currentTarget;
                    const start = el.selectionStart;
                    const end = el.selectionEnd;
                    const nextCode =
                      draft.code.slice(0, start) + '  ' + draft.code.slice(end);
                    setDraft((p) => ({ ...p, code: nextCode }));
                    requestAnimationFrame(() => {
                      el.selectionStart = start + 2;
                      el.selectionEnd = start + 2;
                    });
                  }
                }}
                className="flex-1 w-full p-3 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-xs font-mono text-[#E6EDF3] leading-relaxed focus:outline-none focus:border-[#2962FF] resize-none"
              />
            </div>

            {/* Validation / Runtime Console */}
            {consoleOut && (
              <div
                data-testid="script-console"
                className={`rounded-lg px-3 py-2 border text-xs font-mono shrink-0 ${
                  consoleOut.ok
                    ? 'bg-[#009688]/15 border-[#009688]/40 text-[#26A69A]'
                    : 'bg-[#F44336]/15 border-[#F44336]/40 text-[#EF5350]'
                }`}
              >
                {consoleOut.ok ? (
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{consoleOut.summary}</span>
                  </div>
                ) : (
                  <div className="space-y-1">
                    {(consoleOut.errors ?? []).map((err, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          [{err.phase}]
                          {err.line !== undefined
                            ? ` ${lang === 'es' ? 'Línea' : 'Line'} ${err.line}: `
                            : ' '}
                          {err.message}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1 shrink-0">
              <button
                type="button"
                data-testid="script-validate-btn"
                onClick={validateAndTest}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#E6EDF3] cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-[#26A69A]" />
                <span>{t.validateAndTestBtn}</span>
              </button>

              <button
                type="button"
                disabled={saving}
                data-testid="script-save-apply-btn"
                onClick={() => void handleSaveAndApply()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-medium bg-[#2962FF] hover:bg-[#1E53E5] text-white disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{t.saveAndApplyBtn}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

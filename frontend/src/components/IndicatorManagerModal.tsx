import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Code2,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  resolveIndicatorParams,
  type IndicatorDefinition,
  type IndicatorInputSchema,
  type IndicatorInstanceConfig,
} from '@candletracker/shared';
import { useI18n } from '../i18n/I18nContext';

export interface IndicatorManagerModalProps {
  open: boolean;
  editingInstanceId: string | null;
  definitions: readonly IndicatorDefinition[];
  activeInstances: IndicatorInstanceConfig[];
  onClose: () => void;
  onSelectEditingInstance: (instanceId: string | null) => void;
  onAddIndicator: (definition: IndicatorDefinition) => void;
  onUpdateParams: (
    instanceId: string,
    params: Record<string, number | boolean | string>
  ) => void;
  onUpdateCustomTitle?: (instanceId: string, customTitle: string) => void;
  onToggleVisibility: (instanceId: string) => void;
  onMoveIndicator: (instanceId: string, direction: 'up' | 'down') => void;
  onMergeIndicator: (instanceId: string, targetHostInstanceId: string | null) => void;
  onToggleIndicatorScaleSide: (instanceId: string) => void;
  onRemoveIndicator: (instanceId: string) => void;
  onOpenScriptsEditor: () => void;
}

function renderInputControl(
  schema: IndicatorInputSchema,
  value: number | boolean | string,
  onChange: (nextVal: number | boolean | string) => void,
  activeLabel = 'Active',
  inactiveLabel = 'Disabled'
): React.ReactNode {
  switch (schema.type) {
    case 'boolean':
      return (
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            data-testid={`param-input-${schema.key}`}
            checked={Boolean(value)}
            onChange={(e) => onChange(e.target.checked)}
            className="w-4 h-4 accent-[#2962FF] rounded cursor-pointer"
          />
          <span className="text-xs text-[#8B949E]">
            {Boolean(value) ? activeLabel : inactiveLabel}
          </span>
        </label>
      );

    case 'select':
    case 'source':
      return (
        <select
          data-testid={`param-input-${schema.key}`}
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
          className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
        >
          {(schema.options ?? []).map((opt) => {
            const optValue = typeof opt === 'string' ? opt : String(opt.value);
            const optLabel = typeof opt === 'string' ? opt : opt.label;
            return (
              <option key={optValue} value={optValue}>
                {optLabel}
              </option>
            );
          })}
        </select>
      );

    case 'color':
      return (
        <div className="flex items-center gap-2">
          <input
            type="color"
            data-testid={`param-input-${schema.key}`}
            value={String(value)}
            onChange={(e) => onChange(e.target.value)}
            className="w-8 h-7 rounded bg-transparent border border-[#2A2E39] cursor-pointer"
          />
          <input
            type="text"
            value={String(value)}
            onChange={(e) => onChange(e.target.value)}
            className="flex-1 px-2 py-1 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] tabular-nums focus:outline-none focus:border-[#2962FF]"
          />
        </div>
      );

    case 'number':
      return (
        <input
          type="number"
          data-testid={`param-input-${schema.key}`}
          min={schema.min}
          max={schema.max}
          step={schema.step ?? 'any'}
          value={typeof value === 'number' ? value : Number(value) || 0}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (!Number.isFinite(parsed)) return;
            onChange(parsed);
          }}
          className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] tabular-nums focus:outline-none focus:border-[#2962FF]"
        />
      );

    case 'string':
    default:
      return (
        <input
          type="text"
          data-testid={`param-input-${schema.key}`}
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
          className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
        />
      );
  }
}

export const IndicatorManagerModal: React.FC<IndicatorManagerModalProps> = ({
  open,
  editingInstanceId,
  definitions,
  activeInstances,
  onClose,
  onSelectEditingInstance,
  onAddIndicator,
  onUpdateParams,
  onUpdateCustomTitle,
  onToggleVisibility,
  onMoveIndicator,
  onMergeIndicator,
  onToggleIndicatorScaleSide,
  onRemoveIndicator,
  onOpenScriptsEditor,
}) => {
  const { t } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');
  const defById = useMemo(
    () => new Map(definitions.map((d) => [d.id, d])),
    [definitions]
  );

  useEffect(() => {
    if (!open) setSearchQuery('');
  }, [open]);

  const editingInstance = editingInstanceId
    ? activeInstances.find((i) => i.instanceId === editingInstanceId) ?? null
    : null;
  const editingDefinition = editingInstance
    ? defById.get(editingInstance.indicatorId) ?? null
    : null;

  if (!open) return null;

  const normalizedFilter = searchQuery.trim().toLowerCase();
  const matchesFilter = (def: IndicatorDefinition) => {
    if (!normalizedFilter) return true;
    return (
      def.name.toLowerCase().includes(normalizedFilter) ||
      def.shortName.toLowerCase().includes(normalizedFilter) ||
      (def.description ?? '').toLowerCase().includes(normalizedFilter)
    );
  };
  const builtInDefs = definitions.filter((d) => d.isBuiltIn && matchesFilter(d));
  const customDefs = definitions.filter((d) => !d.isBuiltIn && matchesFilter(d));

  const groupedInputs = new Map<string, IndicatorInputSchema[]>();
  if (editingDefinition) {
    for (const input of editingDefinition.inputs) {
      const groupName = input.group ?? t.generalParamsGroup;
      const arr = groupedInputs.get(groupName) ?? [];
      arr.push(input);
      groupedInputs.set(groupName, arr);
    }
  }

  const resolvedEditingParams =
    editingDefinition && editingInstance
      ? resolveIndicatorParams(editingDefinition, editingInstance.params)
      : {};

  return (
    <div
      data-testid="indicators-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-[2px] p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-xl bg-[#131722] border border-[#2A2E39] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#2A2E39] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {editingInstance && editingDefinition ? (
              <>
                <button
                  type="button"
                  data-testid="indicator-params-back"
                  onClick={() => onSelectEditingInstance(null)}
                  className="p-1 rounded hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <SlidersHorizontal className="w-4 h-4 text-[#2962FF] shrink-0" />
                <span className="font-semibold text-sm text-[#E6EDF3] truncate">
                  {t.parametersTitle(editingInstance.customTitle?.trim() || editingDefinition.shortName)}
                </span>
              </>
            ) : (
              <>
                <SlidersHorizontal className="w-4 h-4 text-[#2962FF] shrink-0" />
                <span className="font-semibold text-sm text-[#E6EDF3]">
                  {t.indicatorsModalTitle}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {!editingInstance && (
              <button
                type="button"
                data-testid="indicators-open-scripts-btn"
                onClick={() => {
                  onClose();
                  onOpenScriptsEditor();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#E6EDF3] cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5 text-[#2962FF]" />
                <span>{t.scriptsEditorBtn}</span>
              </button>
            )}
            <button
              type="button"
              data-testid="indicators-modal-close"
              aria-label={t.indicatorsModalTitle}
              onClick={onClose}
              className="p-1 rounded hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {editingInstance && editingDefinition ? (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {editingDefinition.description && (
              <p className="text-xs text-[#8B949E]">{editingDefinition.description}</p>
            )}

            {onUpdateCustomTitle && (
              <div className="rounded-lg bg-[#1E222D]/60 border border-[#2A2E39] p-3 space-y-1.5">
                <label className="text-xs font-medium text-[#E6EDF3] block">
                  {t.displayNameLabel}
                </label>
                <input
                  type="text"
                  data-testid="indicator-custom-title-input"
                  value={editingInstance.customTitle ?? ''}
                  placeholder={editingDefinition.shortName || t.displayNamePlaceholder}
                  onChange={(e) =>
                    onUpdateCustomTitle(editingInstance.instanceId, e.target.value)
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
                />
              </div>
            )}

            {editingDefinition.inputs.length === 0 ? (
              <div className="p-4 rounded bg-[#1E222D] border border-[#2A2E39] text-xs text-[#8B949E]">
                {t.noEditableParams}
              </div>
            ) : (
              Array.from(groupedInputs.entries()).map(([groupName, inputs]) => (
                <div
                  key={groupName}
                  className="rounded-lg bg-[#1E222D]/60 border border-[#2A2E39] p-3 space-y-3"
                >
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]">
                    {groupName}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {inputs.map((schema) => (
                      <div key={schema.key} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-medium text-[#E6EDF3]">
                            {schema.label}
                          </label>
                          {schema.tooltip && (
                            <span
                              title={schema.tooltip}
                              className="text-[10px] text-[#8B949E] truncate max-w-[140px]"
                            >
                              {schema.tooltip}
                            </span>
                          )}
                        </div>
                        {renderInputControl(
                          schema,
                          resolvedEditingParams[schema.key] ?? schema.defaultValue,
                          (nextVal) =>
                            onUpdateParams(editingInstance.instanceId, {
                              ...resolvedEditingParams,
                              [schema.key]: nextVal,
                            }),
                          t.activeState,
                          t.pausedState
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}

            <div className="flex items-center justify-between pt-2 border-t border-[#2A2E39]">
              <button
                type="button"
                data-testid="reset-indicator-params-btn"
                onClick={() =>
                  onUpdateParams(
                    editingInstance.instanceId,
                    resolveIndicatorParams(editingDefinition, {})
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#E6EDF3] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.resetDefaultsBtn}</span>
              </button>

              <button
                type="button"
                data-testid="indicator-params-done-btn"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded text-xs font-medium bg-[#2962FF] hover:bg-[#1E53E5] text-white cursor-pointer"
              >
                {t.doneBtn}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {/* Quick Indicator Filter */}
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0B0E14] border border-[#2A2E39] focus-within:border-[#2962FF] transition-colors">
              <Search className="w-3.5 h-3.5 text-[#8B949E] shrink-0" />
              <input
                type="text"
                data-testid="indicators-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchIndicatorsPlaceholder}
                className="flex-1 bg-transparent text-xs text-[#E6EDF3] placeholder:text-[#8B949E] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-[11px] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {normalizedFilter && builtInDefs.length === 0 && customDefs.length === 0 && (
              <div className="p-4 text-center text-xs text-[#8B949E] rounded-lg border border-dashed border-[#2A2E39]">
                {t.noIndicatorsMatch(searchQuery)}
              </div>
            )}

            {/* Active Indicators Section */}
            {activeInstances.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]">
                  {t.activeIndicatorsHeading(activeInstances.length)}
                </h3>
                <div className="space-y-1.5">
                  {activeInstances.map((inst, idx) => {
                    const def = defById.get(inst.indicatorId);
                    const isSeparate = (def?.pane ?? 'separate') === 'separate';
                    const hostCandidates = isSeparate
                      ? activeInstances.filter((other) => {
                          if (other.instanceId === inst.instanceId) return false;
                          const otherDef = defById.get(other.indicatorId);
                          return (
                            (otherDef?.pane ?? 'separate') === 'separate' &&
                            !other.mergedIntoInstanceId
                          );
                        })
                      : [];
                    const scaleSide =
                      inst.priceScaleSide ?? (inst.mergedIntoInstanceId ? 'left' : 'right');

                    return (
                      <div
                        key={inst.instanceId}
                        data-testid={`active-indicator-row-${inst.instanceId}`}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#1E222D] border border-[#2A2E39]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-[#E6EDF3] truncate">
                              {inst.customTitle?.trim() || def?.name || inst.indicatorId}
                            </span>
                            <span className="text-[10px] uppercase px-1.5 py-0.2 rounded bg-[#0B0E14] text-[#8B949E] border border-[#2A2E39]">
                              {def?.pane === 'overlay'
                                ? t.overlayTag
                                : inst.mergedIntoInstanceId
                                  ? t.mergedTag
                                  : t.paneTag}
                            </span>
                          </div>
                          {isSeparate && hostCandidates.length > 0 && (
                            <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                              <select
                                data-testid={`merge-indicator-${inst.instanceId}`}
                                aria-label={`${def?.shortName ?? inst.indicatorId}`}
                                value={inst.mergedIntoInstanceId ?? ''}
                                onChange={(e) =>
                                  onMergeIndicator(
                                    inst.instanceId,
                                    e.target.value ? e.target.value : null
                                  )
                                }
                                className="px-2 py-0.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-[11px] text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
                              >
                                <option value="">{t.ownPaneOption}</option>
                                {hostCandidates.map((host) => {
                                  const hostDef = defById.get(host.indicatorId);
                                  return (
                                    <option key={host.instanceId} value={host.instanceId}>
                                      {t.overlapOption(host.customTitle?.trim() || hostDef?.shortName || host.indicatorId)}
                                    </option>
                                  );
                                })}
                              </select>
                              <button
                                type="button"
                                data-testid={`toggle-scale-side-${inst.instanceId}`}
                                onClick={() => onToggleIndicatorScaleSide(inst.instanceId)}
                                title={t.flipScaleSideTitle}
                                className="px-1.5 py-0.5 rounded bg-[#0B0E14] hover:bg-[#131722] border border-[#2A2E39] text-[10px] text-[#8AB4F8] cursor-pointer"
                              >
                                {t.axisPrefix} {scaleSide === 'left' ? t.leftShort : t.rightShort}
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onToggleVisibility(inst.instanceId)}
                            className="p-1.5 rounded hover:bg-[#131722] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
                            title={inst.visible ? t.hideIndicator : t.showIndicator}
                          >
                            {inst.visible ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            data-testid={`active-indicator-config-${inst.instanceId}`}
                            onClick={() => onSelectEditingInstance(inst.instanceId)}
                            className="p-1.5 rounded hover:bg-[#131722] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
                            title={t.parameters}
                          >
                            <Settings className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMoveIndicator(inst.instanceId, 'up')}
                            className="p-1.5 rounded hover:bg-[#131722] text-[#8B949E] hover:text-[#E6EDF3] disabled:opacity-30 cursor-pointer"
                            title={t.moveUp}
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === activeInstances.length - 1}
                            onClick={() => onMoveIndicator(inst.instanceId, 'down')}
                            className="p-1.5 rounded hover:bg-[#131722] text-[#8B949E] hover:text-[#E6EDF3] disabled:opacity-30 cursor-pointer"
                            title={t.moveDown}
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveIndicator(inst.instanceId)}
                            className="p-1.5 rounded hover:bg-[#F44336]/20 text-[#8B949E] hover:text-[#EF5350] cursor-pointer"
                            title={t.removeIndicator}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* My Personal Indicators & Scripts (separate from Base Repo Indicators) */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8AB4F8]">
                  {t.customScriptsSectionHeading(customDefs.length)}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenScriptsEditor();
                  }}
                  className="text-xs text-[#2962FF] hover:underline cursor-pointer"
                >
                  {t.createOrEditScripts}
                </button>
              </div>
              {customDefs.length === 0 ? (
                <div className="px-3 py-3 rounded-lg bg-[#0B0E14]/60 border border-dashed border-[#2A2E39] text-xs text-[#8B949E]">
                  {t.noCustomScriptsHint}
                </div>
              ) : (
                <div className="space-y-2">
                  {customDefs.map((def) => (
                    <div
                      key={def.id}
                      data-testid={`catalog-indicator-${def.id}`}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-[#1E222D]/60 hover:bg-[#1E222D] border border-[#2962FF]/30"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[#E6EDF3]">
                            {def.name}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#2962FF]/20 text-[#8AB4F8]">
                            Personal TS
                          </span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#0B0E14] border border-[#2A2E39] text-[#8B949E]">
                            {def.pane === 'overlay' ? t.overlayTag : t.subpaneTag}
                          </span>
                        </div>
                        {def.description && (
                          <p className="text-[11px] text-[#8B949E] mt-0.5 truncate">
                            {def.description}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        data-testid={`add-indicator-${def.id}`}
                        onClick={() => onAddIndicator(def)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium bg-[#2962FF] hover:bg-[#1E53E5] text-white shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t.addBtn}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Built-in Base Indicators */}
            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]">
                {t.builtInSectionHeading}
              </h3>
              <div className="space-y-2">
                {builtInDefs.map((def) => (
                  <div
                    key={def.id}
                    data-testid={`catalog-indicator-${def.id}`}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-[#1E222D]/60 hover:bg-[#1E222D] border border-[#2A2E39] transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-[#E6EDF3]">
                          {def.name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#0B0E14] border border-[#2A2E39] text-[#8B949E]">
                          {def.pane === 'overlay' ? t.priceTag : t.subpaneTag}
                        </span>
                      </div>
                      {def.description && (
                        <p className="text-[11px] text-[#8B949E] mt-0.5 line-clamp-2">
                          {def.description}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      data-testid={`add-indicator-${def.id}`}
                      onClick={() => onAddIndicator(def)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium bg-[#2962FF] hover:bg-[#1E53E5] text-white shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.addBtn}</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};

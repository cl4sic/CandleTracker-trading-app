import React, { useEffect, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  SUPPORTED_TIMEFRAMES,
  type AlertConditionType,
  type AlertRule,
  type AlertTriggerEvent,
  type IndicatorDefinition,
  type Timeframe,
} from '@candletracker/shared';
import { useI18n } from '../i18n/I18nContext';

export interface AlertsModalProps {
  open: boolean;
  activeSymbol: string;
  activeTimeframe: Timeframe;
  latestPrice: number | null;
  soundAlertsEnabled: boolean;
  rules: AlertRule[];
  events: AlertTriggerEvent[];
  indicatorDefinitions: readonly IndicatorDefinition[];
  onClose: () => void;
  onToggleSound: () => void;
  onCreateRule: (rule: AlertRule) => Promise<void> | void;
  onToggleRule: (rule: AlertRule) => Promise<void> | void;
  onDeleteRule: (id: string) => Promise<void> | void;
  onAcknowledgeAllEvents: () => Promise<void> | void;
}

export const AlertsModal: React.FC<AlertsModalProps> = ({
  open,
  activeSymbol,
  activeTimeframe,
  latestPrice,
  soundAlertsEnabled,
  rules,
  events,
  indicatorDefinitions,
  onClose,
  onToggleSound,
  onCreateRule,
  onToggleRule,
  onDeleteRule,
  onAcknowledgeAllEvents,
}) => {
  const { t } = useI18n();

  const hasClusterRsi = indicatorDefinitions.some(
    (d) => d.id === 'personal-cluster-rsi' || d.id === 'ml-rsi-backquant'
  );

  const conditionOptions: ReadonlyArray<{
    value: AlertConditionType;
    label: string;
  }> = [
    { value: 'price_cross_above', label: t.condPriceAbove },
    { value: 'price_cross_below', label: t.condPriceBelow },
    ...(hasClusterRsi
      ? ([
          { value: 'ml_rsi_long', label: t.condClusterLong },
          { value: 'ml_rsi_short', label: t.condClusterShort },
          { value: 'ml_rsi_div_bull', label: t.condClusterDivBull },
          { value: 'ml_rsi_div_bear', label: t.condClusterDivBear },
        ] as const)
      : []),
    { value: 'ao_change_green', label: t.condAoGreen },
    { value: 'ao_change_red', label: t.condAoRed },
    { value: 'ao_cross_up', label: t.condAoCrossUp },
    { value: 'ao_cross_down', label: t.condAoCrossDown },
    { value: 'custom_indicator', label: t.condCustomIndicator },
  ];
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState(activeSymbol);
  const [timeframe, setTimeframe] = useState<Timeframe>(activeTimeframe);
  const [condition, setCondition] = useState<AlertConditionType>('price_cross_above');
  const [targetPrice, setTargetPrice] = useState('');
  const [customIndicatorId, setCustomIndicatorId] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSymbol(activeSymbol);
    setTimeframe(activeTimeframe);
    if (latestPrice !== null && Number.isFinite(latestPrice)) {
      setTargetPrice(String(Math.round(latestPrice * 100) / 100));
    }
    const customDef = indicatorDefinitions.find((d) => !d.isBuiltIn);
    if (customDef && !customIndicatorId) {
      setCustomIndicatorId(customDef.id);
    }
  }, [open, activeSymbol, activeTimeframe, latestPrice, indicatorDefinitions]);

  if (!open) return null;

  const isPriceCross =
    condition === 'price_cross_above' || condition === 'price_cross_below';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSymbol = symbol.trim().toUpperCase() || activeSymbol;
    const numericPrice = Number(targetPrice);
    if (isPriceCross && (!Number.isFinite(numericPrice) || numericPrice <= 0)) {
      return;
    }
    if (condition === 'custom_indicator' && !customIndicatorId) {
      return;
    }

    setSubmitting(true);
    try {
      const now = Date.now();
      const condLabel =
        conditionOptions.find((c) => c.value === condition)?.label ?? condition;
      const rule: AlertRule = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? `alert-${crypto.randomUUID().slice(0, 8)}`
            : `alert-${now.toString(36)}`,
        name: name.trim() || `${cleanSymbol} · ${condLabel}`,
        symbol: cleanSymbol,
        timeframe,
        condition,
        ...(isPriceCross ? { targetPrice: numericPrice } : {}),
        ...(condition === 'custom_indicator'
          ? { indicatorId: customIndicatorId }
          : {}),
        enabled: true,
        soundEnabled: soundAlertsEnabled,
        ...(webhookUrl.trim() ? { webhookUrl: webhookUrl.trim() } : {}),
        lastTriggeredAt: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      await onCreateRule(rule);
      setName('');
    } finally {
      setSubmitting(false);
    }
  };

  const unreadCount = events.filter((ev) => !ev.acknowledged).length;

  return (
    <div
      data-testid="alerts-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-[2px] p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-xl bg-[#131722] border border-[#2A2E39] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#2A2E39] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#2962FF]" />
            <span className="font-semibold text-sm text-[#E6EDF3]">
              {t.alertsCenterTitle}
            </span>
            {unreadCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-[#F44336] text-white text-[10px] font-semibold tabular-nums">
                {unreadCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="alerts-sound-toggle"
              onClick={onToggleSound}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs border cursor-pointer ${
                soundAlertsEnabled
                  ? 'bg-[#2962FF]/15 border-[#2962FF]/50 text-[#E6EDF3]'
                  : 'bg-[#1E222D] border-[#2A2E39] text-[#8B949E]'
              }`}
            >
              {soundAlertsEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-[#2962FF]" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              <span>{soundAlertsEnabled ? t.soundOn : t.soundMuted}</span>
            </button>

            <button
              type="button"
              data-testid="alerts-modal-close"
              aria-label={t.alerts}
              onClick={onClose}
              className="p-1 rounded hover:bg-[#1E222D] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Create Alert Form */}
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-lg bg-[#1E222D]/60 border border-[#2A2E39] p-3 space-y-3"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]">
              {t.newAlertRule}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] text-[#8B949E]">{t.symbolLabel}</label>
                <input
                  type="text"
                  data-testid="alert-symbol-input"
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                  className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-[#8B949E]">{t.timeframeLabel}</label>
                <select
                  data-testid="alert-timeframe-select"
                  value={timeframe}
                  onChange={(e) => setTimeframe(e.target.value as Timeframe)}
                  className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
                >
                  {SUPPORTED_TIMEFRAMES.map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-[#8B949E]">{t.nameOptionalLabel}</label>
                <input
                  type="text"
                  data-testid="alert-name-input"
                  value={name}
                  placeholder={t.nameOptionalPlaceholder}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] text-[#8B949E]">{t.conditionLabel}</label>
                <select
                  data-testid="alert-condition-select"
                  value={condition}
                  onChange={(e) =>
                    setCondition(e.target.value as AlertConditionType)
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
                >
                  {conditionOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {isPriceCross ? (
                <div className="space-y-1">
                  <label className="text-[11px] text-[#8B949E]">{t.targetPriceLabel}</label>
                  <input
                    type="number"
                    step="any"
                    data-testid="alert-price-input"
                    value={targetPrice}
                    onChange={(e) => setTargetPrice(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] tabular-nums focus:outline-none focus:border-[#2962FF]"
                  />
                </div>
              ) : condition === 'custom_indicator' ? (
                <div className="space-y-1">
                  <label className="text-[11px] text-[#8B949E]">{t.indicatorScriptLabel}</label>
                  <select
                    data-testid="alert-custom-indicator-select"
                    value={customIndicatorId}
                    onChange={(e) => setCustomIndicatorId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
                  >
                    <option value="">{t.selectPlaceholder}</option>
                    {indicatorDefinitions.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-[#8B949E]">
                {t.webhookLabel}
              </label>
              <input
                type="url"
                data-testid="alert-webhook-input"
                value={webhookUrl}
                placeholder="https://discord.com/api/webhooks/... or https://api.telegram.org/..."
                onChange={(e) => setWebhookUrl(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-[#2A2E39] text-xs text-[#E6EDF3] focus:outline-none focus:border-[#2962FF]"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                data-testid="alert-create-btn"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-[#2962FF] hover:bg-[#1E53E5] text-white cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.createAlertBtn}</span>
              </button>
            </div>
          </form>

          {/* Active Rules */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]">
              {t.configuredRulesHeading(rules.length)}
            </h3>
            {rules.length === 0 ? (
              <div className="p-3 rounded-lg bg-[#0B0E14]/50 border border-dashed border-[#2A2E39] text-xs text-[#8B949E]">
                {t.noActiveAlerts}
              </div>
            ) : (
              <div className="space-y-1.5">
                {rules.map((rule) => (
                  <div
                    key={rule.id}
                    data-testid={`alert-rule-${rule.id}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#1E222D] border border-[#2A2E39]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-[#E6EDF3] truncate">
                          {rule.name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#0B0E14] border border-[#2A2E39] text-[#8B949E] tabular-nums">
                          {rule.symbol} · {rule.timeframe}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#8B949E] mt-0.5 tabular-nums">
                        {conditionOptions.find((c) => c.value === rule.condition)?.label ??
                          rule.condition}
                        {rule.targetPrice !== undefined ? ` (${rule.targetPrice})` : ''}
                        {rule.webhookUrl ? ' · Webhook' : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`alert-toggle-${rule.id}`}
                        onClick={() =>
                          void onToggleRule({
                            ...rule,
                            enabled: !rule.enabled,
                            updatedAt: Math.max(Date.now(), rule.updatedAt + 1),
                          })
                        }
                        className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                          rule.enabled
                            ? 'bg-[#009688]/20 text-[#26A69A] border border-[#009688]/40'
                            : 'bg-[#0B0E14] text-[#8B949E] border border-[#2A2E39]'
                        }`}
                      >
                        {rule.enabled ? t.activeState : t.pausedState}
                      </button>

                      <button
                        type="button"
                        data-testid={`alert-delete-${rule.id}`}
                        onClick={() => void onDeleteRule(rule.id)}
                        className="p-1.5 rounded hover:bg-[#F44336]/20 text-[#8B949E] hover:text-[#EF5350] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Trigger History */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]">
                {t.triggerHistoryHeading(events.length)}
              </h3>
              {unreadCount > 0 && (
                <button
                  type="button"
                  data-testid="alerts-mark-read-btn"
                  onClick={() => void onAcknowledgeAllEvents()}
                  className="inline-flex items-center gap-1 text-xs text-[#2962FF] hover:underline cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>{t.markAllReadBtn}</span>
                </button>
              )}
            </div>

            {events.length === 0 ? (
              <div className="p-3 rounded-lg bg-[#0B0E14]/50 border border-dashed border-[#2A2E39] text-xs text-[#8B949E]">
                {t.noTriggeredAlerts}
              </div>
            ) : (
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    data-testid={`alert-event-${ev.id}`}
                    className={`px-3 py-2 rounded-lg border text-xs ${
                      ev.acknowledged
                        ? 'bg-[#0B0E14]/60 border-[#2A2E39] text-[#8B949E]'
                        : 'bg-[#2962FF]/15 border-[#2962FF]/50 text-[#E6EDF3]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{ev.alertName}</span>
                      <span className="text-[10px] tabular-nums text-[#8B949E]">
                        {new Date(ev.triggeredAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] tabular-nums">{ev.message}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

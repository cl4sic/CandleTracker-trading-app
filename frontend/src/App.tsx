import React, { useEffect, useState } from 'react';
import {
  ARIES_APP_NAME,
  ARIES_APP_TITLE,
  SUPPORTED_TIMEFRAMES,
  type HealthResponse,
  type WorkspaceSnapshot,
} from '@aries/shared';
import { Activity, Database, Download, RefreshCw, ShieldCheck } from 'lucide-react';
import { AriesLogo } from './components/AriesLogo';
import { defaultSyncClient } from './storage/syncClient';

export function App(): React.ReactElement {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [syncing, setSyncing] = useState(false);

  const loadState = async () => {
    setSyncing(true);
    try {
      const localSnap = await defaultSyncClient.getSnapshot();
      setSnapshot(localSnap);
    } catch {
      // Fallback handled cleanly
    }

    try {
      const res = await fetch('/api/health');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as HealthResponse;
      setHealth(data);
      setHealthError(null);

      const synced = await defaultSyncClient.syncWithServer();
      setSnapshot(synced.snapshot);
    } catch (err) {
      setHealth(null);
      setHealthError(err instanceof Error ? err.message : 'Backend unavailable');
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    void loadState();
  }, []);

  const handleExport = async () => {
    const json = await defaultSyncClient.exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aries-workspace-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#E6EDF3] flex flex-col">
      <header className="h-12 border-b border-[#2A2E39] bg-[#131722] px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <AriesLogo size={28} className="shrink-0" />
          <div className="flex items-baseline gap-2 truncate">
            <span className="font-semibold tracking-tight text-base text-[#E6EDF3]">
              {ARIES_APP_NAME}
            </span>
            <span className="hidden sm:inline text-xs text-[#8B949E] truncate">
              {ARIES_APP_TITLE}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            data-testid="backend-health-badge"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border tabular-nums ${
              health?.status === 'ok'
                ? 'bg-[#009688]/15 border-[#009688]/40 text-[#26A69A]'
                : 'bg-[#F44336]/15 border-[#F44336]/40 text-[#EF5350]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            {health?.status === 'ok' ? 'API Connected' : healthError ? 'Offline' : 'Checking...'}
          </span>

          <button
            type="button"
            onClick={() => void loadState()}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-[#1E222D] hover:bg-[#2A2E39] border border-[#2A2E39] text-[#E6EDF3] transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Sync</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-[#2962FF] hover:bg-[#1E53E5] text-white transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export JSON</span>
          </button>
        </div>
      </header>

      <main className="flex-1 p-4 sm:p-6 max-w-5xl w-full mx-auto flex flex-col gap-4">
        <section className="rounded-lg border border-[#2A2E39] bg-[#131722] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <AriesLogo size={48} className="shrink-0" />
            <div>
              <h1 className="text-lg font-semibold text-[#E6EDF3]">
                {ARIES_APP_TITLE}
              </h1>
              <p className="text-sm text-[#8B949E]">
                Phase 1 Foundation — Monorepo contracts, hybrid IndexedDB + SQLite sync, and PWA shell active.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#8B949E] tabular-nums">
            <ShieldCheck className="w-4 h-4 text-[#2962FF]" />
            <span>Timeframes: {SUPPORTED_TIMEFRAMES.join(' · ')}</span>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-lg border border-[#2A2E39] bg-[#131722] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-[#E6EDF3] flex items-center gap-2">
                <Database className="w-4 h-4 text-[#2962FF]" />
                Backend &amp; SQLite Status
              </h2>
              <span className="text-xs text-[#8B949E] tabular-nums">
                {health ? `v${health.version}` : '—'}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              <div className="bg-[#1E222D] rounded p-2.5 border border-[#2A2E39]">
                <dt className="text-[#8B949E]">Service</dt>
                <dd className="mt-1 font-medium text-[#E6EDF3]">
                  {health?.service ?? 'Unavailable'}
                </dd>
              </div>
              <div className="bg-[#1E222D] rounded p-2.5 border border-[#2A2E39]">
                <dt className="text-[#8B949E]">SQLite Ready</dt>
                <dd className="mt-1 font-medium text-[#E6EDF3]">
                  {health ? (health.storage.ready ? 'Ready' : 'Not Ready') : '—'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-lg border border-[#2A2E39] bg-[#131722] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-[#E6EDF3]">
                Workspace Summary
              </h2>
              <span className="text-xs text-[#8B949E] tabular-nums">
                Active: {snapshot?.preferences?.activeSymbol ?? 'BTCUSDT'} (
                {snapshot?.preferences?.timeframe ?? '4h'})
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-xs tabular-nums">
              <div className="bg-[#1E222D] rounded p-2.5 border border-[#2A2E39]">
                <div className="text-[#8B949E]">Watchlist</div>
                <div className="mt-1 text-base font-semibold">
                  {snapshot?.watchlist.length ?? 0}
                </div>
              </div>
              <div className="bg-[#1E222D] rounded p-2.5 border border-[#2A2E39]">
                <div className="text-[#8B949E]">Drawings</div>
                <div className="mt-1 text-base font-semibold">
                  {snapshot?.drawings.length ?? 0}
                </div>
              </div>
              <div className="bg-[#1E222D] rounded p-2.5 border border-[#2A2E39]">
                <div className="text-[#8B949E]">Alerts</div>
                <div className="mt-1 text-base font-semibold">
                  {snapshot?.alerts.length ?? 0}
                </div>
              </div>
              <div className="bg-[#1E222D] rounded p-2.5 border border-[#2A2E39]">
                <div className="text-[#8B949E]">Scripts</div>
                <div className="mt-1 text-base font-semibold">
                  {snapshot?.userScripts.length ?? 0}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-lg border border-[#2A2E39] bg-[#131722] p-4">
          <h2 className="text-sm font-medium text-[#E6EDF3] mb-3">
            Default Watchlist
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {(snapshot?.watchlist ?? []).map((item) => (
              <div
                key={item.id}
                className="rounded border border-[#2A2E39] bg-[#1E222D] px-3 py-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-[#E6EDF3] tabular-nums">
                    {item.symbol}
                  </span>
                  <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-[#0B0E14] text-[#8B949E] border border-[#2A2E39]">
                    {item.provider}
                  </span>
                </div>
                <div className="text-xs text-[#8B949E] truncate mt-1">
                  {item.displayName}
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;

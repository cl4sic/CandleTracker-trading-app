<div align="center">
  <img src="frontend/public/favicon.svg" alt="Aries Logo" width="80" height="80" />
  <h1>Aries — Market &amp; Quant Terminal</h1>
  <p>
    <strong>TradingView-grade financial charting terminal, unlimited persistent drawings, and Pine Script → TypeScript quantitative engine (Desktop + Mobile PWA).</strong>
  </p>
  <p>
    <a href="README.md"><strong>🇺🇸 English</strong></a> · <a href="README.es.md">🇪🇸 Español</a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/Lightweight_Charts-v5-2962FF?style=flat-square" alt="Lightweight Charts v5" />
    <img src="https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify&logoColor=white" alt="Fastify 5" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22_(node:sqlite)-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 22" />
    <img src="https://img.shields.io/badge/PWA-Installable-5A0FC8?style=flat-square" alt="PWA Ready" />
  </p>
</div>

---

## Highlights

- **Real-Time Multi-Market Data (Zero API Keys Required)**:
  - **Crypto (`BTCUSDT` & Binance Spot pairs)**: Backward-paginated REST history (up to `3,000` candles) + live WebSocket streaming (`@kline_<interval>`) with exponential-backoff reconnect and gap backfill.
  - **Traditional Markets (`GOLD`, `USOIL`, `SP500` + Indices & Commodities)**: Fastify backend proxy to Yahoo Finance (`GC=F`, `CL=F`, `^GSPC`) with TTL caching, in-flight request coalescing, and deterministic aggregation (`1h → 4h`, `1W → 2W`) with zero synthetic weekend bars.
  - **Dynamic Ticker Search**: Unified search across Binance Spot pairs and Yahoo Finance indices/commodities with one-click chart switching and watchlist pinning.
- **Lightweight Charts v5 Multi-Pane Engine**:
  - Main price pane supporting **Candlesticks**, **Heikin Ashi**, and **Line** modes plus an isolated **Normal / Logarithmic** scale toggle (`PriceScaleMode.Logarithmic` scoped to Pane 0).
  - Synchronized indicator sub-panes with eye visibility toggles, pane reordering, live parameter modals, and crosshair-synced legends.
- **Unlimited Persistent Drawings (`ISeriesPrimitive`)**:
  - Tools: **Trendline**, **Horizontal Line**, **Parallel Channel**, **Brush / Freehand**, **Measurement Ruler** (price delta, `%`, bar count, elapsed time), and **In-Place Text Annotations**.
  - **Log-scale exact geometry** (extrapolation/parallel shifts computed in screen/log space), **OHLC Magnet snap**, anchor & whole-object dragging, style customization (color, width `1–4px`, solid/dashed/dotted), lock/unlock, and `>= 18px` touch hit-testing for mobile.
  - Drawings are stored in market coordinates `(time, price)` per symbol across all timeframes.
- **Pine Script → TypeScript Quantitative Engine**:
  - Pure `Float64Array` / `NaN`-safe primitives (`sma`, `ema`, `wma`, `rma` Wilder's smoothing, `hma`, `dema`, `tema`, `t3`, `alma`, `linreg`, `tr`, `rsi`, `dirmov`/`adx`, `ao`, `highest`, `lowest`, `pivothigh`, `pivotlow`, `crossover`, `crossunder`, `valuewhen`, `barssince`, `heikinAshi`).
  - Faithful migrations of [`ML RSI + Div [BackQuant]`](docs/pinescript_sources/ml_rsi_backquant.pine) (bar-by-bar 1D K-Means without lookahead inside a dedicated Web Worker in ~60 ms for 3,000 bars + non-repainting `DIV+`/`DIV-` divergences) and [`AO_Norm+ADX`](docs/pinescript_sources/ao_norm_adx.pine) (`max_ao_raw[1]` without lookahead, `+/-75` scale, `ADX (Visual)` plotted vs `ADX (Real)` in the data legend, and aqua/yellow zero-cross dots).
  - **In-App TypeScript Script Editor**: Write, validate, benchmark, and persist custom indicators compiled via Sucrase in a sandboxed runtime.
- **Local-First Hybrid Persistence & Alerts**:
  - Instant browser storage in `IndexedDB` synced bidirectionally (Last-Write-Wins) with backend `node:sqlite` (`ARIES_DB_PATH`) so desktop and mobile share drawings, watchlists, alerts, and user scripts without external cloud accounts, plus full **JSON Export / Import**.
  - Real-time frontend alert evaluator + lightweight background backend alert worker (`price_cross_above/below`, `ML RSI`, `AO_Norm+ADX`, custom scripts) with in-app toasts, history log, and Web Audio chime.

---

## Monorepo Architecture

```text
Aries-trading-app/
├── shared/                   # @aries/shared — Pure TS contracts, OHLCV normalization & quant engine
│   ├── src/types.ts          # Canonical domain types (Candle, DrawingObject, AlertRule, UserScript...)
│   ├── src/market.ts         # Sanitization, deduplication & deterministic 4h/2W aggregation
│   └── src/quant/            # Pine primitives, ML RSI, AO_Norm+ADX, Sucrase sandbox & alert evaluator
├── backend/                  # @aries/backend — Fastify 5 proxy, node:sqlite store, WS relay & alert worker
│   ├── src/market/           # Binance + Yahoo adapters, TTL cache & in-flight deduplication
│   ├── src/storage/          # Zero-native-addon SQLite persistence via node:sqlite
│   ├── src/alerts/           # Background alert rule evaluator
│   └── src/routes/           # /api/health, /api/markets/*, /ws/markets, /api/storage/*
├── frontend/                 # @aries/frontend — Vite + React 19 + Tailwind CSS v4 + LWC v5 PWA
│   ├── public/               # manifest.json, sw.js, favicon.svg, PWA PNG icons
│   └── src/
│       ├── chart/            # Multi-pane LWC v5 engine, DivergencePrimitive & DrawingsPrimitive
│       ├── components/       # Watchlist, Drawing toolbars, Symbol search, Indicators, Scripts & Alerts UI
│       ├── market/           # Binance WS reconnect client & unified MarketDataClient
│       ├── quant/            # Web Worker (quant.worker.ts) & latest-wins QuantClient
│       └── storage/          # IndexedDB store & hybrid LWW SyncClient
├── e2e/                      # Playwright Desktop (1440x900) & Mobile (390x844) E2E suite
└── docs/                     # Closed specification (SPEC.md) & original Pine Script references
```

---

## Prerequisites & Quick Start

### Requirements

- **Node.js `>= 22.0.0`** (uses built-in `node:sqlite`, tested on `v26.13.0`)
- **pnpm `>= 10.0.0`** (tested on `v12.23.0`)
- Optional for E2E tests: **Chromium** (`/usr/bin/chromium` or set `PLAYWRIGHT_EXECUTABLE_PATH`)

### Installation & Development

```bash
# 1. Clone the repository
git clone <your-repo-url> Aries-trading-app
cd Aries-trading-app

# 2. Install workspace dependencies (automatically builds @aries/shared via postinstall)
pnpm install

# 3. Start backend (port 3001) and frontend (port 5173) concurrently
pnpm run dev
```

Open **`http://localhost:5173`** in your desktop or mobile browser (installable as a standalone PWA).

> [!TIP]
> If `pnpm` is installed in `$HOME/.local/share/pnpm/bin` and not yet in your shell `PATH`:
> ```bash
> export PATH="$HOME/.local/share/pnpm/bin:$PATH"
> ```

---

## Scripts & Verification

| Command | Description |
| :--- | :--- |
| `pnpm run dev` | Runs `@aries/backend` (`tsx watch`) and `@aries/frontend` (`vite`) in parallel |
| `pnpm run build` | Builds `@aries/shared`, `@aries/backend`, and `@aries/frontend` production bundles |
| `pnpm run typecheck` | Runs strict TypeScript checks (`--noEmit`) across all 3 packages |
| `pnpm test` | Runs deterministic Vitest unit/integration suites (`shared`, `backend`, `frontend`) |
| `pnpm --filter @aries/backend test:live` | Runs live network integration tests against Binance & Yahoo Finance |
| `pnpm run test:e2e` | Builds production bundles and runs Playwright E2E on Desktop (`1440x900`) & Mobile (`390x844`) |

---

## Environment Variables

| Variable | Default | Scope | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | `3001` | Backend | HTTP/WebSocket listening port |
| `HOST` | `0.0.0.0` | Backend | Bind address |
| `ARIES_DB_PATH` | `./data/aries.sqlite` | Backend | Path to the SQLite database file |
| `ARIES_API_PROXY_TARGET` | `http://127.0.0.1:3001` | Frontend Vite | Upstream backend target for `/api` and `/ws` dev/preview proxy |
| `RUN_LIVE_TESTS` | unset | Backend Vitest | Set to `1` to enable live upstream market tests |
| `PLAYWRIGHT_EXECUTABLE_PATH` | `/usr/bin/chromium` | Playwright E2E | Browser binary path for headless Chromium |

---

## Supported Timeframes & Initial Symbols

- **Default Watchlist**: `BTCUSDT` (Binance), `GOLD` (`GC=F`), `USOIL` (`CL=F`), `SP500` (`^GSPC`)
- **Timeframes**: `15m`, `1h`, `4h`, `1D`, `1W`, `2W`, `1M` (with up to `3,000` initial bars loaded to match `ML RSI` `maxData`)
- **Deterministic Aggregation**:
  - `4h` on traditional assets aggregates `1h` bars aligned to 4-hour UTC boundaries.
  - `2W` on both Binance and Yahoo aggregates `1W` bars aligned to 2-week UTC Monday epochs.

---

## Writing Custom TypeScript Indicators

Open the **Scripts** modal directly inside Aries (or add a built-in `IndicatorPlugin` in `shared/src/quant/indicators/`) and implement `compute(ctx, params)`:

```ts
export function compute(
  ctx: UserScriptContext,
  params: Record<string, number | boolean | string>
) {
  const fastLen = Number(params.fastLen ?? 9);
  const slowLen = Number(params.slowLen ?? 21);

  const fast = ema(ctx.close, fastLen);
  const slow = ema(ctx.close, slowLen);

  return {
    pane: 'overlay' as const,
    plots: [
      {
        id: 'fast',
        title: `EMA ${fastLen}`,
        style: 'line' as const,
        color: '#2962FF',
        lineWidth: 2,
        data: ctx.toChartPoints(fast),
      },
      {
        id: 'slow',
        title: `EMA ${slowLen}`,
        style: 'line' as const,
        color: '#FF9800',
        lineWidth: 2,
        data: ctx.toChartPoints(slow),
      },
    ],
    signals: {
      bullCross: crossover(fast, slow),
      bearCross: crossunder(fast, slow),
    },
  };
}
```

Available injected helpers in the sandbox include `sma`, `ema`, `wma`, `rma`, `hma`, `dema`, `tema`, `t3`, `alma`, `linreg`, `rsi`, `tr`, `dirmov`, `adx`, `ao`, `highest`, `lowest`, `pivothigh`, `pivotlow`, `crossover`, `crossunder`, `valuewhen`, `barssince`, `fixnan`, `change`, `shift`, `shiftBool`, `isNa`, `nz`, `heikinAshi`, and `toChartValues`.

---

## Documentation

- [Technical Specification (`docs/SPEC.md`)](docs/SPEC.md)
- [Original Pine Script Sources (`docs/pinescript_sources/`)](docs/pinescript_sources/README.md)
- [Español (`README.es.md`)](README.es.md)

<div align="center">
  <img src="../frontend/public/favicon.svg" alt="CandleTracker Logo" width="72" height="72" />
  <h1>CandleTracker — User Manual</h1>
  <p>
    <strong>Complete guide to charting, indicators, persistent drawings, alerts, custom TypeScript scripts, strategy bots, and cross-platform deployment.</strong>
  </p>
  <p>
    <a href="USER_MANUAL.md"><strong>🇺🇸 English</strong></a> &nbsp;·&nbsp; <a href="USER_MANUAL.es.md">🇪🇸 Español</a> &nbsp;·&nbsp; <a href="../README.md">← Back to README</a>
  </p>
</div>

---

## Table of Contents

1. [Installation & Platforms](#1-installation--platforms)
2. [Workspace Overview & Navigation](#2-workspace-overview--navigation)
3. [Markets, Watchlist & Live Feeds](#3-markets-watchlist--live-feeds)
4. [Charts, Scales & Multi-Pane Layout](#4-charts-scales--multi-pane-layout)
5. [Built-In Indicators (12 Base Indicators)](#5-built-in-indicators-12-base-indicators)
6. [Persistent Drawing Tools & Undo/Redo](#6-persistent-drawing-tools--undoredo)
7. [Alerts Center & Webhooks](#7-alerts-center--webhooks)
8. [TypeScript Script Studio](#8-typescript-script-studio)
9. [Strategy Bots, Backtester & H1/H2 Optimizer](#9-strategy-bots-backtester--h1h2-optimizer)
10. [Command Palette & Keyboard Shortcuts](#10-command-palette--keyboard-shortcuts)
11. [Local-First Storage, JSON Backup & Private Extensions](#11-local-first-storage-json-backup--private-extensions)
12. [Troubleshooting & Security](#12-troubleshooting--security)

---

## 1. Installation & Platforms

CandleTracker is designed as a **local-first** financial terminal with zero cloud lock-in and zero API keys required for market data.

### Desktop App (Windows, Linux & macOS)

Download the pre-built self-contained installers from **[GitHub Releases](https://github.com/cl4sic/CandleTracker-trading-app/releases/latest)**. Each installer bundles Electron, the Fastify market proxy, and `node:sqlite` out of the box:

| Operating System | Available Formats | Local Data Folder (`userData`) |
| :--- | :--- | :--- |
| **Windows (`x64`)** | `.exe` NSIS Installer & Portable `.exe` | `%APPDATA%\CandleTracker` |
| **Linux (`x64`)** | `.AppImage` & `.deb` | `~/.config/CandleTracker` |
| **macOS (`arm64` / `x64`)** | `.dmg` & `.zip` | `~/Library/Application Support/CandleTracker` |

> [!TIP]
> You can open your local data directory at any time inside the Desktop app via **`File → Open User Data Folder`**, and open this manual offline via **`Help → User Manual (EN / ES)`** or pressing **`F1`** / **`?`**.

### Self-Hosted Web & Mobile PWA

> [!NOTE]
> GitHub Releases publishes **Desktop installers only** (no native `.apk` or `.ipa` mobile packages). To use CandleTracker on a smartphone or tablet, run the self-hosted web build and open it in your mobile browser.

```bash
pnpm install
pnpm run build
CANDLETRACKER_FRONTEND_DIST=./frontend/dist node backend/dist/server.js
```

Open `http://<your-host>:3001` from any desktop or mobile browser. When served over **HTTPS** (or `http://localhost`), your browser lets you **Install App / Add to Home Screen** with PWA offline shell caching.

---

## 2. Workspace Overview & Navigation

<p align="center">
  <img src="screenshots/desktop-chart.jpg" alt="CandleTracker Desktop Workspace" width="100%" />
</p>

1. **Top Header Bar**:
   - **Ticker Search Button** (`/`) — switch markets or pin symbols to your Watchlist.
   - **Timeframes** (`15m`, `1h`, `4h`, `1D`, `1W`, `2W`, `1M`) — click or press keys `1`–`7`.
   - **Series Mode** — switch between **Candles**, **Heikin Ashi**, and **Line**.
   - **Scale Controls** — **Normal / Log** (`L`) and vertical **Auto** (`A`).
   - **Live Feed Status Badge** (`LIVE` / `POLL` / `SYNC` / `OFFLINE`) — displays active stream state; click it anytime to force a candle reload and stream reconnect.
   - **Workspaces & Modals** — **Bots**, **Indicators**, **Scripts**, **Alerts**, **Command Palette (`Ctrl+K`)**, **User Manual (`?`)**, **Language (`EN` / `ES`)**, **Export / Import JSON**, and **Watchlist toggle**.
   - **Live Price in Window Title** — the desktop window or browser tab displays `<SYMBOL> <PRICE> (<TIMEFRAME>) · CandleTracker` in real time.
2. **Left Drawing Toolbar** *(Desktop)* / **Bottom Drawings Drawer** *(Mobile)* — persistent `ISeriesPrimitive` drawing tools, OHLC Magnet (`M`), global visibility eye, Undo/Redo, and clear controls.
3. **Center Multi-Pane Chart** — TradingView `lightweight-charts` v5 canvas with live hover legends, pane maximize/restore, and contextual floating drawing style bar.
4. **Right Watchlist Sidebar** *(Desktop)* / **Watchlist Drawer** *(Mobile)* — live price and daily `%` change across your favorite tickers.

---

## 3. Markets, Watchlist & Live Feeds

CandleTracker aggregates public market data automatically with **no API keys required**:

| Market Type | Provider | Example Symbols | Live Update Mechanism |
| :--- | :--- | :--- | :--- |
| **Crypto Spot** | Binance REST + WebSocket | `BTCUSDT`, `ETHUSDT`, `SOLUSDT` | Direct `@kline` WebSocket with mirror failover, exponential backoff & gap backfill |
| **Commodities, Indices, ETFs & Stocks** | Yahoo Finance Proxy (Fastify) | `GOLD` (`GC=F`), `USOIL` (`CL=F`), `SP500` (`^GSPC`), `QQQ`, `NVDA` | Backend WebSocket relay + TTL cache + timeframe period coalescing (zero duplicate trailing candles) |

### Searching & Managing Your Watchlist

1. Click the ticker button in the top-left header or press **`/`**.
2. Type any symbol, company name, or alias (e.g., `BTC`, `GOLD`, `USOIL`, `SP500`, `NASDAQ`, `NVDA`, `ETHUSDT`).
3. Use **`↑` / `↓`** and **`Enter`** to open the chart immediately, or click **`+ Watchlist`** to pin it to your Watchlist.
4. Click the trash icon on any Watchlist item to remove it (at least one item remains pinned).

### Feed Status Indicator

- **`LIVE`** *(green)* — Real-time WebSocket stream connected.
- **`POLL`** *(blue)* — Automatic REST polling fallback active.
- **`SYNC`** *(amber)* — Connecting or reconnecting to upstream feed.
- **`OFFLINE`** *(red)* — Network offline; drawings and workspace remain accessible locally. Click the badge (or **Retry** on the chart overlay) once back online.

---

## 4. Charts, Scales & Multi-Pane Layout

### Series Modes
- **Candles**: Standard OHLC candlesticks colored bullish (`#009688`) and bearish (`#F44336`).
- **Heikin Ashi**: Smoothed trend candles calculated deterministically from OHLC data.
- **Line**: Clean close-price line for macro trend clarity.

### Isolated Normal / Logarithmic Scale
- Click **`Normal` / `Log`** (or press **`L`**) to toggle Logarithmic pricing.
- Logarithmic scaling is **strictly isolated to Price Pane `0`** so oscillator sub-panes (RSI, AO, MACD, ADX, etc.) remain linear and undistorted.

### Free Zoom vs. Auto-Scale
- **Auto** (`A`) is **OFF by default**, enabling free TradingView-style vertical dragging and zooming on the price axis.
- Enable **Auto** if you prefer the chart to continuously auto-fit visible candles vertically.
- Double-click the price axis or click **Fit View** inside the legend to recenter anytime.

### Pane Management & Dual-Axis Overlap
- **Maximize Any Pane**: Double-click on the price chart or any indicator pane (or click its expand icon) to expand it full height; double-click again or press **`Esc`** to restore.
- **Reorder Panes**: Use the **`↑` / `↓`** arrows on any pane legend or inside the Indicators modal.
- **Overlap Indicators (Dual Axes)**: Click the layers icon on any sub-pane legend (or select a host pane inside **Indicators**) to merge two oscillators into the same panel with independent **Left** and **Right** Y-axes. Click the **`Left` / `Right`** badge to flip axes anytime, or **`Split`** to move it back to its own pane.

---

## 5. Built-In Indicators (12 Base Indicators)

Open **Indicators** from the top bar (or search any indicator directly in **`Ctrl+K`**). Use the built-in search box at the top of the Indicators modal to filter instantly.

| Indicator | Pane | Description & Key Parameters |
| :--- | :--- | :--- |
| **`AO_Norm+ADX`** | Subpanel | Awesome Oscillator normalized to `±75` using prior lookback max (`max_ao_raw[1]`), overlaid with visually scaled ADX (`Visual ADX Multiplier`) while displaying the exact **Real ADX** in the legend. Includes 4 alert/bot signals (`changeToGreen`, `changeToRed`, `ao_crossUp`, `ao_crossDown`). |
| **`SMA`** | Overlay | Simple Moving Average (`Length`, `Source`, `Color`). |
| **`EMA`** | Overlay | Exponential Moving Average (`Length`, `Source`, `Color`). |
| **`Bollinger Bands`** | Overlay | Moving average basis with upper and lower standard deviation bands (`Length`, `StdDev Multiplier`, `Source`). |
| **`VWAP`** | Overlay | Volume-Weighted Average Price anchored cleanly over market sessions. |
| **`RSI`** | Subpanel | Wilder Relative Strength Index (`Length`, `Source`, `Overbought`, `Oversold`, `Color`). |
| **`MACD`** | Subpanel | Moving Average Convergence Divergence (`Fast`, `Slow`, `Signal` + colored histogram). |
| **`Stochastic`** | Subpanel | `%K` and `%D` stochastic oscillator with configurable smoothing and upper/lower levels. |
| **`AO`** | Subpanel | Standard Bill Williams Awesome Oscillator (`SMA 5 − SMA 34` of `HL2`). |
| **`ADX`** | Subpanel | Average Directional Index for measuring trend strength (`ADX Smoothing`, `DI Length`). |
| **`ATR`** | Subpanel | Average True Range volatility readout (`Length`). |
| **`Volume`** | Subpanel | Color-coded bar volume histogram. |

> [!TIP]
> Click the gear icon on any active indicator legend to customize parameters in real time, set a **Custom Display Name** (e.g., `EMA 200 Macro`), or click **Reset to defaults**.

---

## 6. Persistent Drawing Tools & Undo/Redo

Every drawing is rendered via Lightweight Charts v5 `ISeriesPrimitive` with accurate cross-timeframe and Logarithmic geometry, saved per symbol in `IndexedDB` + `SQLite`.

| Tool | Placement | Key Capabilities |
| :--- | :--- | :--- |
| **Pointer / Crosshair** | Default mode | Inspect OHLC values, select drawings, drag anchors or whole shapes |
| **Trendline** | 2 clicks (start → end) | Diagonal support/resistance preserving exact slope across Log/Normal scales |
| **Horizontal Line** | 1 click at target price | Infinite horizontal price level with price axis tag |
| **Vertical Line** | 1 click at timestamp | Infinite vertical event/date marker |
| **Parallel Channel** | 3 clicks (base + offset) | Parallel trend channel with shaded interior |
| **Long Position (TP / SL)** | Click entry, adjust TP & SL | Live Stop Loss, Take Profit, `%` distance & Risk/Reward (`R:R`) calculation |
| **Short Position (TP / SL)** | Click entry, adjust TP & SL | Short Risk/Reward box with live TP/SL handles |
| **Brush / Freehand** | Click and drag | Freehand path sketching anchored to chart coordinates |
| **Measure Ruler** | 2 clicks (start → end) | Displays price delta, `%` change, bar count, and elapsed duration |
| **Text / Note** | 1 click → type inline | Persistent text annotation anchored to exact time and price |

### Precision Controls & Editing
- **OHLC Magnet (`M`)**: Automatically snaps clicks and dragged anchor points to the nearest candle's Open, High, Low, or Close.
- **Floating Style Bar**: Click any drawing to change color (presets or custom color picker), line width (`1px`–`4px`), line style (`Solid`, `Dashed`, `Dotted`), edit text, **Duplicate (`Ctrl+D`)**, **Lock/Unlock**, or **Delete (`Del`)**.
- **Visibility Toggle**: Hide or reveal all drawings temporarily with the Eye icon without deleting anything.
- **50-Step Undo / Redo**: Press **`Ctrl+Z`** / **`Ctrl+Shift+Z`** (or **`Ctrl+Y`**) to undo/redo drawing edits per symbol — every undo/redo step stays synced with SQLite.

---

## 7. Alerts Center & Webhooks

Open **Alerts** from the top bar (or mobile bottom bar) to configure automated market alerts:

1. **Choose Asset & Timeframe**: Defaults to your active chart symbol and timeframe.
2. **Choose Condition**:
   - **Price crosses above level** / **Price crosses below level**
   - **`AO_Norm+ADX` signals**: Change to Green, Change to Red, Cross Zero Up, Cross Zero Down
   - **Custom Indicator / Script**: Trigger on boolean signal keys exported by your own TypeScript scripts.
3. **Optional Webhook**: Paste a **Discord** or **Telegram** webhook URL to receive external notifications for any alert condition.
4. **Sound & History**: Toggle the Web Audio chime (`Sound ON` / `Muted`), pause or delete individual rules, and review or acknowledge triggered events in **Trigger History**.

> Alerts evaluate live inside the open chart AND continuously in the background via the Fastify `AlertEngine` while CandleTracker Desktop (or your self-hosted server) is running.

---

## 8. TypeScript Script Studio

<p align="center">
  <img src="screenshots/desktop-scripts-editor.png" alt="CandleTracker TypeScript Script Editor" width="85%" />
</p>

Open **Scripts** to author, validate, benchmark, and save custom TypeScript indicators compiled live with **Sucrase** and executed inside a dedicated **Web Worker**.

### Required Function Signature

Every script exports a `compute(ctx, params)` function:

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
    pane: 'overlay' as const, // or 'separate'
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
      long: crossover(fast, slow),
      short: crossunder(fast, slow),
    },
  };
}
```

### Key Studio Features
- **Pine-Compatible TA Primitives** (`Float64Array`, `NaN`-safe): `sma`, `ema`, `wma`, `rma`, `hma`, `dema`, `tema`, `t3`, `alma`, `linreg`, `stdev`, `vwma`, `mfi`, `stoch`, `rsi`, `tr`, `dirmov`, `adx`, `ao`, `highest`, `lowest`, `pivothigh`, `pivotlow`, `crossover`, `crossunder`, `valuewhen`, `barssince`, `fixnan`, `change`, `heikinAshi`.
- **Configurable Inputs**: Add `number`, `boolean`, `color`, or `string` parameters directly above the editor — they appear automatically in the live Indicator Settings modal.
- **Advanced Outputs**: Supports `markers`, `divergences`, `candleColors`, `forceOverlay: true` (plot overlay lines onto Price Pane `0` from a subpanel script), and Pine-style HUD `table` readouts.
- **Validation Console**: Click **Validate & Test** to compile, run against your current chart candles, inspect errors with line numbers, and see execution time in milliseconds before clicking **Save & Apply to chart**.

---

## 9. Strategy Bots, Backtester & H1/H2 Optimizer

Switch to **Bots** from the top bar (or press **`B`**) to build, backtest, optimize, and automate trading strategies.

### 1. Strategy Builder
- **Asset & Timeframe**: Pick any symbol from your Watchlist and timeframe (`15m`–`1M`).
- **Signal Source**: Select any built-in indicator (e.g., `AO_Norm+ADX`) or custom TypeScript script and map its boolean **Long Entry**, **Short Entry**, and optional **Long/Short Exit** signal keys.
- **Multi-Timeframe (MTF) & Confluence Filters**:
  - **Higher-Timeframe (HTF) Filter**: Filter entries against `4h`, `1D`, or `1W` strictly using **closed HTF bars** (zero lookahead). Choose **Aligned** (HTF must actively agree) or **Not Opposite** (blocks trades only if HTF signals the opposite direction).
  - **Confluence Gates**: Optional **SMA Trend**, **ADX Rising**, **AO Direction**, and **BBWP Volatility Expansion** filters.

### 2. Risk & Position Sizing
- **Take Profit & Stop Loss**: Set fixed TP/SL percentages (or set `TP = 0` for pure **Runner** mode closed by signals/stops).
- **TP/SL Basis**: Switch between **`% of Price`** and **`% of ROE (with leverage)`** — the UI automatically displays the live equivalence when leverage > `1x`.
- **Advanced Trade Management**:
  - **Break-Even SL**: Automatically moves Stop Loss to entry once price reaches your trigger threshold.
  - **Partial TP + Auto-BE Runner**: Closes a percentage of the position at an intermediate target and lets the remainder run risk-free.
  - **Trailing Stop**, **Leverage**, **Maker/Taker Fees**, **Slippage**, and **Max Concurrent Positions** (single position or parallel overlapping trades).

### 3. Zero-Lookahead Backtester & Chart Overlay
- Select a quick window (`7d`, `30d`, `90d`, `180d`, `1Y`, `All`) or custom start/end dates and click **Run Backtest**.
- Inspect **Net Profit**, **Total Return %**, **Win Rate**, **Profit Factor**, **Max Drawdown**, **Buy & Hold Comparison**, the interactive **Equity & Drawdown Curve**, and the filterable **Trades Log**.
- Click **View on Chart** (or click any individual trade row) to plot every trade entry/exit directly on the live chart with a convenient top-right overlay pill to jump back to Bots.

### 4. Combinatorial H1/H2 Optimizer
- Click **Optimize / Compare** to run a deterministic combinatorial grid search inside the Web Worker (no AI/LLM guesswork).
- History is split into **H1 (In-Sample)** and **H2 (Out-of-Sample)** halves so you can identify parameter sets that remain profitable across both regimes instead of overfitting past noise. Click **Apply** on any ranked candidate to load and re-simulate it immediately.

### 5. Live Execution Actions
- **Paper Trading**: Log simulated fills locally with zero capital risk.
- **In-App Alerts**: Fire desktop/web toast notifications and chimes on every new confirmed bar signal.
- **JSON Webhooks**: Send structured payloads to Discord, Telegram, 3Commas, or custom endpoints using built-in presets and a **Test Webhook** button.
- **Binance API Execution (Optional)**: Execute Spot or USD-M Futures orders with **Testnet** support. API credentials are stored locally in your machine's SQLite database and never transmitted anywhere except Binance's official endpoints.

> [!CAUTION]
> Always validate strategies with Backtesting, H1/H2 Out-of-Sample Optimization, Paper Trading, and Binance Testnet before enabling live capital execution.

---

## 10. Command Palette & Keyboard Shortcuts

Press **`Ctrl+K`** (Windows/Linux) or **`⌘+K`** (macOS) from anywhere to open the **Command Palette** and search symbols, timeframes, chart modes, drawing tools, indicators, modals, language switching, and backups without lifting your hands from the keyboard.

| Shortcut | Action |
| :--- | :--- |
| **`Ctrl+K`** / **`⌘+K`** | Open / close Command Palette |
| **`/`** | Open Symbol Search modal |
| **`1`** – **`7`** | Switch timeframe (`1=15m`, `2=1h`, `3=4h`, `4=1D`, `5=1W`, `6=2W`, `7=1M`) |
| **`L`** | Toggle Normal / Logarithmic price scale (Pane 0) |
| **`A`** | Toggle vertical Auto-Scale |
| **`F`** | Toggle Fullscreen Chart mode |
| **Double-Click Pane** | Maximize or restore price chart / indicator subpanel |
| **`M`** | Toggle OHLC Magnet snap |
| **`Ctrl+Z`** / **`⌘+Z`** | Undo last drawing action |
| **`Ctrl+Shift+Z`** / **`Ctrl+Y`** | Redo drawing action |
| **`Ctrl+D`** / **`⌘+D`** | Duplicate selected drawing |
| **`Delete`** / **`Backspace`** | Delete selected drawing |
| **`B`** | Toggle Chart ↔ Bots & Backtester workspace |
| **`?`** / **`F1`** | Open User Manual & Keyboard Shortcuts |
| **`Esc`** | Close active modal/palette, exit fullscreen, or cancel active drawing tool |

---

## 11. Local-First Storage, JSON Backup & Private Extensions

### Automatic Local-First Sync
All drawings, watchlists, preferences, active indicators, alerts, and custom scripts are persisted immediately in browser `IndexedDB` and synchronized bidirectionally with `node:sqlite` using deterministic **Last-Write-Wins (LWW)** timestamps.

### Portable JSON Backup
- **Export**: Click the **Download** icon in the top header (or **`File → Export Workspace JSON…`** in Desktop) to save a complete `.json` snapshot.
- **Import**: Click the **Upload** icon (or **`File → Import Workspace JSON…`**) to restore your workspace on any device or browser.

### Private Local Scripts & Bots
Public builds include only the 12 base indicators. You can load private scripts or bots locally without ever tracking them in Git:
- **Desktop App**: Open **`File → Open User Data Folder`** and place `personal-scripts.json` or `personal-bots.json` there (or create them directly via the in-app **Scripts** and **Bots** editors).
- **Local Development**: Place them in `./personal/scripts.json` and `./personal/bots.json` (automatically ignored by `.gitignore`).

---

## 12. Troubleshooting & Security

### Windows SmartScreen ("Windows protected your PC")
Unsigned community builds trigger a blue SmartScreen prompt on Windows because the executable is not signed with a Microsoft-trusted Certificate Authority.
1. Verify the file checksum against **`SHA256SUMS.txt`** from the GitHub Release (`certutil -hashfile <file.exe> SHA256`).
2. Click **More info → Run anyway**.

### macOS Gatekeeper ("App is damaged / cannot be verified")
On unsigned community builds, remove the quarantine attribute after verifying `SHA256SUMS.txt` (`shasum -a 256 <file>`):
```bash
xattr -cr /Applications/CandleTracker.app
```
Or right-click `CandleTracker.app` → **Open**.

### Feed Disconnected / Chart Failed to Load
- Check the **Live Feed Status Badge** in the top header. Click it (or click **Retry** on the error overlay) to immediately re-fetch candles and reconnect the stream.
- If a Binance WebSocket mirror is restricted on your network, CandleTracker automatically rotates mirrors and falls back to the embedded backend relay/polling stream.

### Mobile PWA Installation
- Installing to the Home Screen requires serving the self-hosted build over **HTTPS** (or `http://localhost`). Over plain HTTP on a LAN IP, the responsive mobile web UI still works normally inside the browser.

### Unexpected Rendering Error
- CandleTracker wraps the entire UI in an automatic **ErrorBoundary** (and Electron watches for renderer crashes). If an unexpected error occurs, click **Reload terminal** — your drawings, scripts, alerts, and bots remain safely persisted in local SQLite & IndexedDB.

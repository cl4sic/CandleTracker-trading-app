<div align="center">
  <img src="frontend/public/favicon.svg" alt="CandleTracker Logo" width="88" height="88" />
  <h1>CandleTracker — Market &amp; Quant Terminal</h1>
  <p>
    <strong>High-performance multi-market financial charting terminal, unlimited persistent drawings, quantitative Pine Script &rarr; TypeScript studio, and strategy bots with backtesting (Desktop App + Self-Hosted Web PWA).</strong>
  </p>
  <p>
    <a href="https://cl4sic.github.io/CandleTracker-trading-app/"><strong>🌐 Official Website</strong></a> &nbsp;·&nbsp; <a href="README.md"><strong>🇺🇸 English</strong></a> &nbsp;·&nbsp; <a href="README.es.md">🇪🇸 Español</a> &nbsp;·&nbsp; <a href="docs/USER_MANUAL.md"><strong>📘 User Manual (EN)</strong></a> &nbsp;·&nbsp; <a href="docs/USER_MANUAL.es.md">📘 Manual de Usuario (ES)</a>
  </p>
  <p>
    <a href="https://github.com/cl4sic/CandleTracker-trading-app/actions/workflows/ci.yml">
      <img src="https://github.com/cl4sic/CandleTracker-trading-app/actions/workflows/ci.yml/badge.svg" alt="CI Status" />
    </a>
    <a href="https://github.com/cl4sic/CandleTracker-trading-app/releases/latest">
      <img src="https://img.shields.io/github/v/release/cl4sic/CandleTracker-trading-app?display_name=tag&color=2962FF&style=flat-square" alt="Latest Release" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-AGPL--3.0-26A69A?style=flat-square" alt="AGPL-3.0 License" />
    </a>
    <img src="https://img.shields.io/badge/Desktop_Releases-Windows%20%7C%20Linux%20%7C%20macOS-26A69A?style=flat-square" alt="Desktop Releases" />
    <img src="https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron" />
    <img src="https://img.shields.io/badge/Lightweight_Charts-v5-2962FF?style=flat-square" alt="Lightweight Charts v5" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify&logoColor=white" alt="Fastify 5" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22_(node:sqlite)-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 22" />
  </p>
</div>

---

## Overview & Screenshots

**CandleTracker** combines a sleek TradingView-inspired dark workspace with a self-contained **Electron** desktop app (Windows, Linux, macOS) and a **self-hosted web UI / responsive PWA** for desktop or mobile browsers, real-time **Binance** & **Yahoo Finance** feeds (no API keys required), local-first **`IndexedDB` + `node:sqlite`** sync, unlimited persistent chart drawings with **Undo/Redo**, a **Web Worker** TypeScript indicator studio, and a **Bots & Zero-Lookahead Backtesting / Optimizer** workbench.

<p align="center">
  <img src="docs/screenshots/desktop-chart.png" alt="CandleTracker Desktop Chart Workspace" width="100%" />
</p>

<p align="center">
  <img src="docs/screenshots/desktop-bots-backtest.png" alt="CandleTracker Strategy Backtest Performance" width="100%" />
</p>

<table>
  <tr>
    <td width="64%">
      <img src="docs/screenshots/desktop-scripts-editor.png" alt="In-App TypeScript Indicator Editor" width="100%" />
      <p align="center"><sub><strong>In-App TypeScript Indicator Editor</strong> — live Sucrase compilation, validation &amp; multi-plot execution</sub></p>
    </td>
    <td width="36%">
      <img src="docs/screenshots/mobile-pwa.png" alt="CandleTracker Mobile Web PWA Layout" width="100%" />
      <p align="center"><sub><strong>Responsive Mobile Web / PWA View (390×844)</strong> — touch-first browser layout via self-hosted instance (no native mobile binary)</sub></p>
    </td>
  </tr>
</table>

---

## Desktop Downloads (GitHub Releases)

> [!NOTE]
> **Desktop installers only:** GitHub Releases ships native builds exclusively for **Windows**, **Linux**, and **macOS**. There are **no native mobile releases** (`.apk` / `.ipa`). To use CandleTracker on a phone or tablet, run it as a [self-hosted web app / PWA](#self-hosted-web--mobile-pwa).

Pre-built self-contained desktop installers are compiled and published automatically via GitHub Actions on every tagged release:

👉 **[Download the latest release from GitHub Releases](https://github.com/cl4sic/CandleTracker-trading-app/releases/latest)**

| Desktop Platform | Formats | Local `userData` Path | Notes |
| :--- | :--- | :--- | :--- |
| **Windows (x64)** | `.exe` (`setup` NSIS & `portable`) | `%APPDATA%\CandleTracker` | Self-contained app with embedded Fastify backend & `node:sqlite`; installs per-user (`asInvoker`) |
| **Linux (x64)** | `.AppImage`, `.deb` | `~/.config/CandleTracker` | Portable AppImage or Debian/Ubuntu package (no SmartScreen/Gatekeeper prompt) |
| **macOS (Apple Silicon & Intel)** | `.dmg`, `.zip` (`arm64` / `x64`) | `~/Library/Application Support/CandleTracker` | Unsigned unless Apple Developer secrets are configured; see [First-Run Warnings & Code Signing](#first-run-security-warnings--code-signing) |

Every release also attaches **`SHA256SUMS.txt`** so you can verify installer integrity before running (`sha256sum -c SHA256SUMS.txt` on Linux/macOS or `certutil -hashfile <installer.exe> SHA256` on Windows).

### First-Run Security Warnings & Code Signing Policy

> **Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).** See our full **[Code Signing Policy (`CODE_SIGNING_POLICY.md`)](CODE_SIGNING_POLICY.md)** and **[Security Policy (`SECURITY.md`)](SECURITY.md)**.

- **Windows SmartScreen ("Windows protected your PC")**: On unsigned community builds (prior to signing secrets being enabled), Windows displays a blue SmartScreen prompt. Verify the file hash against `SHA256SUMS.txt` and click **More info → Run anyway**.
- **macOS Gatekeeper**: On unsigned builds, if macOS blocks the first launch, run `xattr -cr /Applications/CandleTracker.app` (or right-click → **Open**).
- **Automated Signed Releases in CI**: `.github/workflows/release.yml` automatically detects signing secrets and publishes signed releases with zero code changes:
  - **Windows (SignPath Foundation — Free for Open Source)**: set `SIGNPATH_API_TOKEN` and `SIGNPATH_ORGANIZATION_ID` (plus optional variables `SIGNPATH_PROJECT_SLUG`, `SIGNPATH_SIGNING_POLICY_SLUG`, `SIGNPATH_ARTIFACT_CONFIGURATION_SLUG`). See [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md#5-maintainer-setup-guide-enabling-signpath-in-github-actions).
  - **Windows (Azure Trusted Signing)**: set `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_ENDPOINT`, `AZURE_CODE_SIGNING_ACCOUNT_NAME`, `AZURE_CERTIFICATE_PROFILE_NAME`, and `AZURE_PUBLISHER_NAME`.
  - **Windows (PFX/P12 certificate)**: set `WIN_CSC_LINK` (base64 `.pfx`/`.p12`) and `WIN_CSC_KEY_PASSWORD`.
  - **macOS (Apple Developer ID + Notarization)**: set `CSC_LINK` (base64 `.p12`), `CSC_KEY_PASSWORD`, plus either `APPLE_API_KEY` / `APPLE_API_KEY_ID` / `APPLE_API_ISSUER` or `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` / `APPLE_TEAM_ID`.

> [!IMPORTANT]
> CandleTracker **does not** include Android (`.apk`) or iOS (`.ipa`) releases in GitHub Releases — mobile access is provided exclusively by opening the self-hosted web/PWA interface in your mobile browser.

---

## Key Features

- **Real-Time Multi-Market Data (Zero API Keys Required)**
  - **Crypto (`BTCUSDT` & Binance Spot pairs)**: Backward-paginated REST history (up to `3,000` candles) + live `@kline` WebSocket streaming with exponential-backoff reconnect and gap backfill.
  - **Traditional Markets (`GOLD`, `USOIL`, `SP500`, Stocks & Indices)**: Fastify proxy to Yahoo Finance (`GC=F`, `CL=F`, `^GSPC`, etc.) with TTL caching, in-flight request deduplication, timeframe period coalescing (no duplicate trailing live bars), and deterministic UTC aggregation (`1h → 4h`, `1W → 2W`) without synthetic weekend bars.
  - **Dynamic Ticker Search & Watchlist**: Instant search across Binance & Yahoo symbols with live quote updates.
- **Lightweight Charts v5 Multi-Pane Engine**
  - **Candlesticks**, **Heikin Ashi**, and **Line** series modes, plus zero-anchored baseline area plots for separate oscillator panes.
  - **Isolated Normal / Logarithmic Scale** (`PriceScaleMode.Logarithmic` strictly scoped to Price Pane `0` so oscillator panes stay linear), free zoom by default (`Auto` toggle optional), and **double-click fullscreen** on any pane.
  - **Multi-Indicator Pane Merging**: Overlap indicators onto the same pane with independent **Left / Right Y-axes** and live display-title renaming.
- **Unlimited Persistent Drawings (`ISeriesPrimitive`) + Full Undo/Redo**
  - Tools: **Trendline**, **Horizontal Line**, **Vertical Line**, **Parallel Channel**, **Long Position & Short Position (Risk/Reward)**, **Brush / Freehand**, **Measurement Ruler** (price delta, `%`, bars, duration), and **In-Place Text Annotations**.
  - **Cross-timeframe & Log-scale accurate geometry**, **OHLC Magnet snap**, color/width/line-style customization, lock/unlock, **Duplicate (`Ctrl+D`)**, and per-symbol **50-step Undo/Redo (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`)** synced to SQLite.
- **Quantitative Engine & Custom TypeScript Script Studio**
  - Pure `Float64Array` / `NaN`-safe Pine-compatible primitives (`sma`, `ema`, `wma`, `rma`, `hma`, `dema`, `tema`, `t3`, `alma`, `linreg`, `stdev`, `vwma`, `mfi`, `stoch`, `rsi`, `tr`, `dirmov`, `adx`, `ao`, `highest`, `lowest`, `pivothigh`, `pivotlow`, `crossover`, `crossunder`, `valuewhen`, `barssince`, `fixnan`, `change`, `heikinAshi`).
  - **Included Base Indicators**: `AO_Norm+ADX` (75% normalized AO + Visual/Real ADX), `SMA`, `EMA`, `Bollinger Bands`, `VWAP`, `RSI`, `MACD`, `Stochastic`, `AO`, `ADX`, `ATR`, and `Volume`.
  - **TypeScript Script Editor**: Write, benchmark, save, and alert on custom indicators executed in a dedicated **Web Worker**.
- **Strategy Bots, Zero-Lookahead Backtester & Multi-Regime Optimizer**
  - **Visual Strategy Builder**: Build automated strategies from built-in or custom script signals with Stop Loss, Take Profit (or pure Runner mode), **Break-Even SL**, **Partial TP + Auto-BE Runner**, trailing stops, leverage, fees/slippage, **Multi-Timeframe (MTF) Top-Down filters** (`4h`/`1D`/`1W` with zero lookahead), and confluence filters (`SMA`, `ADX ↑`, `AO`, `BBWP`).
  - **Backtest Lab & Chart Overlays**: Equity curve, Max Drawdown, Profit Factor, Sharpe/Win-Rate metrics, trade log, and interactive trade markers directly on the chart.
  - **Combinatorial H1/H2 Optimizer**: Out-of-sample split grid search executed in a Web Worker to avoid curve-fitting.
  - **Live Actions**: In-app/desktop notifications, Discord/Telegram webhooks, and optional Binance API order execution.
- **Alerts, Command Palette, Offline Manual (`EN` / `ES`) & Local-First Storage**
  - **Command Palette (`Ctrl+K`) & TradingView Shortcuts**: Jump instantaneously to symbols, timeframes (`1`–`7`), scale toggles (`L` / `A`), drawing tools, OHLC Magnet (`M`), indicators, Bots (`B`), and Help (`?`).
  - **Live Feed Status & Window Price Title**: Real-time `LIVE` / `POLL` / `SYNC` / `OFFLINE` status pill with one-click reconnect and live price in the window/tab title.
  - **Built-In Offline User Manual**: Complete bilingual guide & keyboard shortcuts cheatsheet accessible anytime via `?` or Desktop **`Help → User Manual (EN / ES)`**.
  - Real-time frontend + background backend alert evaluator with desktop/in-app toasts, Web Audio chime, and optional Discord/Telegram webhooks across all alert types.
  - Instant `EN / ES` language switcher (English by default) and bidirectional Last-Write-Wins sync between browser `IndexedDB` and backend `node:sqlite`, plus full **JSON Export / Import**.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Desktop Shell** | Electron 45 (Node 24 built-in `node:sqlite`), `electron-builder`, `esbuild` |
| **Frontend & UI** | React 19, TypeScript 5.8, Vite 7, Tailwind CSS v4, Lucide Icons, PWA (`manifest.json` + Service Worker) |
| **Charting Engine** | TradingView `lightweight-charts` v5 + custom `ISeriesPrimitive` plugins (`DrawingsPrimitive`, `DivergencePrimitive`) |
| **Quant Runtime** | Dedicated Web Worker + Sucrase in-browser TS sandbox + typed `Float64Array` primitives |
| **Backend & Storage** | Fastify 5, `@fastify/static`, `@fastify/websocket`, `@fastify/cors`, `node:sqlite` |
| **Testing & CI** | Vitest (unit/integration), Playwright (Desktop `1440×900` & Mobile `390×844` E2E), GitHub Actions |

---

## Private Local Indicators & Bots (`personal/` & OS `userData`)

Public builds and git commits contain **only** the base indicator suite. If you want personal/proprietary TypeScript indicators or strategy bots loaded automatically without ever tracking them in Git:

- **In Local Development**: place your scripts in `./personal/scripts.json` and personal bots in `./personal/bots.json` (gitignored by `.gitignore`).
- **In Packaged Desktop App**: open **`File → Open User Data Folder`** from the menu bar and place `personal-scripts.json` / `personal-bots.json` inside that folder (or `data/`), or save directly inside the in-app **Scripts** / **Bots** drawers.

---

## Local Development & Packaging

### Prerequisites

- **Node.js `>= 22.0.0`** (uses built-in `node:sqlite`; CI runs on **Node 24**)
- **pnpm `>= 10.0.0`** (pinned in workspace & CI via `"packageManager": "pnpm@12.23.0"`)

### Run Locally (Web / Dev Mode)

```bash
# 1. Clone the repository
git clone https://github.com/cl4sic/CandleTracker-trading-app.git candletracker
cd candletracker

# 2. Install workspace dependencies & build @candletracker/shared
pnpm install

# 3. Start backend (port 3001) and frontend (port 5173) in parallel
pnpm run dev
```

Open **`http://localhost:5173`** in your browser.

### Self-Hosted Web & Mobile PWA

Since there are **no native mobile installers** in GitHub Releases, you can serve CandleTracker directly from Fastify so desktop and mobile browsers on your network (or behind your own HTTPS reverse proxy) can access the responsive PWA:

```bash
# Build shared, backend, and frontend static bundle
pnpm run build

# Serve backend API/WebSocket + frontend static SPA on http://0.0.0.0:3001
CANDLETRACKER_FRONTEND_DIST=./frontend/dist node backend/dist/server.js
```

> Full browser **Install App / Add to Home Screen** (PWA Service Worker caching) requires serving over **HTTPS** (or `http://localhost`). Over plain HTTP on a local LAN IP, the responsive mobile web UI runs normally in the browser without offline SW installation.

### Run & Package the Electron Desktop App

```bash
# Launch CandleTracker as a Desktop App (builds shared/backend/frontend + main.cjs)
pnpm run desktop:dev

# Package unpacked desktop directory for quick testing (output: desktop/release/*-unpacked)
pnpm run desktop:pack

# Build installers for your current OS (.AppImage/.deb on Linux, .exe on Windows, .dmg/.zip on macOS)
pnpm run desktop:dist
```

### Verification Commands

| Command | Description |
| :--- | :--- |
| `pnpm run typecheck` | Runs strict TypeScript checks across `shared`, `backend`, `frontend`, and `desktop` |
| `pnpm test` | Runs Vitest suites across `shared`, `backend`, and `frontend` |
| `pnpm run test:e2e` | Builds production bundles and runs Playwright E2E on Desktop (`1440×900`) and Mobile (`390×844`) |

### Publishing a Multi-Platform Desktop Release

Push a semantic version tag (`v*`) to trigger `.github/workflows/release.yml` across `ubuntu-latest`, `windows-latest`, and `macos-latest` (before tagging, bump `"version"` in `package.json` and `desktop/package.json` if you want installer filenames to match the tag):

```bash
git tag -a v2.1.0 -m "CandleTracker v2.1.0"
git push origin main --follow-tags
```

---

## Architecture Overview

```text
candletracker/
├── shared/                   # Domain types, OHLCV normalization, TA primitives, Sucrase script runtime & alerts
├── backend/                  # Fastify 5 API proxy (Binance + Yahoo), @fastify/static, WebSocket relay & node:sqlite store
├── frontend/                 # React 19 + Tailwind CSS v4 + Lightweight Charts v5 + Web Worker + IndexedDB sync
├── desktop/                  # Electron 45 main wrapper, embedded Fastify launcher & electron-builder config
├── e2e/                      # Playwright Desktop + Mobile end-to-end suite
└── .github/workflows/        # CI verification (ci.yml) & multi-OS GitHub Releases pipeline (release.yml)
```

## Documentation

- **[User Manual — English (`docs/USER_MANUAL.md`)](docs/USER_MANUAL.md)**
- **[Manual de Usuario — Español (`docs/USER_MANUAL.es.md`)](docs/USER_MANUAL.es.md)**
- **[Code Signing & Privacy Policy (`CODE_SIGNING_POLICY.md`)](CODE_SIGNING_POLICY.md)**
- **[Security Policy (`SECURITY.md`)](SECURITY.md)**
- **[License — GNU AGPL v3.0 (`LICENSE`)](LICENSE)**
- [Technical Specification (`docs/SPEC.md`)](docs/SPEC.md)
- [Base Pine Script Sources (`docs/pinescript_sources/`)](docs/pinescript_sources/README.md)
- [Documentación en Español (`README.es.md`)](README.es.md)

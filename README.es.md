<div align="center">
  <img src="frontend/public/favicon.svg" alt="CandleTracker Logo" width="88" height="88" />
  <h1>CandleTracker — Market &amp; Quant Terminal</h1>
  <p>
    <strong>Terminal financiera de alto rendimiento multi-mercado, dibujos persistentes ilimitados, estudio cuantitativo Pine Script &rarr; TypeScript y bots con backtesting (App Desktop + Web PWA Autoalojada).</strong>
  </p>
  <p>
    <a href="https://cl4sic.github.io/CandleTracker-trading-app/"><strong>🌐 Web Oficial</strong></a> &nbsp;·&nbsp; <a href="README.md">🇺🇸 English</a> &nbsp;·&nbsp; <a href="README.es.md"><strong>🇪🇸 Español</strong></a> &nbsp;·&nbsp; <a href="docs/USER_MANUAL.es.md"><strong>📘 Manual de Usuario (ES)</strong></a> &nbsp;·&nbsp; <a href="docs/USER_MANUAL.md">📘 User Manual (EN)</a>
  </p>
  <p>
    <a href="https://github.com/cl4sic/CandleTracker-trading-app/actions/workflows/ci.yml">
      <img src="https://github.com/cl4sic/CandleTracker-trading-app/actions/workflows/ci.yml/badge.svg" alt="CI Status" />
    </a>
    <a href="https://github.com/cl4sic/CandleTracker-trading-app/releases/latest">
      <img src="https://img.shields.io/github/v/release/cl4sic/CandleTracker-trading-app?display_name=tag&color=2962FF&style=flat-square" alt="Latest Release" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-AGPL--3.0-26A69A?style=flat-square" alt="Licencia AGPL-3.0" />
    </a>
    <img src="https://img.shields.io/badge/Releases_Desktop-Windows%20%7C%20Linux%20%7C%20macOS-26A69A?style=flat-square" alt="Releases Desktop" />
    <img src="https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron" />
    <img src="https://img.shields.io/badge/Lightweight_Charts-v5-2962FF?style=flat-square" alt="Lightweight Charts v5" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify&logoColor=white" alt="Fastify 5" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22_(node:sqlite)-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 22" />
  </p>
</div>

---

## Descripción y Capturas Reales

**CandleTracker** une una interfaz oscura estilo TradingView con una **aplicación de escritorio autocontenida en Electron** (Windows, Linux y macOS) y una **interfaz web / PWA responsiva autoalojada** para navegadores de escritorio o móvil, datos en tiempo real de **Binance** y **Yahoo Finance** (sin API keys), persistencia híbrida **`IndexedDB` + `node:sqlite`**, herramientas de dibujo persistentes con **Deshacer/Rehacer (`Ctrl+Z`)**, un motor cuantitativo TypeScript en **Web Worker** y un laboratorio de **Bots, Backtesting sin repintado y Optimizador**.

<p align="center">
  <img src="docs/screenshots/desktop-chart.png" alt="Espacio de trabajo Desktop de CandleTracker" width="100%" />
</p>

<p align="center">
  <img src="docs/screenshots/desktop-bots-backtest.png" alt="Rendimiento de Backtest de Estrategias en CandleTracker" width="100%" />
</p>

<table>
  <tr>
    <td width="64%">
      <img src="docs/screenshots/desktop-scripts-editor.png" alt="Editor integrado de scripts TypeScript" width="100%" />
      <p align="center"><sub><strong>Editor TypeScript Integrado</strong> — compilación con Sucrase en vivo, validación y múltiples series</sub></p>
    </td>
    <td width="36%">
      <img src="docs/screenshots/mobile-pwa.png" alt="Diseño Web PWA Móvil de CandleTracker" width="100%" />
      <p align="center"><sub><strong>Vista Web / PWA Móvil (390×844)</strong> — interfaz web autoalojada en navegador (sin binario nativo)</sub></p>
    </td>
  </tr>
</table>

---

## Descargas de Escritorio (GitHub Releases)

> [!NOTE]
> **Solo instaladores de escritorio:** En GitHub Releases **no hay releases ni binarios nativos para móvil** (`.apk` / `.ipa`). Los ejecutables publicados cubren exclusivamente **Windows**, **Linux** y **macOS**. Para usar CandleTracker desde el teléfono o tablet, ejecútalo como [web autoalojada / PWA](#web-autoalojada-y-pwa-móvil).

Los instaladores autocontenidos para escritorio se compilan y publican automáticamente mediante GitHub Actions con cada nuevo tag:

👉 **[Descargar la última versión en GitHub Releases](https://github.com/cl4sic/CandleTracker-trading-app/releases/latest)**

| Sistema Desktop | Formatos | Ruta local `userData` | Notas |
| :--- | :--- | :--- | :--- |
| **Windows (x64)** | `.exe` (`setup` NSIS y `portable`) | `%APPDATA%\CandleTracker` | Incluye Fastify y `node:sqlite` embebidos; instalación por usuario (`asInvoker`) |
| **Linux (x64)** | `.AppImage`, `.deb` | `~/.config/CandleTracker` | AppImage portátil o paquete Debian/Ubuntu (sin avisos SmartScreen/Gatekeeper) |
| **macOS (Apple Silicon e Intel)** | `.dmg`, `.zip` (`arm64` / `x64`) | `~/Library/Application Support/CandleTracker` | Sin firma oficial salvo que se configuren secretos Apple; ver [Avisos de Seguridad y Firma de Código](#avisos-de-seguridad-y-firma-de-código) |

Cada release adjunta también **`SHA256SUMS.txt`** para verificar la integridad del instalador antes de ejecutarlo (`sha256sum -c SHA256SUMS.txt` en Linux/macOS o `certutil -hashfile <instalador.exe> SHA256` en Windows).

### Avisos de Seguridad y Política de Firma de Código

> **Firma de código gratuita proporcionada por [SignPath.io](https://signpath.io/), certificado emitido por [SignPath Foundation](https://signpath.org/).** Consulta la **[Política de Firma de Código y Privacidad (`CODE_SIGNING_POLICY.md`)](CODE_SIGNING_POLICY.md)** y **[Seguridad (`SECURITY.md`)](SECURITY.md)**.

- **Windows SmartScreen ("Windows protegió su PC")**: En compilaciones comunitarias sin firmar (antes de activar los secretos de firma), Windows muestra la pantalla azul de SmartScreen. Verifica el hash en `SHA256SUMS.txt` y pulsa **Más información → Ejecutar de todas formas**.
- **macOS Gatekeeper**: En compilaciones sin firmar, si macOS bloquea el primer arranque, ejecuta `xattr -cr /Applications/CandleTracker.app` (o clic derecho → **Abrir**).
- **Releases Firmadas Automáticas en CI**: `.github/workflows/release.yml` detecta automáticamente los secretos de firma y publica instaladores firmados sin tocar código:
  - **Windows (SignPath Foundation — Gratis para Open Source)**: configura `SIGNPATH_API_TOKEN` y `SIGNPATH_ORGANIZATION_ID` (y opcionalmente las variables `SIGNPATH_PROJECT_SLUG`, `SIGNPATH_SIGNING_POLICY_SLUG`, `SIGNPATH_ARTIFACT_CONFIGURATION_SLUG`). Ver [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md#5-maintainer-setup-guide-enabling-signpath-in-github-actions).
  - **Windows (Azure Trusted Signing)**: configura `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_ENDPOINT`, `AZURE_CODE_SIGNING_ACCOUNT_NAME`, `AZURE_CERTIFICATE_PROFILE_NAME` y `AZURE_PUBLISHER_NAME`.
  - **Windows (certificado PFX/P12)**: configura `WIN_CSC_LINK` (`.pfx`/`.p12` en base64) y `WIN_CSC_KEY_PASSWORD`.
  - **macOS (Apple Developer ID + Notarización)**: configura `CSC_LINK` (`.p12` en base64), `CSC_KEY_PASSWORD`, y además `APPLE_API_KEY` / `APPLE_API_KEY_ID` / `APPLE_API_ISSUER` (o `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` / `APPLE_TEAM_ID`).

> [!IMPORTANT]
> CandleTracker **no** publica aplicaciones nativas de Android (`.apk`) ni iOS (`.ipa`) en GitHub Releases: el soporte móvil es únicamente vía navegador web / PWA conectado a tu propia instancia autoalojada.

---

## Funcionalidades Principales

- **Datos Multi-Mercado en Tiempo Real (Sin API Keys)**
  - **Criptomonedas (`BTCUSDT` y pares Binance Spot)**: Histórico paginado hasta `3.000` velas + streaming WebSocket en tiempo real (`@kline`) con reconexión automática.
  - **Mercados Tradicionales (`GOLD`, `USOIL`, `SP500`, Acciones e Índices)**: Proxy en Fastify hacia Yahoo Finance con caché TTL, deduplicación en vuelo, coalescencia por periodo (sin velas duplicadas en tiempo real) y agregación determinista (`1h → 4h`, `1W → 2W`).
  - **Buscador Dinámico de Tickers y Watchlist**: Búsqueda unificada en cripto, materias primas, acciones e índices.
- **Motor Gráfico Lightweight Charts v5 Multi-Panel**
  - Modos de gráfico **Velas**, **Heikin Ashi** y **Línea**, además de áreas ancladas a cero (`BaselineSeries`) en paneles de osciladores.
  - **Escala Normal / Logarítmica aislada** al panel principal de precio (`Pane 0`), zoom libre por defecto (botón `Auto` desactivado inicialmente) y **pantalla completa por doble click** en cualquier panel o indicador.
  - **Solapamiento entre indicadores**: Combina dos osciladores en un mismo panel con ejes independientes **Izquierdo / Derecho** y renombrado personalizado de leyenda.
- **Dibujos Persistentes Ilimitados (`ISeriesPrimitive`) + Deshacer/Rehacer**
  - Herramientas: **Línea de Tendencia**, **Línea Horizontal**, **Línea Vertical**, **Canal Paralelo**, **Posición Long y Short (Riesgo/Beneficio)**, **Pincel / Trazo Libre**, **Regla de Medición** y **Notas de Texto**.
  - **Geometría proporcional entre temporalidades y escala Log**, **Imán OHLC**, estilos configurables, bloqueo, **Duplicar (`Ctrl+D`)** e historial de **50 pasos Deshacer/Rehacer por activo (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`)** sincronizado con SQLite.
- **Motor Cuantitativo y Editor Propio de Indicadores**
  - Primitivas puras `Float64Array` libres de `NaN`: `sma`, `ema`, `wma`, `rma`, `hma`, `dema`, `tema`, `t3`, `alma`, `linreg`, `stdev`, `vwma`, `mfi`, `stoch`, `rsi`, `tr`, `dirmov`, `adx`, `ao`, `highest`, `lowest`, `pivothigh`, `pivotlow`, `crossover`, `crossunder`, `valuewhen`, `barssince`, `fixnan`, `change`, `heikinAshi`.
  - **Indicadores base incluidos**: `AO_Norm+ADX`, `SMA`, `EMA`, `Bollinger Bands`, `VWAP`, `RSI`, `MACD`, `Stochastic`, `AO`, `ADX`, `ATR` y `Volume`.
  - **Estudio de Scripts TypeScript**: Crea, valida, mide rendimiento y ejecuta tus propios indicadores dentro de un **Web Worker**.
- **Bots de Estrategias, Backtester sin Repintado y Optimizador Multi-Régimen**
  - **Constructor Visual de Estrategias**: Define bots sobre indicadores base o scripts propios con Stop Loss, Take Profit (o modo Runner), **Break-Even automático**, **TP Parcial + Runner en BE**, trailing stop, apalancamiento, comisiones/slippage, **filtros Multi-Temporalidad (MTF) Top-Down** (`4h`/`1D`/`1W` sin *lookahead*) y filtros de confluencia (`SMA`, `ADX ↑`, `AO`, `BBWP`).
  - **Laboratorio de Backtesting y Overlays en Gráfico**: Curva de capital, Drawdown máximo, Profit Factor, Win-Rate, registro de operaciones y marcadores interactivos en el gráfico.
  - **Optimizador Combinatorio H1/H2**: Búsqueda en rejilla con validación *out-of-sample* ejecutada en Web Worker para evitar sobreajuste.
  - **Acciones en Vivo**: Notificaciones en app/escritorio, webhooks de Discord/Telegram y ejecución opcional mediante API de Binance.
- **Alertas, Paleta de Comandos, Manual Offline (`EN` / `ES`) y Persistencia Local-First**
  - **Paleta de Comandos (`Ctrl+K`) y Atajos estilo TradingView**: Navegación instantánea por teclado a símbolos, temporalidades (`1`–`7`), escalas (`L` / `A`), herramientas de dibujo, Imán OHLC (`M`), indicadores, Bots (`B`) y Ayuda (`?`).
  - **Estado del Feed en Vivo y Precio en Título**: Insignia `VIVO` / `POLL` / `SYNC` / `OFFLINE` con reconexión en un click y precio en tiempo real en el título de la ventana o pestaña.
  - **Manual de Usuario Offline Integrado**: Guía completa bilingüe y tabla de atajos accesible siempre desde `?` o el menú **`Help → User Manual (EN / ES)`** en escritorio.
  - Motor de alertas en frontend y worker backend en segundo plano con notificaciones toast, sonido Web Audio y webhooks opcionales de Discord/Telegram en todos los tipos de alerta.
  - Cambio instantáneo **English (`EN`) / Español (`ES`)** (inglés por defecto) y sincronización bidireccional Last-Write-Wins entre `IndexedDB` y `node:sqlite`, además de **Exportar / Importar JSON**.

---

## Stack Tecnológico

| Capa | Tecnologías |
| :--- | :--- |
| **App Desktop** | Electron 45 (Node 24 con `node:sqlite` nativo), `electron-builder`, `esbuild` |
| **Frontend / UI** | React 19, TypeScript 5.8, Vite 7, Tailwind CSS v4, Lucide Icons, PWA (`manifest.json` + SW) |
| **Gráficos** | TradingView `lightweight-charts` v5 + primitives personalizados (`DrawingsPrimitive`, `DivergencePrimitive`) |
| **Motor Quant** | Web Worker dedicado + compilador TypeScript Sucrase + primitivas en `Float64Array` |
| **Backend / DB** | Fastify 5, `@fastify/static`, `@fastify/websocket`, `@fastify/cors`, `node:sqlite` |
| **Tests y CI** | Vitest, Playwright E2E (Desktop `1440×900` y Mobile `390×844`), GitHub Actions |

---

## Indicadores y Bots Personales Privados (`personal/` y `userData`)

El repositorio público y los binarios publicados en GitHub Releases incluyen **exclusivamente los indicadores base**. Para mantener indicadores o bots personales/privados separados sin subirlos a Git:

- **En Desarrollo Local**: guarda tus scripts en `./personal/scripts.json` y tus bots en `./personal/bots.json` (ignorados automáticamente por `.gitignore`).
- **En la App de Escritorio**: abre **`File → Open User Data Folder`** desde la barra de menú superior y coloca `personal-scripts.json` / `personal-bots.json` en esa carpeta (o en `data/`), o guárdalos directamente desde los paneles de **Scripts** y **Bots**.

---

## Desarrollo Local y Empaquetado Desktop

### Requisitos

- **Node.js `>= 22.0.0`** (usa `node:sqlite` integrado; CI ejecuta en **Node 24**)
- **pnpm `>= 10.0.0`** (fijado para el workspace y CI mediante `"packageManager": "pnpm@12.23.0"`)

### Arranque en Modo Desarrollo Web

```bash
# 1. Clonar repositorio
git clone https://github.com/cl4sic/CandleTracker-trading-app.git candletracker
cd candletracker

# 2. Instalar dependencias del monorepo
pnpm install

# 3. Arrancar backend (puerto 3001) y frontend Vite (puerto 5173)
pnpm run dev
```

Abre **`http://localhost:5173`** en tu navegador.

### Web Autoalojada y PWA Móvil

Dado que **no existen releases compiladas para móvil**, puedes servir la build de producción directamente desde Fastify para abrirla desde navegadores de escritorio o móvil en tu red local o servidor propio:

```bash
# Compilar shared, backend y frontend estático
pnpm run build

# Servir API/WebSocket + SPA frontend en http://0.0.0.0:3001
CANDLETRACKER_FRONTEND_DIST=./frontend/dist node backend/dist/server.js
```

> La instalación completa como PWA (*Añadir a pantalla de inicio* y caché del Service Worker) requiere servir la app bajo **HTTPS** (o `http://localhost`). Sobre HTTP plano en red local, la web móvil funciona igualmente desde el navegador.

### Arrancar y Empaquetar la App de Escritorio

```bash
# Abrir CandleTracker como ventana Desktop Electron en local
pnpm run desktop:dev

# Generar carpeta empaquetada de prueba (desktop/release/*-unpacked)
pnpm run desktop:pack

# Generar instaladores para tu sistema operativo actual (.AppImage/.deb, .exe o .dmg/.zip)
pnpm run desktop:dist
```

### Comandos de Verificación

| Comando | Descripción |
| :--- | :--- |
| `pnpm run typecheck` | Verificación estricta de TypeScript en `shared`, `backend`, `frontend` y `desktop` |
| `pnpm test` | Ejecuta las suites unitarias/integración de Vitest (`shared`, `backend`, `frontend`) |
| `pnpm run test:e2e` | Compila todo y ejecuta las pruebas Playwright en Desktop (`1440×900`) y Mobile (`390×844`) |

### Publicar una Release Desktop Automática (Windows, Linux y macOS)

Al crear y subir un tag `v*`, el workflow `.github/workflows/release.yml` compila y adjunta los instaladores de escritorio en **GitHub Releases** (actualiza `"version"` en `package.json` y `desktop/package.json` antes de etiquetar si quieres que coincida en los nombres de archivo):

```bash
git tag -a v2.1.0 -m "CandleTracker v2.1.0"
git push origin main --follow-tags
```

---

## Estructura del Proyecto

```text
candletracker/
├── shared/                   # Contratos TS, normalización OHLCV, primitivas TA, runtime de scripts y alertas
├── backend/                  # Servidor Fastify 5 (Binance + Yahoo proxy), @fastify/static, WS relay y node:sqlite
├── frontend/                 # React 19 + Tailwind CSS v4 + Lightweight Charts v5 + Web Worker + IndexedDB sync
├── desktop/                  # Proceso principal Electron 45, servidor embebido y configuración electron-builder
├── e2e/                      # Suite Playwright Desktop + Mobile
└── .github/workflows/        # CI (ci.yml) y compilación multiplataforma de Releases (release.yml)
```

## Documentación Adicional

- **[Manual de Usuario — Español (`docs/USER_MANUAL.es.md`)](docs/USER_MANUAL.es.md)**
- **[User Manual — English (`docs/USER_MANUAL.md`)](docs/USER_MANUAL.md)**
- **[Política de Firma de Código y Privacidad (`CODE_SIGNING_POLICY.md`)](CODE_SIGNING_POLICY.md)**
- **[Política de Seguridad (`SECURITY.md`)](SECURITY.md)**
- **[Licencia GNU AGPL v3.0 (`LICENSE`)](LICENSE)**
- [Especificación Técnica (`docs/SPEC.md`)](docs/SPEC.md)
- [Fuentes Pine Script Base (`docs/pinescript_sources/`)](docs/pinescript_sources/README.md)
- [English Documentation (`README.md`)](README.md)

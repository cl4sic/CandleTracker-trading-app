<div align="center">
  <img src="frontend/public/favicon.svg" alt="CandleTracker Logo" width="88" height="88" />
  <h1>CandleTracker — Market &amp; Quant Terminal</h1>
  <p>
    <strong>Terminal financiera de alto rendimiento multi-mercado, dibujos persistentes ilimitados y motor cuantitativo Pine Script &rarr; TypeScript (App Desktop + Web PWA Autoalojada).</strong>
  </p>
  <p>
    <a href="README.md">🇺🇸 English</a> &nbsp;·&nbsp; <a href="README.es.md"><strong>🇪🇸 Español</strong></a>
  </p>
  <p>
    <a href="https://github.com/cl4sic/CandleTracker-trading-app/actions/workflows/ci.yml">
      <img src="https://github.com/cl4sic/CandleTracker-trading-app/actions/workflows/ci.yml/badge.svg" alt="CI Status" />
    </a>
    <a href="https://github.com/cl4sic/CandleTracker-trading-app/releases/latest">
      <img src="https://img.shields.io/github/v/release/cl4sic/CandleTracker-trading-app?display_name=tag&color=2962FF&style=flat-square" alt="Latest Release" />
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

**CandleTracker** une una interfaz oscura estilo TradingView con una **aplicación de escritorio autocontenida en Electron** (Windows, Linux y macOS) y una **interfaz web / PWA responsiva autoalojada** para navegadores de escritorio o móvil, datos en tiempo real de **Binance** y **Yahoo Finance** (sin API keys), persistencia híbrida **`IndexedDB` + `node:sqlite`**, herramientas de dibujo persistentes con **Deshacer/Rehacer (`Ctrl+Z`)** y un motor cuantitativo TypeScript ejecutado en **Web Worker**.

<p align="center">
  <img src="docs/screenshots/desktop-chart.png" alt="Espacio de trabajo Desktop de CandleTracker" width="100%" />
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
| **Windows (x64)** | `.exe` (`setup` NSIS y `portable`) | `%APPDATA%\CandleTracker` | Incluye servidor Fastify y `node:sqlite` embebidos |
| **Linux (x64)** | `.AppImage`, `.deb` | `~/.config/CandleTracker` | AppImage portátil o paquete Debian/Ubuntu |
| **macOS (Apple Silicon e Intel)** | `.dmg`, `.zip` (`arm64` / `x64`) | `~/Library/Application Support/CandleTracker` | Firma ad-hoc en CI (`identity: null`); si Gatekeeper bloquea la apertura inicial, ejecuta `xattr -cr /Applications/CandleTracker.app` |

> [!IMPORTANT]
> CandleTracker **no** publica aplicaciones nativas de Android (`.apk`) ni iOS (`.ipa`) en GitHub Releases: el soporte móvil es únicamente vía navegador web / PWA conectado a tu propia instancia autoalojada.

---

## Funcionalidades Principales

- **Datos Multi-Mercado en Tiempo Real (Sin API Keys)**
  - **Criptomonedas (`BTCUSDT` y pares Binance Spot)**: Histórico paginado hasta `3.000` velas + streaming WebSocket en tiempo real (`@kline`) con reconexión automática.
  - **Mercados Tradicionales (`GOLD`, `USOIL`, `SP500`, Acciones e Índices)**: Proxy en Fastify hacia Yahoo Finance con caché TTL, deduplicación en vuelo y agregación determinista (`1h → 4h`, `1W → 2W`).
  - **Buscador Dinámico de Tickers y Watchlist**: Búsqueda unificada en cripto, materias primas, acciones e índices.
- **Motor Gráfico Lightweight Charts v5 Multi-Panel**
  - Modos de gráfico **Velas**, **Heikin Ashi** y **Línea**.
  - **Escala Normal / Logarítmica aislada** al panel principal de precio (`Pane 0`), zoom libre por defecto (botón `Auto` desactivado inicialmente) y **pantalla completa por doble click** en cualquier panel o indicador.
  - **Solapamiento entre indicadores**: Combina dos osciladores en un mismo panel con ejes independientes **Izquierdo / Derecho** y renombrado personalizado de leyenda.
- **Dibujos Persistentes Ilimitados (`ISeriesPrimitive`) + Deshacer/Rehacer**
  - Herramientas: **Línea de Tendencia**, **Línea Horizontal**, **Canal Paralelo**, **Pincel / Trazo Libre**, **Regla de Medición** y **Notas de Texto**.
  - **Geometría proporcional entre temporalidades y escala Log**, **Imán OHLC**, estilos configurables, bloqueo, **Duplicar (`Ctrl+D`)** e historial de **50 pasos Deshacer/Rehacer por activo (`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`)** sincronizado con SQLite.
- **Motor Cuantitativo y Editor Propio de Indicadores**
  - Primitivas puras `Float64Array` libres de `NaN`: `sma`, `ema`, `wma`, `rma`, `hma`, `dema`, `tema`, `t3`, `alma`, `linreg`, `stdev`, `vwma`, `mfi`, `stoch`, `rsi`, `tr`, `dirmov`, `adx`, `ao`, `highest`, `lowest`, `pivothigh`, `pivotlow`, `crossover`, `crossunder`, `valuewhen`, `barssince`, `fixnan`, `change`, `heikinAshi`.
  - **Indicadores base incluidos**: `AO_Norm+ADX`, `SMA`, `EMA`, `Bollinger Bands`, `VWAP`, `RSI`, `MACD`, `Stochastic`, `AO`, `ADX`, `ATR` y `Volume`.
  - **Estudio de Scripts TypeScript**: Crea, valida, mide rendimiento y ejecuta tus propios indicadores dentro de un **Web Worker**.
- **Alertas, Multi-Idioma (`EN` / `ES`) y Persistencia Local-First**
  - Motor de alertas en frontend y worker backend en segundo plano con notificaciones toast, sonido Web Audio y webhooks opcionales.
  - Cambio instantáneo **English (`EN`) / Español (`ES`)** en cabecera (inglés por defecto).
  - Sincronización bidireccional Last-Write-Wins entre `IndexedDB` y `node:sqlite`, además de **Exportar / Importar JSON**.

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

## Indicadores Personales Privados (`personal/` y `userData`)

El repositorio público y los binarios publicados en GitHub Releases incluyen **exclusivamente los indicadores base**. Para mantener indicadores personales/privados separados sin subirlos a Git:

- **En Desarrollo Local**: guarda tu arreglo JSON de scripts en `./personal/scripts.json` (ignorado automáticamente por `.gitignore`).
- **En la App de Escritorio**: abre **`File → Open User Data Folder`** desde la barra de menú superior y coloca `personal-scripts.json` en esa carpeta (o en `data/personal-scripts.json`), o añádelos desde el editor integrado de **Scripts**.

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
git tag v1.0.1
git push origin v1.0.1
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

- [Especificación Técnica (`docs/SPEC.md`)](docs/SPEC.md)
- [Fuentes Pine Script Base (`docs/pinescript_sources/`)](docs/pinescript_sources/README.md)
- [English Documentation (`README.md`)](README.md)

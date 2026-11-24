<div align="center">
  <img src="frontend/public/favicon.svg" alt="Logo de Aries" width="80" height="80" />
  <h1>Aries — Market &amp; Quant Terminal</h1>
  <p>
    <strong>Terminal financiera profesional estilo TradingView, dibujos persistentes sin límites y motor cuantitativo Pine Script → TypeScript (Desktop + Móvil PWA).</strong>
  </p>
  <p>
    <a href="README.md">🇺🇸 English</a> · <a href="README.es.md"><strong>🇪🇸 Español</strong></a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/Lightweight_Charts-v5-2962FF?style=flat-square" alt="Lightweight Charts v5" />
    <img src="https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify&logoColor=white" alt="Fastify 5" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22_(node:sqlite)-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 22" />
    <img src="https://img.shields.io/badge/PWA-Instalable-5A0FC8?style=flat-square" alt="PWA Ready" />
  </p>
</div>

---

## Características Principales

- **Datos Multi-Mercado en Tiempo Real (100% gratis, sin API keys)**:
  - **Cripto (`BTCUSDT` y pares Spot de Binance)**: Histórico REST paginado hacia atrás (hasta `3.000` velas) + streaming WebSocket en vivo (`@kline_<interval>`) con reconexión exponencial y backfill automático de huecos.
  - **Mercados Tradicionales (`GOLD`, `USOIL`, `SP500` + Índices y Materias Primas)**: Proxy en Fastify hacia Yahoo Finance (`GC=F`, `CL=F`, `^GSPC`) con caché TTL inteligente, coalescencia de peticiones concurrentes y agregación determinista (`1h → 4h`, `1W → 2W`) sin fabricar velas sintéticas en fines de semana.
  - **Buscador Dinámico de Tickers**: Búsqueda unificada en pares Spot de Binance e índices/materias primas de Yahoo Finance para abrir en el gráfico o fijar en la watchlist en un clic.
- **Motor Gráfico Multi-Panel (Lightweight Charts v5)**:
  - Panel de precio con modos **Velas Japonesas**, **Heikin Ashi** y **Línea**, además de selector de escala **Normal / Logarítmica** (`PriceScaleMode.Logarithmic`) aislado exclusivamente al panel `0`.
  - Subpaneles sincronizados para indicadores con toggle de visibilidad (ojo), reordenamiento, modal de parámetros en vivo y leyenda sincronizada con el crosshair.
- **Dibujo Sin Límites con `ISeriesPrimitive`**:
  - Herramientas v1: **Línea de tendencia**, **Línea horizontal**, **Canal paralelo**, **Pincel / Trazo libre**, **Regla de medición** (variación de precio, `%`, número de velas y duración) y **Texto / Anotación in-place**.
  - **Geometría exacta en escala logarítmica** (extrapolaciones y paralelas calculadas en espacio de pantalla/logarítmico), **Imán OHLC**, arrastre de anclas o dibujo completo, personalización de estilo (color, grosor `1–4px`, sólido/discontinuo/punteado), bloqueo y tolerancia táctil ampliada (`>= 18px`) para móvil.
  - Los dibujos se guardan en coordenadas de mercado `(time, price)` por **símbolo**, compartidos entre todas sus temporalidades.
- **Motor Cuantitativo Pine Script → TypeScript**:
  - Primitivas puras sobre `Float64Array` / `NaN`-safe (`sma`, `ema`, `wma`, `rma` suavizado de Wilder, `hma`, `dema`, `tema`, `t3`, `alma`, `linreg`, `tr`, `rsi`, `dirmov`/`adx`, `ao`, `highest`, `lowest`, `pivothigh`, `pivotlow`, `crossover`, `crossunder`, `valuewhen`, `barssince`, `heikinAshi`).
  - Migraciones fieles de [`ML RSI + Div [BackQuant]`](docs/pinescript_sources/ml_rsi_backquant.pine) (K-Means 1D barra a barra sin lookahead en Web Worker dedicado en ~60 ms para 3.000 velas + divergencias `DIV+`/`DIV-` no repintantes) y [`AO_Norm+ADX`](docs/pinescript_sources/ao_norm_adx.pine) (`max_ao_raw[1]` sin lookahead, normalización `+/-75`, `ADX (Visual)` trazado frente a `ADX (Real)` expuesto en leyenda/ventana de datos, y marcadores aqua/amarillo en cruces de cero).
  - **Editor TypeScript integrado in-app**: Crea, valida en vivo, mide rendimiento y guarda tus propios scripts compilados con Sucrase en un entorno sandbox.
- **Persistencia Híbrida Local-First y Alertas**:
  - Almacenamiento instantáneo en `IndexedDB` sincronizado bidireccionalmente (Last-Write-Wins) contra `node:sqlite` en backend (`ARIES_DB_PATH`) para compartir dibujos, watchlist, alertas y scripts entre PC y móvil sin cuentas externas, más **Exportar / Importar JSON**.
  - Evaluador de alertas en tiempo real en Frontend + worker ligero en Backend (`price_cross_above/below`, `ML RSI`, `AO_Norm+ADX`, scripts custom) con notificaciones toast in-app, historial y aviso sonoro Web Audio.

---

## Arquitectura del Monorepo

```text
Aries-trading-app/
├── shared/                   # @aries/shared — Contratos TS, normalización OHLCV y motor quant
│   ├── src/types.ts          # Tipos canónicos (Candle, DrawingObject, AlertRule, UserScript...)
│   ├── src/market.ts         # Sanitización, deduplicación y agregación determinista 4h/2W
│   └── src/quant/            # Primitivas Pine, ML RSI, AO_Norm+ADX, sandbox Sucrase y evaluador de alertas
├── backend/                  # @aries/backend — Proxy Fastify 5, node:sqlite, relay WS y motor de alertas
│   ├── src/market/           # Adaptadores Binance + Yahoo, caché TTL y coalescencia
│   ├── src/storage/          # Persistencia SQLite sin compilación nativa vía node:sqlite
│   ├── src/alerts/           # Evaluador de reglas de alerta en segundo plano
│   └── src/routes/           # /api/health, /api/markets/*, /ws/markets, /api/storage/*
├── frontend/                 # @aries/frontend — Vite + React 19 + Tailwind CSS v4 + LWC v5 PWA
│   ├── public/               # manifest.json, sw.js, favicon.svg, iconos PNG PWA
│   └── src/
│       ├── chart/            # Motor multi-panel LWC v5, DivergencePrimitive y DrawingsPrimitive
│       ├── components/       # Watchlist, barras de dibujo, buscador, indicadores, scripts y alertas
│       ├── market/           # Cliente Binance WS con reconexión y MarketDataClient unificado
│       ├── quant/            # Web Worker (quant.worker.ts) y QuantClient latest-wins
│       └── storage/          # Store IndexedDB y SyncClient híbrido LWW
├── e2e/                      # Suite Playwright Desktop (1440x900) y Mobile (390x844)
└── docs/                     # Especificación cerrada (SPEC.md) y códigos originales Pine Script
```

---

## Requisitos y Arranque Rápido

### Requisitos

- **Node.js `>= 22.0.0`** (usa `node:sqlite` integrado nativamente, probado en `v26.13.0`)
- **pnpm `>= 10.0.0`** (probado en `v12.23.0`)
- Opcional para tests E2E: **Chromium** (`/usr/bin/chromium` o definir `PLAYWRIGHT_EXECUTABLE_PATH`)

### Instalación y Ejecución en Desarrollo

```bash
# 1. Clonar el repositorio
git clone <url-de-tu-repo> Aries-trading-app
cd Aries-trading-app

# 2. Instalar dependencias del workspace (compila @aries/shared vía postinstall)
pnpm install

# 3. Arrancar backend (puerto 3001) y frontend (puerto 5173) en paralelo
pnpm run dev
```

Abre **`http://localhost:5173`** en tu navegador de escritorio o móvil (instalable como PWA independiente).

> [!TIP]
> Si `pnpm` está instalado en `$HOME/.local/share/pnpm/bin` y aún no figura en tu `PATH`:
> ```bash
> export PATH="$HOME/.local/share/pnpm/bin:$PATH"
> ```

---

## Comandos y Verificación

| Comando | Descripción |
| :--- | :--- |
| `pnpm run dev` | Levanta `@aries/backend` (`tsx watch`) y `@aries/frontend` (`vite`) en paralelo |
| `pnpm run build` | Compila los bundles de producción de `@aries/shared`, `@aries/backend` y `@aries/frontend` |
| `pnpm run typecheck` | Verificación estricta de tipos TypeScript (`--noEmit`) en los 3 paquetes |
| `pnpm test` | Ejecuta las suites deterministas de Vitest (`shared`, `backend`, `frontend`) |
| `pnpm --filter @aries/backend test:live` | Ejecuta tests de integración en vivo contra Binance y Yahoo Finance |
| `pnpm run test:e2e` | Compila producción y lanza Playwright E2E en Desktop (`1440x900`) y Mobile (`390x844`) |

---

## Variables de Entorno

| Variable | Por defecto | Ámbito | Descripción |
| :--- | :--- | :--- | :--- |
| `PORT` | `3001` | Backend | Puerto HTTP/WebSocket |
| `HOST` | `0.0.0.0` | Backend | Dirección de escucha |
| `ARIES_DB_PATH` | `./data/aries.sqlite` | Backend | Ruta del archivo SQLite |
| `ARIES_API_PROXY_TARGET` | `http://127.0.0.1:3001` | Frontend Vite | Destino proxy para `/api` y `/ws` en dev/preview |
| `RUN_LIVE_TESTS` | sin definir | Backend Vitest | Usar `1` para habilitar los tests reales de red |
| `PLAYWRIGHT_EXECUTABLE_PATH` | `/usr/bin/chromium` | Playwright E2E | Ruta al binario de Chromium headless |

---

## Temporalidades y Catálogo Inicial

- **Watchlist por defecto**: `BTCUSDT` (Binance), `GOLD` (`GC=F`), `USOIL` (`CL=F`), `SP500` (`^GSPC`)
- **Temporalidades**: `15m`, `1h`, `4h`, `1D`, `1W`, `2W`, `1M` (carga inicial de hasta `3.000` velas para cubrir `maxData` de `ML RSI`)
- **Agregación Determinista**:
  - `4h` en mercados tradicionales agrega velas `1h` alineadas a bloques UTC de 4 horas.
  - `2W` tanto en Binance como en Yahoo agrega velas `1W` alineadas a épocas de lunes UTC de 2 semanas.

---

## Cómo Escribir Scripts Propios en TypeScript

Abre el modal **Scripts** dentro de Aries (o registra un `IndicatorPlugin` built-in en `shared/src/quant/indicators/`) e implementa `compute(ctx, params)`:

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

Las primitivas disponibles en el sandbox son `sma`, `ema`, `wma`, `rma`, `hma`, `dema`, `tema`, `t3`, `alma`, `linreg`, `rsi`, `tr`, `dirmov`, `adx`, `ao`, `highest`, `lowest`, `pivothigh`, `pivotlow`, `crossover`, `crossunder`, `valuewhen`, `barssince`, `fixnan`, `change`, `shift`, `shiftBool`, `isNa`, `nz`, `heikinAshi` y `toChartValues`.

---

## Documentación

- [Especificación Técnica (`docs/SPEC.md`)](docs/SPEC.md)
- [Fuentes Originales Pine Script (`docs/pinescript_sources/`)](docs/pinescript_sources/README.md)
- [English (`README.md`)](README.md)

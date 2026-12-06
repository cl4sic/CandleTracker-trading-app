# Especificación Técnica y de Producto — CandleTracker (`docs/SPEC.md`)

> Documento de especificaciones cerrado tras `/grill-me`. Sirve como fuente de verdad única para la ejecución secuencial de `/run-workflow` (Fases 1–5).

---

## 1. Identidad, Branding y PWA de **CandleTracker**
- **Nombre oficial**: **CandleTracker**
- **Título de la aplicación**: `CandleTracker — Market & Quant Terminal`
- **Branding minimalista**:
  - Logo vectorial SVG minimalista de **CandleTracker** (velas minimalistas + línea de tendencia y retícula).
  - Assets obligatorios en `/frontend/public/`:
    - `favicon.svg`
    - `icons/candletracker-192.png`
    - `icons/candletracker-512.png`
    - `icons/candletracker-maskable-512.png`
    - `icons/apple-touch-icon.png`
- **Configuración PWA (`manifest.json`)**:
  - `name`: `"CandleTracker"`
  - `short_name`: `"CandleTracker"`
  - `description`: `"Terminal financiera profesional y motor cuantitativo de indicadores."`
  - `start_url`: `"/"`
  - `display`: `"standalone"`
  - `theme_color`: `"#0B0E14"`
  - `background_color`: `"#0B0E14"`
  - Service Worker ligero para caché de shell estático e instalabilidad móvil sin interferir con streams WebSocket ni endpoints `/api/*`.
- **Paleta Oscura (Obsidiana / Grafito TradingView Pro)**:
  - Fondo primario (canvas / backdrop): `#0B0E14`
  - Superficies de paneles / barras: `#131722`
  - Superficies elevadas / hover / modales: `#1E222D`
  - Bordes y divisores: `#2A2E39`
  - Texto primario: `#E6EDF3`
  - Texto secundario / ejes: `#8B949E`
  - Acento primario: `#2962FF`
  - Velas y estados: Alcista `#009688` / `#26A69A`, Bajista `#F44336` / `#EF5350`, Long `#00E676` / `#00FF00`, Short `#FF5252` / `#FF0000`
  - Tipografía numérica: `font-variant-numeric: tabular-nums` en precios, escalas, regla y leyenda de indicadores.

---

## 2. Arquitectura y Stack Definitivo
- **Estructura Monorepo (`npm workspaces`)**:
  - `/shared`: Contratos y tipos TypeScript compartidos entre frontend y backend (`Candle`, `Timeframe`, `Asset`, `SymbolSearchResult`, `IndicatorDefinition`, `IndicatorInputSchema`, `IndicatorResult`, `DrawingObject`, `WatchlistItem`, `AlertRule`, `AlertTriggerEvent`, `UserScript`, `SyncPayload`).
  - `/frontend`: **Vite + React + TypeScript + Tailwind CSS + Lightweight Charts v5 (`lightweight-charts@^5.x`) + Web Workers**.
  - `/backend`: **Node.js + TypeScript** (Fastify o Express) con caché en memoria, proxy de datos tradicionales, SQLite local para sincronización multi-dispositivo y evaluador ligero de alertas en segundo plano.
- **Testing y Calidad**:
  - **Vitest** compartido (pruebas unitarias cuantitativas, benchmarks `< 150ms`, pruebas de integración de datos y almacenamiento).
  - **Playwright** para verificación E2E real en Desktop (`1440x900`) y Mobile (`390x844`).
- **Política Git**:
  - Commits locales atómicos al completar cada fase o hito relevante (`git commit` local).
  - **Prohibido ejecutar `git push`** automáticamente.

---

## 3. Fuentes de Datos, Catálogo y Buscador Dinámico
- **Modelo 100% gratuito sin API key obligatoria**:
  - **Cripto (`BTCUSDT` y pares Spot de Binance)**:
    - Histórico REST directo/proxy desde `api.binance.com/api/v3/klines` (con fallback `data-api.binance.vision`), paginando hacia atrás para obtener hasta **3.000 velas**.
    - Tiempo real vía WebSocket `@kline_<interval>` con reconexión exponencial + jitter y backfill automático tras reconexión.
  - **Mercados Tradicionales (`GOLD`, `USOIL`, `SP500` + índices y materias primas)**:
    - Proxy backend hacia **Yahoo Finance** (`GC=F` para `GOLD`, `CL=F` para `USOIL`, `^GSPC` para `SP500`) con caché TTL diferenciada (intradía corto vs diario/semanal), coalescencia de peticiones concurrentes, timeout explícito (`<= 10s`) y cero fabricación de velas en mercado cerrado.
- **Watchlist inicial por defecto**:
  - `BTCUSDT` (Cripto — Binance)
  - `GOLD` (Materia prima — `GC=F`)
  - `USOIL` (Materia prima — `CL=F`)
  - `SP500` (Índice — `^GSPC`)
- **Buscador Dinámico (`GET /api/markets/search?q=...`)**:
  - Combina pares Spot activos de Binance (exchangeInfo cacheado) + búsqueda en Yahoo Finance filtrada/priorizada para **Índices principales y Materias Primas** (junto a cripto de Binance).
  - Permite abrir cualquier ticker en el gráfico al instante o guardarlo en la watchlist sin reiniciar la app.
- **Temporalidades soportadas**: `15m`, `1h`, `4h`, `1D`, `1W`, `2W`, `1M`.
  - Carga objetivo por serie: hasta **3.000 velas** cuando el histórico del proveedor lo permita (cubriendo `maxData = 3000` de `ML RSI + Div [BackQuant]`).
  - **Agregación determinista**:
    - En Binance (`15m`, `1h`, `4h`, `1d`, `1w`, `1M` nativos): `2W` se agrega deterministamente agrupando bloques consecutivos de 2 velas `1W` por época UTC.
    - En Yahoo Finance (`15m`, `1h`, `1d`, `1wk`, `1mo` nativos): `4h` se agrega desde `1h` alineado a bloques UTC de 4h y `2W` se agrega desde `1wk` en bloques de 2 semanas.

---

## 4. Persistencia Híbrida, Watchlists y Alertas
- **Persistencia Local-First + Sync Backend (`IndexedDB` + `SQLite`)**:
  - **Frontend (`IndexedDB`)**: lectura/escritura inmediata offline-capable para dibujos, watchlists, preferencias del gráfico, reglas de alerta, historial y scripts propios.
  - **Backend (`SQLite`)**: endpoints `/api/storage/sync` y colecciones por entidad para sincronizar entre desktop y móvil conectados al mismo backend sin cuentas externas (resolución LWW por `updatedAt` + borrado lógico `deletedAt`).
  - **Portabilidad**: Botón **Exportar / Importar JSON** completo de workspace (dibujos, watchlist, alertas, scripts).
- **Ámbito de los dibujos**:
  - Compartidos por **símbolo** entre todas sus temporalidades (`symbol` como clave), almacenando anclas en coordenadas de mercado `(time, price)`.
- **Alertas**:
  - Condiciones soportadas: cruces de precio y señales de `ML RSI + Div [BackQuant]` (`signalLong`, `signalShort`, `DIV+`, `DIV-`) y `AO_Norm+ADX` (`changeToGreen`, `changeToRed`, `ao_crossUp`, `ao_crossDown`).
  - Canales: notificaciones **visuales in-app** (toast + centro/historial de alertas) + **aviso sonoro** Web Audio configurable (silenciable).
  - Evaluación dual: tiempo real en Frontend mientras **CandleTracker** está abierta + worker ligero en Backend para vigilar alertas activas en segundo plano (registrando eventos disparados en SQLite y preparado para webhook opcional Telegram/Discord).

---

## 5. UX/UI Desktop & Móvil PWA y Herramientas de Dibujo
- **Layout Desktop (`>= 1024px`, validado en `1440x900`)**:
  - **Barra superior compacta**: logo **CandleTracker**, buscador dinámico de símbolos, selector de temporalidades (`15m`..`1M`), tipo de serie (`Velas Japonesas` / `Heikin Ashi` / `Línea`), toggle de escala **`Normal` / `Log`**, gestor de indicadores, centro de alertas, editor de scripts y export/import JSON.
  - **Barra vertical izquierda**: selector de puntero/crosshair, herramientas de dibujo v1, **Imán OHLC**, ocultar/mostrar dibujos y borrar seleccionados.
  - **Watchlist lateral derecha colapsable**: **abierta por defecto** en desktop, mostrando los activos configurados (`BTCUSDT`, `GOLD`, `USOIL`, `SP500` + añadidos), último precio/variación y botón rápido de búsqueda/añadir.
- **Layout Móvil PWA (`390x844`)**:
  - **Gráfico al 100% del espacio visible** (cero overflow horizontal).
  - Barra superior compacta (símbolo, temporalidad, escala `Normal/Log`) y **barra inferior flotante** con acceso táctil mediante cajones (*drawers / bottom sheets*) a **Watchlist**, **Dibujos**, **Indicadores** y **Alertas/Scripts**.
- **Motor Gráfico (`Lightweight Charts v5`)**:
  - Multi-panel nativo (`chart.addSeries(SeriesType, options, paneIndex)`).
  - Panel `0`: Precio (`CandlestickSeries` / Heikin Ashi / `LineSeries`) + overlays (`paintCandles` si se activa en `ML RSI`).
  - Paneles `1..N`: Subpaneles sincronizados para osciladores (`ML RSI + Div [BackQuant]`, `AO_Norm+ADX`, etc.).
  - Controles por indicador en tiempo real: **toggle ojo (mostrar/ocultar)**, **modal de parámetros en vivo**, **reordenar/cerrar subpaneles** y **leyenda sincronizada** al crosshair (mostrando explícitamente `ADX (Visual)` y `ADX (Real)` en `AO_Norm+ADX`).
- **Herramientas de Dibujo v1 (`ISeriesPrimitive` persistente y exacto en escala Log)**:
  1. **Línea de tendencia** (`trendline`)
  2. **Pincel / Trazo libre** (`brush`)
  3. **Regla de medición** (`ruler`: variación en precio, `%`, número de velas y tiempo)
  4. **Canal paralelo** (`channel`)
  5. **Línea horizontal** (`hline`)
  6. **Texto / Anotación** (`text`)
- **Edición y ergonomía de dibujos**:
  - **Imán OHLC** (snap al `open`/`high`/`low`/`close` más cercano).
  - Panel/barra contextual flotante al seleccionar un dibujo: color, grosor (`1–4px`), estilo de línea (sólida/discontinua/punteada), **bloquear/desbloquear** y **borrar rápido** (`Supr` / botón táctil).
  - Arrastre de anclas individuales y de objeto completo; radio táctil amplio (`>= 18px`) en dispositivos touch; proyección geométrica exacta en coordenadas de pantalla/logarítmicas al alternar `Normal` <-> `Log`.

---

## 6. Motor Quant, Migración Pine Script y Scripts Propios
- **Primitivas matemáticas exactas (`Float64Array` / `NaN`-safe)**:
  `sma`, `ema`, `wma`, `rma`, `hma`, `dema`, `tema`, `t3`, `alma`, `linreg`, `rsi`, `tr`, `adx`, `ao`, `pivothigh`, `pivotlow`, `crossover`, `crossunder`, `na`/`nz`, `hl2`, `heikinAshi`.
- **Indicadores estándar**: `RSI`, `AO`, `ADX`.
- **Migración fiel 1 — `ML RSI + Div [BackQuant]`**:
  - Scripts personales/privados: almacenados localmente fuera de Git en `personal/` (ignorado por `.gitignore`) y en la carpeta `userData` de la app de escritorio.
  - Parámetros editables completos: `src`, `rsiLength=27`, `smooth=true`, `maType="ALMA"` (10 opciones: `SMA`, `Hull`, `Ema`, `Wma`, `Dema`, `RMA`, `LINREG`, `TEMA`, `ALMA`, `T3`), `smoothP=4`, `sig=1`, `minThresh=10`, `maxThresh=90`, `step=5`, `perfAlpha=10`, `maxIter=1000`, `maxData=3000`, `showthres=true`, `paintCandles=false`, `showShapes=true`, `linew=3`, colores, `showDiv=true`, `lbL=5`, `lbR=5`, `rangeMin=5`, `rangeMax=60`.
  - **K-Means en Web Worker (barra a barra sin lookahead)**:
    - Inicialización de 3 centroides por percentiles lineales 25, 50 y 75 sobre la ventana de hasta `maxData` (3.000) valores RSI válidos.
    - Implementación limpia sobre 3 clusters `[0, 1, 2]` (evitando únicamente el patrón sintáctico `array.new_float(3)+push` que dejaría `na` en los 3 primeros índices, para garantizar que `long_S`, `short_S` y las señales Long/Short se comporten exactamente como está diseñado) y optimización algorítmica equivalente (búsqueda binaria sobre array ordenado + sumas prefijas en 1D, convergencia `1e-9`) para ejecutar 3.000 velas en **`< 150ms`**.
  - **Divergencias no repintantes**: Confirmadas en `i`, ubicadas en `i - lbR`, validando `rangeMin <= plBars/phBars <= rangeMax`, trazando segmentos y etiquetas `DIV+` / `DIV-` sobre el panel del oscilador.
- **Migración fiel 2 — `AO_Norm+ADX`**:
  - Fuente exacta: [ao_norm_adx.pine](pinescript_sources/ao_norm_adx.pine).
  - Parámetros editables: `adxlen=14`, `dilen=14`, `adx_multi=2.0`, `lookback=200`.
  - `ao_raw = sma(hl2, 5) - sma(hl2, 34)`, `max_ao = max_ao_raw[1]` (excluyendo la barra actual `i`, protegido ante `na`/`0`), `ao_norm = (ao_raw / max_ao) * 75`, barras `#009688` / `#F44336`.
  - Trazado de `adx_visual = sig * adx_multi` + exposición explícita de `sig` (`ADX (Valor Real)`) en leyenda/ventana de datos + marcadores circulares `aqua` (`ao_crossUp`) y `yellow` (`ao_crossDown`) sobre `adx_visual`.
- **Gestión y edición de scripts propios (Modelo Híbrido)**:
  - Scripts base versionados en código TS bajo contrato `IndicatorPlugin`.
  - **Editor TypeScript integrado in-app**: permite crear, editar, duplicar, validar en vivo (con consola de errores y compilación/transpilación segura en navegador), definir inputs parametrizables y persistir en `IndexedDB` + `SQLite`.

---

## 7. Criterios de Aceptación Verificables (Quality Gates 1–5)
1. **Quality Gate 1 (Arquitectura y Branding)**: `pnpm run typecheck` en verde; arranque limpio de frontend y backend; `<title>`, `manifest.json`, `favicon.svg` e iconos PWA de **CandleTracker** verificables por HTTP.
2. **Quality Gate 2 (Datos)**: Tests de integración pasando para `BTCUSDT`, `GOLD`, `USOIL` y `SP500` (timestamps UTC crecientes, sin duplicados ni `NaN` en OHLC, agregación `4h`/`2W` validada) y buscador dinámico operativo.
3. **Quality Gate 3 (Motor Quant)**: Suite Vitest validando exactitud matemática de todas las primitivas, no-repintado en divergencias, paridad funcional de `ML RSI + Div [BackQuant]` y `AO_Norm+ADX`, y benchmark **`< 150ms` en 3.000 velas** para ML RSI.
4. **Quality Gate 4 (Build, UI y Dibujos)**: `npm run build` limpio sin warnings críticos; tests unitarios/componentes de proyección logarítmica de dibujos y persistencia híbrida pasando.
5. **Quality Gate 5 (Playwright E2E Desktop `1440x900` & Mobile `390x844`)**:
   - Carga de `BTCUSDT`, `GOLD`, `USOIL`, `SP500` + apertura de al menos 1 ticker adicional desde buscador dinámico.
   - Alternancia `Normal <-> Logarítmica` y `Velas Japonesas / Heikin Ashi / Línea`.
   - Activación simultánea de `AO_Norm+ADX` y `ML RSI + Div [BackQuant]` con leyenda (`adxReal` y `adxVisual`), edición de inputs y cero errores de consola/página.
   - Trazado de línea de tendencia (y herramientas v1), recarga completa de página con persistencia intacta y consistencia visual en escala logarítmica.
   - Verificación de branding **CandleTracker**, `manifest.json` PWA, sin overflow horizontal en móvil (`390x844`), flujo de alertas y flujo de creación/edición de script propio.

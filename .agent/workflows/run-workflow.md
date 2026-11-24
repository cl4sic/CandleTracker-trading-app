---
description: Orquestador end-to-end por fases para construir Aries con Quality Gates obligatorios entre cada fase
---

Lee `docs/SPEC.md`. Si no existe, detente e indica al usuario que ejecute primero `/grill-me` para cerrar las especificaciones de **Aries**.

Antes de iniciar la Fase 3, verifica también que `docs/pinescript_sources/ml_rsi_backquant.pine` y `docs/pinescript_sources/ao_norm_adx.pine` contienen el código original real de Pine Script (con cabecera `//@version=` y `indicator(`/`study(`), no marcadores pendientes. Si falta alguno, detente en ese punto y solicita al usuario el código fuente exacto antes de migrar los indicadores.

Ejecuta las siguientes fases en **orden estricto**. NO avances a la siguiente fase si el **Quality Gate** de la fase actual falla; diagnostica y corrige los fallos antes de continuar.

**Regla de Git obligatoria**: Realiza commits locales atómicos al cerrar cada fase (o tras cambios significativos verificados) con mensajes claros (`feat:`, `fix:`, `test:`, `chore:`). **Nunca ejecutes `git push`**.

---

### Fase 1: Arquitectura, Scaffolding, Contratos y Branding Aries (`@01-architect`)
- **Agente**: `.agent/agents/01-architect.md`
- **Tareas**:
  - Crea la estructura monorepo de **Aries** (`/frontend` con Vite + React + TypeScript + Tailwind CSS, `/backend` con FastAPI o Node/Express según `docs/SPEC.md`).
  - Configura nombres de proyecto/paquetes, `<title>`, meta tags, branding minimalista de **Aries** (logo SVG, `favicon.svg`, iconos PWA) y `manifest.json` según `docs/SPEC.md`.
  - Define los contratos compartidos (`Candle`, `Timeframe`, `Asset`, `SearchSymbolResult`, `IndicatorDefinition`, `IndicatorInputSchema`, `IndicatorResult`, `DrawingObject`, `AlertRule`, `WatchlistItem`, `UserScript`).
  - Configura la capa de persistencia definida en `docs/SPEC.md` y los scripts raíz (`dev`, `build`, `typecheck`, `test`, `test:e2e`).
- **Quality Gate 1**:
  - `typecheck` limpio (sin errores en frontend ni backend).
  - Arranque limpio de frontend y backend en desarrollo sin errores de consola/proceso.
  - Verificación de `manifest.json`, `<title>` y assets de branding de **Aries** accesibles en el servidor dev.

---

### Fase 2: Motor de Datos de Mercado (`@02-data-engineer`)
- **Agente**: `.agent/agents/02-data-engineer.md`
- **Skill obligatoria**: `.agent/skills/market-data-adapters/SKILL.md`
- **Tareas**:
  - Implementa el adaptador **Binance** (REST histórico de velas + WebSocket en tiempo real con reconexión exponencial y backfill de huecos) para `BTCUSDT` y pares cripto.
  - Implementa el proxy backend de **Mercados Tradicionales** para `GOLD`, `USOIL` y `SP500` con caché inteligente por temporalidad, control de rate-limit y normalización estricta a velas OHLCV.
  - Implementa el **buscador dinámico de tickers** (cripto + tradicionales) y la adición al vuelo a watchlists/gráfico.
- **Quality Gate 2**:
  - Tests de integración verificando carga de velas OHLCV válidas (timestamps UTC en segundos estrictamente crecientes, sin duplicados, sin `NaN` en OHLC) para `BTCUSDT`, `GOLD`, `USOIL` y `SP500`.
  - Test del buscador dinámico devolviendo resultados normalizados y manejando errores/timeouts de red limpiamente.

---

### Fase 3: Motor Quant y Migración Pine Script -> TypeScript (`@04-quant-pinescript`)
- **Agente**: `.agent/agents/04-quant-pinescript.md`
- **Skill obligatoria**: `.agent/skills/pinescript-to-ts/SKILL.md`
- **Fuentes matemáticas**: `docs/pinescript_sources/ml_rsi_backquant.pine` y `docs/pinescript_sources/ao_norm_adx.pine`
- **Tareas**:
  - Verifica que ambos archivos `.pine` contienen el código fuente completo del usuario.
  - Implementa primitivas exactas en TypeScript: `sma`, `ema`, `wma`, `rma`, `hma`, `dema`, `tema`, `t3`, `alma`, `linreg`, `rsi`, `tr`, `adx`, `ao`, `pivothigh`, `pivotlow`, `crossover`, `crossunder`, además de utilidades `na`/`nz` y transformación Heikin Ashi.
  - Implementa indicadores estándar (`RSI`, `AO`, `ADX`) y migra 100% fielmente desde los `.pine`:
    1. `ML RSI + Div [BackQuant]` (con K-Means en Web Worker sobre hasta `maxData` velas, umbrales dinámicos, señales Long/Short, líneas y etiquetas `DIV+`/`DIV-` sin repintado falso y esquema completo de parámetros editables).
    2. `AO_Norm+ADX` (normalización a `+/-75` usando `max_ao_raw[1]` sin lookahead, `adxVisual` trazado, `adxReal` expuesto para tooltip/ventana de datos y marcadores aqua/amarillo sobre el ADX en cruces de 0).
  - Implementa el registro, validación y ejecución segura de scripts custom del usuario y evaluadores de alertas.
- **Quality Gate 3**:
  - Suite Vitest comprobando precisión numérica de cada primitiva e indicador frente a casos de referencia, ausencia de `NaN` no controlados en salidas finales, lógica de no-repintado en divergencias y rendimiento `< 150ms` en 3.000 velas para `ML RSI + Div [BackQuant]`.

---

### Fase 4: UI Profesional Aries, Lightweight Charts v5 y Herramientas de Dibujo (`@03-chart-ui-engineer`)
- **Agente**: `.agent/agents/03-chart-ui-engineer.md`
- **Skill obligatoria**: `.agent/skills/lightweight-charts-pro/SKILL.md`
- **Tareas**:
  - Construye la interfaz **Aries** con estética oscura moderna estilo TradingView: barra superior (buscador dinámico de símbolos, selector de temporalidades, tipo de serie Velas Japonesas / Heikin Ashi / Línea, toggle escala **Normal / Logarítmica**, selector/editor de indicadores y alertas), barra izquierda de herramientas de dibujo y watchlist lateral colapsable.
  - Integra **Lightweight Charts v5** multi-panel (`addSeries` con `paneIndex`), leyenda/crosshair sincronizado mostrando valores reales (`adxReal` además de `adxVisual`) y edición en vivo de parámetros de indicadores.
  - Implementa dibujo sin límites mediante `ISeriesPrimitive` persistente (herramientas definidas en `docs/SPEC.md`: línea de tendencia, horizontal, rayo, rectángulo, regla, texto, etc.), selección, arrastre de anclas, borrado y proyección exacta en escala **Logarítmica**.
  - Conecta persistencia de dibujos, watchlists, alertas y gestión/edición de scripts propios según `docs/SPEC.md`.
  - Adapta la experiencia completa a **móvil PWA** (gestos táctiles, hit-testing amplio para dedos, drawers/sheets responsivos, verificación instalable con `manifest.json` e iconos de **Aries**).
- **Quality Gate 4**:
  - `npm run typecheck` y build de producción (`npm run build`) limpios sin errores ni warnings críticos de bundle/PWA.
  - Tests unitarios/de componentes de persistencia y transformaciones de dibujo en escala lineal/logarítmica en verde.

---

### Fase 5: QA End-to-End y Verificación Final (`@05-qa-verifier`)
- **Agente**: `.agent/agents/05-qa-verifier.md`
- **Tareas**:
  - Levanta backend y frontend de **Aries** en un entorno limpio.
  - Ejecuta la suite automatizada con **Playwright** en viewport **Desktop (`1440x900`)** y **Mobile (`390x844`)**:
    1. Carga de `BTCUSDT`, `GOLD`, `USOIL` y `SP500`, más búsqueda y apertura de al menos un ticker adicional dinámico.
    2. Cambio entre escala **Normal <-> Logarítmica** y entre **Velas Japonesas / Heikin Ashi / Línea**.
    3. Activación simultánea de `AO_Norm+ADX` y `ML RSI + Div [BackQuant]` verificando renderizado multi-panel, leyenda (`adxReal`) y cero errores de consola/página.
    4. Creación de una línea de tendencia (y herramientas prioritarias de `docs/SPEC.md`), recarga completa de página y comprobación de persistencia exacta.
    5. Verificación de título/branding **Aries**, `manifest.json` PWA válido, flujo de alertas y flujo de gestión/edición de scripts propios.
  - Si detecta cualquier fallo, reasigna al agente responsable (`@01`-`@04`), corrige y re-ejecuta el ciclo hasta lograr **100% de tests en verde**.
- **Quality Gate 5 (Entrega Final)**:
  - Todos los tests (Vitest unitarios + integración + Playwright Desktop y Mobile) pasando tras la última edición.
  - Entrega informe final con comandos de arranque (`npm run dev`, `npm run build`, `npm run test:e2e`), resumen de arquitectura de **Aries** y guía breve para añadir o editar nuevos scripts TypeScript.

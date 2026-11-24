---
description: Orquesta todos los agentes en secuencia con validación automática hasta entregar la app testeada y funcionando
---

Lee `docs/SPEC.md`. Si no existe, detente e indica al usuario que ejecute primero `/grill-me`.

Ejecuta las siguientes fases en orden estricto. NO pases a la siguiente fase si el **Quality Gate** falla; corrige los errores automáticamente antes de continuar.

### Fase 1: Scaffolding y Contratos (`@01-architect`)
- Crea la estructura monorepo (`/frontend` con Vite+React+TS+Tailwind, `/backend` con FastAPI o Node/Express según SPEC).
- Define tipos compartidos (`Candle`, `Asset`, `IndicatorResult`, `DrawingObject`, `AlertRule`).
- **Quality Gate 1**: `npm run typecheck` y arranque limpio de frontend/backend sin errores.

### Fase 2: Motor de Datos de Mercado (`@02-data-engineer`)
- Usa skill `market-data-adapters`.
- Implementa adaptador **Binance** (REST histórico + WebSocket real-time para `BTCUSDT` y criptos).
- Implementa adaptador **Mercados Tradicionales** para `GOLD`, `USOIL`, `SP500` y buscador de tickers adicionales con caché inteligente.
- **Quality Gate 2**: Tests de integración verificando carga de velas OHLCV válidas (ordenadas, sin timestamps duplicados) para `BTCUSDT`, `GOLD`, `USOIL` y `SP500`.

### Fase 3: Motor Quant e Indicadores (`@04-quant-pinescript`)
- Usa skill `pinescript-to-ts`.
- Implementa primitivas exactas: `sma`, `ema`, `wma`, `rma`, `hma`, `dema`, `tema`, `t3`, `alma`, `linreg`, `rsi`, `tr`, `adx`, `ao`, `pivothigh`, `pivotlow`, `crossover`, `crossunder`.
- Implementa indicadores estándar (RSI, AO, ADX) y migra 100% fielmente:
  1. `ML RSI + Div [BackQuant]` (con K-Means optimizado en Web Worker, umbrales dinámicos, triángulos Long/Short, líneas y etiquetas `DIV+`/`DIV-` y panel de parámetros editables).
  2. `AO_Norm+ADX` (normalización a +/-75 con `max_ao_raw[1]`, ADX visual multiplicado, ADX real en tooltip/ventana de datos y puntos aqua/amarillo sobre el ADX en cruces de 0).
- Implementa soporte para registrar/editar indicadores custom del usuario.
- **Quality Gate 3**: Suite de tests unitarios (Vitest) comprobando precisión matemática de cada fórmula, ausencia de `NaN` no controlados y rendimiento (<150ms en 3.000 velas para ML RSI).

### Fase 4: UI Profesional, Gráfico y Dibujos (`@03-chart-ui-engineer`)
- Usa skill `lightweight-charts-pro`.
- Construye interfaz moderna estilo TradingView (Watchlist lateral desplegable, barra superior de símbolos/temporalidades/indicadores, barra izquierda de herramientas de dibujo, toggle escala **Normal / Logarítmica**, velas japonesas / Heikin Ashi / línea).
- Implementa herramientas de dibujo persistentes (líneas de tendencia, horizontales, texto, borrado/edición) que escalan correctamente en modo logarítmico.
- Adapta el layout completamente a móvil (responsive + manifest PWA + controles táctiles).
- **Quality Gate 4**: Build de producción sin warnings críticos (`npm run build`).

### Fase 5: QA End-to-End y Verificación Final (`@05-qa-verifier`)
- Levanta backend y frontend.
- Ejecuta pruebas automatizadas con Playwright en viewport Desktop (1440x900) y Mobile (390x844):
  1. Carga de `BTCUSDT`, `GOLD`, `USOIL` y `SP500`.
  2. Cambio de escala Normal <-> Logarítmica.
  3. Activación simultánea de `AO_Norm+ADX` y `ML RSI + Div [BackQuant]` verificando renderizado sin errores de consola.
  4. Dibujo de una línea de tendencia, recarga de página y comprobación de persistencia.
- Si detecta fallos, reasigna al agente responsable y repite hasta lograr 100% de tests en verde.
- Entrega informe final con comandos de arranque (`npm run dev`) y guía para añadir nuevos scripts.
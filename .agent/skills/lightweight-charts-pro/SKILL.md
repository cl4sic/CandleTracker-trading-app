---
name: lightweight-charts-pro
description: Guía experta de TradingView Lightweight Charts v5 para Aries. Cubre arquitectura multi-panel, escalas lineal/logarítmica, velas/Heikin Ashi/línea, herramientas de dibujo persistentes mediante ISeriesPrimitive y ergonomía táctil móvil PWA.
---

# Skill: Lightweight Charts v5 Pro (Aries)

Esta skill guía la implementación del motor gráfico de **Aries** sobre **Lightweight Charts v5** (`lightweight-charts@^5.x`), garantizando 60fps en desktop y móvil, soporte multi-panel real y herramientas de dibujo ilimitadas y persistentes.

## 1. Reglas de API de Lightweight Charts v5 (No usar v4)
En v5 cambiaron las APIs principales; evita métodos obsoletos de v4:
1. **Creación de series**:
   - Usa `chart.addSeries(CandlestickSeries, options, paneIndex)` (o `LineSeries`, `HistogramSeries`, `AreaSeries`, `BaselineSeries`).
   - NO existen `chart.addCandlestickSeries()` ni `chart.addLineSeries()`.
2. **Multi-panel nativo (`paneIndex`)**:
   - Panel `0`: gráfico principal de precio (velas japonesas / Heikin Ashi / línea + overlays).
   - Paneles `1..N`: subpaneles independientes sincronizados automáticamente en el eje temporal (p. ej. `ML RSI + Div [BackQuant]` y `AO_Norm+ADX`).
   - Configurar separadores de paneles en `createChart(..., { layout: { panes: { separatorColor, separatorHoverColor, enableResize: true } } })`.
   - Gestionar alturas con `chart.panes()[index].setHeight(px)` y reordenar/mover series con `series.moveToPane(targetIndex)`.
   - Al eliminar un indicador de panel separado, remover todas sus series asociadas para que el panel vacío se limpie correctamente y reindexar el estado React.
3. **Marcadores v5**:
   - Usa `createSeriesMarkers(series, markers)` en lugar del obsoleto `series.setMarkers(...)`, guardando el handle retornado (`markersPlugin.setMarkers(...)`) para actualizaciones incrementales sin recrear la serie.

---

## 2. Escala Normal vs Logarítmica y Tipos de Gráfico
1. **Toggle Normal / Logarítmica**:
   - Cambiar la escala del panel de precio mediante:
     ```ts
     import { PriceScaleMode } from 'lightweight-charts';
     priceSeries.priceScale().applyOptions({
       mode: isLog ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
     });
     ```
   - Aislar el cambio al `priceScale()` del panel `0` para que los osciladores (`ML RSI`, `AO_Norm+ADX` en paneles `1..N`) mantengan siempre su escala lineal normal.
   - Persistir el modo elegido (`Normal` / `Logarítmica`) en el estado/preferencias de **Aries**.
2. **Modos de precio**:
   - **Velas japonesas (`CandlestickSeries`)**: OHLC directo.
   - **Heikin Ashi (`CandlestickSeries`)**: usar transformación pura del motor quant sobre las velas OHLC sin mutar el array original ni corromper el cálculo de indicadores que dependen del cierre real (documentar/aplicar según `docs/SPEC.md`).
   - **Línea (`LineSeries`)**: serie de cierres con cambio limpio de serie principal transfiriendo primitivas de dibujo activas.

---

## 3. Dibujo Sin Límites mediante `ISeriesPrimitive`
Todos los dibujos (líneas de tendencia, horizontales, rayos, rectángulos, regla de medición, texto, Fibonacci, además de líneas `DIV+`/`DIV-` de indicadores si se trazan con primitivas) deben implementarse con `ISeriesPrimitive<Time>` adjunto a la serie principal (`series.attachPrimitive(primitive)`).

### Requisitos de cada Primitiva
1. **Modelo de datos persistente (`DrawingObject`)**:
   - Almacenar coordenadas en dominio de mercado (**no en píxeles**): `anchors: Array<{ time: UTCTimestamp; price: number }>`, `tool`, `style`, `locked`, `symbol`, `id`.
   - Esto garantiza que al hacer zoom, scroll, cambiar de viewport (desktop <-> móvil) o recargar la página, el dibujo conserve su posición exacta.
2. **Proyección exacta en Escala Logarítmica (Crítico)**:
   - `series.priceToCoordinate(price)` y `chart.timeScale().timeToCoordinate(time)` ya devuelven coordenadas de pantalla respetando `PriceScaleMode.Logarithmic`.
   - **Regla de oro para líneas de tendencia y rayos**:
     - Convierte primero ambos anclajes a coordenadas de pantalla `(x1, y1)` y `(x2, y2)` usando `timeToCoordinate` y `priceToCoordinate`.
     - Traza la recta y cualquier extrapolación de **rayo** interpolando/extrapolando en **espacio de coordenadas de pantalla `(x, y)`** (o en `log10(price)` en modo logarítmico).
     - **NUNCA** extrapoles un rayo calculando pendiente lineal sobre `price` bruto cuando la escala es logarítmica, porque se curvaría/desviaría respecto al trazo visual entre los dos puntos.
3. **Renderizado HiDPI (`CanvasRenderingTarget2D`)**:
   - Usa `target.useBitmapCoordinateSpace(scope => ...)` multiplicando por `scope.horizontalPixelRatio` y `scope.verticalPixelRatio` para trazos nítidos en pantallas Retina/móvil.
   - Si un punto temporal está fuera de rango visible o devuelve `null` de `timeToCoordinate`, interpola por índice lógico o timeframe (`logical` / `coordinateToLogical`) para que las líneas que cruzan el borde de pantalla sigan dibujándose sin desaparecer bruscamente.
4. **Interacción, `hitTest` y Edición**:
   - Implementa `hitTest(x, y)` devolviendo `{ cursorStyle, externalId, zOrder }` cuando el puntero/dedo esté dentro de la tolerancia del segmento o de sus nodos de anclaje.
   - Soporta selección, arrastre de cuerpo completo, arrastre individual de anclas, borrado (`Delete`/`Backspace` o botón flotante en móvil) y modo imán (`Magnet`) al OHLC más cercano.
   - Al añadir/editar/borrar un dibujo, dispara `requestUpdate()` en la primitiva y persiste el `DrawingObject` en el `StorageAdapter`.

---

## 4. Ergonomía Táctil Móvil y PWA para Aries
1. **Touch Hit-Testing**: Usar radio de detección más generoso en entradas `pointerType === 'touch'` (ej. `>= 18px` frente a `~6px` en ratón) para seleccionar anclas y líneas cómodamente con el dedo.
2. **Conflictos Pan/Draw**: Cuando una herramienta de dibujo esté activa, desactivar temporalmente `handleScroll` / `handleScale` del chart durante el gesto `pointerdown -> pointermove -> pointerup` de colocación/arrastre del trazo, y restaurarlo inmediatamente al soltar.
3. **ResizeObserver**: Envolver el contenedor del chart en un `ResizeObserver` con `chart.applyOptions({ width, height })` o `autoSize: true` para responder instantáneamente al giro de pantalla o apertura/cierre del panel de watchlist.
4. **Crosshair y Leyenda**:
   - Suscribirse a `chart.subscribeCrosshairMove(param)` una sola vez (usando `requestAnimationFrame` o refs para evitar re-renders pesados de React).
   - Mostrar en la leyenda superior de cada panel los valores bajo el cursor (y el último valor cuando el cursor sale), asegurando que `AO_Norm+ADX` muestre explícitamente `ADX (real)` junto a la traza normalizada/visual.

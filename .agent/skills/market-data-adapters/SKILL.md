---
name: market-data-adapters
description: Diseño e implementación de adaptadores de mercado para Aries: Binance REST + WebSocket (BTCUSDT y criptos), proxy backend con caché para GOLD, USOIL y SP500, buscador dinámico de tickers y normalización OHLCV estricta.
---

# Skill: Market Data Adapters (Aries)

Esta skill define cómo ingerir, normalizar, cachear y servir datos financieros en **Aries** sin bloquear el frontend, sin errores de CORS y garantizando integridad matemática para el motor quant.

## 1. Contrato Canónico OHLCV (`Candle`)
Todo adaptador (cripto o tradicional) debe emitir velas conformes a:
```ts
export interface Candle {
  time: number;   // UTC Unix timestamp en SEGUNDOS (entero)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number; // >= 0 (usar 0 si el índice no reporta volumen)
}
```
### Reglas de invariancia obligatorias
1. **Segundos UTC**: Convertir milisegundos (`/ 1000` truncado a entero) antes de entregar a Lightweight Charts o al motor quant.
2. **Orden y unicidad**: Orden estrictamente ascendente (`candles[i].time > candles[i - 1].time`). Si el upstream devuelve duplicados en límites de paginación o reconexión, deduplicar conservando la actualización más reciente.
3. **Sanitización**: Descartar o corregir velas con valores `NaN`, `Infinity`, `null` o precios `<= 0` en OHLC; asegurar `high >= Math.max(open, close)` y `low <= Math.min(open, close)`.
4. **No fabricar velas fantasma**: En activos con horario de mercado (`GOLD`, `USOIL`, `SP500`), nunca rellenar fines de semana o cierres con velas sintéticas falsas que distorsionarían medias móviles, RMA y K-Means.

---

## 2. Adaptador Binance (Cripto Real-Time: `BTCUSDT` y pares adicionales)
1. **Histórico REST**:
   - Endpoint Spot: `GET https://api.binance.com/api/v3/klines` (o mirror público `https://data-api.binance.vision/api/v3/klines` como fallback si hay restricción regional/red).
   - Parámetros: `symbol`, `interval`, `limit` (máx. `1000` por petición), `endTime`.
   - **Paginación hacia atrás**: Para alimentar indicadores como `ML RSI` (`maxData = 3000`), encadenar hasta 3–4 peticiones hacia atrás usando `endTime = oldestOpenTimeMs - 1`, ordenando y deduplicando al unir bloques.
2. **Tiempo Real WebSocket**:
   - Stream: `wss://stream.binance.com:9443/ws/<symbol_lower>@kline_<interval>` (fallback `wss://data-stream.binance.vision/ws/...`).
   - Parsear `msg.k`: `time = Math.floor(k.t / 1000)`, `open`, `high`, `low`, `close`, `volume`, `isClosed = k.x`.
   - Emitir actualizaciones intrabarra para animar la vela actual en vivo y disparar recálculo incremental del motor quant sin bloquear el hilo principal.
3. **Resiliencia**:
   - Reconexión automática con backoff exponencial (`1s -> 2s -> 4s ... máx 30s`) + jitter.
   - Al reconectar, solicitar las últimas `N` velas por REST para cerrar posibles huecos ocurridos durante la caída.
   - Cancelar limpiamente (`AbortController` + `ws.close()`) al cambiar de símbolo o temporalidad para evitar condiciones de carrera.

---

## 3. Proxy Backend para Activos Tradicionales (`GOLD`, `USOIL`, `SP500`)
Los proveedores tradicionales bloquean CORS o requieren proteger API keys, por lo que **todas** las peticiones pasan por `/backend`.

1. **Tabla de mapeo inicial de símbolos de Aries**:
   - `BTCUSDT` -> adaptador Binance (`BTCUSDT`)
   - `GOLD` -> adaptador Tradicional (ej. Yahoo Finance `GC=F` / `XAUUSD=X` o símbolo equivalente del proveedor elegido en `docs/SPEC.md`)
   - `USOIL` -> adaptador Tradicional (ej. Yahoo Finance `CL=F` o equivalente WTI en `docs/SPEC.md`)
   - `SP500` -> adaptador Tradicional (ej. Yahoo Finance `^GSPC` o equivalente SPX en `docs/SPEC.md`)
2. **Mapeo de temporalidades**:
   - Temporalidades canónicas de **Aries**: `15m`, `1h`, `4h`, `1D`, `1W`, `2W`, `1M`.
   - Soportar traducción explícita desde los timeframes canónicos hacia cada proveedor upstream.
   - Cuando el proveedor no ofrezca nativamente un intervalo (`4h` en Yahoo Finance o `2W` en Binance/Yahoo), agregar velas desde `1h` (bloques UTC de 4h) o `1W` (bloques de 2 semanas) de forma determinista y documentarlo en los metadatos.
3. **Caché y protección Rate-Limit**:
   - Caché en memoria (con TTL corto para intradía, ej. `15s–60s`, y TTL mayor para `1d`/`1w`, ej. `5m–15m`) parametrizada por `(symbol, timeframe)`.
   - Coalescencia de peticiones concurrentes (*in-flight deduplication*) para que múltiples vistas del mismo símbolo no disparen peticiones duplicadas al upstream.
   - Timeouts explícitos (`<= 10s`) y errores HTTP estructurados (`502/503/429`) con mensajes claros hacia la UI.
4. **Actualización en vivo para tradicionales**:
   - Streaming por WebSocket/SSE desde backend (si el proveedor lo ofrece o vía polling controlado en backend respetando mercado abierto/cerrado) manteniendo la misma interfaz reactiva `MarketStream` que Binance.

---

## 4. Buscador Dinámico de Tickers
1. Endpoint unificado `GET /api/markets/search?q=<query>`:
   - Consulta pares spot activos de Binance (cacheados desde `/api/v3/exchangeInfo` con TTL largo) **y** búsqueda en el proveedor tradicional configurado.
   - Normaliza cada resultado a `SymbolSearchResult` (`symbol`, `displayName`, `provider: 'binance' | 'traditional'`, `upstreamSymbol`, `category: 'crypto' | 'commodity' | 'index' | 'stock' | 'forex'`, `exchange`, `currency`).
2. Debounce en frontend (`250ms–300ms`) + cancelación de peticiones previas.
3. Permitir abrir cualquier resultado directamente en el gráfico o añadirlo a la watchlist de **Aries** sin reiniciar ni editar código.

---

## 5. Verificación (Quality Gate 2)
- Tests de integración validando respuestas normalizadas para `BTCUSDT`, `GOLD`, `USOIL` y `SP500`:
  - `candles.length > 0`
  - `time` estrictamente creciente (`candles[i].time > candles[i-1].time`)
  - cero duplicados y cero `NaN` en `open`, `high`, `low`, `close`
- Test del buscador dinámico devolviendo resultados coherentes (ej. `ETH`, `NASDAQ`, `SILVER`) y degradando con elegancia ante error de upstream.

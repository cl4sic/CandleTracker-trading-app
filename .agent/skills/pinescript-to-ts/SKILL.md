---
name: pinescript-to-ts
description: Reglas matemáticas exactas para portar indicadores de Pine Script v5/v6 a TypeScript de alto rendimiento en Aries, incluyendo K-Means en Web Worker, divergencias sin repintado y migración fiel de ML RSI + Div [BackQuant] y AO_Norm+ADX.
---

# Skill: Pine Script v5/v6 -> TypeScript Quant Engine (Aries)

Esta skill define las reglas matemáticas, de ejecución temporal y de rendimiento obligatorias para portar indicadores de TradingView Pine Script a TypeScript en **Aries**.

## 0. Fuente de verdad obligatoria antes de migrar
Antes de escribir o modificar los indicadores base de **Aries**, lee íntegramente:
- `docs/pinescript_sources/ml_rsi_backquant.pine`
- `docs/pinescript_sources/ao_norm_adx.pine`

Si alguno de esos archivos no contiene código Pine Script válido (`//@version=` e `indicator(`/`study(`), **detente** y pide al usuario el código fuente original. Nunca asumas defaults o fórmulas que no figuren en el `.pine` ni en esta skill.

---

## 1. Semántica temporal y manejo de `na` (`NaN`)
1. **Orden cronológico estricto**: Los arrays de entrada (`open`, `high`, `low`, `close`, `volume`, `time`) representan barras ordenadas de `0` (más antigua) a `N - 1` (más reciente).
2. **`na` y `nz`**:
   - Representar `na` con `Number.NaN` (o `null` únicamente en la capa serializada hacia el gráfico, nunca dentro de cálculos intermedios de `Float64Array`).
   - Implementar `isNa(v)` como `!Number.isFinite(v)` y `nz(v, replacement = 0)` retornando `replacement` cuando `!Number.isFinite(v)`.
3. **Desplazamiento histórico `[k]`**: `series[i - k]` con comprobación de límite (`i - k >= 0`); en caso contrario devuelve `Number.NaN`.
4. **Sin lookahead**: Ninguna barra `i` puede leer valores de `j > i`, salvo la colocación retroactiva explícita de un pivote ya confirmado en `i` sobre su barra real `i - lbR`.

---

## 2. Reglas matemáticas exactas de primitivas (`ta.*`)

1. **SMA (`ta.sma(src, len)`)**:
   - Media aritmética de ventana deslizante de tamaño `len`. Si hay algún `NaN` dentro de la ventana `[i - len + 1, i]`, retorna `NaN` (comportamiento exacto de Pine Script).
2. **EMA (`ta.ema(src, len)`)**:
   - Multiplicador `alpha = 2 / (len + 1)`.
   - Primer valor válido en el primer bloque de `len` valores finitos consecutivos inicializado con su **SMA**; después `ema[i] = alpha * src[i] + (1 - alpha) * ema[i - 1]`. (Si `src[i]` es `NaN`, propaga según semántica del indicador).
3. **WMA (`ta.wma(src, len)`)**:
   - Pesos lineales `1, 2, ..., len`, divisor `len * (len + 1) / 2`: `sum_{k=0}^{len-1} (len - k) * src[i - k] / norm`. `NaN` si algún elemento de la ventana no es finito.
4. **RMA / Wilder's Smoothing (`ta.rma(src, len)`)**:
   - **Nunca sustituir por EMA**.
   - `alpha = 1 / len`.
   - `rma[i] = (rma[i - 1] * (len - 1) + src[i]) / len`.
   - Inicializar el primer valor válido con el **SMA** de los primeros `len` elementos finitos válidos.
5. **HMA (`ta.hma(src, len)`)**:
   - `halfLen = Math.max(1, Math.floor(len / 2))`, `sqrtLen = Math.max(1, Math.round(Math.sqrt(len)))`.
   - `hma = wma(2 * wma(src, halfLen) - wma(src, len), sqrtLen)`.
6. **DEMA / TEMA (`ta.dema`, `ta.tema`)**:
   - `dema = 2 * ema1 - ema(ema1, len)`.
   - `tema = 3 * ema1 - 3 * ema2 + ema(ema2, len)`.
7. **T3 (`t3(src, len, vFactor)`)**:
   - Si el script `.pine` usa Tillson T3, verificar el `vFactor` (típicamente `0.7`) y la cascada de 6 EMAs: `c1 = -a^3`, `c2 = 3a^2 + 3a^3`, `c3 = -6a^2 - 3a - 3a^3`, `c4 = 1 + 3a + a^3 + 3a^2` con `T3 = c1*e6 + c2*e5 + c3*e4 + c4*e3`.
8. **ALMA (`ta.alma(src, len, offset = 0, sigma)`)**:
   - `m = offset * (len - 1)` (en el script del usuario `offset = 0`).
   - `s = len / sigma`.
   - Para `j = 0 .. len - 1` (orden cronológico dentro de la ventana `[i - len + 1 + j]`):
     `w[j] = Math.exp(-Math.pow(j - m, 2) / (2 * s * s))`.
   - Normalizar dividiendo por `sum(w)`. Precomputar el kernel `w` una sola vez por combinación `(len, offset, sigma)`.
9. **LINREG (`ta.linreg(src, len, offset = 0)`)**:
   - Regresión lineal ordinaria sobre los últimos `len` puntos `(x = 0 .. len - 1)` evaluada en `x = (len - 1) - offset`.
10. **RSI (`ta.rsi(src, len)`)**:
    - `change = src[i] - src[i - 1]`.
    - `up = rma(Math.max(change, 0), len)`, `down = rma(Math.max(-change, 0), len)`.
    - Casos límite exactos de Pine: si `down === 0` y `up === 0` -> `50` (o verificar si `down === 0` -> `100`, `up === 0` -> `0`); fórmula estándar `100 - 100 / (1 + up / down)`.
11. **True Range & ADX (`ta.tr`, `ta.dmi` / `ta.adx`)**:
    - `tr[i] = i === 0 ? high[0] - low[0] : Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]))` (si `handle_na = false`, `tr[0]` puede ser `high[0] - low[0]` o `NaN` según el `.pine`; verificar en `ao_norm_adx.pine`).
    - `upMove = high[i] - high[i - 1]`, `downMove = low[i - 1] - low[i]`.
    - `plusDM = upMove > downMove && upMove > 0 ? upMove : 0`, `minusDM = downMove > upMove && downMove > 0 ? downMove : 0`.
    - `trRma = rma(tr, diLen)`, `plusDI = 100 * rma(plusDM, diLen) / trRma`, `minusDI = 100 * rma(minusDM, diLen) / trRma`.
    - `dx = (plusDI + minusDI) === 0 ? 0 : 100 * Math.abs(plusDI - minusDI) / (plusDI + minusDI)`.
    - `adx = rma(dx, adxLen)`.
12. **Awesome Oscillator (`ao`)**:
    - `hl2[i] = (high[i] + low[i]) / 2`.
    - `ao_raw = sma(hl2, 5) - sma(hl2, 34)`.
13. **Pivotes (`ta.pivothigh`, `ta.pivotlow`)**:
    - Confirmados en la barra `i`, pero el índice real del pivote es `p = i - lbR`.
    - Requiere que `p - lbL >= 0` y que todos los valores de `[p - lbL, i]` sean finitos.
    - Para `pivotlow`: estrictamente menor (o `<=` según definición Pine: en Pine `ta.pivotlow` exige `src[p] < src[k]` o `<=`? **Nota exacta de Pine**: todos los vecinos a la izquierda y derecha deben ser `>= src[p]` o `>` — comprobar tie-breaking exacto en `ml_rsi_backquant.pine`).
14. **Cruces (`ta.crossover`, `ta.crossunder`)**:
    - `crossover(a, b)` en `i`: `a[i] > b[i] && a[i - 1] <= b[i - 1]` (con ambos pares finitos).
    - `crossunder(a, b)` en `i`: `a[i] < b[i] && a[i - 1] >= b[i - 1]`.

---

## 3. Reglas específicas: `ML RSI + Div [BackQuant]`
1. **K-Means del ML RSI**:
   - Inicializar los **3 centroides** con percentiles lineales **25, 50 y 75** de la ventana de hasta `maxData` (3000) valores de RSI válidos.
   - Ejecutar el algoritmo K-Means dentro de un **Web Worker** dedicado (usando `Float64Array` transferibles si procede y cancelando trabajos obsoletos al cambiar rápido de activo/temporalidad) para no bloquear los 60fps del canvas.
   - Guardar convergencia con tolerancia `1e-9` (cuando el desplazamiento máximo de centroides `< 1e-9`) para evitar iteraciones innecesarias hasta `maxIter`.
   - Objetivo de rendimiento: cálculo completo sobre 3.000 velas en **`< 150ms`**.
2. **Divergencias sin repintado falso**:
   - `pivotlow(rsi, lbL, lbR)` se confirma en la barra `i`, pero el punto real del pivote pertenece a `i - lbR`.
   - Calcular `plBars` desde la última confirmación y validar `rangeMin <= plBars <= rangeMax`.
   - Dibujar línea desde `(prevBarPl, prevRsiPl)` hasta `(i - lbR, rsi[i - lbR])` con etiqueta `DIV+` (y simétricamente para `pivothigh` / `DIV-`, contrastando condiciones de precio y RSI exactas del `.pine`).
3. **Señales y configuración**:
   - Respetar al 100% los umbrales dinámicos, señales Long/Short (triángulos) y todo el bloque de parámetros editables presentes en `docs/pinescript_sources/ml_rsi_backquant.pine`.

---

## 4. Reglas específicas: `AO_Norm+ADX`
1. `ao_raw = sma(hl2, 5) - sma(hl2, 34)`.
2. `max_ao` DEBE usar el máximo absoluto de las `lookback` velas terminando en `i - 1` (`max_ao_raw[1]` en Pine), protegido contra `0` o `NaN` para evitar divisiones por cero o explosiones numéricas.
3. Normalización exacta a la banda `+/-75` conforme a `docs/pinescript_sources/ao_norm_adx.pine`.
4. Exponer tanto `adxVisual = adx * adxMulti` (trazado en el subpanel del gráfico) como `adxReal = adx` (mostrado en el crosshair / leyenda / ventana de datos).
5. Reproducir los marcadores/puntos aqua y amarillo sobre el ADX en los cruces de cero exactamente bajo la condición definida en el `.pine`.

---

## 5. Soporte para Scripts Propios del Usuario
- Todo script propio registrado en **Aries** implementa la interfaz declarativa `IndicatorPlugin` (`id`, `name`, `pane: 'overlay' | 'separate'`, `inputs: IndicatorParamSchema[]`, `compute(ctx, params): IndicatorResult`).
- Inyectar únicamente las primitivas seguras del motor quant en el contexto del script (sin acceso a `window`, red o DOM si se evalúan dinámicamente según `docs/SPEC.md`).

## 6. Verificación obligatoria (Vitest)
- Escribir tests unitarios por cada primitiva (`rma`, `alma`, `adx`, `pivothigh/low`, etc.) con series conocidas y casos límite (`NaN`, división por cero, ventanas cortas).
- Test de paridad barra por barra para `ML RSI + Div [BackQuant]` y `AO_Norm+ADX` respecto a la lógica de los `.pine`.
- Test de no-repintado verificando que al truncar el array en `k` y luego añadir barras `k+1..N`, los pivotes ya confirmados no cambian de coordenadas.
- Test de benchmark midiendo `< 150ms` para 3.000 velas en `ML RSI + Div [BackQuant]`.

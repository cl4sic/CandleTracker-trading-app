---
name: pinescript-to-ts
description: Reglas matemáticas exactas para portar indicadores de Pine Script v5/v6 a TypeScript de alto rendimiento
---

## Reglas obligatorias de equivalencia
1. **RMA (Wilder's Smoothing)**: Nunca sustituir por EMA. `rma[i] = (rma[i-1] * (len - 1) + src[i]) / len`, inicializando el primer valor válido con el SMA de los primeros `len` elementos.
2. **ALMA (`ta.alma(src, len, offset=0, sigma)`)**:
   - `m = offset * (len - 1)` (en el script del usuario `offset = 0`).
   - `s = len / sigma`.
   - Peso `w[j] = Math.exp(-Math.pow(j - m, 2) / (2 * s * s))`, normalizado por la suma total de pesos.
3. **K-Means del ML RSI**:
   - Inicializar los 3 centroides con percentiles lineales 25, 50 y 75 de la ventana de hasta `maxData` (3000) valores de RSI válidos.
   - Ejecutar en Web Worker para no bloquear los 60fps del canvas.
   - Guardar convergencia con tolerancia `1e-9` para evitar bucles innecesarios hasta `maxIter`.
4. **Divergencias sin repintado falso**:
   - `pivotlow(rsi, lbL, lbR)` se confirma en la barra `i`, pero el punto real del pivote pertenece a `i - lbR`.
   - Calcular `plBars` desde la última confirmación y validar `rangeMin <= plBars <= rangeMax`.
   - Dibujar línea desde `(prevBarPl, prevRsiPl)` hasta `(i - lbR, rsi[i - lbR])` con etiqueta `DIV+` / `DIV-`.
5. **AO Normalizado + ADX**:
   - `ao_raw = sma(hl2, 5) - sma(hl2, 34)`.
   - `max_ao` DEBE usar el máximo absoluto de las `lookback` velas terminando en `i - 1` (`max_ao_raw[1]`), protegido contra `0` o `NaN`.
   - Exponer tanto `adxVisual = adx * adxMulti` (trazado en gráfico) como `adxReal = adx` (mostrado en el crosshair/leyenda).
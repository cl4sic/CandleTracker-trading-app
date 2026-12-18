<div align="center">
  <img src="../frontend/public/favicon.svg" alt="CandleTracker Logo" width="72" height="72" />
  <h1>CandleTracker — Manual de Usuario</h1>
  <p>
    <strong>Guía completa de gráficos multi-mercado, indicadores, dibujos persistentes, alertas, scripts TypeScript, bots de estrategias y despliegue multiplataforma.</strong>
  </p>
  <p>
    <a href="USER_MANUAL.md">🇺🇸 English</a> &nbsp;·&nbsp; <a href="USER_MANUAL.es.md"><strong>🇪🇸 Español</strong></a> &nbsp;·&nbsp; <a href="../README.es.md">← Volver al README</a>
  </p>
</div>

---

> [!NOTE]
> Siguiendo la convención internacional de análisis técnico, los nombres estándar de indicadores y abreviaturas de trading (`SMA`, `EMA`, `RSI`, `MACD`, `Bollinger Bands`, `VWAP`, `Stochastic`, `AO`, `ADX`, `ATR`, `AO_Norm+ADX`, `Volume`, `Heikin Ashi`, `ROE`, `TP`/`SL`) se mantienen directamente en inglés.

---

## Índice

1. [Instalación y Plataformas](#1-instalación-y-plataformas)
2. [Vista General de la Interfaz](#2-vista-general-de-la-interfaz)
3. [Mercados, Watchlist y Feeds en Vivo](#3-mercados-watchlist-y-feeds-en-vivo)
4. [Gráficos, Escalas y Diseño Multi-Panel](#4-gráficos-escalas-y-diseño-multi-panel)
5. [Indicadores Base Incluidos (12 Indicadores)](#5-indicadores-base-incluidos-12-indicadores)
6. [Herramientas de Dibujo Persistentes y Deshacer/Rehacer](#6-herramientas-de-dibujo-persistentes-y-deshacerrehacer)
7. [Centro de Alertas y Webhooks](#7-centro-de-alertas-y-webhooks)
8. [Estudio de Scripts TypeScript](#8-estudio-de-scripts-typescript)
9. [Bots de Estrategias, Backtester y Optimizador H1/H2](#9-bots-de-estrategias-backtester-y-optimizador-h1h2)
10. [Paleta de Comandos y Atajos de Teclado](#10-paleta-de-comandos-y-atajos-de-teclado)
11. [Almacenamiento Local-First, Copia JSON y Extensiones Privadas](#11-almacenamiento-local-first-copia-json-y-extensiones-privadas)
12. [Resolución de Problemas y Seguridad](#12-resolución-de-problemas-y-seguridad)

---

## 1. Instalación y Plataformas

CandleTracker es una terminal financiera **local-first** sin dependencia de la nube y sin necesidad de API keys para visualizar mercados en tiempo real.

### Aplicación de Escritorio (Windows, Linux y macOS)

Descarga los instaladores autocontenidos desde **[GitHub Releases](https://github.com/cl4sic/CandleTracker-trading-app/releases/latest)**. Cada binario incluye Electron, el proxy de mercados Fastify y `node:sqlite` embebidos:

| Sistema Operativo | Formatos Disponibles | Carpeta Local de Datos (`userData`) |
| :--- | :--- | :--- |
| **Windows (`x64`)** | Instalador NSIS `.exe` y versión portable `.exe` | `%APPDATA%\CandleTracker` |
| **Linux (`x64`)** | `.AppImage` y paquete `.deb` | `~/.config/CandleTracker` |
| **macOS (`arm64` / `x64`)** | `.dmg` y `.zip` | `~/Library/Application Support/CandleTracker` |

> [!TIP]
> Desde la app de escritorio puedes abrir tu carpeta local de datos en cualquier momento con **`File → Open User Data Folder`**, y consultar este manual sin conexión desde **`Help → User Manual (EN / ES)`** o pulsando **`F1`** / **`?`**.

### Web Autoalojada y PWA Móvil

> [!NOTE]
> GitHub Releases publica **exclusivamente instaladores de escritorio** (no existen paquetes nativos `.apk` ni `.ipa` para móvil). Para usar CandleTracker en teléfono o tablet, ejecuta la versión web autoalojada y ábrela desde tu navegador móvil.

```bash
pnpm install
pnpm run build
CANDLETRACKER_FRONTEND_DIST=./frontend/dist node backend/dist/server.js
```

Abre `http://<tu-ip-o-dominio>:3001` en cualquier navegador de escritorio o móvil. Si lo sirves bajo **HTTPS** (o `http://localhost`), el navegador te permitirá usar **Instalar aplicación / Añadir a pantalla de inicio** con caché offline de PWA.

---

## 2. Vista General de la Interfaz

<p align="center">
  <img src="screenshots/desktop-chart.jpg" alt="Espacio de trabajo Desktop de CandleTracker" width="100%" />
</p>

1. **Barra Superior**:
   - **Botón de Buscador de Tickers** (`/`) — cambia de activo o fija símbolos en tu Watchlist.
   - **Temporalidades** (`15m`, `1h`, `4h`, `1D`, `1W`, `2W`, `1M`) — click directo o teclas `1`–`7`.
   - **Modo de Serie** — alterna entre **Velas**, **Heikin Ashi** y **Línea**.
   - **Controles de Escala** — **Normal / Log** (`L`) y **Auto** (`A`).
   - **Indicador de Estado en Vivo** (`VIVO` / `POLL` / `SYNC` / `OFFLINE`) — muestra el estado del stream; haz clic sobre él para refrescar velas y reconectar manualmente.
   - **Espacios y Herramientas** — **Bots**, **Indicadores**, **Scripts**, **Alertas**, **Paleta de Comandos (`Ctrl+K`)**, **Manual (`?`)**, **Idioma (`EN` / `ES`)**, **Exportar / Importar JSON** y botón para mostrar u ocultar la **Watchlist**.
   - **Precio en Vivo en el Título** — la pestaña del navegador o ventana de escritorio muestra `<SÍMBOLO> <PRECIO> (<TEMPORALIDAD>) · CandleTracker` en tiempo real.
2. **Barra Izquierda de Dibujo** *(Escritorio)* / **Panel Inferior de Dibujos** *(Móvil)* — herramientas persistentes `ISeriesPrimitive`, Imán OHLC (`M`), visibilidad global, Deshacer/Rehacer y borrado.
3. **Lienzo Multi-Panel Central** — motor TradingView `lightweight-charts` v5 con leyendas interactivas, maximizar/restaurar paneles y barra flotante contextual para dibujos seleccionados.
4. **Barra Lateral de Watchlist** *(Escritorio)* / **Cajón de Watchlist** *(Móvil)* — cotización y variación diaria `%` en tiempo real.

---

## 3. Mercados, Watchlist y Feeds en Vivo

CandleTracker conecta con fuentes públicas en tiempo real **sin necesidad de API keys**:

| Tipo de Mercado | Proveedor | Ejemplos de Símbolos | Mecanismo en Tiempo Real |
| :--- | :--- | :--- | :--- |
| **Criptomonedas Spot** | Binance REST + WebSocket | `BTCUSDT`, `ETHUSDT`, `SOLUSDT` | WebSocket directo `@kline` con rotación de espejos, reconexión exponencial y relleno de huecos |
| **Materias Primas, Índices, ETFs y Acciones** | Proxy Yahoo Finance (Fastify) | `GOLD` (`GC=F`), `USOIL` (`CL=F`), `SP500` (`^GSPC`), `QQQ`, `NVDA` | Relay WebSocket en backend + caché TTL + coalescencia por periodo (sin velas duplicadas en tiempo real) |

### Buscar y Gestionar tu Watchlist

1. Pulsa el botón del símbolo arriba a la izquierda o la tecla **`/`**.
2. Escribe cualquier ticker, nombre o alias (ej. `BTC`, `ORO`/`GOLD`, `USOIL`, `SP500`, `NASDAQ`, `NVDA`, `ETHUSDT`).
3. Navega con **`↑` / `↓`** y pulsa **`Enter`** para cargar el gráfico, o pulsa **`+ Watchlist`** para añadirlo a favoritos.
4. Usa el icono de papelera sobre cualquier fila para quitarlo (siempre se conserva al menos un activo).

### Estados del Feed en Vivo

- **`VIVO`** *(verde)* — Conexión WebSocket en tiempo real activa.
- **`POLL`** *(azul)* — Modo de respaldo automático por sondeo REST.
- **`SYNC`** *(ámbar)* — Conectando o reconectando al proveedor.
- **`OFFLINE`** *(rojo)* — Sin conexión a internet; tus dibujos y datos locales siguen disponibles. Pulsa la insignia (o **Reintentar** en la pantalla de error) al recuperar la red.

---

## 4. Gráficos, Escalas y Diseño Multi-Panel

### Modos de Serie
- **Velas**: Velas OHLC estándar (alcistas `#009688` y bajistas `#F44336`).
- **Heikin Ashi**: Velas suavizadas calculadas de forma determinista sobre los datos OHLC.
- **Línea**: Línea de cierre limpia para lectura macro.

### Escala Normal / Logarítmica Aislada
- Pulsa **`Normal` / `Log`** (o la tecla **`L`**) para cambiar de escala.
- La escala logarítmica se aplica **únicamente al Panel `0` de precio**, manteniendo lineales y sin deformaciones todos los subpaneles de osciladores (`RSI`, `AO`, `MACD`, `ADX`, etc.).

### Zoom Libre vs. Autoajuste (`Auto`)
- **`Auto`** (`A`) está **desactivado por defecto** para ofrecer zoom y desplazamiento vertical completamente libre al estilo TradingView.
- Activa **`Auto`** si deseas encuadre vertical automático continuo.
- Haz doble click en el eje de precios o pulsa **Ajustar vista** para recentrar el gráfico en cualquier momento.

### Gestión de Paneles y Solapamiento con Doble Eje
- **Maximizar cualquier panel**: Haz doble click sobre el gráfico de precio o sobre cualquier subpanel de indicador (o usa el icono de expandir) para abrirlo a pantalla completa; repite doble click o pulsa **`Esc`** para volver a la vista normal.
- **Reordenar paneles**: Usa las flechas **`↑` / `↓`** en la leyenda de cada subpanel o dentro del gestor de Indicadores.
- **Solapar indicadores (Doble Eje)**: Haz clic en el icono de capas en la leyenda de un subpanel (o selecciona un panel anfitrión en **Indicadores**) para superponer dos osciladores en un mismo panel con ejes **Izquierdo** y **Derecho** independientes. Pulsa la insignia **`Izq` / `Der`** para intercambiar ejes, o **`Separar`** para devolverlo a su propio panel.

---

## 5. Indicadores Base Incluidos (12 Indicadores)

Abre **Indicadores** desde la barra superior (o añádelos al vuelo con **`Ctrl+K`**). Utiliza el buscador superior dentro del modal para filtrar al instante.

| Indicador | Panel | Descripción y Parámetros Clave |
| :--- | :--- | :--- |
| **`AO_Norm+ADX`** | Subpanel | Awesome Oscillator normalizado a `±75` con máximo histórico previo (`max_ao_raw[1]`), superpuesto con ADX escalado visualmente (`Visual ADX Multiplier`) mostrando el **Real ADX** exacto en la leyenda. Incluye 4 señales para alertas y bots (`changeToGreen`, `changeToRed`, `ao_crossUp`, `ao_crossDown`). |
| **`SMA`** | Overlay | Media móvil simple (`Length`, `Source`, `Color`). |
| **`EMA`** | Overlay | Media móvil exponencial (`Length`, `Source`, `Color`). |
| **`Bollinger Bands`** | Overlay | Media central SMA con bandas superior e inferior por desviación estándar (`Length`, `StdDev Multiplier`, `Source`). |
| **`VWAP`** | Overlay | Precio promedio ponderado por volumen. |
| **`RSI`** | Subpanel | Relative Strength Index de Wilder (`Length`, `Source`, `Overbought`, `Oversold`, `Color`). |
| **`MACD`** | Subpanel | Línea MACD, línea Signal e histograma de momento (`Fast`, `Slow`, `Signal`). |
| **`Stochastic`** | Subpanel | Líneas `%K` y `%D` con suavizado y niveles configurables. |
| **`AO`** | Subpanel | Awesome Oscillator clásico de Bill Williams (`SMA 5 − SMA 34` de `HL2`). |
| **`ADX`** | Subpanel | Average Directional Index para medir fuerza tendencial (`ADX Smoothing`, `DI Length`). |
| **`ATR`** | Subpanel | Average True Range para medir volatilidad (`Length`). |
| **`Volume`** | Subpanel | Histograma de volumen coloreado según vela alcista o bajista. |

> [!TIP]
> Pulsa el icono de engranaje en cualquier leyenda activa para ajustar parámetros en vivo, definir un **Nombre visible personalizado** (por ejemplo, `EMA 200 Macro`) o pulsar **Restablecer valores por defecto**.

---

## 6. Herramientas de Dibujo Persistentes y Deshacer/Rehacer

Todos los dibujos se renderizan con `ISeriesPrimitive` en Lightweight Charts v5, conservando geometría exacta entre temporalidades y en escala Log, y se guardan por activo en `IndexedDB` + `SQLite`.

| Herramienta | Colocación | Uso Principal |
| :--- | :--- | :--- |
| **Puntero / Crosshair** | Modo por defecto | Inspeccionar precios OHLC, seleccionar dibujos y mover anclas |
| **Línea de tendencia** | 2 clicks (inicio → fin) | Soportes y resistencias diagonales exactos en escala Normal y Log |
| **Línea horizontal** | 1 click en nivel de precio | Niveles clave de soporte, resistencia y liquidez |
| **Línea vertical** | 1 click en fecha/vela | Marcar hitos temporales, noticias o aperturas |
| **Canal paralelo** | 3 clicks (base + ancho) | Canales tendenciales y rangos de precio |
| **Posición Long (TP / SL)** | Click en entrada y ajusta TP/SL | Cálculo visual de Stop Loss, Take Profit, `%` y ratio Riesgo/Beneficio (`R:R`) |
| **Posición Short (TP / SL)** | Click en entrada y ajusta TP/SL | Caja de operación en corto con tiradores interactivos |
| **Pincel / Trazo libre** | Click y arrastre | Bocetos libres anclados al gráfico |
| **Regla de medición** | 2 clicks (inicio → fin) | Mide variación en precio, `%`, número de velas y tiempo transcurrido |
| **Texto / Anotación** | 1 click → escribir nota | Notas persistentes fijadas a tiempo y precio exactos |

### Controles de Precisión y Edición
- **Imán OHLC (`M`)**: Ajusta automáticamente los puntos de anclaje al Open, High, Low o Close de la vela más cercana.
- **Barra Contextual Flotante**: Al seleccionar un dibujo puedes cambiar color, grosor (`1px`–`4px`), trazo (`Sólida`, `Guiones`, `Punteada`), editar texto, **Duplicar (`Ctrl+D`)**, **Bloquear/Desbloquear** o **Eliminar (`Supr`)**.
- **Visibilidad Global**: El icono del Ojo oculta temporalmente todos los dibujos sin borrarlos.
- **Historial de 50 Pasos (Deshacer / Rehacer)**: Pulsa **`Ctrl+Z`** / **`Ctrl+Shift+Z`** (o **`Ctrl+Y`**) para deshacer o rehacer cambios por activo, sincronizados automáticamente con SQLite.

---

## 7. Centro de Alertas y Webhooks

Abre **Alertas** desde la barra superior (o barra inferior en móvil) para crear reglas automáticas:

1. **Símbolo y Temporalidad**: Se preselecciona el activo y temporalidad actuales.
2. **Condición**:
   - **Precio cruza arriba de nivel** / **Precio cruza abajo de nivel**
   - **Señales de `AO_Norm+ADX`**: Cambio a Verde, Cambio a Rojo, Cruce Cero Arriba, Cruce Cero Abajo
   - **Indicador / Script Personalizado**: Dispara sobre señales booleanas exportadas por tus propios scripts TypeScript.
3. **Webhook Opcional**: Añade una URL de **Discord** o **Telegram** para recibir notificaciones externas con cualquier tipo de alerta.
4. **Sonido e Historial**: Activa o silencia el sonido Web Audio (`Sonido ON` / `Silenciado`), pausa/elimina reglas y consulta o marca como leídos los avisos en **Historial de Disparos**.

> Las alertas se evalúan en vivo en el gráfico abierto y también en segundo plano mediante el `AlertEngine` de Fastify mientras la app de escritorio (o tu servidor autoalojado) permanezca abierta.

---

## 8. Estudio de Scripts TypeScript

<p align="center">
  <img src="screenshots/desktop-scripts-editor.png" alt="Editor integrado de scripts TypeScript" width="85%" />
</p>

Abre **Scripts** para escribir, validar, medir el tiempo de cálculo y guardar indicadores propios en TypeScript compilados con **Sucrase** y ejecutados en un **Web Worker** dedicado.

### Firma Obligatoria

Cada script debe exportar una función `compute(ctx, params)`:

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
    pane: 'overlay' as const, // o 'separate'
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
      long: crossover(fast, slow),
      short: crossunder(fast, slow),
    },
  };
}
```

### Capacidades del Estudio
- **Primitivas TA estilo Pine** (`Float64Array`, seguras frente a `NaN`): `sma`, `ema`, `wma`, `rma`, `hma`, `dema`, `tema`, `t3`, `alma`, `linreg`, `stdev`, `vwma`, `mfi`, `stoch`, `rsi`, `tr`, `dirmov`, `adx`, `ao`, `highest`, `lowest`, `pivothigh`, `pivotlow`, `crossover`, `crossunder`, `valuewhen`, `barssince`, `fixnan`, `change`, `heikinAshi`.
- **Inputs Parametrizables**: Declara entradas `number`, `boolean`, `color` o `string` que aparecerán automáticamente editables en la configuración del indicador.
- **Salidas Avanzadas**: Compatible con `markers`, `divergences`, `candleColors`, `forceOverlay: true` (dibujar líneas sobre el Panel `0` de precio desde un script en subpanel) y tablas HUD `table` estilo Pine.
- **Consola de Validación**: Pulsa **Validar y Probar** para compilar, probar sobre las velas actuales, revisar errores por número de línea y medir la latencia antes de pulsar **Guardar y Aplicar al gráfico**.

---

## 9. Bots de Estrategias, Backtester y Optimizador H1/H2

Accede a **Bots** desde la barra superior (o pulsando **`B`**) para construir, simular, optimizar y automatizar estrategias.

### 1. Constructor de Estrategias
- **Activo y Temporalidad**: Elige cualquier símbolo de tu Watchlist y la temporalidad de ejecución (`15m`–`1M`).
- **Fuente de Señales**: Conecta cualquier indicador base (como `AO_Norm+ADX`) o script TypeScript propio y asigna sus señales booleanas de entrada **Long**, entrada **Short** y cierres opcionales por señal.
- **Filtros Multi-Temporalidad (MTF) y Confluencia**:
  - **Filtro HTF (Temporalidad Superior)**: Filtra entradas con `4h`, `1D` o `1W` utilizando **estrictamente velas cerradas** (cero *lookahead*). Admite modo **Alineado** (exige confirmación activa en HTF) o **No opuesto** (permite operar mientras HTF no señale la dirección contraria).
  - **Puertas de Confluencia**: Filtros opcionales de tendencia **SMA**, **ADX ascendente**, dirección de **AO** y expansión de volatilidad **BBWP**.

### 2. Gestión del Riesgo y Tamaño de Posición
- **Take Profit y Stop Loss**: Configura porcentajes fijos (o pon `TP = 0` para modo **Runner** cerrado por señal o stop).
- **Base de TP/SL**: Elige entre **`% de Precio`** y **`% de ROE (con apalancamiento)`**; la interfaz muestra automáticamente la equivalencia exacta cuando el apalancamiento es mayor que `1x`.
- **Gestión Avanzada**:
  - **Break-Even SL**: Mueve el Stop Loss automáticamente al precio de entrada al alcanzar tu objetivo inicial.
  - **TP Parcial + Runner en BE**: Toma beneficios parciales en un primer nivel y deja correr el resto sin riesgo.
  - **Trailing Stop**, **Apalancamiento**, **Comisiones**, **Slippage** y **Máximo de Posiciones Simultáneas** (operación única o múltiples entradas en paralelo).

### 3. Backtester sin Repintado y Overlay en Gráfico
- Selecciona una ventana rápida (`7d`, `30d`, `90d`, `180d`, `1Y`, `Todo`) o fechas exactas y pulsa **Simular Estrategia**.
- Evalúa **Beneficio Neto**, **Retorno %**, **Win Rate**, **Profit Factor**, **Max Drawdown**, comparación frente a **Buy & Hold**, **Curva de Capital y Drawdown interactiva** y tabla filtrable de operaciones.
- Pulsa **Ver en gráfico** (o haz clic sobre cualquier operación) para dibujar todas las entradas y salidas directamente en el gráfico en vivo, con una píldora superior para volver al instante a Bots.

### 4. Optimizador Combinatorio H1/H2
- Pulsa **Optimizar / Comparar** para ejecutar una búsqueda determinista en rejilla dentro del Web Worker (sin IA ni heurísticas opacas).
- El histórico se divide en **H1 (Muestra / In-Sample)** y **H2 (Fuera de Muestra / Out-of-Sample)** para detectar configuraciones robustas en ambos regímenes sin sobreajuste. Pulsa **Aplicar** en cualquier candidato del ranking para cargarlo y re-simularlo al momento.

### 5. Acciones en Vivo
- **Paper Trading**: Registra ejecuciones simuladas localmente sin arriesgar capital.
- **Alertas en App**: Dispara toasts y alertas sonoras en cada nueva señal confirmada al cierre de vela.
- **Webhooks JSON**: Envía mensajes estructurados a Discord, Telegram, 3Commas o endpoints propios con plantillas listas y botón **Probar Webhook**.
- **Ejecución API de Binance (Opcional)**: Envía órdenes Spot o Futuros USD-M con soporte para **Testnet**. Las credenciales se guardan localmente en la base SQLite de tu equipo y solo se envían a los endpoints oficiales de Binance.

> [!CAUTION]
> Valida siempre cualquier estrategia mediante Backtesting, Optimización H1/H2 fuera de muestra, Paper Trading y Binance Testnet antes de operar con capital real.

---

## 10. Paleta de Comandos y Atajos de Teclado

Pulsa **`Ctrl+K`** (Windows/Linux) o **`⌘+K`** (macOS) en cualquier pantalla para abrir la **Paleta de Comandos** y saltar a símbolos, temporalidades, modos de gráfico, herramientas de dibujo, indicadores, modales, cambio de idioma o copias de seguridad sin soltar el teclado.

| Atajo | Acción |
| :--- | :--- |
| **`Ctrl+K`** / **`⌘+K`** | Abrir / cerrar Paleta de Comandos |
| **`/`** | Abrir buscador dinámico de símbolos |
| **`1`** – **`7`** | Cambiar temporalidad (`1=15m`, `2=1h`, `3=4h`, `4=1D`, `5=1W`, `6=2W`, `7=1M`) |
| **`L`** | Alternar escala Normal / Logarítmica (Panel 0) |
| **`A`** | Alternar Autoajuste vertical (`Auto`) |
| **`F`** | Alternar Pantalla Completa del gráfico |
| **Doble click en panel** | Maximizar o restaurar el panel de precio o cualquier subpanel |
| **`M`** | Activar / desactivar Imán OHLC |
| **`Ctrl+Z`** / **`⌘+Z`** | Deshacer último cambio en dibujos |
| **`Ctrl+Shift+Z`** / **`Ctrl+Y`** | Rehacer cambio en dibujos |
| **`Ctrl+D`** / **`⌘+D`** | Duplicar dibujo seleccionado |
| **`Supr`** / **`Backspace`** | Eliminar dibujo seleccionado |
| **`B`** | Alternar entre Gráfico y Bots / Backtester |
| **`?`** / **`F1`** | Abrir Manual de Usuario y Atajos de Teclado |
| **`Esc`** | Cerrar modal/paleta, salir de pantalla completa o cancelar herramienta activa |

---

## 11. Almacenamiento Local-First, Copia JSON y Extensiones Privadas

### Sincronización Automática Local-First
Todos tus dibujos, watchlists, preferencias, indicadores activos, alertas y scripts propios se guardan al instante en `IndexedDB` y se sincronizan bidireccionalmente con `node:sqlite` mediante marcas de tiempo deterministas **Last-Write-Wins (LWW)**.

### Copias de Seguridad Portables en JSON
- **Exportar**: Pulsa el icono de **Descarga** en la barra superior (o **`File → Export Workspace JSON…`** en Escritorio) para descargar una copia completa `.json`.
- **Importar**: Pulsa el icono de **Subida** (o **`File → Import Workspace JSON…`**) para restaurar tu entorno en otro equipo o navegador.

### Scripts y Bots Privados Locales
Las versiones públicas incluyen únicamente los 12 indicadores base. Puedes cargar indicadores o bots privados localmente sin subirlos nunca a Git:
- **App de Escritorio**: Abre **`File → Open User Data Folder`** y coloca `personal-scripts.json` o `personal-bots.json` en esa carpeta (o créalos directamente desde los paneles **Scripts** y **Bots**).
- **Desarrollo Local**: Colócalos en `./personal/scripts.json` y `./personal/bots.json` (ignorados automáticamente por `.gitignore`).

---

## 12. Resolución de Problemas y Seguridad

### Windows SmartScreen ("Windows protegió su PC")
En compilaciones comunitarias sin firmar, Windows muestra un aviso azul de SmartScreen porque el ejecutable no está firmado por una Autoridad Certificadora de confianza de Microsoft.
1. Verifica la integridad del archivo contra **`SHA256SUMS.txt`** de la Release en GitHub (`certutil -hashfile <archivo.exe> SHA256`).
2. Pulsa **Más información → Ejecutar de todas formas**.

### macOS Gatekeeper ("La app está dañada / no se puede verificar")
En compilaciones sin firmar, tras verificar `SHA256SUMS.txt` (`shasum -a 256 <archivo>`), elimina el atributo de cuarentena:
```bash
xattr -cr /Applications/CandleTracker.app
```
O haz clic derecho sobre `CandleTracker.app` → **Abrir**.

### Feed Desconectado o Error al Cargar Velas
- Revisa el **Indicador de Estado en Vivo** en la barra superior. Haz clic sobre él (o pulsa **Reintentar** en el aviso del gráfico) para volver a cargar velas y reconectar al instante.
- Si un espejo WebSocket de Binance está restringido en tu red, CandleTracker rota automáticamente de espejo y recurre al relay/sondeo embebido del backend.

### Instalación PWA en Móvil
- La opción *Añadir a pantalla de inicio* con caché offline requiere servir la instancia autoalojada sobre **HTTPS** (o `http://localhost`). En HTTP local sobre IP de red, la interfaz móvil funciona igualmente dentro del navegador.

### Recuperación ante Errores Inesperados
- La interfaz completa está protegida por un **ErrorBoundary** automático (y Electron vigila cierres inesperados del proceso renderer). Ante cualquier fallo puntual, pulsa **Recargar terminal**: todos tus dibujos, scripts, alertas y bots permanecen a salvo en SQLite e IndexedDB.

import type { AppLanguage } from '@candletracker/shared';

export interface ManualTable {
  headers: readonly string[];
  rows: readonly (readonly string[])[];
}

export interface ManualSectionBlock {
  heading?: string;
  paragraphs?: readonly string[];
  bullets?: readonly string[];
  table?: ManualTable;
  tip?: string;
  code?: string;
}

export interface ManualChapter {
  id: string;
  title: string;
  summary: string;
  keywords: readonly string[];
  blocks: readonly ManualSectionBlock[];
}

export interface ShortcutEntry {
  keys: readonly string[];
  description: string;
  category: 'navigation' | 'chart' | 'drawings' | 'workspace';
}

export interface ManualContentBundle {
  chapters: readonly ManualChapter[];
  shortcuts: readonly ShortcutEntry[];
  shortcutCategories: Record<ShortcutEntry['category'], string>;
}

const EN_CONTENT: ManualContentBundle = {
  shortcutCategories: {
    navigation: 'Navigation & Search',
    chart: 'Chart & Scales',
    drawings: 'Drawing Tools & Editing',
    workspace: 'Workspaces & Help',
  },
  shortcuts: [
    { keys: ['Ctrl / ⌘', 'K'], description: 'Open Command Palette (symbols, indicators, tools, actions)', category: 'navigation' },
    { keys: ['/'], description: 'Open Symbol Search modal', category: 'navigation' },
    { keys: ['1', '–', '7'], description: 'Switch timeframe (1=15m, 2=1h, 3=4h, 4=1D, 5=1W, 6=2W, 7=1M)', category: 'chart' },
    { keys: ['L'], description: 'Toggle Normal / Logarithmic price scale (Pane 0)', category: 'chart' },
    { keys: ['A'], description: 'Toggle vertical Auto-Scale mode', category: 'chart' },
    { keys: ['F'], description: 'Toggle Fullscreen Chart mode', category: 'chart' },
    { keys: ['Double-Click'], description: 'Maximize or restore any chart or indicator pane', category: 'chart' },
    { keys: ['M'], description: 'Toggle OHLC Magnet snap for drawing anchors', category: 'drawings' },
    { keys: ['Ctrl / ⌘', 'Z'], description: 'Undo last drawing change (50-step per-symbol history)', category: 'drawings' },
    { keys: ['Ctrl / ⌘', 'Shift', 'Z'], description: 'Redo drawing change (also Ctrl+Y)', category: 'drawings' },
    { keys: ['Ctrl / ⌘', 'D'], description: 'Duplicate currently selected drawing', category: 'drawings' },
    { keys: ['Delete / Backspace'], description: 'Delete selected drawing', category: 'drawings' },
    { keys: ['Esc'], description: 'Close modal/palette, exit fullscreen, or cancel active drawing tool', category: 'workspace' },
    { keys: ['B'], description: 'Switch between Chart and Bots & Backtester workspace', category: 'workspace' },
    { keys: ['?'], description: 'Open User Manual & Keyboard Shortcuts', category: 'workspace' },
  ],
  chapters: [
    {
      id: 'getting-started',
      title: '1. Getting Started & Workspace',
      summary: 'Interface layout, top toolbar, live feed status, and Command Palette.',
      keywords: ['start', 'overview', 'layout', 'header', 'command palette', 'title', 'feed'],
      blocks: [
        {
          paragraphs: [
            'CandleTracker is a local-first, multi-market financial charting terminal inspired by TradingView. It runs natively on Desktop (Windows, Linux, macOS via Electron with embedded Fastify & SQLite) or as a self-hosted responsive Web PWA.',
          ],
          bullets: [
            'Top Header: Ticker search, timeframes (15m to 1M), series mode (Candles, Heikin Ashi, Line), Normal/Log scale, Auto-Scale, live feed indicator, Bots, Indicators, Scripts, Alerts, Command Palette (Ctrl+K), Manual (?), EN/ES language toggle, JSON backup, and Watchlist toggle.',
            'Left Toolbar (Desktop) / Bottom Drawer (Mobile): Persistent drawing tools, OHLC Magnet, visibility toggle, Undo/Redo, and clear controls.',
            'Center Canvas: Multi-pane Lightweight Charts v5 workspace with free zoom/pan, independent oscillator axes, and interactive hover legends.',
            'Right Sidebar: Live Watchlist with instant symbol switching and daily % change.',
          ],
          tip: 'Press Ctrl+K (or Cmd+K on macOS) anytime to jump directly to any symbol, timeframe, indicator, drawing tool, or panel without leaving the keyboard.',
        },
      ],
    },
    {
      id: 'markets-watchlist',
      title: '2. Markets, Watchlist & Live Feeds',
      summary: 'Crypto (Binance) and traditional markets (Yahoo Finance) with zero API keys.',
      keywords: ['markets', 'binance', 'yahoo', 'watchlist', 'btc', 'gold', 'sp500', 'usoil', 'live', 'offline'],
      blocks: [
        {
          paragraphs: [
            'CandleTracker connects to real-time public market feeds without requiring exchange API keys for charting:',
          ],
          table: {
            headers: ['Asset Class', 'Feed Provider', 'Examples', 'Live Mechanism'],
            rows: [
              ['Crypto Spot', 'Binance REST + WebSocket', 'BTCUSDT, ETHUSDT, SOLUSDT', 'Direct @kline WebSocket with automatic mirror fallback & gap backfill'],
              ['Commodities, Indices & Stocks', 'Yahoo Finance Proxy (Fastify)', 'GOLD (GC=F), USOIL (CL=F), SP500 (^GSPC), QQQ, NVDA', 'Backend WebSocket relay + TTL cache + timeframe period coalescing'],
            ],
          },
          bullets: [
            'Live Status Badge: Located in the top bar (LIVE / POLL / SYNC / OFFLINE). Click it at any time to manually refresh candles and reconnect the stream.',
            'Live Window Title: The browser tab or desktop window title updates in real time with the active symbol, price, and timeframe.',
            'Dynamic Search: Press / or click the ticker button to search across Binance Spot pairs and Yahoo Finance tickers, then click + Watchlist to pin favorites.',
          ],
        },
      ],
    },
    {
      id: 'charts-indicators',
      title: '3. Charts, Scales & Built-In Indicators',
      summary: 'Series modes, isolated Log scale, multi-pane layouts, and all 12 built-in indicators.',
      keywords: ['candles', 'heikin ashi', 'line', 'log', 'scale', 'auto', 'indicators', 'ao', 'adx', 'rsi', 'macd', 'sma', 'ema', 'vwap', 'bollinger', 'stochastic', 'atr', 'volume'],
      blocks: [
        {
          heading: 'Series Modes & Scales',
          bullets: [
            'Candles / Heikin Ashi / Line: Switch representation instantly from the top bar or Ctrl+K.',
            'Isolated Normal / Log Scale (L): Logarithmic scale applies strictly to Price Pane 0 while keeping oscillator sub-panes linear and undistorted.',
            'Auto-Scale (A): Disabled by default for free TradingView-style vertical drag/zoom; toggle Auto on to lock vertical auto-fitting.',
            'Maximize Any Pane: Double-click the price pane or any indicator pane (or click its expand icon) to focus full-height; double-click again or press Esc to restore.',
            'Pane Overlap & Dual Axes: Inside Indicators or on any sub-pane legend, merge two oscillators into the same pane with independent Left and Right Y-axes.',
          ],
        },
        {
          heading: 'Built-In Indicator Catalog (12 Base Indicators)',
          table: {
            headers: ['Indicator', 'Location', 'Key Highlights'],
            rows: [
              ['AO_Norm+ADX', 'Subpanel', 'Awesome Oscillator normalized to ±75 + visual scaled ADX & real ADX readout + 4 alert signals'],
              ['SMA / EMA', 'Overlay', 'Simple & Exponential Moving Averages with configurable source, length, and color'],
              ['Bollinger Bands', 'Overlay', 'Basis SMA with upper/lower standard deviation bands'],
              ['VWAP', 'Overlay', 'Volume-Weighted Average Price anchored cleanly across sessions'],
              ['RSI', 'Subpanel', 'Wilder Relative Strength Index with customizable overbought/oversold thresholds'],
              ['MACD', 'Subpanel', 'MACD line, signal line, and colored momentum histogram'],
              ['Stochastic', 'Subpanel', '%K and %D lines with configurable smoothing and bands'],
              ['AO', 'Subpanel', 'Standard Bill Williams Awesome Oscillator (SMA 5 − SMA 34 of HL2)'],
              ['ADX', 'Subpanel', 'Average Directional Index (+DI / -DI optional) for trend strength'],
              ['ATR', 'Subpanel', 'Average True Range volatility measure'],
              ['Volume', 'Subpanel', 'Up/down colored volume histogram synchronized with price bars'],
            ],
          },
          tip: 'You can rename any active indicator instance from its settings modal to keep multi-SMA or custom script legends clean and readable.',
        },
      ],
    },
    {
      id: 'drawings',
      title: '4. Persistent Drawing Tools & Undo/Redo',
      summary: 'Unlimited ISeriesPrimitive drawings, OHLC Magnet, Risk/Reward tools, and 50-step history.',
      keywords: ['drawing', 'trendline', 'hline', 'vline', 'channel', 'long', 'short', 'ruler', 'brush', 'text', 'magnet', 'undo', 'redo'],
      blocks: [
        {
          table: {
            headers: ['Tool', 'Anchors / Usage', 'Best For'],
            rows: [
              ['Trendline', '2 clicks (start → end)', 'Support/resistance diagonals accurate across Normal & Log scales'],
              ['Horizontal Line', '1 click at price level', 'Key price levels, breakout lines, and liquidity zones'],
              ['Vertical Line', '1 click at timestamp', 'Marking macro events, halvings, earnings, or session opens'],
              ['Parallel Channel', '3 clicks (base line + parallel offset)', 'Trend channels and mean-reversion ranges'],
              ['Long / Short Position', 'Click entry, adjust TP & SL handles', 'Visualizing Stop Loss, Take Profit, % distance, and Risk/Reward ratio'],
              ['Brush / Freehand', 'Click & drag path', 'Freeform chart notes, wave sketches, and patterns'],
              ['Measure Ruler', '2 clicks (start → end)', 'Measuring price delta, % change, bar count, and elapsed time'],
              ['Text / Note', '1 click → type inline note', 'Persistent thesis notes pinned to exact time and price'],
            ],
          },
          bullets: [
            'OHLC Magnet (M): Automatically snaps drawing anchors to the nearest candle Open, High, Low, or Close.',
            'Contextual Style Bar: Click any drawing to change color, line width (1–4px), line style (Solid/Dashed/Dotted), lock/unlock, duplicate (Ctrl+D), or delete (Del).',
            'Per-Symbol Persistence & History: Every drawing is stored in IndexedDB + SQLite per symbol, preserved across timeframes, with 50-step Undo/Redo (Ctrl+Z / Ctrl+Shift+Z).',
          ],
        },
      ],
    },
    {
      id: 'alerts',
      title: '5. Alerts Center & Webhooks',
      summary: 'Price cross alerts, indicator signals, audio chimes, and Discord/Telegram webhooks.',
      keywords: ['alerts', 'notifications', 'sound', 'webhook', 'discord', 'telegram', 'price cross'],
      blocks: [
        {
          paragraphs: [
            'Alerts are evaluated both in real time inside the active chart and in the background by the Fastify backend AlertEngine whenever the desktop app or server is running.',
          ],
          bullets: [
            'Supported Conditions: Price crosses above/below a target level, AO_Norm+ADX signals (Green, Red, Cross Zero Up/Down), and signals exported by any custom TypeScript script.',
            'Delivery Channels: Visual in-app toast notifications, toggleable Web Audio chime, unread badge counter, persistent trigger history, and optional Discord / Telegram Webhook URLs.',
            'Management: Pause/resume individual rules with one click, delete outdated rules, or mark all triggered events as read.',
          ],
        },
      ],
    },
    {
      id: 'scripts-studio',
      title: '6. TypeScript Script Studio',
      summary: 'Write, validate, and execute Pine-style quantitative indicators in a Web Worker.',
      keywords: ['scripts', 'typescript', 'pine', 'compute', 'worker', 'custom indicator', 'primitives'],
      blocks: [
        {
          paragraphs: [
            'CandleTracker includes a built-in TypeScript Indicator Editor powered by Sucrase and executed inside a dedicated Web Worker so heavy math never freezes the chart.',
          ],
          bullets: [
            'Required Entry Point: export function compute(ctx, params) returning { pane, plots, markers?, divergences?, table?, signals? }.',
            'Built-In TA Primitives: sma, ema, wma, rma, hma, dema, tema, t3, alma, linreg, stdev, vwma, mfi, stoch, rsi, tr, dirmov, adx, ao, highest, lowest, pivothigh, pivotlow, crossover, crossunder, valuewhen, barssince, fixnan, change, heikinAshi.',
            'Configurable Inputs: Define typed inputs (number, boolean, color, string) that automatically appear inside the live indicator settings modal.',
            'HUD Tables & Force Overlay: Scripts running in a subpanel can also plot overlay lines on the price chart (forceOverlay: true) or render a compact Pine-style HUD table.',
          ],
          code: `export function compute(ctx, params) {
  const len = Number(params.length ?? 20);
  const basis = ema(ctx.close, len);
  return {
    pane: 'overlay',
    plots: [
      { id: 'ema', title: \`EMA \${len}\`, style: 'line', color: '#2962FF', lineWidth: 2, data: ctx.toChartPoints(basis) }
    ],
    signals: {
      long: crossover(ctx.close, basis),
      short: crossunder(ctx.close, basis),
    },
  };
}`,
        },
      ],
    },
    {
      id: 'bots-backtester',
      title: '7. Strategy Bots, Backtester & Optimizer',
      summary: 'Zero-lookahead backtesting, multi-position execution, MTF filters, H1/H2 optimizer, and live actions.',
      keywords: ['bots', 'strategy', 'backtest', 'optimizer', 'h1', 'h2', 'tp', 'sl', 'break-even', 'partial', 'mtf', 'binance', 'webhook'],
      blocks: [
        {
          heading: 'Strategy & Risk Configuration',
          bullets: [
            'Signal Sources: Connect any built-in indicator or custom TypeScript script exposing boolean signal series (long, short, and optional exit signals).',
            'Risk Management: Configure Take Profit (or 0 for Runner mode), Stop Loss, TP/SL basis (% of Price vs % of ROE with leverage), Break-Even SL trigger, Partial TP + Auto-BE Runner, Trailing Stop, fees, slippage, and Max Concurrent Positions (single or parallel entries).',
            'Multi-Timeframe (MTF) & Confluence Filters: Gate entries using higher-timeframe alignment (4h / 1D / 1W in either "Aligned" or "Not Opposite" mode — strictly zero-lookahead using only closed HTF bars) plus optional SMA trend, ADX rising, AO sign, and BBWP volatility expansion filters.',
          ],
        },
        {
          heading: 'Backtesting, Chart Overlay & H1/H2 Optimizer',
          bullets: [
            'Backtest Simulation: Pick a quick date range (7d to 1Y / All) or custom dates and run inside the Web Worker to inspect Net Profit, Win Rate, Profit Factor, Max Drawdown, Buy & Hold comparison, interactive equity/drawdown chart, and full trade table.',
            'Inspect on Chart: Click "View on Chart" to plot every backtest entry/exit directly on the live chart and jump straight to any individual trade.',
            'Combinatorial H1/H2 Optimizer: Runs deterministic parameter grid search (no AI/LLM guesswork) split into In-Sample (H1) and Out-of-Sample (H2) halves to surface robust combinations without curve-fitting.',
            'Live Actions: Enable Paper Trading logs, in-app Alerts, JSON Webhooks (Discord/Telegram/3Commas presets), or optional Binance Spot/Futures execution (Testnet supported; API keys stored locally in SQLite).',
          ],
        },
      ],
    },
    {
      id: 'storage-platforms',
      title: '8. Backup, Desktop App & Mobile PWA',
      summary: 'Local-first sync, JSON export/import, Windows/Linux/macOS desktop builds, and self-hosted mobile PWA.',
      keywords: ['backup', 'export', 'import', 'json', 'sqlite', 'indexeddb', 'desktop', 'electron', 'mobile', 'pwa', 'smartscreen', 'gatekeeper'],
      blocks: [
        {
          heading: 'Local-First Storage & JSON Backup',
          bullets: [
            'Automatic Sync: Drawings, watchlist, preferences, indicator layouts, alerts, and custom scripts sync bidirectionally using Last-Write-Wins (LWW) between browser IndexedDB and backend node:sqlite.',
            'Export / Import JSON: Use the download/upload icons in the top bar (or File menu on Desktop) to export a portable full snapshot or restore it on another machine.',
          ],
        },
        {
          heading: 'Cross-Platform Deployment & Troubleshooting',
          bullets: [
            'Desktop Installers (Windows, Linux, macOS): Download self-contained installers from GitHub Releases. Your local database lives in your OS userData folder (open via File → Open User Data Folder).',
            'Mobile Web / PWA: There are no native .apk/.ipa binaries — access CandleTracker on phones/tablets by running the self-hosted web build and opening it in your mobile browser (HTTPS enables Add to Home Screen & offline shell caching).',
            'Windows SmartScreen / macOS Gatekeeper: On unsigned community builds, verify the installer hash against SHA256SUMS.txt, then choose "More info → Run anyway" on Windows or run xattr -cr /Applications/CandleTracker.app on macOS.',
            'Network Interruptions: If the internet drops, the status pill switches to OFFLINE/SYNC while drawings remain safe locally; click the status pill or Retry button once online to resync candles immediately.',
          ],
        },
      ],
    },
  ],
};

const ES_CONTENT: ManualContentBundle = {
  shortcutCategories: {
    navigation: 'Navegación y Búsqueda',
    chart: 'Gráfico y Escalas',
    drawings: 'Herramientas de Dibujo y Edición',
    workspace: 'Espacios de Trabajo y Ayuda',
  },
  shortcuts: [
    { keys: ['Ctrl / ⌘', 'K'], description: 'Abrir Paleta de Comandos (símbolos, indicadores, herramientas y acciones)', category: 'navigation' },
    { keys: ['/'], description: 'Abrir buscador dinámico de símbolos', category: 'navigation' },
    { keys: ['1', '–', '7'], description: 'Cambiar temporalidad (1=15m, 2=1h, 3=4h, 4=1D, 5=1W, 6=2W, 7=1M)', category: 'chart' },
    { keys: ['L'], description: 'Alternar escala Normal / Logarítmica (Panel 0)', category: 'chart' },
    { keys: ['A'], description: 'Activar o desactivar Autoajuste vertical (Auto)', category: 'chart' },
    { keys: ['F'], description: 'Activar o salir del modo Pantalla Completa del gráfico', category: 'chart' },
    { keys: ['Doble click'], description: 'Maximizar o restaurar el panel de precio o cualquier subpanel', category: 'chart' },
    { keys: ['M'], description: 'Activar o desactivar el Imán OHLC para anclas de dibujo', category: 'drawings' },
    { keys: ['Ctrl / ⌘', 'Z'], description: 'Deshacer el último cambio en dibujos (historial de 50 pasos por activo)', category: 'drawings' },
    { keys: ['Ctrl / ⌘', 'Shift', 'Z'], description: 'Rehacer cambio en dibujos (también Ctrl+Y)', category: 'drawings' },
    { keys: ['Ctrl / ⌘', 'D'], description: 'Duplicar el dibujo seleccionado', category: 'drawings' },
    { keys: ['Supr / Backspace'], description: 'Eliminar el dibujo seleccionado', category: 'drawings' },
    { keys: ['Esc'], description: 'Cerrar modal/paleta, salir de pantalla completa o cancelar herramienta activa', category: 'workspace' },
    { keys: ['B'], description: 'Alternar entre el Gráfico y el laboratorio de Bots y Backtesting', category: 'workspace' },
    { keys: ['?'], description: 'Abrir Manual de Usuario y Atajos de Teclado', category: 'workspace' },
  ],
  chapters: [
    {
      id: 'getting-started',
      title: '1. Primeros Pasos y Espacio de Trabajo',
      summary: 'Estructura de la interfaz, barra superior, estado del feed en vivo y Paleta de Comandos.',
      keywords: ['inicio', 'interfaz', 'barra', 'paleta', 'comandos', 'titulo', 'feed', 'empezar'],
      blocks: [
        {
          paragraphs: [
            'CandleTracker es una terminal financiera multi-mercado local-first inspirada en TradingView. Funciona de forma nativa en Escritorio (Windows, Linux y macOS mediante Electron con Fastify y SQLite embebidos) o como Web PWA responsiva autoalojada.',
          ],
          bullets: [
            'Barra Superior: Buscador de tickers, temporalidades (15m a 1M), modo de serie (Velas, Heikin Ashi, Línea), escala Normal/Log, Auto, indicador de estado en vivo, Bots, Indicadores, Scripts, Alertas, Paleta de Comandos (Ctrl+K), Manual (?), selector EN/ES, copia JSON y Watchlist.',
            'Barra Izquierda (Escritorio) / Panel Inferior (Móvil): Herramientas de dibujo persistentes, Imán OHLC, visibilidad, Deshacer/Rehacer y borrado.',
            'Lienzo Central: Motor Lightweight Charts v5 multi-panel con zoom libre, ejes independientes por oscilador y leyendas interactivas.',
            'Panel Derecho: Watchlist en tiempo real con cambio instantáneo de activo y variación porcentual.',
          ],
          tip: 'Pulsa Ctrl+K (o Cmd+K en macOS) en cualquier momento para saltar rápidamente a cualquier ticker, temporalidad, indicador, herramienta de dibujo o panel sin tocar el ratón.',
        },
      ],
    },
    {
      id: 'markets-watchlist',
      title: '2. Mercados, Watchlist y Feeds en Vivo',
      summary: 'Criptomonedas (Binance) y mercados tradicionales (Yahoo Finance) sin API keys.',
      keywords: ['mercados', 'binance', 'yahoo', 'watchlist', 'btc', 'oro', 'gold', 'sp500', 'usoil', 'vivo', 'offline'],
      blocks: [
        {
          paragraphs: [
            'CandleTracker se conecta a fuentes públicas en tiempo real sin necesidad de introducir claves API para graficar:',
          ],
          table: {
            headers: ['Clase de Activo', 'Proveedor', 'Ejemplos', 'Actualización en Vivo'],
            rows: [
              ['Cripto Spot', 'Binance REST + WebSocket', 'BTCUSDT, ETHUSDT, SOLUSDT', 'WebSocket @kline directo con rotación de espejos y relleno automático de huecos'],
              ['Materias Primas, Índices y Acciones', 'Proxy Yahoo Finance (Fastify)', 'GOLD (GC=F), USOIL (CL=F), SP500 (^GSPC), QQQ, NVDA', 'Relay WebSocket en backend + caché TTL + coalescencia por periodo sin duplicar velas'],
            ],
          },
          bullets: [
            'Indicador de Estado en Vivo: Visible en la cabecera (LIVE / POLL / SYNC / OFFLINE). Haz clic sobre él en cualquier momento para refrescar velas y reconectar manualmente.',
            'Precio en el Título de Ventana: La pestaña del navegador o la ventana de escritorio muestra el símbolo activo, el último precio y la temporalidad en tiempo real.',
            'Buscador Dinámico: Pulsa / o haz clic en el botón del ticker para buscar pares de Binance y tickers de Yahoo Finance; pulsa + Watchlist para fijarlos.',
          ],
        },
      ],
    },
    {
      id: 'charts-indicators',
      title: '3. Gráficos, Escalas e Indicadores Base',
      summary: 'Modos de serie, escala Log aislada, solapamiento multi-eje y los 12 indicadores base.',
      keywords: ['velas', 'heikin ashi', 'linea', 'log', 'escala', 'auto', 'indicadores', 'ao', 'adx', 'rsi', 'macd', 'sma', 'ema', 'vwap', 'bollinger', 'stochastic', 'atr', 'volume'],
      blocks: [
        {
          heading: 'Modos de Serie y Escalas',
          bullets: [
            'Velas / Heikin Ashi / Línea: Cambia la representación al instante desde la barra superior o con Ctrl+K.',
            'Escala Normal / Log aislada (L): El modo logarítmico se aplica exclusivamente al Panel 0 de precio, manteniendo lineales todos los subpaneles de osciladores.',
            'Autoajuste vertical (A): Desactivado por defecto para permitir zoom y arrastre vertical libre estilo TradingView; actívalo si prefieres encuadre automático.',
            'Maximizar cualquier panel: Haz doble click en el gráfico de precio o en cualquier indicador (o usa el icono de expandir) para verlo a pantalla completa; repite doble click o pulsa Esc para restaurar.',
            'Solapamiento y Doble Eje: Desde el gestor de Indicadores o la leyenda del subpanel puedes solapar dos osciladores en un mismo panel con ejes Izquierdo y Derecho independientes.',
          ],
        },
        {
          heading: 'Catálogo de Indicadores Base (12 Indicadores)',
          table: {
            headers: ['Indicador', 'Ubicación', 'Descripción'],
            rows: [
              ['AO_Norm+ADX', 'Subpanel', 'Awesome Oscillator normalizado a ±75 + ADX escalado visual y lectura de ADX real + 4 señales de alerta'],
              ['SMA / EMA', 'Overlay', 'Medias móviles Simple y Exponencial con fuente, longitud y color configurables'],
              ['Bollinger Bands', 'Overlay', 'Media SMA central con bandas superior e inferior por desviación estándar'],
              ['VWAP', 'Overlay', 'Precio promedio ponderado por volumen'],
              ['RSI', 'Subpanel', 'Relative Strength Index de Wilder con niveles de sobrecompra y sobreventa'],
              ['MACD', 'Subpanel', 'Línea MACD, señal e histograma de momento'],
              ['Stochastic', 'Subpanel', 'Líneas %K y %D con suavizado y bandas configurables'],
              ['AO', 'Subpanel', 'Awesome Oscillator clásico de Bill Williams (SMA 5 − SMA 34 sobre HL2)'],
              ['ADX', 'Subpanel', 'Average Directional Index para medir fuerza tendencial'],
              ['ATR', 'Subpanel', 'Average True Range para medir volatilidad por vela'],
              ['Volume', 'Subpanel', 'Histograma de volumen coloreado según dirección de la vela'],
            ],
          },
          tip: 'Los nombres técnicos estándar de los indicadores se mantienen en inglés para respetar la nomenclatura internacional de trading. Puedes renombrar cualquier instancia activa en su ventana de parámetros.',
        },
      ],
    },
    {
      id: 'drawings',
      title: '4. Dibujos Persistentes y Deshacer/Rehacer',
      summary: 'Herramientas ISeriesPrimitive ilimitadas, Imán OHLC, posiciones Long/Short e historial de 50 pasos.',
      keywords: ['dibujo', 'tendencia', 'horizontal', 'vertical', 'canal', 'long', 'short', 'regla', 'pincel', 'texto', 'iman', 'deshacer', 'rehacer'],
      blocks: [
        {
          table: {
            headers: ['Herramienta', 'Uso / Anclas', 'Aplicación principal'],
            rows: [
              ['Línea de tendencia', '2 clicks (inicio → fin)', 'Soportes y resistencias dinámicas precisas en escala Normal y Log'],
              ['Línea horizontal', '1 click en el nivel', 'Niveles clave de precio, rupturas y zonas de liquidez'],
              ['Línea vertical', '1 click en la fecha', 'Marcar eventos macro, halvings, resultados o aperturas'],
              ['Canal paralelo', '3 clicks (base + desplazamiento)', 'Canales tendenciales y rangos de reversión'],
              ['Posición Long / Short', 'Click en entrada y ajusta TP / SL', 'Visualizar Stop Loss, Take Profit, distancia % y ratio Riesgo/Beneficio'],
              ['Pincel / Trazo libre', 'Click y arrastre', 'Anotaciones rápidas, ondas y bocetos sobre el gráfico'],
              ['Regla de medición', '2 clicks (inicio → fin)', 'Medir variación de precio, %, número de velas y tiempo transcurrido'],
              ['Texto / Anotación', '1 click → escribir nota', 'Notas persistentes fijadas a una fecha y precio exactos'],
            ],
          },
          bullets: [
            'Imán OHLC (M): Ajusta automáticamente las anclas de dibujo al Open, High, Low o Close más cercano de la vela.',
            'Barra Contextual de Estilo: Selecciona cualquier dibujo para cambiar color, grosor (1–4px), estilo de trazo (Sólida/Guiones/Punteada), bloquear, duplicar (Ctrl+D) o borrar (Supr).',
            'Persistencia e Historial por Activo: Todos los dibujos se guardan por símbolo en IndexedDB + SQLite, se adaptan al cambiar de temporalidad y cuentan con 50 pasos de Deshacer/Rehacer (Ctrl+Z / Ctrl+Shift+Z).',
          ],
        },
      ],
    },
    {
      id: 'alerts',
      title: '5. Centro de Alertas y Webhooks',
      summary: 'Alertas por cruce de precio, señales de indicadores, sonido y envío a Discord/Telegram.',
      keywords: ['alertas', 'notificaciones', 'sonido', 'webhook', 'discord', 'telegram', 'cruce', 'precio'],
      blocks: [
        {
          paragraphs: [
            'Las alertas se evalúan en tiempo real sobre el gráfico activo y también en segundo plano mediante el AlertEngine del backend mientras la app de escritorio o servidor esté abierto.',
          ],
          bullets: [
            'Condiciones disponibles: Cruce de precio por encima o por debajo de un nivel, señales de AO_Norm+ADX (Verde, Rojo, Cruce Cero Arriba/Abajo) y señales exportadas por cualquier script TypeScript propio.',
            'Canales de aviso: Notificaciones toast en pantalla, alerta sonora Web Audio activable/silenciable, contador de no leídas, historial persistente y Webhooks opcionales de Discord o Telegram.',
            'Gestión: Pausa o reactiva reglas individuales en un click, elimina reglas antiguas o marca todo el historial como leído.',
          ],
        },
      ],
    },
    {
      id: 'scripts-studio',
      title: '6. Estudio de Scripts TypeScript',
      summary: 'Crea, valida y ejecuta indicadores cuantitativos estilo Pine Script en un Web Worker.',
      keywords: ['scripts', 'typescript', 'pine', 'compute', 'worker', 'indicador personalizado', 'primitivas'],
      blocks: [
        {
          paragraphs: [
            'CandleTracker integra un editor de indicadores en TypeScript compilado en vivo con Sucrase y ejecutado en un Web Worker dedicado para no bloquear nunca la fluidez del gráfico.',
          ],
          bullets: [
            'Función obligatoria: export function compute(ctx, params) devolviendo { pane, plots, markers?, divergences?, table?, signals? }.',
            'Primitivas TA incluidas: sma, ema, wma, rma, hma, dema, tema, t3, alma, linreg, stdev, vwma, mfi, stoch, rsi, tr, dirmov, adx, ao, highest, lowest, pivothigh, pivotlow, crossover, crossunder, valuewhen, barssince, fixnan, change y heikinAshi.',
            'Inputs parametrizables: Define parámetros (number, boolean, color, string) editables en vivo desde el panel de configuración del indicador.',
            'Tablas HUD y Force Overlay: Un script en subpanel puede además dibujar series sobre el precio (forceOverlay: true) y mostrar tablas HUD estilo Pine.',
          ],
          code: `export function compute(ctx, params) {
  const len = Number(params.length ?? 20);
  const basis = ema(ctx.close, len);
  return {
    pane: 'overlay',
    plots: [
      { id: 'ema', title: \`EMA \${len}\`, style: 'line', color: '#2962FF', lineWidth: 2, data: ctx.toChartPoints(basis) }
    ],
    signals: {
      long: crossover(ctx.close, basis),
      short: crossunder(ctx.close, basis),
    },
  };
}`,
        },
      ],
    },
    {
      id: 'bots-backtester',
      title: '7. Bots de Estrategias, Backtester y Optimizador',
      summary: 'Simulación sin repintado, entradas en paralelo, filtros MTF, optimizador H1/H2 y acciones en vivo.',
      keywords: ['bots', 'estrategia', 'backtest', 'optimizador', 'h1', 'h2', 'tp', 'sl', 'break-even', 'parcial', 'mtf', 'binance', 'webhook'],
      blocks: [
        {
          heading: 'Configuración de Estrategia y Riesgo',
          bullets: [
            'Fuentes de señal: Conecta cualquier indicador base o script TypeScript que exponga señales booleanas (long, short y opcionalmente señales de cierre).',
            'Gestión del Riesgo: Configura Take Profit (o 0 para modo Runner), Stop Loss, modo de cálculo (% de Precio o % de ROE con apalancamiento), Break-Even automático, TP Parcial + Runner en BE, Trailing Stop, comisiones, slippage y Máximo de Posiciones Simultáneas (única o paralelas).',
            'Filtros Multi-Temporalidad (MTF) y Confluencia: Filtra entradas usando temporalidades superiores (4h / 1D / 1W en modo "Alineado" o "No opuesto", estrictamente sin lookahead usando solo velas cerradas) más filtros opcionales de SMA, ADX ascendente, AO y expansión de BBWP.',
          ],
        },
        {
          heading: 'Backtesting, Overlay en Gráfico y Optimizador H1/H2',
          bullets: [
            'Simulación histórica: Selecciona un rango rápido (7d a 1Y / Todo) o fechas personalizadas y ejecuta en Web Worker para analizar Beneficio Neto, Win Rate, Profit Factor, Drawdown Máximo, comparación contra Buy & Hold, curva interactiva y tabla de operaciones.',
            'Inspeccionar en el Gráfico: Pulsa "Ver en gráfico" para dibujar todas las entradas y salidas sobre las velas y saltar directamente a cualquier trade.',
            'Optimizador Combinatorio H1/H2: Ejecuta búsqueda determinista en rejilla (sin IA) dividida en muestra (H1) y fuera de muestra (H2) para detectar parámetros robustos sin sobreajuste.',
            'Acciones en Vivo: Activa modo Paper Trading, alertas integradas, Webhooks JSON (plantillas Discord/Telegram/3Commas) o ejecución opcional en Binance Spot/Futures (soporta Testnet; credenciales guardadas localmente en SQLite).',
          ],
        },
      ],
    },
    {
      id: 'storage-platforms',
      title: '8. Copias de Seguridad, App Desktop y PWA Móvil',
      summary: 'Sincronización local-first, Exportar/Importar JSON, instaladores Desktop y uso en móvil.',
      keywords: ['copia', 'backup', 'exportar', 'importar', 'json', 'sqlite', 'indexeddb', 'escritorio', 'desktop', 'electron', 'movil', 'pwa', 'smartscreen', 'gatekeeper'],
      blocks: [
        {
          heading: 'Persistencia Local-First y Copia JSON',
          bullets: [
            'Sincronización automática: Dibujos, watchlist, preferencias, indicadores activos, alertas y scripts propios se sincronizan mediante Last-Write-Wins (LWW) entre IndexedDB y node:sqlite.',
            'Exportar / Importar JSON: Usa los botones de descarga/subida de la cabecera (o el menú File en Escritorio) para respaldar todo tu workspace o migrarlo a otro equipo.',
          ],
        },
        {
          heading: 'Multiplataforma y Resolución de Problemas',
          bullets: [
            'Instaladores de Escritorio (Windows, Linux y macOS): Descarga ejecutables autocontenidos desde GitHub Releases. Tu base de datos local se guarda en la carpeta userData del sistema (accesible en File → Open User Data Folder).',
            'Web Móvil / PWA: No existen binarios nativos .apk/.ipa; para usarlo en teléfono o tablet abre tu instancia autoalojada desde el navegador móvil (con HTTPS puedes añadirlo a pantalla de inicio con caché offline).',
            'Windows SmartScreen / macOS Gatekeeper: En compilaciones comunitarias sin firmar, verifica primero el hash en SHA256SUMS.txt; en Windows pulsa "Más información → Ejecutar de todas formas" y en macOS ejecuta xattr -cr /Applications/CandleTracker.app.',
            'Cortes de red: Si se pierde la conexión, el indicador superior pasa a OFFLINE/SYNC manteniendo seguros todos tus dibujos; haz clic en el indicador o en Reintentar cuando vuelva la red para resincronizar las velas.',
          ],
        },
      ],
    },
  ],
};

export function getManualContent(language: AppLanguage): ManualContentBundle {
  return language === 'es' ? ES_CONTENT : EN_CONTENT;
}

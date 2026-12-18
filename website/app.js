const REPO = 'cl4sic/CandleTracker-trading-app';
const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;
const RELEASES_API = `https://api.github.com/repos/${REPO}/releases/latest`;
const FALLBACK_VERSION = 'v2.1.1';

const SHOTS = [
  {
    id: 'chart',
    src: './assets/screenshots/chart-workspace.png',
    portrait: false,
    titleKey: 'shots.chart.tab',
    captionKey: 'shots.chart.caption',
  },
  {
    id: 'backtest',
    src: './assets/screenshots/bots-backtest.png',
    portrait: false,
    titleKey: 'shots.backtest.tab',
    captionKey: 'shots.backtest.caption',
  },
  {
    id: 'bots',
    src: './assets/screenshots/bots-config.png',
    portrait: false,
    titleKey: 'shots.bots.tab',
    captionKey: 'shots.bots.caption',
  },
  {
    id: 'indicators',
    src: './assets/screenshots/indicators-modal.png',
    portrait: false,
    titleKey: 'shots.indicators.tab',
    captionKey: 'shots.indicators.caption',
  },
  {
    id: 'scripts',
    src: './assets/screenshots/scripts-editor.png',
    portrait: false,
    titleKey: 'shots.scripts.tab',
    captionKey: 'shots.scripts.caption',
  },
  {
    id: 'search',
    src: './assets/screenshots/symbol-search.png',
    portrait: false,
    titleKey: 'shots.search.tab',
    captionKey: 'shots.search.caption',
  },
  {
    id: 'mobile',
    src: './assets/screenshots/mobile-pwa.png',
    portrait: true,
    titleKey: 'shots.mobile.tab',
    captionKey: 'shots.mobile.caption',
  },
];

const I18N = {
  en: {
    pageTitle: 'CandleTracker — Open-Source Market & Quant Trading Terminal',
    nav: {
      showcase: 'Showcase',
      features: 'Features',
      download: 'Download',
      security: 'Security',
      pwa: 'Web & Mobile',
      faq: 'FAQ',
      getApp: 'Download',
    },
    hero: {
      badgeOpen: '100% Open Source · GNU AGPLv3',
      badgeLocal: 'Local-First · Zero Telemetry',
      title: 'Pro-grade charting &amp; <span class="gradient-text">quant backtesting</span> on your own machine.',
      subtitle:
        'Real-time Binance & Yahoo Finance feeds with zero API keys, unlimited persistent drawings, in-app TypeScript indicator studio, and zero-lookahead strategy bots — packaged as a fast Electron desktop app for Windows, Linux & macOS.',
      downloadCta: 'Download for Desktop',
      downloadForOs: 'Download for {os} · {ver}',
      viewSource: 'View Source on GitHub',
      metaDefault: 'Windows (.exe) · Linux (.AppImage / .deb) · macOS (.dmg / .zip)',
      allPlatforms: 'All platforms & SHA-256',
    },
    stats: {
      candles: 'Candles / series',
      apiKeys: 'API keys needed',
      primitives: 'Pine-style TA primitives',
      undo: 'Per-symbol Undo / Redo',
      local: 'Local SQLite + IndexedDB',
    },
    ui: {
      zoom: 'Zoom',
      fullscreen: 'Fullscreen',
      copy: 'Copy',
      copied: 'Copied!',
    },
    showcase: {
      kicker: 'INTERACTIVE PRODUCT TOUR',
      title: 'Built for technical traders & quant builders',
      subtitle:
        'Every screenshot below is captured live at 2× Retina resolution directly from CandleTracker using built-in public indicators and sample strategies. Click any screen to inspect full size.',
    },
    shots: {
      chart: {
        tab: 'Multi-Pane Chart',
        meta: 'Log scale · Drawings · Dual-axis',
        caption:
          'Lightweight Charts v5 multi-pane layout with isolated Logarithmic price scale, persistent parallel channels & trendlines, SMA 200, AO_Norm+ADX, and overlapped AO + ADX on independent Right/Left Y-axes.',
      },
      backtest: {
        tab: 'Backtest Performance',
        meta: 'Equity curve · Alpha · Drawdown',
        caption:
          'Zero-lookahead Web Worker backtesting on 3,000 bars in 26ms: Strategy equity curve vs Buy & Hold, Alpha, Profit Factor, Sharpe/Sortino, Exit Breakdown (TP/BE/SL/REV), Underwater Drawdown, and monthly returns.',
      },
      bots: {
        tab: 'Strategy & Bot Builder',
        meta: 'MTF filters · BE · Optimizer',
        caption:
          'Configure entry/exit signals from any built-in indicator or custom TypeScript script, Top-Down HTF bias, SMA/ADX/AO/BBWP confluence filters, Break-Even SL, Partial TP runners, and multi-regime optimizer.',
      },
      indicators: {
        tab: 'Indicators & Overlap',
        meta: 'Left / Right Y-axis merging',
        caption:
          'Manage active overlays and oscillator panes, overlap any two indicators into one pane with independent Right / Left Y-axes, customize parameters live, and search built-in or custom TypeScript scripts.',
      },
      scripts: {
        tab: 'TypeScript Studio',
        meta: 'Web Worker · Live validation',
        caption:
          'Write, validate, and benchmark custom indicators in TypeScript using Sucrase compilation and 30+ Pine-compatible Float64Array primitives inside an isolated Web Worker.',
      },
      search: {
        tab: 'Global Ticker Search',
        meta: 'Crypto · Commodities · Indices',
        caption:
          'Instant keyboard-first symbol search (Ctrl+K) uniting Binance Spot crypto pairs and Yahoo Finance commodities, futures, ETFs, stocks, and indices without API keys.',
      },
      mobile: {
        tab: 'Mobile Web PWA',
        meta: 'Self-hosted · Touch-first',
        caption:
          'Responsive 390×844 touch-first PWA layout served from your own self-hosted Node.js instance — full chart, overlays, indicators, drawings, alerts, scripts, and bots in mobile browsers.',
      },
    },
    features: {
      kicker: 'CAPABILITIES',
      title: 'Everything you need, zero subscriptions',
      subtitle: 'No paywalled indicator limits, no locked chart layouts, and no cloud account required.',
      f1: {
        title: 'Multi-Market Live Data — Zero API Keys',
        desc: 'Stream real-time crypto via Binance Spot REST + WebSocket (up to 3,000 candles with auto-reconnect & gap backfill) alongside Gold, WTI Crude Oil, S&P 500, NASDAQ ETFs, and global equities through a built-in Yahoo Finance Fastify proxy with TTL caching and deterministic UTC aggregation (1h→4h, 1W→2W).',
      },
      f2: {
        title: 'Unlimited Persistent Drawings',
        desc: 'Trendlines, channels, horizontal/vertical lines, Long & Short risk/reward tools, freehand brush, ruler, and notes. Cross-timeframe & log-scale accurate, OHLC Magnet snap, Duplicate (Ctrl+D), and 50-step per-symbol Undo/Redo (Ctrl+Z).',
      },
      f3: {
        title: 'Multi-Pane & Dual-Axis Merging',
        desc: 'Candles, Heikin Ashi, and Line modes. Isolated Logarithmic price scale (keeping sub-panes linear), double-click fullscreen on any pane, and TradingView-style indicator overlapping with separate Left / Right Y-axes.',
      },
      f4: {
        title: 'Bots, Zero-Lookahead Backtester & Optimizer',
        desc: 'Simulate any built-in indicator or custom script with strict bar-close execution (next-bar open with slippage & fees), conservative intrabar SL-first ordering, Break-Even SL, Partial TP runners, Top-Down multi-timeframe HTF filters, SMA/ADX/AO/BBWP confluence, H1/H2 out-of-sample parameter optimizer, chart trade overlays, and optional webhooks or Binance Spot/Futures execution.',
      },
      f5: {
        title: 'TypeScript Indicator Studio',
        desc: 'Port Pine Script logic cleanly into TypeScript executed in an isolated Web Worker with 30+ typed Float64Array TA primitives (SMA, EMA, WMA, RMA, HMA, ALMA, T3, RSI, ADX, AO, StDev, VWMA, MFI, Stoch, Pivots, Crossovers).',
      },
      f6: {
        title: 'Alerts, Command Palette & Local Sync',
        desc: 'Background alert engine with audio chimes and Discord/Telegram webhooks, Ctrl+K Command Palette, offline User Manual (EN/ES), bidirectional IndexedDB + SQLite sync, and 1-click full JSON backup/restore.',
      },
    },
    download: {
      kicker: 'DESKTOP INSTALLERS',
      title: 'Download CandleTracker',
      subtitle:
        'Self-contained Electron desktop binaries built exclusively on GitHub-hosted runners with embedded Fastify & SQLite. Always free, always open source.',
      loadingRelease: 'Latest official release: {ver}',
      releaseNotes: 'Release notes ↗',
      detected: 'Your OS',
      winNote:
        'Installs per-user (no admin UAC prompt) or runs directly without installation via Portable mode. Local data saved in %APPDATA%\\CandleTracker.',
      winSetup: 'Download Setup (.exe)',
      winPortable: 'Download Portable (.exe)',
      linuxNote:
        'Zero SmartScreen or Gatekeeper prompts. Runs as a portable AppImage or native Debian package. Local data saved in ~/.config/CandleTracker.',
      linuxAppImage: 'Download .AppImage',
      linuxDeb: 'Download .deb Package',
      macNote:
        'Native DMG installers for M1/M2/M3/M4 and Intel Macs. Local data stored in ~/Library/Application Support/CandleTracker.',
      macArm64: 'Download Apple Silicon (.dmg)',
      macX64: 'Download Intel (.dmg)',
      checksumTitle: 'Verify integrity:',
      checksumText: 'Every GitHub Release includes',
      checksumSuffix: 'generated directly on CI runners.',
      noMobileTitle: 'Desktop binaries only:',
      noMobileText:
        'No native Android (.apk) or iOS (.ipa) binaries are distributed — phones and tablets run CandleTracker via the self-hosted web PWA below.',
    },
    security: {
      kicker: 'TRUST, SIGNING & PRIVACY',
      title: 'Transparent builds, zero telemetry',
      subtitle:
        'Every installer is compiled exclusively on GitHub-hosted runners from public AGPLv3 source code — never from private developer machines.',
      signpathHeading: 'Open-Source Code Signing Policy',
      signpathText:
        'Free code signing provided by <a href="https://signpath.io/" target="_blank" rel="noopener noreferrer">SignPath.io</a>, certificate by <a href="https://signpath.org/" target="_blank" rel="noopener noreferrer">SignPath Foundation</a>. Two-stage Windows CI signing covers both the embedded <code>CandleTracker.exe</code> and the NSIS / Portable installers.',
      policyLink: 'Read Code Signing & Privacy Policy ↗',
      securityLink: 'Security Policy ↗',
      licenseLink: 'GNU AGPLv3 License ↗',
      winCardTitle: 'Windows SmartScreen & Verification',
      winCardDesc:
        'On community builds prior to active SignPath signing, Windows Defender SmartScreen displays "Windows protected your PC". Verify the SHA-256 hash against SHA256SUMS.txt first, then choose More info → Run anyway.',
      macCardTitle: 'macOS Gatekeeper & Checksums',
      macCardDesc:
        'On unsigned macOS builds, if Gatekeeper blocks the first launch, verify the SHA-256 checksum and remove the quarantine attribute once:',
      privacyCardTitle: 'Zero Telemetry · Local-First',
      priv1: 'No analytics, crash beacons, tracking pixels, or user accounts.',
      priv2: 'Drawings, bots, alerts & scripts live exclusively in your local SQLite & IndexedDB.',
      priv3: 'Optional private indicators load locally via personal-scripts.json in your OS userData folder.',
      priv4: 'Licensed strictly under GNU AGPLv3 — derivative SaaS forks must remain open source.',
    },
    pwa: {
      kicker: 'SELF-HOSTED WEB & MOBILE PWA',
      title: 'Run on your own server, open on any phone',
      subtitle:
        'CandleTracker ships native installers only for Desktop (Windows, Linux, macOS). Want mobile access? Serve the production build from Node.js 22+ on your LAN or VPS behind HTTPS and add it to your Home Screen as an installable PWA.',
      hint: 'Serves the API, WebSocket relay, and responsive touch-first SPA at http://0.0.0.0:3001. Place behind HTTPS (e.g. Caddy, Nginx, Tailscale) for full Add to Home Screen Service Worker installation.',
      manualEn: 'User Manual (EN) ↗',
      manualEs: 'Manual de Usuario (ES) ↗',
    },
    faq: {
      kicker: 'FREQUENTLY ASKED QUESTIONS',
      title: 'Quick answers',
      q1: 'Do I need paid data subscriptions or API keys?',
      a1: 'No. Public real-time crypto quotes & candles stream directly from Binance Spot, while Gold, Oil, S&P 500, ETFs, and stocks load via Yahoo Finance through the local embedded Fastify backend. API keys are only ever needed if you explicitly opt into live Binance order execution inside a Bot.',
      q2: 'Why does Windows SmartScreen warn on unsigned builds?',
      a2: 'Windows Defender SmartScreen flags any downloaded .exe that does not yet carry an Authenticode signature from a recognized Certificate Authority. CandleTracker is built strictly on GitHub Actions runners with public SHA256SUMS.txt manifests and is configured for automated two-stage Windows signing via SignPath Foundation.',
      q3: 'Are there Android (.apk) or iOS (.ipa) releases?',
      a3: 'No. Native builds in GitHub Releases target desktop operating systems only (Windows, Linux, macOS). Mobile devices are supported via the responsive web/PWA interface when self-hosted.',
      q4: 'Can I keep my own custom indicators & bots private?',
      a4: 'Yes. All custom scripts and bots you create inside the app are stored locally in your OS userData SQLite database and never uploaded anywhere. You can also drop a local personal-scripts.json file in your userData directory (File → Open User Data Folder).',
      q5: 'What license does CandleTracker use?',
      a5: 'CandleTracker is licensed under GNU AGPLv3 (AGPL-3.0-only). It is free to use, study, modify, and self-host, and any redistributed or network-hosted modified versions must also remain open source under AGPLv3.',
    },
    footer: {
      tagline: 'Open-source multi-market charting terminal & quantitative backtesting workbench.',
      signpath:
        'Free code signing provided by <a href="https://signpath.io/" target="_blank" rel="noopener noreferrer">SignPath.io</a>, certificate by <a href="https://signpath.org/" target="_blank" rel="noopener noreferrer">SignPath Foundation</a>.',
      colProduct: 'Product',
      colDocs: 'Documentation',
      colTrust: 'Trust & Source',
      disclaimer: 'For market analysis & research only — not financial advice.',
    },
  },
  es: {
    pageTitle: 'CandleTracker — Terminal Open Source de Gráficos y Trading Cuantitativo',
    nav: {
      showcase: 'Capturas',
      features: 'Funciones',
      download: 'Descargar',
      security: 'Seguridad',
      pwa: 'Web y Móvil',
      faq: 'FAQ',
      getApp: 'Descargar',
    },
    hero: {
      badgeOpen: '100 % Open Source · GNU AGPLv3',
      badgeLocal: 'Local-First · Cero Telemetría',
      title: 'Gráficos profesionales y <span class="gradient-text">backtesting cuantitativo</span> en tu propio equipo.',
      subtitle:
        'Datos en tiempo real de Binance y Yahoo Finance sin API keys, dibujos persistentes ilimitados, estudio TypeScript de indicadores y bots con backtesting sin repintado — empaquetado como app Electron para Windows, Linux y macOS.',
      downloadCta: 'Descargar para Escritorio',
      downloadForOs: 'Descargar para {os} · {ver}',
      viewSource: 'Ver código en GitHub',
      metaDefault: 'Windows (.exe) · Linux (.AppImage / .deb) · macOS (.dmg / .zip)',
      allPlatforms: 'Todas las plataformas y SHA-256',
    },
    stats: {
      candles: 'Velas / serie',
      apiKeys: 'API keys requeridas',
      primitives: 'Primitivas TA tipo Pine',
      undo: 'Undo / Redo por activo',
      local: 'SQLite + IndexedDB local',
    },
    ui: {
      zoom: 'Ampliar',
      fullscreen: 'Pantalla completa',
      copy: 'Copiar',
      copied: '¡Copiado!',
    },
    showcase: {
      kicker: 'RECORRIDO INTERACTIVO',
      title: 'Diseñada para traders técnicos y creadores cuantitativos',
      subtitle:
        'Todas las capturas están tomadas en vivo a resolución 2× Retina directamente desde CandleTracker usando solo indicadores base y estrategias públicas. Haz clic en cualquier pantalla para ampliarla.',
    },
    shots: {
      chart: {
        tab: 'Gráfico Multi-Panel',
        meta: 'Escala Log · Dibujos · Doble eje',
        caption:
          'Motor Lightweight Charts v5 multi-panel con escala Logarítmica aislada al precio, canales paralelos y líneas de tendencia persistentes, SMA 200, AO_Norm+ADX y AO + ADX solapados con ejes Izquierdo/Derecho independientes.',
      },
      backtest: {
        tab: 'Rendimiento Backtest',
        meta: 'Curva de capital · Alpha · Drawdown',
        caption:
          'Backtesting en Web Worker sin look-ahead sobre 3.000 velas en 26 ms: curva de capital vs Buy & Hold, Alpha, Profit Factor, Sharpe/Sortino, desglose de salidas (TP/BE/SL/REV), drawdown submarino y retornos mensuales.',
      },
      bots: {
        tab: 'Constructor de Bots',
        meta: 'Filtros MTF · BE · Optimizador',
        caption:
          'Configura señales de entrada/salida con cualquier indicador base o script TypeScript propio, sesgo Top-Down multi-temporalidad, filtros SMA/ADX/AO/BBWP, Stop Loss a Break-Even, TP parcial y optimizador multi-régimen.',
      },
      indicators: {
        tab: 'Indicadores y Solapado',
        meta: 'Ejes Y Izquierdo / Derecho',
        caption:
          'Gestiona overlays y subpaneles activos, solapa dos indicadores en el mismo panel con ejes Izquierdo/Derecho independientes, ajusta parámetros en vivo y busca entre indicadores base o scripts TypeScript.',
      },
      scripts: {
        tab: 'Estudio TypeScript',
        meta: 'Web Worker · Validación en vivo',
        caption:
          'Escribe, valida y mide rendimiento de indicadores propios en TypeScript con compilación Sucrase en vivo y más de 30 primitivas Float64Array compatibles con Pine dentro de un Web Worker aislado.',
      },
      search: {
        tab: 'Buscador Global',
        meta: 'Cripto · Materias primas · Índices',
        caption:
          'Búsqueda instantánea desde teclado (Ctrl+K) unificando pares Binance Spot con materias primas, futuros, ETFs, acciones e índices de Yahoo Finance sin API keys.',
      },
      mobile: {
        tab: 'Web PWA Móvil',
        meta: 'Autoalojada · Táctil',
        caption:
          'Interfaz móvil responsiva 390×844 servida desde tu propia instancia Node.js autoalojada: gráfico completo, indicadores, dibujos, alertas, scripts y bots desde el navegador del teléfono.',
      },
    },
    features: {
      kicker: 'CAPACIDADES',
      title: 'Todo lo que necesitas, cero suscripciones',
      subtitle: 'Sin límites de indicadores de pago, sin diseños bloqueados y sin cuentas en la nube.',
      f1: {
        title: 'Datos Multi-Mercado en Vivo — Sin API Keys',
        desc: 'Criptomonedas en tiempo real vía Binance Spot REST + WebSocket (hasta 3.000 velas con reconexión automática) junto con Oro, Petróleo WTI, S&P 500, ETFs NASDAQ y acciones globales mediante proxy Fastify hacia Yahoo Finance con caché TTL y agregación UTC determinista (1h→4h, 1W→2W).',
      },
      f2: {
        title: 'Dibujos Persistentes Ilimitados',
        desc: 'Líneas de tendencia, canales, horizontales/verticales, herramientas Long y Short (Riesgo/Beneficio), pincel libre, regla y notas. Precisión entre temporalidades y en escala logarítmica, imán OHLC, Duplicar (Ctrl+D) y 50 pasos Undo/Redo por activo (Ctrl+Z).',
      },
      f3: {
        title: 'Multi-Panel y Doble Eje Solapado',
        desc: 'Velas, Heikin Ashi y Línea. Escala Logarítmica aislada al panel de precio (manteniendo los osciladores lineales), doble clic para pantalla completa en cualquier panel y solapado estilo TradingView con ejes Izquierdo y Derecho.',
      },
      f4: {
        title: 'Bots, Backtester sin Repintado y Optimizador',
        desc: 'Simula cualquier indicador base o script propio con ejecución estricta al cierre de vela (apertura siguiente con slippage y comisiones), orden conservador intravela SL-primero, Break-Even, TP parcial, filtros Top-Down HTF, confluencia SMA/ADX/AO/BBWP, optimizador out-of-sample H1/H2, overlay de trades en gráfico y webhooks o ejecución Binance opcional.',
      },
      f5: {
        title: 'Estudio de Indicadores TypeScript',
        desc: 'Porta lógica de Pine Script limpiamente a TypeScript ejecutado en un Web Worker aislado con más de 30 primitivas TA en Float64Array (SMA, EMA, WMA, RMA, HMA, ALMA, T3, RSI, ADX, AO, StDev, VWMA, MFI, Stoch, Pivotes y Cruces).',
      },
      f6: {
        title: 'Alertas, Paleta de Comandos y Sincronización Local',
        desc: 'Motor de alertas en segundo plano con aviso sonoro y webhooks Discord/Telegram, Paleta de Comandos Ctrl+K, Manual de Usuario offline (EN/ES), sincronización IndexedDB + SQLite y copia/restauración JSON en 1 clic.',
      },
    },
    download: {
      kicker: 'INSTALADORES DE ESCRITORIO',
      title: 'Descargar CandleTracker',
      subtitle:
        'Binarios Electron autocontenidos compilados exclusivamente en runners de GitHub Actions con Fastify y SQLite embebidos. Siempre gratis, siempre open source.',
      loadingRelease: 'Última release oficial: {ver}',
      releaseNotes: 'Notas de versión ↗',
      detected: 'Tu sistema',
      winNote:
        'Instalación por usuario (sin pedir permisos UAC de administrador) o ejecución directa sin instalar en modo Portátil. Datos locales en %APPDATA%\\CandleTracker.',
      winSetup: 'Descargar Instalador (.exe)',
      winPortable: 'Descargar Portátil (.exe)',
      linuxNote:
        'Sin avisos de SmartScreen ni Gatekeeper. Disponible en AppImage portátil o paquete nativo Debian/Ubuntu. Datos locales en ~/.config/CandleTracker.',
      linuxAppImage: 'Descargar .AppImage',
      linuxDeb: 'Descargar paquete .deb',
      macNote:
        'Instaladores nativos DMG para Mac Apple Silicon (M1/M2/M3/M4) e Intel. Datos locales en ~/Library/Application Support/CandleTracker.',
      macArm64: 'Descargar Apple Silicon (.dmg)',
      macX64: 'Descargar Intel (.dmg)',
      checksumTitle: 'Verifica la integridad:',
      checksumText: 'Cada GitHub Release incluye',
      checksumSuffix: 'generado directamente en los runners de CI.',
      noMobileTitle: 'Solo binarios de escritorio:',
      noMobileText:
        'No se distribuyen binarios nativos Android (.apk) ni iOS (.ipa) — en móviles y tablets se utiliza la interfaz web PWA autoalojada más abajo.',
    },
    security: {
      kicker: 'CONFIANZA, FIRMA Y PRIVACIDAD',
      title: 'Compilaciones transparentes, cero telemetría',
      subtitle:
        'Cada instalador se compila exclusivamente en runners de GitHub Actions a partir del código público AGPLv3 — nunca desde ordenadores personales.',
      signpathHeading: 'Política de Firma de Código Open Source',
      signpathText:
        'Firma de código gratuita proporcionada por <a href="https://signpath.io/" target="_blank" rel="noopener noreferrer">SignPath.io</a>, certificado emitido por <a href="https://signpath.org/" target="_blank" rel="noopener noreferrer">SignPath Foundation</a>. La firma en dos fases en CI cubre tanto el <code>CandleTracker.exe</code> interno como los instaladores NSIS y Portátil.',
      policyLink: 'Leer Política de Firma y Privacidad ↗',
      securityLink: 'Política de Seguridad ↗',
      licenseLink: 'Licencia GNU AGPLv3 ↗',
      winCardTitle: 'Windows SmartScreen y Verificación',
      winCardDesc:
        'En compilaciones comunitarias antes de activar los secretos de SignPath, Windows Defender SmartScreen muestra "Windows protegió su PC". Verifica primero el hash SHA-256 con SHA256SUMS.txt y pulsa Más información → Ejecutar de todas formas.',
      macCardTitle: 'macOS Gatekeeper y Checksums',
      macCardDesc:
        'En compilaciones de macOS sin firma Apple, si Gatekeeper bloquea el primer arranque, verifica el SHA-256 y elimina el atributo de cuarentena una vez:',
      privacyCardTitle: 'Cero Telemetría · Local-First',
      priv1: 'Sin analíticas, sin envío de errores, sin rastreadores ni cuentas de usuario.',
      priv2: 'Tus dibujos, bots, alertas y scripts viven exclusivamente en tu SQLite e IndexedDB local.',
      priv3: 'Los indicadores privados opcionales se cargan localmente mediante personal-scripts.json en tu carpeta userData.',
      priv4: 'Licencia estricta GNU AGPLv3 — cualquier fork o SaaS derivado debe seguir siendo código abierto.',
    },
    pwa: {
      kicker: 'WEB AUTOALOJADA Y PWA MÓVIL',
      title: 'Sírvela en tu servidor, ábrela en cualquier móvil',
      subtitle:
        'CandleTracker publica instaladores nativos únicamente para escritorio (Windows, Linux y macOS). ¿Quieres usarla en móvil? Sirve la compilación de producción con Node.js 22+ en tu red local o VPS tras HTTPS y añádela a la pantalla de inicio como PWA.',
      hint: 'Sirve la API, el WebSocket y la SPA táctil responsiva en http://0.0.0.0:3001. Colócala detrás de HTTPS (p. ej. Caddy, Nginx o Tailscale) para instalar el Service Worker como PWA.',
      manualEn: 'Manual de Usuario (EN) ↗',
      manualEs: 'Manual de Usuario (ES) ↗',
    },
    faq: {
      kicker: 'PREGUNTAS FRECUENTES',
      title: 'Respuestas rápidas',
      q1: '¿Necesito suscripciones de datos de pago o API keys?',
      a1: 'No. Las criptomonedas en tiempo real llegan directamente de Binance Spot, y el Oro, Petróleo, S&P 500, ETFs y acciones se cargan vía Yahoo Finance desde el backend local Fastify embebido. Solo hacen falta API keys si activas voluntariamente la ejecución real de órdenes en Binance dentro de un Bot.',
      q2: '¿Por qué salta el aviso de Windows SmartScreen en builds sin firmar?',
      a2: 'Windows Defender SmartScreen avisa ante cualquier .exe descargado de Internet que aún no lleve una firma Authenticode de una autoridad certificadora reconocida. CandleTracker se compila exclusivamente en GitHub Actions con SHA256SUMS.txt público y está preparado para firma automática en dos fases con SignPath Foundation.',
      q3: '¿Hay releases para Android (.apk) o iOS (.ipa)?',
      a3: 'No. Los instaladores nativos de GitHub Releases son únicamente para escritorio (Windows, Linux y macOS). El uso en móvil funciona mediante la web/PWA responsiva autoalojada.',
      q4: '¿Puedo mantener privados mis indicadores y bots personalizados?',
      a4: 'Sí. Todos los scripts y bots que creas dentro de la app se guardan únicamente en tu base de datos SQLite local (carpeta userData) y nunca se suben a ningún servidor. También puedes colocar un archivo local personal-scripts.json en File → Open User Data Folder.',
      q5: '¿Qué licencia utiliza CandleTracker?',
      a5: 'CandleTracker usa la licencia GNU AGPLv3 (AGPL-3.0-only). Es libre para usar, estudiar, modificar y autoalojar, y cualquier versión modificada que se redistribuya o se ofrezca en red como servicio también debe publicarse bajo AGPLv3.',
    },
    footer: {
      tagline: 'Terminal open source multi-mercado de gráficos y laboratorio de backtesting cuantitativo.',
      signpath:
        'Firma de código gratuita proporcionada por <a href="https://signpath.io/" target="_blank" rel="noopener noreferrer">SignPath.io</a>, certificado por <a href="https://signpath.org/" target="_blank" rel="noopener noreferrer">SignPath Foundation</a>.',
      colProduct: 'Producto',
      colDocs: 'Documentación',
      colTrust: 'Confianza y Código',
      disclaimer: 'Solo para análisis e investigación de mercados — no es asesoramiento financiero.',
    },
  },
};

function getNested(obj, path) {
  return path.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

function detectPlatform() {
  const ua = navigator.userAgent || '';
  const plat = navigator.platform || '';
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return 'mobile';
  if (/Win/i.test(plat) || /Windows/i.test(ua)) return 'windows';
  if (/Mac/i.test(plat) || /Mac OS X/i.test(ua)) return 'macos';
  if (/Linux|X11/i.test(plat) || /Linux/i.test(ua)) return 'linux';
  return 'unknown';
}

let currentLang = (() => {
  try {
    const saved = localStorage.getItem('candletracker_web_lang');
    if (saved === 'en' || saved === 'es') return saved;
  } catch {
    // ignore storage restrictions
  }
  return 'en';
})();

let currentShotIndex = 0;
let lightboxIndex = 0;
let latestReleaseState = {
  version: FALLBACK_VERSION,
  htmlUrl: RELEASES_PAGE,
  assets: {},
};

const detectedOs = detectPlatform();

function t(key) {
  return getNested(I18N[currentLang], key) ?? getNested(I18N.en, key) ?? key;
}

function applyTranslations() {
  document.documentElement.lang = currentLang;
  document.title = t('pageTitle');

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (!key) return;
    const val = t(key);
    if (typeof val === 'string') {
      el.textContent = val.replace('{ver}', latestReleaseState.version);
    }
  });

  document.querySelectorAll('[data-i18n-html]').forEach((el) => {
    const key = el.getAttribute('data-i18n-html');
    if (!key) return;
    const val = t(key);
    if (typeof val === 'string') {
      el.innerHTML = val;
    }
  });

  document.querySelectorAll('.lang-opt').forEach((opt) => {
    opt.classList.toggle('active', opt.getAttribute('data-lang') === currentLang);
  });

  updateReleaseUi();
  renderShowcaseShot(currentShotIndex);
  if (!document.getElementById('lightbox').hidden) {
    renderLightbox();
  }
}

function updateReleaseUi() {
  const ver = latestReleaseState.version || FALLBACK_VERSION;
  const verNoV = ver.replace(/^v/i, '');
  const assets = latestReleaseState.assets;

  const navBadge = document.getElementById('nav-version-badge');
  if (navBadge) navBadge.textContent = ver;

  const statusText = document.getElementById('release-status-text');
  if (statusText) {
    statusText.textContent = t('download.loadingRelease').replace('{ver}', ver);
  }

  const notesLink = document.getElementById('release-notes-link');
  if (notesLink) notesLink.href = latestReleaseState.htmlUrl || RELEASES_PAGE;

  const shaCmd = document.getElementById('cmd-win-sha');
  if (shaCmd) {
    const winFile = assets.winSetup?.name || `CandleTracker-${verNoV}-win-x64-setup.exe`;
    shaCmd.textContent = `certutil -hashfile ${winFile} SHA256`;
  }

  const bindings = [
    ['dl-win-setup', 'size-win-setup', assets.winSetup],
    ['dl-win-portable', 'size-win-portable', assets.winPortable],
    ['dl-linux-appimage', 'size-linux-appimage', assets.linuxAppImage],
    ['dl-linux-deb', 'size-linux-deb', assets.linuxDeb],
    ['dl-mac-arm64', 'size-mac-arm64', assets.macArm64],
    ['dl-mac-x64', 'size-mac-x64', assets.macX64],
  ];

  for (const [linkId, sizeId, asset] of bindings) {
    const a = document.getElementById(linkId);
    const s = document.getElementById(sizeId);
    if (a) a.href = asset?.url || latestReleaseState.htmlUrl || RELEASES_PAGE;
    if (s) s.textContent = asset?.size ? formatBytes(asset.size) : '';
  }

  const shaLink = document.getElementById('dl-sha256');
  if (shaLink) {
    shaLink.href = assets.sha256?.url || latestReleaseState.htmlUrl || RELEASES_PAGE;
  }

  // Highlight visitor's OS card and wire primary Hero CTA
  document.querySelectorAll('[data-os-card]').forEach((card) => {
    card.classList.toggle('is-detected', card.getAttribute('data-os-card') === detectedOs);
  });

  const heroBtn = document.getElementById('hero-primary-download');
  const heroBtnLabel = document.getElementById('hero-primary-download-label');
  if (heroBtn && heroBtnLabel) {
    const map = {
      windows: { label: 'Windows', asset: assets.winSetup },
      linux: { label: 'Linux', asset: assets.linuxAppImage },
      macos: { label: 'macOS', asset: assets.macArm64 },
    };
    const match = map[detectedOs];
    if (match) {
      heroBtnLabel.textContent = t('hero.downloadForOs')
        .replace('{os}', match.label)
        .replace('{ver}', ver);
      heroBtn.href = match.asset?.url || '#download';
    } else {
      heroBtnLabel.textContent = `${t('hero.downloadCta')} · ${ver}`;
      heroBtn.href = '#download';
    }
  }
}

async function fetchLatestRelease() {
  try {
    const cachedRaw = sessionStorage.getItem('ct_latest_release_v1');
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw);
      if (Date.now() - cached.ts < 10 * 60 * 1000 && cached.data) {
        latestReleaseState = cached.data;
        updateReleaseUi();
        return;
      }
    }
  } catch {
    // ignore cache errors
  }

  try {
    const res = await fetch(RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return;
    const json = await res.json();
    const list = Array.isArray(json.assets) ? json.assets : [];

    const findAsset = (pred) => {
      const hit = list.find((a) => typeof a?.name === 'string' && pred(a.name));
      return hit
        ? { name: hit.name, url: hit.browser_download_url, size: hit.size }
        : undefined;
    };

    latestReleaseState = {
      version: typeof json.tag_name === 'string' && json.tag_name ? json.tag_name : FALLBACK_VERSION,
      htmlUrl: typeof json.html_url === 'string' && json.html_url ? json.html_url : RELEASES_PAGE,
      assets: {
        winSetup: findAsset((n) => /-win-.*setup\.exe$/i.test(n)),
        winPortable: findAsset((n) => /-win-.*portable\.exe$/i.test(n)),
        linuxAppImage: findAsset((n) => /\.AppImage$/i.test(n)),
        linuxDeb: findAsset((n) => /\.deb$/i.test(n)),
        macArm64: findAsset((n) => /-mac-arm64\.dmg$/i.test(n)) || findAsset((n) => /\.dmg$/i.test(n)),
        macX64: findAsset((n) => /-mac-x64\.dmg$/i.test(n)),
        sha256: findAsset((n) => /^SHA256SUMS\.txt$/i.test(n)),
      },
    };

    try {
      sessionStorage.setItem(
        'ct_latest_release_v1',
        JSON.stringify({ ts: Date.now(), data: latestReleaseState })
      );
    } catch {
      // ignore storage quota
    }

    updateReleaseUi();
  } catch {
    // Graceful fallback stays intact
  }
}

function renderShowcaseShot(idx) {
  const shot = SHOTS[idx] || SHOTS[0];
  currentShotIndex = idx;

  const img = document.getElementById('showcase-img');
  const mediaWrap = document.getElementById('showcase-media-wrap');
  const titleEl = document.getElementById('showcase-caption-title');
  const descEl = document.getElementById('showcase-caption-desc');

  if (img) {
    img.src = shot.src;
    img.alt = t(shot.titleKey);
  }
  if (mediaWrap) {
    mediaWrap.classList.toggle('is-portrait', Boolean(shot.portrait));
  }
  if (titleEl) titleEl.textContent = t(shot.titleKey);
  if (descEl) descEl.textContent = t(shot.captionKey);

  document.querySelectorAll('.showcase-tab').forEach((tab) => {
    const active = tab.getAttribute('data-shot') === shot.id;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
}

function openLightboxByIndex(idx) {
  lightboxIndex = ((idx % SHOTS.length) + SHOTS.length) % SHOTS.length;
  renderLightbox();
  const lb = document.getElementById('lightbox');
  if (lb) {
    lb.hidden = false;
    document.body.style.overflow = 'hidden';
  }
}

function renderLightbox() {
  const shot = SHOTS[lightboxIndex] || SHOTS[0];
  const img = document.getElementById('lightbox-img');
  const cap = document.getElementById('lightbox-caption');
  if (img) {
    img.src = shot.src;
    img.alt = t(shot.titleKey);
  }
  if (cap) {
    cap.textContent = `${t(shot.titleKey)} — ${t(shot.captionKey)}`;
  }
}

function closeLightbox() {
  const lb = document.getElementById('lightbox');
  if (lb && !lb.hidden) {
    lb.hidden = true;
    document.body.style.overflow = '';
  }
}

function initInteractions() {
  // Language switcher
  const langToggle = document.getElementById('lang-toggle');
  langToggle?.addEventListener('click', () => {
    currentLang = currentLang === 'en' ? 'es' : 'en';
    try {
      localStorage.setItem('candletracker_web_lang', currentLang);
    } catch {
      // ignore
    }
    applyTranslations();
  });

  // Mobile nav toggle
  const menuBtn = document.getElementById('mobile-menu-btn');
  const mobileNav = document.getElementById('mobile-nav');
  menuBtn?.addEventListener('click', () => {
    if (!mobileNav) return;
    const willOpen = mobileNav.hidden;
    mobileNav.hidden = !willOpen;
    menuBtn.setAttribute('aria-expanded', String(willOpen));
  });
  mobileNav?.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      mobileNav.hidden = true;
      menuBtn?.setAttribute('aria-expanded', 'false');
    });
  });

  // Showcase tabs
  document.querySelectorAll('.showcase-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const id = tab.getAttribute('data-shot');
      const idx = SHOTS.findIndex((s) => s.id === id);
      if (idx >= 0) renderShowcaseShot(idx);
    });
  });

  // Lightbox triggers
  document.getElementById('showcase-media-wrap')?.addEventListener('click', () => {
    openLightboxByIndex(currentShotIndex);
  });
  document.getElementById('showcase-zoom-btn')?.addEventListener('click', () => {
    openLightboxByIndex(currentShotIndex);
  });

  document.querySelectorAll('[data-lightbox-src]').forEach((el) => {
    el.addEventListener('click', () => {
      const src = el.getAttribute('data-lightbox-src');
      const idx = SHOTS.findIndex((s) => s.src === src);
      openLightboxByIndex(idx >= 0 ? idx : 0);
    });
  });

  document.getElementById('lightbox-close')?.addEventListener('click', closeLightbox);
  document.getElementById('lightbox-backdrop')?.addEventListener('click', closeLightbox);
  document.getElementById('lightbox-prev')?.addEventListener('click', () => {
    openLightboxByIndex(lightboxIndex - 1);
  });
  document.getElementById('lightbox-next')?.addEventListener('click', () => {
    openLightboxByIndex(lightboxIndex + 1);
  });

  window.addEventListener('keydown', (e) => {
    const lb = document.getElementById('lightbox');
    if (!lb || lb.hidden) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') openLightboxByIndex(lightboxIndex - 1);
    if (e.key === 'ArrowRight') openLightboxByIndex(lightboxIndex + 1);
  });

  // Copy buttons
  document.querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.getAttribute('data-copy-target');
      const target = targetId ? document.getElementById(targetId) : null;
      if (!target) return;
      try {
        await navigator.clipboard.writeText(target.textContent || '');
        btn.classList.add('copied');
        btn.textContent = t('ui.copied');
        setTimeout(() => {
          btn.classList.remove('copied');
          btn.textContent = t('ui.copy');
        }, 1600);
      } catch {
        // clipboard fallback ignored
      }
    });
  });

  // Subtle scroll reveal
  if ('IntersectionObserver' in window) {
    document.documentElement.classList.add('js-reveal-ready');
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
    );
    document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
  }
}

initInteractions();
applyTranslations();
void fetchLatestRelease();

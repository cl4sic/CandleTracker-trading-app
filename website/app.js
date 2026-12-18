const REPO = 'cl4sic/CandleTracker-trading-app';
const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;
const RELEASES_API = `https://api.github.com/repos/${REPO}/releases/latest`;
const FALLBACK_VERSION = 'v2.1.1';

const SHOTS = [
  {
    id: 'chart',
    indexLabel: '01',
    src: './assets/screenshots/chart-workspace.png',
    titleKey: 'shots.chart.tab',
    captionKey: 'shots.chart.caption',
  },
  {
    id: 'backtest',
    indexLabel: '02',
    src: './assets/screenshots/bots-backtest.png',
    titleKey: 'shots.backtest.tab',
    captionKey: 'shots.backtest.caption',
  },
  {
    id: 'bots',
    indexLabel: '03',
    src: './assets/screenshots/bots-config.png',
    titleKey: 'shots.bots.tab',
    captionKey: 'shots.bots.caption',
  },
  {
    id: 'indicators',
    indexLabel: '04',
    src: './assets/screenshots/indicators-modal.png',
    titleKey: 'shots.indicators.tab',
    captionKey: 'shots.indicators.caption',
  },
  {
    id: 'scripts',
    indexLabel: '05',
    src: './assets/screenshots/scripts-editor.png',
    titleKey: 'shots.scripts.tab',
    captionKey: 'shots.scripts.caption',
  },
  {
    id: 'search',
    indexLabel: '06',
    src: './assets/screenshots/symbol-search.png',
    titleKey: 'shots.search.tab',
    captionKey: 'shots.search.caption',
  },
  {
    id: 'mobile',
    indexLabel: '07',
    src: './assets/screenshots/mobile-pwa.png',
    titleKey: 'shots.mobile.tab',
    captionKey: 'shots.mobile.caption',
  },
];

const I18N = {
  en: {
    pageTitle: 'CandleTracker — Open-Source Market & Quant Trading Terminal',
    nav: {
      highlights: 'Highlights',
      screenshots: 'Screenshots',
      download: 'Download',
      trust: 'Trust & PWA',
      faq: 'FAQ',
      getApp: 'Download',
    },
    bars: {
      s1: 'Market & quant terminal · GNU AGPLv3',
      s2Title: 'Highlights',
      s2Meta: 'Zero subscriptions · Zero telemetry',
      s3Title: 'Screenshots',
      s3Meta: 'Captured live at 2× Retina in CandleTracker',
      s4Title: 'Get CandleTracker',
      s4Meta: 'Free · Open source · Desktop binaries',
      s5Title: 'Trust & Self-Host',
      s5Meta: 'SignPath Foundation · SHA-256 · Web PWA',
      s6Meta: 'Technical reference',
    },
    hero: {
      title: 'Pro-grade charting &amp; <span class="accent-ink">quant backtesting</span>, built local-first.',
      subtitle:
        'Real-time Binance & Yahoo Finance feeds with zero API keys, unlimited persistent drawings, an in-app TypeScript indicator studio, and zero-lookahead strategy bots — packaged as a self-contained desktop app for Windows, Linux, and macOS.',
      downloadCta: 'Download for Desktop',
      downloadForOs: 'Download for {os} · {ver}',
      viewSource: 'View Source on GitHub',
      metaDefault: 'Windows (.exe) · Linux (.AppImage / .deb) · macOS (.dmg)',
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
      fullSize: 'Full size',
      copy: 'Copy',
      copied: 'Copied',
    },
    showcase: {
      title: 'Every <span class="accent-ink">workspace</span>, up close.',
      subtitle:
        'Captured directly from CandleTracker using built-in public indicators and sample strategies. Click any panel to inspect at full 2× resolution.',
    },
    shots: {
      chart: {
        tab: 'Multi-Pane Chart Workspace',
        bar: 'SP500 · 1W · LOG — Multi-Pane Chart, Persistent Drawings & Dual-Axis Overlap',
        caption:
          'Lightweight Charts v5 multi-pane layout with isolated Logarithmic price scale, persistent parallel channels & trendlines, SMA 200, AO_Norm+ADX, and overlapped AO + ADX on independent Right/Left Y-axes.',
      },
      backtest: {
        tab: 'Backtest Performance',
        short:
          'Zero-lookahead Web Worker simulation on 3,000 bars: Equity vs Buy & Hold, Alpha, Profit Factor, Sharpe/Sortino, and Underwater Drawdown.',
        caption:
          'Zero-lookahead Web Worker backtesting on 3,000 bars in 26ms: Strategy equity curve vs Buy & Hold, Alpha, Profit Factor, Sharpe/Sortino, Exit Breakdown (TP/BE/SL/REV), Underwater Drawdown, and monthly returns.',
      },
      bots: {
        tab: 'Strategy & Bot Builder',
        short:
          'Combine any built-in indicator or custom script with Top-Down HTF bias, SMA/ADX/AO/BBWP filters, Break-Even SL, and Partial TP runners.',
        caption:
          'Configure entry/exit signals from any built-in indicator or custom TypeScript script, Top-Down HTF bias, SMA/ADX/AO/BBWP confluence filters, Break-Even SL, Partial TP runners, and multi-regime optimizer.',
      },
      indicators: {
        tab: 'Indicators & Dual-Axis Overlap',
        short:
          'Overlap any two oscillators into one pane with independent Left and Right Y-axes, edit parameters live, and toggle overlays instantly.',
        caption:
          'Manage active overlays and oscillator panes, overlap any two indicators into one pane with independent Right / Left Y-axes, customize parameters live, and search built-in or custom TypeScript scripts.',
      },
      scripts: {
        tab: 'TypeScript Indicator Studio',
        short:
          'Author and benchmark custom indicators in TypeScript with live Sucrase validation and 30+ Float64Array Pine primitives inside a Web Worker.',
        caption:
          'Write, validate, and benchmark custom indicators in TypeScript using Sucrase compilation and 30+ Pine-compatible Float64Array primitives inside an isolated Web Worker.',
      },
      search: {
        tab: 'Global Ticker Search',
        short:
          'Keyboard-first symbol search (Ctrl+K) uniting Binance Spot crypto pairs with Yahoo Finance commodities, futures, ETFs, stocks, and indices.',
        caption:
          'Instant keyboard-first symbol search (Ctrl+K) uniting Binance Spot crypto pairs and Yahoo Finance commodities, futures, ETFs, stocks, and indices without API keys.',
      },
      mobile: {
        tab: 'Mobile Web PWA',
        short:
          'Responsive 390×844 touch-first PWA served from your own self-hosted Node.js instance — charts, indicators, drawings, alerts, and bots on mobile.',
        caption:
          'Responsive 390×844 touch-first PWA layout served from your own self-hosted Node.js instance — full chart, overlays, indicators, drawings, alerts, scripts, and bots in mobile browsers.',
      },
    },
    features: {
      title: 'What\'s <span class="accent-ink">inside</span>.',
      subtitle: 'No paywalled indicator limits, no locked chart layouts, and no cloud account required.',
      f1: {
        title: 'Multi-market live data',
        desc: 'Real-time crypto via Binance Spot REST & WebSocket (up to 3,000 candles with auto-reconnect and gap backfill) alongside Gold, WTI Crude Oil, S&P 500, ETFs, and equities through an embedded Yahoo Finance Fastify proxy with deterministic UTC aggregation.',
      },
      f2: {
        title: 'Unlimited persistent drawings',
        desc: 'Trendlines, parallel channels, horizontal/vertical lines, Long & Short risk/reward tools, brush, ruler, and notes. Cross-timeframe and log-scale accurate, OHLC Magnet snap, Duplicate (Ctrl+D), and 50-step per-symbol Undo/Redo (Ctrl+Z).',
      },
      f3: {
        title: 'Multi-pane & dual-axis merging',
        desc: 'Candles, Heikin Ashi, and Line series on Lightweight Charts v5. Isolated Logarithmic price scale (keeping oscillators linear), double-click fullscreen on any pane, and TradingView-style indicator overlap on separate Left / Right Y-axes.',
      },
      f4: {
        title: 'Zero-lookahead bots & optimizer',
        desc: 'Strict bar-close simulation (next-bar open with slippage and fees), conservative intrabar SL-first fills, Break-Even SL, Partial TP runners, Top-Down HTF bias, SMA/ADX/AO/BBWP confluence, H1/H2 out-of-sample optimizer, and optional webhooks or Binance live execution.',
      },
      f5: {
        title: 'TypeScript indicator studio',
        desc: 'Write or port Pine Script strategies into TypeScript compiled live with Sucrase inside an isolated Web Worker. Includes 30+ typed Float64Array TA primitives (SMA, EMA, WMA, RMA, HMA, ALMA, T3, RSI, ADX, AO, StDev, VWMA, MFI, Stoch, Pivots).',
      },
      f6: {
        title: 'Alerts, command palette & local sync',
        desc: 'Background alert engine with audio chimes and Discord/Telegram webhooks, Ctrl+K Command Palette, offline User Manual (EN/ES), bidirectional IndexedDB + SQLite persistence, and 1-click full JSON workspace backup/restore.',
      },
    },
    download: {
      kicker: 'SELF-CONTAINED ELECTRON BINARIES',
      title: 'Download <span class="accent-ink">CandleTracker</span>.',
      subtitle:
        'Compiled exclusively on GitHub-hosted CI runners with embedded Fastify & SQLite. Always free, always open source under GNU AGPLv3.',
      check1: 'Zero telemetry',
      check2: 'SHA256SUMS.txt verified',
      check3: 'Desktop only (Web PWA for mobile)',
      loadingRelease: 'Latest official release · {ver}',
      releaseNotes: 'Release notes ↗',
      noMobileShort:
        'No native Android (.apk) or iOS (.ipa) releases — phones run the self-hosted Web PWA below.',
      platform: 'Platform',
      detected: 'Your system',
      winNote:
        'Per-user NSIS installer (no admin UAC prompt) or zero-install Portable executable. Data stored in %APPDATA%\\CandleTracker.',
      winSetup: 'Setup Installer (.exe)',
      winSetupRow: 'NSIS Installer (64-bit)',
      winPortable: 'Portable Executable (64-bit)',
      filesWin: 'Windows release files',
      linuxNote:
        'No SmartScreen or Gatekeeper prompts. Runs as a portable AppImage on any distro or as a native Debian/Ubuntu package. Data in ~/.config/CandleTracker.',
      linuxAppImage: 'AppImage (x86_64)',
      linuxAppImageRow: 'Universal AppImage',
      linuxDeb: 'Debian / Ubuntu (.deb)',
      filesLinux: 'Linux release files',
      macNote:
        'Native DMG disk images for M1/M2/M3/M4 and Intel Macs. Local data stored in ~/Library/Application Support/CandleTracker.',
      macArm64: 'Apple Silicon (.dmg)',
      macArm64Row: 'Apple Silicon (arm64)',
      macX64: 'Intel Mac (x64)',
      filesMac: 'macOS release files',
    },
    security: {
      kickerSign: 'CODE SIGNING & PROVENANCE',
      signpathHeading: 'Open-Source Code Signing Policy',
      signpathText:
        'Free code signing provided by <a href="https://signpath.io/" target="_blank" rel="noopener noreferrer" class="inline-link">SignPath.io</a>, certificate by <a href="https://signpath.org/" target="_blank" rel="noopener noreferrer" class="inline-link">SignPath Foundation</a>. Two-stage Windows CI signing covers both the embedded <code>CandleTracker.exe</code> binary and the NSIS / Portable installers, built strictly on GitHub-hosted runners.',
      policyLink: 'Signing Policy ↗',
      securityLink: 'Security Policy ↗',
      licenseLink: 'GNU AGPLv3 ↗',
      kickerPriv: 'LOCAL-FIRST ARCHITECTURE',
      privacyCardTitle: 'Zero telemetry, local SQLite',
      priv1: 'No analytics, crash beacons, tracking pixels, or user accounts.',
      priv2: 'Drawings, bots, alerts, and scripts live exclusively in local SQLite & IndexedDB.',
      priv3: 'Optional private indicators load locally via personal-scripts.json in your OS userData folder.',
      priv4: 'Licensed strictly under GNU AGPLv3 — derivative SaaS forks must remain open source.',
      kickerVerify: 'INTEGRITY VERIFICATION',
      verifyTitle: 'Verify SHA-256 & OS first run',
      winCardDesc:
        'Verify downloaded binaries against SHA256SUMS.txt before opening. On unsigned community builds prior to active signing, choose More info → Run anyway on Windows, or clear quarantine once on macOS:',
    },
    pwa: {
      kicker: 'SELF-HOSTED WEB & MOBILE PWA',
      title: 'Run from source, open on mobile',
      subtitle:
        'GitHub Releases ship desktop installers only (Windows, Linux, macOS). For mobile access, serve the production build on Node.js 22+ behind HTTPS (Caddy, Nginx, or Tailscale) and install it to your Home Screen as a PWA.',
      manualEn: 'User Manual (EN) ↗',
      manualEs: 'Manual (ES) ↗',
    },
    faq: {
      title: 'Common <span class="accent-ink">questions</span>.',
      q1: 'Do I need paid data subscriptions or API keys?',
      a1: 'No. Public real-time crypto quotes and candles stream directly from Binance Spot, while Gold, Oil, S&P 500, ETFs, and stocks load via Yahoo Finance through the embedded local Fastify backend. API keys are only ever needed if you explicitly opt into live Binance order execution inside a Bot.',
      q2: 'Why does Windows SmartScreen warn on unsigned builds?',
      a2: 'Windows Defender SmartScreen flags any downloaded .exe that does not yet carry a trusted Authenticode signature from a recognized Certificate Authority. CandleTracker is built strictly on GitHub Actions runners with public SHA256SUMS.txt manifests and is configured for automated two-stage Windows signing via SignPath Foundation.',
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
        'Free code signing provided by <a href="https://signpath.io/" target="_blank" rel="noopener noreferrer" class="inline-link">SignPath.io</a>, certificate by <a href="https://signpath.org/" target="_blank" rel="noopener noreferrer" class="inline-link">SignPath Foundation</a>.',
      colProduct: 'Product',
      colDocs: 'Documentation',
      colTrust: 'Trust & Source',
      disclaimer: 'For market analysis & research only — not financial advice.',
    },
  },
  es: {
    pageTitle: 'CandleTracker — Terminal Open Source de Gráficos y Trading Cuantitativo',
    nav: {
      highlights: 'Funciones',
      screenshots: 'Capturas',
      download: 'Descargar',
      trust: 'Seguridad y PWA',
      faq: 'FAQ',
      getApp: 'Descargar',
    },
    bars: {
      s1: 'Terminal de mercados y backtesting · GNU AGPLv3',
      s2Title: 'Funciones',
      s2Meta: 'Cero suscripciones · Cero telemetría',
      s3Title: 'Capturas',
      s3Meta: 'Tomadas en vivo a 2× Retina en CandleTracker',
      s4Title: 'Descargar CandleTracker',
      s4Meta: 'Gratis · Open source · Binarios de escritorio',
      s5Title: 'Seguridad y Autoalojamiento',
      s5Meta: 'SignPath Foundation · SHA-256 · Web PWA',
      s6Meta: 'Referencia técnica',
    },
    hero: {
      title: 'Gráficos profesionales y <span class="accent-ink">backtesting cuantitativo</span>, 100 % local.',
      subtitle:
        'Datos en tiempo real de Binance y Yahoo Finance sin API keys, dibujos persistentes ilimitados, estudio TypeScript de indicadores y bots sin repintado — empaquetado como app de escritorio autocontenida para Windows, Linux y macOS.',
      downloadCta: 'Descargar para Escritorio',
      downloadForOs: 'Descargar para {os} · {ver}',
      viewSource: 'Ver código en GitHub',
      metaDefault: 'Windows (.exe) · Linux (.AppImage / .deb) · macOS (.dmg)',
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
      fullSize: 'Tamaño real',
      copy: 'Copiar',
      copied: 'Copiado',
    },
    showcase: {
      title: 'Cada <span class="accent-ink">pantalla</span>, al detalle.',
      subtitle:
        'Capturas reales a resolución 2× Retina tomadas directamente en CandleTracker con indicadores base y estrategias públicas. Pulsa en cualquier panel para verlo a tamaño completo.',
    },
    shots: {
      chart: {
        tab: 'Gráfico Multi-Panel',
        bar: 'SP500 · 1W · LOG — Gráfico Multi-Panel, Dibujos Persistentes y Doble Eje',
        caption:
          'Motor Lightweight Charts v5 multi-panel con escala Logarítmica aislada al precio, canales paralelos y líneas de tendencia persistentes, SMA 200, AO_Norm+ADX y AO + ADX solapados con ejes Izquierdo/Derecho independientes.',
      },
      backtest: {
        tab: 'Rendimiento Backtest',
        short:
          'Simulación en Web Worker sin look-ahead sobre 3.000 velas: curva de capital vs Buy & Hold, Alpha, Profit Factor, Sharpe/Sortino y drawdown.',
        caption:
          'Backtesting en Web Worker sin look-ahead sobre 3.000 velas en 26 ms: curva de capital vs Buy & Hold, Alpha, Profit Factor, Sharpe/Sortino, desglose de salidas (TP/BE/SL/REV), drawdown submarino y retornos mensuales.',
      },
      bots: {
        tab: 'Constructor de Estrategias y Bots',
        short:
          'Combina cualquier indicador base o script propio con sesgo Top-Down HTF, filtros SMA/ADX/AO/BBWP, Stop Loss a Break-Even y TP parcial.',
        caption:
          'Configura señales de entrada/salida con cualquier indicador base o script TypeScript propio, sesgo Top-Down multi-temporalidad, filtros SMA/ADX/AO/BBWP, Stop Loss a Break-Even, TP parcial y optimizador multi-régimen.',
      },
      indicators: {
        tab: 'Indicadores y Doble Eje Solapado',
        short:
          'Solapa dos osciladores en un mismo panel con ejes Izquierdo y Derecho independientes, ajusta parámetros en vivo y activa overlays al instante.',
        caption:
          'Gestiona overlays y subpaneles activos, solapa dos indicadores en el mismo panel con ejes Izquierdo/Derecho independientes, ajusta parámetros en vivo y busca entre indicadores base o scripts TypeScript.',
      },
      scripts: {
        tab: 'Estudio TypeScript de Indicadores',
        short:
          'Programa y valida indicadores propios en TypeScript con compilación Sucrase en vivo y más de 30 primitivas Float64Array en Web Worker.',
        caption:
          'Escribe, valida y mide rendimiento de indicadores propios en TypeScript con compilación Sucrase en vivo y más de 30 primitivas Float64Array compatibles con Pine dentro de un Web Worker aislado.',
      },
      search: {
        tab: 'Buscador Global de Activos',
        short:
          'Búsqueda instantánea desde teclado (Ctrl+K) unificando pares Binance Spot con materias primas, futuros, ETFs, acciones e índices de Yahoo Finance.',
        caption:
          'Búsqueda instantánea desde teclado (Ctrl+K) unificando pares Binance Spot con materias primas, futuros, ETFs, acciones e índices de Yahoo Finance sin API keys.',
      },
      mobile: {
        tab: 'Web PWA Móvil',
        short:
          'Interfaz móvil 390×844 táctil servida desde tu propia instancia Node.js autoalojada: gráficos, indicadores, dibujos, alertas y bots en móvil.',
        caption:
          'Interfaz móvil responsiva 390×844 servida desde tu propia instancia Node.js autoalojada: gráfico completo, indicadores, dibujos, alertas, scripts y bots desde el navegador del teléfono.',
      },
    },
    features: {
      title: 'Qué hay <span class="accent-ink">dentro</span>.',
      subtitle: 'Sin límites de indicadores de pago, sin diseños bloqueados y sin cuentas en la nube.',
      f1: {
        title: 'Datos multi-mercado en vivo',
        desc: 'Criptomonedas en tiempo real vía Binance Spot REST y WebSocket (hasta 3.000 velas con reconexión automática) junto con Oro, Petróleo WTI, S&P 500, ETFs y acciones mediante proxy Fastify hacia Yahoo Finance con agregación UTC determinista.',
      },
      f2: {
        title: 'Dibujos persistentes ilimitados',
        desc: 'Líneas de tendencia, canales paralelos, horizontales/verticales, herramientas Long y Short (Riesgo/Beneficio), pincel, regla y notas. Precisión entre temporalidades y escala log, imán OHLC, Duplicar (Ctrl+D) y 50 pasos Undo/Redo (Ctrl+Z).',
      },
      f3: {
        title: 'Multi-panel y doble eje solapado',
        desc: 'Velas, Heikin Ashi y Línea sobre Lightweight Charts v5. Escala Logarítmica aislada al panel de precio (manteniendo los osciladores lineales), doble clic para pantalla completa y solapado estilo TradingView con ejes Izquierdo/Derecho.',
      },
      f4: {
        title: 'Bots sin repintado y optimizador',
        desc: 'Simulación estricta al cierre de vela (apertura siguiente con slippage y comisiones), orden conservador intravela SL-primero, Break-Even, TP parcial, filtros Top-Down HTF, confluencia SMA/ADX/AO/BBWP, optimizador H1/H2 y webhooks o Binance opcional.',
      },
      f5: {
        title: 'Estudio TypeScript de indicadores',
        desc: 'Escribe o porta lógica de Pine Script a TypeScript compilado al vuelo con Sucrase en un Web Worker aislado. Incluye más de 30 primitivas TA en Float64Array (SMA, EMA, WMA, RMA, HMA, ALMA, T3, RSI, ADX, AO, StDev, VWMA, MFI, Stoch, Pivotes).',
      },
      f6: {
        title: 'Alertas, paleta de comandos y SQLite',
        desc: 'Motor de alertas en segundo plano con aviso sonoro y webhooks Discord/Telegram, Paleta Ctrl+K, Manual offline (EN/ES), persistencia bidireccional IndexedDB + SQLite y copia/restauración JSON en 1 clic.',
      },
    },
    download: {
      kicker: 'BINARIOS ELECTRON AUTOCONTENIDOS',
      title: 'Descargar <span class="accent-ink">CandleTracker</span>.',
      subtitle:
        'Compilados exclusivamente en runners de GitHub Actions con Fastify y SQLite embebidos. Siempre gratis, siempre open source bajo GNU AGPLv3.',
      check1: 'Cero telemetría',
      check2: 'Verificado con SHA256SUMS.txt',
      check3: 'Solo escritorio (Web PWA para móvil)',
      loadingRelease: 'Última release oficial · {ver}',
      releaseNotes: 'Notas de versión ↗',
      noMobileShort:
        'No hay binarios nativos Android (.apk) ni iOS (.ipa) — en móviles se usa la Web PWA autoalojada más abajo.',
      platform: 'Plataforma',
      detected: 'Tu sistema',
      winNote:
        'Instalador NSIS por usuario (sin pedir UAC de administrador) o ejecutable Portátil sin instalación. Datos locales en %APPDATA%\\CandleTracker.',
      winSetup: 'Instalador Setup (.exe)',
      winSetupRow: 'Instalador NSIS (64 bits)',
      winPortable: 'Ejecutable Portátil (64 bits)',
      filesWin: 'Archivos de release Windows',
      linuxNote:
        'Sin avisos de SmartScreen ni Gatekeeper. Funciona como AppImage portátil en cualquier distro o paquete nativo Debian/Ubuntu. Datos en ~/.config/CandleTracker.',
      linuxAppImage: 'AppImage (x86_64)',
      linuxAppImageRow: 'AppImage Universal',
      linuxDeb: 'Debian / Ubuntu (.deb)',
      filesLinux: 'Archivos de release Linux',
      macNote:
        'Imágenes DMG nativas para Mac Apple Silicon (M1/M2/M3/M4) e Intel. Datos locales en ~/Library/Application Support/CandleTracker.',
      macArm64: 'Apple Silicon (.dmg)',
      macArm64Row: 'Apple Silicon (arm64)',
      macX64: 'Mac Intel (x64)',
      filesMac: 'Archivos de release macOS',
    },
    security: {
      kickerSign: 'FIRMA DE CÓDIGO Y PROCEDENCIA',
      signpathHeading: 'Política de Firma Open Source',
      signpathText:
        'Firma de código gratuita proporcionada por <a href="https://signpath.io/" target="_blank" rel="noopener noreferrer" class="inline-link">SignPath.io</a>, certificado emitido por <a href="https://signpath.org/" target="_blank" rel="noopener noreferrer" class="inline-link">SignPath Foundation</a>. La firma en dos fases en CI cubre tanto el binario interno <code>CandleTracker.exe</code> como los instaladores NSIS y Portátil.',
      policyLink: 'Política de Firma ↗',
      securityLink: 'Política de Seguridad ↗',
      licenseLink: 'GNU AGPLv3 ↗',
      kickerPriv: 'ARQUITECTURA LOCAL-FIRST',
      privacyCardTitle: 'Cero telemetría, SQLite local',
      priv1: 'Sin analíticas, sin envío de errores, sin rastreadores ni cuentas de usuario.',
      priv2: 'Tus dibujos, bots, alertas y scripts viven exclusivamente en SQLite e IndexedDB local.',
      priv3: 'Los indicadores privados opcionales se cargan localmente vía personal-scripts.json en tu carpeta userData.',
      priv4: 'Licencia estricta GNU AGPLv3 — cualquier fork o SaaS derivado debe seguir siendo open source.',
      kickerVerify: 'VERIFICACIÓN DE INTEGRIDAD',
      verifyTitle: 'Verificar SHA-256 y primer arranque',
      winCardDesc:
        'Comprueba siempre los binarios descargados frente a SHA256SUMS.txt. En compilaciones comunitarias sin firma activa, pulsa Más información → Ejecutar de todas formas en Windows, o retira la cuarentena una vez en macOS:',
    },
    pwa: {
      kicker: 'WEB AUTOALOJADA Y PWA MÓVIL',
      title: 'Compila en local, ábrela en móvil',
      subtitle:
        'GitHub Releases distribuye únicamente instaladores de escritorio (Windows, Linux y macOS). Para usarla en móvil, sirve la build de producción en Node.js 22+ tras HTTPS (Caddy, Nginx o Tailscale) y añádela a la pantalla de inicio como PWA.',
      manualEn: 'Manual de Usuario (EN) ↗',
      manualEs: 'Manual (ES) ↗',
    },
    faq: {
      title: 'Preguntas <span class="accent-ink">frecuentes</span>.',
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
        'Firma de código gratuita proporcionada por <a href="https://signpath.io/" target="_blank" rel="noopener noreferrer" class="inline-link">SignPath.io</a>, certificado por <a href="https://signpath.org/" target="_blank" rel="noopener noreferrer" class="inline-link">SignPath Foundation</a>.',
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

  const lb = document.getElementById('lightbox');
  if (lb && !lb.hidden) {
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

  const fallbackHref = latestReleaseState.htmlUrl || RELEASES_PAGE;

  const fileBindings = [
    {
      links: ['dl-win-setup', 'dl-win-setup-row'],
      nameId: 'name-win-setup',
      sizeId: 'size-win-setup',
      fallbackName: `CandleTracker-${verNoV}-win-x64-setup.exe`,
      asset: assets.winSetup,
    },
    {
      links: ['dl-win-portable'],
      nameId: 'name-win-portable',
      sizeId: 'size-win-portable',
      fallbackName: `CandleTracker-${verNoV}-win-x64-portable.exe`,
      asset: assets.winPortable,
    },
    {
      links: ['dl-linux-appimage', 'dl-linux-appimage-row'],
      nameId: 'name-linux-appimage',
      sizeId: 'size-linux-appimage',
      fallbackName: `CandleTracker-${verNoV}-linux-x86_64.AppImage`,
      asset: assets.linuxAppImage,
    },
    {
      links: ['dl-linux-deb'],
      nameId: 'name-linux-deb',
      sizeId: 'size-linux-deb',
      fallbackName: `CandleTracker-${verNoV}-linux-amd64.deb`,
      asset: assets.linuxDeb,
    },
    {
      links: ['dl-mac-arm64', 'dl-mac-arm64-row'],
      nameId: 'name-mac-arm64',
      sizeId: 'size-mac-arm64',
      fallbackName: `CandleTracker-${verNoV}-mac-arm64.dmg`,
      asset: assets.macArm64,
    },
    {
      links: ['dl-mac-x64'],
      nameId: 'name-mac-x64',
      sizeId: 'size-mac-x64',
      fallbackName: `CandleTracker-${verNoV}-mac-x64.dmg`,
      asset: assets.macX64,
    },
  ];

  for (const item of fileBindings) {
    const href = item.asset?.url || fallbackHref;
    for (const id of item.links) {
      const a = document.getElementById(id);
      if (a) a.href = href;
    }
    const nameEl = document.getElementById(item.nameId);
    if (nameEl) nameEl.textContent = item.asset?.name || item.fallbackName;

    const sizeEl = document.getElementById(item.sizeId);
    if (sizeEl) sizeEl.textContent = item.asset?.size ? formatBytes(item.asset.size) : '';
  }

  const shaLink = document.getElementById('dl-sha256');
  if (shaLink) {
    shaLink.href = assets.sha256?.url || fallbackHref;
  }

  // Highlight visitor's OS column and status label
  document.querySelectorAll('[data-os-card]').forEach((card) => {
    const os = card.getAttribute('data-os-card');
    const isMatch = os === detectedOs;
    card.classList.toggle('is-detected', isMatch);
    const tag = card.querySelector('[data-os-status]');
    if (tag) {
      tag.textContent = isMatch ? t('download.detected') : t('download.platform');
    }
  });

  // Update Hero & Release Box primary download CTAs
  const osMap = {
    windows: { label: 'Windows', asset: assets.winSetup },
    linux: { label: 'Linux', asset: assets.linuxAppImage },
    macos: { label: 'macOS', asset: assets.macArm64 },
  };
  const match = osMap[detectedOs];

  const ctaPairs = [
    ['hero-primary-download', 'hero-primary-download-label', '#download'],
    ['release-quick-download', 'release-quick-download-label', '#os-grid'],
  ];

  for (const [btnId, labelId, anchorFallback] of ctaPairs) {
    const btn = document.getElementById(btnId);
    const lbl = document.getElementById(labelId);
    if (!btn || !lbl) continue;
    if (match) {
      lbl.textContent = t('hero.downloadForOs')
        .replace('{os}', match.label)
        .replace('{ver}', ver);
      btn.href = match.asset?.url || anchorFallback;
    } else {
      lbl.textContent = `${t('hero.downloadCta')} · ${ver}`;
      btn.href = anchorFallback;
    }
  }
}

async function fetchLatestRelease() {
  try {
    const cachedRaw = sessionStorage.getItem('ct_latest_release_v2');
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw);
      if (Date.now() - cached.ts < 10 * 60 * 1000 && cached.data) {
        latestReleaseState = cached.data;
        updateReleaseUi();
        return;
      }
    }
  } catch {
    // ignore storage errors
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
        'ct_latest_release_v2',
        JSON.stringify({ ts: Date.now(), data: latestReleaseState })
      );
    } catch {
      // ignore storage quota
    }

    updateReleaseUi();
  } catch {
    // Graceful fallback remains active
  }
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
  const counter = document.getElementById('lightbox-counter');
  if (img) {
    img.src = shot.src;
    img.alt = t(shot.titleKey);
  }
  if (counter) {
    counter.textContent = `${shot.indexLabel} / 0${SHOTS.length} — ${t(shot.titleKey)}`;
  }
  if (cap) {
    cap.textContent = t(shot.captionKey);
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

  // Fullscreen Lightbox triggers across Hero + 2-per-row Gallery
  document.querySelectorAll('[data-shot-index]').forEach((el) => {
    el.addEventListener('click', () => {
      const idx = Number.parseInt(el.getAttribute('data-shot-index') || '0', 10);
      openLightboxByIndex(Number.isFinite(idx) ? idx : 0);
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
}

initInteractions();
applyTranslations();
void fetchLatestRelease();

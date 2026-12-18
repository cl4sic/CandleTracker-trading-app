import React, { createContext, useContext, useEffect } from 'react';
import type { AppLanguage } from '@candletracker/shared';

export interface Translations {
  // Header & Modes
  candles: string;
  heikinAshi: string;
  line: string;
  normalScale: string;
  logScale: string;
  toggleScaleTitle: string;
  autoBtn: string;
  autoScaleTitle: string;
  indicators: string;
  scripts: string;
  alerts: string;
  chartWorkspace: string;
  botsWorkspace: string;
  exportJson: string;
  importJson: string;
  toggleWatchlist: string;
  searchSymbolAria: (symbol: string) => string;
  languageLabel: string;
  switchLanguageTitle: string;
  commandPaletteBtn: string;
  commandPaletteTitle: string;
  userManualTitle: string;
  feedLive: string;
  feedPolling: string;
  feedSyncing: string;
  feedOffline: string;
  feedReconnectHint: string;
  retryBtn: string;
  closePanelLabel: string;
  searchIndicatorsPlaceholder: string;
  noIndicatorsMatch: (query: string) => string;

  // Short Mobile Drawing Labels
  toolPointerShort: string;
  toolTrendlineShort: string;
  toolHlineShort: string;
  toolVlineShort: string;
  toolChannelShort: string;
  toolLongPositionShort: string;
  toolShortPositionShort: string;
  toolBrushShort: string;
  toolRulerShort: string;
  toolTextShort: string;

  // Chart & Panes
  fitView: string;
  normalViewBtn: string;
  restoreNormalTitle: string;
  maximizePaneTitle: string;
  hideIndicator: string;
  showIndicator: string;
  parameters: string;
  overlapWith: (target: string) => string;
  overlapMenuPrompt: string;
  overlapInPanel: string;
  separateToOwnPane: string;
  separateBtn: string;
  moveUp: string;
  moveDown: string;
  removeIndicator: string;
  hiddenBadge: string;
  leftShort: string;
  rightShort: string;
  flipScaleSideTitle: string;
  annotationPlaceholder: string;
  saveText: string;
  cancelText: string;
  loadingSymbol: (symbol: string, tf: string) => string;
  loadErrorSymbol: (symbol: string) => string;
  toolHintPrefix: string;
  cancelTool: string;

  // Drawing Toolbar & Context Bar
  toolPointer: string;
  toolTrendline: string;
  toolVline: string;
  toolHline: string;
  toolChannel: string;
  toolLongPosition: string;
  toolShortPosition: string;
  toolBrush: string;
  toolRuler: string;
  toolText: string;
  magnetLabel: string;
  magnetTitle: string;
  visibleLabel: string;
  hiddenLabel: string;
  hideDrawingsTitle: string;
  showDrawingsTitle: string;
  deleteLabel: string;
  clearLabel: string;
  deleteSelectedTitle: string;
  clearAllTitle: string;
  undoLabel: string;
  redoLabel: string;
  undoTitle: string;
  redoTitle: string;
  lineSolid: string;
  lineDashed: string;
  lineDotted: string;
  textEditBtn: string;
  duplicateDrawingTitle: string;
  unlockDrawing: string;
  lockDrawing: string;
  deleteDrawing: string;

  // Watchlist & Symbol Search
  watchlistTitle: string;
  addBtn: string;
  emptyWatchlist: string;
  removeSymbol: (symbol: string) => string;
  searchPlaceholder: string;
  searchingMarkets: string;
  noSymbolsFound: (query: string) => string;
  inWatchlist: string;

  // Indicators Modal
  indicatorsModalTitle: string;
  parametersTitle: (name: string) => string;
  scriptsEditorBtn: string;
  displayNameLabel: string;
  displayNamePlaceholder: string;
  generalParamsGroup: string;
  noEditableParams: string;
  resetDefaultsBtn: string;
  doneBtn: string;
  activeIndicatorsHeading: (count: number) => string;
  ownPaneOption: string;
  overlapOption: (hostName: string) => string;
  axisPrefix: string;
  overlayTag: string;
  mergedTag: string;
  paneTag: string;
  priceTag: string;
  subpaneTag: string;
  builtInSectionHeading: string;
  customScriptsSectionHeading: (count: number) => string;
  createOrEditScripts: string;
  noCustomScriptsHint: string;

  // Alerts Modal
  alertsCenterTitle: string;
  soundOn: string;
  soundMuted: string;
  newAlertRule: string;
  symbolLabel: string;
  timeframeLabel: string;
  nameOptionalLabel: string;
  nameOptionalPlaceholder: string;
  conditionLabel: string;
  targetPriceLabel: string;
  indicatorScriptLabel: string;
  selectPlaceholder: string;
  webhookLabel: string;
  createAlertBtn: string;
  configuredRulesHeading: (count: number) => string;
  noActiveAlerts: string;
  activeState: string;
  pausedState: string;
  triggerHistoryHeading: (count: number) => string;
  markAllReadBtn: string;
  noTriggeredAlerts: string;
  condPriceAbove: string;
  condPriceBelow: string;
  condClusterLong: string;
  condClusterShort: string;
  condClusterDivBull: string;
  condClusterDivBear: string;
  condAoGreen: string;
  condAoRed: string;
  condAoCrossUp: string;
  condAoCrossDown: string;
  condCustomIndicator: string;

  // User Scripts Modal
  scriptsModalTitle: string;
  newScriptBtn: string;
  duplicateBtn: string;
  noSavedScripts: string;
  scriptNameLabel: string;
  scriptDescLabel: string;
  scriptDescPlaceholder: string;
  targetPaneLabel: string;
  paneOverlayOption: string;
  paneSeparateOption: string;
  paramInputsHeading: (count: number) => string;
  addInputBtn: string;
  requiredFnHint: string;
  validateAndTestBtn: string;
  saveAndApplyBtn: string;
  copySuffix: string;

  // Mobile Bottom Bar
  mobileWatchlist: string;
  mobileDrawings: string;
  mobileIndicators: string;
  mobileScripts: string;
  mobileAlerts: string;
  mobileBots: string;
  mobileClearDrawings: string;
}

const EN: Translations = {
  candles: 'Candles',
  heikinAshi: 'Heikin Ashi',
  line: 'Line',
  normalScale: 'Normal',
  logScale: 'Log',
  toggleScaleTitle: 'Toggle Normal / Logarithmic scale',
  autoBtn: 'Auto',
  autoScaleTitle: 'Vertical auto-fit (disabled by default for free zoom)',
  indicators: 'Indicators',
  scripts: 'Scripts',
  alerts: 'Alerts',
  chartWorkspace: 'Chart',
  botsWorkspace: 'Bots',
  exportJson: 'Export JSON',
  importJson: 'Import JSON',
  toggleWatchlist: 'Show or hide Watchlist',
  searchSymbolAria: (symbol) => `Search symbol (current ${symbol})`,
  languageLabel: 'EN',
  switchLanguageTitle: 'Switch language (English / Español)',
  commandPaletteBtn: 'Commands',
  commandPaletteTitle: 'Open Command Palette (Ctrl+K)',
  userManualTitle: 'User Manual & Keyboard Shortcuts (?)',
  feedLive: 'LIVE',
  feedPolling: 'POLL',
  feedSyncing: 'SYNC',
  feedOffline: 'OFFLINE',
  feedReconnectHint: 'Click to refresh candles & reconnect feed',
  retryBtn: 'Retry',
  closePanelLabel: 'Close panel',
  searchIndicatorsPlaceholder: 'Filter indicators or scripts...',
  noIndicatorsMatch: (query) => `No indicators match "${query}".`,
  toolPointerShort: 'Pointer',
  toolTrendlineShort: 'Trend',
  toolHlineShort: 'Horiz.',
  toolVlineShort: 'Vert.',
  toolChannelShort: 'Channel',
  toolLongPositionShort: 'Long',
  toolShortPositionShort: 'Short',
  toolBrushShort: 'Brush',
  toolRulerShort: 'Ruler',
  toolTextShort: 'Text',

  fitView: 'Fit view',
  normalViewBtn: 'Normal',
  restoreNormalTitle: 'Restore normal view (or double-click)',
  maximizePaneTitle: 'Fullscreen pane (or double-click)',
  hideIndicator: 'Hide indicator',
  showIndicator: 'Show indicator',
  parameters: 'Parameters',
  overlapWith: (target) => `Overlap with ${target} (opposite axis)`,
  overlapMenuPrompt: 'Overlap in panel...',
  overlapInPanel: 'Overlap in panel:',
  separateToOwnPane: 'Move to own panel',
  separateBtn: 'Split',
  moveUp: 'Move panel up',
  moveDown: 'Move panel down',
  removeIndicator: 'Remove indicator',
  hiddenBadge: 'Hidden',
  leftShort: 'Left',
  rightShort: 'Right',
  flipScaleSideTitle: 'Switch Left / Right Y-axis',
  annotationPlaceholder: 'Write a note...',
  saveText: 'Save note',
  cancelText: 'Cancel note',
  loadingSymbol: (symbol, tf) => `Loading ${symbol} (${tf})...`,
  loadErrorSymbol: (symbol) => `Could not load data for ${symbol}`,
  toolHintPrefix: 'Tool:',
  cancelTool: 'Cancel tool',

  toolPointer: 'Pointer / Crosshair',
  toolTrendline: 'Trendline',
  toolVline: 'Vertical Line',
  toolHline: 'Horizontal Line',
  toolChannel: 'Parallel Channel',
  toolLongPosition: 'Long Position (TP / SL)',
  toolShortPosition: 'Short Position (TP / SL)',
  toolBrush: 'Brush / Freehand',
  toolRuler: 'Measure Ruler',
  toolText: 'Text / Note',
  magnetLabel: 'Magnet',
  magnetTitle: 'OHLC Magnet (Snap to Open/High/Low/Close)',
  visibleLabel: 'Visible',
  hiddenLabel: 'Hidden',
  hideDrawingsTitle: 'Hide all drawings',
  showDrawingsTitle: 'Show all drawings',
  deleteLabel: 'Delete',
  clearLabel: 'Clear',
  deleteSelectedTitle: 'Delete selected drawing (Del)',
  clearAllTitle: 'Clear all drawings',
  undoLabel: 'Undo',
  redoLabel: 'Redo',
  undoTitle: 'Undo drawing action (Ctrl+Z)',
  redoTitle: 'Redo drawing action (Ctrl+Shift+Z)',
  lineSolid: 'Solid',
  lineDashed: 'Dashed',
  lineDotted: 'Dotted',
  textEditBtn: 'Text',
  duplicateDrawingTitle: 'Duplicate drawing (Ctrl+D)',
  unlockDrawing: 'Unlock drawing',
  lockDrawing: 'Lock drawing',
  deleteDrawing: 'Delete drawing',

  watchlistTitle: 'Watchlist',
  addBtn: 'Add',
  emptyWatchlist: 'Watchlist is empty. Click "Add" to search tickers.',
  removeSymbol: (symbol) => `Remove ${symbol}`,
  searchPlaceholder: 'Search symbol (e.g. ETHUSDT, SOLUSDT, GOLD, USOIL, NASDAQ, NVDA)...',
  searchingMarkets: 'Searching markets...',
  noSymbolsFound: (query) => `No symbols found for "${query}".`,
  inWatchlist: 'In Watchlist',

  indicatorsModalTitle: 'Indicators & Scripts',
  parametersTitle: (name) => `Parameters: ${name}`,
  scriptsEditorBtn: 'Script Editor',
  displayNameLabel: 'Display Name (legend)',
  displayNamePlaceholder: 'Custom name (optional)',
  generalParamsGroup: 'General Parameters',
  noEditableParams: 'This indicator defines no editable parameters.',
  resetDefaultsBtn: 'Reset to defaults',
  doneBtn: 'Done',
  activeIndicatorsHeading: (count) => `Active on chart (${count})`,
  ownPaneOption: 'Own panel (Right axis)',
  overlapOption: (hostName) => `Overlap on: ${hostName}`,
  axisPrefix: 'Axis:',
  overlayTag: 'Overlay',
  mergedTag: 'Overlaid',
  paneTag: 'Panel',
  priceTag: 'Price',
  subpaneTag: 'Subpanel',
  builtInSectionHeading: 'Base Indicators',
  customScriptsSectionHeading: (count) => `My Indicators & Scripts (${count})`,
  createOrEditScripts: '+ Create or edit scripts',
  noCustomScriptsHint:
    'No custom scripts saved yet. Open the Script Editor to build TypeScript indicators using CandleTracker primitives.',

  alertsCenterTitle: 'Alerts Center',
  soundOn: 'Sound ON',
  soundMuted: 'Muted',
  newAlertRule: 'New Alert Rule',
  symbolLabel: 'Symbol',
  timeframeLabel: 'Timeframe',
  nameOptionalLabel: 'Name (optional)',
  nameOptionalPlaceholder: 'e.g. BTC Breakout',
  conditionLabel: 'Condition',
  targetPriceLabel: 'Target Price',
  indicatorScriptLabel: 'Indicator / Script',
  selectPlaceholder: 'Select...',
  webhookLabel: 'Discord / Telegram Webhook (optional)',
  createAlertBtn: 'Create Alert',
  configuredRulesHeading: (count) => `Configured Rules (${count})`,
  noActiveAlerts: 'No active alerts.',
  activeState: 'Active',
  pausedState: 'Paused',
  triggerHistoryHeading: (count) => `Trigger History (${count})`,
  markAllReadBtn: 'Mark all read',
  noTriggeredAlerts: 'No alerts triggered yet.',
  condPriceAbove: 'Price crosses above level',
  condPriceBelow: 'Price crosses below level',
  condClusterLong: 'Cluster RSI: LONG signal',
  condClusterShort: 'Cluster RSI: SHORT signal',
  condClusterDivBull: 'Cluster RSI: Bullish Divergence (DIV+)',
  condClusterDivBear: 'Cluster RSI: Bearish Divergence (DIV-)',
  condAoGreen: 'AO_Norm+ADX: Change to Green',
  condAoRed: 'AO_Norm+ADX: Change to Red',
  condAoCrossUp: 'AO_Norm+ADX: Cross Zero Up',
  condAoCrossDown: 'AO_Norm+ADX: Cross Zero Down',
  condCustomIndicator: 'Custom Indicator / Script',

  scriptsModalTitle: 'TypeScript Indicator Editor',
  newScriptBtn: 'New',
  duplicateBtn: 'Duplicate',
  noSavedScripts: 'No saved scripts yet.',
  scriptNameLabel: 'Script Name',
  scriptDescLabel: 'Description',
  scriptDescPlaceholder: 'Short description...',
  targetPaneLabel: 'Target Panel',
  paneOverlayOption: 'Overlay (on price)',
  paneSeparateOption: 'Separate subpanel',
  paramInputsHeading: (count) => `Configurable Inputs (${count})`,
  addInputBtn: 'Add Input',
  requiredFnHint: 'Required function:',
  validateAndTestBtn: 'Validate & Test',
  saveAndApplyBtn: 'Save & Apply to chart',
  copySuffix: '(Copy)',

  mobileWatchlist: 'Watchlist',
  mobileDrawings: 'Drawings',
  mobileIndicators: 'Indicators',
  mobileScripts: 'Scripts',
  mobileAlerts: 'Alerts',
  mobileBots: 'Bots',
  mobileClearDrawings: 'Clear all drawings for this asset',
};

const ES: Translations = {
  candles: 'Velas',
  heikinAshi: 'Heikin Ashi',
  line: 'Línea',
  normalScale: 'Normal',
  logScale: 'Log',
  toggleScaleTitle: 'Cambiar escala Normal / Logarítmica',
  autoBtn: 'Auto',
  autoScaleTitle: 'Autoajuste vertical (desactivado por defecto para zoom libre)',
  indicators: 'Indicadores',
  scripts: 'Scripts',
  alerts: 'Alertas',
  chartWorkspace: 'Gráfico',
  botsWorkspace: 'Bots',
  exportJson: 'Exportar JSON',
  importJson: 'Importar JSON',
  toggleWatchlist: 'Mostrar u ocultar Watchlist',
  searchSymbolAria: (symbol) => `Buscar símbolo (actual ${symbol})`,
  languageLabel: 'ES',
  switchLanguageTitle: 'Cambiar idioma (English / Español)',
  commandPaletteBtn: 'Comandos',
  commandPaletteTitle: 'Abrir Paleta de Comandos (Ctrl+K)',
  userManualTitle: 'Manual de Usuario y Atajos (?)',
  feedLive: 'VIVO',
  feedPolling: 'POLL',
  feedSyncing: 'SYNC',
  feedOffline: 'OFFLINE',
  feedReconnectHint: 'Haz clic para refrescar velas y reconectar el feed',
  retryBtn: 'Reintentar',
  closePanelLabel: 'Cerrar panel',
  searchIndicatorsPlaceholder: 'Filtrar indicadores o scripts...',
  noIndicatorsMatch: (query) => `No hay indicadores que coincidan con "${query}".`,
  toolPointerShort: 'Puntero',
  toolTrendlineShort: 'Tendencia',
  toolHlineShort: 'Horiz.',
  toolVlineShort: 'Vert.',
  toolChannelShort: 'Canal',
  toolLongPositionShort: 'Long',
  toolShortPositionShort: 'Short',
  toolBrushShort: 'Pincel',
  toolRulerShort: 'Regla',
  toolTextShort: 'Texto',

  fitView: 'Ajustar vista',
  normalViewBtn: 'Normal',
  restoreNormalTitle: 'Restaurar vista normal (o doble click)',
  maximizePaneTitle: 'Pantalla completa del indicador (o doble click)',
  hideIndicator: 'Ocultar indicador',
  showIndicator: 'Mostrar indicador',
  parameters: 'Parámetros',
  overlapWith: (target) => `Solapar con ${target} (eje opuesto)`,
  overlapMenuPrompt: 'Solapar en otro panel...',
  overlapInPanel: 'Solapar en panel:',
  separateToOwnPane: 'Separar a panel propio',
  separateBtn: 'Separar',
  moveUp: 'Subir panel',
  moveDown: 'Bajar panel',
  removeIndicator: 'Eliminar indicador',
  hiddenBadge: 'Oculto',
  leftShort: 'Izq',
  rightShort: 'Der',
  flipScaleSideTitle: 'Cambiar eje Izquierdo / Derecho',
  annotationPlaceholder: 'Escribe una nota...',
  saveText: 'Guardar texto',
  cancelText: 'Cancelar texto',
  loadingSymbol: (symbol, tf) => `Cargando ${symbol} (${tf})...`,
  loadErrorSymbol: (symbol) => `No se pudieron cargar los datos de ${symbol}`,
  toolHintPrefix: 'Herramienta:',
  cancelTool: 'Cancelar herramienta',

  toolPointer: 'Puntero / Crosshair',
  toolTrendline: 'Línea de tendencia',
  toolVline: 'Línea vertical',
  toolHline: 'Línea horizontal',
  toolChannel: 'Canal paralelo',
  toolLongPosition: 'Posición Long (TP / SL)',
  toolShortPosition: 'Posición Short (TP / SL)',
  toolBrush: 'Pincel / Trazo libre',
  toolRuler: 'Regla de medición',
  toolText: 'Texto / Anotación',
  magnetLabel: 'Imán',
  magnetTitle: 'Imán OHLC (Snap a Open/High/Low/Close)',
  visibleLabel: 'Visible',
  hiddenLabel: 'Oculto',
  hideDrawingsTitle: 'Ocultar todos los dibujos',
  showDrawingsTitle: 'Mostrar todos los dibujos',
  deleteLabel: 'Borrar',
  clearLabel: 'Limpiar',
  deleteSelectedTitle: 'Borrar dibujo seleccionado (Supr)',
  clearAllTitle: 'Borrar todos los dibujos',
  undoLabel: 'Deshacer',
  redoLabel: 'Rehacer',
  undoTitle: 'Deshacer cambio en dibujos (Ctrl+Z)',
  redoTitle: 'Rehacer cambio en dibujos (Ctrl+Shift+Z)',
  lineSolid: 'Sólida',
  lineDashed: 'Guiones',
  lineDotted: 'Punteada',
  textEditBtn: 'Texto',
  duplicateDrawingTitle: 'Duplicar dibujo (Ctrl+D)',
  unlockDrawing: 'Desbloquear dibujo',
  lockDrawing: 'Bloquear dibujo',
  deleteDrawing: 'Eliminar dibujo',

  watchlistTitle: 'Watchlist',
  addBtn: 'Añadir',
  emptyWatchlist: 'Watchlist vacía. Pulsa "Añadir" para buscar tickers.',
  removeSymbol: (symbol) => `Quitar ${symbol}`,
  searchPlaceholder: 'Buscar símbolo (ej. ETHUSDT, SOLUSDT, GOLD, USOIL, NASDAQ, NVDA)...',
  searchingMarkets: 'Buscando mercados...',
  noSymbolsFound: (query) => `No se encontraron símbolos para "${query}".`,
  inWatchlist: 'En Watchlist',

  indicatorsModalTitle: 'Indicadores y Scripts',
  parametersTitle: (name) => `Parámetros: ${name}`,
  scriptsEditorBtn: 'Editor Scripts',
  displayNameLabel: 'Nombre visible (leyenda)',
  displayNamePlaceholder: 'Nombre personalizado (opcional)',
  generalParamsGroup: 'Parámetros Generales',
  noEditableParams: 'Este indicador no define parámetros editables.',
  resetDefaultsBtn: 'Restablecer valores por defecto',
  doneBtn: 'Listo',
  activeIndicatorsHeading: (count) => `Activos en el gráfico (${count})`,
  ownPaneOption: 'Panel propio (eje Der)',
  overlapOption: (hostName) => `Solapar en: ${hostName}`,
  axisPrefix: 'Eje:',
  overlayTag: 'Overlay',
  mergedTag: 'Solapado',
  paneTag: 'Panel',
  priceTag: 'Precio',
  subpaneTag: 'Subpanel',
  builtInSectionHeading: 'Indicadores Base',
  customScriptsSectionHeading: (count) => `Mis Indicadores y Scripts (${count})`,
  createOrEditScripts: '+ Crear o editar scripts',
  noCustomScriptsHint:
    'Aún no tienes scripts propios guardados. Abre el Editor de Scripts para crear indicadores en TypeScript con las primitivas de CandleTracker.',

  alertsCenterTitle: 'Centro de Alertas',
  soundOn: 'Sonido ON',
  soundMuted: 'Silenciado',
  newAlertRule: 'Nueva Regla de Alerta',
  symbolLabel: 'Símbolo',
  timeframeLabel: 'Temporalidad',
  nameOptionalLabel: 'Nombre (opcional)',
  nameOptionalPlaceholder: 'Ej. BTC Ruptura',
  conditionLabel: 'Condición',
  targetPriceLabel: 'Precio Objetivo',
  indicatorScriptLabel: 'Indicador / Script',
  selectPlaceholder: 'Seleccionar...',
  webhookLabel: 'Webhook Discord / Telegram (opcional)',
  createAlertBtn: 'Crear Alerta',
  configuredRulesHeading: (count) => `Reglas Configuradas (${count})`,
  noActiveAlerts: 'No hay alertas activas.',
  activeState: 'Activa',
  pausedState: 'Pausada',
  triggerHistoryHeading: (count) => `Historial de Disparos (${count})`,
  markAllReadBtn: 'Marcar todas leídas',
  noTriggeredAlerts: 'Aún no se ha disparado ninguna alerta.',
  condPriceAbove: 'Precio cruza arriba de nivel',
  condPriceBelow: 'Precio cruza abajo de nivel',
  condClusterLong: 'Cluster RSI: Señal LONG',
  condClusterShort: 'Cluster RSI: Señal SHORT',
  condClusterDivBull: 'Cluster RSI: Divergencia Alcista (DIV+)',
  condClusterDivBear: 'Cluster RSI: Divergencia Bajista (DIV-)',
  condAoGreen: 'AO_Norm+ADX: Cambio a Verde',
  condAoRed: 'AO_Norm+ADX: Cambio a Rojo',
  condAoCrossUp: 'AO_Norm+ADX: Cruce Cero Arriba',
  condAoCrossDown: 'AO_Norm+ADX: Cruce Cero Abajo',
  condCustomIndicator: 'Indicador / Script Personalizado',

  scriptsModalTitle: 'Editor de Indicadores TypeScript',
  newScriptBtn: 'Nuevo',
  duplicateBtn: 'Duplicar',
  noSavedScripts: 'Sin scripts guardados aún.',
  scriptNameLabel: 'Nombre del Script',
  scriptDescLabel: 'Descripción',
  scriptDescPlaceholder: 'Descripción breve...',
  targetPaneLabel: 'Panel de Destino',
  paneOverlayOption: 'Overlay (sobre precio)',
  paneSeparateOption: 'Subpanel separado',
  paramInputsHeading: (count) => `Inputs Parametrizables (${count})`,
  addInputBtn: 'Añadir Input',
  requiredFnHint: 'Función requerida:',
  validateAndTestBtn: 'Validar y Probar',
  saveAndApplyBtn: 'Guardar y Aplicar al gráfico',
  copySuffix: '(Copia)',

  mobileWatchlist: 'Watchlist',
  mobileDrawings: 'Dibujos',
  mobileIndicators: 'Indicadores',
  mobileScripts: 'Scripts',
  mobileAlerts: 'Alertas',
  mobileBots: 'Bots',
  mobileClearDrawings: 'Limpiar todos los dibujos de este activo',
};

const DICTIONARIES: Record<AppLanguage, Translations> = {
  en: EN,
  es: ES,
};

const I18nContext = createContext<{ lang: AppLanguage; t: Translations }>({
  lang: 'en',
  t: EN,
});

export const I18nProvider: React.FC<{
  language?: AppLanguage;
  children: React.ReactNode;
}> = ({ language = 'en', children }) => {
  const lang: AppLanguage = language === 'es' ? 'es' : 'en';

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  return (
    <I18nContext.Provider value={{ lang, t: DICTIONARIES[lang] }}>
      {children}
    </I18nContext.Provider>
  );
};

export function getTranslations(language?: AppLanguage): Translations {
  return language === 'es' ? ES : EN;
}

export function useI18n(): { lang: AppLanguage; t: Translations } {
  return useContext(I18nContext);
}

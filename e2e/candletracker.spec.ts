import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const DEFAULT_SYMBOLS = new Set(['BTCUSDT', 'GOLD', 'USOIL', 'SP500']);

interface AttachedErrorMonitor {
  assertZeroErrors: () => void;
}

// Chromium logs an uncatchable network-level console error when an external Binance WS
// server has a Ping frame already in flight while the client intentionally closes the
// stream during a symbol/timeframe switch. Keep strict zero-error assertions for all
// other console errors, page errors, and HTTP >=500 responses.
const BENIGN_BINANCE_WS_CLOSE_RACE =
  /WebSocket connection to 'wss:\/\/[^']*binance[^']*' failed:\s*(Ping received after close|WebSocket is closed before the connection is established)/i;

function attachErrorMonitor(page: Page): AttachedErrorMonitor {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (BENIGN_BINANCE_WS_CLOSE_RACE.test(text)) {
        return;
      }
      consoleErrors.push(text);
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('response', (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    assertZeroErrors: () => {
      expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
      expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
      expect(serverErrors, `HTTP >=500 errors: ${serverErrors.join(' | ')}`).toEqual([]);
    },
  };
}

async function resetWorkspaceViaApi(request: APIRequestContext): Promise<void> {
  const [drawingsRes, alertsRes, scriptsRes, watchlistRes, prefsRes, botsRes] = await Promise.all([
    request.get('/api/storage/drawings'),
    request.get('/api/storage/alerts'),
    request.get('/api/storage/user-scripts'),
    request.get('/api/storage/watchlist'),
    request.get('/api/storage/preferences'),
    request.get('/api/bots'),
  ]);

  expect(drawingsRes.ok()).toBe(true);
  expect(alertsRes.ok()).toBe(true);
  expect(scriptsRes.ok()).toBe(true);
  expect(watchlistRes.ok()).toBe(true);
  expect(prefsRes.ok()).toBe(true);
  expect(botsRes.ok()).toBe(true);

  const drawings = (await drawingsRes.json()) as Array<{ id: string }>;
  const alerts = (await alertsRes.json()) as Array<{ id: string }>;
  const scripts = (await scriptsRes.json()) as Array<{ id: string }>;
  const watchlist = (await watchlistRes.json()) as Array<{ id: string; symbol: string }>;
  const currentPrefs = (await prefsRes.json()) as { updatedAt?: number } | null;
  const bots = (await botsRes.json()) as Array<{ id: string }>;

  await Promise.all([
    ...drawings.map((d) => request.delete(`/api/storage/drawings/${encodeURIComponent(d.id)}`)),
    ...alerts.map((a) => request.delete(`/api/storage/alerts/${encodeURIComponent(a.id)}`)),
    ...scripts.map((s) => request.delete(`/api/storage/user-scripts/${encodeURIComponent(s.id)}`)),
    ...bots.map((b) => request.delete(`/api/bots/${encodeURIComponent(b.id)}`)),
    ...watchlist
      .filter((w) => !DEFAULT_SYMBOLS.has(w.symbol.toUpperCase()))
      .map((w) => request.delete(`/api/storage/watchlist/${encodeURIComponent(w.id)}`)),
  ]);

  const resetUpdatedAt = Math.max(Date.now(), (currentPrefs?.updatedAt ?? 0) + 1);
  const prefRes = await request.put('/api/storage/preferences', {
    data: {
      id: 'default',
      activeSymbol: 'BTCUSDT',
      timeframe: '4h',
      seriesMode: 'candles',
      priceScaleMode: 'normal',
      magnetEnabled: false,
      drawingsVisible: true,
      watchlistOpen: true,
      soundAlertsEnabled: true,
      activeIndicators: [],
      updatedAt: resetUpdatedAt,
      deletedAt: null,
    },
  });
  expect(prefRes.ok()).toBe(true);
}

async function waitForChartDataLoaded(
  page: Page,
  expectedSymbol: string,
  minPrice = 0.0001,
  maxPrice = 10_000_000
): Promise<number> {
  const legend = page.getByTestId('pane-0-legend');
  await expect(legend).toBeVisible();
  await expect(legend).toContainText(expectedSymbol);

  let parsedClose = Number.NaN;
  await expect
    .poll(
      async () => {
        const text = (await legend.textContent()) ?? '';
        const match = text.match(/C\s+([\d,]+\.\d+|[\d,]+)/);
        if (!match) return Number.NaN;
        const val = Number(match[1]!.replace(/,/g, ''));
        parsedClose = val;
        return val;
      },
      {
        message: `Waiting for finite close price in [${minPrice}, ${maxPrice}] for ${expectedSymbol}`,
        timeout: 20_000,
      }
    )
    .toBeGreaterThanOrEqual(minPrice);

  expect(parsedClose).toBeLessThanOrEqual(maxPrice);

  // Confirm Lightweight Charts canvas is mounted and painted with real non-empty pixels
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const host = document.querySelector('[data-testid="candletracker-chart-canvas-host"]');
          if (!host) return 0;
          const canvases = Array.from(host.querySelectorAll('canvas'));
          const primary = canvases[0];
          if (!primary) return 0;
          const rect = primary.getBoundingClientRect();
          if (rect.width <= 200 || rect.height <= 150) return 0;
          const ctx = primary.getContext('2d');
          if (!ctx || primary.width <= 0 || primary.height <= 0) return 0;
          const data = ctx.getImageData(0, 0, primary.width, primary.height).data;
          let nonBgPixels = 0;
          for (let i = 0; i < data.length; i += 32) {
            const r = data[i]!;
            const g = data[i + 1]!;
            const b = data[i + 2]!;
            const a = data[i + 3]!;
            if (
              a > 0 &&
              (Math.abs(r - 11) > 4 || Math.abs(g - 14) > 4 || Math.abs(b - 20) > 4)
            ) {
              nonBgPixels += 1;
              if (nonBgPixels >= 10) break;
            }
          }
          return nonBgPixels;
        }),
      { timeout: 10_000 }
    )
    .toBeGreaterThan(0);

  return parsedClose;
}

async function switchSymbolFromWatchlist(
  page: Page,
  isMobile: boolean,
  symbol: string
): Promise<void> {
  const container = isMobile
    ? page.getByTestId('mobile-drawer')
    : page.getByTestId('watchlist-sidebar');

  if (isMobile) {
    await page.getByTestId('mobile-tab-watchlist').click();
    await expect(container).toBeVisible();
  }
  const responsePromise = page.waitForResponse(
    (res) =>
      res.url().includes('/api/markets/candles') &&
      res.url().includes(`symbol=${symbol}`) &&
      res.status() === 200
  );
  await container.getByTestId(`watchlist-item-${symbol}`).click();
  await responsePromise;
}

function parseNumericAfterLabel(text: string, label: string): number {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = text.match(new RegExp(`${escaped}:\\s*(-?[\\d,]+(?:\\.\\d+)?)`));
  if (!match) {
    throw new Error(`Could not parse number for label "${label}" in text: "${text}"`);
  }
  return Number(match[1]!.replace(/,/g, ''));
}

async function captureChartScreenshot(page: Page): Promise<Buffer> {
  return page.getByTestId('candletracker-chart-canvas-host').screenshot();
}

test.describe('CandleTracker End-to-End Verification Suite', () => {
  test.beforeEach(async ({ request }) => {
    await resetWorkspaceViaApi(request);
  });

  test('1. Carga BTCUSDT, GOLD, USOIL, SP500 y buscador dinámico de tickers', async ({
    page,
    isMobile,
  }) => {
    const monitor = attachErrorMonitor(page);

    await page.goto('/');
    await waitForChartDataLoaded(page, 'BTCUSDT', 1000, 1_000_000);

    // Watchlist assets with real OHLCV prices
    await switchSymbolFromWatchlist(page, isMobile, 'GOLD');
    await waitForChartDataLoaded(page, 'GOLD', 500, 20_000);

    await switchSymbolFromWatchlist(page, isMobile, 'USOIL');
    await waitForChartDataLoaded(page, 'USOIL', 10, 500);

    await switchSymbolFromWatchlist(page, isMobile, 'SP500');
    await waitForChartDataLoaded(page, 'SP500', 1000, 50_000);

    // Dynamic ticker search: ETHUSDT (Binance) + SILVER (Yahoo)
    await page.getByTestId('open-symbol-search-btn').click();
    await expect(page.getByTestId('symbol-search-modal')).toBeVisible();

    const searchInput = page.getByTestId('symbol-search-input');
    await searchInput.fill('ETHUSDT');
    const ethResult = page.getByTestId('symbol-result-ETHUSDT');
    await expect(ethResult).toBeVisible();

    const ethCandlesPromise = page.waitForResponse(
      (res) =>
        res.url().includes('/api/markets/candles') &&
        res.url().includes('symbol=ETHUSDT') &&
        res.status() === 200
    );
    await ethResult.click();
    await ethCandlesPromise;
    await waitForChartDataLoaded(page, 'ETHUSDT', 100, 100_000);

    // Also verify traditional search result (SILVER -> SI=F or Silver ETF/stock from Yahoo)
    await page.getByTestId('open-symbol-search-btn').click();
    await expect(page.getByTestId('symbol-search-modal')).toBeVisible();
    await page.getByTestId('symbol-search-input').fill('SILVER');
    const silverResult = page
      .locator('[data-testid^="symbol-result-"]')
      .filter({ hasText: /yahoo/i })
      .first();
    await expect(silverResult).toBeVisible();
    const silverTestId = await silverResult.getAttribute('data-testid');
    const silverSymbol = silverTestId!.replace('symbol-result-', '');
    const silverCandlesPromise = page.waitForResponse(
      (res) =>
        res.url().includes('/api/markets/candles') &&
        res.status() === 200
    );
    await silverResult.click();
    await silverCandlesPromise;
    await waitForChartDataLoaded(page, silverSymbol, 1, 5_000);

    monitor.assertZeroErrors();
  });

  test('2. Alterna escala Normal <-> Logarítmica y modos Velas / Heikin Ashi / Línea', async ({
    page,
    isMobile,
  }) => {
    const monitor = attachErrorMonitor(page);

    await page.goto('/');
    await waitForChartDataLoaded(page, 'BTCUSDT', 1000, 1_000_000);

    const scaleBtn = page.getByTestId('scale-toggle-btn');
    const legend = page.getByTestId('pane-0-legend');

    // Scale toggle: Normal -> Log -> Normal
    await expect(scaleBtn).toHaveText('Normal');
    await expect(scaleBtn).toHaveAttribute('aria-pressed', 'false');

    await scaleBtn.click();
    await expect(scaleBtn).toHaveText('Log');
    await expect(scaleBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(legend).toContainText('LOG');

    await scaleBtn.click();
    await expect(scaleBtn).toHaveText('Normal');
    await expect(scaleBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(legend).not.toContainText('LOG');

    // Series modes: Candles -> Heikin Ashi -> Line -> Candles
    const candlesImg = await captureChartScreenshot(page);

    if (isMobile) {
      const select = page.getByTestId('series-mode-select');
      await select.selectOption('heikin-ashi');
      await expect(legend).toContainText('HA');

      await select.selectOption('line');
      await expect(legend).not.toContainText('HA');
      await page.waitForTimeout(150);
      const lineImg = await captureChartScreenshot(page);
      expect(lineImg.equals(candlesImg)).toBe(false);

      await select.selectOption('candles');
      await expect(select).toHaveValue('candles');
    } else {
      await page.getByTestId('series-mode-heikin-ashi').click();
      await expect(page.getByTestId('series-mode-heikin-ashi')).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      await expect(legend).toContainText('HA');

      await page.getByTestId('series-mode-line').click();
      await expect(page.getByTestId('series-mode-line')).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      await expect(legend).not.toContainText('HA');
      await page.waitForTimeout(150);
      const lineImg = await captureChartScreenshot(page);
      expect(lineImg.equals(candlesImg)).toBe(false);

      await page.getByTestId('series-mode-candles').click();
      await expect(page.getByTestId('series-mode-candles')).toHaveAttribute(
        'aria-pressed',
        'true'
      );
    }

    monitor.assertZeroErrors();
  });

  test('3. Activación simultánea de AO_Norm+ADX y ML RSI + Div [BackQuant] con leyenda ADX Real/Visual y edición en vivo', async ({
    page,
    isMobile,
  }) => {
    const monitor = attachErrorMonitor(page);

    await page.goto('/');
    await waitForChartDataLoaded(page, 'BTCUSDT', 1000, 1_000_000);

    // Open Indicators Manager
    if (isMobile) {
      await page.getByTestId('mobile-tab-indicators').click();
    } else {
      await page.getByTestId('open-indicators-btn').click();
    }
    await expect(page.getByTestId('indicators-modal')).toBeVisible();

    // Activate both base indicators simultaneously
    await page.getByTestId('add-indicator-ao-norm-adx').click();
    await page.getByTestId('add-indicator-rsi').click();
    await page.getByTestId('indicators-modal-close').click();
    if (!isMobile) {
      // Ensure pointer is off chart canvas so legend consistently shows the latest bar
      await page.mouse.move(10, 10);
      await page.waitForTimeout(100);
    }

    // Verify both separate panes are mounted and rendered
    const aoPaneLegend = page.locator('[data-indicator-id="ao-norm-adx"]');
    const rsiPaneLegend = page.locator('[data-indicator-id="rsi"]');
    await expect(aoPaneLegend).toBeVisible();
    await expect(rsiPaneLegend).toBeVisible();

    // Verify DOM/canvas contains multiple panes (Price + AO_Norm+ADX + RSI)
    const paneCanvasCount = await page.evaluate(() => {
      const host = document.querySelector('[data-testid="candletracker-chart-canvas-host"]');
      return host ? host.querySelectorAll('canvas').length : 0;
    });
    expect(paneCanvasCount).toBeGreaterThanOrEqual(3);

    // Verify AO_Norm+ADX legend shows explicit ADX (Real) and ADX (Visual) with coherent 2x scaling
    const adxRealEl = page.getByTestId('legend-item-ao-norm-adx-adx_real');
    const adxVisualEl = page.getByTestId('legend-item-ao-norm-adx-adx_visual');
    await expect(adxRealEl).toBeVisible();
    await expect(adxVisualEl).toBeVisible();

    let adxRealInitial = Number.NaN;
    let adxVisualInitial = Number.NaN;
    await expect
      .poll(async () => {
        const realText = (await adxRealEl.textContent()) ?? '';
        const visText = (await adxVisualEl.textContent()) ?? '';
        if (realText.includes('—') || visText.includes('—')) return false;
        adxRealInitial = parseNumericAfterLabel(realText, 'ADX (Real)');
        adxVisualInitial = parseNumericAfterLabel(visText, 'ADX (Visual)');
        return Number.isFinite(adxRealInitial) && Number.isFinite(adxVisualInitial);
      })
      .toBe(true);

    expect(adxRealInitial).toBeGreaterThan(0);
    expect(Math.abs(adxVisualInitial - adxRealInitial * 2.0)).toBeLessThanOrEqual(0.05);

    // Verify RSI legend also renders computed values
    const rsiPlotEl = page.getByTestId('legend-item-rsi-rsi');
    await expect(rsiPlotEl).toBeVisible();
    await expect
      .poll(async () => {
        const text = (await rsiPlotEl.textContent()) ?? '';
        return !text.includes('—') && /RSI \(\d+\):\s*\d/.test(text);
      })
      .toBe(true);

    // Edit parameter live: adx_multi 2 -> 3
    await aoPaneLegend.locator('[data-testid^="pane-settings-"]').click();
    await expect(page.getByTestId('indicators-modal')).toBeVisible();
    const adxMultiInput = page.getByTestId('param-input-adx_multi');
    await expect(adxMultiInput).toBeVisible();
    await adxMultiInput.fill('3');
    await page.getByTestId('indicator-params-done-btn').click();
    if (!isMobile) {
      // Move pointer out of chart canvas onto header so legend reads the latest bar consistently
      await page.mouse.move(10, 10);
      await page.waitForTimeout(100);
    }

    // Verify ADX (Real) remains consistent while ADX (Visual) updates to ~3x ADX (Real)
    let adxRealAfter = Number.NaN;
    let adxVisualAfter = Number.NaN;
    await expect
      .poll(async () => {
        const realText = (await adxRealEl.textContent()) ?? '';
        const visText = (await adxVisualEl.textContent()) ?? '';
        adxRealAfter = parseNumericAfterLabel(realText, 'ADX (Real)');
        adxVisualAfter = parseNumericAfterLabel(visText, 'ADX (Visual)');
        return (
          Math.abs(adxRealAfter - adxRealInitial) <= 0.02 &&
          Math.abs(adxVisualAfter - adxRealAfter * 3.0) <= 0.06
        );
      })
      .toBe(true);

    expect(Math.abs(adxRealAfter - adxRealInitial)).toBeLessThanOrEqual(0.02);
    expect(adxVisualAfter).toBeGreaterThan(adxVisualInitial * 1.3);

    // Regression: switching Pane 0 to Logarithmic must NEVER bleed into oscillator sub-panes
    await page.getByTestId('scale-toggle-btn').click();
    await expect(page.getByTestId('pane-0-legend')).toHaveAttribute(
      'data-pane-scale',
      'logarithmic'
    );
    await expect(aoPaneLegend).toHaveAttribute('data-pane-scale', 'normal');
    await expect(rsiPaneLegend).toHaveAttribute('data-pane-scale', 'normal');

    // Verify Auto-Scale toggle defaults to OFF (false) and toggles cleanly
    const autoBtn = page.getByTestId('autoscale-toggle-btn');
    await expect(autoBtn).toHaveAttribute('aria-pressed', 'false');
    await autoBtn.click();
    await expect(autoBtn).toHaveAttribute('aria-pressed', 'true');
    await autoBtn.click();
    await expect(autoBtn).toHaveAttribute('aria-pressed', 'false');

    // Merge RSI onto AO_Norm+ADX pane (left & right Y-axes in same pane)
    const aoInstanceId = (await aoPaneLegend.getAttribute('data-testid'))!.replace(
      'indicator-pane-legend-',
      ''
    );
    const rsiInstanceId = (await rsiPaneLegend.getAttribute('data-testid'))!.replace(
      'indicator-pane-legend-',
      ''
    );
    if (isMobile) {
      await page.getByTestId('mobile-tab-indicators').click();
    } else {
      await page.getByTestId('open-indicators-btn').click();
    }
    await expect(page.getByTestId('indicators-modal')).toBeVisible();
    await page.getByTestId(`merge-indicator-${rsiInstanceId}`).selectOption(aoInstanceId);
    await page.getByTestId('indicators-modal-close').click();

    await expect(aoPaneLegend).toHaveAttribute('data-price-scale-side', 'right');
    await expect(rsiPaneLegend).toHaveAttribute('data-price-scale-side', 'left');
    await expect(page.getByTestId(`pane-axis-badge-${aoInstanceId}`)).toHaveText('Right');
    await expect(page.getByTestId(`pane-axis-badge-${rsiInstanceId}`)).toHaveText('Left');

    const mergedPaneGroups = await page.evaluate(() => {
      return document.querySelectorAll('[data-testid^="pane-legends-group-"]').length;
    });
    expect(mergedPaneGroups).toBe(1);
    const sharedGroup = page.getByTestId('pane-legends-group-1');
    await expect(sharedGroup.locator(`[data-testid="indicator-pane-legend-${aoInstanceId}"]`)).toBeVisible();
    await expect(sharedGroup.locator(`[data-testid="indicator-pane-legend-${rsiInstanceId}"]`)).toBeVisible();

    if (!isMobile) {
      // Double-click indicator pane (Pane 1) -> maximize to fullscreen, double-click again -> restore
      const wrapper = page.getByTestId('candletracker-chart-wrapper');
      const hostBox = await page.getByTestId('candletracker-chart-canvas-host').boundingBox();
      expect(hostBox).not.toBeNull();
      const pane1CenterX = Math.round(hostBox!.x + hostBox!.width * 0.5);
      const pane1CenterY = Math.round(hostBox!.y + hostBox!.height - 100);
      await page.mouse.dblclick(pane1CenterX, pane1CenterY);
      await expect(wrapper).toHaveAttribute('data-maximized-pane', '1');
      await expect(page.getByTestId('pane-0-legend')).toBeHidden();
      await expect(sharedGroup).toBeVisible();

      await page.mouse.dblclick(pane1CenterX, Math.round(hostBox!.y + hostBox!.height * 0.5));
      await expect(wrapper).toHaveAttribute('data-maximized-pane', '');
      await expect(page.getByTestId('pane-0-legend')).toBeVisible();

      // Double-click main price chart (Pane 0) -> maximize to fullscreen, double-click again -> restore
      const pane0CenterY = Math.round(hostBox!.y + 180);
      await page.mouse.dblclick(pane1CenterX, pane0CenterY);
      await expect(wrapper).toHaveAttribute('data-maximized-pane', '0');
      await expect(sharedGroup).toBeHidden();

      await page.mouse.dblclick(pane1CenterX, pane0CenterY);
      await expect(wrapper).toHaveAttribute('data-maximized-pane', '');
      await expect(sharedGroup).toBeVisible();
    }

    monitor.assertZeroErrors();
  });

  test('4. Dibujo de línea de tendencia, escala logarítmica y persistencia exacta tras page.reload()', async ({
    page,
    request,
    isMobile,
  }) => {
    const monitor = attachErrorMonitor(page);

    await page.goto('/');
    await waitForChartDataLoaded(page, 'BTCUSDT', 1000, 1_000_000);

    // Select Trendline tool
    if (isMobile) {
      await page.getByTestId('mobile-tab-drawings').click();
      await page.getByTestId('tool-trendline-mobile').click();
    } else {
      await page.getByTestId('tool-trendline').click();
    }
    await expect(page.getByTestId('active-drawing-hint')).toContainText('trendline', {
      ignoreCase: true,
    });

    // Draw trendline on Pane 0 canvas with real pointer/touch clicks near vertical middle
    const canvasHost = page.getByTestId('candletracker-chart-canvas-host');
    const box = await canvasHost.boundingBox();
    expect(box).not.toBeNull();

    const p1 = {
      x: Math.round(box!.x + box!.width * 0.3),
      y: Math.round(box!.y + box!.height * 0.45),
    };
    const p2 = {
      x: Math.round(box!.x + box!.width * 0.62),
      y: Math.round(box!.y + box!.height * 0.55),
    };

    const syncAfterDrawingPromise = page.waitForResponse(async (res) => {
      if (!res.url().includes('/api/storage/sync') || res.status() !== 200) {
        return false;
      }
      try {
        const body = (await res.json()) as {
          snapshot?: { drawings?: Array<{ tool?: string; deletedAt?: number | null }> };
        };
        return Boolean(
          body.snapshot?.drawings?.some((d) => d.tool === 'trendline' && (d.deletedAt ?? null) === null)
        );
      } catch {
        return false;
      }
    });

    if (isMobile) {
      await page.touchscreen.tap(p1.x, p1.y);
      await page.touchscreen.tap(p2.x, p2.y);
    } else {
      await page.mouse.click(p1.x, p1.y);
      await page.mouse.move(p2.x, p2.y);
      await page.mouse.click(p2.x, p2.y);
    }

    await expect(page.getByTestId('drawing-context-bar')).toBeVisible();
    await expect(page.getByTestId('drawing-context-bar')).toContainText('trendline', {
      ignoreCase: true,
    });
    await syncAfterDrawingPromise;

    // Also draw a horizontal line (hline) and verify both persist across reload
    if (isMobile) {
      await page.getByTestId('mobile-tab-drawings').click();
      await page.getByTestId('tool-hline-mobile').click();
    } else {
      await page.getByTestId('tool-hline').click();
    }
    await expect(page.getByTestId('active-drawing-hint')).toContainText('hline', {
      ignoreCase: true,
    });

    const p3 = {
      x: Math.round(box!.x + box!.width * 0.45),
      y: Math.round(box!.y + box!.height * 0.35),
    };
    const syncAfterHlinePromise = page.waitForResponse(async (res) => {
      if (!res.url().includes('/api/storage/sync') || res.status() !== 200) {
        return false;
      }
      try {
        const body = (await res.json()) as {
          snapshot?: { drawings?: Array<{ tool?: string; deletedAt?: number | null }> };
        };
        return Boolean(
          body.snapshot?.drawings?.some((d) => d.tool === 'hline' && (d.deletedAt ?? null) === null)
        );
      } catch {
        return false;
      }
    });
    if (isMobile) {
      await page.touchscreen.tap(p3.x, p3.y);
    } else {
      await page.mouse.click(p3.x, p3.y);
    }
    await expect(page.getByTestId('drawing-context-bar')).toContainText('hline', {
      ignoreCase: true,
    });
    await syncAfterHlinePromise;

    // Verify both drawings persisted in backend SQLite
    const drawingsBeforeRes = await request.get('/api/storage/drawings?symbol=BTCUSDT');
    expect(drawingsBeforeRes.ok()).toBe(true);
    const drawingsBefore = (await drawingsBeforeRes.json()) as Array<{
      id: string;
      symbol: string;
      tool: string;
      anchors: Array<{ time: number; price: number }>;
    }>;
    expect(drawingsBefore).toHaveLength(2);
    const createdDrawing = drawingsBefore.find((d) => d.tool === 'trendline')!;
    const createdHline = drawingsBefore.find((d) => d.tool === 'hline')!;
    expect(createdDrawing).toBeDefined();
    expect(createdHline).toBeDefined();
    expect(createdDrawing.symbol).toBe('BTCUSDT');
    expect(createdDrawing.anchors).toHaveLength(2);
    expect(createdHline.anchors).toHaveLength(1);

    // Toggle Logarithmic scale and wait for sync carrying Log mode to persist
    const syncAfterLogPromise = page.waitForResponse(async (res) => {
      if (!res.url().includes('/api/storage/sync') || res.status() !== 200) {
        return false;
      }
      try {
        const body = (await res.json()) as {
          snapshot?: { preferences?: { priceScaleMode?: string } | null };
        };
        return body.snapshot?.preferences?.priceScaleMode === 'logarithmic';
      } catch {
        return false;
      }
    });
    await page.getByTestId('scale-toggle-btn').click();
    await expect(page.getByTestId('scale-toggle-btn')).toHaveText('Log');
    await expect(page.getByTestId('pane-0-legend')).toContainText('LOG');
    await syncAfterLogPromise;

    // Full page reload
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForChartDataLoaded(page, 'BTCUSDT', 1000, 1_000_000);

    // Confirm Log scale persisted
    await expect(page.getByTestId('scale-toggle-btn')).toHaveText('Log');
    await expect(page.getByTestId('scale-toggle-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('pane-0-legend')).toContainText('LOG');

    // Confirm exact drawings persisted in SQLite & IndexedDB
    const drawingsAfterRes = await request.get('/api/storage/drawings?symbol=BTCUSDT');
    expect(drawingsAfterRes.ok()).toBe(true);
    const drawingsAfter = (await drawingsAfterRes.json()) as typeof drawingsBefore;
    expect(drawingsAfter).toHaveLength(2);
    const reloadedTrend = drawingsAfter.find((d) => d.id === createdDrawing.id);
    const reloadedHline = drawingsAfter.find((d) => d.id === createdHline.id);
    expect(reloadedTrend?.anchors).toEqual(createdDrawing.anchors);
    expect(reloadedHline?.anchors).toEqual(createdHline.anchors);

    const idbCount = await page.evaluate(async (expectedIds: string[]) => {
      return new Promise<number>((resolve, reject) => {
        const req = indexedDB.open('candletracker-terminal-db', 1);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('drawings', 'readonly');
          const store = tx.objectStore('drawings');
          const allReq = store.getAll();
          allReq.onsuccess = () => {
            const rows = (allReq.result ?? []) as Array<{ id: string; deletedAt: number | null }>;
            resolve(
              rows.filter((r) => expectedIds.includes(r.id) && r.deletedAt === null).length
            );
          };
          allReq.onerror = () => reject(allReq.error);
        };
        req.onerror = () => reject(req.error);
      });
    }, [createdDrawing.id, createdHline.id]);
    expect(idbCount).toBe(2);

    // Confirm the drawings are visibly rendered on the canvas after reload (hide vs show changes bitmap)
    await page.waitForTimeout(150);
    const withDrawingImg = await captureChartScreenshot(page);
    if (isMobile) {
      await page.getByTestId('mobile-tab-drawings').click();
      await page.getByTestId('tool-toggle-drawings-mobile').click();
      await page.getByTestId('mobile-drawer-close').click();
    } else {
      await page.getByTestId('tool-toggle-drawings').click();
    }
    await page.waitForTimeout(150);
    const hiddenDrawingImg = await captureChartScreenshot(page);
    expect(hiddenDrawingImg.equals(withDrawingImg)).toBe(false);

    // Restore visibility & verify trendline is selectable on canvas in Log scale after reload
    if (isMobile) {
      await page.getByTestId('mobile-tab-drawings').click();
      await page.getByTestId('tool-toggle-drawings-mobile').click();
      await page.getByTestId('mobile-drawer-close').click();
    } else {
      await page.getByTestId('tool-toggle-drawings').click();
    }
    await page.waitForTimeout(150);

    // Locate the rendered blue trendline pixel along midX across pane 0 canvas layers (zOrder='top' uses top canvas)
    const midX = Math.round((p1.x + p2.x) / 2);
    const approxMidY = Math.round((p1.y + p2.y) / 2);
    const detectedMidY = await page.evaluate(
      ({ targetClientX, targetApproxY }: { targetClientX: number; targetApproxY: number }) => {
        const host = document.querySelector('[data-testid="candletracker-chart-canvas-host"]');
        if (!host) return null;
        const canvases = Array.from(host.querySelectorAll('canvas'));
        const candidateCenters: number[] = [];
        for (let ci = canvases.length - 1; ci >= 0; ci -= 1) {
          const canvas = canvases[ci]!;
          const rect = canvas.getBoundingClientRect();
          if (rect.width < 200 || rect.height < 150) continue;
          const dpr = canvas.width / rect.width;
          const localX = Math.round((targetClientX - rect.left) * dpr);
          const ctx = canvas.getContext('2d');
          if (!ctx || localX < 0 || localX >= canvas.width) continue;
          const colData = ctx.getImageData(localX, 0, 1, canvas.height).data;
          // Trendline default stroke color is #2962FF (rgb(41, 98, 255))
          let runSum = 0;
          let runCount = 0;
          for (let py = 0; py < canvas.height; py += 1) {
            const idx = py * 4;
            const r = colData[idx]!;
            const g = colData[idx + 1]!;
            const b = colData[idx + 2]!;
            const a = colData[idx + 3]!;
            const isBlue = a > 128 && b >= 220 && r <= 75 && g >= 70 && g <= 135;
            if (isBlue) {
              runSum += py;
              runCount += 1;
            } else if (runCount > 0) {
              candidateCenters.push(Math.round(rect.top + runSum / runCount / dpr));
              runSum = 0;
              runCount = 0;
            }
          }
          if (runCount > 0) {
            candidateCenters.push(Math.round(rect.top + runSum / runCount / dpr));
          }
          if (candidateCenters.length > 0) break;
        }
        if (candidateCenters.length === 0) return null;
        candidateCenters.sort(
          (a, b) => Math.abs(a - targetApproxY) - Math.abs(b - targetApproxY)
        );
        return candidateCenters[0] ?? null;
      },
      { targetClientX: midX, targetApproxY: approxMidY }
    );

    expect(detectedMidY, 'Rendered #2962FF trendline pixels must exist at midX in Log scale').not.toBeNull();

    if (isMobile) {
      await page.touchscreen.tap(midX, detectedMidY!);
    } else {
      await page.mouse.click(midX, detectedMidY!);
    }
    await expect(page.getByTestId('drawing-context-bar')).toBeVisible();
    await expect(page.getByTestId('drawing-context-bar')).toContainText('trendline', {
      ignoreCase: true,
    });

    // Duplicate the selected trendline via context bar button and verify persistence
    await page.getByTestId('drawing-duplicate-btn').click();
    await expect
      .poll(async () => {
        const res = await request.get('/api/storage/drawings?symbol=BTCUSDT');
        const list = (await res.json()) as Array<{ tool: string; deletedAt: number | null }>;
        return list.filter((d) => d.deletedAt === null && d.tool === 'trendline').length;
      })
      .toBe(2);

    // Undo duplicate via Undo button (or Ctrl+Z) -> reverts trendline count to 1, then Redo -> back to 2
    if (isMobile) {
      await page.getByTestId('mobile-tab-drawings').click();
      await page.getByTestId('tool-undo-mobile').click();
    } else {
      await page.getByTestId('tool-undo').click();
    }
    await expect
      .poll(async () => {
        const res = await request.get('/api/storage/drawings?symbol=BTCUSDT');
        const list = (await res.json()) as Array<{ tool: string; deletedAt: number | null }>;
        return list.filter((d) => d.deletedAt === null && d.tool === 'trendline').length;
      })
      .toBe(1);

    if (!isMobile) {
      await page.keyboard.press('Control+Shift+z');
      await expect
        .poll(async () => {
          const res = await request.get('/api/storage/drawings?symbol=BTCUSDT');
          const list = (await res.json()) as Array<{ tool: string; deletedAt: number | null }>;
          return list.filter((d) => d.deletedAt === null && d.tool === 'trendline').length;
        })
        .toBe(2);
    }

    // Place a Vertical Line (vline) and a Long Position (long_position)
    const vPoint = {
      x: Math.round(box!.x + box!.width * 0.52),
      y: Math.round(box!.y + box!.height * 0.5),
    };
    if (isMobile) {
      if (!(await page.getByTestId('tool-vline-mobile').isVisible())) {
        await page.getByTestId('mobile-tab-drawings').click();
      }
      await page.getByTestId('tool-vline-mobile').click();
      await page.touchscreen.tap(vPoint.x, vPoint.y);
    } else {
      await page.getByTestId('tool-vline').click();
      await page.mouse.click(vPoint.x, vPoint.y);
    }
    await expect
      .poll(async () => {
        const res = await request.get('/api/storage/drawings?symbol=BTCUSDT');
        const list = (await res.json()) as Array<{ tool: string; deletedAt: number | null }>;
        return list.filter((d) => d.deletedAt === null && d.tool === 'vline').length;
      })
      .toBe(1);

    if (isMobile) {
      await page.getByTestId('mobile-tab-drawings').click();
      await page.getByTestId('tool-long-position-mobile').click();
      await page.touchscreen.tap(Math.round(box!.x + box!.width * 0.4), Math.round(box!.y + box!.height * 0.52));
    } else {
      await page.getByTestId('tool-long-position').click();
      await page.mouse.click(Math.round(box!.x + box!.width * 0.4), Math.round(box!.y + box!.height * 0.52));
    }
    await expect
      .poll(async () => {
        const res = await request.get('/api/storage/drawings?symbol=BTCUSDT');
        const list = (await res.json()) as Array<{ tool: string; anchors: unknown[]; deletedAt: number | null }>;
        const pos = list.find((d) => d.deletedAt === null && d.tool === 'long_position');
        return pos ? pos.anchors.length : 0;
      })
      .toBe(3);

    monitor.assertZeroErrors();
  });

  test('5. Branding CandleTracker, PWA, responsividad móvil, flujo de alertas y scripts propios TypeScript', async ({
    page,
    request,
    isMobile,
  }) => {
    const monitor = attachErrorMonitor(page);

    await page.goto('/');
    await waitForChartDataLoaded(page, 'BTCUSDT', 1000, 1_000_000);

    // 5a. Branding CandleTracker & PWA assets
    await expect(page).toHaveTitle(/CandleTracker/);
    await expect(page.locator('svg[aria-label="CandleTracker Logo"]')).toBeVisible();

    const manifestRes = await request.get('/manifest.json');
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      name: string;
      short_name: string;
      icons: Array<{ src: string }>;
    };
    expect(manifest.name).toBe('CandleTracker');
    expect(manifest.short_name).toBe('CandleTracker');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

    const faviconRes = await request.get('/favicon.svg');
    expect(faviconRes.status()).toBe(200);
    expect(await faviconRes.text()).toContain('<svg');

    for (const icon of manifest.icons) {
      const iconRes = await request.get(icon.src);
      expect(iconRes.status(), `PWA icon ${icon.src} failed`).toBe(200);
    }
    const appleIconRes = await request.get('/icons/apple-touch-icon.png');
    expect(appleIconRes.status()).toBe(200);

    // 5b. Mobile horizontal overflow & drawers check
    if (isMobile) {
      const checkNoOverflow = async (label: string) => {
        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          metrics.scrollWidth,
          `Horizontal overflow in state "${label}": ${metrics.scrollWidth} > ${metrics.innerWidth}`
        ).toBeLessThanOrEqual(metrics.innerWidth);
      };

      await checkNoOverflow('default');
      await expect(page.getByTestId('mobile-bottom-bar')).toBeVisible();

      await page.getByTestId('mobile-tab-watchlist').click();
      await expect(page.getByTestId('mobile-drawer')).toBeVisible();
      await checkNoOverflow('watchlist-drawer');
      await page.getByTestId('mobile-drawer-close').click();

      await page.getByTestId('mobile-tab-drawings').click();
      await expect(page.getByTestId('mobile-drawer')).toBeVisible();
      await expect(page.getByTestId('tool-trendline-mobile')).toBeVisible();
      await expect(page.getByTestId('tool-hline-mobile')).toBeVisible();
      await checkNoOverflow('drawings-drawer');
      await page.getByTestId('mobile-drawer-close').click();
    }

    // 5c. Alert creation, management, and reload persistence
    if (isMobile) {
      await page.getByTestId('mobile-tab-alerts').click();
    } else {
      await page.getByTestId('open-alerts-btn').click();
    }
    await expect(page.getByTestId('alerts-modal')).toBeVisible();

    await page.getByTestId('alert-name-input').fill('E2E BTC Alerta');
    await page.getByTestId('alert-price-input').fill('150000');

    const alertSyncPromise = page.waitForResponse(
      (res) => res.url().includes('/api/storage/sync') && res.status() === 200
    );
    await page.getByTestId('alert-create-btn').click();
    await alertSyncPromise;

    const createdRuleRow = page
      .locator('[data-testid^="alert-rule-"]')
      .filter({ hasText: 'E2E BTC Alerta' });
    await expect(createdRuleRow).toBeVisible();

    const toggleBtn = createdRuleRow.locator('[data-testid^="alert-toggle-"]');
    await expect(toggleBtn).toHaveText('Active');
    await toggleBtn.click();
    await expect(toggleBtn).toHaveText('Paused');
    await toggleBtn.click();
    await expect(toggleBtn).toHaveText('Active');
    await page.getByTestId('alerts-modal-close').click();

    // 5d. Custom UserScript editor: validate, save, apply to chart, persist on reload
    if (isMobile) {
      await page.getByTestId('mobile-tab-scripts').click();
    } else {
      await page.getByTestId('open-scripts-btn').click();
    }
    await expect(page.getByTestId('user-script-modal')).toBeVisible();

    await page.getByTestId('script-new-btn').click();
    await page.getByTestId('script-name-input').fill('E2E Momentum EMA');
    await page.getByTestId('script-pane-select').selectOption('separate');
    await page.getByTestId('script-code-textarea').fill(`export function compute(ctx: UserScriptContext, params: Record<string, number | boolean | string>) {
  const fastLen = Number(params.fastLen ?? 9);
  const slowLen = Number(params.slowLen ?? 21);
  const fast = ema(ctx.close, fastLen);
  const slow = ema(ctx.close, slowLen);
  return {
    pane: 'separate' as const,
    plots: [
      {
        id: 'fast',
        title: \`EMA \${fastLen}\`,
        style: 'line' as const,
        color: '#2962FF',
        lineWidth: 2,
        data: ctx.toChartPoints(fast),
      },
      {
        id: 'slow',
        title: \`EMA \${slowLen}\`,
        style: 'line' as const,
        color: '#FF9800',
        lineWidth: 2,
        data: ctx.toChartPoints(slow),
      },
    ],
  };
}`);

    await page.getByTestId('script-validate-btn').click();
    const scriptConsole = page.getByTestId('script-console');
    await expect(scriptConsole).toBeVisible();
    await expect(scriptConsole).toContainText('OK:');

    const scriptSyncPromise = page.waitForResponse(async (res) => {
      if (!res.url().includes('/api/storage/sync') || res.status() !== 200) {
        return false;
      }
      try {
        const body = (await res.json()) as {
          snapshot?: {
            userScripts?: Array<{ name?: string; deletedAt?: number | null }>;
            preferences?: { activeIndicators?: unknown[] } | null;
          };
        };
        const hasScript = Boolean(
          body.snapshot?.userScripts?.some(
            (s) => s.name === 'E2E Momentum EMA' && (s.deletedAt ?? null) === null
          )
        );
        const hasActive = (body.snapshot?.preferences?.activeIndicators?.length ?? 0) > 0;
        return hasScript && hasActive;
      } catch {
        return false;
      }
    });
    await page.getByTestId('script-save-apply-btn').click();
    await scriptSyncPromise;
    await page.getByTestId('script-modal-close').click();

    // Verify custom script panel/legend appears on the chart
    const customPaneLegend = page
      .locator('[data-testid^="indicator-pane-legend-"]')
      .filter({ hasText: 'E2E Momentum EMA' });
    await expect(customPaneLegend).toBeVisible();
    await expect(customPaneLegend).toContainText('EMA 9:');
    await expect(customPaneLegend).toContainText('EMA 21:');

    // Reload and verify both alert rule and custom script persist cleanly
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForChartDataLoaded(page, 'BTCUSDT', 1000, 1_000_000);
    await expect(
      page
        .locator('[data-testid^="indicator-pane-legend-"]')
        .filter({ hasText: 'E2E Momentum EMA' })
    ).toBeVisible();

    if (isMobile) {
      await page.getByTestId('mobile-tab-alerts').click();
    } else {
      await page.getByTestId('open-alerts-btn').click();
    }
    await expect(
      page
        .locator('[data-testid^="alert-rule-"]')
        .filter({ hasText: 'E2E BTC Alerta' })
    ).toBeVisible();
    await page.getByTestId('alerts-modal-close').click();

    // 5e. Multi-language support: English by default -> switch to Spanish -> persist -> restore English
    const langBtn = page.getByTestId('language-toggle-btn');
    await expect(langBtn).toContainText('EN');
    if (isMobile) {
      await expect(page.getByTestId('mobile-tab-indicators')).toContainText('Indicators');
    } else {
      await expect(page.getByTestId('open-indicators-btn')).toContainText('Indicators');
    }

    const langSyncPromise = page.waitForResponse(async (res) => {
      if (!res.url().includes('/api/storage/sync') || res.status() !== 200) {
        return false;
      }
      try {
        const body = (await res.json()) as {
          snapshot?: { preferences?: { language?: string } | null };
        };
        return body.snapshot?.preferences?.language === 'es';
      } catch {
        return false;
      }
    });
    await langBtn.click();
    await langSyncPromise;
    await expect(langBtn).toContainText('ES');
    if (isMobile) {
      await expect(page.getByTestId('mobile-tab-indicators')).toContainText('Indicadores');
    } else {
      await expect(page.getByTestId('open-indicators-btn')).toContainText('Indicadores');
    }

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForChartDataLoaded(page, 'BTCUSDT', 1000, 1_000_000);
    await expect(page.getByTestId('language-toggle-btn')).toContainText('ES');

    monitor.assertZeroErrors();
  });

  test('6. Bots & Backtest Simulator: crear estrategia, simular, ver operaciones en gráfico y persistir en SQLite', async ({
    page,
    request,
    isMobile,
  }) => {
    const monitor = attachErrorMonitor(page);

    await page.goto('/');
    await waitForChartDataLoaded(page, 'BTCUSDT', 1000, 1_000_000);

    // Open Bots & Backtest Workspace
    if (isMobile) {
      await page.getByTestId('mobile-tab-bots').click();
    } else {
      await page.getByTestId('workspace-tab-bots').click();
    }
    await expect(page.getByTestId('bots-workspace')).toBeVisible();

    // Configure strategy (AO_Norm+ADX 1h Runner + SL 2% + SMA 200 filter + Break-Even @ 1%)
    await page.getByTestId('bot-name-input').fill('E2E Hourly Reversal');
    await page.getByTestId('bot-timeframe-select').selectOption('1h');
    await page.getByTestId('bot-tp-input').fill('0');
    await page.getByTestId('bot-sl-input').fill('2');
    await expect(page.getByTestId('bot-confluence-filters')).toBeVisible();
    await page.getByTestId('bot-filter-htf-toggle').check();
    await page.getByTestId('bot-filter-sma-toggle').check();
    await page.getByTestId('bot-section-risk').click();
    await page.getByTestId('bot-be-input').fill('1');
    await expect(page.getByTestId('bot-risk-summary')).toBeVisible();
    await page.getByTestId('range-preset-30d').click();

    await page.getByTestId('bot-save-btn').click();
    await expect
      .poll(async () => {
        const res = await request.get('/api/bots');
        const list = (await res.json()) as Array<{
          name: string;
          breakEvenTriggerPct?: number;
          filters?: { smaEnabled?: boolean };
        }>;
        return list.some(
          (b) =>
            b.name === 'E2E Hourly Reversal' &&
            b.breakEvenTriggerPct === 1 &&
            b.filters?.smaEnabled === true
        );
      })
      .toBe(true);

    // Run backtest in Web Worker and confirm KPI strip & trades render
    await page.getByTestId('run-backtest-btn').click();
    await expect(page.getByTestId('backtest-kpi-grid')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('backtest-results-panel')).toContainText('Win Rate');

    // Run Multi-Regime Optimizer in Web Worker and apply #1 candidate
    await page.getByTestId('run-optimize-btn').click();
    await expect(page.getByTestId('optimizer-results-table')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('optimizer-apply-0').click();
    await expect(page.getByTestId('backtest-kpi-grid')).toBeVisible({ timeout: 25_000 });

    // Switch to Trades tab and overlay trades onto Chart
    await page.getByTestId('backtest-tab-trades').click();
    const overlayBtn = page.getByTestId('backtest-view-on-chart-btn');
    if (await overlayBtn.isVisible()) {
      await overlayBtn.click();
      await expect(page.getByTestId('chart-backtest-overlay-pill')).toBeVisible();
      await expect(page.getByTestId('chart-backtest-overlay-pill')).toContainText(
        'E2E Hourly Reversal'
      );
    }

    // Confirm zero horizontal overflow on mobile in Bots workspace
    if (isMobile) {
      await page.getByTestId('mobile-tab-bots').click();
      await expect(page.getByTestId('bots-workspace')).toBeVisible();
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflowPx).toBeLessThanOrEqual(2);
    }

    monitor.assertZeroErrors();
  });

  test('7. Manual offline (EN/ES), Paleta de comandos (Ctrl+K), atajos, estado de feed y filtro de indicadores', async ({
    page,
    isMobile,
  }) => {
    const monitor = attachErrorMonitor(page);

    await page.goto('/');
    await waitForChartDataLoaded(page, 'BTCUSDT', 1000, 1_000_000);

    // 7a. Dynamic live price in document title
    await expect(page).toHaveTitle(/BTCUSDT .* · CandleTracker/);

    // 7b. Live Feed Status Badge visible on desktop
    if (!isMobile) {
      await expect(page.getByTestId('feed-status-badge')).toBeVisible();
    }

    // 7c. Offline User Manual modal (EN -> switch ES -> Shortcuts tab -> search)
    await page.getByTestId('open-manual-btn').click();
    await expect(page.getByTestId('user-manual-modal')).toBeVisible();
    await expect(page.getByTestId('user-manual-modal')).toContainText('1. Getting Started');

    await page.getByTestId('manual-chapter-bots-backtester').click();
    await expect(page.getByTestId('user-manual-modal')).toContainText('H1/H2');

    // Toggle language inside Manual to Spanish and confirm Spanish chapters render
    await page.getByTestId('manual-lang-toggle').click();
    await expect(page.getByTestId('user-manual-modal')).toContainText('Manual de Usuario');
    await expect(page.getByTestId('user-manual-modal')).toContainText('Bots de Estrategias');

    // Switch to Keyboard Shortcuts tab
    await page.getByTestId('manual-tab-shortcuts').click();
    await expect(page.getByTestId('user-manual-modal')).toContainText('Ctrl / ⌘');

    // Switch back to EN & close modal
    await page.getByTestId('manual-lang-toggle').click();
    await page.getByTestId('user-manual-close').click();
    await expect(page.getByTestId('user-manual-modal')).toBeHidden();

    // 7d. Command Palette (Ctrl+K) & Keyboard Shortcuts on Desktop
    if (!isMobile) {
      await page.getByTestId('open-command-palette-btn').click();
      await expect(page.getByTestId('command-palette-modal')).toBeVisible();
      await page.getByTestId('command-palette-input').fill('logarithmic');
      await page.getByTestId('command-item-toggle-log').click();
      await expect(page.getByTestId('command-palette-modal')).toBeHidden();
      await expect(page.getByTestId('scale-toggle-btn')).toHaveText('Log');

      // Press 'L' shortcut to toggle back to Normal
      await page.keyboard.press('l');
      await expect(page.getByTestId('scale-toggle-btn')).toHaveText('Normal');

      // Press 'M' shortcut to toggle OHLC Magnet
      await page.keyboard.press('m');
      await expect(page.getByTestId('tool-magnet')).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('m');
      await expect(page.getByTestId('tool-magnet')).toHaveAttribute('aria-pressed', 'false');
    }

    // 7e. Indicator modal instant search filter
    if (isMobile) {
      await page.getByTestId('mobile-tab-indicators').click();
    } else {
      await page.getByTestId('open-indicators-btn').click();
    }
    await expect(page.getByTestId('indicators-modal')).toBeVisible();
    await page.getByTestId('indicators-search-input').fill('Bollinger');
    await expect(page.getByTestId('catalog-indicator-bb')).toBeVisible();
    await expect(page.getByTestId('catalog-indicator-rsi')).toBeHidden();
    await page.getByTestId('indicators-modal-close').click();

    // Confirm zero horizontal overflow on mobile after all header additions
    if (isMobile) {
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflowPx).toBeLessThanOrEqual(0);
    }

    monitor.assertZeroErrors();
  });
});

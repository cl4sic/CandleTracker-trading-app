import type {
  IChartApiBase,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  PrimitiveHoveredItem,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import type { Candle, DrawingObject } from '@candletracker/shared';

type CanvasRenderingTarget2D = Parameters<IPrimitivePaneRenderer['draw']>[0];
import {
  anchorToScreenPoint,
  computeChannelScreenGeometry,
  computePositionMetrics,
  computeRulerMetrics,
  estimateTextBoxBounds,
  getLineDashPattern,
  hexToRgba,
  hitTestSingleDrawing,
  resolveDrawingScreenAnchors,
  type ChartProjection,
  type PointerInputType,
  type ScreenPoint,
  type SwingSnapResult,
  type TextBoxBounds,
} from './drawingGeometry';

function formatCompactTime(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mon = months[d.getUTCMonth()] ?? '';
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${day} ${mon} ${hh}:${mm}`;
}

function formatCompactPrice(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (abs >= 1) return value.toFixed(2);
  return value.toFixed(4);
}

function drawAnchorHandle(
  ctx: CanvasRenderingContext2D,
  pt: ScreenPoint,
  hpr: number,
  vpr: number,
  accentColor: string,
  isSelected: boolean
): void {
  const cx = pt.x * hpr;
  const cy = pt.y * vpr;
  const r = (isSelected ? 5 : 4) * Math.min(hpr, vpr);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 1.5 * Math.min(hpr, vpr), 0, Math.PI * 2);
  ctx.fillStyle = '#0B0E14';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = isSelected ? '#FFFFFF' : '#1E222D';
  ctx.fill();
  ctx.lineWidth = 2 * Math.min(hpr, vpr);
  ctx.strokeStyle = accentColor;
  ctx.stroke();
  ctx.restore();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

class DrawingsPaneRenderer implements IPrimitivePaneRenderer {
  constructor(private readonly owner: DrawingsPrimitive) {}

  draw(target: CanvasRenderingTarget2D): void {
    const projection = this.owner.buildProjection();
    if (!projection) return;

    const drawingsToDraw = this.owner.getVisibleRenderList();
    const snapPreview = this.owner.getSnapPreview();
    if (drawingsToDraw.length === 0 && !snapPreview) return;

    const selectedId = this.owner.getSelectedDrawingId();
    const hoveredId = this.owner.getHoveredDrawingId();
    const draftId = this.owner.getDraftDrawingId();
    const candles = this.owner.getCandles();

    target.useBitmapCoordinateSpace(
      ({ context, horizontalPixelRatio: hpr, verticalPixelRatio: vpr, bitmapSize }) => {
        const minPr = Math.min(hpr, vpr);

        for (const drawing of drawingsToDraw) {
          const pts = resolveDrawingScreenAnchors(drawing, projection);
          if (!pts || pts.length === 0) continue;

          const isSelected = drawing.id === selectedId;
          const isHovered = drawing.id === hoveredId;
          const isDraft = drawing.id === draftId;
          const showHandles = isSelected || isHovered || isDraft;
          const strokeColor = drawing.style.color || '#2962FF';
          const lineWidth = Math.max(1, drawing.style.lineWidth || 2);

          context.save();
          context.lineCap = 'round';
          context.lineJoin = 'round';

          switch (drawing.tool) {
            case 'hline': {
              const p0 = pts[0]!;
              const yPx = Math.round(p0.y * vpr) + 0.5;
              context.strokeStyle = strokeColor;
              context.lineWidth = lineWidth * vpr;
              context.setLineDash(getLineDashPattern(drawing.style.lineStyle, minPr));
              context.beginPath();
              context.moveTo(0, yPx);
              context.lineTo(bitmapSize.width, yPx);
              context.stroke();
              context.setLineDash([]);

              // Price badge inside right edge
              const label = formatCompactPrice(drawing.anchors[0]!.price);
              const fontSize = Math.round(11 * vpr);
              context.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
              const tw = context.measureText(label).width;
              const padX = 6 * hpr;
              const bh = 18 * vpr;
              const bw = tw + padX * 2;
              const bx = Math.max(4 * hpr, bitmapSize.width - bw - 8 * hpr);
              const by = Math.max(2 * vpr, Math.min(bitmapSize.height - bh - 2 * vpr, yPx - bh / 2));

              drawRoundedRect(context, bx, by, bw, bh, 4 * minPr);
              context.fillStyle = strokeColor;
              context.fill();
              context.fillStyle = '#FFFFFF';
              context.textBaseline = 'middle';
              context.fillText(label, bx + padX, by + bh / 2);

              if (showHandles) {
                drawAnchorHandle(context, p0, hpr, vpr, strokeColor, isSelected);
              }
              break;
            }

            case 'vline': {
              const p0 = pts[0]!;
              const xPx = Math.round(p0.x * hpr) + 0.5;
              context.strokeStyle = strokeColor;
              context.lineWidth = lineWidth * hpr;
              context.setLineDash(getLineDashPattern(drawing.style.lineStyle, minPr));
              context.beginPath();
              context.moveTo(xPx, 0);
              context.lineTo(xPx, bitmapSize.height);
              context.stroke();
              context.setLineDash([]);

              // Compact timestamp pill at bottom edge
              const label = formatCompactTime(drawing.anchors[0]!.time);
              if (label) {
                const fontSize = Math.round(10.5 * vpr);
                context.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
                const tw = context.measureText(label).width;
                const padX = 6 * hpr;
                const bh = 18 * vpr;
                const bw = tw + padX * 2;
                const bx = Math.max(4 * hpr, Math.min(bitmapSize.width - bw - 4 * hpr, xPx - bw / 2));
                const by = Math.max(4 * vpr, bitmapSize.height - bh - 6 * vpr);

                drawRoundedRect(context, bx, by, bw, bh, 4 * minPr);
                context.fillStyle = strokeColor;
                context.fill();
                context.fillStyle = '#FFFFFF';
                context.textBaseline = 'middle';
                context.fillText(label, bx + padX, by + bh / 2);
              }

              if (showHandles) {
                drawAnchorHandle(context, p0, hpr, vpr, strokeColor, isSelected);
              }
              break;
            }

            case 'trendline':
            case 'autotrend': {
              if (pts.length < 2) break;
              const a = pts[0]!;
              const b = pts[1]!;

              if (isSelected || isHovered) {
                context.strokeStyle = hexToRgba(strokeColor, 0.28);
                context.lineWidth = (lineWidth + 4) * minPr;
                context.beginPath();
                context.moveTo(a.x * hpr, a.y * vpr);
                context.lineTo(b.x * hpr, b.y * vpr);
                context.stroke();
              }

              context.strokeStyle = strokeColor;
              context.lineWidth = lineWidth * minPr;
              context.setLineDash(getLineDashPattern(drawing.style.lineStyle, minPr));
              context.beginPath();
              context.moveTo(a.x * hpr, a.y * vpr);
              context.lineTo(b.x * hpr, b.y * vpr);
              context.stroke();
              context.setLineDash([]);

              // Subtle wick-lock halos on autotrend endpoints
              if (drawing.tool === 'autotrend') {
                for (const pt of [a, b]) {
                  context.beginPath();
                  context.arc(pt.x * hpr, pt.y * vpr, 3.5 * minPr, 0, Math.PI * 2);
                  context.fillStyle = '#0B0E14';
                  context.fill();
                  context.lineWidth = 1.6 * minPr;
                  context.strokeStyle = strokeColor;
                  context.stroke();
                }
              }

              if (showHandles) {
                drawAnchorHandle(context, a, hpr, vpr, strokeColor, isSelected);
                drawAnchorHandle(context, b, hpr, vpr, strokeColor, isSelected);
              }
              break;
            }

            case 'long_position':
            case 'short_position': {
              if (pts.length < 3 || drawing.anchors.length < 3) break;
              const entryPt = pts[0]!;
              const tpPt = pts[1]!;
              const slPt = pts[2]!;
              const metrics = computePositionMetrics(
                drawing.tool,
                drawing.anchors[0]!,
                drawing.anchors[1]!,
                drawing.anchors[2]!
              );

              const xLeftCss = Math.min(entryPt.x, tpPt.x);
              const xRightCss = Math.max(entryPt.x, tpPt.x, slPt.x);
              const xL = xLeftCss * hpr;
              const xW = Math.max(12 * hpr, (xRightCss - xLeftCss) * hpr);
              const yEntry = entryPt.y * vpr;
              const yTp = tpPt.y * vpr;
              const ySl = slPt.y * vpr;

              // Profit (TP) shaded box
              const tpTop = Math.min(yEntry, yTp);
              const tpHeight = Math.max(2 * vpr, Math.abs(yTp - yEntry));
              context.fillStyle = 'rgba(38, 166, 154, 0.20)';
              context.fillRect(xL, tpTop, xW, tpHeight);
              context.strokeStyle = 'rgba(38, 166, 154, 0.85)';
              context.lineWidth = 1.2 * minPr;
              context.strokeRect(xL, tpTop, xW, tpHeight);

              // Loss (SL) shaded box
              const slTop = Math.min(yEntry, ySl);
              const slHeight = Math.max(2 * vpr, Math.abs(ySl - yEntry));
              context.fillStyle = 'rgba(239, 83, 80, 0.20)';
              context.fillRect(xL, slTop, xW, slHeight);
              context.strokeStyle = 'rgba(239, 83, 80, 0.85)';
              context.lineWidth = 1.2 * minPr;
              context.strokeRect(xL, slTop, xW, slHeight);

              // Entry divider line
              context.strokeStyle = isSelected ? '#FFFFFF' : '#CBD5E1';
              context.lineWidth = Math.max(1.5, lineWidth * 0.85) * minPr;
              context.beginPath();
              context.moveTo(xL, yEntry);
              context.lineTo(xL + xW, yEntry);
              context.stroke();

              const fontSize = Math.round(10.5 * vpr);
              context.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
              const padX = 6 * hpr;

              // TP label pill
              const tpSign = metrics.profitPct >= 0 ? '+' : '';
              const tpLabel = `TP ${formatCompactPrice(metrics.tpPrice)} (${tpSign}${metrics.profitPct.toFixed(2)}%)`;
              const tpTextW = context.measureText(tpLabel).width;
              const pillH = 17 * vpr;
              const tpPillY =
                yTp < yEntry ? Math.max(2 * vpr, yTp - pillH - 3 * vpr) : Math.min(bitmapSize.height - pillH - 2 * vpr, yTp + 3 * vpr);
              drawRoundedRect(context, xL, tpPillY, tpTextW + padX * 2, pillH, 4 * minPr);
              context.fillStyle = 'rgba(15, 76, 68, 0.94)';
              context.fill();
              context.strokeStyle = '#26A69A';
              context.lineWidth = 1 * minPr;
              context.stroke();
              context.fillStyle = '#A7F3D0';
              context.textBaseline = 'middle';
              context.fillText(tpLabel, xL + padX, tpPillY + pillH / 2);

              // SL label pill
              const slLabel = `SL ${formatCompactPrice(metrics.slPrice)} (-${Math.abs(metrics.riskPct).toFixed(2)}%)`;
              const slTextW = context.measureText(slLabel).width;
              const slPillY =
                ySl > yEntry ? Math.min(bitmapSize.height - pillH - 2 * vpr, ySl + 3 * vpr) : Math.max(2 * vpr, ySl - pillH - 3 * vpr);
              drawRoundedRect(context, xL, slPillY, slTextW + padX * 2, pillH, 4 * minPr);
              context.fillStyle = 'rgba(92, 26, 26, 0.94)';
              context.fill();
              context.strokeStyle = '#EF5350';
              context.lineWidth = 1 * minPr;
              context.stroke();
              context.fillStyle = '#FECACA';
              context.textBaseline = 'middle';
              context.fillText(slLabel, xL + padX, slPillY + pillH / 2);

              // Center R:R & side summary badge on entry line
              const sideTag = metrics.isLong ? 'LONG' : 'SHORT';
              const rrText = `${sideTag} · R:R ${metrics.riskRewardRatio.toFixed(2)} · ${formatCompactPrice(metrics.entryPrice)}`;
              const rrW = context.measureText(rrText).width + padX * 2;
              const rrX = xL + Math.max(0, (xW - rrW) * 0.5);
              const rrY = yEntry - pillH * 0.5;
              drawRoundedRect(context, rrX, rrY, rrW, pillH, 4 * minPr);
              context.fillStyle = 'rgba(19, 23, 34, 0.95)';
              context.fill();
              context.strokeStyle = metrics.isLong ? '#26A69A' : '#EF5350';
              context.lineWidth = 1 * minPr;
              context.stroke();
              context.fillStyle = '#E6EDF3';
              context.textBaseline = 'middle';
              context.fillText(rrText, rrX + padX, rrY + pillH / 2);

              if (showHandles) {
                drawAnchorHandle(context, entryPt, hpr, vpr, '#E6EDF3', isSelected);
                drawAnchorHandle(context, tpPt, hpr, vpr, '#26A69A', isSelected);
                drawAnchorHandle(context, slPt, hpr, vpr, '#EF5350', isSelected);
              }
              break;
            }

            case 'channel': {
              if (pts.length === 2) {
                const a = pts[0]!;
                const b = pts[1]!;
                context.strokeStyle = strokeColor;
                context.lineWidth = lineWidth * minPr;
                context.setLineDash(getLineDashPattern(drawing.style.lineStyle, minPr));
                context.beginPath();
                context.moveTo(a.x * hpr, a.y * vpr);
                context.lineTo(b.x * hpr, b.y * vpr);
                context.stroke();
                context.setLineDash([]);
                if (showHandles) {
                  drawAnchorHandle(context, a, hpr, vpr, strokeColor, isSelected);
                  drawAnchorHandle(context, b, hpr, vpr, strokeColor, isSelected);
                }
              } else if (pts.length >= 3) {
                const geom = computeChannelScreenGeometry(pts[0]!, pts[1]!, pts[2]!);

                // Shaded channel interior
                context.beginPath();
                context.moveTo(geom.polygon[0].x * hpr, geom.polygon[0].y * vpr);
                context.lineTo(geom.polygon[1].x * hpr, geom.polygon[1].y * vpr);
                context.lineTo(geom.polygon[2].x * hpr, geom.polygon[2].y * vpr);
                context.lineTo(geom.polygon[3].x * hpr, geom.polygon[3].y * vpr);
                context.closePath();
                context.fillStyle = drawing.style.fillColor || hexToRgba(strokeColor, 0.14);
                context.fill();

                // Primary & parallel boundary lines
                context.strokeStyle = strokeColor;
                context.lineWidth = lineWidth * minPr;
                context.setLineDash(getLineDashPattern(drawing.style.lineStyle, minPr));
                for (const [pStart, pEnd] of [geom.line1, geom.line2]) {
                  context.beginPath();
                  context.moveTo(pStart.x * hpr, pStart.y * vpr);
                  context.lineTo(pEnd.x * hpr, pEnd.y * vpr);
                  context.stroke();
                }

                // Dashed midline
                context.strokeStyle = hexToRgba(strokeColor, 0.55);
                context.lineWidth = Math.max(1, lineWidth * 0.75) * minPr;
                context.setLineDash([4 * minPr, 4 * minPr]);
                context.beginPath();
                context.moveTo(geom.midline[0].x * hpr, geom.midline[0].y * vpr);
                context.lineTo(geom.midline[1].x * hpr, geom.midline[1].y * vpr);
                context.stroke();
                context.setLineDash([]);

                if (showHandles) {
                  drawAnchorHandle(context, pts[0]!, hpr, vpr, strokeColor, isSelected);
                  drawAnchorHandle(context, pts[1]!, hpr, vpr, strokeColor, isSelected);
                  drawAnchorHandle(context, pts[2]!, hpr, vpr, '#00E676', isSelected);
                }
              }
              break;
            }

            case 'ruler': {
              if (pts.length < 2) break;
              const a = pts[0]!;
              const b = pts[1]!;
              const a0 = drawing.anchors[0]!;
              const a1 = drawing.anchors[1]!;
              const metrics = computeRulerMetrics(a0, a1, candles);
              const tone = metrics.isPositive ? '#26A69A' : '#EF5350';
              const fill = metrics.isPositive
                ? 'rgba(38, 166, 154, 0.16)'
                : 'rgba(239, 83, 80, 0.16)';

              const rx = Math.min(a.x, b.x) * hpr;
              const ry = Math.min(a.y, b.y) * vpr;
              const rw = Math.max(2 * hpr, Math.abs(b.x - a.x) * hpr);
              const rh = Math.max(2 * vpr, Math.abs(b.y - a.y) * vpr);

              context.fillStyle = fill;
              context.fillRect(rx, ry, rw, rh);
              context.strokeStyle = tone;
              context.lineWidth = Math.max(1, lineWidth * 0.75) * minPr;
              context.strokeRect(rx, ry, rw, rh);

              // Crosshair guide lines inside ruler box
              const midX = rx + rw * 0.5;
              const midY = ry + rh * 0.5;
              context.beginPath();
              context.moveTo(rx, midY);
              context.lineTo(rx + rw, midY);
              context.moveTo(midX, ry);
              context.lineTo(midX, ry + rh);
              context.strokeStyle = hexToRgba(tone, 0.65);
              context.setLineDash([3 * minPr, 3 * minPr]);
              context.stroke();
              context.setLineDash([]);

              // Info card
              const sign = metrics.priceDelta >= 0 ? '+' : '';
              const line1 = `${sign}${formatCompactPrice(metrics.priceDelta)} (${sign}${metrics.percentChange.toFixed(2)}%)`;
              const line2 = `${metrics.bars} barras · ${metrics.durationFormatted}`;
              const fontSize = Math.round(11 * vpr);
              context.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
              const textW = Math.max(
                context.measureText(line1).width,
                context.measureText(line2).width
              );
              const padX = 10 * hpr;
              const padY = 6 * vpr;
              const cardW = textW + padX * 2;
              const cardH = fontSize * 2.7 + padY * 2;
              const desiredX = midX - cardW * 0.5;
              const desiredY =
                a1.price >= a0.price ? ry - cardH - 8 * vpr : ry + rh + 8 * vpr;
              const cardX = Math.max(
                6 * hpr,
                Math.min(bitmapSize.width - cardW - 6 * hpr, desiredX)
              );
              const cardY = Math.max(
                6 * vpr,
                Math.min(bitmapSize.height - cardH - 6 * vpr, desiredY)
              );

              drawRoundedRect(context, cardX, cardY, cardW, cardH, 6 * minPr);
              context.fillStyle = 'rgba(19, 23, 34, 0.94)';
              context.fill();
              context.strokeStyle = tone;
              context.lineWidth = 1.2 * minPr;
              context.stroke();

              context.fillStyle = tone;
              context.textBaseline = 'top';
              context.fillText(line1, cardX + padX, cardY + padY);
              context.fillStyle = '#E6EDF3';
              context.fillText(line2, cardX + padX, cardY + padY + fontSize * 1.35);

              if (showHandles) {
                drawAnchorHandle(context, a, hpr, vpr, tone, isSelected);
                drawAnchorHandle(context, b, hpr, vpr, tone, isSelected);
              }
              break;
            }

            case 'brush': {
              if (pts.length === 1) {
                context.beginPath();
                context.arc(
                  pts[0]!.x * hpr,
                  pts[0]!.y * vpr,
                  Math.max(2, lineWidth) * minPr,
                  0,
                  Math.PI * 2
                );
                context.fillStyle = strokeColor;
                context.fill();
                break;
              }

              if (isSelected || isHovered) {
                context.strokeStyle = hexToRgba(strokeColor, 0.28);
                context.lineWidth = (lineWidth + 4) * minPr;
                context.beginPath();
                context.moveTo(pts[0]!.x * hpr, pts[0]!.y * vpr);
                for (let i = 1; i < pts.length; i += 1) {
                  context.lineTo(pts[i]!.x * hpr, pts[i]!.y * vpr);
                }
                context.stroke();
              }

              context.strokeStyle = strokeColor;
              context.lineWidth = lineWidth * minPr;
              context.setLineDash(getLineDashPattern(drawing.style.lineStyle, minPr));
              context.beginPath();
              context.moveTo(pts[0]!.x * hpr, pts[0]!.y * vpr);
              for (let i = 1; i < pts.length; i += 1) {
                context.lineTo(pts[i]!.x * hpr, pts[i]!.y * vpr);
              }
              context.stroke();
              context.setLineDash([]);

              if (showHandles) {
                drawAnchorHandle(context, pts[0]!, hpr, vpr, strokeColor, isSelected);
                drawAnchorHandle(
                  context,
                  pts[pts.length - 1]!,
                  hpr,
                  vpr,
                  strokeColor,
                  isSelected
                );
              }
              break;
            }

            case 'text': {
              const p0 = pts[0]!;
              const text = drawing.text?.trim() || 'Anotación';
              const fontSizeCss = drawing.style.fontSize ?? 13;
              const fontSizePx = Math.round(fontSizeCss * vpr);
              const lines = text.split('\n');
              context.font = `500 ${fontSizePx}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;

              let maxLineWidthCss = 36;
              for (const line of lines) {
                const wCss = context.measureText(line).width / hpr;
                if (wCss > maxLineWidthCss) maxLineWidthCss = wCss;
              }
              const bounds = estimateTextBoxBounds(p0, text, fontSizeCss, maxLineWidthCss);
              this.owner.setMeasuredTextBounds(drawing.id, bounds);

              const bx = bounds.x * hpr;
              const by = bounds.y * vpr;
              const bw = bounds.width * hpr;
              const bh = bounds.height * vpr;

              drawRoundedRect(context, bx, by, bw, bh, 6 * minPr);
              context.fillStyle = 'rgba(19, 23, 34, 0.92)';
              context.fill();
              context.strokeStyle = isSelected ? '#2962FF' : strokeColor;
              context.lineWidth = (isSelected ? 2 : 1.2) * minPr;
              context.stroke();

              context.fillStyle = strokeColor === '#2962FF' ? '#E6EDF3' : strokeColor;
              context.textBaseline = 'top';
              const lineHeightPx = Math.round(fontSizeCss * 1.35) * vpr;
              const padX = 10 * hpr;
              const padY = 6 * vpr;
              for (let i = 0; i < lines.length; i += 1) {
                context.fillText(lines[i]!, bx + padX, by + padY + i * lineHeightPx);
              }

              if (showHandles) {
                drawAnchorHandle(context, p0, hpr, vpr, strokeColor, isSelected);
              }
              break;
            }
          }

          context.restore();
        }

        // Render live swing-extreme magnetic target when hovering/placing with Auto-Trendline
        if (snapPreview) {
          const snapPt = anchorToScreenPoint(
            { time: snapPreview.time, price: snapPreview.price },
            projection
          );
          if (snapPt) {
            const cx = snapPt.x * hpr;
            const cy = snapPt.y * vpr;
            const ringColor = snapPreview.kind === 'high' ? '#FF9800' : '#26A69A';
            context.save();
            context.beginPath();
            context.arc(cx, cy, 9 * minPr, 0, Math.PI * 2);
            context.fillStyle = hexToRgba(ringColor, 0.2);
            context.fill();
            context.lineWidth = 1.8 * minPr;
            context.strokeStyle = ringColor;
            context.stroke();

            context.beginPath();
            context.arc(cx, cy, 3 * minPr, 0, Math.PI * 2);
            context.fillStyle = '#FFFFFF';
            context.fill();

            const tag = snapPreview.kind === 'high' ? 'HIGH' : 'LOW';
            const fz = Math.round(9.5 * vpr);
            context.font = `700 ${fz}px ui-monospace, SFMono-Regular, Menlo, monospace`;
            const tw = context.measureText(tag).width;
            const bx = cx - (tw + 8 * hpr) / 2;
            const by = snapPreview.kind === 'high' ? cy - 26 * vpr : cy + 12 * vpr;
            drawRoundedRect(context, bx, by, tw + 8 * hpr, 15 * vpr, 3 * minPr);
            context.fillStyle = ringColor;
            context.fill();
            context.fillStyle = '#0B0E14';
            context.textBaseline = 'middle';
            context.fillText(tag, bx + 4 * hpr, by + 7.5 * vpr);
            context.restore();
          }
        }
      }
    );
  }
}

class DrawingsPaneView implements IPrimitivePaneView {
  private readonly rendererInstance: DrawingsPaneRenderer;

  constructor(owner: DrawingsPrimitive) {
    this.rendererInstance = new DrawingsPaneRenderer(owner);
  }

  zOrder(): PrimitivePaneViewZOrder {
    return 'top';
  }

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererInstance;
  }
}

export class DrawingsPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApiBase<Time> | null = null;
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdateCallback: (() => void) | null = null;

  private drawings: DrawingObject[] = [];
  private draftDrawing: DrawingObject | null = null;
  private selectedDrawingId: string | null = null;
  private hoveredDrawingId: string | null = null;
  private drawingsVisible = true;
  private isLogarithmic = false;
  private candles: readonly Candle[] = [];
  private lastPointerType: PointerInputType = 'mouse';
  private snapPreview: SwingSnapResult | null = null;
  private textBoundsById = new Map<string, TextBoxBounds>();
  private readonly paneViewsList: readonly IPrimitivePaneView[];

  constructor() {
    this.paneViewsList = [new DrawingsPaneView(this)];
  }

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this.chart = param.chart;
    this.series = param.series;
    this.requestUpdateCallback = param.requestUpdate;
    this.requestUpdate();
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdateCallback = null;
  }

  updateAllViews(): void {
    // Geometry projects dynamically from market coordinates on each draw frame.
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.paneViewsList;
  }

  requestUpdate(): void {
    this.requestUpdateCallback?.();
  }

  setDrawings(drawings: DrawingObject[]): void {
    this.drawings = drawings;
    this.textBoundsById.clear();
    this.requestUpdate();
  }

  setDraftDrawing(draft: DrawingObject | null): void {
    this.draftDrawing = draft;
    this.requestUpdate();
  }

  setSelectedDrawingId(id: string | null): void {
    if (this.selectedDrawingId === id) return;
    this.selectedDrawingId = id;
    this.requestUpdate();
  }

  setHoveredDrawingId(id: string | null): void {
    if (this.hoveredDrawingId === id) return;
    this.hoveredDrawingId = id;
    this.requestUpdate();
  }

  setDrawingsVisible(visible: boolean): void {
    if (this.drawingsVisible === visible) return;
    this.drawingsVisible = visible;
    this.requestUpdate();
  }

  setIsLogarithmic(isLog: boolean): void {
    if (this.isLogarithmic === isLog) return;
    this.isLogarithmic = isLog;
    this.requestUpdate();
  }

  setCandles(candles: readonly Candle[]): void {
    this.candles = candles;
    this.requestUpdate();
  }

  setLastPointerType(pointerType: PointerInputType): void {
    this.lastPointerType = pointerType;
  }

  setSnapPreview(preview: SwingSnapResult | null): void {
    const prev = this.snapPreview;
    if (
      prev?.time === preview?.time &&
      prev?.price === preview?.price &&
      prev?.kind === preview?.kind
    ) {
      return;
    }
    this.snapPreview = preview;
    this.requestUpdate();
  }

  getSnapPreview(): SwingSnapResult | null {
    return this.snapPreview;
  }

  setMeasuredTextBounds(drawingId: string, bounds: TextBoxBounds): void {
    this.textBoundsById.set(drawingId, bounds);
  }

  getSelectedDrawingId(): string | null {
    return this.selectedDrawingId;
  }

  getHoveredDrawingId(): string | null {
    return this.hoveredDrawingId;
  }

  getDraftDrawingId(): string | null {
    return this.draftDrawing?.id ?? null;
  }

  getCandles(): readonly Candle[] {
    return this.candles;
  }

  getVisibleRenderList(): DrawingObject[] {
    const out: DrawingObject[] = [];
    if (this.drawingsVisible) {
      for (const d of this.drawings) {
        if (d.deletedAt === null && d.visible !== false) {
          out.push(d);
        }
      }
    }
    if (this.draftDrawing) {
      out.push(this.draftDrawing);
    }
    return out;
  }

  buildProjection(): ChartProjection | null {
    if (!this.chart || !this.series) return null;
    const chart = this.chart;
    const series = this.series;
    const timeScale = chart.timeScale();
    const size = chart.paneSize(0);

    return {
      timeToX: (time: number) => timeScale.timeToCoordinate(time as Time),
      priceToY: (price: number) => {
        if (this.isLogarithmic && price <= 0) return null;
        return series.priceToCoordinate(price);
      },
      xToTime: (x: number) => {
        const t = timeScale.coordinateToTime(x);
        return typeof t === 'number' ? t : null;
      },
      yToPrice: (y: number) => {
        const p = series.coordinateToPrice(y);
        return typeof p === 'number' && Number.isFinite(p) ? p : null;
      },
      logicalToX: (logical: number) => timeScale.logicalToCoordinate(logical as Logical),
      xToLogical: (x: number) => timeScale.coordinateToLogical(x),
      candles: this.candles,
      width: size.width,
      height: size.height,
      isLogarithmic: this.isLogarithmic,
    };
  }

  hitTest(x: number, y: number): PrimitiveHoveredItem | null {
    if (!this.drawingsVisible) return null;
    const projection = this.buildProjection();
    if (!projection) return null;

    let bestHit: { drawingId: string; part: 'anchor' | 'body'; distance: number } | null =
      null;

    for (let i = this.drawings.length - 1; i >= 0; i -= 1) {
      const drawing = this.drawings[i]!;
      const screenAnchors = resolveDrawingScreenAnchors(drawing, projection);
      if (!screenAnchors) continue;

      const hit = hitTestSingleDrawing(
        drawing,
        screenAnchors,
        x,
        y,
        this.lastPointerType,
        projection.width,
        this.textBoundsById.get(drawing.id),
        projection.height
      );
      if (!hit) continue;

      if (drawing.id === this.selectedDrawingId && hit.part === 'anchor') {
        bestHit = hit;
        break;
      }

      if (!bestHit || hit.distance < bestHit.distance) {
        bestHit = hit;
      }
    }

    if (!bestHit) return null;

    return {
      externalId: bestHit.drawingId,
      zOrder: 'top',
      distance: bestHit.distance,
      cursorStyle: bestHit.part === 'anchor' ? 'grab' : 'pointer',
      itemType: 'primitive',
    };
  }

  getScreenAnchor(drawingId: string, anchorIndex: number): ScreenPoint | null {
    const projection = this.buildProjection();
    if (!projection) return null;
    const drawing = this.drawings.find((d) => d.id === drawingId);
    if (!drawing) return null;
    const anchor = drawing.anchors[anchorIndex];
    if (!anchor) return null;
    return anchorToScreenPoint(anchor, projection);
  }
}

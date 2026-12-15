import { tabularColumns, tabularPageSize } from './tabular-page-size.js';
import type { ReportPaper } from '@tezaccount/shared';
import { deflateSync } from 'node:zlib';
import type { ReportExecutionResult } from '../reports/report-types.js';
import { safeText } from './pdf-core.helper.js';
import { assemblePdf14, escapePdf } from './pdf14-writer.helper.js';

const MARGIN = 32;

type TabularCol = ReturnType<typeof tabularColumns>[number];

/* Helvetica AFM widths 32..126; Latin-1 uses 1.0em */
const HELV_ASCII_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

function charUnits(ch: string): number {
  const code = ch.charCodeAt(0);

  if (code >= 32 && code <= 126) {
    return (HELV_ASCII_WIDTHS[code - 32] ?? 1000) / 1000;
  }

  return 1.02;
}

function approxWidth(text: string, size: number, bold = false): number {
  let u = 0;

  for (let i = 0; i < text.length; i += 1) {
    u += charUnits(text[i] ?? '');
  }

  return u * size * (bold ? 1.08 : 1);
}

function fittedSize(text: string, width: number, size: number, bold = false) {
  return size * Math.min(1, width / Math.max(1, approxWidth(text, size, bold)));
}

function fitText(raw: string, maxPts: number, size: number, bold = false): string {
  const clean = safeText(raw, '-');

  if (approxWidth(clean, size, bold) <= maxPts) {
    return clean;
  }

  const scale = bold ? 1.08 : 1;
  const suffixPts = approxWidth('..', size, bold);
  const budget = Math.max(0, maxPts - suffixPts);
  let used = 0;
  let end = 0;

  while (end < clean.length) {
    const step = charUnits(clean[end] ?? '') * size * scale;

    if (used + step > budget) {
      break;
    }

    used += step;
    end += 1;
  }

  return end > 0 ? `${clean.slice(0, end)}..` : '..';
}

function cellOp(col: TabularCol, text: string, size: number, bold: boolean, box: { bottom: number; h: number; baseline: number }): string {
  const cellX = MARGIN + col.offset + 2;
  const x = col.type === 'number' ? Math.max(cellX + 2, cellX + col.width - 6 - approxWidth(text, size, bold)) : cellX + 2;

  return `q ${cellX.toFixed(1)} ${box.bottom.toFixed(1)} ${(col.width - 4).toFixed(1)} ${box.h} re W n BT /F${bold ? 2 : 1} ${size.toFixed(3)} Tf 1 0 0 1 ${x.toFixed(1)} ${box.baseline.toFixed(1)} Tm (${escapePdf(text)}) Tj ET Q\n`;
}

export async function renderFastTabularPdfBuffer(report: ReportExecutionResult, paper?: ReportPaper): Promise<Buffer> {
  const { pageW, pageH } = tabularPageSize(report.columns.length, paper);
  const contentW = pageW - MARGIN * 2;
  const cols = tabularColumns(report.columns, contentW);
  const fs = 7.5;
  const pageStreams: Buffer[] = [];
  let parts: string[] = [];
  let pageNo = 1;
  let y = pageH - 28;

  const pushHeader = (topY: number): number => {
    parts.push(`0.957 0.957 0.961 rg ${MARGIN} ${(topY - 20).toFixed(1)} ${contentW.toFixed(1)} 20 re f\n0.153 0.153 0.165 rg\n`);

    for (const col of cols) {
      const label = safeText(col.label || col.key, '-');

      parts.push(cellOp(col, label, fittedSize(label, col.width - 8, fs, true), true, { bottom: topY - 20, h: 20, baseline: topY - 13 }));
    }

    return topY - 22;
  };

  const finishPage = () => {
    const label = `Page ${pageNo}`;
    const x = pageW - MARGIN - approxWidth(label, fs);

    parts.push(`0.443 0.443 0.478 rg BT /F1 7.5 Tf 1 0 0 1 ${x.toFixed(1)} 20 Tm (${label}) Tj ET\n`);
    pageStreams.push(deflateSync(Buffer.from(parts.join(''), 'latin1'), { level: 1 }));
  };

  const titleText = safeText(report.title, 'Report');
  const subText = safeText(`${report.presetName} | ${report.rows.length} row(s) | Generated ${new Date().toISOString().slice(0, 10)}`);

  parts.push(`0.035 0.035 0.043 rg BT /F2 13 Tf 1 0 0 1 ${MARGIN} ${(y - 12).toFixed(1)} Tm (${escapePdf(titleText)}) Tj ET\n`);
  parts.push(`0.322 0.322 0.357 rg BT /F1 8.5 Tf 1 0 0 1 ${MARGIN} ${(y - 26).toFixed(1)} Tm (${escapePdf(subText)}) Tj ET\n`);
  y -= 38;

  const totalPairs = Object.entries(report.totals);

  if (totalPairs.length > 0) {
    const summary = fitText(totalPairs.map(([k, v]) => `${k}: ${String(v)}`).join('   |   '), contentW - 12, 8, true);

    parts.push(`0.925 0.992 0.961 rg ${MARGIN} ${(y - 18).toFixed(1)} ${contentW.toFixed(1)} 18 re f\n`);
    parts.push(`0.024 0.373 0.275 rg BT /F2 8 Tf 1 0 0 1 ${MARGIN + 6} ${(y - 12).toFixed(1)} Tm (${escapePdf(summary)}) Tj ET\n`);
    y -= 24;
  }

  y = pushHeader(y);

  if (report.rows.length === 0) {
    parts.push(`0.443 0.443 0.478 rg BT /F1 9 Tf 1 0 0 1 ${MARGIN} ${(y - 14).toFixed(1)} Tm (No records in selected period.) Tj ET\n`);
  }

  for (let rIdx = 0; rIdx < report.rows.length; rIdx += 1) {
    if (rIdx > 0 && rIdx % 1000 === 0) {
      await new Promise<void>((r) => setImmediate(r));
    }

    if (y < 42) {
      finishPage();
      pageNo += 1;
      parts = [];
      y = pushHeader(pageH - 28);
    }

    if (rIdx % 2 === 1) {
      parts.push(`0.980 0.980 0.980 rg ${MARGIN} ${(y - 16).toFixed(1)} ${contentW.toFixed(1)} 16 re f\n`);
    }

    parts.push('0.094 0.094 0.106 rg\n');
    const row = report.rows[rIdx];

    for (const col of cols) {
      const value = String(row?.[col.key] ?? '-');
      const text = col.fit ? safeText(value, '-') : fitText(value, col.width - 8, fs);
      const size = col.fit ? fittedSize(text, col.width - 8, fs) : fs;

      parts.push(cellOp(col, text, size, false, { bottom: y - 16, h: 16, baseline: y - 11 }));
    }

    y -= 16;
  }

  finishPage();

  return assemblePdf14(pageW, pageH, pageStreams);
}

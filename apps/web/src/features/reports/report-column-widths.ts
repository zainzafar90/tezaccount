export interface ReportColumnWidthInput {
  header: string;
  numeric: boolean;
  values: string[];
}

const MIN_CH = 4;
const SORT_ICON_CH = 2.5;
const HEADER_WEIGHT = 1.05;
const TEXT_MAX_CH = 40;
const NUMBER_MAX_CH = 24;

function glyphWidth(char: string): number {
  if (/[\sIil.,:;'|!jtfr]/.test(char)) {
    return 0.55;
  }

  if (/[-_/()[\]·]/.test(char)) {
    return 0.65;
  }

  if (/[a-z]/.test(char)) {
    return 0.9;
  }

  if (/[A-Z]/.test(char)) {
    return 1.1;
  }

  return 1;
}

export function reportTextWidth(value: string): number {
  return Array.from(value).reduce((sum, char) => sum + glyphWidth(char), 0);
}

export function reportColumnWidth({ header, numeric, values }: ReportColumnWidthInput): number {
  const longest = values.reduce((max, value) => Math.max(max, reportTextWidth(value)), 0);
  const cap = numeric ? NUMBER_MAX_CH : TEXT_MAX_CH;
  const headerWidth = reportTextWidth(header) * HEADER_WEIGHT + SORT_ICON_CH;

  return Math.ceil(Math.max(MIN_CH, headerWidth, Math.min(longest, cap)));
}

export function reportColumnStyle(widthCh: number, edge: boolean): { width: string } {
  return { width: `calc(${widthCh}ch + ${edge ? 2.5 : 2}rem)` };
}

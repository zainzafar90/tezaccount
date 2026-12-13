export interface PoLineDraft {
  key: string;
  productId: string;
  qty: string;
  unitCostMajor: string;
}

export function emptyPoLine(key: string): PoLineDraft {
  return { key, productId: '', qty: '1', unitCostMajor: '' };
}

export function isPoLineTouched(line: PoLineDraft): boolean {
  return Boolean(line.productId || line.unitCostMajor.trim());
}

export function isPoLineComplete(line: PoLineDraft): boolean {
  return Boolean(line.productId) && Number(line.qty) > 0 && Number(line.unitCostMajor) > 0;
}

export interface PosCartLine {
  productId: string;
  name: string;
  unitPrice: number;
  unitPriceMinor?: string;
  customUnitPrice?: string;
  defaultDiscountBps?: number;
  qty: number;
}

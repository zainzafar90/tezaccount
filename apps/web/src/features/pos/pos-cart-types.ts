import type { ParseKeys } from 'i18next';

export interface PosCartLine {
  productId: string;
  name: string;
  unitPrice: number;
  unitPriceMinor?: string;
  customUnitPrice?: string;
  defaultDiscountBps?: number;
  qty: number;
}

export const PAYMENT_MODE_KEYS: Record<string, ParseKeys<'pos'>> = {
  cash: 'cart.payment.cash',
  card: 'cart.payment.card',
  online_wallet: 'cart.payment.online_wallet',
  credit: 'cart.payment.credit',
};

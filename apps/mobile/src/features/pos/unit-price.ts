import { formatRupees } from '../../design/money';

export function unitPriceLabel(priceMinor: string, itemDiscountBps: number): string {
  const price = formatRupees(priceMinor);

  return itemDiscountBps > 0 ? `${price} each · ${itemDiscountBps / 100}% off` : `${price} each`;
}

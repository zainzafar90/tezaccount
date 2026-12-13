import type { useRegisterColumns } from '../views/register-columns';

export type PurchaseRegisterColumns = ReturnType<typeof useRegisterColumns>;

/* Aligns register header padding with TableCell */
export const PURCHASE_REGISTER_HEAD =
  '[&_thead_th]:h-10 [&_thead_th]:py-0 [&_thead_th]:px-4 [&_thead_th:first-child]:ps-6 [&_thead_th:last-child]:pe-6';

import { useMemo } from 'react';
import type { SearchPartyHit } from '../masters/masters-search.api';
import { isWalkInCustomerName } from '../sales/default-settlement';
import { useCustomerStatement } from '../sales/sales-register.queries';
import type { PosCheckoutDraft } from './pos-cart-storage';

export function usePosCustomerDraft(draftState: PosCheckoutDraft, today: string, allowPosCreditSales: boolean) {
  const stmtQuery = useCustomerStatement(draftState.customerId || null, today, today);
  const activeStatement = stmtQuery.data?.customer.id === draftState.customerId ? stmtQuery.data : undefined;
  const resolvedCustomerName = draftState.customerName || activeStatement?.customer.name || '';
  const isNamedCustomer = Boolean(draftState.customerId) && Boolean(resolvedCustomerName) && !isWalkInCustomerName(resolvedCustomerName);
  const effectiveSaleType: 'paid' | 'credit' = allowPosCreditSales ? draftState.saleType : 'paid';
  const draft = useMemo<PosCheckoutDraft>(
    () => (
      draftState.saleType === effectiveSaleType && draftState.customerName === resolvedCustomerName
        ? draftState
        : { ...draftState, customerName: resolvedCustomerName, saleType: effectiveSaleType }
    ),
    [draftState, effectiveSaleType, resolvedCustomerName]
  );

  return {
    draft,
    isNamedCustomer,
    openBalance: activeStatement?.closingBalance,
    creditLimit: activeStatement?.customer.creditLimit ?? draft.customerCreditLimit,
  };
}

export function customerChangePatch(prev: PosCheckoutDraft, customerId: string, hit?: SearchPartyHit): Partial<PosCheckoutDraft> {
  const nextName = hit?.businessName ?? '';
  const nextIsNamed = Boolean(customerId) && Boolean(nextName) && !isWalkInCustomerName(nextName);

  return {
    customerId, customerName: nextName, customerCreditLimit: hit?.creditLimit ?? 0,
    saleType: nextIsNamed ? prev.saleType : 'paid',
    tendered: nextIsNamed && prev.saleType === 'credit' ? prev.tendered : '',
  };
}

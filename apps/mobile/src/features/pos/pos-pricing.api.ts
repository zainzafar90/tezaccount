import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { businessDate } from '../../core/business-date';
import { requestJson } from '../../core/http-client';
import { queryKeys } from '../../core/query-keys';
import { readMinor } from '../../design/money';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { priceListQueryParam, type PriceListSelection, type ResolvedProductRate } from './pos-pricing';

const RATE_BATCH_SIZE = 50;
const validId = z.string().uuid();

const priceListOptionsSchema = z.object({
  priceLists: z.array(z.object({
    id: z.string().uuid(),
    name: z.string(),
    isDefault: z.boolean(),
  })),
});

const smartSettingsSchema = z.object({
  modules: z.object({
    priceLists: z.boolean().optional(),
  }).optional(),
  preferences: z.object({
    allowPosCreditSales: z.boolean().optional(),
    zeroCreditLimitPolicy: z.enum(['unlimited', 'block_credit']).optional(),
  }).optional(),
});

const posCustomerPricesSchema = z.object({
  priceListId: z.string().uuid().nullable(),
  priceListName: z.string().nullable(),
  customerDiscountBps: z.number().int().min(0).max(10_000).optional(),
  prices: z.record(z.string(), z.object({
    name: z.string().optional(),
    unitPriceMinor: z.string().regex(/^\d+$/),
    defaultDiscountBps: z.number().int().min(0).max(10_000),
  })),
});

const posCustomerBalanceSchema = z.object({
  customer: z.object({
    id: z.string().uuid(),
    creditLimit: z.number(),
    creditLimitMinor: z.string().regex(/^-?\d+$/).optional(),
  }),
  closingBalance: z.number(),
  closingBalanceMinor: z.string().regex(/^-?\d+$/).optional(),
}).transform((data) => ({
  customerId: data.customer.id,
  openBalanceMinor: readMinor(data.closingBalance, data.closingBalanceMinor),
  creditLimitMinor: readMinor(data.customer.creditLimit, data.customer.creditLimitMinor),
}));

export interface PosPricesResult {
  priceListId: string | null;
  priceListName: string | null;
  prices: Record<string, ResolvedProductRate>;
}

async function fetchRateChunk(
  customerId: string | undefined,
  productIds: readonly string[],
  selection: PriceListSelection
): Promise<PosPricesResult> {
  const params = new URLSearchParams();

  if (productIds.length > 0) {
    params.set('productIds', productIds.join(','));
  }

  const tierParam = priceListQueryParam(selection);

  if (tierParam) {
    params.set('priceListId', tierParam);
  }

  const target = customerId ? validId.parse(customerId) : 'walk-in';
  const query = params.toString() ? `?${params.toString()}` : '';

  return requestJson(`/api/pos/customer-prices/${target}${query}`, posCustomerPricesSchema);
}

export async function fetchPosCustomerPrices(
  customerId: string | undefined,
  productIds: readonly string[],
  selection: PriceListSelection
): Promise<PosPricesResult> {
  const chunks: Array<readonly string[]> = [];

  for (let start = 0; start < productIds.length; start += RATE_BATCH_SIZE) {
    chunks.push(productIds.slice(start, start + RATE_BATCH_SIZE));
  }

  const pages = await Promise.all(chunks.map((chunk) => fetchRateChunk(customerId, chunk, selection)));
  const first = pages[0];
  const merged: Record<string, ResolvedProductRate> = {};

  for (const page of pages) {
    Object.assign(merged, page.prices);
  }

  if (!first || pages.some((page) => page.priceListId !== first.priceListId) || productIds.some((id) => !merged[id])) {
    throw new Error('Could not resolve consistent prices for every item');
  }

  return { priceListId: first.priceListId, priceListName: first.priceListName, prices: merged };
}

export function usePosPriceListOptions(enabled = true) {
  const { scope, session, online } = useWorkspace();
  const allowed = accessFor(session).posPricing || accessFor(session).priceLists;

  return useQuery({
    queryKey: queryKeys.register(scope, 'pos-price-lists'),
    enabled: enabled && online && allowed,
    staleTime: 60_000,
    queryFn: async () => {
      const data = await requestJson('/api/inventory/price-lists/options', priceListOptionsSchema);

      return data.priceLists;
    },
  });
}

export function usePosSmartSettings(enabled = true) {
  const { scope, online } = useWorkspace();

  return useQuery({
    queryKey: queryKeys.register(scope, 'pos-settings'),
    enabled: enabled && online,
    staleTime: 60_000,
    queryFn: async () => {
      const data = await requestJson('/api/settings/smart', smartSettingsSchema);

      return {
        allowPosCreditSales: data.preferences?.allowPosCreditSales !== false,
        blockZeroCreditLimit: data.preferences?.zeroCreditLimitPolicy === 'block_credit',
        priceListsEnabled: data.modules?.priceLists !== false,
      };
    },
  });
}

export function usePosCustomerPrices(
  customerId: string | undefined,
  productIds: readonly string[],
  selection: PriceListSelection
) {
  const { scope, session, online } = useWorkspace();
  const selectionKey = selection.kind === 'list' ? selection.id : selection.kind;
  const canViewPrices = accessFor(session).posPricing;

  return useQuery({
    queryKey: queryKeys.register(scope, 'pos-prices', customerId ?? 'walk-in', selectionKey, productIds),
    enabled: online && canViewPrices && productIds.length > 0,
    staleTime: 30_000,
    queryFn: () => fetchPosCustomerPrices(customerId, productIds, selection),
  });
}

export function usePosCustomerBalance(customerId: string | undefined, enabled: boolean) {
  const { scope, session, online } = useWorkspace();
  const access = accessFor(session);
  const valid = Boolean(customerId && validId.safeParse(customerId).success);
  const today = businessDate();

  return useQuery({
    queryKey: queryKeys.salesRegister(scope, 'pos-customer-balance', customerId ?? '', today),
    enabled: enabled && online && access.khata && valid,
    staleTime: 30_000,
    queryFn: () => requestJson(
      `/api/sales/customers/${validId.parse(customerId)}/statement?fromDate=${today}`,
      posCustomerBalanceSchema
    ),
  });
}

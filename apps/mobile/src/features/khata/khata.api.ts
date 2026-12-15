import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { requestJson } from '../../core/http-client';
import { queryKeys } from '../../core/query-keys';

const khataOverviewSchema = z.object({
  summary: z.object({ youWillGet: z.number(), cashCollected: z.number() }),
  customers: z.array(z.object({
    id: z.string(),
    businessName: z.string(),
    phone: z.string(),
    openReceivable: z.number(),
  })),
});

export type KhataOverview = z.infer<typeof khataOverviewSchema>;

export function useKhataOverview(organizationId: string) {
  return useQuery({
    queryKey: queryKeys.khata(organizationId),
    queryFn: () => requestJson('/api/khata/overview', khataOverviewSchema, { timeoutMs: 30_000 }),
  });
}

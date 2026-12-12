import { useCanDeliver } from '../../app/review-mode';
import { hasSessionPermission } from '../auth/auth.api';
import { useSessionQuery } from '../auth/auth.queries';

export function useShopifyStockAccess(): boolean {
  const { data } = useSessionQuery();

  return useCanDeliver() && ['warehouses', 'stock_lots', 'products', 'shopify_sync'].every(resource => hasSessionPermission(data, resource, 'view'));
}

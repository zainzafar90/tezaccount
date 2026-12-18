type SalesRegister =
  | 'customer' | 'customers' | 'customer-edit' | 'customer-statement' | 'pos-customer-balance'
  | 'invoice-customers' | 'invoice' | 'invoices' | 'receipt' | 'receipts' | 'dashboard' | 'invoice-preview';
type OtherRegister =
  | 'suppliers' | 'supplier-statement' | 'bills' | 'supplier-bill' | 'payments' | 'supplier-payment' | 'receipt-banks'
  | 'price-lists' | 'price-list' | 'price-list-products' | 'price-list-customers'
  | 'pos-price-lists' | 'pos-prices' | 'pos-settings';

export const queryKeys = {
  session: ['session'] as const,
  catalog: (organizationId: string) => ['catalog', organizationId] as const,
  sales: (scope: string) => ['sales', scope] as const,
  salesRegister: (scope: string, name: SalesRegister, ...filters: unknown[]) => ['sales', scope, name, ...filters] as const,
  register: (scope: string, name: OtherRegister, ...filters: unknown[]) => ['registers', scope, name, ...filters] as const,
};

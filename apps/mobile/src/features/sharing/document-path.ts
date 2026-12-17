import { z } from 'zod';
import { resolveApiUrl } from '../../core/api-url';

export type DocumentKind =
  | 'invoice' | 'receipt' | 'statement'
  | 'supplier-bill' | 'supplier-payment' | 'supplier-statement';

export interface StatementQuery {
  fromDate?: string;
  toDate?: string;
  detailed?: boolean;
}

function statementSuffix(query?: StatementQuery): string {
  if (!query) {
    return '';
  }

  const params = new URLSearchParams();

  if (query.fromDate) {
    params.set('fromDate', query.fromDate);
  }

  if (query.toDate) {
    params.set('toDate', query.toDate);
  }

  if (query.detailed) {
    params.set('detailed', '1');
  }

  const suffix = params.toString();

  return suffix ? `?${suffix}` : '';
}

export function documentPath(kind: DocumentKind, id: string, query?: StatementQuery): string {
  const key = z.string().uuid().parse(id);

  switch (kind) {
    case 'invoice':
      return `/api/sales/invoices/${key}/pdf?template=a4`;
    case 'receipt':
      return `/api/sales/receipts/${key}/pdf`;
    case 'statement':
      return `/api/sales/customers/${key}/statement/pdf${statementSuffix(query)}`;
    case 'supplier-bill':
      return `/api/purchases/bills/${key}/pdf`;
    case 'supplier-payment':
      return `/api/purchases/payments/${key}/pdf`;
    case 'supplier-statement':
      return `/api/purchases/suppliers/${key}/statement/pdf${statementSuffix(query)}`;
  }
}

export function khataLink(base: string, token: string): string {
  const key = z.string().trim().min(8).max(128).parse(token);

  return `${resolveApiUrl(base)}/api/public/khata/${encodeURIComponent(key)}/statement.pdf`;
}

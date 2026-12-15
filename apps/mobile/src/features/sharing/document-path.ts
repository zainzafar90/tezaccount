import { z } from 'zod';
import { resolveApiUrl } from '../../core/api-url';

export type DocumentKind = 'invoice' | 'receipt' | 'statement';

export function documentPath(kind: DocumentKind, id: string): string {
  const key = z.string().uuid().parse(id);

  switch (kind) {
    case 'invoice':
      return `/api/sales/invoices/${key}/pdf?template=a4`;
    case 'receipt':
      return `/api/sales/receipts/${key}/pdf`;
    case 'statement':
      return `/api/sales/customers/${key}/statement/pdf`;
  }
}

export function khataLink(base: string, token: string): string {
  const key = z.string().trim().min(8).max(128).parse(token);

  return `${resolveApiUrl(base)}/api/public/khata/${encodeURIComponent(key)}/statement.pdf`;
}

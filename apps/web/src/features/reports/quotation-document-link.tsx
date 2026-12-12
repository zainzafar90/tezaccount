import { buildNavUrl } from '../../app/nav-params';

interface Props {
  field: string;
  row: Record<string, string | number | null>;
  text: string | number;
}

export function QuotationDocumentLink({ field, row, text }: Props) {
  function destination() {
    if (field === 'docNumber' && typeof row.quoteId === 'string') {
      return buildNavUrl('sales-quotation-workbench', { quoteId: row.quoteId });
    }

    if (field === 'orderNumber' && typeof row.orderNumber === 'string') {
      return buildNavUrl('sales-orders', { numberFrom: row.orderNumber, numberTo: row.orderNumber });
    }

    if (field === 'invoice' && typeof row.invoice === 'string') {
      return buildNavUrl('sales-invoices', { numberFrom: row.invoice, numberTo: row.invoice });
    }

    return null;
  }

  const href = destination();

  return href ? <a href={href} target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline dark:text-emerald-300">{text}</a> : text;
}

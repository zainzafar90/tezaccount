import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it, vi } from 'vitest';
import { ActiveOrganization } from '../../app/review-mode';
import { i18n } from '../../i18n';
import type { SessionResponse } from '../auth/auth.api';
import type { useRegisterColumns } from '../views/register-columns';
import type { SalesRegisterInvoiceRow } from './sales-register.api';
import { SalesInvoicesTable } from './sales-invoices-table';

const fakeColumns: ReturnType<typeof useRegisterColumns> = {
  style: undefined,
  wrap: '',
  widths: false,
  headers: [
    <th key="date">Date</th>,
    <th key="customer">Customer</th>,
    <th key="total">Total</th>,
    <th key="balanceDue">Balance</th>,
    <th key="status">Status</th>,
  ],
  span: 6,
  hidden: () => false,
  editor: <div />,
  keys: ['date', 'customer', 'total', 'balanceDue', 'status'],
  label: () => undefined,
};

function makeRow(overrides: Partial<SalesRegisterInvoiceRow>): SalesRegisterInvoiceRow {
  return {
    id: 'inv-1',
    docType: 'SI',
    invoiceNumber: 'SI-0001',
    reference: '',
    invoiceDate: '2026-12-01',
    dueDate: '2026-12-15',
    customerId: 'cust-1',
    customerName: 'Alpha Traders',
    customerAccountNo: 'C-001',
    divisions: ['General'],
    subtotal: 5000,
    discount: 0,
    tax: 0,
    total: 5000,
    paid: 0,
    credited: 0,
    balanceDue: 5000,
    status: 'approved',
    daysPastDue: null,
    lineCount: 1,
    journalEntryId: null,
    ...overrides,
  };
}

function renderRow(row: SalesRegisterInvoiceRow, reviewOrg: SessionResponse['organization'] = null): string {
  return renderToStaticMarkup(
    <ActiveOrganization.Provider value={reviewOrg}>
      <I18nextProvider i18n={i18n}>
        <SalesInvoicesTable
          rows={[row]}
          columns={fakeColumns}
          emptyLabel="No invoices"
          currencyPrefix="PKR"
          defaultTpl="mini"
          onView={vi.fn()}
          onPrint={vi.fn()}
          onRecordReceipt={vi.fn()}
          onDuplicate={vi.fn()}
          onQuickReturn={vi.fn()}
          onIssueCredit={vi.fn()}
          onOffsetCredit={vi.fn()}
          onVoid={vi.fn()}
        />
      </I18nextProvider>
    </ActiveOrganization.Provider>
  );
}

const REVIEW_ORG: SessionResponse['organization'] = {
  id: 'org-1',
  name: 'Review Co',
  slug: 'review-co',
  baseCurrency: 'PKR',
  fiscalMode: 'off',
  businessUnitLabel: 'Division',
  reviewAsOf: '2026-12-01',
};

describe('SalesInvoicesTable direct Pay action', () => {
  it('shows Pay only on open non-draft invoices outside review mode', () => {
    expect(renderRow(makeRow({ id: 'inv-open', balanceDue: 2500 }))).toContain('>Pay</button>');
    expect(renderRow(makeRow({ id: 'inv-open', invoiceNumber: 'SI-2627-0020' }))).toContain('>SI-2627-0020</button>');
    expect(renderRow(makeRow({ id: 'inv-draft', balanceDue: 2500, status: 'draft' }))).not.toContain('>Pay</button>');
    expect(renderRow(makeRow({ id: 'inv-open', balanceDue: 2500 }), REVIEW_ORG)).not.toContain('>Pay</button>');
    expect(renderRow(makeRow({ id: 'inv-paid', balanceDue: 0, paid: 5000, status: 'paid' }))).not.toContain('>Pay</button>');
    expect(renderRow(makeRow({ id: 'inv-void', balanceDue: 5000, status: 'voided' }))).not.toContain('>Pay</button>');
    expect(renderRow(makeRow({ id: 'sc-1', docType: 'SC', balanceDue: 0, status: 'paid' }))).not.toContain('>Pay</button>');
  });
});

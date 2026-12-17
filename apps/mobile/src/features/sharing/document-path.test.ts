import { expect, it } from 'vitest';
import { documentPath, khataLink } from './document-path';
import { whatsappReminderUrl } from './whatsapp-url';

const id = '0f8fad5b-d9cb-469f-a165-70867728950e';

it('builds the private document paths and rejects unexpected path components', () => {
  expect(documentPath('invoice', id)).toBe(`/api/sales/invoices/${id}/pdf?template=a4`);
  expect(documentPath('receipt', id)).toBe(`/api/sales/receipts/${id}/pdf`);
  expect(documentPath('statement', id)).toBe(`/api/sales/customers/${id}/statement/pdf`);
  expect(documentPath('statement', id, { fromDate: '2026-12-01', toDate: '2026-12-31', detailed: true }))
    .toBe(`/api/sales/customers/${id}/statement/pdf?fromDate=2026-12-01&toDate=2026-12-31&detailed=1`);
  expect(documentPath('supplier-bill', id)).toBe(`/api/purchases/bills/${id}/pdf`);
  expect(documentPath('supplier-payment', id)).toBe(`/api/purchases/payments/${id}/pdf`);
  expect(documentPath('supplier-statement', id, { detailed: true }))
    .toBe(`/api/purchases/suppliers/${id}/statement/pdf?detailed=1`);
  expect(() => documentPath('statement', '../')).toThrow();
});

it('shares an encoded Khata link at the API origin', () => {
  expect(khataLink('https://shop.example/', ' kh_test/+? ')).toBe('https://shop.example/api/public/khata/kh_test%2F%2B%3F/statement.pdf');
  expect(() => khataLink('https://shop.example', '')).toThrow();
  expect(() => khataLink('file:shop', 'kh_test123')).toThrow();
});

it('normalizes Pakistani mobile numbers for WhatsApp reminders', () => {
  expect(whatsappReminderUrl('0300-1234567', 'Ali Solar', 'Tez Shop', 'PKR 1,500.00'))
    .toContain('https://wa.me/923001234567?text=');
  expect(whatsappReminderUrl('0092 321 7654321', 'Ali', 'Shop', 'PKR 50.00'))
    .toContain('https://wa.me/923217654321?text=');
});

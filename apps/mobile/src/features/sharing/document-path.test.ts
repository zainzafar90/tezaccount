import { expect, it } from 'vitest';
import { documentPath, khataLink } from './document-path';

const id = '0f8fad5b-d9cb-469f-a165-70867728950e';

it('builds the private document paths and rejects unexpected path components', () => {
  expect(documentPath('invoice', id)).toBe(`/api/sales/invoices/${id}/pdf?template=a4`);
  expect(documentPath('receipt', id)).toBe(`/api/sales/receipts/${id}/pdf`);
  expect(documentPath('statement', id)).toBe(`/api/sales/customers/${id}/statement/pdf`);
  expect(() => documentPath('statement', '../')).toThrow();
});

it('shares an encoded Khata link at the API origin', () => {
  expect(khataLink('https://shop.example/', ' kh_test/+? ')).toBe('https://shop.example/api/public/khata/kh_test%2F%2B%3F/statement.pdf');
  expect(() => khataLink('https://shop.example', '')).toThrow();
  expect(() => khataLink('file:shop', 'kh_test123')).toThrow();
});

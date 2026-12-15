import { afterEach, expect, it, vi } from 'vitest';
import { requestJson } from '../../core/http-client';
import { z } from 'zod';
import { shareDocument } from './document-share';

const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
const io = vi.hoisted(() => ({
  create: vi.fn(), write: vi.fn(), remove: vi.fn(), share: vi.fn(), available: vi.fn().mockResolvedValue(true),
}));

vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { apiUrl: 'https://shop.example' } } } }));
vi.mock('../../core/auth-token-store', () => ({ readSessionToken: async () => 'fixture' }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'unique' }));
vi.mock('expo-sharing', () => ({ isAvailableAsync: io.available, shareAsync: io.share }));
vi.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: class {
    uri: string;
    exists = true;
    create = io.create;
    write = io.write;
    delete = io.remove;

    constructor(dir: string, filename: string) {
      this.uri = dir + '/' + filename;
    }
  },
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('downloads a private PDF with the session header and shares the cached bytes', async () => {
  const bytes = new TextEncoder().encode('%PDF-1.7');
  const fetcher = vi.fn().mockResolvedValue(new Response(bytes));

  vi.stubGlobal('fetch', fetcher);
  await shareDocument('invoice', id);
  expect(fetcher).toHaveBeenCalledWith(`https://shop.example/api/sales/invoices/${id}/pdf?template=a4`, expect.objectContaining({
    headers: { Authorization: 'Bearer fixture', Accept: 'application/pdf' }, credentials: 'omit',
  }));
  expect(io.create).toHaveBeenCalledOnce();
  expect(io.write).toHaveBeenCalledWith(bytes);
  expect(io.share).toHaveBeenCalledWith('cache/TezAccount-invoice-unique.pdf', expect.objectContaining({ mimeType: 'application/pdf' }));
});

it.each([401, 403])('keeps HTTP %s visible to the query client without creating a file', async (status) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status })));
  await expect(shareDocument('receipt', id)).rejects.toMatchObject({ kind: 'http', status });
  expect(io.create).not.toHaveBeenCalled();
  expect(io.share).not.toHaveBeenCalled();
});

it('refuses to share non-PDF responses', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('html')));
  await expect(shareDocument('statement', id)).rejects.toMatchObject({ kind: 'invalid_response' });
  expect(io.create).not.toHaveBeenCalled();
});

it('cleans up a failed share and reports the failure', async () => {
  io.share.mockRejectedValueOnce(new Error('unavailable'));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('%PDF-1.7')));
  await expect(shareDocument('receipt', id)).rejects.toThrow('unavailable');
  expect(io.remove).toHaveBeenCalledOnce();
});

it('preserves authenticated JSON requests, idempotency and Zod response parsing', async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ ok: true, ignored: 'extra' }, { status: 201 }));

  vi.stubGlobal('fetch', fetcher);
  const result = await requestJson('/api/sales/tranches', z.object({ ok: z.literal(true) }), {
    method: 'POST', headers: { 'Idempotency-Key': 'retry' }, body: { amountMinor: '100' },
  });

  expect(result).toEqual({ ok: true });
  expect(fetcher).toHaveBeenCalledWith('https://shop.example/api/sales/tranches', expect.objectContaining({
    headers: { Authorization: 'Bearer fixture', Accept: 'application/json', 'Content-Type': 'application/json', 'Idempotency-Key': 'retry' },
    method: 'POST', body: '{"amountMinor":"100"}',
  }));
});

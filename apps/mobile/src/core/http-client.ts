import Constants from 'expo-constants';
import type { z } from 'zod';
import { ApiError, apiErrorFromResponse, toApiError } from './api-error';
import { resolveApiUrl } from './api-url';
import { readSessionToken } from './auth-token-store';
import { demoHeaders } from './isolated-demo';

const REQUEST_TIMEOUT_MS = 15_000;

export interface ApiRequest {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface ApiResponse {
  status: number;
  headers: Headers;
  raw: string;
}

let baseUrl: string | null = null;

export function apiBaseUrl(): string {
  baseUrl ??= resolveApiUrl(Constants.expoConfig?.extra?.apiUrl);

  return baseUrl;
}

async function buildHeaders(path: string, request: ApiRequest): Promise<Record<string, string>> {
  const token = await readSessionToken();
  const headers: Record<string, string> = {
    Accept: 'application/json', ...demoHeaders(path, request.method ?? 'GET'), ...request.headers,
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (request.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  return headers;
}

async function readResponse<T>(path: string, request: ApiRequest, read: (response: Response) => Promise<T>): Promise<T> {
  const url = `${apiBaseUrl()}${path}`;
  const headers = await buildHeaders(path, request);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), request.timeoutMs ?? REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: request.method ?? 'GET',
      headers,
      body: request.body === undefined ? undefined : JSON.stringify(request.body),
      credentials: 'omit',
      signal: controller.signal,
    });

    if (!response.ok) {
      throw apiErrorFromResponse(await response.text(), response.status);
    }

    return await read(response);
  } catch (error) {
    throw toApiError(error);
  } finally {
    clearTimeout(timer);
  }
}

export function sendRequest(path: string, request: ApiRequest = {}): Promise<ApiResponse> {
  return readResponse(path, request, async (response) => ({
    status: response.status, headers: response.headers, raw: await response.text(),
  }));
}

export function requestPdf(path: string): Promise<Uint8Array> {
  return readResponse(path, { headers: { Accept: 'application/pdf' }, timeoutMs: 30_000 }, async (response) => {
    const bytes = new Uint8Array(await response.arrayBuffer());

    if (String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') {
      throw new ApiError('Invalid PDF', { kind: 'invalid_response', status: response.status });
    }

    return bytes;
  });
}

export function parseJson<T>(response: ApiResponse, schema: z.ZodType<T>, label: string): T {
  let value: unknown;

  try {
    value = JSON.parse(response.raw);
  } catch {
    throw new ApiError(`${label}: the server sent an unreadable answer`, { status: response.status, kind: 'invalid_response' });
  }

  const parsed = schema.safeParse(value);

  if (!parsed.success) {
    throw new ApiError(`${label}: unexpected answer from the server`, { status: response.status, kind: 'invalid_response' });
  }

  return parsed.data;
}

export async function requestJson<T>(path: string, schema: z.ZodType<T>, request: ApiRequest = {}): Promise<T> {
  return parseJson(await sendRequest(path, request), schema, path.split('?')[0] ?? path);
}

export type ApiFailureKind = 'network' | 'timeout' | 'http' | 'invalid_response';

export class ApiError extends Error {
  readonly status: number;

  readonly kind: ApiFailureKind;

  readonly apiCode: string | null;

  constructor(message: string, options: { status: number; kind: ApiFailureKind; apiCode?: string | null }) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status;
    this.kind = options.kind;
    this.apiCode = options.apiCode ?? null;
  }
}

interface ErrorBody {
  code?: unknown;
  error?: unknown;
  message?: unknown;
}

function nonEmpty(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function pickMessage(body: ErrorBody): string | null {
  const direct = nonEmpty(body.error);

  if (direct) {
    return direct;
  }

  if (body.error && typeof body.error === 'object' && 'message' in body.error) {
    return nonEmpty(body.error.message) ?? nonEmpty(body.message);
  }

  return nonEmpty(body.message);
}

function parseBody(raw: string): ErrorBody {
  try {
    const value: unknown = JSON.parse(raw);

    return value && typeof value === 'object' ? (value as ErrorBody) : {};
  } catch {
    return {};
  }
}

export function apiErrorFromResponse(raw: string, status: number): ApiError {
  const body = parseBody(raw);
  const message = pickMessage(body) ?? `Request failed (${status})`;

  return new ApiError(message, { status, kind: 'http', apiCode: nonEmpty(body.code) });
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof Error && error.name === 'AbortError') {
    return new ApiError('The server took too long to answer', { status: 0, kind: 'timeout' });
  }

  return new ApiError('No connection to the server', { status: 0, kind: 'network' });
}

export function isTransientFailure(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }

  if (error.kind !== 'http') {
    return true;
  }

  return error.status === 408 || error.status === 429 || error.status >= 500;
}

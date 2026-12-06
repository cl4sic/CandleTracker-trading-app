import type { MarketProvider } from '@candletracker/shared';

export type MarketErrorCode =
  | 'INVALID_REQUEST'
  | 'SYMBOL_NOT_FOUND'
  | 'UPSTREAM_RATE_LIMIT'
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_UNAVAILABLE';

export class MarketUpstreamError extends Error {
  readonly statusCode: number;
  readonly code: MarketErrorCode;
  readonly provider?: MarketProvider;

  constructor(
    message: string,
    options: {
      statusCode: number;
      code: MarketErrorCode;
      provider?: MarketProvider;
      cause?: unknown;
    }
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'MarketUpstreamError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.provider = options.provider;
  }
}

export function isAbortOrTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String(err.name) : '';
  return name === 'AbortError' || name === 'TimeoutError';
}

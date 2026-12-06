import type { Timeframe } from '@candletracker/shared';

export const INTRADAY_CACHE_TTL_MS = 15_000;
export const HIGHER_TF_CACHE_TTL_MS = 300_000;
export const SEARCH_CACHE_TTL_MS = 60_000;
export const EXCHANGE_INFO_CACHE_TTL_MS = 1_800_000;

export function getCandlesCacheTtlMs(timeframe: Timeframe): number {
  switch (timeframe) {
    case '15m':
    case '1h':
    case '4h':
      return INTRADAY_CACHE_TTL_MS;
    case '1D':
    case '1W':
    case '2W':
    case '1M':
      return HIGHER_TF_CACHE_TTL_MS;
  }
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface MarketCacheOptions {
  maxEntries?: number;
  now?: () => number;
}

/**
 * In-memory TTL cache with concurrent in-flight request coalescing.
 */
export class MarketCache {
  private readonly entries = new Map<string, CacheEntry<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(options: MarketCacheOptions = {}) {
    this.maxEntries = options.maxEntries ?? 500;
    this.now = options.now ?? (() => Date.now());
  }

  get<T>(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;

    if (this.now() >= entry.expiresAt) {
      this.entries.delete(key);
      return undefined;
    }

    // Refresh insertion order for basic LRU behavior
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    if (ttlMs <= 0) return;

    if (this.entries.has(key)) {
      this.entries.delete(key);
    } else if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }

    this.entries.set(key, {
      value,
      expiresAt: this.now() + ttlMs,
    });
  }

  delete(key: string): void {
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
    this.inFlight.clear();
  }

  size(): number {
    return this.entries.size;
  }

  inFlightCount(): number {
    return this.inFlight.size;
  }

  /**
   * Returns a cached value if still valid, or coalesces concurrent callers onto a single
   * in-flight fetch promise for the same key.
   */
  async getOrFetch<T>(
    key: string,
    ttlMs: number,
    fetcher: () => Promise<T>
  ): Promise<{ value: T; cached: boolean }> {
    const cached = this.get<T>(key);
    if (cached !== undefined) {
      return { value: cached, cached: true };
    }

    const existingPromise = this.inFlight.get(key) as Promise<T> | undefined;
    if (existingPromise) {
      const value = await existingPromise;
      return { value, cached: false };
    }

    const promise = (async () => {
      try {
        const fresh = await fetcher();
        this.set(key, fresh, ttlMs);
        return fresh;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, promise);
    const value = await promise;
    return { value, cached: false };
  }
}

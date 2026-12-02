import { COINGECKO_PRO_BASE } from "./constants";

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const serverCache = new Map<string, CacheEntry<unknown>>();

export class CoinGeckoConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CoinGeckoConfigError";
  }
}

export class CoinGeckoApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "CoinGeckoApiError";
    this.status = status;
  }
}

export async function cgFetch<T>(path: string, ttlSeconds = 30): Promise<T> {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  if (!apiKey) {
    throw new CoinGeckoConfigError(
      "COINGECKO_API_KEY is not configured on the server."
    );
  }

  const now = Date.now();
  const cached = serverCache.get(path);
  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }

  const url = `${COINGECKO_PRO_BASE}${path}`;
  const res = await fetch(url, {
    headers: {
      accept: "application/json",
      "x-cg-pro-api-key": apiKey,
    },
    next: { revalidate: ttlSeconds },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new CoinGeckoApiError(
      `CoinGecko API error (${res.status}): ${body.slice(0, 200)}`,
      res.status
    );
  }

  const json = (await res.json()) as T;
  serverCache.set(path, {
    data: json,
    expiresAt: now + ttlSeconds * 1000,
  });

  return json;
}

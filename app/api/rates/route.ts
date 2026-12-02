import { NextResponse } from "next/server";
import {
  cgFetch,
  CoinGeckoApiError,
  CoinGeckoConfigError,
} from "@/lib/coingecko";
import { SUPPORTED_CURRENCIES, type SupportedCurrencyCode } from "@/lib/constants";

interface SimplePriceResponse {
  "usd-coin"?: Record<string, number>;
}

export async function GET() {
  try {
    const vsCurrencies = SUPPORTED_CURRENCIES.map((c) =>
      c.code.toLowerCase()
    ).join(",");

    const data = await cgFetch<SimplePriceResponse>(
      `/simple/price?ids=usd-coin&vs_currencies=${vsCurrencies}&include_last_updated_at=true`,
      60
    );

    const usdc = data["usd-coin"];
    if (!usdc) {
      return NextResponse.json(
        { error: "Unable to load live USDC exchange rates from CoinGecko." },
        { status: 502 }
      );
    }

    const rates = {} as Record<SupportedCurrencyCode, number>;
    for (const c of SUPPORTED_CURRENCIES) {
      const rate = usdc[c.code.toLowerCase()];
      if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
        return NextResponse.json(
          { error: `Missing live rate for ${c.code} from CoinGecko.` },
          { status: 502 }
        );
      }
      rates[c.code] = rate;
    }

    return NextResponse.json(
      {
        base: "USDC",
        rates,
        lastUpdatedAt: usdc.last_updated_at ?? Math.floor(Date.now() / 1000),
        attribution: "Data by Coingecko API",
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=30",
        },
      }
    );
  } catch (err) {
    if (err instanceof CoinGeckoConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof CoinGeckoApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Unexpected error fetching live currency rates." },
      { status: 500 }
    );
  }
}

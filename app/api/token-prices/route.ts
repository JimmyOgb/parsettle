import { NextRequest, NextResponse } from "next/server";
import {
  cgFetch,
  CoinGeckoApiError,
  CoinGeckoConfigError,
} from "@/lib/coingecko";

const BASE58_MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

interface CgSimpleTokenPriceResponse {
  data?: {
    attributes?: {
      token_prices?: Record<string, string>;
    };
  };
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("addresses") ?? "";
  const addresses = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => BASE58_MINT_RE.test(s))
    .slice(0, 30);

  if (addresses.length === 0) {
    return NextResponse.json(
      { error: "Provide at least one valid Solana token address." },
      { status: 400 }
    );
  }

  try {
    const joined = addresses.join(",");
    const data = await cgFetch<CgSimpleTokenPriceResponse>(
      `/onchain/simple/networks/solana/token_price/${joined}`,
      20
    );

    const rawPrices = data.data?.attributes?.token_prices ?? {};
    const prices: Record<string, number> = {};
    for (const addr of addresses) {
      const val = Number(rawPrices[addr]);
      if (Number.isFinite(val) && val > 0) {
        prices[addr] = val;
      }
    }

    return NextResponse.json(
      {
        prices,
        attribution: "Data by CoinGecko API",
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=20, stale-while-revalidate=10",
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
      { error: "Failed to fetch live token prices." },
      { status: 500 }
    );
  }
}

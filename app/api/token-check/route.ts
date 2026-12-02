import { NextRequest, NextResponse } from "next/server";
import { CoinGeckoApiError, CoinGeckoConfigError } from "@/lib/coingecko";
import { evaluateTokenRugShield } from "@/lib/rug-shield";

const BASE58_MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address")?.trim() ?? "";

  if (!BASE58_MINT_RE.test(address)) {
    return NextResponse.json(
      { error: "Invalid Solana token address." },
      { status: 400 }
    );
  }

  try {
    const report = await evaluateTokenRugShield(address);
    return NextResponse.json(report, {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=15",
      },
    });
  } catch (err) {
    if (err instanceof CoinGeckoConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof CoinGeckoApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to run Rug Shield token check." },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  cgFetch,
  CoinGeckoApiError,
  CoinGeckoConfigError,
} from "@/lib/coingecko";
import {
  BLINK_CORS_HEADERS,
  formatFiat,
  isSupportedCurrency,
  USDC_DECIMALS,
  USDC_MINT,
} from "@/lib/constants";

interface SimplePriceResponse {
  "usd-coin"?: Record<string, number>;
}

function getAppUrl(req: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  return req.nextUrl.origin;
}

async function getLiveUsdcRate(currency: string): Promise<number> {
  const data = await cgFetch<SimplePriceResponse>(
    `/simple/price?ids=usd-coin&vs_currencies=${currency.toLowerCase()}`,
    60
  );
  const rate = data["usd-coin"]?.[currency.toLowerCase()];
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
    throw new Error(`Live USDC/${currency} rate unavailable.`);
  }
  return rate;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: BLINK_CORS_HEADERS });
}

const DEFAULT_DEMO_MERCHANT = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const DEFAULT_DEMO_AMOUNT = 100;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const hasMerchant = sp.has("merchant");
  const hasAmount = sp.has("amount");
  const merchant = hasMerchant
    ? sp.get("merchant")?.trim() ?? ""
    : DEFAULT_DEMO_MERCHANT;
  const amountRaw = hasAmount
    ? Number(sp.get("amount")?.trim() || "NaN")
    : DEFAULT_DEMO_AMOUNT;
  const currencyRaw = (sp.get("currency") ?? "USD").toUpperCase();
  const isDefaultDemo = !hasMerchant && !hasAmount;
  const note =
    sp.get("note")?.trim() ||
    (isDefaultDemo ? "ParSettle Demo Invoice" : "ParSettle Checkout");

  if (!merchant || !Number.isFinite(amountRaw) || amountRaw <= 0) {
    return NextResponse.json(
      { error: "Missing or invalid merchant or amount parameter." },
      { status: 400, headers: BLINK_CORS_HEADERS }
    );
  }

  try {
    new PublicKey(merchant);
  } catch {
    return NextResponse.json(
      { error: "Invalid merchant Solana address." },
      { status: 400, headers: BLINK_CORS_HEADERS }
    );
  }

  if (!isSupportedCurrency(currencyRaw)) {
    return NextResponse.json(
      { error: `Unsupported currency: ${currencyRaw}` },
      { status: 400, headers: BLINK_CORS_HEADERS }
    );
  }

  try {
    const rate = await getLiveUsdcRate(currencyRaw);
    const usdcAmount = amountRaw / rate;
    const usdcDisplay = usdcAmount.toFixed(2);
    const fiatDisplay = formatFiat(amountRaw, currencyRaw);
    const appUrl = getAppUrl(req);

    const actionHref = `${appUrl}/api/actions/pay?${new URLSearchParams({
      merchant,
      amount: String(amountRaw),
      currency: currencyRaw,
      note,
    }).toString()}`;

    return NextResponse.json(
      {
        type: "action",
        icon: `${appUrl}/parsettle-icon.svg`,
        title: `Pay ${fiatDisplay} (${usdcDisplay} USDC)`,
        description: `${note} · Merchant settles in USDC. Data by Coingecko API.`,
        label: `Pay ${usdcDisplay} USDC`,
        links: {
          actions: [
            {
              type: "transaction",
              label: `Pay ${usdcDisplay} USDC`,
              href: actionHref,
            },
          ],
        },
      },
      { headers: BLINK_CORS_HEADERS }
    );
  } catch (err) {
    const status =
      err instanceof CoinGeckoConfigError
        ? 503
        : err instanceof CoinGeckoApiError
          ? err.status
          : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to build Blink." },
      { status, headers: BLINK_CORS_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const merchant = sp.get("merchant")?.trim() ?? "";
  const amountRaw = Number(sp.get("amount") ?? "0");
  const currencyRaw = (sp.get("currency") ?? "USD").toUpperCase();
  const note = sp.get("note")?.trim() || "ParSettle Checkout";

  let account = "";
  try {
    const body = (await req.json()) as { account?: string };
    account = body.account?.trim() ?? "";
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400, headers: BLINK_CORS_HEADERS }
    );
  }

  if (!account || !merchant || !Number.isFinite(amountRaw) || amountRaw <= 0) {
    return NextResponse.json(
      { error: "Missing account, merchant, or valid amount." },
      { status: 400, headers: BLINK_CORS_HEADERS }
    );
  }

  if (!isSupportedCurrency(currencyRaw)) {
    return NextResponse.json(
      { error: `Unsupported currency: ${currencyRaw}` },
      { status: 400, headers: BLINK_CORS_HEADERS }
    );
  }

  let payerKey: PublicKey;
  let merchantKey: PublicKey;
  try {
    payerKey = new PublicKey(account);
    merchantKey = new PublicKey(merchant);
  } catch {
    return NextResponse.json(
      { error: "Invalid Solana public key." },
      { status: 400, headers: BLINK_CORS_HEADERS }
    );
  }

  try {
    const rate = await getLiveUsdcRate(currencyRaw);
    const usdcAmount = amountRaw / rate;
    const usdcAtomic = BigInt(
      Math.max(1, Math.round(usdcAmount * 10 ** USDC_DECIMALS))
    );

    const rpcUrl =
      process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim() ||
      "https://api.mainnet-beta.solana.com";
    const connection = new Connection(rpcUrl, "confirmed");

    const usdcMint = new PublicKey(USDC_MINT);
    const payerAta = getAssociatedTokenAddressSync(usdcMint, payerKey);
    const merchantAta = getAssociatedTokenAddressSync(usdcMint, merchantKey);

    const { blockhash } = await connection.getLatestBlockhash("confirmed");

    const tx = new Transaction();
    tx.feePayer = payerKey;
    tx.recentBlockhash = blockhash;

    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(
        payerKey,
        merchantAta,
        merchantKey,
        usdcMint
      ),
      createTransferCheckedInstruction(
        payerAta,
        usdcMint,
        merchantAta,
        payerKey,
        usdcAtomic,
        USDC_DECIMALS
      )
    );

    const serialized = Buffer.from(
      await tx.serialize({ requireAllSignatures: false, verifySignatures: false })
    ).toString("base64");

    return NextResponse.json(
      {
        type: "transaction",
        transaction: serialized,
        message: `Paying ${formatFiat(amountRaw, currencyRaw)} (${usdcAmount.toFixed(2)} USDC) for "${note}".`,
      },
      { headers: BLINK_CORS_HEADERS }
    );
  } catch (err) {
    const status =
      err instanceof CoinGeckoConfigError
        ? 503
        : err instanceof CoinGeckoApiError
          ? err.status
          : 500;
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to build Solana Blink transaction.",
      },
      { status, headers: BLINK_CORS_HEADERS }
    );
  }
}

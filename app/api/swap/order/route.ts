import { NextRequest, NextResponse } from "next/server";
import { JUPITER_V2_BASE, USDC_MINT } from "@/lib/constants";

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

interface OrderRequestBody {
  inputMint?: string;
  outputMint?: string;
  amount?: string;
  taker?: string;
  receiver?: string;
  swapMode?: "ExactIn" | "ExactOut";
}

export async function POST(req: NextRequest) {
  const jupKey = process.env.JUPITER_API_KEY?.trim();
  if (!jupKey) {
    return NextResponse.json(
      { error: "JUPITER_API_KEY is not configured on the server." },
      { status: 503 }
    );
  }

  let body: OrderRequestBody;
  try {
    body = (await req.json()) as OrderRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const inputMint = body.inputMint?.trim() ?? "";
  const outputMint = (body.outputMint?.trim() || USDC_MINT);
  const amount = body.amount?.trim() ?? "";
  const taker = body.taker?.trim() ?? "";
  const receiver = body.receiver?.trim();
  const swapMode = body.swapMode;

  if (!BASE58_RE.test(inputMint) || !BASE58_RE.test(outputMint)) {
    return NextResponse.json(
      { error: "Invalid inputMint or outputMint address." },
      { status: 400 }
    );
  }
  if (!/^\d+$/.test(amount) || BigInt(amount) <= BigInt(0)) {
    return NextResponse.json(
      { error: "Amount must be a positive integer in atomic units." },
      { status: 400 }
    );
  }
  if (taker && !BASE58_RE.test(taker)) {
    return NextResponse.json(
      { error: "Invalid taker wallet address." },
      { status: 400 }
    );
  }
  if (receiver && !BASE58_RE.test(receiver)) {
    return NextResponse.json(
      { error: "Invalid receiver wallet address." },
      { status: 400 }
    );
  }

  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount,
  });

  if (taker) params.set("taker", taker);
  // Jupiter requires receiver !== taker
  if (receiver && receiver !== taker) {
    params.set("receiver", receiver);
  }
  if (swapMode) {
    params.set("swapMode", swapMode);
  }

  try {
    const res = await fetch(`${JUPITER_V2_BASE}/order?${params.toString()}`, {
      headers: {
        accept: "application/json",
        "x-api-key": jupKey,
      },
      cache: "no-store",
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        {
          error:
            (data as { error?: string; message?: string }).error ||
            (data as { message?: string }).message ||
            `Jupiter order error (${res.status})`,
        },
        { status: res.status }
      );
    }

    return NextResponse.json(data);
  } catch {
    return NextResponse.json(
      { error: "Failed to reach Jupiter Swap V2 API." },
      { status: 502 }
    );
  }
}

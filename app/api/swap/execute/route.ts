import { NextRequest, NextResponse } from "next/server";
import { JUPITER_V2_BASE } from "@/lib/constants";

interface ExecuteRequestBody {
  signedTransaction?: string;
  requestId?: string;
  lastValidBlockHeight?: string | number;
}

export async function POST(req: NextRequest) {
  const jupKey = process.env.JUPITER_API_KEY?.trim();
  if (!jupKey) {
    return NextResponse.json(
      { error: "JUPITER_API_KEY is not configured on the server." },
      { status: 503 }
    );
  }

  let body: ExecuteRequestBody;
  try {
    body = (await req.json()) as ExecuteRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.signedTransaction || !body.requestId) {
    return NextResponse.json(
      { error: "signedTransaction and requestId are required." },
      { status: 400 }
    );
  }

  try {
    const res = await fetch(`${JUPITER_V2_BASE}/execute`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        accept: "application/json",
        "x-api-key": jupKey,
      },
      body: JSON.stringify({
        signedTransaction: body.signedTransaction,
        requestId: body.requestId,
        ...(body.lastValidBlockHeight !== undefined
          ? { lastValidBlockHeight: String(body.lastValidBlockHeight) }
          : {}),
      }),
      cache: "no-store",
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        {
          error:
            (data as { error?: string; message?: string }).error ||
            (data as { message?: string }).message ||
            `Jupiter execute error (${res.status})`,
        },
        { status: res.status }
      );
    }

    return NextResponse.json(data);
  } catch {
    return NextResponse.json(
      { error: "Failed to submit signed transaction to Jupiter." },
      { status: 502 }
    );
  }
}

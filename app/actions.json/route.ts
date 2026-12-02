import { NextResponse } from "next/server";
import { BLINK_CORS_HEADERS } from "@/lib/constants";

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: BLINK_CORS_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    {
      rules: [
        {
          pathPattern: "/pay*",
          apiPath: "/api/actions/pay*",
        },
        {
          pathPattern: "/api/actions/pay*",
          apiPath: "/api/actions/pay*",
        },
      ],
    },
    { headers: BLINK_CORS_HEADERS }
  );
}

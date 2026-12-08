export const SUPPORTED_CURRENCIES = [
  { code: "NGN", name: "Nigerian Naira", symbol: "₦" },
  { code: "PHP", name: "Philippine Peso", symbol: "₱" },
  { code: "EUR", name: "Euro", symbol: "€" },
  { code: "GBP", name: "British Pound", symbol: "£" },
  { code: "CAD", name: "Canadian Dollar", symbol: "C$" },
  { code: "AUD", name: "Australian Dollar", symbol: "A$" },
  { code: "MYR", name: "Malaysian Ringgit", symbol: "RM" },
  { code: "USD", name: "US Dollar", symbol: "$" },
] as const;

export type SupportedCurrencyCode = (typeof SUPPORTED_CURRENCIES)[number]["code"];

export const CURRENCY_MAP: Record<
  SupportedCurrencyCode,
  (typeof SUPPORTED_CURRENCIES)[number]
> = Object.fromEntries(
  SUPPORTED_CURRENCIES.map((c) => [c.code, c])
) as Record<SupportedCurrencyCode, (typeof SUPPORTED_CURRENCIES)[number]>;

export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDC_DECIMALS = 6;
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
export const JUP_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
export const THIN_LIQUIDITY_TEST_MINT =
  "JUPyiwrYJF3MLUTXZerAtvZr7A76bJKA2T7NAszzCTJJ";
export const DEMO_MERCHANT_ADDRESS =
  "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

export const COINGECKO_PRO_BASE = "https://pro-api.coingecko.com/api/v3";
export const JUPITER_V2_BASE = "https://api.jup.ag/swap/v2";

export const BLINK_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids, x-action-version, x-blockchain-ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.1.3",
  "X-Blockchain-Ids": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
};

export function isSupportedCurrency(code: string): code is SupportedCurrencyCode {
  return SUPPORTED_CURRENCIES.some((c) => c.code === code.toUpperCase());
}

export function formatFiat(amount: number, currency: SupportedCurrencyCode): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    const info = CURRENCY_MAP[currency];
    return `${info?.symbol ?? ""}${amount.toFixed(2)}`;
  }
}

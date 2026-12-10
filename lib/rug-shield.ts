import { Connection, PublicKey } from "@solana/web3.js";
import { cgFetch } from "./coingecko";
import { USDC_MINT, WSOL_MINT } from "./constants";

export type RugShieldVerdict = "GREEN" | "YELLOW" | "RED";

export interface RugShieldReport {
  address: string;
  verdict: RugShieldVerdict;
  headline: string;
  reasons: string[];
  metrics: {
    name: string;
    symbol: string;
    imageUrl: string | null;
    priceUsd: number | null;
    liquidityUsd: number;
    volume24hUsd: number;
    priceChange24h: number | null;
    marketCapUsd: number | null;
    top10HolderPct: number | null;
    top1HolderPct: number | null;
    holderCount: number | null;
    gtScore: number | null;
    gtVerified: boolean;
    poolCount: number;
    poolAgeDays: number | null;
    poolAgeLabel: string;
    mintAuthorityLocked: boolean | null;
    freezeAuthorityLocked: boolean | null;
    authoritySummary: string;
    poolDepthSummary: string;
  };
  attribution: "Data by CoinGecko API";
}

interface CgTokenInfoResponse {
  data?: {
    attributes?: {
      address?: string;
      name?: string;
      symbol?: string;
      decimals?: number;
      image_url?: string;
      image?: { small?: string; thumb?: string; large?: string };
      gt_score?: number;
      gt_verified?: boolean;
      holders?: {
        count?: number;
        distribution_percentage?: {
          top_10?: string;
        };
      };
    };
  };
}

interface CgTokenPoolsResponse {
  data?: Array<{
    attributes?: {
      name?: string;
      pool_created_at?: string;
      total_reserve_in_usd?: string;
      volume_usd?: { h24?: string };
      price_change_percentage?: { h24?: string };
    };
  }>;
}

interface CgTopHoldersResponse {
  data?: {
    attributes?: {
      holders?: Array<{
        rank?: number;
        address?: string;
        percentage?: string;
      }>;
    };
  };
}

interface CgTokenPriceResponse {
  data?: {
    attributes?: {
      token_prices?: Record<string, string>;
      market_cap_usd?: Record<string, string | null>;
      h24_volume_usd?: Record<string, string>;
      h24_price_change_percentage?: Record<string, string>;
      total_reserve_in_usd?: Record<string, string>;
    };
  };
}

function parseNum(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function formatUsdCompact(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function formatPoolAge(days: number | null): string {
  if (days === null) return "No active pool";
  if (days >= 730) return `${Math.floor(days / 365)}+ years`;
  if (days >= 365) return "1+ year";
  if (days >= 60) return `${Math.floor(days / 30)} months`;
  if (days >= 1) return `${days} day${days === 1 ? "" : "s"}`;
  return "< 1 day old";
}

export async function evaluateTokenRugShield(
  address: string
): Promise<RugShieldReport> {
  const [infoRes, poolsRes, holdersRes, priceRes] = await Promise.allSettled([
    cgFetch<CgTokenInfoResponse>(
      `/onchain/networks/solana/tokens/${address}/info`,
      30
    ),
    cgFetch<CgTokenPoolsResponse>(
      `/onchain/networks/solana/tokens/${address}/pools?page=1`,
      30
    ),
    cgFetch<CgTopHoldersResponse>(
      `/onchain/networks/solana/tokens/${address}/top_holders`,
      60
    ),
    cgFetch<CgTokenPriceResponse>(
      `/onchain/simple/networks/solana/token_price/${address}?include_market_cap=true&include_24hr_vol=true&include_24hr_price_change=true&include_total_reserve_in_usd=true&mcap_fdv_fallback=true`,
      20
    ),
  ]);

  const infoAttrs =
    infoRes.status === "fulfilled" ? infoRes.value?.data?.attributes : undefined;
  const pools =
    poolsRes.status === "fulfilled" ? poolsRes.value?.data ?? [] : [];
  const holders =
    holdersRes.status === "fulfilled"
      ? holdersRes.value?.data?.attributes?.holders ?? []
      : [];
  const priceAttrs =
    priceRes.status === "fulfilled"
      ? priceRes.value?.data?.attributes
      : undefined;

  // If all 4 CoinGecko requests failed with errors, propagate the first error
  if (
    infoRes.status === "rejected" &&
    poolsRes.status === "rejected" &&
    priceRes.status === "rejected"
  ) {
    throw infoRes.reason;
  }

  const priceUsd = parseNum(priceAttrs?.token_prices?.[address]);
  const marketCapUsd = parseNum(priceAttrs?.market_cap_usd?.[address]);
  const priceChange24h =
    parseNum(priceAttrs?.h24_price_change_percentage?.[address]) ??
    parseNum(pools[0]?.attributes?.price_change_percentage?.h24);

  const poolLiquiditySum = pools.reduce(
    (sum, p) => sum + (parseNum(p.attributes?.total_reserve_in_usd) ?? 0),
    0
  );
  const reserveFromPrice = parseNum(priceAttrs?.total_reserve_in_usd?.[address]);
  const liquidityUsd = Math.max(poolLiquiditySum, reserveFromPrice ?? 0);

  const poolVolSum = pools.reduce(
    (sum, p) => sum + (parseNum(p.attributes?.volume_usd?.h24) ?? 0),
    0
  );
  const volume24hUsd =
    parseNum(priceAttrs?.h24_volume_usd?.[address]) ?? poolVolSum;

  const top1HolderPct =
    holders.length > 0 ? parseNum(holders[0]?.percentage) : null;
  const top10FromHolders =
    holders.length > 0
      ? holders
          .slice(0, 10)
          .reduce((sum, h) => sum + (parseNum(h.percentage) ?? 0), 0)
      : null;
  const top10HolderPct =
    top10FromHolders ??
    parseNum(infoAttrs?.holders?.distribution_percentage?.top_10);

  const gtScore = infoAttrs?.gt_score ?? null;
  const gtVerified = Boolean(infoAttrs?.gt_verified);
  const holderCount = infoAttrs?.holders?.count ?? null;

  // Compute oldest pool age from CoinGecko Onchain pools
  let poolAgeDays: number | null = null;
  for (const p of pools) {
    const createdAt = p.attributes?.pool_created_at;
    if (!createdAt) continue;
    const ms = Date.parse(createdAt);
    if (!Number.isFinite(ms)) continue;
    const days = Math.max(0, Math.floor((Date.now() - ms) / 86_400_000));
    if (poolAgeDays === null || days > poolAgeDays) {
      poolAgeDays = days;
    }
  }
  const poolAgeLabel = formatPoolAge(poolAgeDays);

  // Check on-chain mint & freeze authority
  let mintAuthorityLocked: boolean | null = null;
  let freezeAuthorityLocked: boolean | null = null;
  let hasUnverifiedFreezeAuthority = false;

  if (address === USDC_MINT) {
    mintAuthorityLocked = false;
    freezeAuthorityLocked = false;
  } else if (address === WSOL_MINT) {
    mintAuthorityLocked = true;
    freezeAuthorityLocked = true;
  } else {
    try {
      const rpcUrl =
        process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim() ||
        "https://api.mainnet-beta.solana.com";
      const conn = new Connection(rpcUrl, "confirmed");
      const acct = await Promise.race([
        conn.getParsedAccountInfo(new PublicKey(address)),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
      ]);
      const parsed = acct?.value?.data;
      if (parsed && typeof parsed === "object" && "parsed" in parsed) {
        const info = (
          parsed.parsed as {
            info?: {
              mintAuthority?: string | null;
              freezeAuthority?: string | null;
            };
          }
        )?.info;
        mintAuthorityLocked = !info?.mintAuthority;
        freezeAuthorityLocked = !info?.freezeAuthority;
        if (!gtVerified && info?.freezeAuthority) {
          hasUnverifiedFreezeAuthority = true;
        }
      }
    } catch {
      // Ignore RPC check errors so CoinGecko verdict still returns
    }
  }

  let authoritySummary = "Authority status unavailable";
  if (address === USDC_MINT) {
    authoritySummary = "Verified native USDC";
  } else if (mintAuthorityLocked === true && freezeAuthorityLocked === true) {
    authoritySummary = "Mint & freeze locked";
  } else if (mintAuthorityLocked === false && freezeAuthorityLocked === false) {
    authoritySummary = "Mint & freeze authorities active";
  } else if (freezeAuthorityLocked === false) {
    authoritySummary = "Freeze authority active";
  } else if (mintAuthorityLocked === false) {
    authoritySummary = "Mint authority active";
  }

  const poolDepthSummary =
    pools.length === 0
      ? "No active pool ($0)"
      : liquidityUsd >= 250_000
        ? `${formatUsdCompact(liquidityUsd)} deep pool`
        : `${formatUsdCompact(liquidityUsd)} thin pool`;

  const isBlueChipVerified =
    gtVerified &&
    liquidityUsd >= 500_000 &&
    pools.length > 0 &&
    priceUsd !== null;

  const redReasons: string[] = [];
  const yellowReasons: string[] = [];
  const greenReasons: string[] = [];

  if (priceUsd === null || pools.length === 0) {
    redReasons.push(
      "Blocked: unindexed or no active trading pool found — high slippage risk for merchant settlement."
    );
  }

  if (hasUnverifiedFreezeAuthority) {
    redReasons.push(
      "Blocked: token creator still holds freeze authority over user wallets."
    );
  }

  if (liquidityUsd < 50_000) {
    redReasons.push(
      `Blocked: thin pool depth (${formatUsdCompact(liquidityUsd)} available) / high slippage risk for merchant settlement.`
    );
  } else if (liquidityUsd < 250_000) {
    yellowReasons.push(
      `Moderate market depth (${formatUsdCompact(liquidityUsd)} available) — large payments may incur extra conversion cost.`
    );
  } else {
    greenReasons.push(
      `Deep liquidity pool (${formatUsdCompact(liquidityUsd)} available, ${poolAgeLabel}) for low-slippage conversion.`
    );
  }

  if (!isBlueChipVerified && top1HolderPct !== null && top1HolderPct > 50) {
    redReasons.push(
      `One wallet holds ${top1HolderPct.toFixed(1)}% of all tokens, creating high concentration risk.`
    );
  } else if (
    !isBlueChipVerified &&
    top10HolderPct !== null &&
    top10HolderPct > 50 &&
    address !== USDC_MINT &&
    address !== WSOL_MINT
  ) {
    yellowReasons.push(
      `Top 10 wallets hold ${top10HolderPct.toFixed(1)}% of supply.`
    );
  } else if (isBlueChipVerified) {
    greenReasons.push(
      "Widely traded token with established exchange and treasury custody."
    );
  } else if (top10HolderPct !== null) {
    greenReasons.push(
      `Healthy ownership spread (top 10 wallets hold ${top10HolderPct.toFixed(1)}%).`
    );
  }

  if (priceChange24h !== null) {
    if (priceChange24h < -40 || priceChange24h > 200) {
      redReasons.push(
        `Extreme 24-hour price swing (${priceChange24h > 0 ? "+" : ""}${priceChange24h.toFixed(1)}%), making the payment value unstable.`
      );
    } else if (Math.abs(priceChange24h) > 15) {
      yellowReasons.push(
        `Elevated 24-hour price movement (${priceChange24h > 0 ? "+" : ""}${priceChange24h.toFixed(1)}%).`
      );
    } else {
      greenReasons.push(
        `Steady 24-hour price (${priceChange24h > 0 ? "+" : ""}${priceChange24h.toFixed(1)}%).`
      );
    }
  }

  if (!gtVerified && (gtScore === null || gtScore < 50)) {
    yellowReasons.push(
      "This token is not yet verified on CoinGecko — double-check you selected the right token."
    );
  } else if (gtVerified) {
    greenReasons.push("Verified token listing on CoinGecko.");
  }

  let verdict: RugShieldVerdict = "GREEN";
  let headline =
    address === USDC_MINT
      ? "Safe to pay: verified native USDC settlement"
      : mintAuthorityLocked && freezeAuthorityLocked
        ? "Safe to pay: deep liquidity pool, mint locked"
        : "Safe to pay: deep liquidity pool verified";
  let reasons = greenReasons;

  if (redReasons.length > 0) {
    verdict = "RED";
    headline = "Blocked: thin pool depth / high slippage risk for merchant settlement";
    reasons = [...redReasons, ...yellowReasons];
  } else if (yellowReasons.length > 0) {
    verdict = "YELLOW";
    headline = "Use caution — review pool depth before paying";
    reasons = [...yellowReasons, ...greenReasons];
  }

  return {
    address,
    verdict,
    headline,
    reasons,
    metrics: {
      name: infoAttrs?.name || "Unknown Token",
      symbol: infoAttrs?.symbol || "TOKEN",
      imageUrl:
        infoAttrs?.image?.small ||
        infoAttrs?.image?.thumb ||
        infoAttrs?.image_url ||
        null,
      priceUsd,
      liquidityUsd,
      volume24hUsd,
      priceChange24h,
      marketCapUsd,
      top10HolderPct,
      top1HolderPct,
      holderCount,
      gtScore,
      gtVerified,
      poolCount: pools.length,
      poolAgeDays,
      poolAgeLabel,
      mintAuthorityLocked,
      freezeAuthorityLocked,
      authoritySummary,
      poolDepthSummary,
    },
    attribution: "Data by CoinGecko API",
  };
}

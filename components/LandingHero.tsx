"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  formatFiat,
  type SupportedCurrencyCode,
  USDC_MINT,
  WSOL_MINT,
} from "@/lib/constants";
import type { RugShieldReport } from "@/lib/rug-shield";

interface RatesResponse {
  base: string;
  rates: Record<SupportedCurrencyCode, number>;
  lastUpdatedAt: number;
  attribution: string;
  error?: string;
}

interface SwapOrderQuote {
  router?: string;
  inAmount?: string;
  outAmount?: string;
  feeBps?: number;
  error?: string;
}

export function LandingHero() {
  const [rates, setRates] = useState<RatesResponse | null>(null);
  const [ratesErr, setRatesErr] = useState<string | null>(null);
  const [solShield, setSolShield] = useState<RugShieldReport | null>(null);
  const [swapQuote, setSwapQuote] = useState<SwapOrderQuote | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  async function fetchLiveDesk() {
    setLoading(true);
    const t0 = performance.now();
    try {
      const [ratesRes, shieldRes, orderRes] = await Promise.all([
        fetch("/api/rates"),
        fetch(`/api/token-check?address=${WSOL_MINT}`),
        fetch("/api/swap/order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            inputMint: WSOL_MINT,
            outputMint: USDC_MINT,
            amount: "1000000000", // 1 SOL in lamports
          }),
        }),
      ]);

      const elapsed = Math.round(performance.now() - t0);
      setLatencyMs(elapsed);

      const ratesJson = (await ratesRes.json()) as RatesResponse;
      if (ratesRes.ok && ratesJson.rates) {
        setRates(ratesJson);
        setRatesErr(null);
      } else {
        setRatesErr(ratesJson.error || `Rates HTTP ${ratesRes.status}`);
      }

      if (shieldRes.ok) {
        const shieldJson = (await shieldRes.json()) as RugShieldReport;
        if (shieldJson.verdict) setSolShield(shieldJson);
      }

      const orderJson = (await orderRes.json()) as SwapOrderQuote;
      if (orderRes.ok && orderJson.outAmount) {
        setSwapQuote(orderJson);
      } else {
        setSwapQuote({ error: orderJson.error || `HTTP ${orderRes.status}` });
      }
    } catch {
      setRatesErr("Unable to reach live settlement endpoints.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchLiveDesk();
    const id = setInterval(() => void fetchLiveDesk(), 30_000);
    return () => clearInterval(id);
  }, []);

  const solSpotUsd = solShield?.metrics.priceUsd ?? null;
  const jupOutUsdc = swapQuote?.outAmount
    ? Number(swapQuote.outAmount) / 1e6
    : null;
  const spreadBps =
    solSpotUsd && jupOutUsdc
      ? Math.round(((solSpotUsd - jupOutUsdc) / solSpotUsd) * 10_000)
      : null;

  const sampleNgnAmount = 250_000;
  const ngnRate = rates?.rates?.NGN ?? null;
  const sampleUsdc = ngnRate ? sampleNgnAmount / ngnRate : null;

  return (
    <div className="space-y-12">
      {/* Hero Section */}
      <section className="grid gap-8 lg:grid-cols-12 lg:items-center">
        <div className="space-y-6 lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#1A202C] bg-[#111622] px-3 py-1 font-mono text-[11px] font-medium tracking-wider text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] animate-pulse" />
            LIVE ON SOLANA · POWERED BY COINGECKO API
          </div>

          <h1 className="text-3xl font-semibold tracking-tight text-slate-100 sm:text-5xl sm:leading-[1.1]">
            Local-currency invoices settled automatically in verified USDC.
          </h1>

          <p className="max-w-xl text-sm leading-relaxed text-slate-400 sm:text-base">
            Quote invoices in NGN, EUR, GBP, PHP, CAD, or USD. Every incoming
            Solana payment passes live CoinGecko liquidity &amp; Rug Shield gates
            before atomic USDC settlement.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/app"
              className="inline-flex items-center gap-2 rounded-lg bg-[#10B981] px-5 py-2.5 text-sm font-semibold text-[#0B0E14] transition hover:bg-emerald-400"
            >
              Try Live Demo — No Wallet
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/proof"
              className="inline-flex items-center gap-2 rounded-lg border border-[#1A202C] bg-[#111622] px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-slate-700 hover:bg-[#161D2C]"
            >
              Verify Live Proof →
            </Link>
          </div>
        </div>

        {/* Hero Live Widget: Live Quote & Spread Ticker */}
        <div className="lg:col-span-5">
          <div className="rounded-xl border border-[#1A202C] bg-[#111622] p-5">
            <div className="flex items-center justify-between border-b border-[#1A202C] pb-3">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#10B981]" />
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Live Settlement Feed
                </span>
              </div>
              <button
                type="button"
                onClick={() => void fetchLiveDesk()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded border border-[#1A202C] bg-[#0B0E14] px-2 py-1 font-mono text-[11px] text-slate-400 transition hover:text-slate-200 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${loading ? "animate-spin" : ""}`}
                />
                {latencyMs !== null ? `${latencyMs}ms` : "LIVE"}
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {/* Pair 1: SOL / USDC Quote & Spread */}
              <div className="rounded-lg border border-[#1A202C] bg-[#0B0E14] p-3.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>SOL → USDC Execution Quote</span>
                  <span
                    className={`font-mono text-[11px] font-medium ${
                      solShield?.verdict === "GREEN"
                        ? "text-[#10B981]"
                        : solShield?.verdict === "YELLOW"
                          ? "text-[#F59E0B]"
                          : "text-slate-400"
                    }`}
                  >
                    {solShield ? `GATE: ${solShield.verdict}` : "CHECKING"}
                  </span>
                </div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="font-mono text-xl font-semibold tabular-nums text-slate-100">
                    {jupOutUsdc !== null
                      ? `${jupOutUsdc.toFixed(4)} USDC`
                      : solSpotUsd !== null
                        ? `$${solSpotUsd.toFixed(2)}`
                        : loading
                          ? "Fetching…"
                          : "Unavailable"}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-slate-400">
                    {spreadBps !== null
                      ? `Spread: ${spreadBps} bps`
                      : swapQuote?.feeBps !== undefined
                        ? `Fee: ${swapQuote.feeBps} bps`
                        : solShield
                          ? `Depth: $${(solShield.metrics.liquidityUsd / 1e6).toFixed(1)}M`
                          : "—"}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-[#1A202C] pt-2 font-mono text-[11px] tabular-nums text-slate-500">
                  <span>
                    CG Spot:{" "}
                    {solSpotUsd !== null ? `$${solSpotUsd.toFixed(2)}` : "—"}
                  </span>
                  <span>
                    {swapQuote?.router
                      ? `Router: ${swapQuote.router}`
                      : swapQuote?.error
                        ? "Spot verified via CoinGecko"
                        : "Jupiter V2"}
                  </span>
                </div>
              </div>

              {/* Live Fiat -> USDC Rates Grid */}
              <div className="grid grid-cols-2 gap-2.5">
                {(["NGN", "EUR", "GBP", "PHP"] as const).map((code) => {
                  const val = rates?.rates?.[code];
                  return (
                    <div
                      key={code}
                      className="rounded-lg border border-[#1A202C] bg-[#0B0E14] px-3 py-2.5"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-mono font-semibold text-slate-300">
                          USDC/{code}
                        </span>
                        <span className="text-[#10B981]">LIVE</span>
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
                        {val ? formatFiat(val, code) : loading ? "…" : "—"}
                      </div>
                    </div>
                  );
                })}
              </div>

              {ratesErr && (
                <p className="rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 font-mono text-xs text-[#F59E0B]">
                  {ratesErr}
                </p>
              )}

              <div className="flex items-center justify-between pt-1 font-mono text-[11px] text-slate-500">
                <span>Data by CoinGecko API</span>
                <span className="tabular-nums">
                  {rates?.lastUpdatedAt
                    ? `Updated ${new Date(rates.lastUpdatedAt * 1000).toLocaleTimeString()}`
                    : "Syncing…"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Compact 3-Step Walkthrough (01 -> 03) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#1A202C] pb-3">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-400">
            Automated Settlement Pipeline (01 → 03)
          </h2>
          <span className="font-mono text-[11px] text-slate-500">
            Live state cards
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {/* 01: Live Quote */}
          <div className="flex flex-col justify-between rounded-xl border border-[#1A202C] bg-[#111622] p-5">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-slate-500">
                  01
                </span>
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#10B981]">
                  LIVE QUOTE
                </span>
              </div>
              <h3 className="mt-3 text-base font-semibold text-slate-100">
                Local-Currency Pricing
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Merchants invoice in everyday fiat. CoinGecko Pro rates lock the
                exact USDC settlement target.
              </p>
            </div>
            <div className="mt-4 rounded-lg border border-[#1A202C] bg-[#0B0E14] p-3 font-mono text-xs tabular-nums">
              <div className="flex justify-between text-slate-400">
                <span>Invoice</span>
                <span className="text-slate-100">
                  {formatFiat(sampleNgnAmount, "NGN")}
                </span>
              </div>
              <div className="mt-1.5 flex justify-between text-slate-400">
                <span>Target</span>
                <span className="font-semibold text-[#10B981]">
                  {sampleUsdc !== null
                    ? `${sampleUsdc.toFixed(2)} USDC`
                    : "Fetching…"}
                </span>
              </div>
            </div>
          </div>

          {/* 02: Slippage & Rug Gate */}
          <div className="flex flex-col justify-between rounded-xl border border-[#1A202C] bg-[#111622] p-5">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-slate-500">
                  02
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#F59E0B]">
                  <AlertTriangle className="h-2.5 w-2.5" />
                  SLIPPAGE &amp; RUG GATE
                </span>
              </div>
              <h3 className="mt-3 text-base font-semibold text-slate-100">
                Pre-Execution Risk Gate
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Before signing, Rug Shield inspects pool depth, freeze
                authority, and holder concentration.
              </p>
            </div>
            <div className="mt-4 rounded-lg border border-[#1A202C] bg-[#0B0E14] p-3 font-mono text-xs tabular-nums">
              <div className="flex justify-between text-slate-400">
                <span>SOL Pool Depth</span>
                <span className="text-slate-100">
                  {solShield
                    ? `$${(solShield.metrics.liquidityUsd / 1e6).toFixed(2)}M`
                    : "Checking…"}
                </span>
              </div>
              <div className="mt-1.5 flex justify-between text-slate-400">
                <span>Gate Verdict</span>
                <span
                  className={
                    solShield?.verdict === "GREEN"
                      ? "font-semibold text-[#10B981]"
                      : "font-semibold text-[#F59E0B]"
                  }
                >
                  {solShield ? solShield.verdict : "PENDING"}
                </span>
              </div>
            </div>
          </div>

          {/* 03: Verified Settlement */}
          <div className="flex flex-col justify-between rounded-xl border border-[#1A202C] bg-[#111622] p-5">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-slate-500">
                  03
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-[#10B981]">
                  <CheckCircle2 className="h-2.5 w-2.5" />
                  VERIFIED SETTLEMENT
                </span>
              </div>
              <h3 className="mt-3 text-base font-semibold text-slate-100">
                Atomic USDC Delivery
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Jupiter V2 routes any cleared SPL token directly to the
                merchant&apos;s USDC ATA in one transaction.
              </p>
            </div>
            <div className="mt-4 rounded-lg border border-[#1A202C] bg-[#0B0E14] p-3 font-mono text-xs">
              <div className="flex items-center justify-between text-slate-400">
                <span>Output Asset</span>
                <span className="inline-flex items-center gap-1 text-[#10B981]">
                  <Lock className="h-3 w-3" />
                  USDC (SPL)
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-slate-400">
                <span>Checkout Modes</span>
                <span className="inline-flex items-center gap-1 text-slate-200">
                  <ShieldCheck className="h-3 w-3 text-[#10B981]" />
                  Web · QR · Blink
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

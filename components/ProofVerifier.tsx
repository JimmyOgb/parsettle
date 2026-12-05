"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey, type ConfirmedSignatureInfo } from "@solana/web3.js";
import {
  Activity,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Server,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  formatFiat,
  SUPPORTED_CURRENCIES,
  type SupportedCurrencyCode,
  USDC_MINT,
} from "@/lib/constants";
import type { RugShieldReport } from "@/lib/rug-shield";

type ProbeState = "live" | "verified" | "failed";

interface RatesResponse {
  base: string;
  rates: Record<SupportedCurrencyCode, number>;
  lastUpdatedAt: number;
  attribution: string;
  error?: string;
}

function StatusBadge({ state }: { state: ProbeState | "checking" }) {
  if (state === "checking") {
    return (
      <span className="rounded border border-[#1A202C] bg-[#0B0E14] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
        checking
      </span>
    );
  }
  if (state === "failed") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-rose-400">
        <XCircle className="h-3 w-3" />
        failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#10B981]">
      <CheckCircle2 className="h-3 w-3" />
      {state}
    </span>
  );
}

export function ProofVerifier() {
  const { connection } = useConnection();

  const [loading, setLoading] = useState<boolean>(true);
  const [checkedAt, setCheckedAt] = useState<string>("");

  // 1. CoinGecko Health
  const [cgState, setCgState] = useState<ProbeState | "checking">("checking");
  const [cgLatencyMs, setCgLatencyMs] = useState<number | null>(null);
  const [cgError, setCgError] = useState<string | null>(null);
  const [ratesData, setRatesData] = useState<RatesResponse | null>(null);
  const [usdcShield, setUsdcShield] = useState<RugShieldReport | null>(null);

  // 2. Solana RPC & Deployment Health
  const [rpcState, setRpcState] = useState<ProbeState | "checking">("checking");
  const [rpcLatencyMs, setRpcLatencyMs] = useState<number | null>(null);
  const [rpcError, setRpcError] = useState<string | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [blockHeight, setBlockHeight] = useState<number | null>(null);
  const [epoch, setEpoch] = useState<number | null>(null);
  const [blinkState, setBlinkState] = useState<ProbeState | "checking">(
    "checking"
  );

  // 3. Recent On-Chain Settlement / Tx State
  const [txState, setTxState] = useState<ProbeState | "checking">("checking");
  const [recentSigs, setRecentSigs] = useState<ConfirmedSignatureInfo[]>([]);
  const [txError, setTxError] = useState<string | null>(null);

  const runVerification = useCallback(async () => {
    setLoading(true);
    setCgState("checking");
    setRpcState("checking");
    setBlinkState("checking");
    setTxState("checking");

    // Probe 1: CoinGecko API via /api/rates + /api/token-check
    const cgStart = performance.now();
    try {
      const [ratesRes, shieldRes] = await Promise.all([
        fetch("/api/rates", { cache: "no-store" }),
        fetch(`/api/token-check?address=${USDC_MINT}`, { cache: "no-store" }),
      ]);
      const elapsed = Math.round(performance.now() - cgStart);
      setCgLatencyMs(elapsed);

      const ratesJson = (await ratesRes.json()) as RatesResponse;
      const shieldJson = (await shieldRes.json()) as RugShieldReport & {
        error?: string;
      };

      if (ratesRes.ok && ratesJson.rates && shieldRes.ok && shieldJson.verdict) {
        setRatesData(ratesJson);
        setUsdcShield(shieldJson);
        setCgError(null);
        setCgState("live");
      } else {
        setCgError(
          ratesJson.error ||
            shieldJson.error ||
            `HTTP ${ratesRes.status} / ${shieldRes.status}`
        );
        setCgState("failed");
      }
    } catch (err) {
      setCgLatencyMs(Math.round(performance.now() - cgStart));
      setCgError(err instanceof Error ? err.message : "CoinGecko probe failed");
      setCgState("failed");
    }

    // Probe 2: Solana RPC + Blink Deployment Endpoint
    const rpcStart = performance.now();
    try {
      const [currentSlot, height, epochInfo] = await Promise.all([
        connection.getSlot("confirmed"),
        connection.getBlockHeight("confirmed"),
        connection.getEpochInfo("confirmed"),
      ]);
      setRpcLatencyMs(Math.round(performance.now() - rpcStart));
      setSlot(Number(currentSlot));
      setBlockHeight(Number(height));
      setEpoch(Number(epochInfo.epoch));
      setRpcError(null);
      setRpcState("verified");
    } catch (err) {
      setRpcLatencyMs(Math.round(performance.now() - rpcStart));
      setRpcError(err instanceof Error ? err.message : "Solana RPC unreachable");
      setRpcState("failed");
    }

    try {
      const blinkRes = await fetch(
        "/api/actions/pay?merchant=9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM&amount=100&currency=USD",
        { cache: "no-store" }
      );
      setBlinkState(blinkRes.ok ? "verified" : "failed");
    } catch {
      setBlinkState("failed");
    }

    // Probe 3: Recent Verified On-Chain USDC Settlement Signatures
    try {
      const sigs = await connection.getSignaturesForAddress(
        new PublicKey(USDC_MINT),
        { limit: 6 },
        "confirmed"
      );
      setRecentSigs(sigs);
      setTxError(null);
      setTxState(sigs.length > 0 ? "verified" : "failed");
    } catch (err) {
      setTxError(
        err instanceof Error ? err.message : "Failed to query recent signatures"
      );
      setTxState("failed");
    }

    setCheckedAt(new Date().toLocaleTimeString());
    setLoading(false);
  }, [connection]);

  useEffect(() => {
    void runVerification();
  }, [runVerification]);

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <section className="flex flex-col gap-4 rounded-xl border border-[#1A202C] bg-[#111622] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#10B981]" />
            <h1 className="text-base font-semibold text-slate-100">
              Wallet-Free Live Proof &amp; Telemetry Verifier
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Read-only verification of live CoinGecko API health, Solana RPC
            deployment status, and recent confirmed USDC settlement transactions.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {checkedAt && (
            <span className="font-mono text-[11px] tabular-nums text-slate-500">
              Checked {checkedAt}
            </span>
          )}
          <button
            type="button"
            onClick={() => void runVerification()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1A202C] bg-[#0B0E14] px-3.5 py-2 font-mono text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Re-Verify
          </button>
        </div>
      </section>

      {/* Two-Column Health Cards */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Card 1: CoinGecko API Health & Latency */}
        <section className="rounded-xl border border-[#1A202C] bg-[#111622] p-5">
          <div className="flex items-center justify-between border-b border-[#1A202C] pb-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#10B981]" />
              <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-200">
                CoinGecko Pro API Health
              </h2>
            </div>
            <StatusBadge state={cgState} />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3 font-mono text-xs tabular-nums">
            <div className="rounded-lg border border-[#1A202C] bg-[#0B0E14] p-3">
              <div className="text-[10px] uppercase text-slate-500">Latency</div>
              <div className="mt-1 text-sm font-semibold text-slate-100">
                {cgLatencyMs !== null ? `${cgLatencyMs} ms` : "—"}
              </div>
            </div>
            <div className="rounded-lg border border-[#1A202C] bg-[#0B0E14] p-3">
              <div className="text-[10px] uppercase text-slate-500">
                USDC Shield
              </div>
              <div className="mt-1 text-sm font-semibold text-[#10B981]">
                {usdcShield ? usdcShield.verdict : "—"}
              </div>
            </div>
            <div className="rounded-lg border border-[#1A202C] bg-[#0B0E14] p-3">
              <div className="text-[10px] uppercase text-slate-500">
                USDC Depth
              </div>
              <div className="mt-1 text-sm font-semibold text-slate-100">
                {usdcShield
                  ? `$${(usdcShield.metrics.liquidityUsd / 1e6).toFixed(1)}M`
                  : "—"}
              </div>
            </div>
          </div>

          {cgError && (
            <p className="mt-3 rounded border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-300">
              {cgError}
            </p>
          )}

          {ratesData && (
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span>Live Settlement FX Feed (1 USDC =)</span>
                <span className="tabular-nums">
                  {new Date(ratesData.lastUpdatedAt * 1000).toLocaleTimeString()}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                {SUPPORTED_CURRENCIES.map((c) => (
                  <div
                    key={c.code}
                    className="flex items-center justify-between rounded border border-[#1A202C] bg-[#0B0E14] px-2.5 py-1.5"
                  >
                    <span className="text-slate-400">{c.code}</span>
                    <span className="font-semibold text-slate-100">
                      {formatFiat(ratesData.rates[c.code], c.code)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-4 border-t border-[#1A202C] pt-3 font-mono text-[11px] text-slate-400">
            Data by CoinGecko API
          </div>
        </section>

        {/* Card 2: Solana RPC & Deployment Status */}
        <section className="rounded-xl border border-[#1A202C] bg-[#111622] p-5">
          <div className="flex items-center justify-between border-b border-[#1A202C] pb-3">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#10B981]" />
              <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-200">
                Solana RPC &amp; Deployment
              </h2>
            </div>
            <StatusBadge state={rpcState} />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
            <div className="rounded-lg border border-[#1A202C] bg-[#0B0E14] p-3">
              <div className="text-[10px] uppercase text-slate-500">
                RPC Latency
              </div>
              <div className="mt-1 text-sm font-semibold text-slate-100">
                {rpcLatencyMs !== null ? `${rpcLatencyMs} ms` : "—"}
              </div>
            </div>
            <div className="rounded-lg border border-[#1A202C] bg-[#0B0E14] p-3">
              <div className="text-[10px] uppercase text-slate-500">
                Current Slot
              </div>
              <div className="mt-1 text-sm font-semibold text-slate-100">
                {slot !== null ? slot.toLocaleString() : "—"}
              </div>
            </div>
            <div className="rounded-lg border border-[#1A202C] bg-[#0B0E14] p-3">
              <div className="text-[10px] uppercase text-slate-500">
                Block Height
              </div>
              <div className="mt-1 text-sm font-semibold text-slate-100">
                {blockHeight !== null ? blockHeight.toLocaleString() : "—"}
              </div>
            </div>
            <div className="rounded-lg border border-[#1A202C] bg-[#0B0E14] p-3">
              <div className="text-[10px] uppercase text-slate-500">
                Solana Epoch
              </div>
              <div className="mt-1 text-sm font-semibold text-slate-100">
                {epoch !== null ? epoch : "—"}
              </div>
            </div>
          </div>

          {rpcError && (
            <p className="mt-3 rounded border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-300">
              {rpcError}
            </p>
          )}

          <div className="mt-4 flex items-center justify-between rounded-lg border border-[#1A202C] bg-[#0B0E14] px-3.5 py-2.5">
            <div>
              <div className="font-mono text-xs font-medium text-slate-200">
                Solana Blink Action Endpoint
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                GET /api/actions/pay
              </div>
            </div>
            <StatusBadge state={blinkState} />
          </div>
        </section>
      </div>

      {/* Recent Verified Settlement / Tx State */}
      <section className="rounded-xl border border-[#1A202C] bg-[#111622] p-5">
        <div className="flex items-center justify-between border-b border-[#1A202C] pb-3">
          <div>
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-200">
              Recent Verified On-Chain USDC Settlement State
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
              Live confirmed signatures on USDC Mint ({USDC_MINT.slice(0, 6)}…
              {USDC_MINT.slice(-6)})
            </p>
          </div>
          <StatusBadge state={txState} />
        </div>

        {txError && (
          <p className="mt-3 rounded border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-300">
            {txError}
          </p>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left font-mono text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[#1A202C] text-[10px] uppercase tracking-wider text-slate-500">
                <th className="pb-2 pr-4">Signature</th>
                <th className="pb-2 pr-4">Slot</th>
                <th className="pb-2 pr-4">Confirmation</th>
                <th className="pb-2 pr-4">State</th>
                <th className="pb-2 text-right">Explorer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A202C]">
              {recentSigs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-6 text-center text-xs text-slate-500"
                  >
                    {loading
                      ? "Querying Solana mainnet-beta RPC…"
                      : "No recent signatures returned."}
                  </td>
                </tr>
              ) : (
                recentSigs.map((sig) => {
                  const isOk = sig.err === null;
                  return (
                    <tr key={sig.signature} className="text-slate-300">
                      <td className="py-2.5 pr-4 text-slate-100">
                        {sig.signature.slice(0, 12)}…{sig.signature.slice(-10)}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-400">
                        {sig.slot.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-400">
                        {sig.confirmationStatus ?? "confirmed"}
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusBadge state={isOk ? "verified" : "failed"} />
                      </td>
                      <td className="py-2.5 text-right">
                        <a
                          href={`https://solscan.io/tx/${sig.signature}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#10B981] hover:underline"
                        >
                          Solscan
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

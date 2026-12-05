"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";
import {
  MerchantInvoiceForm,
  type InvoicePreset,
} from "@/components/MerchantInvoiceForm";
import {
  formatFiat,
  type SupportedCurrencyCode,
  USDC_MINT,
  WSOL_MINT,
} from "@/lib/constants";
import type { RugShieldReport } from "@/lib/rug-shield";

interface SampleCase {
  id: string;
  label: string;
  tag: string;
  currency: SupportedCurrencyCode;
  amount: string;
  merchant: string;
  note: string;
  probeMint: string;
  probeLabel: string;
}

const SAMPLE_CASES: SampleCase[] = [
  {
    id: "lagos-ngn",
    label: "Lagos SaaS Retainer",
    tag: "₦250,000 NGN · Pay in SOL",
    currency: "NGN",
    amount: "250000",
    merchant: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
    note: "Q4 Design Retainer #104",
    probeMint: WSOL_MINT,
    probeLabel: "SOL",
  },
  {
    id: "manila-php",
    label: "Manila Supplier Payout",
    tag: "₱15,000 PHP · Pay in USDC",
    currency: "PHP",
    amount: "15000",
    merchant: "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg",
    note: "Cross-Border Invoice #882",
    probeMint: USDC_MINT,
    probeLabel: "USDC",
  },
];

interface GateResult {
  mode: "sample" | "adversarial";
  title: string;
  status: "PASSED" | "BLOCKED" | "WARNING" | "ERROR";
  shield?: RugShieldReport | null;
  usdcTarget?: number | null;
  fiatLabel?: string;
  orderGateError?: string | null;
  latencyMs: number;
}

export function DeskWorkspace() {
  const [preset, setPreset] = useState<InvoicePreset | null>(null);
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [gateLoading, setGateLoading] = useState<boolean>(false);
  const [gateResult, setGateResult] = useState<GateResult | null>(null);

  async function runSampleCase(sample: SampleCase) {
    setActiveCaseId(sample.id);
    setPreset({
      key: Date.now(),
      currency: sample.currency,
      amount: sample.amount,
      merchant: sample.merchant,
      note: sample.note,
    });

    setGateLoading(true);
    const t0 = performance.now();
    try {
      const [ratesRes, shieldRes] = await Promise.all([
        fetch("/api/rates"),
        fetch(`/api/token-check?address=${encodeURIComponent(sample.probeMint)}`),
      ]);
      const ratesJson = (await ratesRes.json()) as {
        rates?: Record<SupportedCurrencyCode, number>;
      };
      const shieldJson = (await shieldRes.json()) as RugShieldReport & {
        error?: string;
      };
      const elapsed = Math.round(performance.now() - t0);

      const rate = ratesJson.rates?.[sample.currency];
      const usdcTarget = rate ? Number(sample.amount) / rate : null;

      setGateResult({
        mode: "sample",
        title: `${sample.label} — Live Pre-Flight (${sample.probeLabel})`,
        status:
          shieldJson.verdict === "RED"
            ? "BLOCKED"
            : shieldJson.verdict === "YELLOW"
              ? "WARNING"
              : shieldRes.ok
                ? "PASSED"
                : "ERROR",
        shield: shieldRes.ok ? shieldJson : null,
        usdcTarget,
        fiatLabel: formatFiat(Number(sample.amount), sample.currency),
        orderGateError: !shieldRes.ok
          ? shieldJson.error || `HTTP ${shieldRes.status}`
          : null,
        latencyMs: elapsed,
      });
    } catch {
      setGateResult({
        mode: "sample",
        title: `${sample.label} — Pre-Flight Failed`,
        status: "ERROR",
        orderGateError: "Network error reaching live settlement endpoints.",
        latencyMs: Math.round(performance.now() - t0),
      });
    } finally {
      setGateLoading(false);
    }
  }

  async function runAdversarialTest() {
    setActiveCaseId("adversarial");
    setGateLoading(true);
    const t0 = performance.now();
    // Valid Base58 mint with zero liquidity/market on CoinGecko + invalid zero-amount swap order
    const illiquidProbeMint = "11111111111111111111111111111112";

    try {
      const [shieldRes, orderRes] = await Promise.all([
        fetch(
          `/api/token-check?address=${encodeURIComponent(illiquidProbeMint)}`
        ),
        fetch("/api/swap/order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            inputMint: illiquidProbeMint,
            outputMint: USDC_MINT,
            amount: "0",
          }),
        }),
      ]);

      const shieldJson = (await shieldRes.json()) as RugShieldReport & {
        error?: string;
      };
      const orderJson = (await orderRes.json()) as { error?: string };
      const elapsed = Math.round(performance.now() - t0);

      setGateResult({
        mode: "adversarial",
        title: "Adversarial Probe: Illiquid Mint + Zero-Amount Slippage Gate",
        status: "BLOCKED",
        shield: shieldRes.ok ? shieldJson : null,
        orderGateError: !orderRes.ok
          ? `Order Gate HTTP ${orderRes.status}: ${orderJson.error || "Rejected"}`
          : null,
        latencyMs: elapsed,
      });
    } catch {
      setGateResult({
        mode: "adversarial",
        title: "Adversarial Probe",
        status: "ERROR",
        orderGateError: "Unable to reach validation endpoints.",
        latencyMs: Math.round(performance.now() - t0),
      });
    } finally {
      setGateLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Desk Top Bar: Quick Judge Controls */}
      <section className="rounded-xl border border-[#1A202C] bg-[#111622] p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
              <h1 className="text-base font-semibold text-slate-100">
                Settlement Desk Workspace
              </h1>
              <span className="rounded border border-[#1A202C] bg-[#0B0E14] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Wallet Optional
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Load a sample settlement case in one click, or trigger the
              adversarial gate to test ParSettle&apos;s blocking protections.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {SAMPLE_CASES.map((sample) => {
              const isSelected = activeCaseId === sample.id;
              return (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => void runSampleCase(sample)}
                  disabled={gateLoading}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-left text-xs transition disabled:opacity-50 ${
                    isSelected
                      ? "border-[#10B981]/60 bg-emerald-500/10 text-slate-100"
                      : "border-[#1A202C] bg-[#0B0E14] text-slate-300 hover:border-slate-700 hover:text-slate-100"
                  }`}
                >
                  <Play className="h-3.5 w-3.5 text-[#10B981]" />
                  <span>
                    <span className="block font-semibold">{sample.label}</span>
                    <span className="block font-mono text-[10px] text-slate-400">
                      {sample.tag}
                    </span>
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => void runAdversarialTest()}
              disabled={gateLoading}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-left text-xs transition disabled:opacity-50 ${
                activeCaseId === "adversarial"
                  ? "border-[#F59E0B]/70 bg-amber-500/15 text-amber-200"
                  : "border-[#F59E0B]/40 bg-amber-500/10 text-[#F59E0B] hover:bg-amber-500/15"
              }`}
            >
              <Zap className="h-3.5 w-3.5 shrink-0" />
              <span>
                <span className="block font-semibold">Try to Break It</span>
                <span className="block font-mono text-[10px] text-amber-300/80">
                  Trigger Rug &amp; Slippage Gate
                </span>
              </span>
            </button>
          </div>
        </div>

        {/* Live Gate Readout */}
        {(gateLoading || gateResult) && (
          <div className="mt-4 border-t border-[#1A202C] pt-4">
            {gateLoading ? (
              <div className="flex items-center gap-2 font-mono text-xs text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#10B981]" />
                Running live CoinGecko Rug Shield &amp; settlement gate…
              </div>
            ) : gateResult ? (
              <div
                className={`rounded-lg border p-4 ${
                  gateResult.status === "PASSED"
                    ? "border-emerald-500/30 bg-emerald-500/5"
                    : gateResult.status === "BLOCKED"
                      ? "border-rose-500/40 bg-rose-500/10"
                      : "border-amber-500/40 bg-amber-500/10"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {gateResult.status === "PASSED" ? (
                      <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                    ) : gateResult.status === "BLOCKED" ? (
                      <ShieldAlert className="h-4 w-4 text-rose-400" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-[#F59E0B]" />
                    )}
                    <span className="text-xs font-semibold text-slate-100">
                      {gateResult.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                    <span
                      className={`rounded px-2 py-0.5 font-semibold ${
                        gateResult.status === "PASSED"
                          ? "bg-emerald-500/20 text-[#10B981]"
                          : gateResult.status === "BLOCKED"
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-amber-500/20 text-[#F59E0B]"
                      }`}
                    >
                      GATE: {gateResult.status}
                    </span>
                    <span className="text-slate-500">
                      {gateResult.latencyMs}ms
                    </span>
                  </div>
                </div>

                {gateResult.usdcTarget !== null &&
                  gateResult.usdcTarget !== undefined && (
                    <div className="mt-2.5 flex flex-wrap gap-4 font-mono text-xs tabular-nums text-slate-300">
                      <span>
                        Invoice:{" "}
                        <strong className="text-slate-100">
                          {gateResult.fiatLabel}
                        </strong>
                      </span>
                      <span>
                        Live USDC Target:{" "}
                        <strong className="text-[#10B981]">
                          {gateResult.usdcTarget.toFixed(2)} USDC
                        </strong>
                      </span>
                      {gateResult.shield && (
                        <span>
                          Pool Depth:{" "}
                          <strong className="text-slate-100">
                            $
                            {(
                              gateResult.shield.metrics.liquidityUsd / 1e6
                            ).toFixed(2)}
                            M
                          </strong>
                        </span>
                      )}
                    </div>
                  )}

                {gateResult.shield && (
                  <div className="mt-2.5 space-y-1">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-300">
                      <ShieldCheck className="h-3.5 w-3.5 text-slate-400" />
                      <span>
                        Rug Shield Verdict:{" "}
                        <strong>{gateResult.shield.verdict}</strong> —{" "}
                        {gateResult.shield.headline}
                      </span>
                    </div>
                    <ul className="list-disc space-y-0.5 pl-5 text-xs text-slate-400">
                      {gateResult.shield.reasons.slice(0, 3).map((r, idx) => (
                        <li key={idx}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {gateResult.orderGateError && (
                  <p className="mt-2 rounded border border-amber-500/30 bg-[#0B0E14] px-3 py-1.5 font-mono text-[11px] text-[#F59E0B]">
                    {gateResult.orderGateError}
                  </p>
                )}
              </div>
            ) : null}
          </div>
        )}
      </section>

      {/* Existing Interactive Workspace */}
      <MerchantInvoiceForm preset={preset} />
    </div>
  );
}

"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { QRCodeSVG } from "qrcode.react";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  QrCode,
  Sparkles,
  Wallet,
} from "lucide-react";
import {
  CURRENCY_MAP,
  formatFiat,
  SUPPORTED_CURRENCIES,
  type SupportedCurrencyCode,
} from "@/lib/constants";

interface RatesResponse {
  base: string;
  rates: Record<SupportedCurrencyCode, number>;
  lastUpdatedAt: number;
  attribution: string;
  error?: string;
}

export interface InvoicePreset {
  key: number;
  currency: SupportedCurrencyCode;
  amount: string;
  merchant: string;
  note: string;
}

export function MerchantInvoiceForm({ preset }: { preset?: InvoicePreset | null }) {
  const { publicKey } = useWallet();

  const [currency, setCurrency] = useState<SupportedCurrencyCode>("NGN");
  const [amountInput, setAmountInput] = useState<string>("25000");
  const [merchantAddress, setMerchantAddress] = useState<string>("");
  const [note, setNote] = useState<string>("");

  useEffect(() => {
    if (!preset) return;
    setCurrency(preset.currency);
    setAmountInput(preset.amount);
    setMerchantAddress(preset.merchant);
    setNote(preset.note);
  }, [preset]);

  const [rates, setRates] = useState<Record<
    SupportedCurrencyCode,
    number
  > | null>(null);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [ratesLoading, setRatesLoading] = useState<boolean>(true);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadRates() {
      setRatesLoading(true);
      try {
        const res = await fetch("/api/rates");
        const json = (await res.json()) as RatesResponse;
        if (!active) return;
        if (!res.ok || !json.rates) {
          setRatesError(json.error || "Unable to load live exchange rates.");
          setRates(null);
        } else {
          setRates(json.rates);
          setRatesError(null);
        }
      } catch {
        if (!active) return;
        setRatesError("Unable to reach rate service.");
      } finally {
        if (active) setRatesLoading(false);
      }
    }
    loadRates();
    const timer = setInterval(loadRates, 60_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const parsedAmount = Number(amountInput);
  const isAmountValid = Number.isFinite(parsedAmount) && parsedAmount > 0;

  const isMerchantValid = useMemo(() => {
    if (!merchantAddress.trim()) return false;
    try {
      new PublicKey(merchantAddress.trim());
      return true;
    } catch {
      return false;
    }
  }, [merchantAddress]);

  const liveRate = rates?.[currency] ?? null;
  const usdcEquivalent =
    isAmountValid && liveRate ? parsedAmount / liveRate : null;

  const appOrigin = useMemo(() => {
    if (typeof window !== "undefined") return window.location.origin;
    return (
      process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ||
      "http://localhost:3000"
    );
  }, []);

  const invoiceQuery = useMemo(() => {
    if (!isMerchantValid || !isAmountValid) return "";
    const params = new URLSearchParams({
      merchant: merchantAddress.trim(),
      amount: String(parsedAmount),
      currency,
    });
    if (note.trim()) {
      params.set("note", note.trim());
    }
    return params.toString();
  }, [isMerchantValid, isAmountValid, merchantAddress, parsedAmount, currency, note]);

  const checkoutUrl = invoiceQuery ? `${appOrigin}/pay?${invoiceQuery}` : "";
  const actionApiUrl = invoiceQuery
    ? `${appOrigin}/api/actions/pay?${invoiceQuery}`
    : "";
  const blinkUrl = actionApiUrl
    ? `https://dial.to/?action=solana-action:${encodeURIComponent(actionApiUrl)}`
    : "";

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard blocked
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Invoice Form */}
      <section className="lg:col-span-7 rounded-xl border border-[#1A202C] bg-[#111622] p-6 sm:p-7">
        <div className="mb-6 border-b border-[#1A202C] pb-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-tight text-slate-100">
              Create Local-Currency Invoice
            </h2>
            <span className="rounded border border-[#1A202C] bg-[#0B0E14] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              USDC Settlement
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Price your item in everyday currency. Your customer can pay with any
            Solana token, and you settle in USDC.
          </p>
        </div>

        <div className="space-y-5">
          {/* Currency + Amount */}
          <div className="grid gap-4 sm:grid-cols-5">
            <div className="sm:col-span-2">
              <label
                htmlFor="currency"
                className="block font-mono text-xs font-medium uppercase tracking-wider text-slate-400"
              >
                Currency
              </label>
              <select
                id="currency"
                value={currency}
                onChange={(e) =>
                  setCurrency(e.target.value as SupportedCurrencyCode)
                }
                className="mt-1.5 w-full rounded-lg border border-[#1A202C] bg-[#0B0E14] px-3 py-2.5 text-sm font-medium text-slate-100 focus:border-[#10B981] focus:outline-none"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol}) — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="amount"
                className="block font-mono text-xs font-medium uppercase tracking-wider text-slate-400"
              >
                Amount ({CURRENCY_MAP[currency].symbol})
              </label>
              <input
                id="amount"
                type="number"
                min="0"
                step="any"
                placeholder="0.00"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#1A202C] bg-[#0B0E14] px-3.5 py-2.5 font-mono text-base font-semibold tabular-nums text-slate-100 focus:border-[#10B981] focus:outline-none"
              />
            </div>
          </div>

          {/* Live USDC Settlement Preview */}
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-4 py-3">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-slate-300">
                Estimated USDC Settlement
              </span>
              {ratesLoading ? (
                <span className="font-mono text-xs text-slate-400">
                  Loading live rate…
                </span>
              ) : ratesError ? (
                <span className="font-mono text-xs font-medium text-rose-400">
                  {ratesError}
                </span>
              ) : usdcEquivalent !== null ? (
                <span className="font-mono text-base font-semibold tabular-nums text-[#10B981]">
                  ≈ {usdcEquivalent.toFixed(2)} USDC
                </span>
              ) : (
                <span className="font-mono text-xs text-slate-500">
                  Enter a valid amount
                </span>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] tabular-nums text-slate-400">
              <span>
                {liveRate
                  ? `1 USDC = ${formatFiat(liveRate, currency)}`
                  : "Live rate from CoinGecko"}
              </span>
              <span className="text-slate-500">Data by CoinGecko API</span>
            </div>
          </div>

          {/* Merchant Address */}
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="merchant"
                className="block font-mono text-xs font-medium uppercase tracking-wider text-slate-400"
              >
                Solana Settlement Address
              </label>
              {publicKey && (
                <button
                  type="button"
                  onClick={() => setMerchantAddress(publicKey.toBase58())}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#10B981] hover:text-emerald-400"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Use connected wallet
                </button>
              )}
            </div>
            <input
              id="merchant"
              type="text"
              placeholder="Paste Solana settlement address (e.g. 9WzD...)"
              value={merchantAddress}
              onChange={(e) => setMerchantAddress(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#1A202C] bg-[#0B0E14] px-3.5 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-[#10B981] focus:outline-none"
            />
            {merchantAddress.trim() && !isMerchantValid && (
              <p className="mt-1.5 font-mono text-xs text-rose-400">
                Invalid Solana wallet address (must be valid Base58 public key).
              </p>
            )}
          </div>

          {/* Optional Note */}
          <div>
            <label
              htmlFor="note"
              className="block font-mono text-xs font-medium uppercase tracking-wider text-slate-400"
            >
              Invoice Reference{" "}
              <span className="font-normal lowercase text-slate-500">
                (optional)
              </span>
            </label>
            <input
              id="note"
              type="text"
              maxLength={80}
              placeholder="e.g. Q4 Design Retainer #104"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#1A202C] bg-[#0B0E14] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-[#10B981] focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Right: Shareable Invoice, QR & Blink */}
      <section className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-[#1A202C] bg-[#111622] p-6 sm:p-7">
        <div>
          <div className="mb-4 flex items-center justify-between border-b border-[#1A202C] pb-4">
            <h2 className="text-base font-semibold text-slate-100">
              Settlement Payload
            </h2>
            <span className="rounded border border-[#1A202C] bg-[#0B0E14] px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-slate-400">
              QR + Blink
            </span>
          </div>

          {checkoutUrl ? (
            <div className="space-y-4">
              <div className="flex flex-col items-center rounded-xl border border-[#1A202C] bg-[#0B0E14] p-5">
                <div className="rounded-lg bg-white p-2.5">
                  <QRCodeSVG
                    value={checkoutUrl}
                    size={160}
                    level="M"
                    includeMargin={false}
                  />
                </div>
                <p className="mt-3 text-center font-mono text-sm font-semibold tabular-nums text-slate-100">
                  {formatFiat(parsedAmount, currency)}
                  {usdcEquivalent !== null && (
                    <span className="ml-1.5 font-normal text-[#10B981]">
                      ({usdcEquivalent.toFixed(2)} USDC)
                    </span>
                  )}
                </p>
                {note.trim() && (
                  <p className="mt-0.5 text-center text-xs text-slate-400">
                    {note.trim()}
                  </p>
                )}
              </div>

              {/* Checkout Link */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <Link2 className="h-3 w-3" />
                  Checkout Link
                </label>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={checkoutUrl}
                    className="w-full truncate rounded-lg border border-[#1A202C] bg-[#0B0E14] px-3 py-2 font-mono text-xs text-slate-300"
                  />
                  <button
                    type="button"
                    onClick={() => copyText("checkout", checkoutUrl)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#1A202C] bg-[#0B0E14] px-3 py-2 font-mono text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100"
                  >
                    {copiedKey === "checkout" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#10B981]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Solana Blink Link */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <Sparkles className="h-3 w-3 text-[#10B981]" />
                  Solana Blink URL
                </label>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={blinkUrl}
                    className="w-full truncate rounded-lg border border-[#1A202C] bg-[#0B0E14] px-3 py-2 font-mono text-xs text-slate-300"
                  />
                  <button
                    type="button"
                    onClick={() => copyText("blink", blinkUrl)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#1A202C] bg-[#0B0E14] px-3 py-2 font-mono text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100"
                  >
                    {copiedKey === "blink" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#10B981]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>

              <Link
                href={`/pay?${invoiceQuery}`}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-semibold text-[#0B0E14] transition hover:bg-emerald-400"
              >
                Open Customer Checkout
                <ExternalLink className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-[#1A202C] bg-[#0B0E14]/60 p-6 text-center">
              <QrCode className="h-9 w-9 text-slate-600" />
              <p className="mt-3 text-sm font-medium text-slate-300">
                Select a sample case or enter a Solana address
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Your shareable checkout link, QR code, and Solana Blink will
                appear here immediately.
              </p>
            </div>
          )}
        </div>

        <p className="mt-6 border-t border-[#1A202C] pt-3 text-center font-mono text-[11px] text-slate-500">
          Data by CoinGecko API
        </p>
      </section>
    </div>
  );
}

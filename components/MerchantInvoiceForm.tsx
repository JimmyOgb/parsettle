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

export function MerchantInvoiceForm() {
  const { publicKey } = useWallet();

  const [currency, setCurrency] = useState<SupportedCurrencyCode>("NGN");
  const [amountInput, setAmountInput] = useState<string>("25000");
  const [merchantAddress, setMerchantAddress] = useState<string>("");
  const [note, setNote] = useState<string>("");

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
    <div className="grid gap-8 lg:grid-cols-12">
      {/* Left: Invoice Form */}
      <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Create a Local-Currency Invoice
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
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
                className="block text-sm font-medium text-slate-700"
              >
                Currency
              </label>
              <select
                id="currency"
                value={currency}
                onChange={(e) =>
                  setCurrency(e.target.value as SupportedCurrencyCode)
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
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
                className="block text-sm font-medium text-slate-700"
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
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          </div>

          {/* Live USDC Settlement Preview */}
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-4 py-3">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-emerald-900">
                You will settle in USDC
              </span>
              {ratesLoading ? (
                <span className="text-emerald-700">Loading live rate…</span>
              ) : ratesError ? (
                <span className="text-rose-600 font-medium">{ratesError}</span>
              ) : usdcEquivalent !== null ? (
                <span className="text-base font-bold text-emerald-700">
                  ≈ {usdcEquivalent.toFixed(2)} USDC
                </span>
              ) : (
                <span className="text-slate-500">Enter a valid amount</span>
              )}
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-emerald-800/80">
              <span>
                {liveRate
                  ? `1 USDC = ${formatFiat(liveRate, currency)}`
                  : "Live rate from CoinGecko"}
              </span>
              <span className="font-medium">Data by Coingecko API</span>
            </div>
          </div>

          {/* Merchant Address */}
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="merchant"
                className="block text-sm font-medium text-slate-700"
              >
                Your Solana Settlement Address
              </label>
              {publicKey && (
                <button
                  type="button"
                  onClick={() => setMerchantAddress(publicKey.toBase58())}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  Use connected wallet
                </button>
              )}
            </div>
            <input
              id="merchant"
              type="text"
              placeholder="Paste your Solana wallet address (e.g. 7xKX...)"
              value={merchantAddress}
              onChange={(e) => setMerchantAddress(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            {merchantAddress.trim() && !isMerchantValid && (
              <p className="mt-1 text-xs text-rose-600">
                Please enter a valid Solana wallet address.
              </p>
            )}
          </div>

          {/* Optional Note */}
          <div>
            <label
              htmlFor="note"
              className="block text-sm font-medium text-slate-700"
            >
              Item or Invoice Note{" "}
              <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="note"
              type="text"
              maxLength={80}
              placeholder="e.g. Design Retainer, Espresso & Croissant, Order #104"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>
        </div>
      </section>

      {/* Right: Shareable Invoice, QR & Blink */}
      <section className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              Ready to Share
            </h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
              QR + Blink
            </span>
          </div>

          {checkoutUrl ? (
            <div className="space-y-5">
              <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50 p-5">
                <div className="rounded-xl bg-white p-3 shadow-sm">
                  <QRCodeSVG
                    value={checkoutUrl}
                    size={176}
                    level="M"
                    includeMargin={false}
                  />
                </div>
                <p className="mt-3 text-center text-sm font-semibold text-slate-900">
                  {formatFiat(parsedAmount, currency)}
                  {usdcEquivalent !== null && (
                    <span className="ml-1.5 font-normal text-slate-500">
                      ({usdcEquivalent.toFixed(2)} USDC)
                    </span>
                  )}
                </p>
                {note.trim() && (
                  <p className="mt-0.5 text-center text-xs text-slate-500">
                    {note.trim()}
                  </p>
                )}
              </div>

              {/* Checkout Link */}
              <div className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <Link2 className="h-3.5 w-3.5" />
                  Checkout Link
                </label>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={checkoutUrl}
                    className="w-full truncate rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => copyText("checkout", checkoutUrl)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {copiedKey === "checkout" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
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
              <div className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  Solana Blink URL
                </label>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={blinkUrl}
                    className="w-full truncate rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => copyText("blink", blinkUrl)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {copiedKey === "blink" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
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
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                Open Customer Checkout
                <ExternalLink className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
              <QrCode className="h-10 w-10 text-slate-300" />
              <p className="mt-3 text-sm font-medium text-slate-700">
                Enter an amount and your Solana address
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Your shareable checkout link, QR code, and Solana Blink will
                appear here instantly.
              </p>
            </div>
          )}
        </div>

        <p className="mt-6 border-t border-slate-100 pt-3 text-center text-xs font-medium text-slate-400">
          Data by Coingecko API
        </p>
      </section>
    </div>
  );
}

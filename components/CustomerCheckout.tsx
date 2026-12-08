"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
} from "lucide-react";
import {
  formatFiat,
  isSupportedCurrency,
  type SupportedCurrencyCode,
  USDC_DECIMALS,
  USDC_MINT,
  WSOL_MINT,
} from "@/lib/constants";
import type { RugShieldReport } from "@/lib/rug-shield";

const WalletMultiButton = dynamic(
  async () =>
    (await import("@solana/wallet-adapter-react-ui")).WalletMultiButton,
  { ssr: false }
);

interface WalletToken {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  uiAmount: number;
  amountAtomic: string;
  priceUsd: number | null;
  usdValue: number | null;
  isNativeSol?: boolean;
}

interface RatesResponse {
  rates: Record<SupportedCurrencyCode, number>;
  error?: string;
}

interface SwapOrderResponse {
  router?: string;
  inAmount?: string;
  outAmount?: string;
  feeBps?: number;
  requestId?: string;
  lastValidBlockHeight?: string | number;
  transaction?: string | null;
  error?: string;
}

interface CustomerCheckoutProps {
  merchant: string;
  amount: number;
  currency: string;
  note: string;
}

export function CustomerCheckout({
  merchant,
  amount,
  currency,
  note,
}: CustomerCheckoutProps) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, signTransaction } = useWallet();

  const validCurrency = isSupportedCurrency(currency.toUpperCase())
    ? (currency.toUpperCase() as SupportedCurrencyCode)
    : null;

  const isMerchantValid = useMemo(() => {
    try {
      new PublicKey(merchant);
      return true;
    } catch {
      return false;
    }
  }, [merchant]);

  const isInvoiceValid =
    isMerchantValid &&
    validCurrency !== null &&
    Number.isFinite(amount) &&
    amount > 0;

  // Live CoinGecko fiat -> USDC rate
  const [usdcRate, setUsdcRate] = useState<number | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);

  // Wallet tokens
  const [tokens, setTokens] = useState<WalletToken[]>([]);
  const [tokensLoading, setTokensLoading] = useState<boolean>(false);
  const [tokensError, setTokensError] = useState<string | null>(null);
  const [selectedMint, setSelectedMint] = useState<string>("");

  // Rug Shield
  const [shield, setShield] = useState<RugShieldReport | null>(null);
  const [shieldLoading, setShieldLoading] = useState<boolean>(false);
  const [shieldError, setShieldError] = useState<string | null>(null);

  // Quote & Payment
  const [paying, setPaying] = useState<boolean>(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [txSignature, setTxSignature] = useState<string | null>(null);

  // Load live USDC rate
  useEffect(() => {
    if (!validCurrency) return;
    let active = true;
    async function loadRate() {
      try {
        const res = await fetch("/api/rates");
        const json = (await res.json()) as RatesResponse;
        if (!active) return;
        if (!res.ok || !json.rates?.[validCurrency!]) {
          setRateError(json.error || "Unable to load live exchange rate.");
        } else {
          setUsdcRate(json.rates[validCurrency!]);
          setRateError(null);
        }
      } catch {
        if (active) setRateError("Unable to reach rate service.");
      }
    }
    loadRate();
    const id = setInterval(loadRate, 60_000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [validCurrency]);

  const usdcNeeded = usdcRate ? amount / usdcRate : null;

  // Load real SPL token balances + native SOL when wallet connects
  const loadWalletBalances = useCallback(async () => {
    if (!publicKey) {
      setTokens([]);
      setSelectedMint("");
      return;
    }

    setTokensLoading(true);
    setTokensError(null);

    try {
      const [lamports, splAccounts, spl2022Accounts] = await Promise.all([
        connection.getBalance(publicKey, "confirmed"),
        connection.getParsedTokenAccountsByOwner(publicKey, {
          programId: TOKEN_PROGRAM_ID,
        }),
        connection.getParsedTokenAccountsByOwner(publicKey, {
          programId: TOKEN_2022_PROGRAM_ID,
        }),
      ]);

      const held: WalletToken[] = [];

      const lamportsNum = Number(lamports);
      if (lamportsNum > 0) {
        held.push({
          mint: WSOL_MINT,
          symbol: "SOL",
          name: "Solana",
          decimals: 9,
          uiAmount: lamportsNum / 1e9,
          amountAtomic: String(lamports),
          priceUsd: null,
          usdValue: null,
          isNativeSol: true,
        });
      }

      const allParsed = [...splAccounts.value, ...spl2022Accounts.value];
      for (const acc of allParsed) {
        const info = acc.account.data.parsed?.info as
          | {
              mint?: string;
              tokenAmount?: {
                amount?: string;
                decimals?: number;
                uiAmount?: number | null;
              };
            }
          | undefined;

        const mint = info?.mint;
        const ta = info?.tokenAmount;
        if (!mint || !ta || !ta.uiAmount || ta.uiAmount <= 0) continue;

        held.push({
          mint,
          symbol: mint === USDC_MINT ? "USDC" : `${mint.slice(0, 4)}…${mint.slice(-4)}`,
          name: mint === USDC_MINT ? "USD Coin" : "Solana Token",
          decimals: ta.decimals ?? 0,
          uiAmount: ta.uiAmount,
          amountAtomic: ta.amount ?? "0",
          priceUsd: null,
          usdValue: null,
        });
      }

      // Enrich with live CoinGecko token prices
      if (held.length > 0) {
        const mints = held.map((t) => t.mint).join(",");
        const priceRes = await fetch(
          `/api/token-prices?addresses=${encodeURIComponent(mints)}`
        );
        if (priceRes.ok) {
          const priceJson = (await priceRes.json()) as {
            prices?: Record<string, number>;
          };
          const prices = priceJson.prices ?? {};
          for (const t of held) {
            const p = prices[t.mint];
            if (typeof p === "number" && p > 0) {
              t.priceUsd = p;
              t.usdValue = p * t.uiAmount;
            }
          }
        }
      }

      held.sort((a, b) => (b.usdValue ?? 0) - (a.usdValue ?? 0));
      setTokens(held);

      // Default select USDC if available, else first token
      if (held.length > 0) {
        const usdc = held.find((t) => t.mint === USDC_MINT);
        setSelectedMint((prev) =>
          prev && held.some((t) => t.mint === prev)
            ? prev
            : (usdc?.mint ?? held[0].mint)
        );
      }
    } catch (err) {
      setTokensError(
        err instanceof Error
          ? err.message
          : "Failed to load balances from Solana."
      );
    } finally {
      setTokensLoading(false);
    }
  }, [connection, publicKey]);

  useEffect(() => {
    if (!publicKey) return;
    const timer = setTimeout(() => {
      void loadWalletBalances();
    }, 0);
    return () => clearTimeout(timer);
  }, [publicKey, loadWalletBalances]);

  // Run CoinGecko Rug Shield whenever selectedMint changes
  useEffect(() => {
    if (!selectedMint) return;

    let active = true;
    async function runCheck() {
      setShieldLoading(true);
      setShieldError(null);
      try {
        const res = await fetch(
          `/api/token-check?address=${encodeURIComponent(selectedMint)}`
        );
        const json = (await res.json()) as RugShieldReport & { error?: string };
        if (!active) return;
        if (!res.ok || !json.verdict) {
          setShieldError(json.error || "Unable to verify token safety.");
          setShield(null);
        } else {
          setShield(json);
        }
      } catch {
        if (active) setShieldError("Unable to reach Rug Shield service.");
      } finally {
        if (active) setShieldLoading(false);
      }
    }
    runCheck();
    return () => {
      active = false;
    };
  }, [selectedMint]);

  const selectedToken = tokens.find((t) => t.mint === selectedMint) ?? null;

  const estimatedTokenCost = useMemo(() => {
    if (!selectedToken || !usdcNeeded) return null;
    if (selectedToken.mint === USDC_MINT) return usdcNeeded;
    const price = shield?.metrics.priceUsd ?? selectedToken.priceUsd;
    if (!price || price <= 0) return null;
    return (usdcNeeded / price) * 1.005;
  }, [selectedToken, usdcNeeded, shield]);

  const hasSufficientBalance = useMemo(() => {
    if (!selectedToken || estimatedTokenCost === null) return false;
    return selectedToken.uiAmount >= estimatedTokenCost;
  }, [selectedToken, estimatedTokenCost]);

  async function handlePay() {
    if (!publicKey || !selectedToken || !usdcNeeded || !isInvoiceValid) return;
    if (shield?.verdict === "RED") return;

    setPaying(true);
    setPayError(null);

    try {
      // Path 1: Direct USDC transfer
      if (selectedToken.mint === USDC_MINT) {
        const merchantKey = new PublicKey(merchant);
        const usdcMintKey = new PublicKey(USDC_MINT);
        const payerAta = getAssociatedTokenAddressSync(usdcMintKey, publicKey);
        const merchantAta = getAssociatedTokenAddressSync(
          usdcMintKey,
          merchantKey
        );

        const usdcAtomic = BigInt(
          Math.max(1, Math.round(usdcNeeded * 10 ** USDC_DECIMALS))
        );

        const tx = new Transaction().add(
          createAssociatedTokenAccountIdempotentInstruction(
            publicKey,
            merchantAta,
            merchantKey,
            usdcMintKey
          ),
          createTransferCheckedInstruction(
            payerAta,
            usdcMintKey,
            merchantAta,
            publicKey,
            usdcAtomic,
            USDC_DECIMALS
          )
        );

        const sig = await sendTransaction(tx, connection);
        await connection.confirmTransaction(sig, "confirmed");
        setTxSignature(sig);
        return;
      }

      // Path 2: Any other SPL token / SOL -> Jupiter Swap V2 -> USDC to merchant
      if (!signTransaction) {
        throw new Error("Your wallet does not support transaction signing.");
      }
      if (!estimatedTokenCost) {
        throw new Error("Live token price unavailable for swap sizing.");
      }

      const inputAtomic = BigInt(
        Math.max(
          1,
          Math.ceil(estimatedTokenCost * 10 ** selectedToken.decimals)
        )
      ).toString();

      const orderRes = await fetch("/api/swap/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inputMint: selectedToken.mint,
          outputMint: USDC_MINT,
          amount: inputAtomic,
          taker: publicKey.toBase58(),
          receiver: merchant,
        }),
      });

      const order = (await orderRes.json()) as SwapOrderResponse;
      if (!orderRes.ok || !order.transaction || !order.requestId) {
        throw new Error(
          order.error || "Jupiter could not assemble a swap transaction."
        );
      }

      const rawTxBytes = Buffer.from(order.transaction, "base64");
      const versionedTx = VersionedTransaction.deserialize(rawTxBytes);
      const signedTx = await signTransaction(versionedTx);
      const signedBase64 = Buffer.from(signedTx.serialize()).toString("base64");

      const execRes = await fetch("/api/swap/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signedTransaction: signedBase64,
          requestId: order.requestId,
          lastValidBlockHeight: order.lastValidBlockHeight,
        }),
      });

      const execJson = (await execRes.json()) as {
        signature?: string;
        error?: string | null;
      };
      if (!execRes.ok || execJson.error || !execJson.signature) {
        throw new Error(
          execJson.error || "Transaction execution failed on Jupiter."
        );
      }

      setTxSignature(execJson.signature);
    } catch (err) {
      setPayError(
        err instanceof Error ? err.message : "Payment failed. Please try again."
      );
    } finally {
      setPaying(false);
    }
  }

  if (!isInvoiceValid) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
        <AlertTriangle className="mx-auto h-10 w-10 text-rose-500" />
        <h1 className="mt-4 text-xl font-bold text-slate-900">
          Invalid Checkout Link
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          This payment link is missing a valid merchant address, currency, or
          amount.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Create a New Invoice
        </Link>
      </div>
    );
  }

  if (txSignature) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">
          Payment Confirmed
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          You paid{" "}
          <span className="font-semibold text-slate-900">
            {formatFiat(amount, validCurrency!)}
          </span>
          {usdcNeeded ? ` (${usdcNeeded.toFixed(2)} USDC)` : ""} to the
          merchant.
        </p>
        <a
          href={`https://solscan.io/tx/${txSignature}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800"
        >
          View Receipt on Solscan
          <ExternalLink className="h-4 w-4" />
        </a>
        <p className="mt-6 text-xs font-medium text-slate-400">
          Data by Coingecko API
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* Invoice Summary Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Amount Due
            </p>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              {formatFiat(amount, validCurrency!)}
            </h1>
            {note && (
              <p className="mt-1.5 text-sm font-medium text-slate-600">
                {note}
              </p>
            )}
          </div>

          <div className="rounded-xl bg-emerald-50 px-4 py-2.5 text-right">
            <p className="text-xs font-medium text-emerald-800">
              Merchant settles in
            </p>
            {rateError ? (
              <p className="text-sm font-semibold text-rose-600">{rateError}</p>
            ) : usdcNeeded !== null ? (
              <p className="text-lg font-bold text-emerald-700">
                {usdcNeeded.toFixed(2)} USDC
              </p>
            ) : (
              <p className="text-sm text-emerald-700">Loading live rate…</p>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Recipient:{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">
              {merchant.slice(0, 6)}…{merchant.slice(-6)}
            </code>
          </span>
          <span className="font-medium text-slate-600">
            Data by Coingecko API
          </span>
        </div>
      </section>

      {/* Wallet & Token Selection Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {!publicKey ? (
          <div className="py-6 text-center">
            <h2 className="text-lg font-bold text-slate-900">
              Connect Your Wallet to Pay
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Pay with any token in your Solana wallet. We check every token in
              real time before you pay.
            </p>
            <div className="mt-5 flex justify-center">
              <WalletMultiButton className="!h-11 !rounded-xl !bg-slate-900 !px-6 !text-sm !font-semibold !text-white hover:!bg-slate-800" />
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Choose a Token to Pay With
              </h2>
              <button
                type="button"
                onClick={loadWalletBalances}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
              >
                Refresh balances
              </button>
            </div>

            {tokensLoading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading your Solana wallet balances…
              </div>
            ) : tokensError ? (
              <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
                {tokensError}
              </p>
            ) : tokens.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                No tokens with a positive balance were found in this wallet.
              </p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {tokens.map((t) => {
                  const isSelected = t.mint === selectedMint;
                  return (
                    <button
                      key={t.mint}
                      type="button"
                      onClick={() => setSelectedMint(t.mint)}
                      className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition ${
                        isSelected
                          ? "border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-600/20"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {t.symbol}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {t.uiAmount.toLocaleString(undefined, {
                            maximumFractionDigits: 4,
                          })}{" "}
                          available
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-semibold text-slate-700">
                          {t.usdValue !== null
                            ? `$${t.usdValue.toFixed(2)}`
                            : "—"}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Rug Shield Safety Card */}
            {selectedMint && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Rug Shield Safety Check
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    Data by Coingecko API
                  </span>
                </div>

                {shieldLoading ? (
                  <div className="mt-3 flex items-center gap-2 text-sm text-slate-600">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Checking live market depth and ownership…
                  </div>
                ) : shieldError ? (
                  <p className="mt-2 text-sm text-rose-600">{shieldError}</p>
                ) : shield ? (
                  <div className="mt-3 space-y-2.5">
                    <div className="flex items-center gap-2.5">
                      {shield.verdict === "GREEN" && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                          <ShieldCheck className="h-4 w-4" />
                          GREEN · {shield.headline}
                        </span>
                      )}
                      {shield.verdict === "YELLOW" && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                          <ShieldQuestion className="h-4 w-4" />
                          YELLOW · {shield.headline}
                        </span>
                      )}
                      {shield.verdict === "RED" && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-800">
                          <ShieldAlert className="h-4 w-4" />
                          RED · {shield.headline}
                        </span>
                      )}
                    </div>

                    <div className="grid gap-2 sm:grid-cols-3">
                      <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2">
                        <p className="text-[11px] font-medium text-slate-500">
                          Pool Depth
                        </p>
                        <p className="text-xs font-bold text-slate-900">
                          {shield.metrics.poolDepthSummary}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2">
                        <p className="text-[11px] font-medium text-slate-500">
                          Pool Age
                        </p>
                        <p className="text-xs font-bold text-slate-900">
                          {shield.metrics.poolAgeLabel}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2">
                        <p className="text-[11px] font-medium text-slate-500">
                          Mint &amp; Freeze
                        </p>
                        <p className="text-xs font-bold text-slate-900">
                          {shield.metrics.authoritySummary}
                        </p>
                      </div>
                    </div>

                    <ul className="space-y-1 text-xs text-slate-700">
                      {shield.reasons.map((reason, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                          <span>{reason}</span>
                        </li>
                      ))}
                    </ul>

                    {shield.verdict === "RED" &&
                      tokens.some((t) => t.mint === USDC_MINT) && (
                        <button
                          type="button"
                          onClick={() => setSelectedMint(USDC_MINT)}
                          className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-600 bg-white px-4 py-2.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-50"
                        >
                          <ShieldCheck className="h-4 w-4" />
                          Switch to Safe USDC Settlement
                        </button>
                      )}
                  </div>
                ) : null}
              </div>
            )}

            {/* Payment Summary + Action */}
            {selectedToken && usdcNeeded !== null && (
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">
                      Customer Pays ({shield?.metrics.symbol || selectedToken.symbol})
                    </p>
                    <p className="text-sm font-bold text-slate-900">
                      {estimatedTokenCost !== null
                        ? `≈ ${estimatedTokenCost.toFixed(4)} ${shield?.metrics.symbol || selectedToken.symbol}`
                        : "Price unavailable"}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-[11px] font-medium text-slate-500">
                      Merchant Receives (USDC)
                    </p>
                    <p className="text-sm font-bold text-emerald-700">
                      {usdcNeeded.toFixed(2)} USDC
                    </p>
                  </div>
                </div>

                {!hasSufficientBalance && estimatedTokenCost !== null && (
                  <p className="text-xs font-medium text-rose-600">
                    Your balance is lower than the estimated payment amount.
                    Please select another token.
                  </p>
                )}

                {payError && (
                  <p className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700">
                    {payError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={
                    paying ||
                    shieldLoading ||
                    shield?.verdict === "RED" ||
                    !hasSufficientBalance
                  }
                  onClick={handlePay}
                  className={`flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-bold text-white shadow-sm transition ${
                    shield?.verdict === "RED"
                      ? "cursor-not-allowed bg-rose-600 opacity-95"
                      : "bg-emerald-600 hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                  }`}
                >
                  {paying ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Confirming in wallet…
                    </>
                  ) : shield?.verdict === "RED" ? (
                    <>
                      <Lock className="h-4 w-4" />
                      Settlement Locked — Thin Liquidity / High Risk
                    </>
                  ) : (
                    `Pay ${formatFiat(amount, validCurrency!)} Now`
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

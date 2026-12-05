"use client";

import React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { ShieldCheck } from "lucide-react";

const WalletMultiButton = dynamic(
  async () =>
    (await import("@solana/wallet-adapter-react-ui")).WalletMultiButton,
  { ssr: false }
);

const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/app", label: "Settlement Desk" },
  { href: "/proof", label: "Live Proof" },
] as const;

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0E14] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-[#1A202C] bg-[#0B0E14]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5 group">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-[#10B981]">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-base font-semibold tracking-tight text-slate-100">
                  ParSettle
                </span>
                <span className="hidden rounded border border-[#1A202C] bg-[#111622] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-400 sm:inline-block">
                  USDC Desk
                </span>
              </div>
            </Link>

            <nav aria-label="Primary" className="hidden items-center gap-1 sm:flex">
              {NAV_ITEMS.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      isActive
                        ? "border border-[#1A202C] bg-[#111622] text-slate-100"
                        : "text-slate-400 hover:bg-[#111622]/60 hover:text-slate-200"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1 sm:hidden">
              {NAV_ITEMS.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                      isActive
                        ? "bg-[#111622] text-emerald-400 border border-[#1A202C]"
                        : "text-slate-400"
                    }`}
                  >
                    {item.label.split(" ")[0]}
                  </Link>
                );
              })}
            </div>
            <WalletMultiButton className="!h-9 !rounded-lg !border !border-[#1A202C] !bg-[#111622] !px-3.5 !font-mono !text-xs !font-medium !text-slate-200 hover:!border-emerald-500/40 hover:!bg-[#161D2C]" />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {children}
      </main>

      <footer className="border-t border-[#1A202C] bg-[#0B0E14]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:flex-row sm:px-6">
          <p>
            ParSettle — Local-currency invoicing with automated Rug Shield &amp;
            USDC settlement on Solana.
          </p>
          <p className="font-mono text-[11px] font-medium text-slate-400">
            Data by CoinGecko API
          </p>
        </div>
      </footer>
    </div>
  );
}

import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SolanaProvider } from "@/components/SolanaProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ParSettle — Institutional Solana Settlement Desk",
  description:
    "Price in local currency, pass live CoinGecko Rug Shield & slippage gates, and settle atomically in USDC on Solana.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#0B0E14] text-slate-100 selection:bg-emerald-500/20 selection:text-emerald-300">
        <SolanaProvider>{children}</SolanaProvider>
      </body>
    </html>
  );
}

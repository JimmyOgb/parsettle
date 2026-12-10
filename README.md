# ParSettle

[![Track](https://img.shields.io/badge/CoinGecko%20%C3%97%20Superteam%20Long%20Tail%20Solana%20Hackathon-Consumer%20Apps-10B981?style=for-the-badge)](#)
[![Live App](https://img.shields.io/badge/Live%20App-parsettle.vercel.app-0F172A?style=for-the-badge)](https://parsettle.vercel.app)
[![Demo Video](https://img.shields.io/badge/Watch%203--Min%20Demo-YouTube-FF0000?style=for-the-badge&logo=youtube)](https://youtu.be/cuLKan7HyVM)
[![Solana Blink](https://img.shields.io/badge/Solana%20Blink-actions.json%20v2.1.3-38BDF8?style=for-the-badge)](https://parsettle.vercel.app/actions.json)

*Instant fiat-denominated Solana USDC invoicing (NGN, USD, EUR) that locks live CoinGecko FX rates into shareable Solana Blinks so global freelancers and merchants get paid the exact amount in one click.*

**[Live App](https://parsettle.vercel.app)** | **[▶ Watch 3-Min Demo Video](https://youtu.be/cuLKan7HyVM)** | **[Solana Blink (`actions.json`)](https://parsettle.vercel.app/actions.json)** | **[Default Blink Endpoint](https://parsettle.vercel.app/api/actions/pay)** | **[GitHub](https://github.com/JimmyOgb/parsettle)**

[![Watch 3-Minute Live Demo](https://img.youtube.com/vi/cuLKan7HyVM/maxresdefault.jpg)](https://youtu.be/cuLKan7HyVM)

**[▶ Watch 3-Minute Live Demo](https://youtu.be/cuLKan7HyVM)**

---

## Why People Would Use This Next Week (Usefulness & Real-World Fit)

Global freelancers and merchants in emerging markets price invoices in local currencies (`NGN`, `PHP`, `EUR`, `GBP`, `CAD`, `AUD`, `MYR`, `USD`), yet crypto checkout tools force them to do manual FX math while forcing customers to leave checkout, swap `SOL` or SPL tokens on a DEX, and risk sending illiquid tokens. **ParSettle** lets merchants create a fiat-denominated invoice in 10 seconds and settle atomically in `USDC`, while customers pay with any token they already hold behind a plain-English **Pre-Pay Safety Card / Rug Shield** (`GREEN` / `YELLOW` / `RED`).

### Cache TTL Notes
- **Live CoinGecko Pro & Onchain Data:** Real-time `USDC` FX rates, batched wallet SPL token prices, pool depth, and holder concentration with zero hardcoded prices or mocks.
- **Server-Side Key Proxying:** `COINGECKO_API_KEY` and `JUPITER_API_KEY` remain strictly on the server inside Next.js Route Handlers.
- **Vercel Edge Caching:** `Cache-Control: public, s-maxage=...` headers paired with 20–60s server TTL caching (`lib/coingecko.ts`) prevent rate-limit spikes under load.
- **Input Validation & Safety Gating:** Validates Solana mints and flags active on-chain `freezeAuthority`, thin liquidity, or unverified tokens as `RED` before any swap executes.
- **Solana Actions & Blinks v2.1.3:** Full CORS-compliant `/actions.json` and `/api/actions/pay` endpoints for one-click Blink payments.

---

## 60-Second Judge Verification Guide (Live Production First)

Verify the live deployment at **[https://parsettle.vercel.app](https://parsettle.vercel.app)**:

1. **Create a Fiat-Denominated Invoice (`/`):**
   - Select any of the 8 supported fiat currencies (`NGN`, `PHP`, `EUR`, `GBP`, `CAD`, `AUD`, `MYR`, `USD`), or click **Safe Settlement (`₦150,000 NGN → USDC`)** in the Quick Demo Presets strip to populate a live invoice, run CoinGecko FX + Onchain safety checks, and copy the generated **Checkout Link**, **QR Code**, or **Solana Blink**.
2. **Test the Live Thin-Liquidity Gate (`/` & `/pay`):**
   - Click **Test Thin-Liquidity Gate** (or test an unlisted mint on `/pay`) to see the live CoinGecko Onchain check lock the settlement CTA in red with a plain-English risk reason and a 1-click **Switch to Safe USDC Settlement** recovery button.
3. **Verify Live `/actions.json` & Primary API Route via `curl`:**
   ```bash
   curl -s https://parsettle.vercel.app/actions.json
   curl -s "https://parsettle.vercel.app/api/rates"
   curl -s "https://parsettle.vercel.app/api/token-check?address=JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"
   ```

---

## How Coingecko API Is Used

```mermaid
flowchart LR
    U["Merchant / Customer / Blink Client"] -->|"GET /api/rates, /api/token-prices, /api/token-check, /api/actions/pay"| API["Next.js Server Proxy + Edge Cache"]
    API -->|"FX Rates, Token Prices, Pools, Holders"| CG["CoinGecko Pro & Onchain API"]
    API -->|"Swap Order & Execution"| JUP["Jupiter Swap V2 (/swap/v2/order, /execute)"]
    API -->|"Mint & Freeze Authority Check"| RPC["Solana Mainnet RPC"]
```

| App Route | CoinGecko Endpoint(s) | Exact Source File(s) | User-Facing Feature |
| :--- | :--- | :--- | :--- |
| `/api/rates` | `/simple/price?ids=usd-coin&vs_currencies=ngn,php,eur,gbp,cad,aud,myr,usd` | [`app/api/rates/route.ts`](app/api/rates/route.ts), [`lib/constants.ts`](lib/constants.ts) | Live fiat-to-USDC conversion across all 8 currencies in [`MerchantInvoiceForm.tsx`](components/MerchantInvoiceForm.tsx), [`CustomerCheckout.tsx`](components/CustomerCheckout.tsx), and [`app/api/actions/pay/route.ts`](app/api/actions/pay/route.ts) |
| `/api/token-prices` | `/onchain/simple/networks/solana/token_price/{addresses}` | [`app/api/token-prices/route.ts`](app/api/token-prices/route.ts) | Real-time USD valuation of customer-held SPL tokens & Customer Pays vs. Merchant Receives (USDC) sizing |
| `/api/token-check` | `/onchain/networks/solana/tokens/{address}/info`, `/pools?page=1`, `/top_holders`, `/token_price/{address}` | [`app/api/token-check/route.ts`](app/api/token-check/route.ts), [`lib/rug-shield.ts`](lib/rug-shield.ts) | Plain-language Pre-Pay Safety Card (pool depth, pool age, mint/freeze status) & red thin-liquidity settlement gate |

**Data by CoinGecko API**

---

## How Solana Is Used

- **Jupiter Swap V2 (`/swap/v2/order` & `/execute`):** Atomically swaps any customer-held SPL token or `SOL` directly into the merchant's `USDC` account in a single signed `VersionedTransaction` ([`app/api/swap/order/route.ts`](app/api/swap/order/route.ts), [`app/api/swap/execute/route.ts`](app/api/swap/execute/route.ts)).
- **Direct SPL USDC Settlement:** Uses `@solana/spl-token` (`createAssociatedTokenAccountIdempotentInstruction` + `createTransferCheckedInstruction`) when the customer already holds `USDC` ([`components/CustomerCheckout.tsx`](components/CustomerCheckout.tsx)).
- **Wallet Adapter & Live Balances:** Uses `@solana/wallet-adapter-react` (Phantom, Solflare, Wallet Standard) and `@solana/web3.js` (`getBalance`, `getParsedTokenAccountsByOwner`) across `TOKEN_PROGRAM_ID` and `TOKEN_2022_PROGRAM_ID`.
- **On-Chain Mint & Freeze Authority Check:** Queries `getParsedAccountInfo` in [`lib/rug-shield.ts`](lib/rug-shield.ts) to verify mint/freeze lock status and flag active `freezeAuthority` mints as `RED`.
- **Solana Actions & Blinks v2.1.3:** Exposes [`app/actions.json/route.ts`](app/actions.json/route.ts) and [`app/api/actions/pay/route.ts`](app/api/actions/pay/route.ts) with `Access-Control-Allow-Origin: *`, `X-Action-Version: 2.1.3`, and `X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`.

---

## Screenshots

| Safe Settlement (`₦150,000 NGN → USDC`) | Blocked Thin-Liquidity Gate (`RED` + 1-Click Recovery) |
| :---: | :---: |
| ![Safe Settlement](docs/screenshots/01-invoice-safe-settlement.png) | ![Blocked Thin-Liquidity Gate](docs/screenshots/02-blocked-thin-liquidity.png) |

| Live QR + Copyable Solana Blink Checkout |
| :---: |
| ![Blink QR Checkout](docs/screenshots/03-blink-qr-checkout.png) |

---

## Post-Hackathon Roadmap

- **Persistent Invoice Ledger & Webhooks:** Store paid/unpaid invoice states with on-chain signature verification and webhook notifications for e-commerce stores.
- **Downloadable PDF Receipts:** Generate tax-ready PDF payment receipts stamped with exact CoinGecko FX rates and Solana transaction signatures.
- **Local Fiat Off-Ramp Bridges:** One-click `USDC` → local bank payout integrations (`NGN`, `EUR`, `PHP`) directly from the merchant settlement screen.

## Cache TTL Notes

Cache behavior in code: /api/rates returns s-maxage=60 and stale-while-revalidate=30; /api/token-prices returns 20/10 seconds; /api/token-check returns 30/15 seconds. CoinGecko requests additionally use server TTLs of 20–60 seconds. These headers are route-specific.

## What's Next & Sustainability

- **Post-Hackathon Roadmap:** Add downloadable merchant accounting/tax receipts, recurring invoice links, and reliable local off-ramp integrations (NGN, PHP, MYR, EUR, GBP) so freelancers and merchants don't have to hold USDC long-term.
- **Sustainable Business Model (Zero-Incentive Fit):** Cross-border merchants typically lose 2%–7% to traditional FX spreads and processors; ParSettle targets a lightweight 0.25%–0.50% (25–50 bps) settlement fee via Jupiter routing plus optional merchant SaaS features, keeping API burn low and event-driven.

## Run Locally (Reproducible Setup)

~~~bash
git clone https://github.com/JimmyOgb/parsettle.git
cd parsettle
cp .env.example .env.local
npm install
npm run dev
~~~

| Environment variable | Purpose |
| --- | --- |
| COINGECKO_API_KEY | Server-side CoinGecko Pro authentication |
| JUPITER_API_KEY | Server-side Jupiter Swap V2 authentication |
| NEXT_PUBLIC_SOLANA_RPC_URL | Solana RPC URL for chain access |
| NEXT_PUBLIC_APP_URL | Canonical origin for generated checkout and Blink links |

---

*Data by CoinGecko API*

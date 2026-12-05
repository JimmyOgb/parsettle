# ParSettle

[![Track](https://img.shields.io/badge/CoinGecko%20%C3%97%20Superteam%20Long%20Tail%20Solana%20Hackathon-Consumer%20Apps-10B981?style=for-the-badge)](#)
[![Live App](https://img.shields.io/badge/Live%20App-parsettle.vercel.app-0F172A?style=for-the-badge)](https://parsettle.vercel.app)
[![Demo Video](https://img.shields.io/badge/Watch%203--Min%20Demo-YouTube-FF0000?style=for-the-badge&logo=youtube)](https://youtu.be/cuLKan7HyVM)
[![Solana Blink](https://img.shields.io/badge/Solana%20Blink-actions.json%20v2.1.3-38BDF8?style=for-the-badge)](https://parsettle.vercel.app/actions.json)

*Instant fiat-denominated Solana USDC invoicing (NGN, USD, EUR) that locks live CoinGecko FX rates into shareable Solana Blinks so global freelancers and merchants get paid the exact amount in one click.*

**[Live App](https://parsettle.vercel.app)** | **[Settlement Desk (`/app`)](https://parsettle.vercel.app/app)** | **[Live Proof (`/proof`)](https://parsettle.vercel.app/proof)** | **[▶ Watch 3-Min Demo Video](https://youtu.be/cuLKan7HyVM)** | **[Solana Blink (`actions.json`)](https://parsettle.vercel.app/actions.json)** | **[GitHub](https://github.com/JimmyOgb/parsettle)**

---

## Navigation & Routes (Institutional Settlement Desk)

| Route | Purpose | Key Capabilities |
| :--- | :--- | :--- |
| **`/`** | **Overview & Live Settlement Feed** | Real-time CoinGecko FX & Jupiter V2 quote/spread ticker pulling from `/api/rates`, `/api/token-check`, and `/api/swap/order`, plus the `01 → 03` walkthrough (**Live Quote → Slippage & Rug Gate → Verified Settlement**). |
| **`/app`** | **Preloaded Settlement Desk** *(No Wallet Required)* | Wraps the invoice, QR, and Solana Blink workspace with 2 one-click sample cases (**Lagos SaaS Retainer 250,000 NGN** and **Manila Supplier Payout 15,000 PHP**) and an adversarial **Try to Break It** button probing `/api/token-check` with an unindexed mint and `/api/swap/order` with `amount: "0"`. |
| **`/proof`** | **Wallet-Free Live Verifier** | Read-only telemetry checking live CoinGecko API health/latency, Solana RPC status, `/api/actions/pay`, and recent confirmed on-chain USDC signatures with `"Data by CoinGecko API"` attribution. |
| **`/pay`** | **Customer Checkout & Blinks Flow** | Connects any Solana wallet, evaluates held tokens through live Rug Shield (`GREEN` / `YELLOW` / `RED`), and settles atomically to merchant `USDC`. |

[![Watch 3-Minute Live Demo](https://img.youtube.com/vi/cuLKan7HyVM/maxresdefault.jpg)](https://youtu.be/cuLKan7HyVM)

**[▶ Watch 3-Minute Live Demo](https://youtu.be/cuLKan7HyVM)**

---

## Why People Would Use This Next Week (Usefulness & Real-World Fit)

Global freelancers and merchants in emerging markets price invoices in local currencies (`NGN`, `USD`, `EUR`, `GBP`, `PHP`, `CAD`), yet crypto checkout tools force them to do manual FX math while forcing customers to leave checkout, swap `SOL` or SPL tokens on a DEX, and risk sending illiquid tokens. **ParSettle** lets merchants create a fiat-denominated invoice in 10 seconds and settle atomically in `USDC`, while customers pay with any token they already hold behind a plain-English **Rug Shield** (`GREEN` / `YELLOW` / `RED`).

### Cache TTL Notes
- **Live CoinGecko Pro & Onchain Data:** Real-time `USDC` FX rates, batched wallet SPL token prices, pool depth, and holder concentration with zero hardcoded prices or mocks.
- **Server-Side Key Proxying:** `COINGECKO_API_KEY` and `JUPITER_API_KEY` remain strictly on the server inside Next.js Route Handlers.
- **Vercel Edge Caching:** `Cache-Control: public, s-maxage=...` headers paired with 20–60s server TTL caching (`lib/coingecko.ts`) prevent rate-limit spikes under load.
- **Input Validation & Safety Gating:** Validates Solana mints and flags active on-chain `freezeAuthority`, thin liquidity, or unverified tokens as `RED` before any swap executes.
- **Solana Actions & Blinks v2.1.3:** Full CORS-compliant `/actions.json` and `/api/actions/pay` endpoints for one-click Blink payments.

---

## 60-Second Judge Verification Guide (Live Production First)

Verify the live deployment at **[https://parsettle.vercel.app](https://parsettle.vercel.app)**:

1. **Run a Preloaded Invoice or Create Your Own (`/app`):**
   - Click **Lagos SaaS Retainer (250,000 NGN)** or **Manila Supplier Payout (15,000 PHP)** to test the live quote and Rug Shield pre-flight without a wallet, click **Try to Break It** to trigger the blocking gate, or enter your own fiat amount and Solana address to copy the **Checkout Link**, **QR Code**, or **Solana Blink**.
2. **Test the Live Rug Shield on Checkout (`/pay`):**
   - Open the generated `/pay` link, connect Phantom or Solflare, and compare a verified liquid token like **JUP** (`JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN` → `GREEN`) against an unlisted mint (`JUPyiwrYJF3MLUTXZerAtvZr7A76bJKA2T7NAszzCTJJ` → `RED` blocked).
3. **Verify Live `/actions.json` & Primary API Route via `curl`:**
   ```bash
   curl -s https://parsettle.vercel.app/actions.json
   curl -s "https://parsettle.vercel.app/api/rates"
   curl -s "https://parsettle.vercel.app/api/token-check?address=JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"
   ```

---

## CoinGecko Data at Work (Architecture & Endpoints)

```mermaid
flowchart LR
    U["Merchant / Customer / Blink Client"] -->|"GET /api/rates, /api/token-check, /api/actions/pay"| API["Next.js Server Proxy + Edge Cache"]
    API -->|"FX Rates, Token Prices, Pools, Holders"| CG["CoinGecko Pro & Onchain API"]
    API -->|"Swap Order & Execution"| JUP["Jupiter Swap V2 (/swap/v2/order, /execute)"]
    API -->|"Mint & Freeze Authority Check"| RPC["Solana Mainnet RPC"]
```

| Endpoint | Purpose in App | Cache TTL |
| :--- | :--- | :--- |
| `/simple/price?ids=usd-coin&vs_currencies=...` | Live `USDC` FX rates (`NGN`, `USD`, `EUR`, `GBP`, `PHP`, `CAD`) via `/api/rates` | 60s |
| `/onchain/simple/networks/solana/token_price/{addresses}` | Batched live USD prices for customer wallet SPL tokens via `/api/token-prices` | 20s |
| `/onchain/networks/solana/tokens/{address}/info` | Token verification metadata (`gt_verified`, `gt_score`) for Rug Shield (`/api/token-check`) | 30s |
| `/onchain/networks/solana/tokens/{address}/pools?page=1` | Live pool liquidity depth and 24h volatility for Rug Shield (`/api/token-check`) | 30s |
| `/onchain/networks/solana/tokens/{address}/top_holders` | Top-10 holder concentration check for Rug Shield (/api/token-check) | 60s server TTL |

**Data by Coingecko API**

---

## Solana Integration

- **Jupiter Swap V2 (`/swap/v2/order` & `/execute`):** Atomically swaps any customer-held SPL token or `SOL` directly to the merchant's `USDC` account in a single signed `VersionedTransaction`.
- **Direct SPL USDC Settlement:** Uses `@solana/spl-token` (`createAssociatedTokenAccountIdempotentInstruction` + `createTransferCheckedInstruction`) when the customer already holds `USDC`.
- **Wallet Adapter & Live Balances:** Uses `@solana/wallet-adapter-react` (Phantom, Solflare, Wallet Standard) and `@solana/web3.js` (`getBalance`, `getParsedTokenAccountsByOwner`) across `TOKEN_PROGRAM_ID` and `TOKEN_2022_PROGRAM_ID`.
- **On-Chain Freeze Authority Check:** Queries `getParsedAccountInfo` in `lib/rug-shield.ts` to flag active `freezeAuthority` mints as `RED`.
- **Solana Actions & Blinks v2.1.3:** Exposes `/actions.json` and `/api/actions/pay` with `Access-Control-Allow-Origin: *`, `X-Action-Version: 2.1.3`, and `X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`.

---

## Screenshots

| Merchant Invoice Creator (`/`) | Customer Checkout (`/pay`) |
| :---: | :---: |
| ![Merchant Invoice Creator](docs/screenshots/merchant-invoice.png) | ![Customer Checkout](docs/screenshots/customer-checkout.png) |

| Rug Shield `GREEN` (Safe to Pay) | Rug Shield `RED` (Blocked) |
| :---: | :---: |
| ![Rug Shield Green](docs/screenshots/checkout-green.png) | ![Rug Shield Red](docs/screenshots/checkout-red.png) |

---

## Post-Hackathon Roadmap

- **Persistent Invoice Ledger & Webhooks:** Store paid/unpaid invoice states with on-chain signature verification and webhook notifications for e-commerce stores.
- **Downloadable PDF Receipts:** Generate tax-ready PDF payment receipts stamped with exact CoinGecko FX rates and Solana transaction signatures.
- **Local Fiat Off-Ramp Bridges:** One-click `USDC` → local bank payout integrations (`NGN`, `EUR`, `PHP`) directly from the merchant settlement screen.

## Cache TTL Notes

Cache behavior in code: /api/rates returns s-maxage=60 and stale-while-revalidate=30; /api/token-prices returns 20/10 seconds; /api/token-check returns 30/15 seconds. CoinGecko requests additionally use server TTLs of 20–60 seconds. These headers are route-specific.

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
# ParSettle

**Zero-jargon local-currency Solana checkout with real-time CoinGecko Rug Shield and instant USDC settlement.**

> **Live Demo:** https://parsettle.vercel.app  
> **Built from scratch** for the **CoinGecko × Superteam Long Tail Solana Hackathon — Consumer Apps Track (Dec 2026)**.

---

## The Problem: The Everyday Stress of Getting Paid in Crypto

Most crypto payment tools look like trading terminals — token mints, slippage sliders, and liquidity charts that intimidate everyday shoppers. **ParSettle** is built around a single consumer-grade question: *"Could someone new to crypto use it without help?"*

- **For Merchants & Freelancers (`NGN`, `EUR`, `GBP`, `PHP`, `CAD`, `USD`):** Pricing in local currency means constantly doing manual FX math, chasing clients to swap into `USDC` first, or risking getting paid in a volatile, illiquid token that loses value the moment you try to cash out.
- **For Customers & First-Time Users:** People often hold `SOL`, `JUP`, `BONK`, or other SPL tokens instead of `USDC`. Being forced to leave checkout, open a DEX, decode slippage/liquidity jargon, and swap manually causes abandoned payments and costly mistakes.
- **How ParSettle Removes the Stress:** Merchants price in their own currency and settle in `USDC`. Customers pay with any token they already hold—while CoinGecko's live on-chain data runs an invisible **Rug Shield** that translates complex token risk into one plain-English `GREEN`, `YELLOW`, or `RED` answer.

---

## How to Use the Live App (`https://parsettle.vercel.app`)

Follow this quick walkthrough in under 60 seconds:

### For Merchants (Create an Invoice in 10 Seconds)
1. Open [https://parsettle.vercel.app](https://parsettle.vercel.app).
2. Choose your local currency (`NGN`, `USD`, `EUR`, `GBP`, `PHP`, or `CAD`) and enter the amount (e.g., `₦50,000`). ParSettle fetches the live `USDC` equivalent via CoinGecko Pro API.
3. Connect your Solana wallet (or paste your Solana address) and add an optional item note.
4. Copy the generated **Checkout Link**, **QR Code**, or **Solana Blink** and send it to your customer.

### For Customers (Pay With Any Token, Zero Jargon)
1. Open the merchant's `/pay` link (or scan the QR code / open the Solana Blink).
2. Connect Phantom or Solflare to see your live `SOL` and SPL token balances.
3. Select any token you want to pay with. ParSettle's **Rug Shield** instantly checks live CoinGecko liquidity, verification, holder concentration, and on-chain freeze authority:
   - **GREEN:** Safe to pay — click **Pay Now** to swap atomically via Jupiter Swap V2 and settle `USDC` directly to the merchant.
   - **YELLOW:** Thin market depth — see the plain-English conversion warning before deciding.
   - **RED:** Unsafe or unlisted token — blocked automatically so neither side gets burned.

> **Quick Judge Test Tip:** You can test the live **Rug Shield** immediately via `/api/token-check` or on `/pay` by comparing a verified liquid token like **JUP** (`JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN` -> `GREEN`) against an unlisted mint (`JUPyiwrYJF3MLUTXZerAtvZr7A76bJKA2T7NAszzCTJJ` -> `RED`).

---

## Screenshots

| Merchant Invoice Creator (`/`) | Customer Checkout (`/pay`) |
| :---: | :---: |
| ![Merchant Invoice Creator](docs/screenshots/merchant-invoice.png) | ![Customer Checkout](docs/screenshots/customer-checkout.png) |

| Rug Shield `GREEN` (Safe to Pay) | Rug Shield `RED` (Blocked) |
| :---: | :---: |
| ![Rug Shield Green](docs/screenshots/checkout-green.png) | ![Rug Shield Red](docs/screenshots/checkout-red.png) |

---

## How Coingecko API is used

All exchange rates, token prices, and safety metrics are fetched live from the **CoinGecko Pro API** (`https://pro-api.coingecko.com/api/v3`) via server-side Next.js Route Handlers with 20–60s caching (zero hardcoded prices, zero mocks, and `COINGECKO_API_KEY` never leaves the server):

| Route | CoinGecko Endpoint | Purpose & Caching |
| :--- | :--- | :--- |
| [`/api/rates`](app/api/rates/route.ts) | `GET /simple/price?ids=usd-coin&vs_currencies=ngn,usd,eur,gbp,php,cad` | Live `USDC` local-currency exchange rates for invoice creation and checkout display (60s server cache). |
| [`/api/token-prices`](app/api/token-prices/route.ts) | `GET /onchain/simple/networks/solana/token_price/{addresses}` | Batched live USD prices for all SPL tokens held in the customer's connected wallet (20s server cache). |
| [`/api/token-check`](app/api/token-check/route.ts) | `GET /onchain/networks/solana/tokens/{address}/info`<br>`GET /onchain/networks/solana/tokens/{address}/pools`<br>`GET /onchain/networks/solana/tokens/{address}/top_holders`<br>`GET /onchain/simple/networks/solana/token_price/{address}` | Computes the deterministic **Rug Shield** (`GREEN` / `YELLOW` / `RED`) verdict from live pool liquidity, 24h volatility, CoinGecko verification (`gt_verified`, `gt_score`), and holder distribution (20–60s server cache). |

*Attribution: **"Data by Coingecko API"** is displayed on every checkout/safety card and in the global footer.*

---

## How Solana is used

- **Wallet Adapter & Live SPL Balances**: Uses `@solana/wallet-adapter-react` (`PhantomWalletAdapter`, `SolflareWalletAdapter`, Wallet Standard) with `@solana/web3.js` and `@solana/spl-token` to read native `SOL` (`getBalance`) and `TOKEN_PROGRAM_ID` / `TOKEN_2022_PROGRAM_ID` balances (`getParsedTokenAccountsByOwner`).
- **On-Chain Freeze Authority Check**: [`lib/rug-shield.ts`](lib/rug-shield.ts) queries `getParsedAccountInfo` on unverified mints and flags any active `freezeAuthority` as `RED`.
- **Atomic USDC Settlement**:
  - **Direct USDC**: Constructs an SPL `createAssociatedTokenAccountIdempotentInstruction` + `createTransferCheckedInstruction` transfer directly to the merchant's `USDC` Associated Token Account.
  - **Any Other SPL Token / SOL**: Proxies **Jupiter Swap V2** (`https://api.jup.ag/swap/v2/order` and `/execute`) with `receiver` set to the merchant's Solana address so the customer signs one `VersionedTransaction` and the merchant settles in `USDC`.
- **Solana Actions & Blinks**: [`app/actions.json/route.ts`](app/actions.json/route.ts) and [`app/api/actions/pay/route.ts`](app/api/actions/pay/route.ts) implement the Solana Actions spec (`Access-Control-Allow-Origin: *`, `X-Action-Version: 2.1.3`, `X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`) with `OPTIONS` preflight returning HTTP `200`.

---

## Local Setup

1. **Clone & install dependencies**
   ```bash
   git clone https://github.com/JimmyOgb/parsettle.git
   cd parsettle
   npm install --legacy-peer-deps
   ```

2. **Configure environment variables**
   Copy [`.env.example`](.env.example) to `.env.local` and fill in your keys:
   ```bash
   cp .env.example .env.local
   ```
   - `COINGECKO_API_KEY=` — CoinGecko Pro API key (server-only)
   - `JUPITER_API_KEY=` — Jupiter Swap V2 API key (server-only)
   - `NEXT_PUBLIC_SOLANA_RPC_URL=https://api.mainnet-beta.solana.com`
   - `NEXT_PUBLIC_APP_URL=http://localhost:3000`

3. **Run locally**
   ```bash
   npm run dev
   ```
   Or build and start in production mode:
   ```bash
   npm run build && npm run start
   ```

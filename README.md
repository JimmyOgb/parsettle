# ParSettle

**Zero-jargon local-currency Solana checkout with real-time CoinGecko Rug Shield and instant USDC settlement.**

> **Live Demo:** https://parsettle.vercel.app  
> **Built from scratch** for the **CoinGecko × Superteam Long Tail Solana Hackathon — Consumer Apps Track (Dec 2026)**.

---

## Why ParSettle?

Most crypto payment tools look like trading terminals — token mints, slippage sliders, and liquidity charts that intimidate everyday shoppers. **ParSettle** is built around a single consumer-grade question: *"Could someone new to crypto use it without help?"*

- **Merchants** pick their everyday currency (`NGN`, `USD`, `EUR`, `GBP`, `PHP`, `CAD`), enter a price, and share a link, QR code, or Solana Blink. They always settle in `USDC`.
- **Customers** see the exact local price, connect their Solana wallet, pick any token they already hold, get a plain-English **Rug Shield** safety verdict (`GREEN`, `YELLOW`, or `RED`), and pay in one click.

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

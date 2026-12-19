# KRKN.BOT

Kraken top-of-book buy bot with real-time web dashboard. Automatically stays at the top of the buy order book on Kraken, cancels and re-places orders when outbid, with configurable max bid price and order size.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/kraken-bot run dev` — run the frontend dashboard (port 19887)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- Required env: `KRAKEN_API_KEY`, `KRAKEN_API_SECRET` — Kraken API credentials
- Required env (MEXC): `MEXC_API_KEY`, `MEXC_API_SECRET` — wajib untuk menjalankan MEXC bot
- Required env (AsterDex): `ASTER_USER`, `ASTER_SIGNER`, `ASTER_SIGNER_PRIVATE_KEY` — API Wallet (Agent) + private key; `ASTER_CHAIN` opsional (`Mainnet`/`Testnet`, default Mainnet). Private key HARUS milik API wallet, bukan main wallet.
- Required env (Gate.io): `GATE_API_KEY`, `GATE_API_SECRET` — API v4 key (halaman APIv4Keys), izin spot trade.
- Required env (KuCoin): `KUCOIN_API_KEY`, `KUCOIN_API_SECRET`, `KUCOIN_API_PASSPHRASE` — `KUCOIN_API_KEY_VERSION` opsional (`1`/`2`/`3`; default `2`). API key buatan baru di KuCoin adalah **v3** → set `KUCOIN_API_KEY_VERSION=3`.
- Optional env: `DATA_DIR` — folder tempat state bot (`state.json`) dan app settings (`app-settings.json`) disimpan. Default: `<cwd>/data`. Di VPS, set ke path persisten, misalnya `/opt/krkn-bot/data`.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- Frontend: React + Vite + Tailwind CSS + shadcn/ui
- Kraken: `kraken-api` npm package (REST API)
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — OpenAPI spec (source of truth for API contract)
- `artifacts/api-server/src/lib/krakenBot.ts` — Bot engine singleton (Kraken API + bot logic)
- `artifacts/api-server/src/routes/bot.ts` — Bot control routes
- `artifacts/api-server/src/routes/account.ts` — Account balance routes
- `artifacts/kraken-bot/src/` — React frontend dashboard

## Architecture decisions

- Bot state and app settings persist to local JSON files (`persistence.ts`, `appSettings.ts`), not a database or cloud storage. Directory is `DATA_DIR` (default `<cwd>/data`), created automatically if missing. This keeps the app portable between Replit and a VPS.
- Bot state is held in-memory as a singleton (`krakenBot`). Config and logs reset on server restart. No DB needed for the bot itself.
- Bot polls the order book every `checkIntervalMs` (default 3000ms). On each cycle: checks if our order is still open and still at top bid. If outbid and target price ≤ maxBidPrice, cancel + re-place 1 tick higher.
- Kraken pair format uses Kraken's internal naming: `XXBTZUSD` (BTC/USD), `XETHZUSD` (ETH/USD), `SOLUSD` (SOL/USD).
- `kraken-api` package has no TypeScript types — manual `.d.ts` added at `artifacts/api-server/src/types/kraken-api.d.ts`.
- Frontend polls bot status every 2s and order book every 2s via React Query `refetchInterval`.

## Product

- **Dashboard** (`/`): Real-time bot status, current active order position (AT TOP / OUTBID / NO ORDER), live order book (top 10 bids + asks), account balances, and color-coded activity log.
- **Settings** (`/settings`): Configure trading pair, order size, max bid price, tick size, check interval. Start/stop bot.

## User preferences

- UI in Indonesian language (labels, toasts, dialogs)
- Bot list layout preferred over grid cards
- Top navbar preferred over sidebar

## Roadmap

- **Multi-exchange support** (planned): same top-of-book buy bot strategy, but extended to other exchanges beyond Kraken (e.g. Indodax, Binance, OKX, etc.). Each exchange will have its own adapter/client, but share the same `BotManager` + polling + rate-limiter architecture. When adding a new exchange: create an exchange adapter interface so `KrakenBot` logic can be reused with a different API client underneath.

## Gotchas

- Kraken pair names use their internal format (e.g., `XXBTZUSD` not `XBT/USD`). Common pairs: `XXBTZUSD`, `XETHZUSD`, `SOLUSD`, `ADAUSD`.
- MEXC pair format: `BTCUSDT` (no separator). Price precision comes from `exchangeInfo` → `quotePrecision` (MEXC does not always expose a PRICE_FILTER).
- MEXC signs the full query string (including `timestamp`) with HMAC-SHA256 for every verb, including POST/DELETE.
- Telegram notifications are built from templates in `lib/telegram.ts` (`tgFill`, `tgStart`, `tgStop`, `tgCircuitBreaker`, `tgFatal`) — header `🔔 EXCHANGE · PAIR`, then structured lines. Always use `fmtPrice`/`fmtUsd`/`fmtQty` (small prices like 0.00001234 must never render as 0.00) and `tgEscape` for any exchange-provided text (raw `<`/`&` breaks Telegram HTML mode and silently drops the message).
- AsterDex uses EIP-712 signing (`ethers`) with an Agent/API wallet — NOT HMAC. Params are serialized in insertion order (never sorted) and signed with domain `AsterSignTransaction` / chainId 1666 (Mainnet) or 714 (Testnet). `exchangeInfo` ignores the `symbol` param and always returns all symbols, so precision lookup must match the symbol exactly.
- Gate.io signs `${method}\n/api/v4${path}\n${query}\n${sha512hex(body)}\n${timestampSec}` with HMAC-**SHA512** — 5 parts, query string on its **own line** (no `?`), path **must include `/api/v4`**. Headers `KEY`, `SIGN`, `Timestamp`. Pair format `BTC_USDT`. Min order value ≈ $3.
- KuCoin signs `${timestampMs}${METHOD}${path+query}${body}` with HMAC-SHA256 → base64. `KC-API-Passphrase` = base64(HMAC-SHA256(secret, passphrase)) for key v2/v3 (plain for v1) — **NOT AES** (secret may be any length). Header name used by both official SDKs is `KC-API-SIGN` (we also send `KC-API-SIGNATURE`); plus `KC-API-KEY-VERSION`. New KuCoin keys are **v3** → `KUCOIN_API_KEY_VERSION=3`. Pair format `BTC-USDT`. Use `api.kucoin.com` + `/api/v1/market/orderbook/level2_20` for depth (plain `level2` 404s).
- Always run `pnpm --filter @workspace/api-spec run codegen` after changing `openapi.yaml`.
- The `kraken-api` package resolves Promises (not callbacks) when called as `client.api(method, params)`.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

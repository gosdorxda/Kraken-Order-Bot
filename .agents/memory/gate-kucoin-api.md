---
name: Gate.io & KuCoin API integration
description: Signing schemes, pair formats, and endpoint quirks for Gate.io Spot v4 and KuCoin Spot v1
---

## Gate.io (Spot API v4)

- Base URL: `https://api.gateio.ws/api/v4`
- Pair format: **`BTC_USDT`** (underscore)
- Signing (HMAC-**SHA512**):
  ```
  signedString = `${method}\n${path+query}\n${sha512hex(body)}\n${timestampSec}`
  headers      = KEY, SIGN (hex HMAC-SHA512), Timestamp (seconds)
  ```
- Endpoints: depth `GET /spot/order_book?currency_pair=BTC_USDT&limit=N` → `{bids:[["p","q"]], asks:[...]}`;
  precision `GET /spot/currency_pairs/BTC_USDT` (`precision` = price dp, `amount_precision`);
  place `POST /spot/orders {currency_pair, side:"buy", type:"limit", account:"spot", price, amount}` → `{id}`;
  status `GET /spot/orders/{id}?currency_pair=` (`status` open/closed/cancelled, `left_amount`, `finish_as`);
  cancel `DELETE /spot/orders/{id}?currency_pair=`; open orders `GET /spot/orders?currency_pair=&status=open`;
  balance `GET /spot/accounts` → `[{currency, available, locked}]`.
- Tickers `GET /spot/tickers` include `highest_bid` / `lowest_ask` (2000+ pairs).
- Min order value ≈ **$3** (`min_quote_amount`). Errors: `{label, message}`.

## KuCoin (Spot REST v1)

- Base URL: `https://api.kucoin.com`
- Pair format: **`BTC-USDT`** (hyphen)
- Signing (HMAC-SHA256 → base64) + **passphrase**:
  ```
  stringToSign = `${timestampMs}${method}${path+query}${body}`
  headers = KC-API-Key, KC-API-Signature, KC-API-Timestamp, KC-API-Passphrase
  ```
  API key **v2** (default for new keys): passphrase must be **AES-256-ECB encrypted with the
  secret as key** (secret must be 32 bytes), sent base64 + header `KC-API-KEY-VERSION: 2`.
  Key v1 uses the plain passphrase. Env: `KUCOIN_API_KEY_VERSION` = `1|2`.
- Endpoints: depth `GET /api/v1/market/orderbook/level2_20?symbol=BTC-USDT`
  (plain `level2` **404s**; `level2_20`/`level2_100` work);
  precision `GET /api/v1/symbols` → exact match by `symbol` (`priceIncrement`, `baseIncrement`);
  place `POST /api/v1/orders {clientOid, side:"buy", symbol, type:"limit", price, size}` → `{orderId}`;
  status `GET /api/v1/orders/{id}` (`isActive`, `cancelExist`, `dealSize`);
  cancel `DELETE /api/v1/orders/{id}`; open orders `GET /api/v1/orders?status=active&symbol=`;
  balance `GET /api/v1/accounts` → filter `type === "trade"` (`currency`, `available`, `holds`).
- Response envelope `{code: 200000, data}`; `changeRate` in allTickers is a **ratio** (×100 for %).
- Min funds ≈ **0.1 USDT**.

## Bot files

`gateBot.ts` / `kucoinBot.ts` are generated from `mexcBot.ts` (same state machine, swapped client +
env names). Telegram prefixes: `[GT:` and `[KC:`.

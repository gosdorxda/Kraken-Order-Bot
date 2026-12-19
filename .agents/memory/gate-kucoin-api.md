---
name: Gate.io & KuCoin API integration
description: Signing schemes, pair formats, and endpoint quirks for Gate.io Spot v4 and KuCoin Spot v1
---

## Gate.io (Spot API v4)

- Base URL: `https://api.gateio.ws/api/v4`
- Pair format: **`BTC_USDT`** (underscore)
- Signing (HMAC-**SHA512**) — 5 baris dipisah `\n`:
  ```
  signedString = `${method}\n/api/v4${path}\n${query}\n${sha512hex(body)}\n${timestampSec}`
  ```
  **Path WAJIB menyertakan `/api/v4`** dan **query string di baris sendiri tanpa `?`**.
  Melanggar salah satunya → `INVALID_SIGNATURE: Signature mismatch`.
  headers = `KEY`, `SIGN` (hex HMAC-SHA512), `Timestamp` (detik).
- Endpoints: depth `GET /spot/order_book?currency_pair=BTC_USDT&limit=N` → `{bids:[["p","q"]], asks:[...]}`;
  precision `GET /spot/currency_pairs/BTC_USDT` (`precision` = price dp, `amount_precision`);
  place `POST /spot/orders {currency_pair, side:"buy", type:"limit", account:"spot", price, amount}` → `{id}`;
  status `GET /spot/orders/{id}?currency_pair=` (`status` open/closed/cancelled, `left_amount`, `finish_as`);
  cancel `DELETE /spot/orders/{id}?currency_pair=`; open orders `GET /spot/orders?currency_pair=&status=open`;
  balance `GET /spot/accounts` → `[{currency, available, locked}]`.
- Tickers `GET /spot/tickers` include `highest_bid` / `lowest_ask` (2000+ pairs).
- Min order value ≈ **$3** (`min_quote_amount`). Errors: `{label, message}`.
- **Order model (per SDK resmi):** `status` = `open|closed|cancelled`; `finish_as` = `open|filled|cancelled|stp|ioc|poc|...`;
  jumlah terisi = **`filled_amount`** (base), sisa = **`left`** — BUKAN `left_amount`.
  Bug pernah terjadi: membaca `left_amount` (tidak ada) → `amount - 0` → order yang
  dibatalkan (step-down) dianggap full fill → fill palsu + notif Telegram.
  Aturan sekarang: `reason: "filled"` HANYA jika `finish_as === "filled"`.

## KuCoin (Spot REST v1)

- Base URL: `https://api.kucoin.com`
- Pair format: **`BTC-USDT`** (hyphen)
- Signing (HMAC-SHA256 → base64) + **passphrase**:
  ```
  stringToSign = `${timestampMs}${METHOD}${path+query}${body}`
  KC-API-SIGN        = base64(HMAC-SHA256(secret, stringToSign))
  KC-API-PASSPHRASE  = base64(HMAC-SHA256(secret, passphrase))   ← v2/v3
                        passphrase polos                            ← v1
  ```
  **Passphrase BUKAN AES** (kesalahan awal; membuat error "secret harus 32 byte").
  Secret boleh panjang berapa pun (mis. 36 karakter).
  Header signature yang dipakai SDK resmi (node & python) = `KC-API-SIGN`; kita juga
  mengirim `KC-API-SIGNATURE` dengan nilai sama. Tambah `KC-API-KEY-VERSION: 2|3`.
  **API key buatan baru di KuCoin = v3** → set `KUCOIN_API_KEY_VERSION=3`.
- Endpoints: depth `GET /api/v1/market/orderbook/level2_20?symbol=BTC-USDT`
  (plain `level2` **404s**; `level2_20`/`level2_100` work);
  precision `GET /api/v1/symbols` → exact match by `symbol` (`priceIncrement`, `baseIncrement`);
  place `POST /api/v1/orders {clientOid, side:"buy", symbol, type:"limit", price, size}` → `{orderId}`;
  status `GET /api/v1/orders/{id}` (`isActive`, `cancelExist`, `dealSize`);
  cancel `DELETE /api/v1/orders/{id}`; open orders `GET /api/v1/orders?status=active&symbol=`;
  balance `GET /api/v1/accounts` → filter `type === "trade"` (`currency`, `available`, `holds`).
- Response envelope `{code: "200000", data}` — **`code` adalah STRING**, bandingkan dengan `String(code)`.
  `changeRate` di allTickers adalah rasio (×100 untuk %).
- Min funds ≈ **0.1 USDT**.

## Verifikasi signing (tanpa kredensial)

`scripts/verify-sign.ts` pernah dipakai untuk cross-check: stub `fetch`, capture header,
bandingkan dengan formula SDK resmi — KuCoin (sig + passphrase) dan Gate (dengan/tanpa query)
semua cocok.

## Bot files

`gateBot.ts` / `kucoinBot.ts` are generated from `mexcBot.ts` (same state machine, swapped client +
env names). Telegram prefixes: `[GT:` and `[KC:`.

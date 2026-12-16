---
name: AsterDex (Aster) API signing
description: V3 authentication uses EIP-712 signatures with an Agent/API wallet, not HMAC API keys
---

## Two versions

- **V1** — classic `X-MBX-APIKEY` + HMAC SHA256. **New V1 keys can no longer be created**
  (cutoff 2026-03-25); existing keys keep working.
- **V3** — recommended. Uses **Agent (API Wallet) + EIP-712 signature**. Requires a wallet
  private key in the bot.

## Base URLs

| Purpose | URL |
|---|---|
| Spot V3 REST | `https://sapi.asterdex.com` |
| Futures V3 REST | `https://fapi.asterdex.com` |

Public endpoints need no auth (verified working): `/api/v3/depth`, `/api/v3/exchangeInfo`,
`/api/v3/ticker/24hr`.

## V3 request flow (from official demo `demo/aster-code.py`)

1. Build params map. Add:
   - `asterChain` = `Mainnet` (or `Testnet`)
   - `user` = main wallet address
   - `signer` = agent/API wallet address (only when signing as an agent)
   - `nonce` = microsecond timestamp, strictly increasing (100 max retained per agent)
2. Serialize as `k1=v1&k2=v2&...` in **insertion order** (do NOT sort).
3. Sign the serialized string with EIP-712:

```
domain = { name: 'AsterSignTransaction', version: '1',
           chainId: 1666 (Mainnet) | 714 (Testnet),
           verifyingContract: '0x0000000000000000000000000000000000000000' }
types  = { Message: [{ name: 'msg', type: 'string' }] }
primaryType = 'Message'
message = { msg: <serialized query string> }
```

4. Append `&signature=<65-byte hex sig>` to the URL, send params as
   `application/x-www-form-urlencoded`.

Main-wallet (non-agent) actions use a **different** scheme: dynamic EIP-712 type built from
the params, `chainId: 56`, plus `signatureChainId: 56`, params sent in the body instead of
the query string.

## Agent permissions

`POST /fapi/v3/approveAgent` with `canSpotTrade`, `canPerpTrade`, `canWithdraw` flags.
**Spot trading needs `canSpotTrade: true`.**

## Gotchas

- Authenticated Spot/Futures V3 endpoints return
  `{"code":-5050,"msg":"This function can only be used after deposit"}`
  until the main wallet has made a deposit.
- `depth` only accepts specific limits — `limit=3` returns
  `{"code":-4021,"msg":"3 is not valid depth limit"}`. Use 5/10/20/50/100.
- `exchangeInfo` gives `pricePrecision` AND `PRICE_FILTER.tickSize` (cleaner than MEXC).
- Symbol universe is small (~80 spot symbols vs 229 tickers).
- Never trade symbols starting with `TEST` — internal testing only.

---
name: Mode smart — batas atas dinamis dari harga DEX
description: strategy=smart (Kraken). Top-of-book dengan maxBid = hargaJupiter × (1 − gap%). Adapter harga, pause saat basi.
---

## Konsep (disepakati)

Untuk arbitrase beli-CEX-jual-DEX (contoh: beli EAT di Kraken, jual di Jupiter).
`maxBidPrice` tidak lagi angka tetap — dihitung tiap siklus:

```
maxBid dinamis = hargaReferensi × (1 − minGapPct/100)
```

Contoh: Jupiter 0.00078912, gap 10% → max 0.000710208. Top bid 0.00055555 →
bot pasang 0.00055655. Kalau di-outbid, naik 1 tick — tapi tidak melewati max.

## Aturan

1. **Top-of-book selalu** (deteksi tembok HANYA info di log, tidak mengubah posisi).
2. maxBid dinamis **ikut naik/turun** harga referensi, tanpa batas tambahan.
3. Target (topBid + tick) > maxBid dinamis → **pause** (cancel order aktif).
4. Harga referensi basi > `maxStaleMinutes` (default 60) → **pause + alert Telegram**;
   order aktif dibatalkan. Tidak otomatis start ulang setelah pulih — Start manual.
5. Fetch harga gagal → pakai harga terakhir yang berhasil ( dicek usianya ).
   Belum pernah berhasil sama sekali → siklus dilewati.

## Sumber harga — adapter pattern

`priceAdapter.ts`: interface `PriceAdapter { name; getPrice({tokenMint}) }`.
Implementasi pertama: **JupiterPriceAdapter**.

**PENTING — endpoint Jupiter yang benar:**
`GET https://api.jup.ag/price/v3?ids=<mint>` (bukan `lite-api.jup.ag/price/v2`
— itu sudah 404). Respons **flat**: `{ "<mint>": { usdPrice, blockId, ... } }`,
bukan bersarang di `data`. Token tanpa harga andal **dihilangkan** dari respons.
Cache per mint 30 detik (di adapter) supaya tidak menghabiskan kuota API.

## Implementasi

- `BotConfig` (krakenBot.ts): `priceAdapter`, `tokenMint`, `minGapPct`, `maxStaleMinutes`.
- `krakenBot.ts`: `runSmartCycle()` + `cancelTrackedOrderKraken()`; state
  `lastRefPrice` (untuk cek usia) & `pausedForStalePrice` (agar alert tidak dobel).
- Endpoint `GET /api/price/test?adapter=&mint=` → dipakai tombol **Test Fetch**
  di modal (validasi harga sebelum bot disimpan).
- Frontend: opsi Smart hanya untuk **Kraken**; panel field Smart muncul saat dipilih.

## Verifikasi

- 6 kasus logika (contoh pemilik, ref naik, ref anjlok, outbid sampai batas) — PASS.
- Endpoint test fetch: SOL → $61.03; mint invalid → 502.

## Exchange

Hanya **Kraken** untuk saat ini (permintaan pemilik proyek).
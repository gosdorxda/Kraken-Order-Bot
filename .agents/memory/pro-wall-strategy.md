---
name: Mode pro — ikuti tembok bid (wall)
description: Strategi alternatif bot (strategy=pro) yang dipasang 1 tick di atas tembok bid, bukan top-of-book. Saat ini hanya MEXC.
---

## Konsep (disepakati bersama pemilik proyek)

Bot **tidak** mengejar bid tertinggi. Ia mencari **tembok bid** (level dengan volume
besar) di rentang `[minBidPrice, maxBidPrice]`, lalu pasang **1 tick di atas tembok
teratas**. Tanpa tembok → duduk di `minBidPrice`.

Alasan: di contoh nyata, top bid 0.0936 tapi bid dari 0.0936–0.0841 tipis (13–15 coin),
sedangkan support nyata ada di 0.0840 (12.274 coin). Mode default pasang di 0.0937;
mode pro pasang di 0.0841 — **~10% lebih murah** dengan tembok sebagai bantalan.

Trade-off yang disadari: harga lebih bagus, **peluang terisi lebih kecil** (harus
menunggu harga turun ke level tembok). Cocok untuk akumulasi sabar + one-shot.

## Aturan final

1. **Buang volume order sendiri** dari depth sebelum deteksi tembok — kalau tidak,
   order sendiri (≥ ambang) terbaca sebagai tembok → loop naik 1 tick tiap siklus.
2. Tembok = level bid dengan `vol >= wallThreshold` DAN `price` di `[minBid, maxBid]`.
3. Ada tembok → target = `tembok_teratas + tick`, **dibatasi `maxBid`** (clamp).
4. Tidak ada tembok → target = `minBid`.
5. Tembok tepat di minBid → target = minBid + tick (konsisten "1 tick di atas tembok").
6. Tembok di atas maxBid atau di bawah minBid → **diabaikan** (turun ke minBid
   kalau tidak ada tembok valid lain).
7. Di-outbid → **tidak ikut menaik** (posisi ditentukan tembok, bukan persaingan).
8. Tembok bergerak ke mana pun dalam rentang → langsung ikut pindah
   (tanpa cooldown/histeresis — keputusan pemilik proyek untuk v1).
9. `oneShotMode` & circuit breaker tetap berlaku (ditangani `runCycle`).
10. `holdAtMax` **tidak relevan** di mode pro — toggle disembunyikan di form.

## Implementasi

- `BotConfig` (krakenBot.ts): `strategy?: "default" | "pro"`, `minBidPrice?`, `wallThreshold?`.
- `mexcBot.ts`: cabang `if (this.config.strategy === "pro") await this.runProCycle(...)`
  dipanggil **sebelum** blok step-down/hold-at-max; `runProCycle` berisi seluruh aturan.
- Field baru juga masuk `openapi.yaml` (`BotConfig` + `BotConfigInput`) → codegen Orval.
- `routes/bots.ts` PUT config meneruskan `strategy/minBidPrice/wallThreshold`.
- Frontend: pilihan strategi (Default / Pro) di modal Add Bot, hanya tampil saat
  exchange = MEXC; field min bid + ambang tembok hanya tampil saat pro.
- Chip `pro` ditampilkan di kartu bot.

## Verifikasi

9 kasus uji logika (tembok di dalam/di luar rentang, clamp max, order sendiri
dikecualikan, multi-tembok pilih teratas) — semua lolos.

## Exchange lain

Didukung: **MEXC**, **Kraken**, **Gate.io**, **KuCoin**, dan **XT.com**.
Belum: Aster.

Untuk MEXC / Gate / KuCoin / XT (dan Aster) — `cancelTrackedOrder`,
`effectivePriceDecimals`, dan `recordOpenOrderFills`-nya **identik**, jadi
`runProCycle` bisa disalin apa adanya dari `mexcBot.ts`.

Catatan XT: `client.getOrder(orderId)` dan `client.cancelOrder(orderId)` **tidak
menerima `pair`** (beda dari MEXC/Gate/KuCoin) — tapi perbedaan itu ada di dalam
`cancelTrackedOrder` masing-masing bot, bukan di `runProCycle`, jadi `runProCycle`
tetap sama persis.

Perbedaan implementasi Kraken (yang membuatnya tidak bisa sekadar di-kloning dari MEXC):
- Format harga pakai `decimalPlaces(tickSize)` — Kraken tidak punya `effectivePriceDecimals`.
- Cancel order pakai `cancelOrder(txid)` lokal + **wajib** `invalidateOpenOrdersCache()`
  setelahnya (Kraken memakai cache OpenOrders bersama antar bot).
- Cek status order pakai `checkOrderOpen(txid)`, bukan `client.getOrder(id, pair)`.
- Pair format Kraken (`XXBTZUSD`), volume dalam satuan coin seperti biasa.
- Deteksi partial fill saat order open sudah ditangani `processNewTradesForOrder`
  (berbasis trade-id), bukan `recordedFillQty`.

Untuk exchange lain (XT/Aster/Gate/KuCoin): duplikasi cabang `runProCycle` dari
`mexcBot.ts` (struktur 5 bot itu identik), atau ekstrak ke modul bersama.

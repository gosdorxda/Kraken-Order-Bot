---
name: Partial fill saat order masih open
description: Bot harus memeriksa executedQty setiap siklus meski order masih open, dengan tracker kumulatif per order
---

## Bug (ditemukan dari laporan pengguna)

`runCycle` hanya memanggil `recordFill` saat order **tidak lagi open** (filled) atau
saat **dibatalkan** (`cancelTrackedOrder`). Akibatnya partial fill pada order yang
**masih open** tidak pernah terdeteksi:

- Bot diam di harga → order partial terisi → **tidak ada notif** (orderStatus.isOpen = true → return)
- Bot pindah harga (step-down/outbid) → order dibatalkan → `cancelTrackedOrder` melihat
  `executedQty` → **baru notif muncul** (terlambat, dan hanya karena cancel)

## Solusi (diterapkan di xt/mexc/aster/gate/kucoinBot)

1. Field `recordedFillQty: number` — volume kumulatif yang SUDAH dilaporkan untuk order berjalan.
   Reset ke 0 setiap kali order baru dipasang (`this.currentOrderVolume = ...`).
2. Helper `recordOpenOrderFills(executedQty)` — di cabang `isOpen`:
   - jika `exec > recordedFillQty` → catat **selisihnya** saja (`newQty = exec - recorded`), tandai partial
   - update `recordedFillQty = exec`
   - Dipanggil dengan `await` sebelum pengecekan `myOrderIsAtTop`.
3. Volume selisih dibersihkan dengan `cleanQty()` (telegram.ts) — pengurangan float
   menghasilkan `0.29999999999999993`, jangan dibiarkan masuk notif.

## Mengapa kumulatif + selisih

Exchange melaporkan `executedQty` **kumulatif** (bukan per siklus). Tanpa tracker,
siklus berikutnya akan mengirim ulang notif untuk bagian yang sama (dobel). Dengan
selisih, tiap bagian fill dilaporkan tepat satu kali, termasuk saat order akhirnya
penuh (bagian terakhir = `exec - recorded`).

## KrakenBot berbeda

Kraken sudah menangani ini sejak awal via `processNewTradesForOrder(orderId)`
(membaca daftar trade dari QueryOrders dengan `trades: true`, memakai `seenTradeIds`
untuk dedup). **Jangan** tambahkan `recordedFillQty` ke KrakenBot — mekanismenya sudah ada.

## Verifikasi

Simulasi siklus: executedQty `0,0,0.4,0.4,0.4,0.7,0.7,1.0` → tepat 3 notif
(+0.4, +0.3, +0.3), total 1.0, tanpa dobel.

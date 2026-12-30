import { getPriceAdapter, type ReferencePrice } from "./priceAdapter";
import KrakenClient from "kraken-api";
import { logger } from "./logger";
import { krakenRateLimiter } from "./krakenRateLimiter";
import { sendTelegramEvent, tgStart, tgStop, tgFatal, tgCircuitBreaker, tgFill, tgMessage } from "./telegram.js";

export interface BotConfig {
  pair: string;
  orderSize: string;
  maxBidPrice: string;
  tickSize: string;
  checkIntervalMs: number;
  oneShotMode: boolean;
  holdAtMax?: boolean;
  maxConsecutiveErrors: number;
  exchange?: "kraken" | "xt" | "mexc" | "aster" | "gate" | "kucoin";
  /**
   * Strategi bot:
   *  - "default": top-of-book — pasang 1 tick di atas bid tertinggi.
   *  - "pro": ikuti tembok bid (wall). Pasang 1 tick di atas tembok TERATAS yang
   *           berada di rentang [minBidPrice, maxBidPrice]; tanpa tembok →
   *           duduk di minBidPrice. Saat ini hanya didukung MEXC.
   */
  strategy?: "default" | "pro" | "smart";
  /** Mode pro: harga bid terendah yang boleh dipasang. */
  minBidPrice?: string;
  /** Mode pro: volume minimum level bid untuk dianggap tembok (coin). */
  wallThreshold?: string;
  /**
   * Mode smart: top-of-book dengan batas atas DINAMIS dari harga referensi DEX.
   * maxBid = refPrice × (1 − minGapPct/100). Harga referensi diambil dari
   * priceAdapter (default: Jupiter). Harga basi > maxStaleMinutes → pause + alert.
   */
  priceAdapter?: string;
  tokenMint?: string;
  minGapPct?: string;
  maxStaleMinutes?: number;
  /**
   * Mode smart (varian tembok): ambang pesaing. Pesaing di atas posisi bot
   * dengan volume < nilai ini DIABAIKAN (tidak ikut naik). Pesaing >= nilai ini
   * dan masih di bawah max dinamis baru diikuti.
   */
  rivalThreshold?: string;
  /**
   * Mode pro / smart-tembok: berapa level order book yang diambil untuk mencari
   * tembok. Default 100. Naikkan kalau banyak bid kecil bertumpuk di atas max bid
   * sampai tembok di rentang terdorong keluar dari depth (gejala: bot terus
   * fallback ke min bid padahal tembok terlihat di order book).
   */
  depthLevels?: number;
  /** Default batas usia harga: 10 menit. Cukup toleran untuk gangguan API sesaat,
   *  tapi cukup cepat untuk token kecil yang bisa dump dalam hitungan menit. */
}

export interface BotLog {
  id: number;
  timestamp: string;
  level: "info" | "warn" | "error" | "success";
  message: string;
  data: string | null;
}

export interface FillRecord {
  id: number;
  pair: string;
  orderId: string;
  price: string;
  volume: string;
  timestamp: string;
  partial?: boolean;
  tradeId?: string;
}

export interface BotStatus {
  running: boolean;
  currentOrderId: string | null;
  currentOrderPrice: string | null;
  currentOrderVolume: string | null;
  topBidPrice: string | null;
  topBidOwner: "bot" | "other" | "none";
  cycleCount: number;
  lastAction: string | null;
  lastActionAt: string | null;
  circuitBreakerTripped: boolean;
  consecutiveErrors: number;
  /** Presisi harga pair (pair_decimals Kraken / dari exchange). Untuk format tampilan. */
  priceDecimals?: number | null;
  /** Mode smart: max bid dinamis terakhir (untuk tampilan di kartu bot). */
  dynamicMaxPrice?: string | null;
  /** Mode smart: harga referensi terakhir (USD per token). */
  refPrice?: string | null;
  /** Mode smart: kapan harga referensi terakhir berhasil diambil (ISO). */
  refPriceAt?: string | null;
}

// ─── Shared Kraken client ─────────────────────────────────────────────────────

const sharedClient: KrakenClient = (() => {
  const apiKey = process.env["KRAKEN_API_KEY"] ?? "";
  const apiSecret = process.env["KRAKEN_API_SECRET"] ?? "";
  return new KrakenClient(apiKey, apiSecret);
})();

// ─── Shared OpenOrders cache ──────────────────────────────────────────────────
// One OpenOrders API call is shared across all KrakenBot instances, refreshed
// every 5 seconds. Eliminates per-bot QueryOrders calls during normal polling:
// N calls per cycle → 1 shared call regardless of how many bots are running.

const OPEN_ORDERS_CACHE_TTL_MS = 5_000;

const openOrdersCache = {
  orders: {} as Record<string, unknown>,
  fetchedAt: 0,
  inFlight: null as Promise<Record<string, unknown>> | null,
};

function invalidateOpenOrdersCache(): void {
  openOrdersCache.fetchedAt = 0;
}

async function getOpenOrdersCached(): Promise<Record<string, unknown>> {
  const now = Date.now();
  if (now - openOrdersCache.fetchedAt < OPEN_ORDERS_CACHE_TTL_MS) {
    return openOrdersCache.orders;
  }
  if (openOrdersCache.inFlight) return openOrdersCache.inFlight;
  openOrdersCache.inFlight = krakenRateLimiter
    .enqueue(() => (sharedClient as any).api("OpenOrders", {}), "OpenOrders(cache)")
    .then((resp: any) => {
      openOrdersCache.orders = (resp.result?.open ?? {}) as Record<string, unknown>;
      openOrdersCache.fetchedAt = Date.now();
      openOrdersCache.inFlight = null;
      return openOrdersCache.orders;
    })
    .catch((err: unknown) => {
      openOrdersCache.inFlight = null;
      throw err;
    });
  return openOrdersCache.inFlight;
}

export async function fetchOrderBook(
  pair: string,
  depth = 15
): Promise<{ bids: { price: string; volume: string }[]; asks: { price: string; volume: string }[] }> {
  const resp: any = await krakenRateLimiter.enqueue(
    () => (sharedClient as any).api("Depth", { pair, count: depth }),
    `Depth(${pair})`
  );
  const data = resp.result[Object.keys(resp.result)[0]];
  return {
    bids: (data.bids as [string, string][]).map(([price, volume]) => ({ price, volume })),
    asks: (data.asks as [string, string][]).map(([price, volume]) => ({ price, volume })),
  };
}

export async function fetchBalance(): Promise<Record<string, string>> {
  const resp: any = await krakenRateLimiter.enqueue(
    () => (sharedClient as any).api("Balance", {}),
    "Balance"
  );
  return resp.result as Record<string, string>;
}

export async function fetchLockedZusd(): Promise<string> {
  const resp: any = await krakenRateLimiter.enqueue(
    () => (sharedClient as any).api("OpenOrders", {}),
    "OpenOrders(balance)"
  );
  const orders: Record<string, any> = resp.result?.open ?? {};
  let locked = 0;
  for (const order of Object.values(orders)) {
    if (order.descr?.type !== "buy") continue;
    if (!String(order.descr?.pair ?? "").endsWith("USD")) continue;
    const price     = parseFloat(order.descr?.price ?? "0");
    const vol       = parseFloat(order.vol      ?? "0");
    const volExec   = parseFloat(order.vol_exec ?? "0");
    const remaining = vol - volExec;
    if (remaining > 0 && price > 0) locked += remaining * price;
  }
  return locked.toFixed(4);
}

/**
 * Cancel ALL open buy orders on Kraken for the given pairs in one shot.
 * Call this ONCE in BotManager before starting any bots so rolling restarts
 * cannot leave orphan orders behind.
 */
export async function cancelAllOpenBuyOrders(pairs: string[]): Promise<void> {
  const pairSet = new Set(pairs);
  try {
    const resp: any = await krakenRateLimiter.enqueue(
      () => (sharedClient as any).api("OpenOrders", {}),
      "OpenOrders(startup-cleanup)"
    );
    const orders: Record<string, any> = resp.result?.open ?? {};
    const toCancel = Object.entries(orders).filter(
      ([, o]) => o.descr?.type === "buy" && pairSet.has(o.descr?.pair)
    );
    if (toCancel.length === 0) return;
    process.stderr.write(`[startup] Cancelling ${toCancel.length} stale open buy order(s) for pairs: ${pairs.join(", ")}\n`);
    for (const [txid] of toCancel) {
      try {
        await krakenRateLimiter.enqueue(
          () => (sharedClient as any).api("CancelOrder", { txid }),
          `CancelOrder(${txid})`
        );
        process.stderr.write(`[startup] Cancelled stale order ${txid}\n`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/unknown order/i.test(msg)) {
          process.stderr.write(`[startup] Failed to cancel ${txid}: ${msg}\n`);
        }
      }
    }
  } catch (err) {
    process.stderr.write(`[startup] cancelAllOpenBuyOrders failed: ${String(err)}\n`);
  }
}

/**
 * Emergency: cancel ALL open buy orders on Kraken across ALL pairs.
 * No pair filter — nuclear option for when the user needs to stop everything.
 * Returns count of orders cancelled.
 */
export async function emergencyCancelAllKrakenBuyOrders(): Promise<{ cancelled: number }> {
  let cancelled = 0;
  try {
    const resp: any = await krakenRateLimiter.enqueue(
      () => (sharedClient as any).api("OpenOrders", {}),
      "OpenOrders(emergency)"
    );
    const orders: Record<string, any> = resp.result?.open ?? {};
    const toCancel = Object.entries(orders).filter(([, o]) => o.descr?.type === "buy");
    if (toCancel.length === 0) return { cancelled: 0 };
    for (const [txid] of toCancel) {
      try {
        await krakenRateLimiter.enqueue(
          () => (sharedClient as any).api("CancelOrder", { txid }),
          `CancelOrder(emergency:${txid})`
        );
        cancelled++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/unknown order/i.test(msg)) {
          process.stderr.write(`[emergency] Failed to cancel ${txid}: ${msg}\n`);
        }
      }
    }
  } catch (err) {
    process.stderr.write(`[emergency] emergencyCancelAllKrakenBuyOrders failed: ${String(err)}\n`);
  }
  return { cancelled };
}

export interface MarketTicker {
  pair: string;
  displayName: string;
  bid: string;
  ask: string;
  last: string;
  open24h: string;
  change24h: number;
  spread: string;
  spreadPct: number;
  volume24h: string;
  high24h: string;
  low24h: string;
}

// ─── Presisi pair (pair_decimals dari Kraken) ───────────────────────────────────
//
// Kraken MENOLAK order kalau harga punya lebih desimal dari pair_decimals
// ("Invalid price: ... price can only be specified up to N decimals").
// Presisi ini berbeda tiap pair, jadi WAJIB diambil dari exchange — bukan
// dari tickSize yang diisi user (bisa salah / terlalu presisi).

const pairDecimalsCache = new Map<string, { dp: number; lotDp: number; fetchedAt: number }>();
const PAIR_DECIMALS_TTL_MS = 3600_000; // presisi pair jarang berubah — cache 1 jam

/**
 * Ambil presisi harga & volume untuk satu pair Kraken dari AssetPairs.
 * Return null kalau pair tidak ditemukan / API gagal (pemanggil fallback ke tickSize).
 */
export async function fetchKrakenPairPrecision(pair: string): Promise<{ priceDecimals: number; lotDecimals: number } | null> {
  const cached = pairDecimalsCache.get(pair);
  const now = Date.now();
  if (cached && now - cached.fetchedAt < PAIR_DECIMALS_TTL_MS) {
    return { priceDecimals: cached.dp, lotDecimals: cached.lotDp };
  }

  try {
    const resp: any = await krakenRateLimiter.enqueue(
      () => (sharedClient as any).api("AssetPairs", { pair }),
      `AssetPairs(${pair})`
    );
    const result = resp?.result ?? {};
    // Kraken bisa mengembalikan hasil di bawah key yang berbeda dari input
    // (mis. input "EATUSD" tapi key "EATUSD" atau alternatif). Ambil entry pertama.
    const info = Object.values(result).find(
      (v: any) => v && typeof v === "object" && ("pair_decimals" in v || "lot_decimals" in v)
    ) as any;
    if (!info) return null;

    const dp = typeof info.pair_decimals === "number" ? info.pair_decimals : null;
    const lotDp = typeof info.lot_decimals === "number" ? info.lot_decimals : null;
    if (dp == null) return null;

    pairDecimalsCache.set(pair, { dp, lotDp: lotDp ?? 8, fetchedAt: now });
    return { priceDecimals: dp, lotDecimals: lotDp ?? 8 };
  } catch {
    return null;
  }
}

let marketCache: { data: MarketTicker[]; fetchedAt: number } | null = null;
const MARKET_CACHE_TTL_MS = 10_000;

export async function fetchMarket(): Promise<MarketTicker[]> {
  if (marketCache && Date.now() - marketCache.fetchedAt < MARKET_CACHE_TTL_MS) {
    return marketCache.data;
  }

  const pairsResp: any = await krakenRateLimiter.enqueue(
    () => (sharedClient as any).api("AssetPairs", {}),
    "AssetPairs"
  );

  const usdPairs = Object.entries(pairsResp.result as Record<string, any>).filter(
    ([, info]) =>
      info.status === "online" &&
      typeof info.wsname === "string" &&
      info.wsname.endsWith("/USD")
  );

  if (usdPairs.length === 0) return [];

  const pairNames = usdPairs.map(([name]) => name).join(",");
  const tickerResp: any = await krakenRateLimiter.enqueue(
    () => (sharedClient as any).api("Ticker", { pair: pairNames }),
    "Ticker(USD)"
  );

  const result: MarketTicker[] = [];
  for (const [krakenKey, info] of usdPairs) {
    const ticker = tickerResp.result[krakenKey];
    if (!ticker) continue;

    const bid = parseFloat(ticker.b[0]);
    const ask = parseFloat(ticker.a[0]);
    const spread = ask - bid;
    const mid = (bid + ask) / 2;
    const spreadPct = mid > 0 ? (spread / mid) * 100 : 0;
    const dp: number = (info as any).pair_decimals ?? 2;

    const lastPrice = parseFloat(ticker.c[0]);
    const openPrice = parseFloat(ticker.o);
    const change24h = openPrice > 0 ? ((lastPrice - openPrice) / openPrice) * 100 : 0;

    result.push({
      pair: krakenKey,
      displayName: (info as any).wsname as string,
      bid: ticker.b[0],
      ask: ticker.a[0],
      last: ticker.c[0],
      open24h: ticker.o,
      change24h: Math.round(change24h * 1000) / 1000,
      spread: spread.toFixed(dp),
      spreadPct: Math.round(spreadPct * 100000) / 100000,
      volume24h: (parseFloat(ticker.v[1]) * lastPrice).toFixed(0),
      high24h: ticker.h[1],
      low24h: ticker.l[1],
    });
  }

  marketCache = { data: result, fetchedAt: Date.now() };
  return result;
}

// ─── KrakenBot ────────────────────────────────────────────────────────────────

export class KrakenBot {
  readonly id: string;
  private config: BotConfig;
  private logs: BotLog[] = [];
  private logIdCounter = 0;
  private fills: FillRecord[] = [];
  private fillIdCounter = 0;
  private seenTradeIds = new Set<string>();
  private onPersist?: () => void;

  /** Mode smart: harga referensi terakhir yang BERHASIL diambil (untuk cek usia). */
  private lastRefPrice: ReferencePrice | null = null;
  /** Mode smart: apakah bot sudah di-pause karena harga referensi basi. */
  private pausedForStalePrice = false;
  /** Presisi harga dari Kraken (pair_decimals) — sumber acuan format harga. */
  private pairPriceDecimals: number | null = null;
  /** Mode smart: max bid dinamis terakhir (ref × (1 − gap)) untuk tampilan di UI. */
  private lastDynamicMax: string | null = null;
  /**
   * Jumlah desimal untuk memformat harga: pakai pair_decimals dari Kraken
   * (sumber sebenarnya), fallback ke desimal tickSize kalau belum ter-fetch.
   */
  private priceDp(): number {
    if (this.pairPriceDecimals != null) return this.pairPriceDecimals;
    return this.decimalPlaces(this.config.tickSize);
  }

  private async ensurePairPrecision(): Promise<void> {
    if (this.pairPriceDecimals != null) return;
    const prec = await fetchKrakenPairPrecision(this.config.pair);
    if (prec) {
      this.pairPriceDecimals = prec.priceDecimals;
      const tickDp = this.decimalPlaces(this.config.tickSize);
      if (tickDp > prec.priceDecimals) {
        this.addLog(
          "warn",
          `Presisi pair ${this.config.pair}: ${prec.priceDecimals} desimal (Kraken). Tick size kamu punya ${tickDp} desimal — harga akan dibulatkan ke ${prec.priceDecimals} desimal.`
        );
      }
    }
  }

  private running = false;
  private currentOrderId: string | null = null;
  private currentOrderPrice: string | null = null;
  private currentOrderVolume: string | null = null;
  private topBidPrice: string | null = null;
  private topBidOwner: "bot" | "other" | "none" = "none";
  private cycleCount = 0;
  private lastAction: string | null = null;
  private lastActionAt: string | null = null;
  private intervalHandle: ReturnType<typeof setInterval> | null = null;
  private consecutiveErrors = 0;
  private consecutiveInsufficientFunds = 0;
  private circuitBreakerTripped = false;
  private cycleRunning = false;

  constructor(id: string, config: BotConfig, onPersist?: () => void) {
    this.id = id;
    this.config = { ...config };
    this.onPersist = onPersist;
  }

  // ─── Public accessors ───────────────────────────────────────────────────────

  getConfig(): BotConfig {
    return { ...this.config };
  }

  setConfig(cfg: BotConfig): void {
    const pairChanged = cfg.pair !== this.config.pair;
    this.config = { ...cfg };
    // Kalau pair berubah, presisi dari pair lama tidak berlaku lagi.
    if (pairChanged) this.pairPriceDecimals = null;
  }

  getStatus(): BotStatus {
    return {
      running: this.running,
      currentOrderId: this.currentOrderId,
      currentOrderPrice: this.currentOrderPrice,
      currentOrderVolume: this.currentOrderVolume,
      topBidPrice: this.topBidPrice,
      topBidOwner: this.topBidOwner,
      cycleCount: this.cycleCount,
      lastAction: this.lastAction,
      lastActionAt: this.lastActionAt,
      circuitBreakerTripped: this.circuitBreakerTripped,
      consecutiveErrors: this.consecutiveErrors,
      priceDecimals: this.pairPriceDecimals,
      dynamicMaxPrice: this.lastDynamicMax,
      refPrice: this.lastRefPrice?.price ?? null,
      refPriceAt: this.lastRefPrice?.fetchedAt ?? null,
    };
  }

  getLogs(limit = 500): BotLog[] {
    return this.logs.slice(0, limit);
  }

  getLogIdCounter(): number {
    return this.logIdCounter;
  }

  loadLogs(logs: BotLog[], nextId: number): void {
    this.logs = [...logs];
    this.logIdCounter = nextId;
  }

  getFills(limit = 200): FillRecord[] {
    return this.fills.slice(0, limit);
  }

  getFillIdCounter(): number {
    return this.fillIdCounter;
  }

  loadFills(fills: FillRecord[], nextId: number): void {
    this.fills = [...fills];
    this.fillIdCounter = nextId;
  }

  getSeenTradeIds(): string[] {
    return Array.from(this.seenTradeIds);
  }

  loadSeenTradeIds(ids: string[]): void {
    this.seenTradeIds = new Set(ids);
  }

  // ─── Lifecycle ──────────────────────────────────────────────────────────────

  async start(): Promise<void> {
    if (this.running) return;
    if (!process.env["KRAKEN_API_KEY"] || !process.env["KRAKEN_API_SECRET"]) {
      this.addLog("error", "KRAKEN_API_KEY dan KRAKEN_API_SECRET wajib diisi. Tambahkan di Replit Secrets lalu restart server.");
      return;
    }
    this.running = true;
    this.circuitBreakerTripped = false;
    this.consecutiveErrors = 0;
    this.consecutiveInsufficientFunds = 0;
    this.cycleCount = 0;
    this.currentOrderId = null;
    this.currentOrderPrice = null;
    this.currentOrderVolume = null;
    this.addLog("info", `Bot started for pair ${this.config.pair}`, { config: this.config });
    void sendTelegramEvent("startStop", tgStart("kraken", this.config.pair));
    const jitter = Math.floor(Math.random() * this.config.checkIntervalMs);
    if (jitter > 0) {
      this.addLog("info", `Stagger: menunggu ${jitter}ms sebelum cycle pertama`);
      await new Promise<void>((resolve) => setTimeout(resolve, jitter));
    }
    if (!this.running) return;
    this.intervalHandle = setInterval(() => {
      this.runCycle().catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.addLog("error", "Cycle error (fatal)", msg);
        void sendTelegramEvent("circuitBreaker", tgFatal("kraken", this.config.pair, msg));
        this.stop();
      });
    }, this.config.checkIntervalMs);
    await this.runCycle();
  }

  async stop(): Promise<void> {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
    this.running = false;
    // Wait for any in-flight cycle to finish — prevents race condition where
    // stop() runs while cycle is mid-await and currentOrderId is still null,
    // then the cycle places an order after the cancel block has already passed.
    const deadline = Date.now() + 5000;
    while (this.cycleRunning && Date.now() < deadline) {
      await new Promise<void>((resolve) => setTimeout(resolve, 100));
    }
    if (this.currentOrderId) {
      try {
        const wasFilled = await this.cancelTrackedOrder();
        if (wasFilled) {
          this.addLog("info", "Order terisi saat bot dihentikan — fill telah dicatat.");
        } else {
          this.addLog("info", `Cancelled order ${this.currentOrderId} on stop`);
        }
      } catch (err) {
        this.addLog("warn", `Could not cancel order on stop: ${err instanceof Error ? err.message : String(err)}`);
      }
      this.currentOrderId = null;
      this.currentOrderPrice = null;
      this.currentOrderVolume = null;
    }
    await this.cancelStaleOpenOrders();
    this.topBidOwner = "none";
    this.topBidPrice = null;
    this.addLog("info", "Bot stopped");
    void sendTelegramEvent("startStop", tgStop("kraken", this.config.pair));
    this.onPersist?.();
  }

  // ─── Cycle ──────────────────────────────────────────────────────────────────

  private async runCycle(): Promise<void> {
    if (!this.running) return;
    if (this.cycleRunning) return;
    this.cycleRunning = true;
    try {
      await this.runCycleInner();
    } finally {
      this.cycleRunning = false;
    }
  }

  private async runCycleInner(): Promise<void> {
    if (!this.running) return;
    this.cycleCount++;

    try {
      // Presisi pair dari Kraken (pair_decimals) — WAJIB sebelum format harga.
      // Kalau skip ini, order bisa ditolak ("price can only be specified up to N decimals").
      await this.ensurePairPrecision();

      const book = await fetchOrderBook(this.config.pair, this.config.depthLevels);
      const topBid = book.bids[0];
      if (!topBid) {
        this.addLog("warn", "Empty order book, skipping cycle");
        return;
      }

      this.topBidPrice = topBid.price;
      const topBidPriceNum = parseFloat(topBid.price);
      const maxPriceNum = parseFloat(this.config.maxBidPrice);
      const tickNum = parseFloat(this.config.tickSize);

      let myOrderIsAtTop = false;

      if (this.currentOrderId) {
        const orderId     = this.currentOrderId;
        const orderStatus = await this.checkOrderOpen(orderId);
        if (!orderStatus.isOpen) {
          if (orderStatus.reason === "filled") {
            const filledOrderId  = orderId;
            const filledPrice    = this.currentOrderPrice ?? "0";
            const configVolume   = this.currentOrderVolume ?? this.config.orderSize;
            const actualVolume   = orderStatus.executedQty ?? configVolume;
            const isPartial      = parseFloat(actualVolume) < parseFloat(configVolume) * 0.9995;

            this.addLog("success", `Order ${filledOrderId} ${isPartial ? "partial fill" : "was filled!"}`, { price: filledPrice, executedQty: actualVolume });
            // Record per-trade fills; fall back to single aggregate entry only when
            // Kraken returned no trade-level data (API failure or empty trades list).
            const tradeResult = await this.processNewTradesForOrder(filledOrderId);
            if (!tradeResult.success || tradeResult.totalKnown === 0) {
              this.recordFill(filledOrderId, filledPrice, actualVolume, isPartial);
            }

            this.currentOrderId = null;
            this.currentOrderPrice = null;
            this.currentOrderVolume = null;

            if (this.config.oneShotMode) {
              this.addLog("info", "One-shot mode: bot stopped after fill.");
              this.setLastAction("Stopped — order filled (one-shot mode)");
              this.stop();
              return;
            }
          } else {
            // Order is not open (canceled, expired, or not found on Kraken).
            // For "unknown": the order may still be open (e.g. QueryOrders
            // returned null for a freshly-placed order). Cancel it first to
            // prevent duplicate open orders before clearing our tracking state.
            // For "canceled"/"expired": Kraken already closed it; no cancel needed.
            const staleId = this.currentOrderId;
            if (orderStatus.reason === "unknown") {
              this.addLog("warn", `Order ${staleId} tidak ditemukan di Kraken — mencoba cancel untuk keamanan sebelum re-place`);
              await this.cancelOrder(staleId); // no-op if already gone
            } else {
              const reasonLabel = orderStatus.reason === "canceled" ? "dibatalkan Kraken" : "expired di Kraken";
              this.addLog("warn", `Order ${staleId} ${reasonLabel} — akan re-place di siklus berikutnya`);
            }
            this.currentOrderId = null;
            this.currentOrderPrice = null;
            this.currentOrderVolume = null;
          }
        } else {
          const myPrice = parseFloat(this.currentOrderPrice ?? "0");
          myOrderIsAtTop = myPrice >= topBidPriceNum;
          if (myOrderIsAtTop) this.topBidOwner = "bot";
          // Detect partial fills while order is still open (e.g. Kraken fills
          // a limit order in multiple trades before it fully closes).
          if (orderStatus.executedQty) {
            await this.processNewTradesForOrder(orderId);
          }
        }
      }

      // ─── Mode SMART: top-of-book dengan max bid dinamis dari harga DEX ────────
      if (this.config.strategy === "smart") {
        await this.runSmartCycle(book, tickNum, topBidPriceNum);
        this.consecutiveErrors = 0;
        return;
      }

      // ─── Mode PRO: ikuti tembok bid (Kraken) ─────────────────────────────────
      if (this.config.strategy === "pro") {
        await this.runProCycle(book, tickNum, maxPriceNum, topBidPriceNum);
        this.consecutiveErrors = 0;
        return;
      }

      if (this.currentOrderId && myOrderIsAtTop) {
        // Step-down: if there's a gap between our price and the second-best bid,
        // move our order down to secondBid + tick to avoid overpaying.
        const secondBid = book.bids[1];
        const myPrice = parseFloat(this.currentOrderPrice ?? "0");
        if (secondBid) {
          const secondBidNum = parseFloat(secondBid.price);
          const optimalPrice = secondBidNum + tickNum;
          const gapInTicks = Math.round((myPrice - optimalPrice) / tickNum);
          if (gapInTicks >= 4) {
            const formattedOptimal = optimalPrice.toFixed(this.priceDp());
            const prevPrice = this.currentOrderPrice;
            const wasFilled = await this.cancelTrackedOrder();
            this.currentOrderId = null;
            this.currentOrderPrice = null;
            this.currentOrderVolume = null;
            if (wasFilled) {
              this.setLastAction(`Order terisi saat step-down — fill dicatat`);
              this.consecutiveErrors = 0;
              return;
            }
            this.addLog("info", `Step-down: bid turun dari ${prevPrice} ke ${formattedOptimal} (bid kedua: ${secondBid.price})`);
            const volume = await this.calculateVolume(optimalPrice);
            const orderId = await this.placeOrder(this.config.pair, formattedOptimal, volume);
            this.currentOrderId = orderId;
            this.currentOrderPrice = formattedOptimal;
            this.currentOrderVolume = volume;
            // Verifikasi aktual: step-down menempatkan kita DI ATAS bid kedua,
            // tapi bisa saja masih di bawah top bid asli — cek sebelum set "bot".
            this.topBidOwner = parseFloat(formattedOptimal) >= topBidPriceNum ? "bot" : "other";
            this.setLastAction(`Step-down ke ${formattedOptimal}`);
          }
        }
        this.consecutiveErrors = 0;
        return;
      }

      const targetPrice = topBidPriceNum + tickNum;

      if (targetPrice > maxPriceNum) {
        this.topBidOwner = "other";
        const dp = this.decimalPlaces(this.config.tickSize);

        if (this.config.holdAtMax) {
          const holdFormatted = maxPriceNum.toFixed(dp);

          if (this.currentOrderId && this.currentOrderPrice === holdFormatted) {
            this.setLastAction(`Hold at max ${holdFormatted} (saingan lebih tinggi)`);
            this.consecutiveErrors = 0;
            return;
          }

          if (this.currentOrderId) {
            const wasFilled = await this.cancelTrackedOrder();
            this.currentOrderId = null;
            this.currentOrderPrice = null;
            this.currentOrderVolume = null;
            if (wasFilled) {
              this.setLastAction(`Order terisi saat hold-at-max — fill dicatat`);
              this.consecutiveErrors = 0;
              return;
            }
          }

          const volume = await this.calculateVolume(maxPriceNum);
          const orderId = await this.placeOrder(this.config.pair, holdFormatted, volume);
          this.currentOrderId = orderId;
          this.currentOrderPrice = holdFormatted;
          this.currentOrderVolume = volume;
          this.addLog("info", `Hold at max: order di ${holdFormatted}`, { orderId, price: holdFormatted, volume });
          this.setLastAction(`Hold at max — order di ${holdFormatted}`);
          this.consecutiveErrors = 0;
          return;
        }

        if (this.currentOrderId) {
          const prevPrice = this.currentOrderPrice;
          const wasFilled = await this.cancelTrackedOrder();
          this.currentOrderId = null;
          this.currentOrderPrice = null;
          this.currentOrderVolume = null;
          if (wasFilled) {
            this.setLastAction(`Order terisi saat max price — fill dicatat`);
          } else {
            this.addLog("warn", `Max price reached (${maxPriceNum}), order ${prevPrice} dibatalkan, bot pause`);
            this.setLastAction(`Max bid price ${maxPriceNum} reached — paused`);
          }
        } else {
          this.addLog("warn", `Top bid ${topBidPriceNum} + tick ${tickNum} = ${targetPrice} exceeds max ${maxPriceNum}. Not placing order.`);
        }
        this.consecutiveErrors = 0;
        return;
      }

      if (this.currentOrderId) {
        const prevPrice = this.currentOrderPrice;
        const dp = this.decimalPlaces(this.config.tickSize);
        const wasFilled = await this.cancelTrackedOrder();
        this.currentOrderId = null;
        this.currentOrderPrice = null;
        this.currentOrderVolume = null;
        if (wasFilled) {
          this.setLastAction(`Order terisi saat outbid — fill dicatat`);
          this.consecutiveErrors = 0;
          return;
        }
        this.addLog("info", `Cancelled order at ${prevPrice} — re-placing at ${targetPrice.toFixed(dp)}`);
      }

      const formattedPrice = targetPrice.toFixed(this.priceDp());
      const volume = await this.calculateVolume(targetPrice);
      const orderId = await this.placeOrder(this.config.pair, formattedPrice, volume);
      this.currentOrderId = orderId;
      this.currentOrderPrice = formattedPrice;
      this.currentOrderVolume = volume;
      // Verifikasi aktual — jangan asumsi "bot" hanya karena baru placing.
      this.topBidOwner = parseFloat(formattedPrice) >= topBidPriceNum ? "bot" : "other";
      this.setLastAction(`Placed buy order at ${formattedPrice}`);
      this.addLog("success", `Placed buy order`, { orderId, price: formattedPrice, volume });

      this.consecutiveErrors = 0;
      this.consecutiveInsufficientFunds = 0;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/insufficient funds/i.test(msg)) {
        this.consecutiveInsufficientFunds++;
        this.addLog("warn", `Saldo ZUSD tidak cukup — siklus dilewati. Cek saldo akun Kraken.`);
        if (this.consecutiveInsufficientFunds >= 5) {
          this.addLog("error", `Saldo tidak cukup 5x berturut-turut — bot dihentikan otomatis.`);
          this.setLastAction("Auto-stop: saldo tidak cukup berulang");
          void sendTelegramEvent(
            "circuitBreaker",
            tgMessage("kraken", this.config.pair, "⚠️ <b>Berhenti otomatis</b>\nSaldo ZUSD tidak cukup <b>5×</b> berturut-turut.")
          );
          this.stop();
        }
        return;
      }
      this.addLog("error", `Cycle error: ${msg}`);
      this.consecutiveErrors++;
      const maxErrors = this.config.maxConsecutiveErrors ?? 5;
      if (this.consecutiveErrors >= maxErrors) {
        this.circuitBreakerTripped = true;
        this.addLog("error", `🔌 Circuit breaker: ${maxErrors} errors in a row. Bot stopped.`);
        this.setLastAction(`Circuit breaker tripped after ${maxErrors} errors`);
        void sendTelegramEvent("circuitBreaker", tgCircuitBreaker("kraken", this.config.pair, maxErrors, msg));
        this.stop();
      }
    }
  }

  // ─── Private helpers ────────────────────────────────────────────────────────

  private recordFill(orderId: string, price: string, volume: string, partial = false, tradeId?: string): void {
    const fill: FillRecord = {
      id: ++this.fillIdCounter,
      pair: this.config.pair,
      orderId,
      price,
      volume,
      timestamp: new Date().toISOString(),
      partial: partial || undefined,
      tradeId,
    };
    this.fills.unshift(fill);
    if (this.fills.length > 500) this.fills = this.fills.slice(0, 500);
    this.onPersist?.();

    void sendTelegramEvent(
      "fill",
      tgFill({
        exchange: "kraken",
        pair: this.config.pair,
        price,
        volume,
        orderSize: this.config.orderSize,
        partial,
        priceDecimals: this.decimalPlaces(this.config.tickSize),
        orderId,
        tradeId,
      })
    );
  }

  /**
   * Fetch individual trade IDs for an order from Kraken and record any that
   * haven't been seen yet.
   *
   * Returns { success, totalKnown, recorded }:
   *   success    — false when an API error prevented the lookup entirely
   *   totalKnown — total trade IDs Kraken returned for this order (0 = none)
   *   recorded   — how many new individual fills were stored this call
   *
   * Callers should use aggregate fallback ONLY when !success || totalKnown === 0,
   * which means Kraken has no trade-level data. When success && totalKnown > 0,
   * all fills are already accounted for individually (even if recorded === 0
   * because they were all seen in prior cycles).
   */
  private async processNewTradesForOrder(
    orderId: string
  ): Promise<{ success: boolean; totalKnown: number; recorded: number }> {
    try {
      const orderResp: any = await krakenRateLimiter.enqueue(
        () => (sharedClient as any).api("QueryOrders", { txid: orderId, trades: true }),
        `QueryOrders(${orderId},trades:true)`
      );
      const order = orderResp.result?.[orderId];
      if (!order) return { success: false, totalKnown: 0, recorded: 0 };

      const allTradeIds: string[] = Array.isArray(order.trades) ? order.trades : [];
      const totalKnown = allTradeIds.length;

      const newTradeIds = allTradeIds.filter((tid) => !this.seenTradeIds.has(tid));
      if (newTradeIds.length === 0) {
        // All already seen — success, nothing new to record
        return { success: true, totalKnown, recorded: 0 };
      }

      const tradeResp: any = await krakenRateLimiter.enqueue(
        () => (sharedClient as any).api("QueryTrades", { txid: newTradeIds.join(",") }),
        `QueryTrades(${newTradeIds.length} trades)`
      );
      const tradeDetails: Record<string, any> = tradeResp.result ?? {};

      let recorded = 0;
      for (const tid of newTradeIds) {
        // Mark seen regardless so we don't retry a trade Kraken can't return
        this.seenTradeIds.add(tid);
        const t = tradeDetails[tid];
        if (!t) continue;
        const price = String(t.price ?? "0");
        const vol   = String(t.vol   ?? "0");
        this.recordFill(orderId, price, vol, true, tid);
        recorded++;
      }
      return { success: true, totalKnown, recorded };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.addLog("warn", `processNewTradesForOrder(${orderId}): ${msg}`);
      return { success: false, totalKnown: 0, recorded: 0 };
    }
  }

  private async calculateVolume(_targetPrice: number): Promise<string> {
    return this.config.orderSize;
  }

  private async cancelStaleOpenOrders(): Promise<void> {
    try {
      const resp: any = await krakenRateLimiter.enqueue(
        () => (sharedClient as any).api("OpenOrders", {}),
        "OpenOrders"
      );
      const orders: Record<string, any> = resp.result?.open ?? {};
      const stale = Object.entries(orders).filter(
        ([, o]) => o.descr?.pair === this.config.pair && o.descr?.type === "buy"
      );
      if (stale.length === 0) return;
      this.addLog("warn", `Ditemukan ${stale.length} order terbuka di Kraken untuk ${this.config.pair} — membatalkan sebelum mulai`);
      for (const [txid] of stale) {
        try {
          await this.cancelOrder(txid);
          this.addLog("info", `Order stale ${txid} dibatalkan`);
        } catch (err) {
          this.addLog("warn", `Gagal batalkan order stale ${txid}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    } catch (err) {
      this.addLog("warn", `Gagal cek open orders saat start: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async cancelOrder(orderId: string): Promise<"cancelled" | "already_gone"> {
    try {
      const resp: any = await krakenRateLimiter.enqueue(
        () => (sharedClient as any).api("CancelOrder", { txid: orderId }),
        `CancelOrder(${orderId})`
      );
      // Invalidate cache so the post-cancel checkOrderOpen fetches fresh data
      invalidateOpenOrdersCache();
      return (resp.result?.count ?? 0) > 0 ? "cancelled" : "already_gone";
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/unknown order/i.test(msg)) return "already_gone";
      throw err;
    }
  }

  /**
   * Cancel the currently-tracked order and check if it was filled before we
   * could cancel it.  Returns true if a FULL fill was detected (and recorded).
   * Partial fills are recorded but still return false (bot re-places order).
   * Does NOT mutate currentOrderId/Price/Volume — callers must clear state.
   */
  private async cancelTrackedOrder(): Promise<boolean> {
    if (!this.currentOrderId) return false;
    const orderId      = this.currentOrderId;
    const price        = this.currentOrderPrice  ?? "0";
    const configVolume = this.currentOrderVolume ?? this.config.orderSize;

    const cancelResult = await this.cancelOrder(orderId);

    // Always query final state to detect full or partial fills
    const finalStatus = await this.checkOrderOpen(orderId);

    if (!finalStatus.isOpen && finalStatus.reason === "filled") {
      const actualVolume = finalStatus.executedQty ?? configVolume;
      const isPartial   = parseFloat(actualVolume) < parseFloat(configVolume) * 0.9995;
      this.addLog("success", `Order ${orderId} ${isPartial ? "partial fill" : "terisi"} (terdeteksi saat cancel)`, { price, executedQty: actualVolume });
      const tradeResult = await this.processNewTradesForOrder(orderId);
      if (!tradeResult.success || tradeResult.totalKnown === 0) {
        this.recordFill(orderId, price, actualVolume, isPartial);
      }
      return !isPartial;
    }

    // Cancelled (or unknown) — check for partial fill
    if (finalStatus.executedQty) {
      this.addLog("success", `Order ${orderId} partial fill ${finalStatus.executedQty} sebelum dibatalkan`, { price });
      const tradeResult = await this.processNewTradesForOrder(orderId);
      if (!tradeResult.success || tradeResult.totalKnown === 0) {
        this.recordFill(orderId, price, finalStatus.executedQty, true);
      }
    }

    // Suppress unused-variable warning when cancelResult is not checked explicitly
    void cancelResult;
    return false;
  }

  private async checkOrderOpen(
    orderId: string
  ): Promise<{ isOpen: true; executedQty?: string } | { isOpen: false; reason: "filled" | "canceled" | "expired" | "unknown"; executedQty?: string }> {
    try {
      // Fast path: shared OpenOrders cache (one API call serves all bots)
      const openOrders = await getOpenOrdersCached();
      const cached = openOrders[orderId] as any | undefined;
      if (cached) {
        const rawExec = cached.vol_exec;
        const executedQty = rawExec != null && parseFloat(String(rawExec)) > 0 ? String(rawExec) : undefined;
        return { isOpen: true, executedQty };
      }

      // Not in open orders — call QueryOrders to get exact status (filled/cancelled/expired)
      const resp: any = await krakenRateLimiter.enqueue(
        () => (sharedClient as any).api("QueryOrders", { txid: orderId, trades: false }),
        `QueryOrders(${orderId})`
      );
      const order = resp.result?.[orderId];
      if (!order) return { isOpen: false, reason: "unknown" };
      const rawExec = order.vol_exec;
      const executedQty = rawExec != null && parseFloat(String(rawExec)) > 0 ? String(rawExec) : undefined;
      if (["open", "pending"].includes(order.status)) return { isOpen: true, executedQty };
      if (order.status === "canceled") return { isOpen: false, reason: "canceled", executedQty };
      if (order.status === "expired") return { isOpen: false, reason: "expired", executedQty };
      return { isOpen: false, reason: "filled", executedQty };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/unknown order/i.test(msg)) {
        this.addLog("info", `Order ${orderId} not found on Kraken — assumed cancelled`);
        return { isOpen: false, reason: "unknown" };
      }
      throw err;
    }
  }

  /**
   * Mode SMART varian TEMBOK — posisi ditentukan tembok bid di rentang
   * [minBid, maxDinamis], bukan top-of-book.
   *
   * Aturan (disepakati):
   *  1. Buang volume order sendiri dari depth (supaya tidak terbaca tembok).
   *  2. Tembok = level bid volume >= wallThreshold di rentang [minBid, maxDinamis].
   *  3. Ada tembok → pasang 1 tick di atas tembok TERATAS.
   *  4. Tidak ada tembok → duduk di minBid.
   *  5. Pesaing di atas posisi kita dengan volume < rivalThreshold → ABAIKAN
   *     (tetap di posisi, tidak ikut naik).
   *  6. Pesaing >= rivalThreshold dan masih di bawah maxDinamis → ikut naik
   *     1 tick di atas pesaing tersebut.
   *  7. Pesaing >= rivalThreshold tapi di ATAS maxDinamis → tidak ikut
   *     (tetap di atas tembok / minBid).
   *  8. Harga referensi turun → maxDinamis turun → posisi ikut turun.
   */
  private async runSmartWallCycle(
    book: { bids: { price: string; volume: string }[] },
    tickNum: number,
    dynamicMax: number,
    dynamicMaxStr: string,
    topBidPriceNum: number,
    minBidNum: number,
    wallThreshold: number
  ): Promise<void> {
    const rivalThreshold = parseFloat(this.config.rivalThreshold ?? "0");
    const hasRivalThreshold = isFinite(rivalThreshold) && rivalThreshold > 0;

    // ── PENGAMAN: minBid >= maxDinamis berarti seluruh rentang tidak valid.
    // Tanpa ini, cabang "tanpa tembok" akan pasang di minBid — melewati max
    // dinamis dan membeli lebih mahal dari batas gap yang diizinkan.
    if (minBidNum >= dynamicMax) {
      this.topBidOwner = "other";
      if (this.currentOrderId) {
        const prev = this.currentOrderPrice;
        const wasFilled = await this.cancelTrackedOrderKraken();
        this.currentOrderId = null;
        this.currentOrderPrice = null;
        this.currentOrderVolume = null;
        if (wasFilled) {
          this.setLastAction("Order terisi saat rentang tidak valid — fill dicatat");
          return;
        }
        this.addLog("warn", `Rentang tidak valid (minBid ${minBidNum} >= max dinamis ${dynamicMaxStr}) — order ${prev} dibatalkan`);
      }
      this.setLastAction(`Pause — min bid ${minBidNum} melebihi max dinamis ${dynamicMaxStr}`);
      this.addLog(
        "warn",
        `PENGAMAN: minBid ${minBidNum} >= maxDinamis ${dynamicMaxStr} — tidak pasang order. ` +
          `Turunkan minBid atau perbesar gap supaya rentang valid.`
      );
      return;
    }

    // 1. Buang volume order sendiri dari depth.
    const myPriceStr = this.currentOrderPrice;
    const myVol = this.currentOrderVolume != null ? parseFloat(this.currentOrderVolume) : 0;
    const levels = book.bids.map((l) => {
      let vol = parseFloat(l.volume) || 0;
      const price = parseFloat(l.price);
      if (myPriceStr != null && myVol > 0 && Math.abs(price - parseFloat(myPriceStr)) < 1e-12) {
        vol = Math.max(0, vol - myVol);
      }
      return { price, vol };
    });

    // 2. Tembok di rentang [minBid, maxDinamis].
    const walls = levels.filter(
      (l) => l.vol >= wallThreshold && l.price >= minBidNum && l.price <= dynamicMax
    );

    // 3 & 4. Target dasar: 1 tick di atas tembok teratas, atau minBid.
    let targetNum: number;
    let reason: string;
    if (walls.length > 0) {
      const topWall = Math.max(...walls.map((w) => w.price));
      targetNum = Math.min(topWall + tickNum, dynamicMax);
      reason = `tembok ${walls.length} level, teratas ${topWall}`;
    } else {
      targetNum = minBidNum;
      reason = "tanpa tembok → min bid";
    }
    targetNum = Math.max(targetNum, minBidNum);

    // 5, 6, 7. Cek pesaing di atas posisi kita.
    if (hasRivalThreshold) {
      const rivalsAbove = levels.filter(
        (l) => l.price > targetNum && l.vol >= rivalThreshold
      );
      if (rivalsAbove.length > 0) {
        const topRival = Math.max(...rivalsAbove.map((r) => r.price));
        if (topRival < dynamicMax) {
          // 6. Pesaing besar masih di bawah maxDinamis → ikut naik di atasnya.
          targetNum = Math.min(topRival + tickNum, dynamicMax);
          reason = `ikut pesaing besar ${topRival} (${rivalsAbove.length} pesaing)`;
        }
        // 7. Pesaing besar di atas maxDinamis → tidak ikut (target tetap).
      }
    }

    // Format harga — pembulatan ke BAWAH supaya tidak melewati maxDinamis.
    const dpFactor = Math.pow(10, this.priceDp());
    const target = (Math.floor(targetNum * dpFactor) / dpFactor).toFixed(this.priceDp());

    // Info posisi untuk UI.
    const myPriceNum = this.currentOrderPrice != null ? parseFloat(this.currentOrderPrice) : null;
    this.topBidOwner = myPriceNum != null && myPriceNum >= topBidPriceNum ? "bot" : "other";

    // Sudah di posisi target → diam.
    if (this.currentOrderId && this.currentOrderPrice === target) {
      this.setLastAction(`Smart-Tembok: bertahan di ${target}`);
      return;
    }

    // Pindah posisi: cancel order lama (deteksi fill dulu), lalu pasang baru.
    if (this.currentOrderId) {
      const prev = this.currentOrderPrice;
      const wasFilled = await this.cancelTrackedOrderKraken();
      this.currentOrderId = null;
      this.currentOrderPrice = null;
      this.currentOrderVolume = null;
      if (wasFilled) {
        this.setLastAction("Order terisi saat pindah posisi (smart-tembok) — fill dicatat");
        return;
      }
      const movedDown = prev != null && parseFloat(prev) > targetNum;
      this.addLog(
        movedDown ? "warn" : "info",
        `Smart-Tembok: pindah ${prev} → ${target} (${reason})`
      );
    } else {
      this.addLog("info", `Smart-Tembok: pasang di ${target} (${reason})`);
    }

    const newOrderId = await this.placeOrder(this.config.pair, target, this.config.orderSize);
    this.currentOrderId = newOrderId;
    this.currentOrderPrice = target;
    this.currentOrderVolume = this.config.orderSize;
    this.setLastAction(`Smart-Tembok: order di ${target}`);
  }

  /**
   * Mode SMART — top-of-book dengan batas atas dinamis dari harga referensi DEX.
   *
   * Aturan (disepakati):
   *  1. maxBid = hargaReferensi × (1 − minGapPct/100), dihitung ULANG tiap siklus
   *     (ikut naik/turun harga referensi).
   *  2. Top-of-book: pasang 1 tick di atas bid tertinggi; di-outbid → naik 1 tick.
   *  3. Tidak pernah melewati maxBid dinamis.
   *  4. Deteksi tembok HANYA sebagai info di log (tidak mengubah posisi).
   *  5. Harga referensi basi > maxStaleMinutes → pause + alert Telegram.
   *  6. maxBid dinamis < bid tertinggi → pause (harga wajar tidak bisa bersaing).
   */
  private async runSmartCycle(
    book: { bids: { price: string; volume: string }[] },
    tickNum: number,
    topBidPriceNum: number
  ): Promise<void> {
    const gapPct = parseFloat(this.config.minGapPct ?? "");
    const staleMin = this.config.maxStaleMinutes ?? 10;

    if (!isFinite(gapPct) || gapPct <= 0 || gapPct >= 100) {
      this.addLog("warn", "Mode smart: minGapPct belum valid (harus 0–100) — siklus dilewati.");
      return;
    }

    // ── 1. Ambil harga referensi (adapter). Gagal → pakai yang terakhir, cek usia.
    let ref = this.lastRefPrice;
    try {
      const adapter = getPriceAdapter(this.config.priceAdapter ?? "jupiter");
      if (!adapter) throw new Error(`adapter "${this.config.priceAdapter}" tidak dikenal`);
      if (!this.config.tokenMint) throw new Error("tokenMint belum diisi");
      const prevRef = this.lastRefPrice;
      ref = await adapter.getPrice({ tokenMint: this.config.tokenMint });
      this.lastRefPrice = ref;
      this.pausedForStalePrice = false;
      // LOG TIAP FETCH NYATA (bukan dari cache) — dipakai halaman "Harga Referensi".
      // Adapter melaporkan lewat reporter global; di sini kita hanya perlu
      // memastikan log tertulis untuk fetch yang tidak cached.
      if (!prevRef || prevRef.fetchedAt !== ref.fetchedAt) {
        const dp = this.pairPriceDecimals != null ? Math.min(this.pairPriceDecimals + 2, 10) : 8;
        this.addLog(
          "info",
          `Harga referensi (${ref.source}): $${parseFloat(ref.price).toFixed(dp)}`,
          { tokenMint: this.config.tokenMint, source: ref.source, fetchedAt: ref.fetchedAt }
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.addLog("warn", `Harga referensi gagal diambil: ${msg}`);
      if (!ref) {
        this.addLog("warn", "Belum ada harga referensi sama sekali — siklus dilewati.");
        return;
      }
    }

    // ── 2. Cek usia harga referensi → pause + alert kalau basi.
    const ageMin = (Date.now() - new Date(ref.fetchedAt).getTime()) / 60_000;
    if (ageMin > staleMin) {
      if (!this.pausedForStalePrice) {
        this.pausedForStalePrice = true;
        this.addLog("error", `Harga referensi basi ${ageMin.toFixed(0)} menit (>${staleMin}m) — bot pause.`);
        this.setLastAction(`Pause — harga referensi basi ${ageMin.toFixed(0)}m`);
        void sendTelegramEvent(
          "circuitBreaker",
          `⚠️ <b>[SMART:${this.id}]</b> Bot di-pause: harga referensi basi ${ageMin.toFixed(0)} menit (batas ${staleMin}m). Periksa sumber harga lalu Start ulang.`
        );
        // Batalkan order aktif supaya tidak tertinggal di harga yang tidak wajar.
        if (this.currentOrderId) {
          try {
            await this.cancelOrder(this.currentOrderId);
            invalidateOpenOrdersCache();
            this.addLog("info", `Order ${this.currentOrderId} dibatalkan karena harga referensi basi`);
          } catch { /* best effort */ }
          this.currentOrderId = null;
          this.currentOrderPrice = null;
          this.currentOrderVolume = null;
        }
      }
      return;
    }

    // ── 3. Hitung maxBid dinamis.
    const refNum = parseFloat(ref.price);
    if (!isFinite(refNum) || refNum <= 0) {
      this.addLog("warn", "Mode smart: harga referensi tidak valid — siklus dilewati.");
      return;
    }
    const dynamicMax = refNum * (1 - gapPct / 100);
    const dynamicMaxStr = dynamicMax.toFixed(this.priceDp());
    this.lastDynamicMax = dynamicMaxStr;

    // Info tembok (hanya log — tidak mengubah posisi).
    const wallThreshold = parseFloat(this.config.wallThreshold ?? "0");
    if (isFinite(wallThreshold) && wallThreshold > 0) {
      const wall = book.bids.find((b) => (parseFloat(b.volume) || 0) >= wallThreshold);
      if (wall) {
        this.addLog("info", `Smart: tembok terdeteksi di ${wall.price} (${wall.volume}) — info saja, posisi tetap top-of-book`);
      }
    }

    // ── 3b. MODE TEMBOK: kalau minBidPrice & wallThreshold diisi, posisi bot
    //        ditentukan tembok di rentang [minBid, maxDinamis], bukan top-of-book.
    const minBidNum = parseFloat(this.config.minBidPrice ?? "");
    if (isFinite(minBidNum) && minBidNum > 0 && isFinite(wallThreshold) && wallThreshold > 0) {
      await this.runSmartWallCycle(book, tickNum, dynamicMax, dynamicMaxStr, topBidPriceNum, minBidNum, wallThreshold);
      return;
    }

    // ── 4. Tentukan target: top-of-book, dibatasi dynamicMax.
    //
    // Pilihan perilaku saat pesaing di atas max dinamis (aturan holdAtMax):
    //  - holdAtMax ON  → pasang tepat di max dinamis (harga wajar tertinggi),
    //                    kalau harga referensi turun, order langsung digeser
    //                    turun supaya tidak boncos.
    //  - holdAtMax OFF → pause tanpa order (tetap pantau tiap siklus; begitu
    //                    pesaing turun, langsung pasang di siklus berikutnya).
    const topOfBookNum = topBidPriceNum + tickNum;
    const exceedMax = topOfBookNum > dynamicMax;
    const holdAtMax = this.config.holdAtMax === true;

    if (exceedMax && !holdAtMax) {
      // Pause: batalkan order aktif, jangan pasang apa pun. Bot tetap memantau
      // order book tiap siklus — kalau pesaing turun, langsung pasang lagi.
      this.topBidOwner = "other";
      if (this.currentOrderId) {
        const prev = this.currentOrderPrice;
        const wasFilled = await this.cancelTrackedOrderKraken();
        this.currentOrderId = null;
        this.currentOrderPrice = null;
        this.currentOrderVolume = null;
        if (wasFilled) {
          this.setLastAction("Order terisi saat pause max dinamis — fill dicatat");
          return;
        }
        this.addLog("warn", `Max dinamis ${dynamicMaxStr} tercapai — order ${prev} dibatalkan, bot pause`);
      }
      this.setLastAction(`Pause — bid ${topBidPriceNum} melebihi max dinamis ${dynamicMaxStr}`);
      return;
    }

    const holdingAtMax = exceedMax && holdAtMax;
    const targetNum = holdingAtMax ? dynamicMax : topOfBookNum;
    // PENTING: pembulatan max dinamis harus ke BAWAH (floor), bukan round.
    // toFixed() membulatkan ke atas → bisa melewati max yang seharusnya,
    // membuat bot membeli lebih mahal dari batas gap yang diizinkan.
    const dpFactor = Math.pow(10, this.priceDp());
    const target = holdingAtMax
      ? (Math.floor(targetNum * dpFactor) / dpFactor).toFixed(this.priceDp())
      : targetNum.toFixed(this.priceDp());

    if (holdingAtMax) {
      this.topBidOwner = "other";
    }

    // Sudah di posisi target → diam.
    if (this.currentOrderId && this.currentOrderPrice === target) {
      // Verifikasi aktual — order kita bisa saja sudah di-outbid pesaing.
      this.topBidOwner = parseFloat(target) >= topBidPriceNum ? "bot" : "other";
      this.setLastAction(
        holdingAtMax
          ? `Smart: hold di max dinamis ${target}`
          : `Smart: bertahan di ${target}`
      );
      return;
    }

    // Pindah posisi: cancel order lama (deteksi fill dulu), lalu pasang baru.
    if (this.currentOrderId) {
      const prev = this.currentOrderPrice;
      const wasFilled = await this.cancelTrackedOrderKraken();
      this.currentOrderId = null;
      this.currentOrderPrice = null;
      this.currentOrderVolume = null;
      if (wasFilled) {
        this.setLastAction("Order terisi saat pindah posisi (smart) — fill dicatat");
        return;
      }
      // Flag apakah ini penyesuaian ke bawah (max turun) — penting untuk log.
      const movedDown = prev != null && parseFloat(prev) > targetNum;
      this.addLog(
        movedDown ? "warn" : "info",
        `Smart: pindah ${prev} → ${target} (${holdingAtMax ? "hold di max dinamis" : "top-of-book"}, max ${dynamicMaxStr})`
      );
    } else {
      this.addLog(
        holdingAtMax ? "warn" : "info",
        `Smart: pasang di ${target} (${holdingAtMax ? "hold di max dinamis" : "top-of-book"}, max ${dynamicMaxStr})`
      );
    }

    const newOrderId = await this.placeOrder(this.config.pair, target, this.config.orderSize);
    this.currentOrderId = newOrderId;
    this.currentOrderPrice = target;
    this.currentOrderVolume = this.config.orderSize;
    // Verifikasi aktual — jangan asumsi "bot" hanya karena baru placing.
    this.topBidOwner = parseFloat(target) >= topBidPriceNum ? "bot" : "other";
    this.setLastAction(
      holdingAtMax
        ? `Smart: hold di max dinamis ${target}`
        : `Smart: order di ${target}`
    );
  }

  /**
   * Cancel order Kraken yang sedang dilacak + deteksi fill. Mirip
   * cancelTrackedOrder di bot lain, tapi memakai checkOrderOpen/cancelOrder Kraken.
   */
  private async cancelTrackedOrderKraken(): Promise<boolean> {
    if (!this.currentOrderId) return false;
    const orderId = this.currentOrderId;
    const price = this.currentOrderPrice ?? "0";
    const configVolume = this.currentOrderVolume ?? this.config.orderSize;

    const status = await this.checkOrderOpen(orderId);
    if (!status.isOpen && status.reason === "filled") {
      const actualVolume = status.executedQty ?? configVolume;
      const isPartial = parseFloat(actualVolume) < parseFloat(configVolume) * 0.9995;
      this.addLog("success", `Order ${orderId} ${isPartial ? "partial fill" : "terisi"} (terdeteksi saat cancel)`, { price, executedQty: actualVolume });
      this.recordFill(orderId, price, actualVolume, isPartial);
      return !isPartial;
    }
    if (!status.isOpen && status.reason === "canceled" && status.executedQty) {
      this.addLog("success", `Order ${orderId} partial fill ${status.executedQty} sebelum dibatalkan`, { price });
      this.recordFill(orderId, price, status.executedQty, true);
      return false;
    }
    const partialQty = status.executedQty;
    await this.cancelOrder(orderId);
    invalidateOpenOrdersCache();
    if (partialQty) {
      this.addLog("success", `Order ${orderId} partial fill ${partialQty} sebelum dibatalkan`, { price });
      this.recordFill(orderId, price, partialQty, true);
    }
    return false;
  }

  /**
   * Mode PRO — ikuti tembok bid (wall). Aturan identik dengan MEXC:
   *  1. Buang volume order sendiri dari depth (order sendiri tidak boleh
   *     terbaca sebagai tembok → loop naik).
   *  2. Tembok = level bid volume >= wallThreshold di rentang [minBid, maxBid].
   *  3. Ada tembok → 1 tick di atas tembok TERATAS, dibatasi maxBid.
   *  4. Tidak ada tembok → duduk di minBid.
   *  5. Outbid → tidak ikut naik. Tembok bergerak dalam rentang → ikut.
   *
   * Perbedaan Kraken vs MEXC: harga diformat pakai decimalPlaces(tickSize)
   * (bukan effectivePriceDecimals), cancel pakai cancelOrder(txid) lokal,
   * dan pair pakai format Kraken (XXBTZUSD dst).
   */
  private async runProCycle(
    book: { bids: { price: string; volume: string }[] },
    tickNum: number,
    maxNum: number,
    topBidPriceNum: number
  ): Promise<void> {
    const minNum = parseFloat(this.config.minBidPrice ?? "");
    const threshold = parseFloat(this.config.wallThreshold ?? "");

    if (!isFinite(minNum) || minNum <= 0 || !isFinite(threshold) || threshold <= 0) {
      this.addLog("warn", "Mode pro: minBidPrice / wallThreshold belum valid — siklus dilewati.");
      return;
    }
    if (minNum >= maxNum) {
      this.addLog("warn", "Mode pro: minBidPrice harus lebih kecil dari maxBidPrice — siklus dilewati.");
      return;
    }

    // 1. Buang volume order sendiri dari depth.
    const myPriceStr = this.currentOrderPrice;
    const myVol = this.currentOrderVolume != null ? parseFloat(this.currentOrderVolume) : 0;
    const levels = book.bids.map((l) => {
      let vol = parseFloat(l.volume) || 0;
      const price = parseFloat(l.price);
      if (myPriceStr != null && myVol > 0 && Math.abs(price - parseFloat(myPriceStr)) < 1e-12) {
        vol = Math.max(0, vol - myVol);
      }
      return { price, vol };
    });

    // 2. Tembok di rentang [min, max].
    const walls = levels.filter((l) => l.vol >= threshold && l.price >= minNum && l.price <= maxNum);

    // 3 & 4. Tentukan harga target.
    let targetNum: number;
    let reason: string;
    if (walls.length > 0) {
      const topWall = Math.max(...walls.map((w) => w.price));
      targetNum = Math.min(topWall + tickNum, maxNum);
      reason = `tembok ${walls.length} level, teratas di ${topWall}`;
    } else {
      targetNum = minNum;
      reason = "tanpa tembok → min bid";
    }
    targetNum = Math.max(targetNum, minNum);

    // Kraken: presisi harga mengikuti tickSize (bukan effectivePriceDecimals).
    const dp = this.decimalPlaces(this.config.tickSize);
    const target = targetNum.toFixed(dp);

    // Info posisi untuk UI.
    const myPriceNum = this.currentOrderPrice != null ? parseFloat(this.currentOrderPrice) : null;
    this.topBidOwner = myPriceNum != null && myPriceNum >= topBidPriceNum ? "bot" : "other";

    // Sudah di posisi target → diam.
    if (this.currentOrderId && this.currentOrderPrice === target) {
      this.setLastAction(`Pro: bertahan di ${target}`);
      return;
    }

    // Pindah posisi: cancel order lama (deteksi fill dulu), lalu pasang baru.
    if (this.currentOrderId) {
      const prev = this.currentOrderPrice;
      const orderId = this.currentOrderId;
      const price = prev ?? "0";
      const configVolume = this.currentOrderVolume ?? this.config.orderSize;

      const status = await this.checkOrderOpen(orderId);
      if (!status.isOpen && status.reason === "filled") {
        const actualVolume = status.executedQty ?? configVolume;
        const isPartial = parseFloat(actualVolume) < parseFloat(configVolume) * 0.9995;
        this.addLog("success", `Order ${orderId} ${isPartial ? "partial fill" : "terisi"} (terdeteksi saat pindah posisi pro)`, { price, executedQty: actualVolume });
        this.recordFill(orderId, price, actualVolume, isPartial);
        this.currentOrderId = null;
        this.currentOrderPrice = null;
        this.currentOrderVolume = null;
        this.setLastAction("Order terisi saat pindah posisi (pro) — fill dicatat");
        return;
      }

      const partialQty = status.executedQty;
      await this.cancelOrder(orderId);
      invalidateOpenOrdersCache();
      if (partialQty) {
        this.addLog("success", `Order ${orderId} partial fill ${partialQty} sebelum dibatalkan`, { price });
        this.recordFill(orderId, price, partialQty, true);
      }
      this.currentOrderId = null;
      this.currentOrderPrice = null;
      this.currentOrderVolume = null;
      this.addLog("info", `Pro: pindah ${prev} → ${target} (${reason})`);
    } else {
      this.addLog("info", `Pro: pasang di ${target} (${reason})`);
    }

    const newOrderId = await this.placeOrder(this.config.pair, target, this.config.orderSize);
    this.currentOrderId = newOrderId;
    this.currentOrderPrice = target;
    this.currentOrderVolume = this.config.orderSize;
    this.setLastAction(`Pro: order di ${target}`);
  }

  private async placeOrder(pair: string, price: string, volume: string): Promise<string> {
    const resp: any = await krakenRateLimiter.enqueue(
      () =>
        (sharedClient as any).api("AddOrder", {
          pair,
          type: "buy",
          ordertype: "limit",
          price,
          volume,
        }),
      `AddOrder(${pair}@${price})`
    );
    const txids: string[] = resp.result?.txid ?? [];
    if (!txids.length) throw new Error("No order ID returned from Kraken");
    return txids[0]!;
  }

  private setLastAction(action: string): void {
    this.lastAction = action;
    this.lastActionAt = new Date().toISOString();
  }

  private decimalPlaces(value: string): number {
    const parts = value.split(".");
    return parts.length > 1 ? parts[1]!.length : 0;
  }

  private addLog(level: BotLog["level"], message: string, data?: unknown): void {
    const entry: BotLog = {
      id: ++this.logIdCounter,
      timestamp: new Date().toISOString(),
      level,
      message,
      data: data != null ? JSON.stringify(data) : null,
    };
    this.logs.unshift(entry);
    // Batas log: 500 untuk bot biasa, 2000 untuk mode smart — log fetch harga
    // referensi (tiap 30 dtk) cepat memenuhi buffer dan menggeser log penting.
    const cap = this.config.strategy === "smart" ? 2000 : 500;
    if (this.logs.length > cap) this.logs = this.logs.slice(0, cap);
    logger.info({ botId: this.id, botLog: entry }, message);
  }
}

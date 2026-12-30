import { Router, type IRouter } from "express";
import { botManager } from "../lib/botManager";
import { fetchOrderBook, fetchMarket, emergencyCancelAllKrakenBuyOrders } from "../lib/krakenBot";
import { fetchXtOrderBook, XtClient, fetchXtSymbolPrecision } from "../lib/xtClient";
import { fetchMexcOrderBook, MexcClient, fetchMexcSymbolPrecision } from "../lib/mexcClient";
import { fetchAsterOrderBook, AsterClient, fetchAsterSymbolPrecision } from "../lib/asterClient";
import { getPriceAdapter } from "../lib/priceAdapter";
import { fetchGateOrderBook, GateClient, fetchGateSymbolPrecision } from "../lib/gateClient";
import { fetchKucoinOrderBook, KucoinClient, fetchKucoinSymbolPrecision } from "../lib/kucoinClient";
import { fetchAscendexMarket } from "../lib/ascendexMarket";
import { fetchXtMarket } from "../lib/xtMarket";
import { fetchBiconomyMarket } from "../lib/biconomyMarket";
import { fetchBitrueMarket } from "../lib/bitrueMarket";
import { fetchMexcMarket } from "../lib/mexcMarket";
import { fetchAsterMarket } from "../lib/asterMarket";
import { fetchGateMarket } from "../lib/gateMarket";
import { fetchKucoinMarket } from "../lib/kucoinMarket";
import {
  CreateBotBody,
  UpdateBotConfigBody,
  ListBotsResponse,
  GetBotResponse,
  StartBotResponse,
  StopBotResponse,
  UpdateBotConfigResponse,
  GetBotLogsQueryParams,
  GetBotLogsResponse,
  GetBotFillsQueryParams,
  GetBotFillsResponse,
  GetAllFillsQueryParams,
  GetAllFillsResponse,
  GetFillsStatsResponse,
  GetFillsSummaryResponse,
  TestPriceFetchResponse,  GetBotOrderBookResponse,
  GetOrderBookQueryParams,
  GetOrderBookResponse,
  GetAllLogsQueryParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/bots", async (_req, res): Promise<void> => {
  const instances = botManager.list();
  res.json(ListBotsResponse.parse(instances));
});

// PENTING: /bots/fills harus terdaftar SEBELUM /bots/:botId — kalau tidak,
// "fills" tertangkap sebagai botId dan endpoint mengembalikan 404.
router.get("/price/test", async (req, res): Promise<void> => {
  const adapterName = String(req.query["adapter"] ?? "jupiter");
  const mint = String(req.query["mint"] ?? "").trim();
  if (!mint) {
    res.status(400).json({ error: "mint wajib diisi" });
    return;
  }
  const adapter = getPriceAdapter(adapterName);
  if (!adapter) {
    res.status(400).json({ error: `adapter ${adapterName} tidak dikenal` });
    return;
  }
  try {
    const ref = await adapter.getPrice({ tokenMint: mint });
    res.json(TestPriceFetchResponse.parse(ref));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(502).json({ error: msg });
  }
});

router.get("/bots/fills", async (req, res): Promise<void> => {
  const qp = GetAllFillsQueryParams.safeParse(req.query);
  const limit = qp.success ? (qp.data.limit ?? 200) : 200;
  const activeFills = botManager.list().flatMap(({ id }) => {
    const bot = botManager.get(id);
    if (!bot) return [];
    return bot.getFills(limit).map((f) => ({ ...f, botId: id }));
  });
  const archived = botManager.getArchivedFills().map((f) => ({ ...f, botId: f.botId }));
  const allFills = [...activeFills, ...archived]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, limit);
  res.json(GetAllFillsResponse.parse(allFills));
});

router.post("/bots", async (req, res): Promise<void> => {
  const parsed = CreateBotBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const config = {
    pair: parsed.data.pair,
    orderSize: parsed.data.orderSize,
    // Mode smart tidak memakai maxBidPrice — placeholder "0" diabaikan logika smart.
    maxBidPrice: parsed.data.maxBidPrice ?? (parsed.data.strategy === "smart" ? "0" : ""),
    tickSize: parsed.data.tickSize,
    checkIntervalMs: parsed.data.checkIntervalMs ?? 3000,
    oneShotMode: parsed.data.oneShotMode ?? false,
    holdAtMax: parsed.data.holdAtMax ?? false,
    maxConsecutiveErrors: parsed.data.maxConsecutiveErrors ?? 5,
    exchange: parsed.data.exchange,
    strategy: parsed.data.strategy ?? "default",
    minBidPrice: parsed.data.minBidPrice,
    wallThreshold: parsed.data.wallThreshold,
    priceAdapter: parsed.data.priceAdapter,
    tokenMint: parsed.data.tokenMint,
    minGapPct: parsed.data.minGapPct,
    maxStaleMinutes: parsed.data.maxStaleMinutes,
    rivalThreshold: parsed.data.rivalThreshold,
    depthLevels: parsed.data.depthLevels,
  };

  try {
    const bot = botManager.create(config);
    const instance = botManager.toInstance(bot.id)!;
    res.status(201).json(GetBotResponse.parse(instance));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(409).json({ error: msg });
  }
});

router.get("/bots/:botId", async (req, res): Promise<void> => {
  const botId = req.params["botId"] as string;
  const instance = botManager.toInstance(botId);
  if (!instance) {
    res.status(404).json({ error: `Bot ${botId} not found` });
    return;
  }
  res.json(GetBotResponse.parse(instance));
});

router.delete("/bots/:botId", async (req, res): Promise<void> => {
  const botId = req.params["botId"] as string;
  const removed = await botManager.remove(botId);
  if (!removed) {
    res.status(404).json({ error: `Bot ${botId} not found` });
    return;
  }
  res.sendStatus(204);
});

router.post("/bots/:botId/start", async (req, res): Promise<void> => {
  const botId = req.params["botId"] as string;
  const bot = botManager.get(botId);
  if (!bot) {
    res.status(404).json({ error: `Bot ${botId} not found` });
    return;
  }
  bot.start().then(() => botManager.persist()).catch((err: unknown) => {
    req.log.error({ err, botId }, "Bot start error");
  });
  botManager.persist();
  const instance = botManager.toInstance(botId)!;
  res.json(StartBotResponse.parse(instance));
});

router.post("/bots/:botId/stop", async (req, res): Promise<void> => {
  const botId = req.params["botId"] as string;
  const bot = botManager.get(botId);
  if (!bot) {
    res.status(404).json({ error: `Bot ${botId} not found` });
    return;
  }
  await bot.stop();
  botManager.persist();
  const instance = botManager.toInstance(botId)!;
  res.json(StopBotResponse.parse(instance));
});

router.put("/bots/:botId/config", async (req, res): Promise<void> => {
  const botId = req.params["botId"] as string;
  const bot = botManager.get(botId);
  if (!bot) {
    res.status(404).json({ error: `Bot ${botId} not found` });
    return;
  }

  const parsed = UpdateBotConfigBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  bot.setConfig({
    pair: parsed.data.pair,
    orderSize: parsed.data.orderSize,
    maxBidPrice: parsed.data.maxBidPrice ?? (parsed.data.strategy === "smart" ? "0" : ""),
    tickSize: parsed.data.tickSize,
    checkIntervalMs: parsed.data.checkIntervalMs ?? 3000,
    oneShotMode: parsed.data.oneShotMode ?? false,
    holdAtMax: parsed.data.holdAtMax ?? false,
    maxConsecutiveErrors: parsed.data.maxConsecutiveErrors ?? 5,
    exchange: parsed.data.exchange,
    strategy: parsed.data.strategy ?? "default",
    minBidPrice: parsed.data.minBidPrice,
    wallThreshold: parsed.data.wallThreshold,
    priceAdapter: parsed.data.priceAdapter,
    tokenMint: parsed.data.tokenMint,
    minGapPct: parsed.data.minGapPct,
    maxStaleMinutes: parsed.data.maxStaleMinutes,
    rivalThreshold: parsed.data.rivalThreshold,
    depthLevels: parsed.data.depthLevels,
  });
  botManager.persist();

  const instance = botManager.toInstance(botId)!;
  res.json(UpdateBotConfigResponse.parse(instance));
});

router.get("/bots/:botId/logs", async (req, res): Promise<void> => {
  const botId = req.params["botId"] as string;
  const bot = botManager.get(botId);
  if (!bot) {
    res.status(404).json({ error: `Bot ${botId} not found` });
    return;
  }
  const qp = GetBotLogsQueryParams.safeParse(req.query);
  const limit = qp.success ? (qp.data.limit ?? 50) : 50;
  res.json(GetBotLogsResponse.parse(bot.getLogs(limit)));
});

router.get("/fills/stats", (req, res): void => {
  // Statistik fill dari history yang dipersist (state.json), di agregasi per
  // hari / exchange / pair. `days` membatasi deret harian (default 30); total &
  // rincian exchange/pair tetap mencakup SEMUA fill yang tersimpan.
  const daysRaw = parseInt(String(req.query["days"] ?? "30"), 10);
  const rangeDays = Number.isFinite(daysRaw) && daysRaw > 0 ? Math.min(daysRaw, 365) : 30;

  interface Acc { totalUsd: number; totalFills: number; totalVolume: number }
  const acc = () => ({ totalUsd: 0, totalFills: 0, totalVolume: 0 });
  const add = (a: Acc, usd: number, vol: number) => {
    a.totalUsd += usd;
    a.totalVolume += vol;
    a.totalFills += 1;
  };

  const daily = new Map<string, Acc>();
  const byExchange = new Map<string, Acc>();
  const byPair = new Map<string, Acc>();
  const total = acc();

  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - (rangeDays - 1));

  // YYYY-MM-DD lokal server — konsisten untuk sumbu harian.
  const fmtDay = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };
  const dayKey = (iso: string) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return null;
    return fmtDay(d);
  };

  for (const instance of botManager.list()) {
    const bot = botManager.get(instance.id);
    if (!bot) continue;
    const exchange = bot.getConfig().exchange ?? "kraken";
    const pair = bot.getConfig().pair.toUpperCase();

    for (const f of bot.getFills(1000)) {
      const usd = (parseFloat(f.price) || 0) * (parseFloat(f.volume) || 0);
      const vol = parseFloat(f.volume) || 0;
      add(total, usd, vol);

      const ex = byExchange.get(exchange) ?? acc();
      add(ex, usd, vol);
      byExchange.set(exchange, ex);

      const pr = byPair.get(pair) ?? acc();
      add(pr, usd, vol);
      byPair.set(pair, pr);

      const key = dayKey(f.timestamp);
      if (key && new Date(f.timestamp).getTime() >= cutoff.getTime()) {
        const d = daily.get(key) ?? acc();
        add(d, usd, vol);
        daily.set(key, d);
      }
    }
  }

  // Fill dari bot yang sudah dihapus (arsip) — ikut dihitung.
  for (const f of botManager.getArchivedFills()) {
    const usd = (parseFloat(f.price) || 0) * (parseFloat(f.volume) || 0);
    const vol = parseFloat(f.volume) || 0;
    const exchange = f.exchange ?? "kraken";
    const pair = (f.pair ?? "").toUpperCase();
    add(total, usd, vol);
    const ex = byExchange.get(exchange) ?? acc();
    add(ex, usd, vol);
    byExchange.set(exchange, ex);
    if (pair) {
      const pr = byPair.get(pair) ?? acc();
      add(pr, usd, vol);
      byPair.set(pair, pr);
    }
    const key = dayKey(f.timestamp);
    if (key && new Date(f.timestamp).getTime() >= cutoff.getTime()) {
      const d = daily.get(key) ?? acc();
      add(d, usd, vol);
      daily.set(key, d);
    }
  }

  const r2 = (v: number) => Math.round(v * 100) / 100;
  const toItems = (m: Map<string, Acc>, label: (k: string) => string) =>
    Array.from(m.entries())
      .map(([key, v]) => ({
        key,
        label: label(key),
        totalUsd: r2(v.totalUsd),
        totalFills: v.totalFills,
        totalVolume: r2(v.totalVolume),
      }))
      .sort((a, b) => b.totalUsd - a.totalUsd);

  // Deret harian: isi hari kosong dengan 0 supaya sumbu waktu kontinu.
  const dailySeries: Array<{ key: string; label: string; totalUsd: number; totalFills: number; totalVolume: number }> = [];
  const cursor = new Date(cutoff);
  for (let i = 0; i < rangeDays; i++) {
    // fmtDay(cursor) langsung — jangan lewat toISOString() (UTC) agar tanggal
    // tidak bergeser di zona waktu non-UTC.
    const key = fmtDay(cursor);
    const v = daily.get(key);
    dailySeries.push({
      key,
      label: key.slice(5), // MM-DD
      totalUsd: r2(v?.totalUsd ?? 0),
      totalFills: v?.totalFills ?? 0,
      totalVolume: r2(v?.totalVolume ?? 0),
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  res.json(
    GetFillsStatsResponse.parse({
      rangeDays,
      totalUsd: r2(total.totalUsd),
      totalFills: total.totalFills,
      daily: dailySeries,
      byExchange: toItems(byExchange, (k) => k.toUpperCase()),
      byPair: toItems(byPair, (k) => k),
    })
  );
});

router.get("/fills/summary", (_req, res): void => {
  // Total sepanjang masa dari fill history yang dipersist di state.json (maks 500 per bot).
  const perExchange = new Map<string, { totalUsd: number; totalFills: number }>();
  let totalUsd = 0;
  let totalFills = 0;

  for (const instance of botManager.list()) {
    const bot = botManager.get(instance.id);
    if (!bot) continue;
    const exchange = bot.getConfig().exchange ?? "kraken";

    // Hitung per bot dulu, baru tambahkan — supaya bot lain di exchange yang
    // sama tidak ikut terhitung ulang (double count).
    let botUsd = 0;
    let botFills = 0;
    for (const f of bot.getFills(1000)) {
      botUsd += (parseFloat(f.price) || 0) * (parseFloat(f.volume) || 0);
      botFills += 1;
    }

    const entry = perExchange.get(exchange) ?? { totalUsd: 0, totalFills: 0 };
    entry.totalUsd += botUsd;
    entry.totalFills += botFills;
    perExchange.set(exchange, entry);

    totalUsd += botUsd;
    totalFills += botFills;
  }

  // Fill dari bot yang sudah dihapus (arsip) — ikut dihitung.
  for (const f of botManager.getArchivedFills()) {
    const usd = (parseFloat(f.price) || 0) * (parseFloat(f.volume) || 0);
    const exchange = f.exchange ?? "kraken";
    const entry = perExchange.get(exchange) ?? { totalUsd: 0, totalFills: 0 };
    entry.totalUsd += usd;
    entry.totalFills += 1;
    perExchange.set(exchange, entry);
    totalUsd += usd;
    totalFills += 1;
  }

  res.json(
    GetFillsSummaryResponse.parse({
      totalUsd: Math.round(totalUsd * 100) / 100,
      totalFills,
      perExchange: Array.from(perExchange.entries())
        .map(([exchange, v]) => ({
          exchange,
          totalUsd: Math.round(v.totalUsd * 100) / 100,
          totalFills: v.totalFills,
        }))
        .filter((e) => e.totalFills > 0)
        .sort((a, b) => b.totalUsd - a.totalUsd),
    })
  );
});

router.get("/bots/:botId/fills", async (req, res): Promise<void> => {
  const botId = req.params["botId"] as string;
  const bot = botManager.get(botId);
  if (!bot) {
    res.status(404).json({ error: `Bot ${botId} not found` });
    return;
  }
  const qp = GetBotFillsQueryParams.safeParse(req.query);
  const limit = qp.success ? (qp.data.limit ?? 50) : 50;
  res.json(GetBotFillsResponse.parse(bot.getFills(limit)));
});

router.get("/bots/:botId/orderbook", async (req, res): Promise<void> => {
  const botId = req.params["botId"] as string;
  const bot = botManager.get(botId);
  if (!bot) {
    res.status(404).json({ error: `Bot ${botId} not found` });
    return;
  }
  try {
    const config = bot.getConfig();
    const pair = config.pair;
    const book = config.exchange === "xt"
      ? await fetchXtOrderBook(pair)
      : config.exchange === "mexc"
        ? await fetchMexcOrderBook(pair)
        : config.exchange === "aster"
          ? await fetchAsterOrderBook(pair)
          : config.exchange === "gate"
            ? await fetchGateOrderBook(pair)
            : config.exchange === "kucoin"
              ? await fetchKucoinOrderBook(pair)
              : await fetchOrderBook(pair);
    res.json(
      GetBotOrderBookResponse.parse({
        pair,
        bids: book.bids,
        asks: book.asks,
        timestamp: new Date().toISOString(),
      })
    );
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

router.get("/orderbook", async (req, res): Promise<void> => {
  const qp = GetOrderBookQueryParams.safeParse(req.query);
  if (!qp.success || !qp.data.pair) {
    res.status(400).json({ error: "pair query param required" });
    return;
  }
  try {
    const book = qp.data.exchange === "xt"
      ? await fetchXtOrderBook(qp.data.pair)
      : qp.data.exchange === "mexc"
        ? await fetchMexcOrderBook(qp.data.pair)
        : qp.data.exchange === "aster"
          ? await fetchAsterOrderBook(qp.data.pair)
          : qp.data.exchange === "gate"
            ? await fetchGateOrderBook(qp.data.pair)
            : qp.data.exchange === "kucoin"
              ? await fetchKucoinOrderBook(qp.data.pair)
              : await fetchOrderBook(qp.data.pair);
    res.json(
      GetOrderBookResponse.parse({
        pair: qp.data.pair,
        bids: book.bids,
        asks: book.asks,
        timestamp: new Date().toISOString(),
      })
    );
  } catch (err) {
    req.log.error({ err }, "orderbook fetch failed");
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/**
 * GET /api/symbol-precision?exchange=xt|mexc|aster|gate|kucoin&pair=BTCUSDT
 * Returns exchange-driven price/quantity decimals (and the raw tickSize string
 * when the exchange exposes one) so the UI can auto-fill tickSize.
 * Kraken is not supported (no equivalent public endpoint) -> 404.
 */
router.get("/symbol-precision", async (req, res): Promise<void> => {
  const exchange = String(req.query["exchange"] ?? "");
  const pair = String(req.query["pair"] ?? "").trim();
  if (!pair) {
    res.status(400).json({ error: "pair query param required" });
    return;
  }
  try {
    let result: { pricePrecision: number; quantityPrecision: number; tickSize?: string };
    if (exchange === "xt") {
      result = await fetchXtSymbolPrecision(pair);
    } else if (exchange === "mexc") {
      const r = await fetchMexcSymbolPrecision(pair);
      result = { pricePrecision: r.pricePrecision, quantityPrecision: 8, tickSize: r.tickSize };
    } else if (exchange === "aster") {
      result = await fetchAsterSymbolPrecision(pair);
    } else if (exchange === "gate") {
      result = await fetchGateSymbolPrecision(pair);
    } else if (exchange === "kucoin") {
      result = await fetchKucoinSymbolPrecision(pair);
    } else {
      res.status(404).json({ error: `precision not available for exchange '${exchange}'` });
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

router.get("/logs", (req, res): void => {
  const qp = GetAllLogsQueryParams.safeParse(req.query);
  const limit = qp.success ? (qp.data.limit ?? 500) : 500;
  const allLogs = botManager
    .list()
    .flatMap((b) => {
      const bot = botManager.get(b.id);
      return bot ? bot.getLogs(limit).map((log) => ({ ...log, botId: b.id })) : [];
    })
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, limit);
  res.json(allLogs);
});

router.get("/market", async (_req, res): Promise<void> => {
  try {
    const tickers = await fetchMarket();
    res.json(tickers);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

router.get("/market/ascendex", async (_req, res): Promise<void> => {
  try {
    const tickers = await fetchAscendexMarket();
    res.json(tickers);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

router.get("/market/xt", async (_req, res): Promise<void> => {
  try {
    const tickers = await fetchXtMarket();
    res.json(tickers);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

router.get("/market/biconomy", async (_req, res): Promise<void> => {
  try {
    const tickers = await fetchBiconomyMarket();
    res.json(tickers);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

router.get("/market/bitrue", async (_req, res): Promise<void> => {
  try {
    const tickers = await fetchBitrueMarket();
    res.json(tickers);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

router.get("/market/mexc", async (_req, res): Promise<void> => {
  try {
    const tickers = await fetchMexcMarket();
    res.json(tickers);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

router.get("/market/aster", async (_req, res): Promise<void> => {
  try {
    const tickers = await fetchAsterMarket();
    res.json(tickers);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

router.get("/market/gate", async (_req, res): Promise<void> => {
  try {
    const tickers = await fetchGateMarket();
    res.json(tickers);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

router.get("/market/kucoin", async (_req, res): Promise<void> => {
  try {
    const tickers = await fetchKucoinMarket();
    res.json(tickers);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/**
 * POST /api/emergency-stop
 * Nuclear option: stop ALL running bots + cancel ALL open buy orders on every exchange.
 * Does NOT delete bots — just stops them and wipes open orders.
 */
router.post("/emergency-stop", async (req, res): Promise<void> => {
  const results: { botsTopped: number; krakenCancelled: number; xtCancelled: number; mexcCancelled: number; asterCancelled: number; gateCancelled: number; kucoinCancelled: number; errors: string[] } = {
    botsTopped: 0,
    krakenCancelled: 0,
    xtCancelled: 0,
    mexcCancelled: 0,
    asterCancelled: 0,
    gateCancelled: 0,
    kucoinCancelled: 0,
    errors: [],
  };

  // 1. Stop every running bot
  const allBots = botManager.list();
  for (const instance of allBots) {
    const bot = botManager.get(instance.id);
    if (bot && bot.getStatus().running) {
      try {
        await bot.stop();
        results.botsTopped++;
      } catch (err) {
        results.errors.push(`Stop bot ${instance.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
  botManager.persist();

  // 2. Cancel ALL open Kraken buy orders (no pair filter — nuclear)
  try {
    const { cancelled } = await emergencyCancelAllKrakenBuyOrders();
    results.krakenCancelled = cancelled;
  } catch (err) {
    results.errors.push(`Kraken cancel: ${err instanceof Error ? err.message : String(err)}`);
  }

  // 3. Cancel all XT buy orders for every configured XT pair
  const xtPairs = allBots
    .filter((b) => b.config.exchange === "xt")
    .map((b) => b.config.pair);
  if (xtPairs.length > 0) {
    try {
      const xtClient = new XtClient(
        process.env["XT_API_KEY"] ?? "",
        process.env["XT_API_SECRET"] ?? ""
      );
      for (const pair of xtPairs) {
        try {
          await xtClient.cancelAllOpenBuyOrders(pair);
          results.xtCancelled++;
        } catch (err) {
          results.errors.push(`XT cancel ${pair}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    } catch (err) {
      results.errors.push(`XT client init: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 4. Cancel all MEXC buy orders for every configured MEXC pair
  const mexcPairs = allBots
    .filter((b) => b.config.exchange === "mexc")
    .map((b) => b.config.pair);
  if (mexcPairs.length > 0) {
    try {
      const mexcClient = new MexcClient(
        process.env["MEXC_API_KEY"] ?? "",
        process.env["MEXC_API_SECRET"] ?? ""
      );
      for (const pair of mexcPairs) {
        try {
          await mexcClient.cancelAllOpenBuyOrders(pair);
          results.mexcCancelled++;
        } catch (err) {
          results.errors.push(`MEXC cancel ${pair}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    } catch (err) {
      results.errors.push(`MEXC client init: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 5. Cancel all Aster buy orders for every configured Aster pair
  const asterPairs = allBots
    .filter((b) => b.config.exchange === "aster")
    .map((b) => b.config.pair);
  if (asterPairs.length > 0) {
    try {
      const asterClient = new AsterClient(
        process.env["ASTER_USER"] ?? "",
        process.env["ASTER_SIGNER"] ?? "",
        process.env["ASTER_SIGNER_PRIVATE_KEY"] ?? "",
        process.env["ASTER_CHAIN"] === "Testnet" ? "Testnet" : "Mainnet"
      );
      for (const pair of asterPairs) {
        try {
          await asterClient.cancelAllOpenBuyOrders(pair);
          results.asterCancelled++;
        } catch (err) {
          results.errors.push(`Aster cancel ${pair}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    } catch (err) {
      results.errors.push(`Aster client init: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 6. Cancel all Gate buy orders for every configured Gate pair
  const gatePairs = allBots
    .filter((b) => b.config.exchange === "gate")
    .map((b) => b.config.pair);
  if (gatePairs.length > 0) {
    try {
      const gateClient = new GateClient(
        process.env["GATE_API_KEY"] ?? "",
        process.env["GATE_API_SECRET"] ?? ""
      );
      for (const pair of gatePairs) {
        try {
          await gateClient.cancelAllOpenBuyOrders(pair);
          results.gateCancelled++;
        } catch (err) {
          results.errors.push(`Gate cancel ${pair}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    } catch (err) {
      results.errors.push(`Gate client init: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 7. Cancel all KuCoin buy orders for every configured KuCoin pair
  const kucoinPairs = allBots
    .filter((b) => b.config.exchange === "kucoin")
    .map((b) => b.config.pair);
  if (kucoinPairs.length > 0) {
    try {
      const kucoinClient = new KucoinClient(
        process.env["KUCOIN_API_KEY"] ?? "",
        process.env["KUCOIN_API_SECRET"] ?? "",
        process.env["KUCOIN_API_PASSPHRASE"] ?? "",
        process.env["KUCOIN_API_KEY_VERSION"] === "1" ? "1" : process.env["KUCOIN_API_KEY_VERSION"] === "3" ? "3" : "2"
      );
      for (const pair of kucoinPairs) {
        try {
          await kucoinClient.cancelAllOpenBuyOrders(pair);
          results.kucoinCancelled++;
        } catch (err) {
          results.errors.push(`KuCoin cancel ${pair}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    } catch (err) {
      results.errors.push(`KuCoin client init: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  req.log.warn({ results }, "Emergency stop executed");
  res.json(results);
});

export default router;

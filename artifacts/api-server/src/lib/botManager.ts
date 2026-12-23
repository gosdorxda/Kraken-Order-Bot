import { KrakenBot, type BotConfig, cancelAllOpenBuyOrders } from "./krakenBot";
import { XtBot } from "./xtBot";
import { XtClient } from "./xtClient";
import { MexcBot } from "./mexcBot";
import { MexcClient } from "./mexcClient";
import { AsterBot } from "./asterBot";
import { AsterClient } from "./asterClient";
import { GateBot } from "./gateBot";
import { GateClient } from "./gateClient";
import { KucoinBot } from "./kucoinBot";
import { KucoinClient } from "./kucoinClient";
import { loadPersistedState, savePersistedState, type ArchivedFill } from "./persistence";
import { getTelegramEventConfig, setTelegramEventConfig, type TelegramEventConfig } from "./telegram";
import { logger } from "./logger";

export type AnyBot = KrakenBot | XtBot | MexcBot | AsterBot | GateBot | KucoinBot;

export interface BotInstanceData {
  id: string;
  config: BotConfig;
  status: ReturnType<KrakenBot["getStatus"]>;
}

class BotManager {
  private bots = new Map<string, AnyBot>();
  /** Fill dari bot yang sudah dihapus — tetap masuk statistik & fill history. */
  private archivedFills: ArchivedFill[] = [];

  async initialize(): Promise<void> {
    const state = await loadPersistedState();
    this.archivedFills = state.archivedFills ?? [];

    if (state.telegramSettings) {
      setTelegramEventConfig(state.telegramSettings);
    }

    const krakenBotsToStart: KrakenBot[] = [];
    const xtBotsToStart: XtBot[] = [];
    const mexcBotsToStart: MexcBot[] = [];
    const asterBotsToStart: AsterBot[] = [];
    const gateBotsToStart: GateBot[] = [];
    const kucoinBotsToStart: KucoinBot[] = [];

    for (const p of state.bots) {
      try {
        const config: BotConfig = {
          ...p.config,
          checkIntervalMs: p.config.checkIntervalMs ?? 3000,
          oneShotMode: p.config.oneShotMode ?? false,
          maxConsecutiveErrors: p.config.maxConsecutiveErrors ?? 5,
        };
        const bot = this.instantiate(p.id, config);
        bot.loadFills(p.fills ?? [], p.fillIdCounter ?? 0);
        bot.loadLogs(p.logs ?? [], p.logIdCounter ?? 0);
        if (bot instanceof KrakenBot) {
          bot.loadSeenTradeIds(p.seenTradeIds ?? []);
        }
        this.bots.set(p.id, bot);
        const isDev = process.env["NODE_ENV"] !== "production";
        if (p.running && !isDev) {
          if (bot instanceof XtBot) xtBotsToStart.push(bot);
          else if (bot instanceof MexcBot) mexcBotsToStart.push(bot);
          else if (bot instanceof AsterBot) asterBotsToStart.push(bot);
          else if (bot instanceof GateBot) gateBotsToStart.push(bot);
          else if (bot instanceof KucoinBot) kucoinBotsToStart.push(bot);
          else krakenBotsToStart.push(bot as KrakenBot);
        } else if (p.running && isDev) {
          logger.info({ botId: p.id }, "Dev mode: bot not auto-started (run published app or start manually)");
        }
      } catch (err) {
        logger.warn({ err, botId: p.id }, "Skipping corrupt persisted bot");
      }
    }

    // Cancel ALL open Kraken buy orders ONCE before starting any Kraken bot.
    // Prevents duplicate orders during rolling restarts/redeploys.
    if (krakenBotsToStart.length > 0) {
      const pairs = krakenBotsToStart.map((b) => b.getConfig().pair);
      await cancelAllOpenBuyOrders(pairs);
    }

    // Cancel ALL open XT buy orders ONCE (manager-level, analogous to Kraken).
    if (xtBotsToStart.length > 0) {
      const xtClient = new XtClient(
        process.env["XT_API_KEY"] ?? "",
        process.env["XT_API_SECRET"] ?? ""
      );
      const xtPairs = xtBotsToStart.map((b) => b.getConfig().pair);
      logger.info({ pairs: xtPairs }, "BotManager: cancelling stale XT open buy orders before autostart");
      for (const pair of xtPairs) {
        await xtClient.cancelAllOpenBuyOrders(pair);
      }
    }

    // Cancel ALL open MEXC buy orders ONCE before starting any MEXC bot.
    if (mexcBotsToStart.length > 0) {
      const mexcClient = new MexcClient(
        process.env["MEXC_API_KEY"] ?? "",
        process.env["MEXC_API_SECRET"] ?? ""
      );
      const mexcPairs = mexcBotsToStart.map((b) => b.getConfig().pair);
      logger.info({ pairs: mexcPairs }, "BotManager: cancelling stale MEXC open buy orders before autostart");
      for (const pair of mexcPairs) {
        await mexcClient.cancelAllOpenBuyOrders(pair);
      }
    }

    // Cancel ALL open Aster buy orders ONCE before starting any Aster bot.
    if (asterBotsToStart.length > 0) {
      const asterClient = new AsterClient(
        process.env["ASTER_USER"] ?? "",
        process.env["ASTER_SIGNER"] ?? "",
        process.env["ASTER_SIGNER_PRIVATE_KEY"] ?? "",
        process.env["ASTER_CHAIN"] === "Testnet" ? "Testnet" : "Mainnet"
      );
      const asterPairs = asterBotsToStart.map((b) => b.getConfig().pair);
      logger.info({ pairs: asterPairs }, "BotManager: cancelling stale Aster open buy orders before autostart");
      for (const pair of asterPairs) {
        await asterClient.cancelAllOpenBuyOrders(pair);
      }
    }

    // Cancel ALL open Gate buy orders ONCE before starting any Gate bot.
    if (gateBotsToStart.length > 0) {
      const gateClient = new GateClient(
        process.env["GATE_API_KEY"] ?? "",
        process.env["GATE_API_SECRET"] ?? ""
      );
      const gatePairs = gateBotsToStart.map((b) => b.getConfig().pair);
      logger.info({ pairs: gatePairs }, "BotManager: cancelling stale Gate open buy orders before autostart");
      for (const pair of gatePairs) {
        await gateClient.cancelAllOpenBuyOrders(pair);
      }
    }

    // Cancel ALL open KuCoin buy orders ONCE before starting any KuCoin bot.
    if (kucoinBotsToStart.length > 0) {
      const kucoinClient = new KucoinClient(
        process.env["KUCOIN_API_KEY"] ?? "",
        process.env["KUCOIN_API_SECRET"] ?? "",
        process.env["KUCOIN_API_PASSPHRASE"] ?? "",
        process.env["KUCOIN_API_KEY_VERSION"] === "1" ? "1" : process.env["KUCOIN_API_KEY_VERSION"] === "3" ? "3" : "2"
      );
      const kucoinPairs = kucoinBotsToStart.map((b) => b.getConfig().pair);
      logger.info({ pairs: kucoinPairs }, "BotManager: cancelling stale KuCoin open buy orders before autostart");
      for (const pair of kucoinPairs) {
        await kucoinClient.cancelAllOpenBuyOrders(pair);
      }
    }

    for (const bot of krakenBotsToStart) {
      bot.start().catch((err: unknown) => {
        logger.error({ err, botId: bot.getConfig().pair }, "Failed to auto-start Kraken bot on restore");
      });
    }

    for (const bot of xtBotsToStart) {
      bot.start().catch((err: unknown) => {
        logger.error({ err, botId: bot.getConfig().pair }, "Failed to auto-start XT bot on restore");
      });
    }

    for (const bot of mexcBotsToStart) {
      bot.start().catch((err: unknown) => {
        logger.error({ err, botId: bot.getConfig().pair }, "Failed to auto-start MEXC bot on restore");
      });
    }

    for (const bot of asterBotsToStart) {
      bot.start().catch((err: unknown) => {
        logger.error({ err, botId: bot.getConfig().pair }, "Failed to auto-start Aster bot on restore");
      });
    }

    for (const bot of gateBotsToStart) {
      bot.start().catch((err: unknown) => {
        logger.error({ err, botId: bot.getConfig().pair }, "Failed to auto-start Gate bot on restore");
      });
    }

    for (const bot of kucoinBotsToStart) {
      bot.start().catch((err: unknown) => {
        logger.error({ err, botId: bot.getConfig().pair }, "Failed to auto-start KuCoin bot on restore");
      });
    }

    logger.info({ count: this.bots.size }, "BotManager initialized from persisted state");
  }

  persist(): void {
    const bots = Array.from(this.bots.entries()).map(([id, bot]) => ({
      id,
      config: bot.getConfig(),
      running: bot.getStatus().running,
      fills: bot.getFills(500),
      fillIdCounter: bot.getFillIdCounter(),
      logs: bot.getLogs(500),
      logIdCounter: bot.getLogIdCounter(),
      seenTradeIds: bot instanceof KrakenBot ? bot.getSeenTradeIds() : [],
    }));
    savePersistedState({ bots, telegramSettings: getTelegramEventConfig(), archivedFills: this.archivedFills }).catch((err: unknown) => {
      process.stderr.write(`[persistence] savePersistedState error: ${String(err)}\n`);
    });
  }

  getTelegramSettings(): TelegramEventConfig {
    return getTelegramEventConfig();
  }

  updateTelegramSettings(config: TelegramEventConfig): void {
    setTelegramEventConfig(config);
    this.persist();
  }

  list(): BotInstanceData[] {
    return Array.from(this.bots.entries()).map(([id, bot]) => ({
      id,
      config: bot.getConfig(),
      status: bot.getStatus(),
    }));
  }

  get(id: string): AnyBot | undefined {
    return this.bots.get(id);
  }

  /** Fill dari bot yang sudah dihapus (untuk statistik & fill history). */
  getArchivedFills(): ArchivedFill[] {
    return this.archivedFills;
  }

  toInstance(id: string): BotInstanceData | null {
    const bot = this.bots.get(id);
    if (!bot) return null;
    return { id, config: bot.getConfig(), status: bot.getStatus() };
  }

  private instantiate(id: string, config: BotConfig): AnyBot {
    if (config.exchange === "xt") {
      return new XtBot(id, config, () => this.persist());
    }
    if (config.exchange === "mexc") {
      return new MexcBot(id, config, () => this.persist());
    }
    if (config.exchange === "aster") {
      return new AsterBot(id, config, () => this.persist());
    }
    if (config.exchange === "gate") {
      return new GateBot(id, config, () => this.persist());
    }
    if (config.exchange === "kucoin") {
      return new KucoinBot(id, config, () => this.persist());
    }
    return new KrakenBot(id, config, () => this.persist());
  }

  create(config: BotConfig): AnyBot {
    const id = config.pair;
    if (this.bots.has(id)) {
      throw new Error(`Bot for pair ${id} already exists`);
    }
    const bot = this.instantiate(id, config);
    this.bots.set(id, bot);
    this.persist();
    return bot;
  }

  async remove(id: string): Promise<boolean> {
    const bot = this.bots.get(id);
    if (!bot) return false;
    if (bot.getStatus().running) {
      await bot.stop();
    }
    // Arsipkan fill sebelum bot dihapus, supaya statistik & fill history tetap
    // menyimpan data bot ini. Bot aktif selalu menyimpan max 500 fill terakhir.
    const exchange = bot.getConfig().exchange ?? "kraken";
    const fills = bot.getFills(1000);
    if (fills.length > 0) {
      this.archivedFills = [
        ...fills.map((f) => ({ ...f, botId: id, exchange })),
        ...this.archivedFills,
      ].slice(0, 5000); // batasi agar state.json tidak membengkak
    }
    this.bots.delete(id);
    this.persist();
    return true;
  }
}

export const botManager = new BotManager();

import { createHash, createHmac } from "crypto";
import { logger } from "./logger";

const BASE_URL = "https://api.gateio.ws/api/v4";

/**
 * Gate.io Spot API v4 signing scheme (per SDK resmi gateapi):
 *   signedString = `${method}\n/api/v4${path}\n${query}\n${sha512Hex(body)}\n${timestamp}`
 *   (5 bagian dipisah newline — query string di baris SENDIRI, tanpa "?",
 *    dan path WAJIB menyertakan prefix /api/v4)
 *   SIGN         = hex(HMAC-SHA512(secret, signedString))
 *   headers      = KEY, SIGN, Timestamp
 * Docs: https://www.gate.io/docs/developers/apiv4/en/#authentication
 */
export interface GateOrderBookLevel {
  price: string;
  volume: string;
}

/**
 * Fetch public spot order book from Gate.io. No auth required.
 * Pair format uses underscore: BTC_USDT.
 */
export async function fetchGateOrderBook(
  symbol: string,
  limit = 20
): Promise<{ bids: GateOrderBookLevel[]; asks: GateOrderBookLevel[] }> {
  const url = `${BASE_URL}/spot/order_book?currency_pair=${encodeURIComponent(symbol)}&limit=${limit}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Gate order book API error ${resp.status}: ${text.slice(0, 200)}`);
  }
  const json = (await resp.json()) as any;
  const bidsRaw: [string, string][] = Array.isArray(json?.bids) ? json.bids : [];
  const asksRaw: [string, string][] = Array.isArray(json?.asks) ? json.asks : [];
  return {
    bids: bidsRaw.map(([price, volume]) => ({ price, volume })),
    asks: asksRaw.map(([price, volume]) => ({ price, volume })),
  };
}

/**
 * Fetch price / amount precision for a Gate spot pair.
 * `precision` = price decimal places, `amount_precision` = amount decimal places.
 */
export async function fetchGateSymbolPrecision(
  symbol: string
): Promise<{ pricePrecision: number; quantityPrecision: number; tickSize?: string }> {
  try {
    const resp = await fetch(
      `${BASE_URL}/spot/currency_pairs/${encodeURIComponent(symbol)}`,
      { signal: AbortSignal.timeout(8_000) }
    );
    if (!resp.ok) return { pricePrecision: 8, quantityPrecision: 8 };
    const json = (await resp.json()) as any;
    return {
      pricePrecision: typeof json?.precision === "number" ? json.precision : 8,
      quantityPrecision: typeof json?.amount_precision === "number" ? json.amount_precision : 8,
      // Gate menyediakan tick_size eksplisit (mis. "0.001") — jangan dihitung dari precision.
      tickSize: typeof json?.tick_size === "string" && parseFloat(json.tick_size) > 0 ? json.tick_size : undefined,
    };
  } catch {
    return { pricePrecision: 8, quantityPrecision: 8 };
  }
}

export class GateClient {
  private apiKey: string;
  private apiSecret: string;

  constructor(apiKey: string, apiSecret: string) {
    this.apiKey = apiKey;
    this.apiSecret = apiSecret;
  }

  private async request<T>(
    method: "GET" | "POST" | "DELETE",
    path: string,
    queryParams: Record<string, string> = {},
    body?: Record<string, unknown>
  ): Promise<T> {
    const qsNoPrefix = Object.keys(queryParams).length
      ? Object.entries(queryParams).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")
      : "";
    const qs = qsNoPrefix ? `?${qsNoPrefix}` : "";
    const bodyString = body != null ? JSON.stringify(body) : "";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const bodyHash = createHash("sha512").update(bodyString).digest("hex");
    // Path wajib menyertakan /api/v4, dan query string berada di baris terpisah.
    const signedString = `${method}\n/api/v4${path}\n${qsNoPrefix}\n${bodyHash}\n${timestamp}`;
    const signature = createHmac("sha512", this.apiSecret).update(signedString).digest("hex");

    const resp = await fetch(`${BASE_URL}${path}${qs}`, {
      method,
      headers: {
        KEY: this.apiKey,
        SIGN: signature,
        Timestamp: timestamp,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: bodyString || undefined,
      signal: AbortSignal.timeout(12_000),
    });

    const text = await resp.text();
    let json: any;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`Gate non-JSON response (${resp.status}): ${text.slice(0, 200)}`);
    }

    if (!resp.ok) {
      const msg = json?.message ?? json?.label ?? text.slice(0, 200);
      throw new Error(`Gate API error (${json?.label ?? resp.status}): ${msg}`);
    }

    return json as T;
  }

  /**
   * Place a LIMIT BUY spot order. Returns the exchange order id as a string.
   */
  async placeOrder(symbol: string, price: string, quantity: string): Promise<string> {
    const data = await this.request<{ id?: string | number }>("POST", "/spot/orders", {}, {
      currency_pair: symbol,
      side: "buy",
      type: "limit",
      account: "spot",
      price,
      amount: quantity,
    });
    if (data?.id == null) throw new Error("Gate placeOrder: no id returned");
    return String(data.id);
  }

  /**
   * Cancel an order. Silently swallows "order not found / already finished" errors.
   */
  async cancelOrder(symbol: string, orderId: string): Promise<void> {
    try {
      await this.request<unknown>(
        "DELETE",
        `/spot/orders/${encodeURIComponent(orderId)}`,
        { currency_pair: symbol }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/not.?found|already|finished|cancel/i.test(msg)) return;
      throw err;
    }
  }

  /**
   * Get order status. Gate model (per SDK resmi):
   *   status:    open | closed | cancelled
   *   finish_as: open | filled | cancelled | liquidate_cancelled | stp | ioc | poc | ...
   *   filled_amount: jumlah BASE yang benar-benar terisi (bukan dihitung dari left)
   *   left: sisa amount — PERHATIAN: namanya `left`, bukan `left_amount`.
   * Bug sebelumnya: membaca `left_amount` (tidak ada) → sisa dianggap 0 →
   * order yang dibatalkan dianggap FULL FILL (fill palsu + notif Telegram).
   */
  async getOrder(orderId: string, symbol: string): Promise<{
    isOpen: boolean;
    reason?: "filled" | "canceled" | "unknown";
    executedQty?: string;
  }> {
    try {
      const data = await this.request<{
        status?: string;
        amount?: string;
        left?: string;
        filled_amount?: string;
        finish_as?: string;
      }>("GET", `/spot/orders/${encodeURIComponent(orderId)}`, { currency_pair: symbol });

      const state = (data?.status ?? "").toLowerCase();
      const finishAs = (data?.finish_as ?? "").toLowerCase();

      // Jumlah terisi: pakai filled_amount (eksplisit dari exchange).
      // Jangan dihitung dari `amount - left` karena left bisa saja 0 untuk order baru.
      const rawFilled = data?.filled_amount;
      const executedQty =
        rawFilled != null && parseFloat(rawFilled) > 0 ? rawFilled : undefined;

      if (state === "open") return { isOpen: true, executedQty };

      // Hanya dianggap filled kalau Gate bilang finish_as = filled.
      // status closed/cancelled tanpa finish_as filled = dibatalkan.
      if (finishAs === "filled") {
        return { isOpen: false, reason: "filled", executedQty };
      }
      if (state === "cancelled" || state === "canceled" || finishAs === "cancelled" || finishAs === "canceled") {
        return { isOpen: false, reason: "canceled", executedQty };
      }
      return { isOpen: false, reason: "unknown", executedQty };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/not.?found|ORDER_NOT_FOUND/i.test(msg)) return { isOpen: false, reason: "unknown" };
      throw err;
    }
  }

  /**
   * Cancel all open BUY orders for the given pair (best-effort startup cleanup).
   */
  async cancelAllOpenBuyOrders(symbol: string): Promise<void> {
    try {
      const orders = await this.request<any[]>("GET", "/spot/orders", {
        currency_pair: symbol,
        status: "open",
      });
      if (!Array.isArray(orders) || orders.length === 0) return;
      const buyOrders = orders.filter((o: any) => (o.side ?? "").toLowerCase() === "buy");
      if (buyOrders.length === 0) return;
      logger.info({ symbol, count: buyOrders.length }, "Gate: cancelling stale open buy orders on startup");
      for (const order of buyOrders) {
        const id = String(order.id ?? "");
        if (!id) continue;
        try {
          await this.cancelOrder(symbol, id);
        } catch {
          // best effort
        }
      }
    } catch {
      // best effort — startup cleanup, non-fatal
    }
  }

  /**
   * Fetch spot account balances (non-zero only).
   * GET /spot/accounts -> [{ currency, available, locked }]
   */
  async getBalance(): Promise<Array<{ currency: string; available: string; frozen: string }>> {
    type RawBalance = { currency?: string; available?: string; locked?: string };
    const list = await this.request<RawBalance[]>("GET", "/spot/accounts");
    const arr = Array.isArray(list) ? list : [];
    return arr
      .map((b) => ({
        currency: String(b.currency ?? "").toUpperCase(),
        available: b.available ?? "0",
        frozen: b.locked ?? "0",
      }))
      .filter((b) => b.currency && (parseFloat(b.available) > 0 || parseFloat(b.frozen) > 0));
  }
}

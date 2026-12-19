import { createCipheriv, createHmac } from "crypto";
import { logger } from "./logger";

const BASE_URL = "https://api.kucoin.com";

/**
 * KuCoin Spot REST API signing scheme:
 *   stringToSign = `${timestamp}${method}${requestPath}${body}`
 *   SIGNATURE    = base64(HMAC-SHA256(secret, stringToSign))
 *   headers      = KC-API-Key, KC-API-Signature, KC-API-Timestamp, KC-API-Passphrase
 *
 * API key v2 (default untuk key baru): passphrase DIENKRIPSI dulu dengan
 * AES-256-ECB memakai secret sebagai key, lalu dikirim base64 + header
 * KC-API-KEY-VERSION: 2. Key v1 memakai passphrase polos.
 * Atur lewat env KUCOIN_API_KEY_VERSION (default "2").
 * Docs: https://docs.kucoin.com
 */
export interface KucoinOrderBookLevel {
  price: string;
  volume: string;
}

/**
 * Fetch public order book from KuCoin (level2, 20 levels). No auth required.
 * Pair format uses hyphen: BTC-USDT.
 */
export async function fetchKucoinOrderBook(
  symbol: string
): Promise<{ bids: KucoinOrderBookLevel[]; asks: KucoinOrderBookLevel[] }> {
  const url = `${BASE_URL}/api/v1/market/orderbook/level2_20?symbol=${encodeURIComponent(symbol)}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`KuCoin order book API error ${resp.status}: ${text.slice(0, 200)}`);
  }
  const json = (await resp.json()) as any;
  if (String(json?.code) !== "200000") {
    throw new Error(`KuCoin order book: code=${json?.code} ${json?.msg ?? ""}`);
  }
  const bidsRaw: [string, string][] = Array.isArray(json?.data?.bids) ? json.data.bids : [];
  const asksRaw: [string, string][] = Array.isArray(json?.data?.asks) ? json.data.asks : [];
  return {
    bids: bidsRaw.map(([price, volume]) => ({ price, volume })),
    asks: asksRaw.map(([price, volume]) => ({ price, volume })),
  };
}

/**
 * Fetch price / amount precision for a KuCoin symbol from the public symbols list.
 * priceIncrement = tick size string, baseIncrement = amount step.
 */
export async function fetchKucoinSymbolPrecision(
  symbol: string
): Promise<{ pricePrecision: number; quantityPrecision: number }> {
  const decimalsOf = (raw: string | undefined): number | null => {
    if (!raw) return null;
    const n = parseFloat(raw);
    if (!isFinite(n) || n <= 0) return null;
    const trimmed = raw.replace(/0+$/, "");
    const parts = trimmed.split(".");
    return parts.length > 1 ? parts[1]!.length : 0;
  };

  try {
    const resp = await fetch(`${BASE_URL}/api/v1/symbols`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!resp.ok) return { pricePrecision: 8, quantityPrecision: 8 };
    const json = (await resp.json()) as any;
    const list: any[] = Array.isArray(json?.data) ? json.data : [];
    // Exact match only — never fall back to another symbol.
    const s = list.find((x: any) => x?.symbol === symbol);
    if (!s) return { pricePrecision: 8, quantityPrecision: 8 };
    return {
      pricePrecision: decimalsOf(s.priceIncrement) ?? 8,
      quantityPrecision: decimalsOf(s.baseIncrement) ?? 8,
    };
  } catch {
    return { pricePrecision: 8, quantityPrecision: 8 };
  }
}

/** Encrypt passphrase for API key v2: AES-256-ECB with the secret as key, base64 out. */
function encryptPassphrase(passphrase: string, secret: string): string {
  const key = Buffer.from(secret, "utf8");
  if (key.length !== 32) {
    throw new Error(
      `KuCoin: secret harus 32 byte untuk API key v2 (dapat ${key.length}). ` +
        `Set KUCOIN_API_KEY_VERSION=1 jika memakai API key v1.`
    );
  }
  const cipher = createCipheriv("aes-256-ecb", key, null);
  const encrypted = Buffer.concat([cipher.update(passphrase, "utf8"), cipher.final()]);
  return encrypted.toString("base64");
}

export class KucoinClient {
  private apiKey: string;
  private apiSecret: string;
  private apiPassphrase: string;
  private keyVersion: "1" | "2";

  constructor(apiKey: string, apiSecret: string, apiPassphrase: string, keyVersion: "1" | "2" = "2") {
    this.apiKey = apiKey;
    this.apiSecret = apiSecret;
    this.apiPassphrase = apiPassphrase;
    this.keyVersion = keyVersion;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiSecret && this.apiPassphrase);
  }

  private getEncryptedPassphrase(): string {
    return this.keyVersion === "2"
      ? encryptPassphrase(this.apiPassphrase, this.apiSecret)
      : this.apiPassphrase;
  }

  private async request<T>(
    method: "GET" | "POST" | "DELETE",
    path: string,
    queryParams: Record<string, string> = {},
    body?: Record<string, unknown>
  ): Promise<T> {
    const qs = Object.keys(queryParams).length
      ? "?" + Object.entries(queryParams).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")
      : "";
    const bodyString = body != null ? JSON.stringify(body) : "";
    const timestamp = String(Date.now());
    const stringToSign = `${timestamp}${method}${path}${qs}${bodyString}`;
    const signature = createHmac("sha256", this.apiSecret).update(stringToSign).digest("base64");

    const headers: Record<string, string> = {
      "KC-API-Key": this.apiKey,
      "KC-API-Signature": signature,
      "KC-API-Timestamp": timestamp,
      "KC-API-Passphrase": this.getEncryptedPassphrase(),
      "Content-Type": "application/json",
    };
    if (this.keyVersion === "2") headers["KC-API-KEY-VERSION"] = "2";

    const resp = await fetch(`${BASE_URL}${path}${qs}`, {
      method,
      headers,
      body: bodyString || undefined,
      signal: AbortSignal.timeout(12_000),
    });

    const text = await resp.text();
    let json: any;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`KuCoin non-JSON response (${resp.status}): ${text.slice(0, 200)}`);
    }

    if (!resp.ok || (json?.code != null && String(json.code) !== "200000")) {
      const msg = json?.msg ?? text.slice(0, 200);
      throw new Error(`KuCoin API error (code=${json?.code ?? resp.status}): ${msg}`);
    }

    return (json?.data ?? json) as T;
  }

  /**
   * Place a LIMIT BUY spot order. Returns the exchange order id as a string.
   */
  async placeOrder(symbol: string, price: string, quantity: string): Promise<string> {
    const data = await this.request<{ orderId?: string }>("POST", "/api/v1/orders", {}, {
      clientOid: `krkn-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      side: "buy",
      symbol,
      type: "limit",
      price,
      size: quantity,
    });
    if (!data?.orderId) throw new Error("KuCoin placeOrder: no orderId returned");
    return String(data.orderId);
  }

  /**
   * Cancel an order. Silently swallows "order not found / already done" errors.
   */
  async cancelOrder(_symbol: string, orderId: string): Promise<void> {
    try {
      await this.request<unknown>("DELETE", `/api/v1/orders/${encodeURIComponent(orderId)}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/not.?found|does not exist|cancelExist|already|400003|400004/i.test(msg)) return;
      throw err;
    }
  }

  /**
   * Get order status. KuCoin returns:
   *   isActive (still open), cancelExist (cancelled), dealSize (executed qty), size.
   */
  async getOrder(orderId: string, _symbol: string): Promise<{
    isOpen: boolean;
    reason?: "filled" | "canceled" | "unknown";
    executedQty?: string;
  }> {
    try {
      const data = await this.request<{
        isActive?: boolean;
        cancelExist?: boolean;
        dealSize?: string;
        size?: string;
      }>("GET", `/api/v1/orders/${encodeURIComponent(orderId)}`);
      const rawExec = data?.dealSize;
      const executedQty = rawExec != null && parseFloat(rawExec) > 0 ? rawExec : undefined;

      if (data?.isActive) return { isOpen: true, executedQty };
      if (data?.cancelExist) return { isOpen: false, reason: "canceled", executedQty };
      // not active and not cancelled => fully filled
      return { isOpen: false, reason: "filled", executedQty };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/not.?found|does not exist|400100|400200/i.test(msg)) {
        return { isOpen: false, reason: "unknown" };
      }
      throw err;
    }
  }

  /**
   * Cancel all open BUY orders for the given symbol (best-effort startup cleanup).
   */
  async cancelAllOpenBuyOrders(symbol: string): Promise<void> {
    try {
      const data = await this.request<{ items?: any[] }>("GET", "/api/v1/orders", {
        status: "active",
        symbol,
      });
      const orders = Array.isArray(data?.items) ? data.items : [];
      if (orders.length === 0) return;
      const buyOrders = orders.filter((o: any) => (o.side ?? "").toLowerCase() === "buy");
      if (buyOrders.length === 0) return;
      logger.info({ symbol, count: buyOrders.length }, "KuCoin: cancelling stale open buy orders on startup");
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
   * Fetch spot ("trade" account) balances (non-zero only).
   * GET /api/v1/accounts -> [{ currency, available, holds, type }]
   */
  async getBalance(): Promise<Array<{ currency: string; available: string; frozen: string }>> {
    type RawAccount = { currency?: string; available?: string; holds?: string; type?: string };
    const list = await this.request<RawAccount[]>("GET", "/api/v1/accounts");
    const arr = Array.isArray(list) ? list : [];
    return arr
      .filter((a) => (a.type ?? "").toLowerCase() === "trade")
      .map((a) => ({
        currency: String(a.currency ?? "").toUpperCase(),
        available: a.available ?? "0",
        frozen: a.holds ?? "0",
      }))
      .filter((b) => b.currency && (parseFloat(b.available) > 0 || parseFloat(b.frozen) > 0));
  }
}

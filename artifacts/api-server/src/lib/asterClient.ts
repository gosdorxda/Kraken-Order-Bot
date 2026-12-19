import { Wallet } from "ethers";
import { logger } from "./logger";

const BASE_URL = "https://sapi.asterdex.com";

/**
 * AsterDex (Aster) Spot V3 signing scheme.
 *
 * V3 does NOT use HMAC API keys. Requests are signed with EIP-712 by an
 * "Agent" / API Wallet private key:
 *
 *   params  -> serialized as `k=v&k=v` in insertion order (NOT sorted)
 *   domain  -> { name: "AsterSignTransaction", version: "1", chainId: 1666|714,
 *                verifyingContract: 0x000...000 }
 *   types   -> { Message: [{ name: "msg", type: "string" }] }
 *   message -> { msg: <serialized params> }
 *
 * Auth params added to every signed request:
 *   asterChain, user (main wallet), signer (API wallet), nonce (microseconds)
 *
 * Docs + demo: https://github.com/asterdex/api-docs (demo/aster-code.py)
 */
const CHAIN_IDS: Record<string, number> = {
  Mainnet: 1666,
  Testnet: 714,
};

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export interface AsterOrderBookLevel {
  price: string;
  volume: string;
}

/**
 * Fetch public order book depth from Aster. No authentication required.
 * NOTE: Aster only accepts specific limits (5/10/20/50/100/500/1000) —
 * an arbitrary value such as 3 returns {"code":-4021,"msg":"3 is not valid depth limit"}.
 */
export async function fetchAsterOrderBook(
  symbol: string,
  limit = 20
): Promise<{ bids: AsterOrderBookLevel[]; asks: AsterOrderBookLevel[] }> {
  const url = `${BASE_URL}/api/v3/depth?symbol=${encodeURIComponent(symbol)}&limit=${limit}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Aster depth API error ${resp.status}: ${text.slice(0, 200)}`);
  }
  const json = (await resp.json()) as any;
  if (json?.code != null && json.code !== 0) {
    throw new Error(`Aster depth API: code=${json.code} ${json.msg ?? ""}`);
  }
  const bidsRaw: [string, string][] = Array.isArray(json?.bids) ? json.bids : [];
  const asksRaw: [string, string][] = Array.isArray(json?.asks) ? json.asks : [];
  return {
    bids: bidsRaw.map(([price, volume]) => ({ price, volume })),
    asks: asksRaw.map(([price, volume]) => ({ price, volume })),
  };
}

/**
 * Derive price / quantity precision for an Aster symbol from the public
 * exchangeInfo endpoint. Aster exposes both `pricePrecision` and an explicit
 * PRICE_FILTER.tickSize, so prefer the tick size and fall back to pricePrecision.
 */
export async function fetchAsterSymbolPrecision(
  symbol: string
): Promise<{ pricePrecision: number; quantityPrecision: number; tickSize?: string }> {
  const decimalsOf = (raw: string | undefined): number | null => {
    if (!raw) return null;
    const n = parseFloat(raw);
    if (!isFinite(n) || n <= 0) return null;
    const trimmed = raw.replace(/0+$/, "");
    const parts = trimmed.split(".");
    return parts.length > 1 ? parts[1]!.length : 0;
  };

  try {
    const resp = await fetch(
      `${BASE_URL}/api/v3/exchangeInfo?symbol=${encodeURIComponent(symbol)}`,
      { signal: AbortSignal.timeout(8_000) }
    );
    if (!resp.ok) return { pricePrecision: 8, quantityPrecision: 8 };
    const json = (await resp.json()) as any;
    const symbols: any[] = Array.isArray(json?.symbols) ? json.symbols : [];

    // Aster IGNORES the `symbol` query param and always returns every symbol,
    // so an exact match is mandatory — falling back to symbols[0] would silently
    // pick the wrong precision (symbols[0] is TESTUSDT).
    const s = symbols.find((x: any) => x?.symbol === symbol);
    if (!s) return { pricePrecision: 8, quantityPrecision: 8 };

    const priceFilter = (s?.filters ?? []).find((f: any) => f?.filterType === "PRICE_FILTER");
    const lotFilter = (s?.filters ?? []).find((f: any) => f?.filterType === "LOT_SIZE");

    const priceFromTick = decimalsOf(priceFilter?.tickSize);
    const qtyFromStep = decimalsOf(lotFilter?.stepSize);

    return {
      pricePrecision:
        priceFromTick ?? (typeof s?.pricePrecision === "number" ? s.pricePrecision : 8),
      quantityPrecision:
        qtyFromStep ?? (typeof s?.quantityPrecision === "number" ? s.quantityPrecision : 8),
      tickSize: priceFromTick !== null ? priceFilter?.tickSize : undefined,
    };
  } catch {
    return { pricePrecision: 8, quantityPrecision: 8 };
  }
}

/** Strictly increasing microsecond nonce (Aster keeps the last 100 per signer). */
let lastNonceUs = 0;
function nextNonce(): number {
  const nowUs = Date.now() * 1000;
  lastNonceUs = nowUs > lastNonceUs ? nowUs : lastNonceUs + 1;
  return lastNonceUs;
}

function normalizePrivateKey(pk: string): string {
  const trimmed = pk.trim();
  if (!trimmed) throw new Error("Aster: private key kosong");
  return trimmed.startsWith("0x") ? trimmed : `0x${trimmed}`;
}

export class AsterClient {
  private user: string;
  private signer: string;
  private wallet: Wallet | null;
  private chain: "Mainnet" | "Testnet";
  private chainId: number;

  constructor(
    user: string,
    signer: string,
    signerPrivateKey: string,
    chain: "Mainnet" | "Testnet" = "Mainnet"
  ) {
    this.user = user.trim();
    this.signer = signer.trim();
    this.chain = CHAIN_IDS[chain] != null ? chain : "Mainnet";
    this.chainId = CHAIN_IDS[this.chain]!;
    this.wallet = signerPrivateKey.trim()
      ? new Wallet(normalizePrivateKey(signerPrivateKey))
      : null;
  }

  isConfigured(): boolean {
    return Boolean(this.user && this.signer && this.wallet);
  }

  /** 65-byte EIP-712 signature, hex WITHOUT the 0x prefix (matches official demo). */
  private async signPayload(serializedParams: string): Promise<string> {
    if (!this.wallet) {
      throw new Error("Aster: ASTER_SIGNER_PRIVATE_KEY belum dikonfigurasi");
    }
    const signature = await this.wallet.signTypedData(
      {
        name: "AsterSignTransaction",
        version: "1",
        chainId: this.chainId,
        verifyingContract: ZERO_ADDRESS,
      },
      { Message: [{ name: "msg", type: "string" }] },
      { msg: serializedParams }
    );
    return signature.startsWith("0x") ? signature.slice(2) : signature;
  }

  private async request<T>(
    method: "GET" | "POST" | "DELETE",
    path: string,
    businessParams: Record<string, string> = {}
  ): Promise<T> {
    if (!this.wallet) {
      throw new Error("Aster: kredensial belum dikonfigurasi (ASTER_SIGNER_PRIVATE_KEY kosong)");
    }

    const params: Record<string, string> = {
      ...businessParams,
      asterChain: this.chain,
      user: this.user,
      signer: this.signer,
      nonce: String(nextNonce()),
    };

    // Insertion order matters — Aster does NOT sort the signed string.
    const query = Object.entries(params)
      .map(([k, v]) => `${k}=${v}`)
      .join("&");
    const signature = await this.signPayload(query);

    const headers: Record<string, string> = {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "krkn-bot/1.0",
    };

    let url: string;
    let body: string | undefined;

    if (method === "POST") {
      // Matches the official demo: everything (incl. signature) goes in the body.
      params["signature"] = signature;
      url = `${BASE_URL}${path}`;
      body = new URLSearchParams(params).toString();
    } else {
      url = `${BASE_URL}${path}?${query}&signature=${signature}`;
    }

    const resp = await fetch(url, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(12_000),
    });

    const text = await resp.text();
    let json: any;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`Aster non-JSON response (${resp.status}): ${text.slice(0, 200)}`);
    }

    if (!resp.ok || (typeof json?.code === "number" && json.code < 0)) {
      const msg = json?.msg ?? json?.message ?? text.slice(0, 200);
      throw new Error(`Aster API error (code=${json?.code ?? resp.status}): ${msg}`);
    }

    return json as T;
  }

  /**
   * Place a LIMIT BUY order (GTC). Returns the exchange order id as a string.
   */
  async placeOrder(symbol: string, price: string, quantity: string): Promise<string> {
    const data = await this.request<{ orderId?: number | string }>(
      "POST",
      "/api/v3/order",
      {
        symbol,
        side: "BUY",
        type: "LIMIT",
        timeInForce: "GTC",
        quantity,
        price,
      }
    );
    const orderId = data?.orderId;
    if (orderId == null) throw new Error("Aster placeOrder: no orderId returned");
    return String(orderId);
  }

  /**
   * Cancel an order. Silently swallows "order not found / already done" errors.
   */
  async cancelOrder(symbol: string, orderId: string): Promise<void> {
    try {
      await this.request<unknown>("DELETE", "/api/v3/order", { symbol, orderId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/-2011|-2013|unknown.?order|not.?found|does not exist|already/i.test(msg)) return;
      throw err;
    }
  }

  /**
   * Get order status. Aster returns Binance-style status strings:
   *   NEW / PARTIALLY_FILLED = open; FILLED = filled; CANCELED / EXPIRED = canceled.
   */
  async getOrder(orderId: string, symbol: string): Promise<{
    isOpen: boolean;
    reason?: "filled" | "canceled" | "unknown";
    executedQty?: string;
  }> {
    try {
      const data = await this.request<{
        status?: string;
        executedQty?: string;
        origQty?: string;
      }>("GET", "/api/v3/order", { symbol, orderId });
      const state = (data?.status ?? "").toUpperCase();
      const rawExec = data?.executedQty;
      const executedQty = rawExec != null && parseFloat(rawExec) > 0 ? rawExec : undefined;
      if (state === "NEW" || state === "PARTIALLY_FILLED") return { isOpen: true, executedQty };
      if (state === "FILLED") return { isOpen: false, reason: "filled", executedQty };
      if (state === "CANCELED" || state === "EXPIRED" || state === "REJECTED") {
        return { isOpen: false, reason: "canceled", executedQty };
      }
      return { isOpen: false, reason: "unknown", executedQty };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/-2013|unknown.?order|not.?found|does not exist/i.test(msg)) {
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
      const orders = await this.request<any[]>("GET", "/api/v3/openOrders", { symbol });
      if (!Array.isArray(orders) || orders.length === 0) return;
      const buyOrders = orders.filter((o: any) => (o.side ?? "").toUpperCase() === "BUY");
      if (buyOrders.length === 0) return;
      logger.info({ symbol, count: buyOrders.length }, "Aster: cancelling stale open buy orders on startup");
      for (const order of buyOrders) {
        const id = String(order.orderId ?? "");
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
   * Fetch account spot balances (non-zero only).
   * Aster returns Binance-style { balances: [{ asset, free, locked }] }.
   */
  async getBalance(): Promise<Array<{ currency: string; available: string; frozen: string }>> {
    type RawBalance = { asset?: string; free?: string; locked?: string };
    const data = await this.request<{ balances?: RawBalance[] }>("GET", "/api/v3/account");
    const list = Array.isArray(data?.balances) ? data.balances : [];
    return list
      .map((b) => ({
        currency: String(b.asset ?? "").toUpperCase(),
        available: b.free ?? "0",
        frozen: b.locked ?? "0",
      }))
      .filter((b) => b.currency && (parseFloat(b.available) > 0 || parseFloat(b.frozen) > 0));
  }
}

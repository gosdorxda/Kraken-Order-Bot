import type { MarketTicker } from "./krakenBot.js";

const CACHE_TTL_MS = 10_000;
let cache: { data: MarketTicker[]; fetchedAt: number } | null = null;

interface AsterTicker {
  symbol: string;
  lastPrice?: string;
  openPrice?: string;
  highPrice?: string;
  lowPrice?: string;
  volume?: string;
  quoteVolume?: string;
  priceChangePercent?: string;
}

export async function fetchAsterMarket(): Promise<MarketTicker[]> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) return cache.data;

  // GET /api/v3/ticker/24hr -> array of tickers (no bid/ask fields on Aster)
  const resp = await fetch("https://sapi.asterdex.com/api/v3/ticker/24hr", {
    signal: AbortSignal.timeout(15_000),
    headers: { Accept: "application/json" },
  });
  if (!resp.ok) throw new Error(`Aster API error: ${resp.status}`);

  const json: unknown = await resp.json();
  const tickers: AsterTicker[] = Array.isArray(json) ? (json as AsterTicker[]) : [];
  const usdt = tickers.filter((t) => (t.symbol ?? "").toUpperCase().endsWith("USDT"));

  const result: MarketTicker[] = usdt.map((t) => {
    const sym       = t.symbol.toUpperCase();
    const last      = parseFloat(t.lastPrice ?? "0");
    const open      = parseFloat(t.openPrice ?? "0");
    const high      = parseFloat(t.highPrice ?? "0");
    const low       = parseFloat(t.lowPrice  ?? "0");
    const quoteVol  = parseFloat(t.quoteVolume ?? "0");
    const pctRaw    = parseFloat(t.priceChangePercent ?? "NaN");
    const change24h = isNaN(pctRaw)
      ? (open > 0 ? ((last - open) / open) * 100 : 0)
      : pctRaw;
    const price     = last;
    const dp        = price >= 1000 ? 2 : price >= 1 ? 4 : 6;
    const token     = sym.replace(/USDT$/, "");

    return {
      pair:        sym,
      displayName: `${token}/USDT`,
      // Aster's 24h ticker has no bid/ask, so we mirror the last price.
      bid:         last.toFixed(dp),
      ask:         last.toFixed(dp),
      last:        last.toFixed(dp),
      open24h:     (open > 0 ? open : last).toFixed(dp),
      change24h:   Math.round(change24h * 1000) / 1000,
      spread:      (0).toFixed(dp),
      spreadPct:   0,
      volume24h:   isNaN(quoteVol) ? "0" : quoteVol.toFixed(2),
      high24h:     isNaN(high) ? "0" : high.toFixed(dp),
      low24h:      isNaN(low)  ? "0" : low.toFixed(dp),
    };
  });

  cache = { data: result, fetchedAt: Date.now() };
  return result;
}

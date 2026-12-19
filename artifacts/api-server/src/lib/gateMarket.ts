import type { MarketTicker } from "./krakenBot.js";

const CACHE_TTL_MS = 10_000;
let cache: { data: MarketTicker[]; fetchedAt: number } | null = null;

interface GateTicker {
  currency_pair: string;
  last?: string;
  highest_bid?: string;
  lowest_ask?: string;
  change_percentage?: string;
  base_volume?: string;
  quote_volume?: string;
  high_24h?: string;
  low_24h?: string;
}

export async function fetchGateMarket(): Promise<MarketTicker[]> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) return cache.data;

  // GET /spot/tickers -> all spot tickers (includes best bid/ask)
  const resp = await fetch("https://api.gateio.ws/api/v4/spot/tickers", {
    signal: AbortSignal.timeout(15_000),
    headers: { Accept: "application/json" },
  });
  if (!resp.ok) throw new Error(`Gate API error: ${resp.status}`);

  const json: unknown = await resp.json();
  const tickers: GateTicker[] = Array.isArray(json) ? (json as GateTicker[]) : [];
  const usdt = tickers.filter((t) => (t.currency_pair ?? "").toUpperCase().endsWith("_USDT"));

  const result: MarketTicker[] = usdt.map((t) => {
    const sym       = t.currency_pair.toUpperCase();       // BTC_USDT
    const pairId    = sym;                                  // keep Gate's own format
    const last      = parseFloat(t.last ?? "0");
    const bid       = parseFloat(t.highest_bid ?? "0") || last;
    const ask       = parseFloat(t.lowest_ask ?? "0") || last;
    const high      = parseFloat(t.high_24h ?? "0");
    const low       = parseFloat(t.low_24h  ?? "0");
    const quoteVol  = parseFloat(t.quote_volume ?? "0");
    const pctRaw    = parseFloat(t.change_percentage ?? "NaN");
    const change24h = isNaN(pctRaw) ? 0 : pctRaw;
    const price     = last || bid || ask;
    const dp        = price >= 1000 ? 2 : price >= 1 ? 4 : 6;
    const token     = sym.replace("_USDT", "");

    return {
      pair:        pairId,
      displayName: `${token}/USDT`,
      bid:         bid.toFixed(dp),
      ask:         ask.toFixed(dp),
      last:        last.toFixed(dp),
      open24h:     last.toFixed(dp),
      change24h:   Math.round(change24h * 1000) / 1000,
      spread:      (ask > bid ? ask - bid : 0).toFixed(dp),
      spreadPct:   0,
      volume24h:   isNaN(quoteVol) ? "0" : quoteVol.toFixed(2),
      high24h:     isNaN(high) ? "0" : high.toFixed(dp),
      low24h:      isNaN(low)  ? "0" : low.toFixed(dp),
    };
  });

  cache = { data: result, fetchedAt: Date.now() };
  return result;
}

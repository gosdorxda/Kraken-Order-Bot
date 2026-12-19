import type { MarketTicker } from "./krakenBot.js";

const CACHE_TTL_MS = 10_000;
let cache: { data: MarketTicker[]; fetchedAt: number } | null = null;

interface KucoinTicker {
  symbol: string;
  last?: string;
  buy?: string;
  sell?: string;
  changeRate?: string;
  volValue?: string;
  high?: string;
  low?: string;
}

export async function fetchKucoinMarket(): Promise<MarketTicker[]> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) return cache.data;

  // GET /api/v1/market/allTickers -> { data: { ticker: [...] } } (buy/sell = best bid/ask)
  const resp = await fetch("https://api.kucoin.com/api/v1/market/allTickers", {
    signal: AbortSignal.timeout(15_000),
    headers: { Accept: "application/json" },
  });
  if (!resp.ok) throw new Error(`KuCoin API error: ${resp.status}`);

  const json = (await resp.json()) as any;
  const tickers: KucoinTicker[] = Array.isArray(json?.data?.ticker) ? json.data.ticker : [];
  const usdt = tickers.filter((t) => (t.symbol ?? "").toUpperCase().endsWith("-USDT"));

  const result: MarketTicker[] = usdt.map((t) => {
    const sym       = t.symbol.toUpperCase();       // BTC-USDT (keep KuCoin format)
    const last      = parseFloat(t.last ?? "0");
    const bid       = parseFloat(t.buy ?? "0") || last;
    const ask       = parseFloat(t.sell ?? "0") || last;
    const high      = parseFloat(t.high ?? "0");
    const low       = parseFloat(t.low  ?? "0");
    const quoteVol  = parseFloat(t.volValue ?? "0");
    const pctRaw    = parseFloat(t.changeRate ?? "NaN");
    const change24h = isNaN(pctRaw) ? 0 : pctRaw * 100;   // changeRate is a ratio
    const price     = last || bid || ask;
    const dp        = price >= 1000 ? 2 : price >= 1 ? 4 : 6;
    const token     = sym.replace("-USDT", "");

    return {
      pair:        sym,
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

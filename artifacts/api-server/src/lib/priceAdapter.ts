/**
 * Price adapter — sumber harga referensi untuk mode Smart.
 *
 * Bot hanya bergantung pada interface ini; sumber konkret (Jupiter, Birdeye,
 * pool langsung, dll.) bisa ditambah tanpa menyentuh logika bot.
 */
export interface PriceAdapter {
  readonly name: string;
  /** Ambil harga referensi (USD) untuk satu token. */
  getPrice(params: { tokenMint: string }): Promise<ReferencePrice>;
}

export interface ReferencePrice {
  /** Harga per token dalam USD (string, presisi penuh dari sumber). */
  price: string;
  /** Nama adapter/sumber. */
  source: string;
  /** ISO timestamp kapan harga berhasil diambil. */
  fetchedAt: string;
}

// ─── Jupiter Price API (Solana) ────────────────────────────────────────────────
//
// Endpoint saat ini: GET https://api.jup.ag/price/v3?ids=<mint>[,<mint>...]
// Respons BERSARANG DI LUAR (flat): { "<mint>": { usdPrice, blockId, ... } }
// Catatan: lite-api.jup.ag/price/v2 sudah TIDAK ADA (404).
// Token tanpa harga andal DIHILANGKAN dari respons (bukan null).

const JUPITER_PRICE_URL = "https://api.jup.ag/price/v3";
/** Cache per mint agar tidak menghabiskan kuota API di setiap siklus bot. */
const JUPITER_CACHE_TTL_MS = 30_000;

const jupiterCache = new Map<string, { price: string; fetchedAt: number }>();

export class JupiterPriceAdapter implements PriceAdapter {
  readonly name = "jupiter";

  async getPrice(params: { tokenMint: string }): Promise<ReferencePrice> {
    const mint = params.tokenMint.trim();
    if (!mint) throw new Error("Token mint kosong");

    const cached = jupiterCache.get(mint);
    const now = Date.now();
    if (cached && now - cached.fetchedAt < JUPITER_CACHE_TTL_MS) {
      return { price: cached.price, source: this.name, fetchedAt: new Date(cached.fetchedAt).toISOString() };
    }

    const url = `${JUPITER_PRICE_URL}?ids=${encodeURIComponent(mint)}`;
    // API key OPSIONAL: tanpa key = keyless (0,5 req/detik, cukup untuk bot dengan
    // cache 30 detik). Isi env JUPITER_API_KEY untuk limit lebih tinggi.
    const apiKey = process.env["JUPITER_API_KEY"] ?? "";
    const headers: Record<string, string> = { Accept: "application/json" };
    if (apiKey) headers["x-api-key"] = apiKey;
    const resp = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`Jupiter Price API error ${resp.status}: ${text.slice(0, 200)}`);
    }

    const json = (await resp.json()) as Record<string, { usdPrice?: number } | undefined>;
    const entry = json?.[mint];
    const usd = entry?.usdPrice;
    if (usd == null || !isFinite(usd) || usd <= 0) {
      throw new Error(`Jupiter: harga tidak tersedia untuk mint ${mint}`);
    }

    const price = String(usd);
    jupiterCache.set(mint, { price, fetchedAt: now });
    return { price, source: this.name, fetchedAt: new Date(now).toISOString() };
  }
}

/** Daftar adapter yang tersedia — dipakai endpoint test fetch & validasi. */
export const PRICE_ADAPTERS: Record<string, () => PriceAdapter> = {
  jupiter: () => new JupiterPriceAdapter(),
};

export function getPriceAdapter(name: string): PriceAdapter | null {
  const factory = PRICE_ADAPTERS[name];
  return factory ? factory() : null;
}

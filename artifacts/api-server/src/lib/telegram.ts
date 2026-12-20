import { logger } from "./logger.js";

export type TelegramEvent = "fill" | "circuitBreaker" | "startStop";

export interface TelegramEventConfig {
  notifyOnFill: boolean;
  notifyOnCircuitBreaker: boolean;
  notifyOnStartStop: boolean;
}

const DEFAULT_CONFIG: TelegramEventConfig = {
  notifyOnFill: true,
  notifyOnCircuitBreaker: true,
  notifyOnStartStop: false,
};

let _eventConfig: TelegramEventConfig = { ...DEFAULT_CONFIG };

export function getTelegramEventConfig(): TelegramEventConfig {
  return { ..._eventConfig };
}

export function setTelegramEventConfig(config: TelegramEventConfig): void {
  _eventConfig = { ...config };
}

export function isTelegramConfigured(): boolean {
  return !!(process.env["TELEGRAM_BOT_TOKEN"] && process.env["TELEGRAM_CHAT_ID"]);
}

// ─── Format & template notif ────────────────────────────────────────────────────

const EXCHANGE_LABEL: Record<string, string> = {
  kraken: "KRAKEN",
  xt: "XT.COM",
  mexc: "MEXC",
  aster: "ASTER",
  gate: "GATE.IO",
  kucoin: "KUCOIN",
};

/** Nama tampilan exchange untuk header notif. */
export function exchangeLabel(exchange: string): string {
  return EXCHANGE_LABEL[exchange] ?? exchange.toUpperCase();
}

/** Aset dasar dari pair: XXBTZUSD→XBT, BTC_USDT→BTC, btc_usdt→BTC, BTC-USDT→BTC, BTCUSDT→BTC */
export function baseAssetOf(pair: string): string {
  let s = pair.replace(/(ZUSD|USDT|USD)$/i, "").replace(/[_-]$/, "");
  // Kraken: "XXBT" → "XBT", "XETH" → "ETH" (hanya kalau bentuknya X + 3 huruf)
  if (/^X[A-Z]{3}$/.test(s)) s = s.slice(1);
  return s.toUpperCase();
}

/** Tampilkan angka dengan N angka signifikan (untuk nilai < 1). */
function sigFixed(v: number, sig: number): string {
  const decimals = Math.min(12, Math.max(0, Math.ceil(-Math.log10(Math.abs(v))) + (sig - 1)));
  return v.toFixed(decimals);
}

/**
 * Harga dengan presisi cerdas — harga kecil (mis. 0.00001234) tidak pernah
 * terpotong jadi "0.00". Kalau `decimals` diketahui (presisi tick exchange),
 * pakai itu supaya tampil sama dengan yang ada di order book.
 */
export function fmtPrice(raw: string | number, decimals?: number): string {
  const v = typeof raw === "number" ? raw : parseFloat(raw);
  if (!isFinite(v)) return String(raw);
  if (v === 0) return "0";
  if (decimals != null && decimals >= 0) return v.toFixed(decimals);
  if (v >= 1) {
    return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
  }
  return sigFixed(v, 4);
}

/** Nilai USD: ribuan dengan pemisah, nilai kecil tetap terbaca. */
export function fmtUsd(raw: string | number): string {
  const v = typeof raw === "number" ? raw : parseFloat(raw);
  if (!isFinite(v)) return String(raw);
  const abs = Math.abs(v);
  if (abs >= 1) return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return sigFixed(v, 3).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** Kuantitas aset: maksimal 8 desimal, nol di belakang dibuang. */
export function fmtQty(raw: string | number): string {
  const v = typeof raw === "number" ? raw : parseFloat(raw);
  if (!isFinite(v)) return String(raw);
  const s = v.toFixed(8);
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
}

/**
 * Normalisasi angka hasil pengurangan float (mis. 0.29999999999999993) menjadi
 * string bersih (8 desimal, nol di belakang dibuang) — untuk volume fill.
 */
export function cleanQty(v: number): string {
  if (!isFinite(v)) return String(v);
  const s = v.toFixed(8);
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
}

/** Escape karakter khusus HTML Telegram (error message bisa berisi < > &). */
export function tgEscape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function header(exchange: string, pair: string): string {
  return `🔔 <b>${exchangeLabel(exchange)}</b> · <b>${tgEscape(pair.toUpperCase())}</b>\n`;
}

export function tgMessage(exchange: string, pair: string, body: string): string {
  return `${header(exchange, pair)}${body}`;
}

export function tgStart(exchange: string, pair: string): string {
  return `${header(exchange, pair)}▶️ <b>Bot dimulai</b>`;
}

export function tgStop(exchange: string, pair: string): string {
  return `${header(exchange, pair)}⏹️ <b>Bot dihentikan</b>`;
}

export function tgFatal(exchange: string, pair: string, msg: string): string {
  const m = msg.length > 400 ? msg.slice(0, 400) + "…" : msg;
  return `${header(exchange, pair)}⚠️ <b>Berhenti karena error tak terduga</b>\n\n<code>${tgEscape(m)}</code>`;
}

export function tgCircuitBreaker(exchange: string, pair: string, maxErrors: number, msg: string): string {
  const m = msg.length > 400 ? msg.slice(0, 400) + "…" : msg;
  return (
    `${header(exchange, pair)}🚨 <b>Circuit breaker aktif</b>\n` +
    `Bot berhenti setelah <b>${maxErrors}×</b> error berturut-turut.\n\n<code>${tgEscape(m)}</code>`
  );
}

export function tgFill(o: {
  exchange: string;
  pair: string;
  price: string;
  volume: string;
  orderSize: string;
  partial: boolean;
  priceDecimals?: number;
  orderId?: string;
  tradeId?: string;
}): string {
  const base = baseAssetOf(o.pair);
  const total = parseFloat(o.price) * parseFloat(o.volume);
  const vol = o.partial
    ? `${fmtQty(o.volume)} <i>dari ${fmtQty(o.orderSize)}</i>`
    : fmtQty(o.volume);

  const isTrade = Boolean(o.tradeId);
  const icon = isTrade ? "✅" : o.partial ? "🔶" : "✅";
  const label = isTrade ? "Trade terisi" : o.partial ? "Partial fill" : "Order terisi";

  const lines = [
    header(o.exchange, o.pair),
    `${icon} <b>${label}</b>`,
    "",
    `📦 Jumlah: <b>${vol}</b> ${base}`,
    `💰 Harga: <b>$${fmtPrice(o.price, o.priceDecimals)}</b>`,
    `💵 Total: <b>~$${fmtUsd(total)}</b>`,
  ];
  if (o.orderId) lines.push(`🆔 Order: <code>${tgEscape(o.orderId)}</code>`);
  if (o.tradeId) lines.push(`🆔 Trade: <code>${tgEscape(o.tradeId)}</code>`);
  return lines.join("\n");
}

export async function sendTelegramEvent(event: TelegramEvent, text: string): Promise<void> {
  const enabled =
    event === "fill"
      ? _eventConfig.notifyOnFill
      : event === "circuitBreaker"
        ? _eventConfig.notifyOnCircuitBreaker
        : _eventConfig.notifyOnStartStop;
  if (!enabled) return;
  await sendTelegramNotification(text);
}

export async function sendTelegramNotification(text: string): Promise<void> {
  const token = process.env["TELEGRAM_BOT_TOKEN"];
  const chatId = process.env["TELEGRAM_CHAT_ID"];
  if (!token || !chatId) return;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      logger.warn({ status: res.status, body }, "Telegram notification failed");
    }
  } catch (err) {
    logger.warn({ err }, "Telegram notification error");
  }
}

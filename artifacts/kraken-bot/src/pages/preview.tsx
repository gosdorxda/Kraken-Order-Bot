// Halaman PREVIEW desain kartu saldo exchange — data dummy, tidak memakai API.
// Buka di /preview. Pilih variasi yang cocok, lalu terapkan ke dashboard.tsx.
import { useState } from "react";
import { Palette, Play, Square, Settings2, Trash2, CheckCircle2, ChevronDown, Activity } from "lucide-react";
import { ExchangeIcon } from "@/pages/dashboard";

interface Dummy {
  key: string;
  name: string;
  color: string;
  total: number;
  free: number;
  frozen: number;
  bots: number;
  run: number;
  top: number;
  hold: number;
}

const DUMMY: Dummy[] = [
  { key: "kraken", name: "Kraken", color: "#7c3aed", total: 1120.47, free: 980.2, frozen: 140.27, bots: 4, run: 2, top: 1, hold: 1 },
  { key: "xt", name: "XT.com", color: "#0ea5e9", total: 540.1, free: 300.1, frozen: 240, bots: 2, run: 2, top: 2, hold: 0 },
  { key: "mexc", name: "MEXC", color: "#0f766e", total: 2310.88, free: 2100.5, frozen: 210.38, bots: 6, run: 4, top: 3, hold: 1 },
  { key: "aster", name: "Aster", color: "#7c2d12", total: 150, free: 150, frozen: 0, bots: 1, run: 0, top: 0, hold: 0 },
  { key: "gate", name: "Gate.io", color: "#1554b8", total: 875.33, free: 620.33, frozen: 255, bots: 3, run: 3, top: 2, hold: 1 },
  { key: "kucoin", name: "KuCoin", color: "#1b8a5a", total: 420, free: 420, frozen: 0, bots: 2, run: 1, top: 1, hold: 0 },
];

const usd = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Badge jumlah bot — dipakai semua variasi. */
function BotChips({ d }: { d: Dummy }) {
  const chip = "px-1.5 py-0.5 rounded-md text-[10px] font-semibold border leading-none";
  return (
    <div className="flex items-center gap-1 flex-wrap">
      <span className={`${chip} bg-muted/60 border-border text-muted-foreground`}>{d.bots} bot</span>
      {d.run > 0 && <span className={`${chip} bg-emerald-500/15 border-emerald-500/40 text-emerald-400`}>{d.run} run</span>}
      {d.top > 0 && <span className={`${chip} bg-emerald-500/10 border-emerald-500/30 text-emerald-300`}>{d.top} top</span>}
      {d.hold > 0 && <span className={`${chip} bg-sky-500/15 border-sky-500/40 text-sky-400`}>{d.hold} hold</span>}
    </div>
  );
}

/** Progress bar bebas vs tertahan — WAJIB ada di semua variasi. */
function ProgressBar({ free, frozen, active }: { free: number; frozen: number; active: boolean }) {
  const total = free + frozen;
  const pct = total > 0 ? (free / total) * 100 : 100;
  return (
    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
      <div
        className={`h-full rounded-full transition-all duration-500 ${active ? "bg-emerald-400" : "bg-emerald-500"}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function ActiveDot({ active }: { active: boolean }) {
  if (!active) return <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/30" />;
  return <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_1px_#34d39990]" />;
}


/* ─── VARIASI 1 — Compact horizontal (info padat satu baris) ───────────────── */
function CardV1({ d, active, onClick }: { d: Dummy; active: boolean; onClick: () => void }) {
  const pct = d.free + d.frozen > 0 ? (d.free / (d.free + d.frozen)) * 100 : 100;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left rounded-xl border p-3 transition-colors ${
        active ? "border-emerald-500/60 bg-emerald-500/[0.07]" : "border-border bg-card hover:bg-secondary/40"
      }`}
    >
      <div className="flex items-center gap-2.5">
        <ExchangeIcon exchange={d.key} size={30} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-none">{d.name}</p>
          <div className="mt-1.5"><BotChips d={d} /></div>
        </div>
        <div className="text-right shrink-0">
          <p className="font-mono text-sm font-bold tabular-nums">${usd(d.total)}</p>
          <p className="text-[10px] text-muted-foreground mt-0.5 flex items-center justify-end gap-1">
            <ActiveDot active={active} /> bebas ${usd(d.free)}
          </p>
        </div>
      </div>
      <div className="mt-2.5">
        <ProgressBar free={d.free} frozen={d.frozen} active={active} />
        <div className="flex justify-between mt-1 text-[10px]">
          <span className="text-emerald-500 font-medium">{pct.toFixed(0)}% bebas</span>
          {d.frozen > 0 && <span className="text-amber-500 font-medium">${usd(d.frozen)} tertahan</span>}
        </div>
      </div>
    </button>
  );
}

/* ─── VARIASI 2 — Strip aksen warna + angka besar ──────────────────────────── */
function CardV2({ d, active, onClick }: { d: Dummy; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left rounded-xl border overflow-hidden transition-colors ${
        active ? "border-emerald-500/60 bg-emerald-500/[0.07]" : "border-border bg-card hover:bg-secondary/40"
      }`}
    >
      <div className="h-1" style={{ background: active ? "#34d399" : d.color }} />
      <div className="p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ExchangeIcon exchange={d.key} size={22} />
            <span className="text-xs font-semibold">{d.name}</span>
          </div>
          <ActiveDot active={active} />
        </div>
        <p className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${active ? "text-emerald-400" : ""}`}>${usd(d.total)}</p>
        <p className="mt-1 text-[10px] text-muted-foreground">
          bebas <span className="text-emerald-500 font-mono">${usd(d.free)}</span>
          {d.frozen > 0 && <> · <span className="text-amber-500 font-mono">${usd(d.frozen)}</span> tertahan</>}
        </p>
        <div className="mt-2"><ProgressBar free={d.free} frozen={d.frozen} active={active} /></div>
        <div className="mt-2"><BotChips d={d} /></div>
      </div>
    </button>
  );
}

/* ─── VARIASI 3 — Two-tone bar (bebas | tertahan) + angka di kanan ─────────── */
function CardV3({ d, active, onClick }: { d: Dummy; active: boolean; onClick: () => void }) {
  const total = d.free + d.frozen;
  const freePct = total > 0 ? (d.free / total) * 100 : 100;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left rounded-xl border p-3 transition-colors ${
        active ? "border-emerald-500/60 bg-emerald-500/[0.07]" : "border-border bg-card hover:bg-secondary/40"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ExchangeIcon exchange={d.key} size={24} />
          <span className="text-xs font-semibold truncate">{d.name}</span>
        </div>
        <span className={`font-mono text-sm font-bold tabular-nums ${active ? "text-emerald-400" : ""}`}>${usd(d.total)}</span>
      </div>
      <div className="mt-2.5 flex h-2 rounded-full overflow-hidden bg-muted">
        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${freePct}%` }} />
        {d.frozen > 0 && <div className="h-full bg-amber-500/80 transition-all" style={{ width: `${100 - freePct}%` }} />}
      </div>
      <div className="flex justify-between mt-1 text-[10px]">
        <span className="text-emerald-500 font-medium">bebas ${usd(d.free)}</span>
        <span className="text-amber-500 font-medium">tertahan ${usd(d.frozen)}</span>
      </div>
      <div className="mt-2"><BotChips d={d} /></div>
    </button>
  );
}

/* ─── VARIASI 4 — Ikon besar kiri, kolom kanan ─────────────────────────────── */
function CardV4({ d, active, onClick }: { d: Dummy; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left rounded-xl border p-3 flex gap-3 transition-colors ${
        active ? "border-emerald-500/60 bg-emerald-500/[0.07]" : "border-border bg-card hover:bg-secondary/40"
      }`}
    >
      <div className="flex flex-col items-center justify-between shrink-0">
        <ExchangeIcon exchange={d.key} size={34} />
        <ActiveDot active={active} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold truncate">{d.name}</span>
          <span className="font-mono text-sm font-bold tabular-nums shrink-0">${usd(d.total)}</span>
        </div>
        <div className="mt-1.5"><ProgressBar free={d.free} frozen={d.frozen} active={active} /></div>
        <p className="mt-1 text-[10px] text-muted-foreground truncate">
          bebas ${usd(d.free)}{d.frozen > 0 && ` · tertahan ${usd(d.frozen)}`}
        </p>
        <div className="mt-1.5"><BotChips d={d} /></div>
      </div>
    </button>
  );
}

/* ─── Halaman ──────────────────────────────────────────────────────────────── */
const VARIANTS = [
  { id: "v1", title: "V1 · Compact horizontal", sub: "Info padat, total di kanan", C: CardV1 },
  { id: "v2", title: "V2 · Strip aksen + angka besar", sub: "Identitas warna exchange lebih kuat", C: CardV2 },
  { id: "v3", title: "V3 · Two-tone bar", sub: "Bebas & tertahan sebagai segmen terpisah", C: CardV3 },
  { id: "v4", title: "V4 · Ikon besar kiri", sub: "Logo menonjol, layout vertikal", C: CardV4 },
];

export default function Preview() {
  const [active, setActive] = useState<string | null>("mexc");

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm flex items-start gap-2">
        <Palette className="w-4 h-4 mt-0.5 text-amber-400 shrink-0" />
        <div>
          <p className="font-semibold">Halaman preview — data dummy, bukan saldo asli</p>
          <p className="text-muted-foreground text-xs mt-0.5">
            Klik kartu untuk melihat state <b>aktif</b> (hijau). Pilih variasi yang cocok, sebutkan nomornya, nanti saya terapkan ke dashboard.
          </p>
        </div>
      </div>

      {VARIANTS.map(({ id, title, sub, C }) => (
        <section key={id} className="space-y-2">
          <div>
            <h2 className="text-sm font-bold">{title}</h2>
            <p className="text-xs text-muted-foreground">{sub}</p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {DUMMY.map((d) => (
              <C key={d.key} d={d} active={active === d.key} onClick={() => setActive((a) => (a === d.key ? null : d.key))} />
            ))}
          </div>
        </section>
      ))}

      <section className="space-y-2">
        <div>
          <h2 className="text-sm font-bold">Perbandingan ukuran — tampilan 1 baris (6 kartu)</h2>
          <p className="text-xs text-muted-foreground">Simulasi grid seperti dashboard asli</p>
        </div>
        {(["v1", "v3"] as const).map((vid) => {
          const C = VARIANTS.find((v) => v.id === vid)!.C;
          return (
            <div key={vid} className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
              {DUMMY.map((d) => (
                <C key={d.key} d={d} active={active === d.key} onClick={() => setActive((a) => (a === d.key ? null : d.key))} />
              ))}
            </div>
          );
        })}
      </section>

      <BotCardsPreview />
    </div>
  );
}

/* ═══ KARTU BOT — variasi desain (data dummy) ══════════════════════════════════ */

type BotState = "top" | "outbid" | "hold" | "pause" | "cb" | "off";

interface DummyBot {
  key: string;
  exchange: string;
  symbol: string;
  quote: string;
  state: BotState;
  orderPrice: string | null;
  orderVol: string | null;
  lockedUsd: number | null;
  topBid: string;
  maxBid: string;
  cycles: number;
  vol24h: string;
  action: string;
  ago: string;
  spent: string | null;
  oneShot?: boolean;
  holdMax?: boolean;
}

const DUMMY_BOTS: DummyBot[] = [
  { key: "b1", exchange: "mexc", symbol: "BTC", quote: "USDT", state: "top", orderPrice: "46976.67", orderVol: "0.001", lockedUsd: 46.98, topBid: "46976.66", maxBid: "47000", cycles: 128, vol24h: "$12.3M", action: "Placed buy order at 46976.67", ago: "2m", spent: "$182.40 · 4×", holdMax: true },
  { key: "b2", exchange: "gate", symbol: "PEPE", quote: "USDT", state: "outbid", orderPrice: "0.000004124", orderVol: "2400000", lockedUsd: 9.9, topBid: "0.000004125", maxBid: "0.0000042", cycles: 301, vol24h: "$3.1M", action: "Outbid — re-placing at 0.000004125", ago: "baru saja", spent: "$31.20 · 9×" },
  { key: "b3", exchange: "kucoin", symbol: "ETH", quote: "USDT", state: "hold", orderPrice: "3100.00", orderVol: "0.01", lockedUsd: 31, topBid: "3101.50", maxBid: "3100", cycles: 77, vol24h: "$840K", action: "Hold at max — order di 3100.00", ago: "14m", spent: null, oneShot: true, holdMax: true },
  { key: "b4", exchange: "xt", symbol: "SOL", quote: "USDT", state: "pause", orderPrice: null, orderVol: null, lockedUsd: null, topBid: "198.40", maxBid: "195", cycles: 52, vol24h: "$1.2M", action: "Max bid price 195 reached — paused", ago: "1h", spent: "$58.10 · 2×", holdMax: true },
  { key: "b5", exchange: "aster", symbol: "BNB", quote: "USDT", state: "cb", orderPrice: null, orderVol: null, lockedUsd: null, topBid: "612.30", maxBid: "620", cycles: 402, vol24h: "$620K", action: "Circuit breaker tripped after 5 errors", ago: "3h", spent: "$120.00 · 1×" },
  { key: "b6", exchange: "kraken", symbol: "XBT", quote: "USD", state: "off", orderPrice: null, orderVol: null, lockedUsd: null, topBid: "46990.10", maxBid: "47000", cycles: 0, vol24h: "$9.8M", action: "—", ago: "", spent: null },
];

const STATE_META: Record<BotState, { label: string; dot: string; text: string; strip: string }> = {
  top:    { label: "At Top",   dot: "bg-emerald-500", text: "text-emerald-400", strip: "bg-emerald-500" },
  outbid: { label: "Outbid",   dot: "bg-amber-500",   text: "text-amber-400",   strip: "bg-amber-500" },
  hold:   { label: "Hold max", dot: "bg-sky-500",     text: "text-sky-400",     strip: "bg-sky-500" },
  pause:  { label: "Paused",   dot: "bg-amber-500",   text: "text-amber-400",   strip: "bg-amber-500" },
  cb:     { label: "CB",       dot: "bg-red-500",     text: "text-red-400",     strip: "bg-red-500" },
  off:    { label: "Stopped",  dot: "bg-zinc-500",    text: "text-muted-foreground", strip: "bg-zinc-600" },
};

function StatePill({ s }: { s: BotState }) {
  const m = STATE_META[s];
  return (
    <span className={`inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-md text-[11px] font-semibold border leading-none ${m.text} border-current/40`}>
      <span className={`w-1.5 h-1.5 rounded-full ${m.dot} ${s !== "off" ? "animate-pulse" : ""}`} />
      {m.label}
    </span>
  );
}

function ModeChips({ b }: { b: DummyBot }) {
  if (!b.oneShot) return null;
  return <span className="px-1.5 py-0.5 rounded-md bg-violet-500/15 text-violet-300 border border-violet-500/40 text-[10px] font-semibold leading-none">one-shot</span>;
}

const iconBtn = "h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary";

function BotActions({ running }: { running: boolean }) {
  return (
    <div className="flex items-center gap-0.5">
      {running
        ? <button className={`${iconBtn} text-red-400 hover:bg-red-500/10`}><Square className="w-3.5 h-3.5 fill-current" /></button>
        : <button className={`${iconBtn} text-emerald-400 hover:bg-emerald-500/10`}><Play className="w-3.5 h-3.5 fill-current" /></button>}
      <button className={iconBtn}><CheckCircle2 className="w-3.5 h-3.5" /></button>
      <button className={iconBtn}><ChevronDown className="w-3.5 h-3.5" /></button>
      <button className={iconBtn}><Settings2 className="w-3.5 h-3.5" /></button>
      <button className={`${iconBtn} hover:text-red-400`}><Trash2 className="w-3.5 h-3.5" /></button>
    </div>
  );
}


/* ─── B1 — Klasik rapi: header + grid statistik 3 kolom + footer aksi ──────── */
function BotCardB1({ b }: { b: DummyBot }) {
  return (
    <div className={`rounded-xl border overflow-hidden bg-card ${b.state === "cb" ? "border-red-700/50" : b.state === "off" ? "border-border" : "border-emerald-700/40"}`}>
      <div className="px-3 pt-3 pb-2">
        <div className="flex items-center gap-2">
          <ExchangeIcon exchange={b.exchange} size={26} />
          <span className="font-mono font-bold text-sm truncate">{b.symbol}</span>
          <span className="text-[11px] text-muted-foreground font-mono">/{b.quote}</span>
          <StatePill s={b.state} />
          <ModeChips b={b} />
          <div className="ml-auto"><BotActions running={b.state !== "off"} /></div>
        </div>
        <div className="flex items-center gap-2 mt-1 pl-[34px] text-[11px] text-muted-foreground">
          {b.spent && <span>terbeli <span className="font-mono font-semibold text-emerald-400/90">{b.spent}</span></span>}
          <span className="truncate">{b.action}{b.ago && ` · ${b.ago}`}</span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-px bg-border/40 border-t border-border/60 text-center">
        <div className="bg-card py-2 px-1">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Order</p>
          <p className="font-mono text-xs font-semibold mt-0.5 truncate">{b.orderPrice ?? "—"}</p>
          <p className="text-[10px] text-muted-foreground truncate">{b.lockedUsd != null ? `≈ $${b.lockedUsd.toFixed(2)}` : b.orderVol ?? ""}</p>
        </div>
        <div className="bg-card py-2 px-1">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Top Bid / Max</p>
          <p className="font-mono text-xs font-semibold text-emerald-400 mt-0.5 truncate">{b.topBid}</p>
          <p className="text-[10px] text-muted-foreground truncate">max {b.maxBid}</p>
        </div>
        <div className="bg-card py-2 px-1">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Cycle · Vol</p>
          <p className="font-mono text-xs font-semibold mt-0.5">{b.cycles}×</p>
          <p className="text-[10px] text-sky-400/80">{b.vol24h}</p>
        </div>
      </div>
      <div className="px-3 py-2 border-t border-border/60 flex justify-end">
        {b.state !== "off"
          ? <span className="text-[11px] text-red-400 font-semibold">■ Stop</span>
          : <span className="text-[11px] text-emerald-400 font-semibold">▶ Start</span>}
      </div>
    </div>
  );
}

/* ─── B2 — Strip status di atas + harga order besar ────────────────────────── */
function BotCardB2({ b }: { b: DummyBot }) {
  const m = STATE_META[b.state];
  return (
    <div className={`rounded-xl border overflow-hidden bg-card ${b.state === "cb" ? "border-red-700/50" : "border-border"}`}>
      <div className={`h-1 ${m.strip}`} />
      <div className="p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ExchangeIcon exchange={b.exchange} size={24} />
            <div className="min-w-0">
              <p className="font-mono font-bold text-sm leading-none truncate">{b.symbol}<span className="text-[11px] text-muted-foreground font-normal">/{b.quote}</span></p>
              <div className="mt-1"><StatePill s={b.state} /></div>
            </div>
          </div>
          <BotActions running={b.state !== "off"} />
        </div>
        <p className={`mt-2 font-mono text-lg font-bold tabular-nums truncate ${b.orderPrice ? "" : "text-muted-foreground/50"}`}>
          {b.orderPrice ?? "—"}
          {b.orderVol && <span className="text-[11px] font-normal text-muted-foreground"> × {b.orderVol}</span>}
        </p>
        <p className="text-[10px] text-muted-foreground mt-0.5">
          {b.lockedUsd != null ? `≈ $${b.lockedUsd.toFixed(2)} tertahan · ` : ""}top bid <span className="font-mono text-emerald-400">{b.topBid}</span> · max <span className="font-mono">{b.maxBid}</span>
        </p>
        <p className="text-[11px] text-muted-foreground mt-1.5 truncate">
          {b.spent && <span className="mr-2">terbeli <span className="font-mono font-semibold text-emerald-400/90">{b.spent}</span></span>}
          {b.action}{b.ago && ` · ${b.ago}`}
        </p>
        <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/60">
          <span className="text-[10px] text-muted-foreground font-mono">{b.cycles}× cycle · {b.vol24h} vol</span>
          {b.state !== "off"
            ? <span className="text-[11px] text-red-400 font-semibold">■ Stop</span>
            : <span className="text-[11px] text-emerald-400 font-semibold">▶ Start</span>}
        </div>
      </div>
    </div>
  );
}


/* ─── B3 — Terminal: baris label:nilai monospace ───────────────────────────── */
function BotCardB3({ b }: { b: DummyBot }) {
  const m = STATE_META[b.state];
  const row = "flex items-center justify-between gap-2 text-[11px]";
  const k = "text-muted-foreground";
  const v = "font-mono tabular-nums text-right truncate";
  return (
    <div className={`rounded-xl border overflow-hidden bg-card ${b.state === "cb" ? "border-red-700/50" : b.state === "off" ? "border-border" : "border-border"} border-l-2 ${b.state === "cb" ? "border-l-red-500" : b.state === "off" ? "border-l-transparent" : "border-l-emerald-500/70"}`}>
      <div className="p-3 space-y-1">
        <div className="flex items-center gap-2">
          <ExchangeIcon exchange={b.exchange} size={22} />
          <span className="font-mono font-bold text-sm truncate">{b.symbol}</span>
          <span className="text-[11px] text-muted-foreground font-mono">/{b.quote}</span>
          <span className={`ml-auto text-[11px] font-semibold ${m.text}`}>● {m.label}</span>
          <BotActions running={b.state !== "off"} />
        </div>
        <div className={row}><span className={k}>order</span><span className={v}>{b.orderPrice ? `${b.orderPrice} × ${b.orderVol}` : "—"}</span></div>
        <div className={row}><span className={k}>tertahan</span><span className={v}>{b.lockedUsd != null ? `$${b.lockedUsd.toFixed(2)}` : "—"}</span></div>
        <div className={row}><span className={k}>top bid</span><span className={`${v} text-emerald-400`}>{b.topBid}</span></div>
        <div className={row}><span className={k}>max bid</span><span className={v}>{b.maxBid}</span></div>
        <div className={row}><span className={k}>cycle / vol</span><span className={v}>{b.cycles}× · {b.vol24h}</span></div>
        {b.spent && <div className={row}><span className={k}>terbeli</span><span className={`${v} text-emerald-400/90`}>{b.spent}</span></div>}
        <div className={`${row} pt-1.5 border-t border-border/60`}>
          <span className={`${k} truncate`}>{b.action}</span>
          {b.state !== "off"
            ? <span className="text-red-400 font-semibold shrink-0">■</span>
            : <span className="text-emerald-400 font-semibold shrink-0">▶</span>}
        </div>
      </div>
    </div>
  );
}

/* ─── B4 — Dua kolom: identitas kiri, statistik kanan ──────────────────────── */
function BotCardB4({ b }: { b: DummyBot }) {
  return (
    <div className={`rounded-xl border overflow-hidden bg-card ${b.state === "cb" ? "border-red-700/50" : b.state === "off" ? "border-border" : "border-emerald-700/40"}`}>
      <div className="flex">
        <div className="w-[38%] border-r border-border/60 p-3 flex flex-col gap-2">
          <ExchangeIcon exchange={b.exchange} size={32} />
          <div>
            <p className="font-mono font-bold text-sm leading-none break-all">{b.symbol}</p>
            <p className="text-[11px] text-muted-foreground font-mono mt-0.5">/{b.quote}</p>
          </div>
          <StatePill s={b.state} />
          <ModeChips b={b} />
          <div className="mt-auto"><BotActions running={b.state !== "off"} /></div>
        </div>
        <div className="flex-1 p-3 flex flex-col justify-between gap-2">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Order aktif</p>
            <p className="font-mono text-base font-bold tabular-nums truncate">{b.orderPrice ?? "—"}</p>
            <p className="text-[10px] text-muted-foreground">{b.lockedUsd != null ? `≈ $${b.lockedUsd.toFixed(2)}` : "tidak ada order"}</p>
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px]">
            <span className="text-muted-foreground">Top bid</span><span className="font-mono text-right text-emerald-400">{b.topBid}</span>
            <span className="text-muted-foreground">Max</span><span className="font-mono text-right">{b.maxBid}</span>
            <span className="text-muted-foreground">Cycle</span><span className="font-mono text-right">{b.cycles}×</span>
            <span className="text-muted-foreground">Vol 24h</span><span className="font-mono text-right text-sky-400/80">{b.vol24h}</span>
            {b.spent && <><span className="text-muted-foreground">Terbeli</span><span className="font-mono text-right text-emerald-400/90">{b.spent}</span></>}
          </div>
          <p className="text-[10px] text-muted-foreground truncate border-t border-border/60 pt-1.5">{b.action}</p>
        </div>
      </div>
    </div>
  );
}

/* ═══ Varian C — lebih tenang & mudah dibaca ══════════════════════════════════ */

const ACCENT: Record<BotState, string> = {
  top: "border-l-emerald-500",
  outbid: "border-l-amber-500",
  hold: "border-l-sky-500",
  pause: "border-l-amber-500",
  cb: "border-l-red-500",
  off: "border-l-transparent",
};

const lbl = "text-[10px] uppercase tracking-[0.12em] text-muted-foreground/80";
const num = "font-mono text-xs tabular-nums text-right";

/* ─── C1 · Buku besar — baris label:nilai, aksen garis kiri ────────────────── */
function BotCardC1({ b }: { b: DummyBot }) {
  const m = STATE_META[b.state];
  return (
    <div className={`group rounded-lg border border-border bg-card border-l-2 ${ACCENT[b.state]}`}>
      <div className="px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ExchangeIcon exchange={b.exchange} size={20} />
            <span className="font-mono text-sm font-semibold truncate">
              {b.symbol}<span className="text-muted-foreground/60 font-normal">/{b.quote}</span>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`flex items-center gap-1.5 text-[11px] font-medium ${m.text}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
              {m.label}
            </span>
            <div className="hidden group-hover:flex"><BotActions running={b.state !== "off"} /></div>
          </div>
        </div>

        <div className="mt-3 space-y-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className={lbl}>Order</span>
            <span className={num}>{b.orderPrice ? `${b.orderPrice} × ${b.orderVol}` : "—"}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <span className={lbl}>Tertahan</span>
            <span className={num}>{b.lockedUsd != null ? `$${b.lockedUsd.toFixed(2)}` : "—"}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <span className={lbl}>Top bid</span>
            <span className={`${num} text-emerald-400`}>{b.topBid}</span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <span className={lbl}>Batas maks</span>
            <span className={num}>{b.maxBid}</span>
          </div>
        </div>

        <div className="mt-3 pt-2 border-t border-border/50 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
          <span className="font-mono shrink-0">{b.cycles}× · {b.vol24h}</span>
          <span className="truncate">{b.action}</span>
        </div>
      </div>
    </div>
  );
}

/* ─── C2 · Relasi harga — order kita vs top bid jadi fokus ─────────────────── */
function BotCardC2({ b }: { b: DummyBot }) {
  const m = STATE_META[b.state];
  const delta = b.orderPrice ? (parseFloat(b.orderPrice) - parseFloat(b.topBid)) : null;
  return (
    <div className={`group rounded-lg border border-border bg-card border-l-2 ${ACCENT[b.state]}`}>
      <div className="px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ExchangeIcon exchange={b.exchange} size={20} />
            <span className="font-mono text-sm font-semibold truncate">
              {b.symbol}<span className="text-muted-foreground/60 font-normal">/{b.quote}</span>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`flex items-center gap-1.5 text-[11px] font-medium ${m.text}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
              {m.label}
            </span>
            <div className="hidden group-hover:flex"><BotActions running={b.state !== "off"} /></div>
          </div>
        </div>

        <div className="mt-3">
          <p className={lbl}>Order kita</p>
          <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums truncate">
            {b.orderPrice ?? <span className="text-muted-foreground/40 text-base font-normal">tidak ada order</span>}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {b.orderVol && <span className="font-mono">{b.orderVol} {b.symbol}</span>}
            {b.lockedUsd != null && <span className="font-mono"> · ≈ ${b.lockedUsd.toFixed(2)}</span>}
          </p>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-border/50 pt-2">
          <div>
            <p className={lbl}>Top bid</p>
            <p className="font-mono text-sm tabular-nums mt-0.5 text-emerald-400 truncate">{b.topBid}</p>
          </div>
          <div>
            <p className={lbl}>Selisih</p>
            <p className={`font-mono text-sm tabular-nums mt-0.5 ${delta != null && delta >= 0 ? "text-emerald-400" : "text-muted-foreground"}`}>
              {delta != null ? `${delta >= 0 ? "+" : ""}${delta.toPrecision(6)}` : "—"}
            </p>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
          <span>maks <span className="font-mono">{b.maxBid}</span> · <span className="font-mono">{b.cycles}×</span></span>
          <span className="truncate">{b.action}</span>
        </div>
      </div>
    </div>
  );
}

/* ─── C3 · Ringkas — dua baris, untuk banyak bot ───────────────────────────── */
function BotCardC3({ b }: { b: DummyBot }) {
  const m = STATE_META[b.state];
  return (
    <div className={`group rounded-lg border border-border bg-card border-l-2 ${ACCENT[b.state]} px-3.5 py-2.5`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ExchangeIcon exchange={b.exchange} size={18} />
          <span className="font-mono text-sm font-semibold truncate">
            {b.symbol}<span className="text-muted-foreground/60 font-normal">/{b.quote}</span>
          </span>
          <span className={`flex items-center gap-1.5 text-[11px] font-medium ${m.text}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
            {m.label}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[10px] text-muted-foreground font-mono">{b.cycles}×</span>
          <div className="hidden group-hover:flex"><BotActions running={b.state !== "off"} /></div>
        </div>
      </div>
      <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground truncate">
        {b.orderPrice
          ? <><span className="text-foreground font-medium">{b.orderPrice}</span> × {b.orderVol}{b.lockedUsd != null && ` · ≈ $${b.lockedUsd.toFixed(2)}`}</>
          : <span className="text-muted-foreground/50">tidak ada order</span>}
        <span className="mx-1.5 text-border">|</span>
        top <span className="text-emerald-400">{b.topBid}</span>
        <span className="mx-1.5 text-border">|</span>
        maks {b.maxBid}
      </p>
    </div>
  );
}

/* ─── C4 · Tiga angka — kolom tanpa kotak, hanya garis atas ────────────────── */
function BotCardC4({ b }: { b: DummyBot }) {
  const m = STATE_META[b.state];
  return (
    <div className={`group rounded-lg border border-border bg-card ${b.state === "cb" ? "bg-red-950/10" : ""}`}>
      <div className="px-3.5 pt-3 pb-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ExchangeIcon exchange={b.exchange} size={20} />
            <span className="font-mono text-sm font-semibold truncate">
              {b.symbol}<span className="text-muted-foreground/60 font-normal">/{b.quote}</span>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`flex items-center gap-1.5 text-[11px] font-medium ${m.text}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
              {m.label}
            </span>
            <div className="hidden group-hover:flex"><BotActions running={b.state !== "off"} /></div>
          </div>
        </div>
        <div className="mt-2.5 grid grid-cols-3 divide-x divide-border/60 border-t border-border/60 pt-2">
          <div className="pr-2">
            <p className={lbl}>Order</p>
            <p className="font-mono text-sm font-medium tabular-nums mt-0.5 truncate">{b.orderPrice ?? "—"}</p>
            <p className="text-[10px] text-muted-foreground font-mono truncate">{b.lockedUsd != null ? `≈ $${b.lockedUsd.toFixed(2)}` : b.orderVol ?? ""}</p>
          </div>
          <div className="px-2">
            <p className={lbl}>Top bid</p>
            <p className="font-mono text-sm font-medium tabular-nums mt-0.5 text-emerald-400 truncate">{b.topBid}</p>
            <p className="text-[10px] text-muted-foreground font-mono truncate">maks {b.maxBid}</p>
          </div>
          <div className="pl-2">
            <p className={lbl}>Vol 24j</p>
            <p className="font-mono text-sm font-medium tabular-nums mt-0.5 truncate">{b.vol24h}</p>
            <p className="text-[10px] text-muted-foreground font-mono truncate">{b.cycles}× siklus</p>
          </div>
        </div>
        <p className="mt-1.5 text-[10px] text-muted-foreground truncate">{b.action}</p>
      </div>
    </div>
  );
}

/* ═══ Varian D — tombol besar, status menonjol, running jelas ═════════════════ */

const isRunning = (s: BotState) => s === "top" || s === "outbid" || s === "hold";

/** Tombol Start/Stop besar — full width, jadi aksi utama kartu. */
function BigToggle({ state }: { state: BotState }) {
  if (state === "cb") {
    return (
      <button className="w-full h-11 rounded-lg bg-amber-500/15 border border-amber-500/50 text-amber-400 text-sm font-bold flex items-center justify-center gap-2 hover:bg-amber-500/25 transition-colors">
        <Play className="w-4 h-4" /> Mulai Ulang
      </button>
    );
  }
  if (isRunning(state)) {
    return (
      <button className="w-full h-11 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors">
        <Square className="w-4 h-4 fill-current" /> Hentikan Bot
      </button>
    );
  }
  return (
    <button className="w-full h-11 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors">
      <Play className="w-4 h-4 fill-current" /> Jalankan Bot
    </button>
  );
}

/** Mode bot selalu tampil; yang aktif berwarna, yang mati redup. */
function ModeTags({ b }: { b: DummyBot }) {
  const tag = (on: boolean, label: string, onCls: string) => (
    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border leading-none ${on ? onCls : "border-border text-muted-foreground/40"}`}>
      {label}
    </span>
  );
  return (
    <div className="flex items-center gap-1">
      {tag(!!b.oneShot, "one-shot", "bg-violet-500/15 border-violet-500/40 text-violet-300")}
      {tag(!!b.holdMax, "hold at max", "bg-blue-500/15 border-blue-500/40 text-blue-300")}
    </div>
  );
}

/** Aksi sekunder (tanpa start/stop — itu tugas BigToggle). */
function MiniActions() {
  return (
    <div className="flex items-center gap-0.5">
      <button className={iconBtn}><CheckCircle2 className="w-3.5 h-3.5" /></button>
      <button className={iconBtn}><ChevronDown className="w-3.5 h-3.5" /></button>
      <button className={iconBtn}><Settings2 className="w-3.5 h-3.5" /></button>
      <button className={`${iconBtn} hover:text-red-400`}><Trash2 className="w-3.5 h-3.5" /></button>
    </div>
  );
}

/* ─── D1 · Pita status berwarna di atas + tombol besar ──────────────────────── */
function BotCardD1({ b }: { b: DummyBot }) {
  const m = STATE_META[b.state];
  const run = isRunning(b.state);
  return (
    <div className={`rounded-xl border overflow-hidden bg-card ${run ? "border-emerald-600/50 shadow-[0_0_16px_-4px_rgba(16,185,129,0.55)]" : b.state === "cb" ? "border-red-700/60" : "border-border"}`}>
      <div className={`px-3.5 py-2.5 ${run ? "bg-emerald-500/10" : b.state === "cb" ? "bg-red-500/10" : b.state === "pause" ? "bg-amber-500/10" : "bg-muted/40"}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ExchangeIcon exchange={b.exchange} size={24} />
            <span className="font-mono font-bold truncate">
              {b.symbol}<span className="text-muted-foreground/60 font-normal">/{b.quote}</span>
            </span>
          </div>
          <span className={`flex items-center gap-2 text-sm font-bold shrink-0 ${m.text}`}>
            <span className={`w-2.5 h-2.5 rounded-full ${m.dot} ${run ? "animate-pulse" : ""}`} />
            {m.label}
          </span>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <ModeTags b={b} />
          <MiniActions />
        </div>
      </div>
      <div className="px-3.5 py-3 grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <p className={lbl}>Order</p>
          <p className="font-mono text-sm font-semibold mt-0.5 truncate">{b.orderPrice ?? "—"}</p>
          <p className="text-[10px] text-muted-foreground font-mono truncate">{b.lockedUsd != null ? `≈ $${b.lockedUsd.toFixed(2)}` : b.orderVol ?? ""}</p>
        </div>
        <div className="min-w-0">
          <p className={lbl}>Top bid</p>
          <p className="font-mono text-sm font-semibold mt-0.5 text-emerald-400 truncate">{b.topBid}</p>
          <p className="text-[10px] text-muted-foreground font-mono truncate">maks {b.maxBid} · {b.cycles}×</p>
        </div>
      </div>
      <div className="px-3.5 pb-3"><BigToggle state={b.state} /></div>
    </div>
  );
}

/* ─── D2 · Segel status besar di kiri + tombol besar ────────────────────────── */
function BotCardD2({ b }: { b: DummyBot }) {
  const m = STATE_META[b.state];
  const run = isRunning(b.state);
  return (
    <div className={`rounded-xl border overflow-hidden bg-card ${run ? "border-emerald-600/50" : b.state === "cb" ? "border-red-700/60" : "border-border"}`}>
      <div className="flex">
        <div className={`w-[76px] shrink-0 flex flex-col items-center justify-center gap-1 py-3 ${run ? "bg-emerald-500/10" : b.state === "cb" ? "bg-red-500/10" : b.state === "pause" ? "bg-amber-500/10" : "bg-muted/40"}`}>
          <span className={`w-3 h-3 rounded-full ${m.dot} ${run ? "animate-pulse" : ""}`} />
          <span className={`text-[11px] font-bold text-center leading-tight px-1 ${m.text}`}>{m.label}</span>
        </div>
        <div className="flex-1 min-w-0 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ExchangeIcon exchange={b.exchange} size={22} />
              <span className="font-mono font-bold text-sm truncate">{b.symbol}<span className="text-muted-foreground/60 font-normal">/{b.quote}</span></span>
            </div>
            <MiniActions />
          </div>
          <div className="mt-1"><ModeTags b={b} /></div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className="min-w-0"><span className={`${lbl} block`}>Order</span><span className="font-mono text-xs font-semibold truncate block">{b.orderPrice ?? "—"}</span></div>
            <div className="min-w-0"><span className={`${lbl} block`}>Top bid</span><span className="font-mono text-xs font-semibold text-emerald-400 truncate block">{b.topBid}</span></div>
          </div>
          <p className="text-[10px] text-muted-foreground mt-1.5 truncate">maks {b.maxBid} · {b.cycles}× · {b.action}</p>
        </div>
      </div>
      <div className="px-3 pb-3"><BigToggle state={b.state} /></div>
    </div>
  );
}

/* ─── D3 · Status di tengah besar, ring hijau saat running ──────────────────── */
function BotCardD3({ b }: { b: DummyBot }) {
  const m = STATE_META[b.state];
  const run = isRunning(b.state);
  return (
    <div className={`rounded-xl border bg-card p-3 flex flex-col gap-2.5 ${run ? "border-emerald-500/60 ring-2 ring-emerald-500/20" : b.state === "cb" ? "border-red-700/60 ring-2 ring-red-500/15" : "border-border"}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ExchangeIcon exchange={b.exchange} size={24} />
          <span className="font-mono font-bold truncate">{b.symbol}<span className="text-muted-foreground/60 font-normal">/{b.quote}</span></span>
        </div>
        <MiniActions />
      </div>
      <div className={`rounded-lg px-3 py-2.5 text-center ${run ? "bg-emerald-500/10" : b.state === "cb" ? "bg-red-500/10" : b.state === "pause" ? "bg-amber-500/10" : "bg-muted/50"}`}>
        <span className={`inline-flex items-center justify-center gap-2 text-base font-bold ${m.text}`}>
          <span className={`w-3 h-3 rounded-full ${m.dot} ${run ? "animate-pulse" : ""}`} />
          {m.label}
        </span>
        <p className="font-mono text-lg font-semibold tabular-nums mt-1 truncate">{b.orderPrice ?? "—"}</p>
        <p className="text-[10px] text-muted-foreground font-mono">{b.lockedUsd != null ? `≈ $${b.lockedUsd.toFixed(2)}` : "tidak ada order"} · top <span className="text-emerald-400">{b.topBid}</span> · maks {b.maxBid}</p>
      </div>
      <div className="flex items-center justify-between gap-2">
        <ModeTags b={b} />
        <span className="text-[10px] text-muted-foreground font-mono">{b.cycles}×</span>
      </div>
      <BigToggle state={b.state} />
    </div>
  );
}

/* ─── D4 · Tiga angka + tombol besar ───────────────────────────────────────── */
function BotCardD4({ b }: { b: DummyBot }) {
  const m = STATE_META[b.state];
  const run = isRunning(b.state);
  return (
    <div className={`rounded-xl border bg-card overflow-hidden ${run ? "border-emerald-600/50" : b.state === "cb" ? "border-red-700/60" : "border-border"}`}>
      <div className="px-3.5 pt-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ExchangeIcon exchange={b.exchange} size={22} />
            <span className="font-mono font-bold text-sm truncate">{b.symbol}<span className="text-muted-foreground/60 font-normal">/{b.quote}</span></span>
          </div>
          <span className={`flex items-center gap-1.5 text-xs font-bold ${m.text}`}>
            <span className={`w-2 h-2 rounded-full ${m.dot} ${run ? "animate-pulse" : ""}`} />
            {m.label}
          </span>
        </div>
        <div className="mt-2.5 grid grid-cols-3 divide-x divide-border/60 border-y border-border/60 py-2 text-center">
          <div className="px-1 min-w-0">
            <p className={lbl}>Order</p>
            <p className="font-mono text-sm font-semibold mt-0.5 truncate">{b.orderPrice ?? "—"}</p>
          </div>
          <div className="px-1 min-w-0">
            <p className={lbl}>Top bid</p>
            <p className="font-mono text-sm font-semibold mt-0.5 text-emerald-400 truncate">{b.topBid}</p>
          </div>
          <div className="px-1 min-w-0">
            <p className={lbl}>Batas maks</p>
            <p className="font-mono text-sm font-semibold mt-0.5 truncate">{b.maxBid}</p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 py-2">
          <ModeTags b={b} />
          <MiniActions />
        </div>
      </div>
      <div className="px-3.5 pb-3"><BigToggle state={b.state} /></div>
    </div>
  );
}

/* ─── D5 · Super ringkas tapi tombol tetap besar ───────────────────────────── */
function BotCardD5({ b }: { b: DummyBot }) {
  const m = STATE_META[b.state];
  const run = isRunning(b.state);
  return (
    <div className={`rounded-xl border bg-card p-3 ${run ? "border-emerald-600/50" : b.state === "cb" ? "border-red-700/60" : "border-border"}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ExchangeIcon exchange={b.exchange} size={20} />
          <span className="font-mono font-bold text-sm truncate">{b.symbol}<span className="text-muted-foreground/60 font-normal">/{b.quote}</span></span>
        </div>
        <span className={`flex items-center gap-1.5 text-[11px] font-bold ${m.text}`}>
          <span className={`w-2 h-2 rounded-full ${m.dot} ${run ? "animate-pulse" : ""}`} />
          {m.label}
        </span>
      </div>
      <p className="mt-1.5 font-mono text-xs text-muted-foreground truncate">
        {b.orderPrice ? <><span className="text-foreground font-semibold">{b.orderPrice}</span> × {b.orderVol}</> : "tidak ada order"}
        <span className="mx-1.5 text-border">|</span>top <span className="text-emerald-400">{b.topBid}</span>
        <span className="mx-1.5 text-border">|</span>maks {b.maxBid}
      </p>
      <div className="mt-2"><ModeTags b={b} /></div>
      <div className="mt-2.5"><BigToggle state={b.state} /></div>
    </div>
  );
}

/* ═══ Varian E — kerangka kartu ASLI, detail dirapikan ═════════════════════════ */

/** Ukuran tombol sama seperti kartu asli (h-9). */
function OrigToggle({ state }: { state: BotState }) {
  if (state === "cb") {
    return (
      <button className="w-full h-9 rounded-md bg-amber-500/15 border border-amber-500/50 text-amber-400 text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-amber-500/25 transition-colors">
        <Play className="w-3 h-3 fill-current" />Mulai Ulang
      </button>
    );
  }
  if (isRunning(state)) {
    return (
      <button className="w-full h-9 rounded-md bg-destructive text-destructive-foreground text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-destructive/90 transition-colors">
        <Square className="w-3 h-3 fill-current" />Stop
      </button>
    );
  }
  return (
    <button className="w-full h-9 rounded-md bg-primary text-primary-foreground text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-primary/90 transition-colors">
      <Play className="w-3 h-3 fill-current" />Start
    </button>
  );
}

/** Tag mode gaya kartu asli (tanpa emoji). */
function OrigModeTags({ b }: { b: DummyBot }) {
  return (
    <>
      {b.oneShot && <span className="px-2 py-0.5 rounded-md bg-violet-500/15 text-violet-300 border border-violet-500/40 text-[11px] font-semibold">one-shot</span>}
      {b.holdMax && <span className="px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/40 text-[11px] font-semibold">hold-at-max</span>}
    </>
  );
}

/* ─── E1 · Asli dirapikan — grid statistik bersih tanpa kotak abu ───────────── */
function BotCardE1({ b }: { b: DummyBot }) {
  const run = isRunning(b.state);
  return (
    <div className={`rounded-xl border bg-card overflow-hidden flex flex-col ${run ? "border-emerald-700/40" : b.state === "cb" ? "border-red-700/50" : b.state === "pause" ? "border-orange-700/50" : "border-border"}`}>
      <div className="flex items-start justify-between px-4 pt-3.5 pb-2 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <ExchangeIcon exchange={b.exchange} size={32} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="font-mono font-extrabold text-base tracking-tight truncate">{b.symbol}</span>
              <span className="text-[11px] text-muted-foreground font-mono shrink-0">/{b.quote}</span>
              <StatePill s={b.state} />
            </div>
            <div className="flex items-center gap-2 mt-0.5 min-h-[14px] text-[11px] text-muted-foreground">
              {b.spent && <span>terbeli <span className="font-mono font-semibold text-emerald-400/90">{b.spent}</span></span>}
              <span className="truncate">{b.action}{b.ago && ` · ${b.ago}`}</span>
            </div>
          </div>
        </div>
        <MiniActions />
      </div>

      <div className="mx-4 mb-3 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-border/60 pt-2.5">
        <div>
          <p className={lbl}>Order</p>
          <p className="font-mono text-sm font-bold text-primary leading-tight mt-0.5 truncate">{b.orderPrice ?? "—"}</p>
          <p className="font-mono text-[11px] text-muted-foreground">{b.orderVol ? `· ${b.orderVol}` : ""}</p>
        </div>
        <div>
          <p className={lbl}>Top bid</p>
          <p className="font-mono text-sm font-bold text-emerald-400 leading-tight mt-0.5 truncate">{b.topBid}</p>
          <p className="font-mono text-[11px] text-muted-foreground">max {b.maxBid}</p>
        </div>
        <div>
          <p className={lbl}>Siklus</p>
          <p className="font-mono text-sm font-semibold leading-tight mt-0.5">{b.cycles}</p>
        </div>
        <div>
          <p className={lbl}>Tertahan</p>
          <p className="font-mono text-sm font-semibold text-amber-400/80 leading-tight mt-0.5">{b.lockedUsd != null ? `~$${b.lockedUsd.toFixed(2)}` : "—"}</p>
        </div>
        <div className="col-span-2">
          <p className={lbl}>Vol 24 jam</p>
          <p className="font-mono text-sm font-semibold text-sky-400/80 leading-tight mt-0.5">{b.vol24h}</p>
        </div>
      </div>

      {(b.oneShot || b.holdMax) && (
        <div className="px-4 pb-2 flex flex-wrap gap-1.5"><OrigModeTags b={b} /></div>
      )}

      <div className="mt-auto border-t border-border/40 px-4 py-2.5"><OrigToggle state={b.state} /></div>
    </div>
  );
}

/* ─── E2 · Asli + strip status tipis di atas ────────────────────────────────── */
function BotCardE2({ b }: { b: DummyBot }) {
  const m = STATE_META[b.state];
  const run = isRunning(b.state);
  return (
    <div className={`rounded-xl border bg-card overflow-hidden flex flex-col ${run ? "border-emerald-700/40" : b.state === "cb" ? "border-red-700/50" : "border-border"}`}>
      <div className={`h-0.5 ${m.strip}`} />
      <div className="flex items-start justify-between px-4 pt-3 pb-2 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <ExchangeIcon exchange={b.exchange} size={32} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="font-mono font-extrabold text-base tracking-tight truncate">{b.symbol}</span>
              <span className="text-[11px] text-muted-foreground font-mono shrink-0">/{b.quote}</span>
            </div>
            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
              <StatePill s={b.state} />
              <OrigModeTags b={b} />
            </div>
          </div>
        </div>
        <MiniActions />
      </div>
      <div className="px-4 pb-2 text-[11px] text-muted-foreground truncate">
        {b.spent && <span className="mr-2">terbeli <span className="font-mono font-semibold text-emerald-400/90">{b.spent}</span></span>}
        {b.action}{b.ago && ` · ${b.ago}`}
      </div>
      <div className="mx-4 mb-3 grid grid-cols-3 gap-3 border-t border-border/60 pt-2.5 text-center">
        <div className="min-w-0">
          <p className={lbl}>Order</p>
          <p className="font-mono text-sm font-bold text-primary mt-0.5 truncate">{b.orderPrice ?? "—"}</p>
        </div>
        <div className="min-w-0">
          <p className={lbl}>Top bid</p>
          <p className="font-mono text-sm font-bold text-emerald-400 mt-0.5 truncate">{b.topBid}</p>
        </div>
        <div className="min-w-0">
          <p className={lbl}>Tertahan</p>
          <p className="font-mono text-sm font-semibold text-amber-400/80 mt-0.5 truncate">{b.lockedUsd != null ? `~$${b.lockedUsd.toFixed(2)}` : "—"}</p>
        </div>
      </div>
      <div className="mt-auto border-t border-border/40 px-4 py-2.5"><OrigToggle state={b.state} /></div>
    </div>
  );
}

/* ─── E3 · Asli + aksi ikut di footer, header lebih lega ────────────────────── */
function BotCardE3({ b }: { b: DummyBot }) {
  const run = isRunning(b.state);
  return (
    <div className={`rounded-xl border bg-card overflow-hidden flex flex-col ${run ? "border-emerald-700/40" : b.state === "cb" ? "border-red-700/50" : b.state === "pause" ? "border-orange-700/50" : "border-border"}`}>
      <div className="px-4 pt-3.5 pb-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <ExchangeIcon exchange={b.exchange} size={32} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="font-mono font-extrabold text-base tracking-tight truncate">{b.symbol}</span>
              <span className="text-[11px] text-muted-foreground font-mono shrink-0">/{b.quote}</span>
              <StatePill s={b.state} />
            </div>
            <div className="flex items-center gap-2 mt-0.5 min-h-[14px] text-[11px] text-muted-foreground">
              {b.spent && <span>terbeli <span className="font-mono font-semibold text-emerald-400/90">{b.spent}</span></span>}
              <span className="truncate">{b.action}{b.ago && ` · ${b.ago}`}</span>
            </div>
          </div>
        </div>
      </div>
      <div className="mx-4 mb-3 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-border/60 pt-2.5">
        <div>
          <p className={lbl}>Order</p>
          <p className="font-mono text-sm font-bold text-primary leading-tight mt-0.5 truncate">{b.orderPrice ?? "—"}</p>
          <p className="font-mono text-[11px] text-muted-foreground">{b.orderVol ? `· ${b.orderVol}` : ""}</p>
        </div>
        <div>
          <p className={lbl}>Top bid</p>
          <p className="font-mono text-sm font-bold text-emerald-400 leading-tight mt-0.5 truncate">{b.topBid}</p>
          <p className="font-mono text-[11px] text-muted-foreground">max {b.maxBid}</p>
        </div>
        <div>
          <p className={lbl}>Siklus · Vol</p>
          <p className="font-mono text-sm font-semibold leading-tight mt-0.5">{b.cycles} · <span className="text-sky-400/80">{b.vol24h}</span></p>
        </div>
        <div>
          <p className={lbl}>Tertahan</p>
          <p className="font-mono text-sm font-semibold text-amber-400/80 leading-tight mt-0.5">{b.lockedUsd != null ? `~$${b.lockedUsd.toFixed(2)}` : "—"}</p>
        </div>
      </div>
      {(b.oneShot || b.holdMax) && (
        <div className="px-4 pb-2 flex flex-wrap gap-1.5"><OrigModeTags b={b} /></div>
      )}
      <div className="mt-auto border-t border-border/40 px-4 py-2.5 flex items-center gap-2">
        <div className="flex-1"><OrigToggle state={b.state} /></div>
        <MiniActions />
      </div>
    </div>
  );
}

const BOT_VARIANTS_E = [
  { id: "e1", title: "E1 · Asli dirapikan", sub: "Kerangka kartu asli, kotak abu grid statistik diganti garis tipis — lebih bersih", C: BotCardE1 },
  { id: "e2", title: "E2 · Asli + strip status", sub: "Garis warna status tipis di atas kartu, statistik 3 kolom", C: BotCardE2 },
  { id: "e3", title: "E3 · Asli + aksi di footer", sub: "Header lebih lega; ikon aksi pindah ke samping tombol Start/Stop", C: BotCardE3 },
];

const BOT_VARIANTS_D = [
  { id: "d1", title: "D1 · Pita status di atas", sub: "Header berwarna sesuai status + glow hijau saat running, tombol besar di bawah", C: BotCardD1 },
  { id: "d2", title: "D2 · Segel status kiri", sub: "Blok status besar di kiri (titik + label), info di kanan, tombol besar", C: BotCardD2 },
  { id: "d3", title: "D3 · Status di tengah", sub: "Panel status besar di tengah dengan harga order, ring hijau saat running", C: BotCardD3 },
  { id: "d4", title: "D4 · Tiga angka + tombol besar", sub: "Order / Top bid / Batas maks sejajar, mode & aksi di tengah, tombol besar", C: BotCardD4 },
  { id: "d5", title: "D5 · Ringkas + tombol besar", sub: "Info minimal dua baris, tapi Start/Stop tetap jadi elemen terbesar", C: BotCardD5 },
];

const BOT_VARIANTS_C = [
  { id: "c1", title: "C1 · Buku besar", sub: "Baris label:nilai rapi, aksen garis kiri sesuai status. Aksi muncul saat hover", C: BotCardC1 },
  { id: "c2", title: "C2 · Relasi harga", sub: "Harga order kita vs top bid + selisih — inti strategi top-of-book langsung terlihat", C: BotCardC2 },
  { id: "c3", title: "C3 · Ringkas", sub: "Dua baris saja, paling hemat ruang untuk banyak bot", C: BotCardC3 },
  { id: "c4", title: "C4 · Tiga angka", sub: "Tiga kolom dipisah garis tipis, tanpa kotak/pill", C: BotCardC4 },
];

const BOT_VARIANTS = [
  { id: "b1", title: "B1 · Klasik rapi", sub: "Header + grid 3 kolom + footer aksi — paling seimbang", C: BotCardB1 },
  { id: "b2", title: "B2 · Harga order besar", sub: "Strip status di atas, harga aktif jadi fokus", C: BotCardB2 },
  { id: "b3", title: "B3 · Terminal", sub: "Baris label:nilai monospace, aksen kiri sesuai status", C: BotCardB3 },
  { id: "b4", title: "B4 · Dua kolom", sub: "Identitas kiri, statistik kanan — lebar kartu lebih efisien", C: BotCardB4 },
];

function BotCardsPreview() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Activity className="w-4 h-4 text-primary" />
        <h2 className="text-sm font-bold">Kartu Bot — data dummy, 6 kondisi status</h2>
      </div>
      <p className="text-xs text-muted-foreground -mt-4">
        Varian E (tiruan kartu asli yang dirapikan) paling atas, lalu D (tombol besar), C, dan B.
      </p>
      {[...BOT_VARIANTS_E, ...BOT_VARIANTS_D, ...BOT_VARIANTS_C, ...BOT_VARIANTS].map(({ id, title, sub, C }) => (
        <section key={id} className="space-y-2">
          <div>
            <h3 className="text-sm font-semibold">{title}</h3>
            <p className="text-xs text-muted-foreground">{sub}</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {DUMMY_BOTS.map((b) => <C key={b.key} b={b} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

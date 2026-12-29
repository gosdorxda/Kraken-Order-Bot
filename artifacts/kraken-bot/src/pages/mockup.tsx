import { useState } from "react";
import { ChevronDown, ChevronUp, ArrowUpDown, BookOpen } from "lucide-react";

// ═══════════════════════════════════════════════════════════════════════════
// MOCKUP KARTU BOT — data dummy, tanpa backend.
// Buka di browser untuk membandingkan varian sebelum diimplementasikan.
// ═══════════════════════════════════════════════════════════════════════════

type Variant = "current" | "table" | "table-compact" | "table-2col";

const dummyBots = [
  {
    id: "EATUSD",
    base: "EAT",
    quote: "USD",
    exchange: "kraken",
    strategy: "smart" as const,
    isWallMode: true,
    status: {
      running: true,
      currentOrderPrice: "0.000653",
      currentOrderVolume: "39500",
      topBidPrice: "0.000653",
      topBidOwner: "other" as const,
      cycleCount: 18,
      lockedUsd: "~25.79",
      lastAction: "Smart: hold di max dinamis 0.000747",
      vol24h: "$788.00",
    },
    config: {
      minGapPct: "10",
      dynamicMax: "0.000747",
      refPrice: "$0.00082959",
      refPriceAt: "34d lalu",
      minBid: "0.000500",
      wallThreshold: "5000",
      rivalThreshold: "1000",
      tickSize: "0.000001",
      maxStaleMinutes: "10",
    },
  },
  {
    id: "SOLUSD",
    base: "SOL",
    quote: "USD",
    exchange: "kraken",
    strategy: "smart" as const,
    isWallMode: false,
    status: {
      running: true,
      currentOrderPrice: "142.15",
      currentOrderVolume: "0.5",
      topBidPrice: "142.16",
      topBidOwner: "bot" as const,
      cycleCount: 231,
      lockedUsd: "~71.07",
      lastAction: "Smart: bertahan di 142.15",
      vol24h: "$1.2M",
    },
    config: {
      minGapPct: "5",
      dynamicMax: "150.20",
      refPrice: "$158.10",
      refPriceAt: "2m lalu",
      minBid: "",
      wallThreshold: "",
      rivalThreshold: "1000",
      tickSize: "0.01",
      maxStaleMinutes: "10",
    },
  },
  {
    id: "PEPEUSDT",
    base: "PEPE",
    quote: "USDT",
    exchange: "mexc",
    strategy: "pro" as const,
    isWallMode: true,
    status: {
      running: false,
      currentOrderPrice: null,
      currentOrderVolume: null,
      topBidPrice: "0.0000084",
      topBidOwner: "none" as const,
      cycleCount: 0,
      lockedUsd: null,
      lastAction: "Smart-Tembok: bertahan di 0.0000738",
      vol24h: "$2.4M",
    },
    config: {
      minGapPct: "",
      dynamicMax: "",
      refPrice: "",
      refPriceAt: "",
      minBid: "0.000008",
      wallThreshold: "5000",
      rivalThreshold: "",
      tickSize: "0.00000001",
      maxStaleMinutes: "",
    },
  },
];

// ─── Komponen kecil ───────────────────────────────────────────────────────────

function Row({ label, value, mono = true, valueClass = "" }: { label: string; value: string; mono?: boolean; valueClass?: string }) {
  return (
    <div className="flex items-center justify-between py-2 px-3 border-b border-border/50 last:border-b-0">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={`text-xs font-medium tabular-nums text-right ${mono ? "font-mono" : ""} ${valueClass}`}>
        {value}
      </span>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] uppercase tracking-wider text-muted-foreground/70 font-semibold px-3 pt-2.5 pb-1.5 border-b border-border/50">
      {children}
    </p>
  );
}

function Badge({ children, color }: { children: React.ReactNode; color: string }) {
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-semibold leading-none whitespace-nowrap ${color}`}>
      {children}
    </span>
  );
}

function PositionChip({ owner, running, strategy }: { owner: string; running: boolean; strategy: string }) {
  if (!running) return <Badge color="bg-muted text-white">Stopped</Badge>;
  if (strategy === "pro") return <Badge color="bg-violet-600 text-white">🧱 Tembok</Badge>;
  if (owner === "bot") return <Badge color="bg-emerald-600 text-white">At Top</Badge>;
  return <Badge color="bg-amber-600 text-white">Outbid</Badge>;
}

function CardHeader({ bot, right }: { bot: (typeof dummyBots)[number]; right?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between px-4 pt-4 pb-2 gap-2">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 font-black text-sm text-white bg-violet-600">
          {bot.exchange === "kraken" ? "K" : "M"}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="font-mono font-extrabold text-base tracking-tight">{bot.base}</span>
            <span className="text-[11px] text-muted-foreground font-mono shrink-0">/{bot.quote}</span>
            <PositionChip owner={bot.status.topBidOwner} running={bot.status.running} strategy={bot.strategy} />
          </div>
          <div className="flex items-center gap-2 mt-0.5 min-h-[14px]">
            <span className="text-[11px] text-muted-foreground">Aktivitas baru saja</span>
          </div>
        </div>
      </div>
      {right}
    </div>
  );
}

// ─── Varian 1: Tampilan SEKARANG ─────────────────────────────────────────────

function CardCurrent({ bot }: { bot: (typeof dummyBots)[number] }) {
  return (
    <div className="border rounded-xl overflow-hidden border-emerald-700/40 bg-card">
      <CardHeader bot={bot} />
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 pb-3">
        <div>
          <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5 font-medium">Order</p>
          <p className="font-mono text-sm font-bold text-primary leading-tight">{bot.status.currentOrderPrice ?? "—"}</p>
          <p className="font-mono text-[11px] text-muted-foreground">· {bot.status.currentOrderVolume ?? "—"}</p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5 font-medium">Top Bid</p>
          <p className="font-mono text-sm font-bold text-emerald-400 leading-tight">{bot.status.topBidPrice}</p>
          <p className="font-mono text-[11px] text-muted-foreground">max {bot.config.dynamicMax || "—"}</p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5 font-medium">Siklus</p>
          <p className="font-mono text-sm font-semibold leading-tight">{bot.status.cycleCount}</p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5 font-medium">Terkunci</p>
          <p className="font-mono text-sm font-semibold text-amber-400/80 leading-tight">{bot.status.lockedUsd ?? "—"}</p>
        </div>
        {bot.strategy === "smart" && (
          <div className="border-t border-border/30 pt-2 mt-0.5">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5 font-medium">Harga Referensi</p>
            <p className="font-mono text-sm font-semibold text-primary leading-tight">{bot.config.refPrice}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">update terakhir {bot.config.refPriceAt}</p>
          </div>
        )}
        <div className="border-t border-border/30 pt-2 mt-0.5">
          <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5 font-medium">Vol 24h</p>
          <p className="font-mono text-sm font-semibold text-sky-400/80 leading-tight">{bot.status.vol24h}</p>
        </div>
      </div>
      <div className="px-4 pb-3 flex flex-wrap gap-1.5">
        {bot.strategy === "smart" && <Badge color="bg-primary text-primary-foreground">🧠 smart</Badge>}
        {bot.strategy === "pro" && <Badge color="bg-primary text-primary-foreground">🧱 pro</Badge>}
      </div>
    </div>
  );
}

// ─── Varian 3: TABEL ringkas (default tertutup) ─────────────────────────────

function CardTableCompact({ bot }: { bot: (typeof dummyBots)[number] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border rounded-xl overflow-hidden border-emerald-700/40 bg-card">
      <CardHeader
        bot={bot}
        right={
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary"
            title={open ? "Tutup" : "Buka detail"}
          >
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        }
      />

      <div className="px-4 pb-3">
        <div className="border-y border-border rounded-md overflow-hidden">
          <Row label="Order" value={bot.status.currentOrderPrice ?? "—"} valueClass="text-primary" />
          <Row label="Terkunci" value={bot.status.lockedUsd ?? "—"} valueClass="text-amber-400/80" />
          <Row label="Top bid" value={bot.status.topBidPrice} valueClass="text-emerald-400" />
          {bot.strategy === "smart" ? (
            <Row label="Max dinamis" value={bot.config.dynamicMax} valueClass="text-primary" />
          ) : (
            <Row label="Siklus" value={String(bot.status.cycleCount)} />
          )}
        </div>

        {open && (
          <>
            <SectionTitle>Detail</SectionTitle>
            <div className="border-y border-border rounded-md overflow-hidden">
              <Row label="Volume" value={bot.status.currentOrderVolume ?? "—"} />
              <Row label="Siklus" value={String(bot.status.cycleCount)} />
              <Row label="Vol 24h" value={bot.status.vol24h} valueClass="text-sky-400/80" />
              {bot.strategy === "smart" && (
                <>
                  <Row label="Min gap" value={`${bot.config.minGapPct}%`} />
                  <Row label="Harga referensi" value={bot.config.refPrice} valueClass="text-primary" />
                  <Row label="Update terakhir" value={bot.config.refPriceAt} mono={false} />
                </>
              )}
              {(bot.strategy === "pro" || bot.isWallMode) && (
                <>
                  <Row label="Min bid" value={bot.config.minBid || "—"} />
                  <Row label="Ambang tembok" value={bot.config.wallThreshold ? `${bot.config.wallThreshold} coin` : "—"} />
                  {bot.strategy === "smart" && (
                    <Row label="Ambang pesaing" value={bot.config.rivalThreshold ? `${bot.config.rivalThreshold} coin` : "—"} />
                  )}
                </>
              )}
              <Row label="Tick size" value={bot.config.tickSize} />
            </div>
            <div className="pt-2 flex flex-wrap gap-1.5">
              {bot.strategy === "smart" && <Badge color="bg-primary text-primary-foreground">🧠 smart</Badge>}
              {bot.strategy === "pro" && <Badge color="bg-primary text-primary-foreground">🧱 pro</Badge>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Varian 4: TABEL 2 KOLOM (status kiri, konfigurasi kanan) ───────────────
// Responsive: layar sempit (sm ke bawah) otomatis jadi 1 kolom.

function CardTable2Col({ bot }: { bot: (typeof dummyBots)[number] }) {
  return (
    <div className="border rounded-xl overflow-hidden border-emerald-700/40 bg-card flex flex-col h-full">
      <CardHeader
        bot={bot}
        right={
          <button
            type="button"
            className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary"
            title="Buka order book 10 level"
          >
            <BookOpen className="w-4 h-4" />
          </button>
        }
      />

      <div className="px-4 pb-3 flex-1 flex flex-col">
        {/* Banner aksi — full width di atas kedua tabel; bot stop → tidak ada banner */}
        {bot.status.lastAction && bot.status.running && (
          <div className="mb-3 px-3 py-2 rounded-md border border-primary/30 bg-primary/5 text-xs leading-snug text-primary">
            ⚡ {bot.status.lastAction}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
          {/* KOLOM KIRI — Status */}
          <div className="border border-border rounded-md overflow-hidden flex flex-col">
            <SectionTitle>Status</SectionTitle>
            <Row label="Order" value={bot.status.currentOrderPrice ?? "—"} valueClass={bot.status.running ? "text-primary" : ""} />
            <Row label="Volume" value={bot.status.currentOrderVolume ?? "—"} valueClass={bot.status.running ? "" : ""} />
            <Row label="Terkunci" value={bot.status.lockedUsd ?? "—"} valueClass={bot.status.running ? "text-amber-400/80" : ""} />
            <Row label="Top bid" value={bot.status.topBidPrice} valueClass="text-emerald-400" />
            <Row label="Siklus" value={String(bot.status.cycleCount)} />
            <Row label="Vol 24h" value={bot.status.vol24h} valueClass="text-sky-400/80" />
          </div>

          {/* KOLOM KANAN — Konfigurasi (menyesuaikan mode) */}
          <div className="border border-border rounded-md overflow-hidden flex flex-col">
            <SectionTitle>Konfigurasi</SectionTitle>
            {bot.strategy === "smart" && (
              <>
                <Row label="Min gap" value={`${bot.config.minGapPct}%`} />
                <Row label="Max dinamis" value={bot.config.dynamicMax} valueClass="text-primary" />
                {bot.isWallMode && (
                  <>
                    <Row label="Min bid" value={bot.config.minBid || "—"} />
                    <Row label="Ambang tembok" value={bot.config.wallThreshold ? `${bot.config.wallThreshold} coin` : "—"} />
                    <Row label="Ambang pesaing" value={bot.config.rivalThreshold ? `${bot.config.rivalThreshold} coin` : "—"} />
                  </>
                )}
                <Row label="Harga referensi" value={bot.config.refPrice} valueClass="text-primary" />
                <Row label="Update terakhir" value={bot.config.refPriceAt} mono={false} />
                <Row label="Batas usia" value={`${bot.config.maxStaleMinutes} mnt`} mono={false} />
              </>
            )}
            {bot.strategy === "pro" && (
              <>
                <Row label="Min bid" value={bot.config.minBid || "—"} />
                <Row label="Ambang tembok" value={bot.config.wallThreshold ? `${bot.config.wallThreshold} coin` : "—"} />
              </>
            )}
            <Row label="Tick size" value={bot.config.tickSize} />
          </div>
        </div>
      </div>

      {/* Footer badge — selalu ada di semua mode supaya tinggi kartu seragam */}
      <div className="flex flex-wrap gap-1.5 px-4 py-2.5 border-t border-border/60 bg-muted/20">
        {bot.strategy === "smart" && <Badge color="bg-primary text-primary-foreground">🧠 smart</Badge>}
        {bot.strategy === "pro" && <Badge color="bg-primary text-primary-foreground">🧱 pro</Badge>}
        {bot.isWallMode && bot.strategy === "smart" && <Badge color="bg-violet-600 text-white">tembok</Badge>}
        {bot.status.running ? (
          <Badge color="bg-emerald-600 text-white">running</Badge>
        ) : (
          <Badge color="bg-muted text-white">stopped</Badge>
        )}
      </div>
    </div>
  );
}

// ─── Halaman mockup ──────────────────────────────────────────────────────────

export default function Mockup() {
  const [variant, setVariant] = useState<Variant>("table");
  return (
    <div className="min-h-screen bg-background text-foreground p-6 space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-bold tracking-tight">Mockup Kartu Bot — Mode Smart</h1>
        <p className="text-sm text-muted-foreground">Bandingkan varian tampilan. Data dummy, tidak terhubung ke backend.</p>
      </div>

      <div className="flex gap-1 bg-muted/50 rounded-lg p-1 w-fit">
        {([
          ["current", "Sekarang"],
          ["table", "Tabel lengkap"],
          ["table-compact", "Tabel ringkas"],
          ["table-2col", "Tabel 2 kolom"],
        ] as const).map(([v, label]) => (
          <button
            key={v}
            onClick={() => setVariant(v)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              variant === v ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 items-stretch">
        {dummyBots.map((bot) => {
          if (variant === "current") return <CardCurrent key={bot.id} bot={bot} />;
          if (variant === "table") return <CardTable key={bot.id} bot={bot} />;
          if (variant === "table-2col") return <CardTable2Col key={bot.id} bot={bot} />;
          return <CardTableCompact key={bot.id} bot={bot} />;
        })}
      </div>

      <div className="rounded-lg border border-border bg-card/60 p-4 text-xs text-muted-foreground space-y-1.5 max-w-2xl">
        <p className="font-semibold text-foreground">Keterangan varian:</p>
        <p><span className="font-medium text-foreground">Sekarang</span> — tampilan yang sedang dipakai (grid 2 kolom, konfigurasi tidak terlihat).</p>
        <p><span className="font-medium text-foreground">Tabel lengkap</span> — semua status + konfigurasi tampil, bisa di-collapse per kartu.</p>
        <p><span className="font-medium text-foreground">Tabel ringkas</span> — hanya 4 baris inti, konfigurasi tersembunyi sampai di-expand.</p>
        <p><span className="font-medium text-foreground">Tabel 2 kolom</span> — status di kiri, konfigurasi di kanan. Lebih pendek, dan di layar sempit otomatis jadi 1 kolom.</p>
        <p className="pt-1">
          <ArrowUpDown className="w-3 h-3 inline mr-1" />
          Konfigurasi menyesuaikan mode: Smart menampilkan gap/max dinamis/harga referensi,
          Pro menampilkan min bid/ambang tembok, varian tembok Smart menambah ambang pesaing.
        </p>
      </div>
    </div>
  );
}

function CardTable({ bot }: { bot: (typeof dummyBots)[number] }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="border rounded-xl overflow-hidden border-emerald-700/40 bg-card">
      <CardHeader
        bot={bot}
        right={
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary"
            title={open ? "Ringkas" : "Lengkap"}
          >
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        }
      />

      <div className="px-4 pb-3">
        <div className="border-y border-border rounded-md overflow-hidden">
          <Row label="Order" value={bot.status.currentOrderPrice ?? "—"} valueClass="text-primary" />
          <Row label="Volume" value={bot.status.currentOrderVolume ?? "—"} />
          <Row label="Terkunci" value={bot.status.lockedUsd ?? "—"} valueClass="text-amber-400/80" />
          <Row label="Top bid" value={bot.status.topBidPrice} valueClass="text-emerald-400" />
          <Row label="Siklus" value={String(bot.status.cycleCount)} />
          <Row label="Vol 24h" value={bot.status.vol24h} valueClass="text-sky-400/80" />
        </div>

        {open && (
          <>
            <SectionTitle>Konfigurasi</SectionTitle>
            <div className="border-y border-border rounded-md overflow-hidden">
              {bot.strategy === "smart" && (
                <>
                  <Row label="Min gap" value={`${bot.config.minGapPct}%`} />
                  <Row label="Max dinamis" value={bot.config.dynamicMax} valueClass="text-primary" />
                  <Row label="Harga referensi" value={bot.config.refPrice} valueClass="text-primary" />
                  <Row label="Update terakhir" value={bot.config.refPriceAt} mono={false} />
                  <Row label="Batas usia" value={`${bot.config.maxStaleMinutes} menit`} mono={false} />
                </>
              )}
              {(bot.strategy === "pro" || bot.isWallMode) && (
                <>
                  <Row label="Min bid" value={bot.config.minBid || "—"} />
                  <Row label="Ambang tembok" value={bot.config.wallThreshold ? `${bot.config.wallThreshold} coin` : "—"} />
                  {bot.strategy === "smart" && (
                    <Row label="Ambang pesaing" value={bot.config.rivalThreshold ? `${bot.config.rivalThreshold} coin` : "—"} />
                  )}
                </>
              )}
              <Row label="Tick size" value={bot.config.tickSize} />
            </div>

            <div className="pt-2 flex flex-wrap gap-1.5">
              {bot.strategy === "smart" && <Badge color="bg-primary text-primary-foreground">🧠 smart</Badge>}
              {bot.strategy === "pro" && <Badge color="bg-primary text-primary-foreground">🧱 pro</Badge>}
              {bot.isWallMode && bot.strategy === "smart" && <Badge color="bg-violet-600 text-white">tembok</Badge>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}


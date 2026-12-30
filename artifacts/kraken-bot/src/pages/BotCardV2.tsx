import { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Play, Square, Trash2, Settings2, ScrollText, CheckCheck, BookOpen } from "lucide-react";
import type { BotInstance } from "@workspace/api-client-react";
import { useStartBot, useStopBot, useDeleteBot, getListBotsQueryKey, useGetBotFills, getGetBotFillsQueryKey, useGetOrderBook, getGetOrderBookQueryKey } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import {
  isPausedAtMax, isSmartWallMode, PositionChip, fmtPrice, fmtRefPrice, timeAgo,
  ExchangeIcon, BotVolume, BotNameLink, BotSpentTotal, OrderBookModal, BotLogList, BotFillList,
} from "@/pages/dashboard";

// ─── Kartu bot V2 — layout tabel 2 kolom ──────────────────────────────────────
// Varian kartu dengan tabel Status (kiri) + Konfigurasi (kanan), banner aksi
// full-width, dan footer badge yang selalu rata di dasar. Opsional lewat
// toggle "Kartu v2" — kartu lama (BotCard di dashboard.tsx) tidak disentuh.

type ExpandPanel = "logs" | "fills" | null;

function V2Row({ label, value, mono = true, valueClass = "" }: { label: string; value: React.ReactNode; mono?: boolean; valueClass?: string }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1.5 px-3 border-b border-border last:border-b-0">
      <span className="text-xs text-muted-foreground shrink-0">{label}</span>
      <span className={`text-xs font-medium tabular-nums text-right break-all ${mono ? "font-mono" : ""} ${valueClass}`}>
        {value}
      </span>
    </div>
  );
}

function V2SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] uppercase tracking-wider text-muted-foreground/70 font-semibold px-3 pt-1.5 pb-1 border-b border-border">
      {children}
    </p>
  );
}

/** Baris "Terbeli" — hanya tampil kalau bot sudah punya fill.
 *  Format v2: jumlah fill dulu, lalu nilai — tanpa kata "terbeli" (sudah ada labelnya). */
function V2SpentRow({ botId }: { botId: string }) {
  const { data: fills } = useGetBotFills(
    botId,
    { limit: 200 },
    { query: { refetchInterval: 30000, retry: false, queryKey: getGetBotFillsQueryKey(botId, { limit: 200 }) } }
  );
  if (!fills?.length) return null;
  const total = fills.reduce((acc, f) => acc + (parseFloat(f.price) || 0) * (parseFloat(f.volume) || 0), 0);
  const totalLabel = total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <V2Row
      label="Terbeli"
      value={
        <>
          <span className="text-muted-foreground">{fills.length}×</span>
          <span className="ml-1.5 font-mono text-emerald-400/90">${totalLabel}</span>
        </>
      }
      mono={false}
    />
  );
}

/** Hook: apakah elemen sedang terlihat di viewport.
 *  Dipakai supaya polling order book hanya jalan untuk kartu yang terlihat —
 *  kartu di luar layar berhenti fetch, beban ke exchange turun drastis. */
function useVisible<T extends HTMLElement>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true); // fallback: browser lama → selalu dianggap terlihat
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) setVisible(e.isIntersecting);
      },
      { rootMargin: "200px" } // mulai fetch sedikit sebelum benar-benar masuk layar
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return [ref, visible];
}

/** Strip info pair 1 baris: bid │ ask │ vol + tombol order book.
 *  Dipakai DI DALAM blok banner (border/bg/margin sudah dari pembungkus).
 *  Polling hanya saat kartu terlihat di viewport. */
function V2PairStrip({ exchange, pair, dp, onOpenBook }: { exchange: string; pair: string; dp?: number; onOpenBook: () => void }) {
  const [ref, visible] = useVisible<HTMLDivElement>();
  const { data: book } = useGetOrderBook(
    { pair, exchange: exchange as "kraken" | "xt" | "mexc" | "aster" | "gate" | "kucoin" },
    { query: { refetchInterval: visible ? 10000 : false, staleTime: 8000, retry: false, enabled: visible, queryKey: getGetOrderBookQueryKey({ pair, exchange: exchange as "kraken" | "xt" | "mexc" | "aster" | "gate" | "kucoin" }) } }
  );
  const topBid = book?.bids?.[0]?.price ?? null;
  const topAsk = book?.asks?.[0]?.price ?? null;

  const Cell = ({ label, value, cls = "" }: { label: string; value: string; cls?: string }) => (
    <span className="inline-flex items-baseline gap-1 min-w-0">
      <span className="text-[10px] uppercase tracking-wider text-muted-foreground/70 font-medium shrink-0">{label}</span>
      <span className={`text-[11px] font-mono font-medium tabular-nums truncate ${cls}`}>{value}</span>
    </span>
  );

  return (
    <div ref={ref} className="flex items-center gap-2 min-w-0 flex-1">
      <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
        <Cell label="Bid" value={topBid ? fmtPrice(topBid, dp) : "—"} cls="text-emerald-400" />
        <span className="text-border text-xs select-none" aria-hidden>|</span>
        <Cell label="Ask" value={topAsk ? fmtPrice(topAsk, dp) : "—"} cls="text-red-400" />
        <span className="text-border text-xs select-none" aria-hidden>|</span>
        <span className="inline-flex items-baseline gap-1 min-w-0">
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground/70 font-medium shrink-0">Vol</span>
          <span className="text-[11px] font-mono font-medium tabular-nums truncate text-sky-400">
            <BotVolume exchange={exchange} pair={pair} compact />
          </span>
        </span>
      </div>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onOpenBook(); }}
        className="shrink-0 h-6 w-6 flex items-center justify-center rounded text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
        title="Buka order book 10 level"
        aria-label="Buka order book"
      >
        <BookOpen className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export function BotCardV2({ bot, onEdit }: { bot: BotInstance; onEdit: (bot: BotInstance) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const startBot = useStartBot();
  const stopBot = useStopBot();
  const deleteBot = useDeleteBot();
  const [panel, setPanel] = useState<ExpandPanel>(null);
  const [orderBookOpen, setOrderBookOpen] = useState(false);

  const { id, config, status } = bot;
  const paused = isPausedAtMax(bot);
  const cb = status.circuitBreakerTripped;
  const invalidate = () => queryClient.invalidateQueries({ queryKey: getListBotsQueryKey() });
  const isBusy = startBot.isPending || stopBot.isPending || deleteBot.isPending;
  const togglePanel = (p: ExpandPanel) => setPanel((prev) => (prev === p ? null : p));

  const handleStart = () => startBot.mutate({ botId: id }, {
    onSuccess: () => { toast({ title: `▶️ ${id} started` }); invalidate(); },
    onError: (err) => toast({ variant: "destructive", title: "Start failed", description: err instanceof Error ? err.message : "Error" }),
  });
  const handleStop = () => stopBot.mutate({ botId: id }, {
    onSuccess: () => { toast({ title: `⏹️ ${id} stopped` }); invalidate(); },
    onError: (err) => toast({ variant: "destructive", title: "Stop failed", description: err instanceof Error ? err.message : "Error" }),
  });
  const handleDelete = () => {
    if (!confirm(`Hapus bot ${id}? Order terbuka akan dibatalkan.`)) return;
    deleteBot.mutate({ botId: id }, {
      onSuccess: () => { toast({ title: `🗑️ ${id} dihapus` }); invalidate(); },
      onError: (err) => toast({ variant: "destructive", title: "Delete failed", description: err instanceof Error ? err.message : "Error" }),
    });
  };

  const borderClass = cb
    ? "border-red-700/50 bg-red-950/10"
    : paused
    ? "border-orange-700/50 bg-orange-950/10"
    : status.running
    ? "border-emerald-700/40 bg-card shadow-[0_0_0_1px_rgba(16,185,129,0.08)]"
    : "border-border bg-card";

  const dp = status.priceDecimals ?? undefined;
  const lockedUsd = (() => {
    if (!status.running || status.currentOrderPrice == null) return null;
    const price = parseFloat(status.currentOrderPrice);
    const size = parseFloat(status.currentOrderVolume ?? config.orderSize);
    if (isNaN(price) || isNaN(size)) return null;
    return `~${(price * size).toFixed(2)}`;
  })();


  return (
    <div className={`group border rounded-xl overflow-hidden transition-all duration-200 flex flex-col h-full ${borderClass}`}>
      {/* Header */}
      <div className="flex items-start justify-between px-4 pt-3 pb-1.5 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <ExchangeIcon exchange={config.exchange ?? "kraken"} size={36} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <BotNameLink exchange={config.exchange ?? "kraken"} pair={config.pair} pairId={id} />
            </div>
            <div className="flex items-center gap-2 mt-0.5 min-h-[14px]">
              {status.running && (
                <span
                  className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 animate-pulse"
                  title="Bot berjalan"
                />
              )}
              <span className="text-[11px] text-muted-foreground leading-none truncate">
                {status.lastActionAt
                  ? `Aktivitas ${timeAgo(status.lastActionAt) ?? "baru saja"}`
                  : "\u00A0"}
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button onClick={() => togglePanel("fills")} className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${panel === "fills" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-secondary"}`} title="Fill history">
            <CheckCheck className="w-4 h-4" />
          </button>
          <button onClick={() => togglePanel("logs")} className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${panel === "logs" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-secondary"}`} title="Activity log">
            <ScrollText className="w-4 h-4" />
          </button>
          <button onClick={() => onEdit(bot)} className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary" title="Edit bot">
            <Settings2 className="w-4 h-4" />
          </button>
          <button onClick={handleDelete} disabled={isBusy} className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-red-400 hover:bg-red-500/10" title="Hapus bot">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body: banner aksi + strip pair + 2 tabel */}
      <div className="px-4 pb-2 flex-1 flex flex-col">
        {/* Blok tergabung: aksi (atas) + garis + info pair & tombol order book (bawah).
            Bot running → warna primary (aksen); bot stop → netral (abu). */}
        <div className={`mb-2 rounded-md border overflow-hidden ${status.running ? "border-primary/30 bg-primary/5" : "border-border bg-muted/20"}`}>
          <div className="px-3 py-1 flex items-center justify-between gap-2">
            <span className="text-xs leading-tight text-primary break-words min-w-0">
              {status.running && status.lastAction ? <>⚡ {status.lastAction}</> : <span className="text-muted-foreground">Bot tidak berjalan</span>}
            </span>
            <span className="shrink-0">
              <PositionChip bot={bot} />
            </span>
          </div>
          <div className={`px-3 py-1 flex items-center gap-2 border-t ${status.running ? "border-primary/20 bg-background/60" : "border-border bg-background/60"}`}>
            <V2PairStrip exchange={config.exchange ?? "kraken"} pair={config.pair} dp={dp} onOpenBook={() => setOrderBookOpen(true)} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 flex-1">
          {/* STATUS — urutan: top bid, order kita (harga · nilai terkunci), siklus, terbeli */}
          <div className="border border-border rounded-md overflow-hidden flex flex-col">
            <V2SectionTitle>Status</V2SectionTitle>
            <V2Row label="Top bid" value={status.topBidPrice ? fmtPrice(status.topBidPrice, dp) : "—"} valueClass="text-emerald-400" />
            <V2Row
              label="Order"
              value={
                status.currentOrderPrice ? (
                  <>
                    <span className={status.running ? "text-primary" : ""}>{fmtPrice(status.currentOrderPrice, dp)}</span>
                    {status.running && lockedUsd && (
                      <span className="text-muted-foreground"> · {lockedUsd}</span>
                    )}
                  </>
                ) : "—"
              }
            />
            <V2Row label="Siklus" value={String(status.cycleCount)} />
            <V2SpentRow botId={id} />
          </div>

          {/* KONFIGURASI — menyesuaikan mode */}
          <div className="border border-border rounded-md overflow-hidden flex flex-col">
            <V2SectionTitle>Konfigurasi</V2SectionTitle>
            {config.strategy === "smart" && (
              <>
                <V2Row label="Min gap" value={config.minGapPct ? `${config.minGapPct}%` : "—"} />
                <V2Row label="Max dinamis" value={status.dynamicMaxPrice ? fmtPrice(status.dynamicMaxPrice, dp) : "—"} valueClass="text-primary" />
                {isSmartWallMode(bot) && (
                  <>
                    <V2Row label="Min bid" value={config.minBidPrice ?? "—"} />
                    <V2Row label="Ambang tembok" value={config.wallThreshold ? `${config.wallThreshold} coin` : "—"} />
                    <V2Row label="Ambang pesaing" value={config.rivalThreshold ? `${config.rivalThreshold} coin` : "—"} />
                  </>
                )}
                <V2Row label="Harga referensi" value={status.refPrice ? `$${fmtRefPrice(status.refPrice)}` : "—"} valueClass="text-primary" />
                <V2Row label="Update terakhir" value={status.refPriceAt ? (timeAgo(status.refPriceAt) ?? "baru saja") : "belum ada"} mono={false} />
                <V2Row label="Batas usia" value={`${config.maxStaleMinutes ?? 10} mnt`} mono={false} />
              </>
            )}
            {config.strategy === "pro" && (
              <>
                <V2Row label="Min bid" value={config.minBidPrice ?? "—"} />
                <V2Row label="Max bid" value={fmtPrice(config.maxBidPrice, dp)} valueClass="text-primary" />
                <V2Row label="Ambang tembok" value={config.wallThreshold ? `${config.wallThreshold} coin` : "—"} />
              </>
            )}
            {(!config.strategy || config.strategy === "default") && (
              <V2Row label="Max bid" value={fmtPrice(config.maxBidPrice, dp)} valueClass="text-primary" />
            )}
            <V2Row label="Tick size" value={config.tickSize} />
            <V2Row label="Interval" value={`${config.checkIntervalMs} ms`} />
          </div>
        </div>
      </div>

      {/* Footer badge — selalu ada supaya tinggi kartu seragam */}
      <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 border-t border-border bg-muted/20">
        {config.strategy === "smart" && <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-primary text-primary-foreground text-[11px] font-semibold">🧠 smart</span>}
        {config.strategy === "pro" && <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-primary text-primary-foreground text-[11px] font-semibold">🧱 pro</span>}
        {(!config.strategy || config.strategy === "default") && <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-muted text-white text-[11px] font-semibold">default</span>}
        {isSmartWallMode(bot) && <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-violet-600 text-white text-[11px] font-semibold">🧱 tembok</span>}
        {config.oneShotMode && <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-violet-600 text-white text-[11px] font-semibold">🎯 one-shot</span>}
        {config.holdAtMax && config.strategy !== "pro" && <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-600 text-white text-[11px] font-semibold">📌 hold-at-max</span>}
        {cb && <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-red-600 text-white text-[11px] font-semibold">🔌 {status.consecutiveErrors} err</span>}
        {status.running ? (
          <button
            onClick={handleStop}
            disabled={isBusy}
            className="ml-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-red-600 text-white text-xs font-semibold hover:bg-red-500 disabled:opacity-40 transition-colors"
            title="Stop bot"
          >
            <Square className="w-3 h-3 fill-current" />
            Stop
          </button>
        ) : (
          <button
            onClick={handleStart}
            disabled={isBusy}
            className="ml-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 disabled:opacity-40 transition-colors"
            title="Start bot"
          >
            <Play className="w-3 h-3 fill-current" />
            Start
          </button>
        )}
      </div>

      {/* Panel expand: logs / fills */}
      {panel === "logs" && (
        <div className="border-t border-border px-4 py-3" onClick={(e) => e.stopPropagation()}>
          <BotLogList botId={id} />
        </div>
      )}
      {panel === "fills" && (
        <div className="border-t border-border px-4 py-3" onClick={(e) => e.stopPropagation()}>
          <BotFillList botId={id} />
        </div>
      )}

      <OrderBookModal open={orderBookOpen} onClose={() => setOrderBookOpen(false)} exchange={config.exchange ?? "kraken"} pair={config.pair} />
    </div>
  );
}


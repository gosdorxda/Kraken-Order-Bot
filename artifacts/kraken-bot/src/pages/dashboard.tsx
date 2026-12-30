import { useCallback, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  useListBots,
  useCreateBot,
  useDeleteBot,
  useStartBot,
  useStopBot,
  useUpdateBotConfig,
  useGetOrderBook,
  useGetAccountBalance,
  useGetXtBalance,
  useGetMexcBalance,
  useGetAsterBalance,
  useGetGateBalance,
  useGetKucoinBalance,
  useGetBotLogs,
  useGetBotFills,
  useGetMarket,
  useGetMarketXt,
  useGetMarketMexc,
  useGetMarketAster,
  useGetMarketGate,
  useGetMarketKucoin,
  getListBotsQueryKey,
  getGetOrderBookQueryKey,
  getGetBotLogsQueryKey,
  getGetBotFillsQueryKey,
  getGetAccountBalanceQueryKey,
  getGetXtBalanceQueryKey,
  getGetMexcBalanceQueryKey,
  getGetAsterBalanceQueryKey,
  getGetGateBalanceQueryKey,
  getGetKucoinBalanceQueryKey,
  getGetMarketQueryKey,
  getGetMarketXtQueryKey,
  getGetMarketMexcQueryKey,
  getGetMarketAsterQueryKey,
  getGetMarketGateQueryKey,
  getGetMarketKucoinQueryKey,
} from "@workspace/api-client-react";
import type { BotInstance, MarketTicker } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogContentNoClose, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { getToken } from "@/lib/auth";
import {
  Play, Square, Plus, Trash2, Settings2, AlertCircle, CheckCircle2, Info,
  Loader2, TrendingUp, ArrowUpDown, AlertTriangle, ChevronDown, ChevronUp,
  ShieldAlert, OctagonX, Search, X, Wand2, Filter, LayoutGrid, List as ListIcon, ExternalLink, RefreshCw, Table2,
} from "lucide-react";
import { useEnabledExchanges, useBotLayout, type ExchangeId } from "@/lib/preferences";
import { BotCardV2 } from "@/pages/BotCardV2";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { touchBot, getTouchOrder } from "@/lib/botOrder";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";

// --- Config form schema -------------------------------------------------------

const PAIR_RULES: Record<string, { pattern: RegExp; hint: string }> = {
  kraken:    { pattern: /^[A-Z0-9]{4,12}$/, hint: "Huruf besar tanpa pemisah, mis. XXBTZUSD" },
  xt:        { pattern: /^[a-z0-9]+_[a-z0-9]+$/, hint: "Huruf kecil dengan garis bawah, mis. btc_usdt" },
  mexc:      { pattern: /^[A-Z0-9]+USDT$/, hint: "Huruf besar tanpa pemisah, mis. BTCUSDT" },
  aster:     { pattern: /^[A-Z0-9]+USDT$/, hint: "Huruf besar tanpa pemisah, mis. BTCUSDT" },
  gate:      { pattern: /^[A-Z0-9]+_USDT$/, hint: "Huruf besar dengan garis bawah, mis. BTC_USDT" },
  kucoin:    { pattern: /^[A-Z0-9]+-USDT$/, hint: "Huruf besar dengan tanda hubung, mis. BTC-USDT" },
};

const configSchema = z.object({
  exchange: z.enum(["kraken", "xt", "mexc", "aster", "gate", "kucoin"]).default("kraken"),
  strategy: z.enum(["default", "pro", "smart"]).default("default"),
  pair: z.string().min(1, "Trading pair wajib diisi"),
  orderSize: z.string().min(1, "Jumlah coin wajib diisi"),
  maxBidPrice: z.string().optional(),
  tickSize: z.string().min(1, "Tick size wajib diisi"),
  checkIntervalMs: z.coerce.number().min(500, "Interval minimal 500ms"),
  oneShotMode: z.boolean().default(false),
  holdAtMax: z.boolean().default(false),
  maxConsecutiveErrors: z.coerce.number().min(1).max(20).default(5),
  // Mode pro (MEXC)
  minBidPrice: z.string().optional(),
  wallThreshold: z.string().optional(),
  // Mode smart (Kraken)
  priceAdapter: z.string().optional(),
  tokenMint: z.string().optional(),
  minGapPct: z.string().optional(),
  maxStaleMinutes: z.coerce.number().min(1).max(1440).default(10),
  // Mode smart varian tembok
  rivalThreshold: z.string().optional(),
  depthLevels: z.coerce.number().min(5).max(500).optional(),
}).superRefine((data, ctx) => {
  if (!data.pair) return;
  const rule = PAIR_RULES[data.exchange];
  if (rule && !rule.pattern.test(data.pair)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: rule.hint, path: ["pair"] });
  }
  if (data.strategy === "smart") {
    // maxBidPrice TIDAK dipakai di mode smart — jangan wajibkan.
    if (!data.tokenMint || data.tokenMint.trim().length < 20) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Token mint wajib diisi (alamat kontrak)", path: ["tokenMint"] });
    }
    const gap = parseFloat(data.minGapPct ?? "");
    if (!isFinite(gap) || gap <= 0 || gap >= 100) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Min gap harus di antara 0–100%", path: ["minGapPct"] });
    }
  } else if (!data.maxBidPrice) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Max bid price wajib diisi", path: ["maxBidPrice"] });
  }
  if (data.strategy === "pro") {
    if (!data.minBidPrice || parseFloat(data.minBidPrice) <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Min bid wajib diisi untuk mode pro", path: ["minBidPrice"] });
    }
    if (!data.wallThreshold || parseFloat(data.wallThreshold) <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Ambang tembok wajib diisi untuk mode pro", path: ["wallThreshold"] });
    }
    const min = parseFloat(data.minBidPrice ?? "");
    const max = parseFloat(data.maxBidPrice ?? "");
    if (isFinite(min) && isFinite(max) && max > 0 && min >= max) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Min bid harus lebih kecil dari max bid", path: ["minBidPrice"] });
    }
  }
  if (data.strategy === "smart") {
    if (!data.tokenMint || data.tokenMint.trim().length < 20) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Token mint wajib diisi (alamat kontrak)", path: ["tokenMint"] });
    }
    const gap = parseFloat(data.minGapPct ?? "");
    if (!isFinite(gap) || gap <= 0 || gap >= 100) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Min gap harus di antara 0–100%", path: ["minGapPct"] });
    }
  }
});
type ConfigForm = z.infer<typeof configSchema>;

const DEFAULT_VALUES: ConfigForm = {
  exchange: "kraken",
  strategy: "default",
  pair: "",
  orderSize: "0.001",
  maxBidPrice: "",      // dikosongkan — akan diisi otomatis dari top bid live
  tickSize: "0.1",
  checkIntervalMs: 6000,
  oneShotMode: false,
  holdAtMax: false,
  maxConsecutiveErrors: 5,
  minBidPrice: "",
  wallThreshold: "600",
  priceAdapter: "jupiter",
  tokenMint: "",
  minGapPct: "10",
  maxStaleMinutes: 10,
  rivalThreshold: "1000",
};

const EXCHANGE_HINTS: Record<string, { pairExample: string; pairPlaceholder: string }> = {
  kraken:    { pairExample: "XXBTZUSD, SOLUSD",   pairPlaceholder: "XXBTZUSD" },
  xt:        { pairExample: "btc_usdt, sol_usdt",  pairPlaceholder: "btc_usdt" },
  mexc:      { pairExample: "BTCUSDT, SOLUSDT",  pairPlaceholder: "BTCUSDT" },
  aster:     { pairExample: "BTCUSDT, ETHUSDT",  pairPlaceholder: "BTCUSDT" },
  gate:      { pairExample: "BTC_USDT, ETH_USDT", pairPlaceholder: "BTC_USDT" },
  kucoin:    { pairExample: "BTC-USDT, ETH-USDT", pairPlaceholder: "BTC-USDT" },
};

// --- Helpers -----------------------------------------------------------------

function decimalPlaces(v: string): number {
  const p = v.split(".");
  return p.length > 1 ? p[1]!.length : 0;
}

function calcTarget(topBid: string | null, tick: string): string | null {
  if (!topBid || !tick) return null;
  const b = parseFloat(topBid), t = parseFloat(tick);
  if (isNaN(b) || isNaN(t) || t <= 0) return null;
  return (b + t).toFixed(Math.max(decimalPlaces(topBid), decimalPlaces(tick)));
}

export function isPausedAtMax(bot: BotInstance): boolean {
  return (
    bot.status.running &&
    bot.status.topBidOwner === "other" &&
    bot.status.currentOrderId === null
  );
}

export function timeAgo(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (isNaN(ms) || ms < 0) return null;
  const s = Math.floor(ms / 1000);
  if (s < 5) return "baru saja";
  if (s < 60) return `${s}d lalu`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m lalu`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}j lalu`;
  const d = Math.floor(h / 24);
  return `${d}h lalu`;
}

/** Mode smart varian tembok aktif kalau minBidPrice & wallThreshold terisi. */
export function isSmartWallMode(bot: BotInstance): boolean {
  if (bot.config.strategy !== "smart") return false;
  const min = parseFloat(bot.config.minBidPrice ?? "");
  const wall = parseFloat(bot.config.wallThreshold ?? "");
  return isFinite(min) && min > 0 && isFinite(wall) && wall > 0;
}

export function isHoldingAtMax(bot: BotInstance): boolean {
  // Mode PRO (dan Smart varian tembok) sengaja TIDAK jadi top bid — posisinya
  // mengikuti tembok, jadi "bukan top bid" bukan berarti tertahan di max.
  // Badge Hold at Max hanya untuk mode yang memang dibatasi max (default/smart).
  const isWallMode = bot.config.strategy === "pro";
  if (isWallMode) return false;
  return (
    bot.status.running &&
    bot.status.topBidOwner === "other" &&
    bot.status.currentOrderId !== null &&
    (bot.config.holdAtMax ?? false)
  );
}

// --- Position chip ------------------------------------------------------------

/** Apakah bot ini mode top-of-book (default / smart non-tembok).
 *  Bot Pro & Smart varian tembok SENGAJA bukan top bid — posisinya mengikuti
 *  tembok, jadi tidak boleh dihitung sebagai "At Top". */
function isTopOfBookMode(bot: BotInstance): boolean {
  if (bot.config.strategy === "pro") return false;
  if (isSmartWallMode(bot)) return false;
  return true;
}

export function PositionChip({ bot }: { bot: BotInstance }) {
  const paused = isPausedAtMax(bot);
  const holding = isHoldingAtMax(bot);
  const cb = bot.status.circuitBreakerTripped;
  const { running, topBidOwner } = bot.status;

  // Ringkas & agak kotak — dipakai sejajar nama pair di header kartu.
  // Background penuh + teks putih biar konsisten dengan badge mode di bawah.
  const base = "inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-semibold leading-none whitespace-nowrap shrink-0";
  if (cb)                       return <span className={`${base} bg-red-600 text-white`} title="Circuit breaker aktif">CB</span>;
  if (!running)                 return <span className={`${base} bg-muted text-white`}>Stopped</span>;
  if (paused)                   return <span className={`${base} bg-orange-600 text-white`} title="Target melebihi max bid — bot pause">Batas Maks</span>;
  // Mode pro / smart-tembok: posisi mengikuti tembok — bukan top bid memang disengaja.
  if ((bot.config.strategy === "pro" || isSmartWallMode(bot)) && bot.status.currentOrderId) {
    return <span className={`${base} bg-violet-600 text-white`} title="Posisi mengikuti tembok bid — bukan top of book">Tembok</span>;
  }
  if (holding)                  return <span className={`${base} bg-blue-600 text-white`} title="Order ditahan di harga maksimum">Hold at Max</span>;
  if (topBidOwner === "bot")    return <span className={`${base} bg-emerald-600 text-white`}>At Top</span>;
  if (topBidOwner === "other")  return <span className={`${base} bg-amber-600 text-white`}>Outbid</span>;
  return <span className={`${base} bg-blue-600 text-white`}>No Order</span>;
}

// --- Live market reference ----------------------------------------------------

function MarketRef({ pair, exchange, tickSize, maxBidPrice, holdAtMax, onTopBid, isSmartMode }: { pair: string; exchange: "kraken" | "xt" | "mexc" | "aster" | "gate" | "kucoin"; tickSize: string; maxBidPrice: string; holdAtMax?: boolean; onTopBid?: (rawTopBid: string) => void; isSmartMode?: boolean }) {
  const { data: book, isLoading } = useGetOrderBook(
    { pair, exchange },
    { query: { refetchInterval: 2000, enabled: pair.length > 0, queryKey: getGetOrderBookQueryKey({ pair, exchange }) } }
  );

  const topBid = book?.bids[0]?.price ?? null;
  const topAsk = book?.asks[0]?.price ?? null;
  const target = calcTarget(topBid, tickSize);
  // Beri tahu pemanggil setiap kali top bid baru tersedia (string mentah dari
  // exchange, presisinya utuh). Pemanggil memutuskan kapan memakainya.
  const lastSentBid = useRef<string | null>(null);
  useEffect(() => {
    if (topBid && topBid !== lastSentBid.current && onTopBid) {
      lastSentBid.current = topBid;
      onTopBid(topBid);
    }
  }, [topBid, onTopBid]);
  const exceedsMax = target != null && parseFloat(target) > parseFloat(maxBidPrice || "0");
  // Max bid berada DI BAWAH harga pasar -> bot tidak akan pernah bisa pasang order
  const maxNum = parseFloat(maxBidPrice || "0");
  const belowMarket =
    topAsk != null && !isNaN(maxNum) && maxNum > 0 && maxNum < parseFloat(topAsk);

  if (!pair) return null;
  if (isLoading) return <div className="text-xs text-muted-foreground flex items-center gap-1 mt-2"><Loader2 className="w-3 h-3 animate-spin" /> Memuat data pasar…</div>;
  if (!book) return null;

  return (
    <div className={`rounded-lg border overflow-hidden mt-1 ${exceedsMax ? "border-red-700/50" : "border-border"}`}>
      {/* Header */}
      <div className={`flex items-center gap-2 px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground ${exceedsMax ? "bg-red-950/30" : "bg-muted/60"}`}>
        <ArrowUpDown className="w-3.5 h-3.5" /> Live Market — {pair}
        {belowMarket && (
          <span className="ml-auto px-1.5 py-0.5 rounded bg-red-500/15 border border-red-500/40 text-red-400 normal-case tracking-normal font-semibold">
            Max bid di bawah pasar
          </span>
        )}
      </div>

      {/* 3 segmen rata tengah */}
      <div className="grid grid-cols-3 divide-x divide-border">
        <div className="px-2 py-3 text-center">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Top Bid</p>
          <p className="mt-1 font-mono text-base sm:text-lg font-semibold text-emerald-400 tabular-nums break-all">{topBid ? fmtPrice(topBid, undefined) : "—"}</p>
        </div>
        <div className="px-2 py-3 text-center">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Top Ask</p>
          <p className="mt-1 font-mono text-base sm:text-lg font-semibold text-red-400 tabular-nums break-all">{topAsk ? fmtPrice(topAsk, undefined) : "—"}</p>
        </div>
        <div className={`px-2 py-3 text-center ${exceedsMax ? "bg-red-950/20" : ""}`}>
          <p className={`text-[11px] uppercase tracking-wider font-medium ${exceedsMax ? "text-red-400" : "text-primary"}`}>Target Kita</p>
          <p className={`mt-1 font-mono text-base sm:text-lg font-semibold tabular-nums break-all ${exceedsMax ? "text-red-400" : "text-primary"}`}>{target ? fmtPrice(target, undefined) : "—"}</p>
        </div>
      </div>

      {/* Footer info */}
      <div className="px-3 py-1.5 border-t border-border/60 text-[11px] text-muted-foreground flex items-center justify-between gap-2">
        <span>Tick <span className="font-mono text-foreground">{tickSize}</span></span>
        <span>
          {isSmartMode
            ? <>Max <span className="font-mono text-foreground">{maxBidPrice || "—"}</span> <span className="opacity-70">(dinamis)</span></>
            : <>Max <span className="font-mono text-foreground">{maxBidPrice}</span></>}
        </span>
      </div>
      {exceedsMax && (
        <p className="flex items-center gap-1 px-3 py-2 text-red-400 text-[11px] bg-red-950/20 border-t border-red-700/30">
          <AlertTriangle className="w-3 h-3 shrink-0" />
          {holdAtMax
            ? "Target melebihi Max Bid — bot akan hold order di harga maks"
            : "Target melebihi Max Bid — bot akan langsung pause"}
        </p>
      )}
    </div>
  );
}

// --- Add / Edit dialog --------------------------------------------------------

function BotDialog({ open, onClose, editBot }: { open: boolean; onClose: () => void; editBot?: BotInstance | null }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createBot = useCreateBot();
  const updateConfig = useUpdateBotConfig();
  const isEdit = !!editBot;

  const form = useForm<ConfigForm>({
    resolver: zodResolver(configSchema),
    mode: "onChange",
    reValidateMode: "onChange",
    values: isEdit
      ? {
          exchange: (editBot.config.exchange as "kraken" | "xt" | "mexc" | "aster" | "gate" | "kucoin") ?? "kraken",
          pair: editBot.config.pair,
          orderSize: editBot.config.orderSize,
          maxBidPrice: editBot.config.maxBidPrice,
          tickSize: editBot.config.tickSize,
          checkIntervalMs: editBot.config.checkIntervalMs ?? 3000,
          oneShotMode: editBot.config.oneShotMode ?? false,
          holdAtMax: editBot.config.holdAtMax ?? false,
          maxConsecutiveErrors: editBot.config.maxConsecutiveErrors ?? 5,
          strategy: (editBot.config.strategy === "pro" || editBot.config.strategy === "smart" ? editBot.config.strategy : "default"),
          minBidPrice: editBot.config.minBidPrice ?? "",
          wallThreshold: editBot.config.wallThreshold ?? "600",
          priceAdapter: editBot.config.priceAdapter ?? "jupiter",
          tokenMint: editBot.config.tokenMint ?? "",
          minGapPct: editBot.config.minGapPct ?? "10",
          maxStaleMinutes: editBot.config.maxStaleMinutes ?? 10,
          rivalThreshold: editBot.config.rivalThreshold ?? "1000",
          depthLevels: editBot.config.depthLevels,
        }
      : DEFAULT_VALUES,
  });

  const watchPair = form.watch("pair");
  const watchTick = form.watch("tickSize");
  const watchMax = form.watch("maxBidPrice");
  const watchExchange = form.watch("exchange");
  const watchStrategy = form.watch("strategy");
  const isProSupported = ["mexc", "kraken", "gate", "kucoin", "xt"].includes(watchExchange);
  const isSmartSupported = watchExchange === "kraken";
  const isPro = watchStrategy === "pro" && isProSupported;
  const isSmart = watchStrategy === "smart" && isSmartSupported;
  const watchMinGap = form.watch("minGapPct");
  const watchMinBid = form.watch("minBidPrice");
  const [testingPrice, setTestingPrice] = useState(false);
  const [priceTestResult, setPriceTestResult] = useState<{ price: string; source: string; fetchedAt: string } | null>(null);
  // Estimasi max bid mode smart: harga referensi × (1 − gap%), dibulatkan ke presisi tick.
  const smartMaxBid = (() => {
    if (!priceTestResult) return null;
    const ref = parseFloat(priceTestResult.price);
    const gap = parseFloat(watchMinGap || "");
    if (!isFinite(ref) || !isFinite(gap) || gap <= 0 || gap >= 100) return null;
    const dp = (watchTick.split(".")[1] ?? "").length;
    return (ref * (1 - gap / 100)).toFixed(dp);
  })();
  // Konflik rentang mode smart-tembok: minBid >= maxDinamis berarti seluruh
  // rentang tidak valid — bot TIDAK boleh jalan (bakal beli di atas batas aman).
  const minBidNum = parseFloat(watchMinBid || "");
  const smartMaxBidNum = smartMaxBid != null ? parseFloat(smartMaxBid) : NaN;
  const hasRangeConflict =
    isSmart &&
    isFinite(minBidNum) && minBidNum > 0 &&
    isFinite(smartMaxBidNum) && smartMaxBidNum > 0 &&
    minBidNum >= smartMaxBidNum;
  const watchOrderSize = form.watch("orderSize");
  const exchangeHint = EXCHANGE_HINTS[watchExchange] ?? EXCHANGE_HINTS["kraken"]!;
  const isKraken = watchExchange === "kraken";
  const isPending = createBot.isPending || updateConfig.isPending;

  // Auto-fill tickSize dari aturan presisi exchange (XT / MEXC / Aster)
  const [fillingTick, setFillingTick] = useState(false);
  // Tombol Auto tersedia untuk semua exchange — sumbernya order book live
  // (selisih 2 bid teratas), yang dimiliki semua exchange termasuk Kraken.
  const supportsAutoTick = watchPair.trim().length > 0;

  // Tick size dari ORDER BOOK LIVE: 1 satuan desimal terakhir harga (10^-dp),
  // dp diambil dari string top bid. Berlaku untuk semua exchange (termasuk
  // Kraken) karena semua punya order book.
  const autoFillTickSize = async () => {
    const pair = watchPair.trim();
    if (!pair) {
      toast({ title: "Pair kosong", description: "Isi trading pair dulu sebelum ambil tick size", variant: "destructive" });
      return;
    }
    setFillingTick(true);
    try {
      const qs = new URLSearchParams({ exchange: watchExchange, pair });
      const res = await fetch(`${import.meta.env.BASE_URL}api/orderbook?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${getToken() ?? ""}` },
      });
      const data = await res.json() as { bids?: Array<{ price: string }>; asks?: Array<{ price: string }>; error?: string };
      if (!res.ok || !Array.isArray(data.bids) || data.bids.length === 0) {
        throw new Error(data.error ?? "Order book tidak tersedia untuk pair ini");
      }

      // Tick size = 1 satuan desimal terakhir harga di order book (10^-dp), dengan
      // dp diambil dari STRING top bid — bukan dari `precision` exchange (yang bisa
      // berbeda) dan bukan dari jarak 2 bid teratas (yang bisa kelipatan tick).
      // Contoh: "46970.4" -> 0.1 ; "0.000004124" -> 0.000000001
      const dp = (data.bids[0]!.price.split(".")[1] ?? "").length;
      const tick = (10 ** -dp).toFixed(dp);

      form.setValue("tickSize", tick, { shouldValidate: true, shouldDirty: true });
      toast({
        title: "Tick size terisi",
        description: `${pair}: ${tick} (presisi harga di order book)`,
      });
    } catch (err) {
      toast({
        title: "Gagal mengambil tick size",
        description: err instanceof Error ? err.message : "Periksa pair atau koneksi",
        variant: "destructive",
      });
    } finally {
      setFillingTick(false);
    }
  };

  // Estimasi nilai order: orderSize (coin) x harga acuan (maxBidPrice)
  const estUsd =
    watchOrderSize && watchMax && parseFloat(watchOrderSize) > 0 && parseFloat(watchMax) > 0
      ? parseFloat(watchOrderSize) * parseFloat(watchMax)
      : null;

  // Auto-isi Max Bid Price dari top bid live. Hanya untuk bot BARU, dan hanya
  // sampai user menyentuh field itu manual. String dari exchange dipakai apa
  // adanya sehingga presisinya (mis. 0.00001234) utuh.
  // Catatan: jangan pakai formState.dirtyFields — field yang di-set via setValue
  // (tanpa shouldDirty) bisa ikut terdeteksi "dirty" saat field lain berubah.
  const [maxBidTouched, setMaxBidTouched] = useState(false);
  // Reset setiap kali dialog dibuka / target edit berganti — BotDialog selalu
  // ter-mount, jadi state tidak otomatis bersih antar sesi.
  useEffect(() => {
    setMaxBidTouched(false);
  }, [open, editBot]);
  const handleAutoFillMaxBid = useCallback(
    (rawTopBid: string) => {
      if (isEdit || maxBidTouched) return;
      if (form.getValues("maxBidPrice") === rawTopBid) return;
      form.setValue("maxBidPrice", rawTopBid, { shouldValidate: true });
    },
    [isEdit, maxBidTouched, form]
  );

  const onSubmit = (values: ConfigForm) => {
    const payload = { ...values };
    // Mode smart tidak memakai maxBidPrice (dihitung dinamis dari harga DEX).
    // Backend tetap butuh string — kirim placeholder "0" yang diabaikan logika smart.
    if (payload.strategy === "smart" && !payload.maxBidPrice) {
      payload.maxBidPrice = "0";
    }
    if (isEdit) {
      updateConfig.mutate(
        { botId: editBot.id, data: payload },
        {
          onSuccess: () => { touchBot(editBot.id); toast({ title: "Config updated" }); queryClient.invalidateQueries({ queryKey: getListBotsQueryKey() }); onClose(); },
          onError: (err) => toast({ variant: "destructive", title: "Gagal update", description: err instanceof Error ? err.message : "Error" }),
        }
      );
    } else {
      createBot.mutate(
        { data: payload },
        {
          onSuccess: () => { touchBot(values.pair); toast({ title: `Bot ${values.pair} dibuat` }); queryClient.invalidateQueries({ queryKey: getListBotsQueryKey() }); form.reset(DEFAULT_VALUES); onClose(); },
          onError: (err) => toast({ variant: "destructive", title: "Gagal buat bot", description: err instanceof Error ? err.message : "Error" }),
        }
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit Bot — ${editBot.config.pair}` : "Tambah Bot Baru"}</DialogTitle>
          <DialogDescription>
            {isEdit ? "Update konfigurasi. Stop bot dulu sebelum edit." : "Konfigurasi bot top-of-book baru."}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            {/* ── Section 1: Dasar ─────────────────────────────────────────── */}
            <section className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border/60 pb-1.5">1 · Exchange &amp; Strategi</h4>

            {/* Exchange selector */}
            <FormField control={form.control} name="exchange" render={({ field }) => (
              <FormItem>
                <FormLabel>Exchange</FormLabel>
                <FormControl>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {([
                      ["kraken", "Kraken"],
                      ["xt", "XT.com"],
                      ["mexc", "MEXC"],
                      ["aster", "Aster"],
                      ["gate", "Gate.io"],
                      ["kucoin", "KuCoin"],
                    ] as const).map(([value, label]) => {
                      const active = field.value === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          disabled={isEdit}
                          onClick={() => field.onChange(value)}
                          className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border px-2 py-2.5 text-[11px] font-medium transition-colors ${
                            active
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border bg-background text-muted-foreground hover:text-foreground hover:bg-secondary"
                          } ${isEdit ? "opacity-60 cursor-not-allowed" : ""}`}
                          title={label}
                        >
                          <ExchangeIcon exchange={value} size={24} />
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </FormControl>
                {isEdit && <FormDescription className="text-[11px]">Exchange tidak bisa diubah setelah bot dibuat.</FormDescription>}
                <FormMessage />
              </FormItem>
            )} />

            {/* Strategi: default (top-of-book) / pro (ikuti tembok) — hanya MEXC */}
            {isProSupported && (
              <FormField control={form.control} name="strategy" render={({ field }) => (
                <FormItem>
                  <FormLabel>Strategi</FormLabel>
                  <FormControl>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => field.onChange("default")}
                        className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${
                          field.value === "default"
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background text-muted-foreground hover:bg-secondary"
                        }`}
                      >
                        <p className="text-sm font-semibold">Default</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">Top of book — pasang 1 tick di atas bid tertinggi</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => field.onChange("pro")}
                        className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${
                          field.value === "pro"
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background text-muted-foreground hover:bg-secondary"
                        }`}
                      >
                        <p className="text-sm font-semibold">Pro — ikuti tembok</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">Pasang di atas tembok bid terbesar di rentang min–max</p>
                      </button>
                      {isSmartSupported && (
                        <button
                          type="button"
                          onClick={() => {
                            field.onChange("smart");
                            // Default hold-at-max ON untuk Smart: order langsung siap di
                            // max dinamis saat pesaing di atas batas (bukan pause).
                            if (form.getValues("holdAtMax") === false) {
                              form.setValue("holdAtMax", true, { shouldValidate: false });
                            }
                          }}
                          className={`rounded-lg border px-3 py-2.5 text-left transition-colors col-span-2 ${
                            field.value === "smart"
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border bg-background text-muted-foreground hover:bg-secondary"
                          }`}
                        >
                          <p className="text-sm font-semibold">Smart — batas dinamis dari DEX</p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">Top of book, tapi max bid dihitung dari harga Jupiter dikurangi gap%</p>
                        </button>
                      )}
                    </div>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            )}

            {/* Field mode SMART (Kraken) */}
            {isSmart && (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-3">
                <p className="text-xs font-semibold text-primary">Mode Smart — batas atas dinamis</p>
                <div className="grid grid-cols-2 gap-4">
                  <FormField control={form.control} name="priceAdapter" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Sumber Harga</FormLabel>
                      <FormControl>
                        <select
                          className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                          {...field}
                          value={field.value ?? "jupiter"}
                        >
                          <option value="jupiter">Jupiter (Solana)</option>
                        </select>
                      </FormControl>
                      <FormDescription className="text-[11px]">Adapter harga referensi — bisa ditambah sumber lain nanti</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="minGapPct" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Min Gap (%)</FormLabel>
                      <FormControl><Input placeholder="10" className="font-mono" {...field} value={field.value ?? ""} /></FormControl>
                      <FormDescription className="text-[11px]">Jarak minimal bid bot ke harga referensi</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>
                <FormField control={form.control} name="tokenMint" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Token Mint (kontrak Solana)</FormLabel>
                    <div className="flex gap-2">
                      <FormControl><Input placeholder="Alamat mint token, mis. EPjFWdd5..." className="font-mono text-xs" {...field} value={field.value ?? ""} /></FormControl>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={testingPrice}
                        onClick={async () => {
                          const mint = (form.getValues("tokenMint") ?? "").trim();
                          if (!mint) { toast({ title: "Isi token mint dulu", variant: "destructive" }); return; }
                          setTestingPrice(true);
                          try {
                            const adapter = form.getValues("priceAdapter") ?? "jupiter";
                            const res = await fetch(`${import.meta.env.BASE_URL}api/price/test?adapter=${encodeURIComponent(adapter)}&mint=${encodeURIComponent(mint)}`, {
                              headers: { Authorization: `Bearer ${getToken() ?? ""}` },
                            });
                            const body = await res.json();
                            if (!res.ok) throw new Error(body.error ?? "Gagal");
                            setPriceTestResult(body);
                            toast({ title: "Harga referensi berhasil diambil", description: `$${body.price} via ${body.source}` });
                          } catch (err) {
                            setPriceTestResult(null);
                            toast({ title: "Test fetch gagal", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
                          } finally {
                            setTestingPrice(false);
                          }
                        }}
                      >
                        {testingPrice ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-1.5" />}
                        Test Fetch
                      </Button>
                    </div>
                    <FormDescription className="text-[11px]">Alamat mint token di jaringan sumber harga</FormDescription>
                    <FormMessage />
                  </FormItem>
                )} />
                {priceTestResult && (
                  <div className="rounded-md bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs space-y-1">
                    <div>
                      <span className="text-emerald-400 font-semibold">Harga referensi: ${fmtRefPrice(priceTestResult.price)}</span>
                      <span className="text-muted-foreground ml-2">· {priceTestResult.source}</span>
                      <span className="text-muted-foreground ml-2">· {new Date(priceTestResult.fetchedAt).toLocaleTimeString("id-ID")}</span>
                    </div>
                    {smartMaxBid && (
                      <div className="text-muted-foreground">
                        Estimasi max bid: <span className="font-mono font-semibold text-foreground">{smartMaxBid}</span>
                        <span className="ml-1">(= {priceTestResult.price} × (1 − {watchMinGap || "0"}%))</span>
                      </div>
                    )}
                  </div>
                )}
                <FormField control={form.control} name="maxStaleMinutes" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Batas Usia Harga (menit)</FormLabel>
                    <FormControl><Input type="number" min={1} max={1440} className="font-mono w-32" {...field} /></FormControl>
                    <FormDescription className="text-[11px]">Kalau harga referensi lebih tua dari ini → bot pause + alert Telegram</FormDescription>
                    <FormMessage />
                  </FormItem>
                )} />

                {/* Varian tembok: opsional — kalau Min Bid & Ambang Tembok diisi,
                    posisi mengikuti tembok, bukan top-of-book */}
                <div className="rounded-md border border-primary/20 bg-primary/5 p-3 space-y-3">
                  <p className="text-xs font-semibold text-primary">Varian Tembok (opsional)</p>
                  {hasRangeConflict && (
                    <div className="rounded-md bg-red-500/10 border border-red-500/40 px-3 py-2 text-xs text-red-300">
                      <p className="font-semibold">⚠️ Min bid melebihi max dinamis</p>
                      <p className="mt-0.5">
                        Min bid <span className="font-mono">{watchMinBid}</span> ≥ max dinamis{" "}
                        <span className="font-mono">{smartMaxBid}</span>. Rentang tidak valid — bot tidak akan jalan.
                        Turunkan min bid atau perbesar gap.
                      </p>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-4">
                    <FormField control={form.control} name="minBidPrice" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Min Bid (batas bawah)</FormLabel>
                        <FormControl><Input placeholder="mis. 0.005" className="font-mono" {...field} value={field.value ?? ""} /></FormControl>
                        <FormDescription className="text-[11px]">Isi untuk aktifkan varian tembok</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="wallThreshold" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Ambang Tembok (coin)</FormLabel>
                        <FormControl><Input placeholder="mis. 5000" className="font-mono" {...field} value={field.value ?? ""} /></FormControl>
                        <FormDescription className="text-[11px]">Level bid ≥ ini dianggap tembok</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                  <FormField control={form.control} name="rivalThreshold" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Ambang Pesaing (coin)</FormLabel>
                      <FormControl><Input placeholder="mis. 1000" className="font-mono w-32" {...field} value={field.value ?? ""} /></FormControl>
                      <FormDescription className="text-[11px]">Pesaing di atas posisi bot dengan volume &lt; ini diabaikan (tidak ikut naik). Pesaing ≥ ini baru diikuti, maksimal max dinamis.</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="depthLevels" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Depth Order Book (level)</FormLabel>
                      <FormControl><Input type="number" min={5} max={500} placeholder="default exchange" className="font-mono w-32" {...field} value={field.value ?? ""} /></FormControl>
                      <FormDescription className="text-[11px]">Kosongkan untuk pakai default exchange. Isi hanya kalau bot terus fallback ke min bid padahal tembok terlihat di order book (banyak bid kecil di atas max bid bisa mendorong tembok keluar dari depth).</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Bot pasang 1 tick di atas bid tertinggi (top of book), tapi max bid = harga referensi × (1 − gap%). Harga referensi ikut naik/turun otomatis. Presisi harga mengikuti tick size pair — desimal berlebih dari API dibulatkan aman. Kalau varian tembok aktif, posisi mengikuti tembok di rentang min bid – max dinamis.
                </p>
              </div>
            )}

                </section>

                {/* ── Section: Konfigurasi harga ──────────────────────────────── */}
                <section className="space-y-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border/60 pb-1.5">2 · Harga &amp; Pair</h4>

            {/* Live market reference — langsung di bawah pilihan exchange */}
            <MarketRef
              pair={watchPair}
              exchange={watchExchange}
              tickSize={watchTick}
              maxBidPrice={isSmart ? (smartMaxBid ?? "0") : (watchMax ?? "0")}
              isSmartMode={isSmart}
              holdAtMax={form.watch("holdAtMax")}
              onTopBid={handleAutoFillMaxBid}
            />

            {/* Field mode PRO (MEXC) */}
            {isPro && (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-3">
                <p className="text-xs font-semibold text-primary">Mode Pro — ikuti tembok bid</p>
                <div className="grid grid-cols-2 gap-4">
                  <FormField control={form.control} name="minBidPrice" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Min Bid Price</FormLabel>
                      <FormControl><Input placeholder="0.08" className="font-mono" {...field} value={field.value ?? ""} /></FormControl>
                      <FormDescription className="text-[11px]">Harga terendah — posisi saat tidak ada tembok</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="wallThreshold" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Ambang Tembok (coin)</FormLabel>
                      <FormControl><Input placeholder="600" className="font-mono" {...field} value={field.value ?? ""} /></FormControl>
                      <FormDescription className="text-[11px]">Level bid dengan volume ≥ ini dianggap tembok</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>
                <FormField control={form.control} name="depthLevels" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Depth Order Book (level)</FormLabel>
                    <FormControl><Input type="number" min={5} max={500} placeholder="default exchange" className="font-mono w-40" {...field} value={field.value ?? ""} /></FormControl>
                    <FormDescription className="text-[11px]">Kosongkan untuk pakai default exchange. Isi hanya kalau bot terus fallback ke min bid padahal tembok terlihat di order book (banyak bid kecil di atas max bid bisa mendorong tembok keluar dari depth).</FormDescription>
                    <FormMessage />
                  </FormItem>
                )} />
                <p className="text-[11px] text-muted-foreground">
                  Bot pasang 1 tick di atas tembok teratas di rentang min–max. Tanpa tembok → duduk di min bid. Tidak ikut menaik saat outbid.
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <FormField control={form.control} name="pair" render={({ field }) => (
                <FormItem>
                  <FormLabel>Trading Pair</FormLabel>
                  <FormControl><Input placeholder={exchangeHint.pairPlaceholder} className="font-mono" disabled={isEdit} {...field} /></FormControl>
                  <FormDescription className="text-[11px]">e.g. <span className="font-mono">{exchangeHint.pairExample}</span></FormDescription>
                  <FormMessage />
                </FormItem>
              )} />

              {!isSmart && (
              <FormField control={form.control} name="maxBidPrice" render={({ field }) => (
                <FormItem>
                  <FormLabel>Max Bid Price</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="otomatis dari top bid"
                      className={`font-mono ${!isEdit && !maxBidTouched && field.value ? "border-emerald-500/50" : ""}`}
                      {...field}
                      value={field.value ?? ""}
                      onChange={(e) => { setMaxBidTouched(true); field.onChange(e); }}
                    />
                  </FormControl>
                  <FormDescription className="text-[11px]">
                    {isEdit || maxBidTouched
                      ? "Bot pause jika terlampaui"
                      : "Terisi otomatis dari top bid — ketik untuk ubah manual"}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )} />
              )}

              {isSmart && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Max Bid Price</p>
                  <div className="flex h-9 w-full rounded-md border border-dashed border-primary/40 bg-primary/5 px-3 py-1.5 text-sm font-mono items-center">
                    {smartMaxBid
                      ? <span className="text-primary font-semibold">{smartMaxBid}</span>
                      : <span className="text-muted-foreground">otomatis — isi mint lalu Test Fetch</span>}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Dihitung otomatis: harga referensi × (1 − gap%). Tidak perlu diisi manual.
                  </p>
                </div>
              )}

              <FormField control={form.control} name="tickSize" render={({ field }) => (
                <FormItem>
                  <FormLabel>Tick Size</FormLabel>
                  <div className="flex">
                    <FormControl>
                      <Input
                        placeholder="0.1"
                        className={`font-mono ${supportsAutoTick ? "rounded-r-none" : ""}`}
                        {...field}
                      />
                    </FormControl>
                    {supportsAutoTick && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="rounded-l-none px-3 gap-1 shrink-0 text-muted-foreground hover:text-foreground"
                        onClick={autoFillTickSize}
                        disabled={fillingTick || isPending}
                        title="Ambil presisi harga dari order book live"
                      >
                        {fillingTick ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3" />}
                        Auto
                      </Button>
                    )}
                  </div>
                  <FormDescription className="text-[11px]">
                    Kenaikan per outbid · Auto = presisi harga dari order book
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )} />

              <FormField control={form.control} name="checkIntervalMs" render={({ field }) => (
                <FormItem>
                  <FormLabel>Interval (ms)</FormLabel>
                  <FormControl><Input type="number" placeholder="6000" className="font-mono" {...field} /></FormControl>
                  <FormDescription className="text-[11px]">Min 500ms</FormDescription>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            <FormField control={form.control} name="orderSize" render={({ field }) => (
              <FormItem>
                <FormLabel className="flex items-center justify-between">
                  <span>Jumlah Coin per Order</span>
                  {estUsd != null && (
                    <span className="text-[11px] font-mono font-semibold text-primary tabular-nums">
                      ≈ ${estUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  )}
                </FormLabel>
                <FormControl><Input placeholder="0.001" className="font-mono" {...field} /></FormControl>
                <FormDescription className="text-[11px]">
                  Volume aset yang dibeli per order, misal <span className="font-mono">0.001</span> BTC
                  {estUsd != null && <> · <span className="text-muted-foreground/70">estimasi = jumlah × max bid</span></>}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )} />
            </section>

            {/* ── Section 3: Lanjutan ───────────────────────────────────────── */}
            <section className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border/60 pb-1.5">3 · Lanjutan</h4>

            {/* Advanced options — satu baris: kiri / tengah / kanan */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormField control={form.control} name="oneShotMode" render={({ field }) => (
                <FormItem className="rounded-lg border border-border px-3 py-2.5 space-y-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <FormLabel className="text-xs font-semibold cursor-pointer block leading-tight">🎯 One-Shot</FormLabel>
                      <FormDescription className="text-[11px] leading-tight mt-0.5">Stop setelah fill pertama</FormDescription>
                    </div>
                    <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                  </div>
                </FormItem>
              )} />

              {!isPro && (
              <FormField control={form.control} name="holdAtMax" render={({ field }) => (
                <FormItem className="rounded-lg border border-border px-3 py-2.5 space-y-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <FormLabel className="text-xs font-semibold cursor-pointer block leading-tight">
                        {isSmart ? "📌 Hold di Max Dinamis" : "📌 Tetap di Maks"}
                      </FormLabel>
                      <FormDescription className="text-[11px] leading-tight mt-0.5">
                        {isSmart
                          ? "Pesaing di atas batas → order dipasang di max dinamis. Mati = pause tanpa order"
                          : "Order di maxBid saat outbid"}
                      </FormDescription>
                    </div>
                    <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                  </div>
                </FormItem>
              )} />
              )}

              <FormField control={form.control} name="maxConsecutiveErrors" render={({ field }) => (
                <FormItem className="rounded-lg border border-border px-3 py-2.5 space-y-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <FormLabel className="text-xs font-semibold block leading-tight">🔌 Circuit Breaker</FormLabel>
                      <FormDescription className="text-[11px] leading-tight mt-0.5">Stop setelah N error</FormDescription>
                    </div>
                    <FormControl>
                      <Input type="number" min={1} max={20} className="font-mono w-14 h-8 px-1 text-center shrink-0" {...field} />
                    </FormControl>
                  </div>
                </FormItem>
              )} />
            </div>
            </section>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button type="button" variant="ghost" onClick={onClose} disabled={isPending}>Batal</Button>
              <Button type="submit" disabled={isPending || hasRangeConflict} title={hasRangeConflict ? "Min bid melebihi max dinamis — perbaiki dulu" : undefined}>
                {isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {isEdit ? "Simpan" : "Buat Bot"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// --- Fill history panel -------------------------------------------------------

export function BotFillList({ botId }: { botId: string }) {
  const { data: fills, isLoading } = useGetBotFills(
    botId,
    { limit: 50 },
    { query: { refetchInterval: 5000, queryKey: getGetBotFillsQueryKey(botId, { limit: 50 }) } }
  );

  if (isLoading) return <div className="text-xs text-muted-foreground flex items-center gap-1 py-2"><Loader2 className="w-3 h-3 animate-spin" /> Loading…</div>;
  if (!fills?.length) return <div className="text-xs text-muted-foreground py-2">Belum ada order terisi.</div>;

  return (
    <div className="space-y-0 max-h-44 overflow-y-auto pr-1">
      <div className="grid grid-cols-4 gap-2 text-[11px] text-muted-foreground font-medium uppercase tracking-wider pb-1 border-b border-border/50">
        <span>Waktu</span><span>Harga</span><span>Volume</span><span className="truncate">Order ID</span>
      </div>
      {fills.map((f) => (
        <div key={f.id} className="grid grid-cols-4 gap-2 text-xs py-1 border-b border-border/20">
          <span className="text-muted-foreground text-[11px] tabular-nums">{new Date(f.timestamp).toLocaleTimeString()}</span>
          <span className="font-mono text-emerald-400 font-semibold">{f.price}</span>
          <span className="font-mono">{f.volume}</span>
          <span className="font-mono text-muted-foreground text-[11px] truncate" title={f.orderId}>{f.orderId}</span>
        </div>
      ))}
    </div>
  );
}

// --- Inline activity log ------------------------------------------------------

type LogFilter = "all" | "error" | "warn";

export function BotLogList({ botId }: { botId: string }) {
  // Polling 3s dipertahankan untuk log yang sedang dibuka, tapi limit diturunkan
  // dari 100 → 50: render 100 baris DOM tiap 3 detik adalah sumber kelambatan.
  const { data: logs, isLoading } = useGetBotLogs(
    botId,
    { limit: 50 },
    { query: { refetchInterval: 3000, queryKey: getGetBotLogsQueryKey(botId, { limit: 50 }) } }
  );
  const [logFilter, setLogFilter] = useState<LogFilter>("all");

  if (isLoading) return <div className="text-xs text-muted-foreground flex items-center gap-1 py-2"><Loader2 className="w-3 h-3 animate-spin" /> Loading…</div>;
  if (!logs?.length) return <div className="text-xs text-muted-foreground py-2">Belum ada aktivitas.</div>;

  const errCount = logs.filter((l) => l.level === "error").length;
  const warnCount = logs.filter((l) => l.level === "warn").length;
  const visibleLogs =
    logFilter === "all" ? logs : logs.filter((l) => l.level === logFilter);

  const filterBtn = (v: LogFilter, label: string, count?: number) => (
    <button
      key={v}
      type="button"
      onClick={() => setLogFilter(v)}
      className={`h-6 px-2 rounded text-[11px] font-medium border transition-colors ${
        logFilter === v
          ? "bg-primary text-primary-foreground border-primary"
          : "border-border text-muted-foreground hover:text-foreground hover:bg-secondary"
      }`}
    >
      {label}
      {count != null && count > 0 && <span className="ml-1 opacity-70">{count}</span>}
    </button>
  );

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1">
        {filterBtn("all", "Semua")}
        {filterBtn("error", "Error", errCount)}
        {filterBtn("warn", "Warn", warnCount)}
      </div>
      <div className="space-y-0.5 max-h-44 overflow-y-auto pr-1">
        {visibleLogs.length === 0 ? (
          <div className="text-xs text-muted-foreground py-2">Tidak ada log {logFilter}.</div>
        ) : (
          visibleLogs.map((log) => {
            let Icon = Info;
            let color = "text-blue-400";
            if (log.level === "success") { Icon = CheckCircle2; color = "text-emerald-400"; }
            else if (log.level === "warn") { Icon = AlertCircle; color = "text-amber-400"; }
            else if (log.level === "error") { Icon = AlertCircle; color = "text-red-400"; }
            return (
              <div key={log.id} className="flex items-start gap-2 font-mono text-xs py-0.5">
                <Icon className={`w-3 h-3 mt-0.5 shrink-0 ${color}`} />
                <span className="text-muted-foreground text-[11px] shrink-0 tabular-nums">{new Date(log.timestamp).toLocaleTimeString()}</span>
                <span className="text-foreground/80 min-w-0 break-words">{log.message}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// --- Total belanja dari fill history -------------------------------------------

export function BotSpentTotal({ botId, variant = "block" }: { botId: string; variant?: "block" | "inline" }) {
  const { data: fills } = useGetBotFills(
    botId,
    { limit: 200 },
    { query: { refetchInterval: 30000, retry: false, queryKey: getGetBotFillsQueryKey(botId, { limit: 200 }) } }
  );
  if (!fills?.length) return null;
  const total = fills.reduce((acc, f) => acc + (parseFloat(f.price) || 0) * (parseFloat(f.volume) || 0), 0);
  const qty = fills.reduce((acc, f) => acc + (parseFloat(f.volume) || 0), 0);
  const totalLabel = total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Ringkas satu baris — dipakai sejajar samping badge status.
  if (variant === "inline") {
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground whitespace-nowrap"
        title={`${qty.toLocaleString("en-US", { maximumFractionDigits: 6 })} terbeli dalam ${fills.length} fill`}
      >
        terbeli
        <span className="font-mono font-semibold text-emerald-400/90 tabular-nums">${totalLabel}</span>
        <span className="text-muted-foreground/70">· {fills.length}×</span>
      </span>
    );
  }

  return (
    <div className="col-span-2 border-t border-border/30 pt-2 mt-0.5 flex items-center justify-between">
      <p className="text-[11px] text-muted-foreground uppercase tracking-wider font-medium">
        Terbeli ({fills.length} fill)
      </p>
      <p className="font-mono text-sm font-semibold text-emerald-400/90 tabular-nums">
        {qty.toLocaleString("en-US", { maximumFractionDigits: 6 })} · ≈ ${totalLabel}
      </p>
    </div>
  );
}

// --- Bot volume from market ---------------------------------------------------

const MARKET_QUERY_OPTS = { staleTime: 300_000, refetchOnWindowFocus: false } as const;

function VolumeDisplay({ data, pair, compact }: { data: MarketTicker[] | undefined; pair: string; compact?: boolean }) {
  if (!data) return null;
  const norm = pair.toUpperCase().replace(/[_\-]/g, "");
  const ticker = data.find((t) => t.pair === norm || t.pair === pair.toUpperCase());
  if (!ticker) return null;
  const vol = parseFloat(String(ticker.volume24h));
  if (isNaN(vol)) return null;
  const label = vol === 0 ? "$0"
    : vol >= 1_000_000 ? `$${(vol / 1_000_000).toFixed(2)}M`
    : vol >= 1_000 ? `$${(vol / 1_000).toFixed(1)}K`
    : `$${vol.toFixed(2)}`;
  if (compact) {
    return <span className="text-sky-400/80">{label}</span>;
  }
  return (
    <div className="border-t border-border/30 pt-2 mt-0.5">
      <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5 font-medium">Vol 24h</p>
      <p className="font-mono text-sm font-semibold text-sky-400/80 leading-tight">{label}</p>
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function BotVolumeKraken({ pair, compact }: { pair: string; compact?: boolean }) {
  const { data } = useGetMarket({ query: { ...MARKET_QUERY_OPTS, queryKey: getGetMarketQueryKey() } as any });
  return <VolumeDisplay data={data} pair={pair} compact={compact} />;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function BotVolumeXt({ pair, compact }: { pair: string; compact?: boolean }) {
  const { data } = useGetMarketXt({ query: { ...MARKET_QUERY_OPTS, queryKey: getGetMarketXtQueryKey() } as any });
  return <VolumeDisplay data={data} pair={pair} compact={compact} />;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function BotVolumeMexc({ pair, compact }: { pair: string; compact?: boolean }) {
  const { data } = useGetMarketMexc({ query: { ...MARKET_QUERY_OPTS, queryKey: getGetMarketMexcQueryKey() } as any });
  return <VolumeDisplay data={data} pair={pair} compact={compact} />;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function BotVolumeAster({ pair, compact }: { pair: string; compact?: boolean }) {
  const { data } = useGetMarketAster({ query: { ...MARKET_QUERY_OPTS, queryKey: getGetMarketAsterQueryKey() } as any });
  return <VolumeDisplay data={data} pair={pair} compact={compact} />;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function BotVolumeGate({ pair, compact }: { pair: string; compact?: boolean }) {
  const { data } = useGetMarketGate({ query: { ...MARKET_QUERY_OPTS, queryKey: getGetMarketGateQueryKey() } as any });
  return <VolumeDisplay data={data} pair={pair} compact={compact} />;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function BotVolumeKucoin({ pair, compact }: { pair: string; compact?: boolean }) {
  const { data } = useGetMarketKucoin({ query: { ...MARKET_QUERY_OPTS, queryKey: getGetMarketKucoinQueryKey() } as any });
  return <VolumeDisplay data={data} pair={pair} compact={compact} />;
}

export function BotVolume({ exchange, pair, compact }: { exchange: string; pair: string; compact?: boolean }) {
  if (exchange === "xt")    return <BotVolumeXt pair={pair} compact={compact} />;
  if (exchange === "mexc")  return <BotVolumeMexc pair={pair} compact={compact} />;
  if (exchange === "aster") return <BotVolumeAster pair={pair} compact={compact} />;
  if (exchange === "gate") return <BotVolumeGate pair={pair} compact={compact} />;
  if (exchange === "kucoin") return <BotVolumeKucoin pair={pair} compact={compact} />;
  return <BotVolumeKraken pair={pair} compact={compact} />;
}

/** Badge ringkas jumlah bot per keadaan untuk satu exchange — dipakai di kartu saldo. */
function ExchangeBotBadges({ exchange, bots }: { exchange: string; bots: BotInstance[] | undefined }) {
  const own = (bots ?? []).filter((b) => (b.config.exchange ?? "kraken") === exchange);
  if (own.length === 0) return null;

  const running = own.filter((b) => b.status.running).length;
  const atTop = own.filter((b) => b.status.running && isTopOfBookMode(b) && b.status.topBidOwner === "bot").length;
  const hold = own.filter((b) => b.status.running && isHoldingAtMax(b)).length;
  const wall = own.filter(
    (b) => b.status.running && b.status.currentOrderId !== null && (b.config.strategy === "pro" || isSmartWallMode(b))
  ).length;
  const paused = own.filter(isPausedAtMax).length;
  const cb = own.filter((b) => b.status.circuitBreakerTripped).length;

  const chip = "px-1.5 py-0.5 rounded-md text-[10px] font-semibold border leading-none";
  return (
    <div className="flex items-center gap-1 flex-wrap mt-1.5">
      <span className={`${chip} bg-muted/60 border-border text-muted-foreground`}>{own.length} bot</span>
      {running > 0 && <span className={`${chip} bg-emerald-500/15 border-emerald-500/40 text-emerald-400`}>{running} run</span>}
      {atTop > 0 && <span className={`${chip} bg-emerald-500/10 border-emerald-500/30 text-emerald-300`}>{atTop} top</span>}
      {wall > 0 && <span className={`${chip} bg-violet-500/15 border-violet-500/40 text-violet-300`}>{wall} tembok</span>}
      {hold > 0 && <span className={`${chip} bg-sky-500/15 border-sky-500/40 text-sky-400`}>{hold} hold</span>}
      {paused > 0 && <span className={`${chip} bg-amber-500/15 border-amber-500/40 text-amber-400`}>{paused} pause</span>}
      {cb > 0 && <span className={`${chip} bg-red-500/15 border-red-500/40 text-red-400`}>{cb} CB</span>}
    </div>
  );
}

/** URL halaman trading pair di situs exchange (dibuka di tab baru). */
function pairUrl(exchange: string, pair: string): string | null {
  const p = pair.toUpperCase();
  const base = p.replace(/(ZUSD|USDT|USD)$/, "").replace(/[_-]$/, "");
  switch (exchange) {
    case "kraken": {
      // Kraken: "XXBTZUSD" -> "XBT-usd", "XETHZUSD" -> "ETH-usd" (strip leading X
      // hanya untuk bentuk X + 3 huruf). "SOLUSD" tetap "SOL".
      const b = /^X[A-Z]{3}$/.test(base) ? base.slice(1) : base;
      return `https://pro.kraken.com/app/trade/${b}-usd`;
    }
    case "xt":
      return `https://www.xt.com/en/trade/${pair.toLowerCase()}`;
    case "mexc":
      return `https://www.mexc.com/exchange/${base}_USDT`;
    case "aster":
      return `https://www.asterdex.com/en/trade/spot/${base}USDT`;
    case "gate":
      return `https://www.gate.com/trade/${base}_USDT`;
    case "kucoin":
      return `https://www.kucoin.com/trade/${base}-USDT`;
    default:
      return null;
  }
}

/** Ikon panah keluar kecil — buka halaman pair di exchange (tab baru). */
function PairExternalLink({ exchange, pair }: { exchange: string; pair: string }) {
  const url = pairUrl(exchange, pair);
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="inline-flex items-center justify-center h-5 w-5 rounded text-muted-foreground/60 hover:text-primary hover:bg-primary/10 transition-colors shrink-0"
      title={`Buka ${pair} di ${exchange}`}
    >
      <ExternalLink className="w-3 h-3" />
    </a>
  );
}

/** Nama pair yang sekaligus link ke halaman pair di exchange (tanpa ikon panah). */
export function BotNameLink({ exchange, pair, pairId }: { exchange: string; pair: string; pairId: string }) {
  const url = pairUrl(exchange, pair);
  const base = baseAssetOf(pairId);
  const quote = quoteAssetOf(pairId);

  const inner = (
    <>
      <span className="font-mono font-extrabold text-base tracking-tight truncate">{base}</span>
      {quote && <span className="text-[11px] text-muted-foreground font-mono shrink-0">/{quote}</span>}
    </>
  );

  if (!url) {
    return <span className="inline-flex items-center gap-0.5 min-w-0" title={pairId}>{inner}</span>;
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-0.5 min-w-0 hover:text-primary transition-colors"
      title={`Buka ${pair} di ${exchange}`}
    >
      {inner}
    </a>
  );
}

/** Format harga referensi agar tidak menampilkan desimal berlebihan dari API.
 *  Maksimal 8 desimal, nol di belakang dibuang. */
export function fmtRefPrice(raw: string): string {
  const v = parseFloat(raw);
  if (!isFinite(v)) return raw;
  return v.toFixed(8).replace(/0+$/, "").replace(/\.$/, "");
}

/** Format harga untuk tampilan: bulatkan ke presisi pair kalau diketahui,
 *  buang nol di belakang. Kalau presisi tidak ada, tampilkan apa adanya. */
export function fmtPrice(raw: string | null | undefined, dp: number | null | undefined): string {
  if (!raw) return "—";
  const v = parseFloat(raw);
  if (!isFinite(v)) return raw;
  const d = dp != null && dp >= 0 ? dp : Math.max(0, (raw.split(".")[1] ?? "").length);
  return v.toFixed(d).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** Tipe exchange yang dikenali endpoint orderbook. */
type OrderBookExchange = "kraken" | "xt" | "mexc" | "aster" | "gate" | "kucoin";

/** Modal order book 10 baris — fetch SEKALI saat dibuka, tanpa auto-refresh. */
export function OrderBookModal({ open, onClose, exchange, pair }: { open: boolean; onClose: () => void; exchange: string; pair: string }) {
  const obExchange = (["kraken", "xt", "mexc", "aster", "gate", "kucoin"].includes(exchange) ? exchange : "kraken") as OrderBookExchange;
  const { data, isLoading } = useGetOrderBook(
    { pair, exchange: obExchange },
    { query: { enabled: open, refetchInterval: false, refetchOnWindowFocus: false, staleTime: 0, queryKey: getGetOrderBookQueryKey({ pair, exchange: obExchange }) } }
  );

  const fmt = (v: string, dp: number) => parseFloat(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const priceDp = (raw: string | undefined) => {
    if (!raw) return 6;
    const parts = raw.split(".");
    return parts.length > 1 ? parts[1]!.length : 0;
  };
  const dp = priceDp(data?.bids?.[0]?.price ?? data?.asks?.[0]?.price);

  const row = "grid grid-cols-[1fr_1fr_1fr] gap-2 px-3 py-1.5 font-mono text-xs tabular-nums items-center";
  const head = "text-[10px] uppercase tracking-wider text-muted-foreground font-medium";

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContentNoClose className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-mono">Order Book — {pair}</DialogTitle>
          <DialogDescription>10 level bid &amp; ask teratas</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            <p className="text-xs text-muted-foreground">Memuat order book…</p>
          </div>
        ) : !data ? (
          <p className="text-sm text-muted-foreground text-center py-8">Tidak ada data order book.</p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-[1fr_1fr_1fr] gap-2 px-3">
              <span className={head}>Harga</span>
              <span className={`${head} text-right`}>Jumlah</span>
              <span className={`${head} text-right`}>Total</span>
            </div>

            {/* Asks (merah) — termurah di bawah, mendekati harga tengah */}
            <div className="rounded-lg border border-border overflow-hidden">
              {data.asks.slice(0, 10).reverse().map((a, i) => {
                const p = parseFloat(a.price), q = parseFloat(a.volume);
                const pct = 35 + i * 5;
                return (
                  <div key={`a-${i}`} className={`${row} relative`}>
                    <div className="absolute inset-y-0 right-0 bg-red-500/10" style={{ width: `${pct}%` }} />
                    <span className="relative text-red-400">{fmt(a.price, dp)}</span>
                    <span className="relative text-right text-foreground">{fmt(a.volume, 6).replace(/\.?0+$/, "")}</span>
                    <span className="relative text-right text-muted-foreground">${(p * q).toFixed(2)}</span>
                  </div>
                );
              })}
            </div>

            {/* Harga tengah */}
            <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              <span className="font-mono font-semibold text-foreground">
                {data.bids[0] ? fmt(data.bids[0].price, dp) : "—"}
              </span>
              <span className="h-px flex-1 bg-border" />
            </div>

            {/* Bids (hijau) — termahal di atas */}
            <div className="rounded-lg border border-border overflow-hidden">
              {data.bids.slice(0, 10).map((b, i) => {
                const p = parseFloat(b.price), q = parseFloat(b.volume);
                const pct = 35 + (9 - i) * 5;
                return (
                  <div key={`b-${i}`} className={`${row} relative`}>
                    <div className="absolute inset-y-0 right-0 bg-emerald-500/10" style={{ width: `${pct}%` }} />
                    <span className="relative text-emerald-400">{fmt(b.price, dp)}</span>
                    <span className="relative text-right text-foreground">{fmt(b.volume, 6).replace(/\.?0+$/, "")}</span>
                    <span className="relative text-right text-muted-foreground">${(p * q).toFixed(2)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </DialogContentNoClose>
    </Dialog>
  );
}

// --- Bot card -----------------------------------------------------------------

type ExpandPanel = "logs" | "fills" | null;

function BotCard({ bot, onEdit }: { bot: BotInstance; onEdit: (bot: BotInstance) => void }) {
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

  const togglePanel = (p: ExpandPanel) => setPanel((prev) => prev === p ? null : p);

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

  // Border kartu: CB (merah) > paused (oranye) > running (hijau lembut) > default.
  // Hijau statis + glow tipis — terlihat jelas tanpa animasi kelip yang mengganggu.
  const borderClass = cb
    ? "border-red-700/50 bg-red-950/10"
    : paused
    ? "border-orange-700/50 bg-orange-950/10"
    : status.running
    ? "border-emerald-700/40 bg-card shadow-[0_0_0_1px_rgba(16,185,129,0.08)]"
    : "border-border bg-card";

  const lastActivity = timeAgo(status.lastActionAt);

  const lockedUsd = (() => {
    if (!status.running || status.currentOrderPrice == null) return null;
    const price = parseFloat(status.currentOrderPrice);
    const size = parseFloat(status.currentOrderVolume ?? config.orderSize);
    if (isNaN(price) || isNaN(size)) return null;
    return (price * size).toFixed(2);
  })();

  return (
    <div className={`group border rounded-xl overflow-hidden transition-all duration-200 flex flex-col hover:shadow-lg hover:shadow-black/5 ${borderClass}`}>
      {/* Card header: pair + exchange + dot + icon actions */}
      <div className="flex items-start justify-between px-4 pt-4 pb-2 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <ExchangeIcon exchange={config.exchange ?? "kraken"} size={36} />
          <div className="min-w-0 flex-1">
            {/* Baris 1: nama pair (link ke exchange) + badge status */}
            <div className="flex items-center gap-1.5">
              <BotNameLink exchange={config.exchange ?? "kraken"} pair={config.pair} pairId={id} />
              <PositionChip bot={bot} />
            </div>
            {/* Baris 2: tinggi selalu sama (min-h) supaya nama pair tidak "jedug".
                Urutan rata kiri: info terbeli dulu, lalu teks aktivitas. */}
            <div className="flex items-center gap-2 mt-0.5 min-h-[14px]">
              <BotSpentTotal botId={id} variant="inline" />
              <p className="text-[11px] text-muted-foreground leading-none truncate">
                {lastActivity ? `Aktivitas ${lastActivity}` : "\u00A0"}
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button onClick={() => togglePanel("fills")} className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${panel === "fills" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-secondary"}`} title="Fill history">
            <CheckCircle2 className="w-3.5 h-3.5" />
          </button>
          <button onClick={() => togglePanel("logs")} className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${panel === "logs" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-secondary"}`} title="Activity log">
            {panel === "logs" ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <button onClick={() => onEdit(bot)} disabled={status.running || isBusy} className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-40 disabled:cursor-not-allowed" title="Edit config">
            <Settings2 className="w-3.5 h-3.5" />
          </button>
          <button onClick={handleDelete} disabled={isBusy} className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-40" title="Hapus bot">
            {deleteBot.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Stats grid — klik untuk buka/tutup log */}
      <div
        className="mx-4 mb-3 grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-lg bg-muted/30 border border-border/40 px-3 py-3 cursor-pointer hover:bg-muted/50 transition-colors"
        onClick={() => togglePanel("logs")}
        title="Klik untuk buka activity log"
      >
        <div>
          <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5 font-medium">Order</p>
          <p className="font-mono text-sm font-bold text-primary leading-tight">{fmtPrice(status.currentOrderPrice, status.priceDecimals)}</p>
          <p className="font-mono text-[11px] text-muted-foreground">· {status.currentOrderVolume ?? config.orderSize}</p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5 font-medium">Top Bid</p>
          <p className="font-mono text-sm font-bold text-emerald-400 leading-tight">{fmtPrice(status.topBidPrice, status.priceDecimals)}</p>
          <p className="font-mono text-[11px] text-muted-foreground">max {config.strategy === "smart" ? (status.dynamicMaxPrice ? fmtPrice(status.dynamicMaxPrice, status.priceDecimals) : "dinamis…") : fmtPrice(config.maxBidPrice, status.priceDecimals)}</p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5 font-medium">Siklus</p>
          <p className="font-mono text-sm font-semibold leading-tight">{status.cycleCount}</p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5 font-medium">Terkunci</p>
          <p className="font-mono text-sm font-semibold text-amber-400/80 leading-tight">{lockedUsd != null ? `~${lockedUsd}` : "—"}</p>
        </div>
        {config.strategy === "smart" && (
          <div className="border-t border-border/30 pt-2 mt-0.5">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5 font-medium">Harga Referensi</p>
            <p className="font-mono text-sm font-semibold text-primary leading-tight">
              {status.refPrice ? `$${fmtRefPrice(status.refPrice)}` : "—"}
            </p>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              {status.refPriceAt
                ? `update terakhir ${timeAgo(status.refPriceAt) ?? "baru saja"}`
                : "belum ada data"}
            </p>
          </div>
        )}
        <BotVolume exchange={config.exchange ?? "kraken"} pair={config.pair} />
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setOrderBookOpen(true); }}
          className="col-span-2 border-t border-border/30 pt-2 mt-0.5 flex items-center justify-between gap-2 text-left hover:text-primary transition-colors"
          title="Buka order book 10 level"
        >
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Order Book</span>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
            Lihat <ChevronDown className="w-3 h-3" />
          </span>
        </button>
      </div>

      <OrderBookModal
        open={orderBookOpen}
        onClose={() => setOrderBookOpen(false)}
        exchange={config.exchange ?? "kraken"}
        pair={config.pair}
      />

      {/* Last action */}
      {status.lastAction && (
        <div className="px-4 pb-3 -mt-1">
          <p className="text-[11px] text-muted-foreground truncate flex items-center gap-1" title={status.lastAction}>
            <span className="text-muted-foreground/50">·</span>{status.lastAction}
          </p>
        </div>
      )}

      {/* Badges row */}
      {(config.oneShotMode || config.holdAtMax || cb || config.strategy === "pro" || config.strategy === "smart") && (
        <div className="px-4 pb-3 flex flex-wrap gap-1.5">
          {config.strategy === "pro" && <span className="px-2 py-0.5 rounded-md bg-primary text-primary-foreground text-[11px] font-semibold">🧱 pro</span>}
          {config.strategy === "smart" && <span className="px-2 py-0.5 rounded-md bg-primary text-primary-foreground text-[11px] font-semibold">🧠 smart</span>}
          {config.oneShotMode && <span className="px-2 py-0.5 rounded-md bg-violet-600 text-white text-[11px] font-semibold">🎯 one-shot</span>}
          {config.holdAtMax && <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[11px] font-semibold">📌 hold-at-max</span>}
          {cb && <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-[11px] font-semibold">🔌 {status.consecutiveErrors} err</span>}
        </div>
      )}

      {/* Circuit breaker banner */}
      {cb && (
        <div className="flex items-start gap-2 px-4 py-2 bg-red-950/30 border-t border-red-700/30 text-xs text-red-300">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-400" />
          <span>Circuit breaker aktif — <span className="font-semibold">{status.consecutiveErrors}x error</span>. Start ulang setelah masalah teratasi.</span>
        </div>
      )}

      {/* Max-price paused banner */}
      {paused && !cb && (
        <div className="flex items-start gap-2 px-4 py-2 bg-orange-950/30 border-t border-orange-700/30 text-xs text-orange-300">
          <span className="shrink-0 mt-0.5">⏸</span>
          <span>Pause — target melebihi <span className="font-mono font-semibold">{config.maxBidPrice}</span>.</span>
        </div>
      )}

      {/* Expandable panels */}
      {panel === "fills" && (
        <div className="px-4 pb-3 pt-2 border-t border-border/60 bg-background/40">
          <p className="text-[11px] text-muted-foreground font-medium uppercase tracking-wider mb-2">Fill History</p>
          <BotFillList botId={id} />
        </div>
      )}
      {panel === "logs" && (
        <div className="px-4 pb-3 pt-2 border-t border-border/60 bg-background/40">
          <p className="text-[11px] text-muted-foreground font-medium uppercase tracking-wider mb-2">Activity Log</p>
          <BotLogList botId={id} />
        </div>
      )}

      {/* Start / Stop — full-width footer */}
      <div className="mt-auto border-t border-border/40 px-4 py-3">
        {status.running ? (
          <Button onClick={handleStop} disabled={isBusy} variant="destructive" size="sm" className="w-full font-semibold">
            {stopBot.isPending ? <Loader2 className="w-3 h-3 mr-1.5 animate-spin" /> : <Square className="w-3 h-3 mr-1.5 fill-current" />}Stop
          </Button>
        ) : (
          <Button onClick={handleStart} disabled={isBusy} size="sm" className="w-full font-semibold bg-primary text-primary-foreground hover:bg-primary/90">
            {startBot.isPending ? <Loader2 className="w-3 h-3 mr-1.5 animate-spin" /> : <Play className="w-3 h-3 mr-1.5 fill-current" />}Start
          </Button>
        )}
      </div>
    </div>
  );
}

// --- v2 layout: list -----------------------------------------------------------

type RowPanel = "logs" | "fills" | null;

/**
 * Logo exchange dari /public/icons/exchanges/<exchange>.png.
 * Kalau file belum di-upload, fallback ke tag huruf berwarna.
 */
export function ExchangeIcon({ exchange, size = 20 }: { exchange: string; size?: number }) {
  const ex = EXCHANGE_TAG[exchange] ?? EXCHANGE_TAG["kraken"];
  const [failed, setFailed] = useState(false);
  const src = `${import.meta.env.BASE_URL}icons/exchanges/${exchange}.png`;

  if (failed) {
    return (
      <span
        className="rounded flex items-center justify-center text-[10px] font-bold text-white shrink-0"
        style={{ background: ex.color, width: size, height: size }}
      >
        {ex.tag}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={exchange}
      width={size}
      height={size}
      onError={() => setFailed(true)}
      className="rounded object-contain shrink-0"
      style={{ width: size, height: size }}
    />
  );
}

/** Symbol dasar dari pair: PEPECOIN_USDT → PEPECOIN, BTC-USDT → BTC, XXBTZUSD → XBT. */
function baseAssetOf(pair: string): string {
  let s = pair.replace(/(ZUSD|USDT|USD)$/i, "").replace(/[_-]$/, "");
  // Kraken: "XXBT" → "XBT", "XETH" → "ETH" (hanya kalau bentuknya X + 3 huruf)
  if (/^X[A-Z]{3}$/.test(s)) s = s.slice(1);
  return s.toUpperCase();
}

/** Quote asset dari pair (USDT/USD), untuk label kecil di samping symbol. */
function quoteAssetOf(pair: string): string {
  const m = pair.match(/(ZUSD|USDT|USD)$/i);
  return m ? m[1].toUpperCase().replace(/^Z/, "") : "";
}

function BotRow({ bot, onEdit }: { bot: BotInstance; onEdit: (bot: BotInstance) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const startBot = useStartBot();
  const stopBot = useStopBot();
  const deleteBot = useDeleteBot();
  const [panel, setPanel] = useState<RowPanel>(null);

  const { id, config, status } = bot;
  const isBusy = startBot.isPending || stopBot.isPending || deleteBot.isPending;
  const invalidate = () => queryClient.invalidateQueries({ queryKey: getListBotsQueryKey() });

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

  const symbol = baseAssetOf(id);
  const quote = quoteAssetOf(id);
  const cb = status.circuitBreakerTripped;
  const paused = isPausedAtMax(bot);
  const lastActivity = timeAgo(status.lastActionAt);
  const lastActionLine = status.lastAction ?? (lastActivity ? `Aktivitas ${lastActivity}` : "—");
  const lockedUsd = (() => {
    if (!status.running || status.currentOrderPrice == null) return null;
    const price = parseFloat(status.currentOrderPrice);
    const size = parseFloat(status.currentOrderVolume ?? config.orderSize);
    if (isNaN(price) || isNaN(size)) return null;
    return price * size;
  })();

  // Aksen baris: running = hijau, paused = amber, circuit breaker = merah
  const accent = cb
    ? "border-l-2 border-l-red-500/80 bg-red-500/[0.05]"
    : status.running && paused
      ? "border-l-2 border-l-amber-500/80 bg-amber-500/[0.04]"
      : status.running
        ? "border-l-2 border-l-emerald-500/80 bg-emerald-500/[0.05]"
        : "border-l-2 border-l-transparent";

  const iconBtn = "h-7 w-7 flex items-center justify-center rounded-md transition-colors";

  const actions = (
    <>
      {status.running ? (
        <button onClick={handleStop} disabled={isBusy} className={`${iconBtn} text-red-400 hover:bg-red-500/10`} title="Stop bot">
          {stopBot.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Square className="w-3.5 h-3.5 fill-current" />}
        </button>
      ) : (
        <button onClick={handleStart} disabled={isBusy} className={`${iconBtn} text-emerald-400 hover:bg-emerald-500/10`} title="Start bot">
          {startBot.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
        </button>
      )}
      <button onClick={() => setPanel((p) => (p === "fills" ? null : "fills"))} className={`${iconBtn} ${panel === "fills" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-secondary"}`} title="Fill history">
        <CheckCircle2 className="w-3.5 h-3.5" />
      </button>
      <button onClick={() => setPanel((p) => (p === "logs" ? null : "logs"))} className={`${iconBtn} ${panel === "logs" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-secondary"}`} title="Activity log">
        {panel === "logs" ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>
      <button onClick={() => onEdit(bot)} disabled={status.running || isBusy} className={`${iconBtn} text-muted-foreground hover:text-foreground hover:bg-secondary disabled:opacity-40 disabled:cursor-not-allowed`} title="Edit config">
        <Settings2 className="w-3.5 h-3.5" />
      </button>
      <button onClick={handleDelete} disabled={isBusy} className={`${iconBtn} text-muted-foreground hover:text-red-400 hover:bg-red-500/10 disabled:opacity-40`} title="Hapus bot">
        {deleteBot.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
      </button>
    </>
  );
  const orderCell = (
    <div className="font-mono text-xs min-w-0">
      <span className="text-foreground font-semibold">{fmtPrice(status.currentOrderPrice, status.priceDecimals)}</span>
      {status.currentOrderPrice && (
        <span className="text-muted-foreground"> × {status.currentOrderVolume ?? config.orderSize}</span>
      )}
      {lockedUsd != null && (
        <span className="block text-[11px] text-muted-foreground tabular-nums">≈ ${lockedUsd.toFixed(2)}</span>
      )}
    </div>
  );
  const bidCell = (
    <div className="font-mono text-xs min-w-0">
      <span className="text-emerald-400">{fmtPrice(status.topBidPrice, status.priceDecimals)}</span>
      <span className="block text-[11px] text-muted-foreground">max {config.strategy === "smart" ? (status.dynamicMaxPrice ? fmtPrice(status.dynamicMaxPrice, status.priceDecimals) : "dinamis…") : fmtPrice(config.maxBidPrice, status.priceDecimals)}</span>
    </div>
  );
  const volCell = (
    <div className="font-mono text-xs text-muted-foreground tabular-nums min-w-0">
      <span className="block text-[11px] uppercase tracking-wider sm:hidden">Vol 24h</span>
      <BotVolume exchange={config.exchange ?? "kraken"} pair={config.pair} compact />
    </div>
  );

  return (
    <div className={`border-b border-border/60 last:border-b-0 ${accent}`}>
      <div className={`px-4 py-2.5 hidden sm:grid ${LIST_GRID} sm:items-center sm:gap-4`}>
        {/* Desktop: satu baris penuh */}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ExchangeIcon exchange={config.exchange ?? "kraken"} size={32} />
            <button
              type="button"
              onClick={() => setPanel((p) => (p === "logs" ? null : "logs"))}
              className="flex items-center gap-1 min-w-0 text-left"
              title={`${id} — klik untuk buka/tutup activity log`}
            >
              <span className="font-mono font-bold text-sm truncate">{symbol}</span>
              {quote && <span className="text-[11px] text-muted-foreground font-mono shrink-0">/{quote}</span>}
            </button>
            <PairExternalLink exchange={config.exchange ?? "kraken"} pair={config.pair} />
          </div>
          <p className="text-[11px] text-muted-foreground truncate mt-0.5 pl-10">{lastActionLine}</p>
        </div>

        {/* Status + info terbeli (sejajar) */}
        <div className="flex items-center gap-x-3 gap-y-1 flex-wrap">
          <StatusDot bot={bot} />
          <BotSpentTotal botId={id} variant="inline" />
        </div>

        <div>{orderCell}</div>
        <div>{bidCell}</div>
        <div>{volCell}</div>
        <div className="flex items-center justify-end gap-0.5">{actions}</div>
      </div>

      {/* Mobile: baris atas = symbol kiri + aksi kanan; statistik di bawah */}
      <div className="sm:hidden px-4 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <ExchangeIcon exchange={config.exchange ?? "kraken"} size={26} />
            <button
              type="button"
              onClick={() => setPanel((p) => (p === "logs" ? null : "logs"))}
              className="flex items-center gap-1 min-w-0 text-left"
              title={`${id} — klik untuk buka/tutup activity log`}
            >
              <span className="font-mono font-bold text-sm truncate">{symbol}</span>
              {quote && <span className="text-[11px] text-muted-foreground font-mono shrink-0">/{quote}</span>}
            </button>
            <PairExternalLink exchange={config.exchange ?? "kraken"} pair={config.pair} />
          </div>
          <div className="flex items-center gap-0.5 shrink-0">{actions}</div>
        </div>
        <div className="mt-2 flex items-center gap-x-3 gap-y-1 flex-wrap">
          <StatusDot bot={bot} />
          <BotSpentTotal botId={id} variant="inline" />
        </div>
        <div className="mt-2 grid grid-cols-3 gap-3">
          {orderCell}
          {bidCell}
          {volCell}
          <p className="col-span-3 text-[11px] text-muted-foreground truncate">{lastActionLine}</p>
        </div>
      </div>

      {/* Panel expand: log / fill */}
      {panel && (
        <div className="px-4 pb-3 pt-1 bg-background/40 border-t border-border/40">
          <div className="pl-9 sm:pl-10">
            {panel === "logs" ? <BotLogList botId={id} /> : <BotFillList botId={id} />}
          </div>
        </div>
      )}
    </div>
  );
}

const LIST_GRID = "grid-cols-[minmax(0,2.4fr)_minmax(0,2.2fr)_minmax(0,1.8fr)_minmax(0,1.8fr)_minmax(0,1fr)_148px]";

function BotList({ bots, onEdit }: { bots: BotInstance[]; onEdit: (bot: BotInstance) => void }) {
  return (
    <div className="border border-border rounded-lg bg-card overflow-hidden">
      {/* Header kolom (desktop) */}
      <div className={`hidden sm:grid ${LIST_GRID} gap-4 px-4 py-2 border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground font-medium`}>
        <div>Symbol</div>
        <div>Status</div>
        <div>Order</div>
        <div>Top Bid / Max</div>
        <div>Vol 24h</div>
        <div className="text-right">Aksi</div>
      </div>
      {bots.map((bot) => (
        <BotRow key={bot.id} bot={bot} onEdit={onEdit} />
      ))}
    </div>
  );
}

const EXCHANGE_TAG: Record<string, { tag: string; color: string }> = {
  kraken: { tag: "K",  color: "#a78bfa" },
  xt:     { tag: "XT", color: "#38bdf8" },
  mexc:   { tag: "MX", color: "#2dd4bf" },
  aster:  { tag: "AS", color: "#fb923c" },
  gate:   { tag: "GT", color: "#60a5fa" },
  kucoin: { tag: "KC", color: "#4ade80" },
};

function StatusDot({ bot }: { bot: BotInstance }) {
  const { status } = bot;
  const cb = status.circuitBreakerTripped;
  const paused = isPausedAtMax(bot);
  const holding = isHoldingAtMax(bot);

  let label = "Stopped";
  let dot = "bg-zinc-500";
  let text = "text-muted-foreground";
  let pulse = false;

  if (cb) {
    label = `CB ${status.consecutiveErrors}×`;
    dot = "bg-red-500";
    text = "text-red-400";
  } else if (status.running && paused) {
    label = "Paused";
    dot = "bg-amber-500";
    text = "text-amber-400";
    pulse = true;
  } else if (status.running && holding) {
    label = "Hold max";
    dot = "bg-sky-500";
    text = "text-sky-400";
    pulse = true;
  } else if (status.running && isTopOfBookMode(bot) && status.topBidOwner === "bot") {
    label = "At top";
    dot = "bg-emerald-500";
    text = "text-emerald-400";
    pulse = true;
  } else if (status.running) {
    label = "Outbid";
    dot = "bg-amber-500";
    text = "text-amber-400";
    pulse = true;
  }

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot} ${pulse ? "animate-pulse" : ""}`} />
      <span className={`text-xs font-medium ${text}`}>{label}</span>
    </span>
  );
}

interface BalanceItem {
  key: string;
  label: string;
  color: string;
  total: number | null;
  available: number | null;
  frozen: number | null;
}

/** Baris saldo ringkas: satu chip per exchange (pengganti kartu saldo besar di v1). */
function BalanceStrip({ items }: { items: BalanceItem[] }) {
  const visible = items.filter((i) => i.total != null && i.total > 0);
  if (visible.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {visible.map((i) => (
        <div
          key={i.key}
          className="flex items-center gap-2 h-9 px-3 rounded-md border border-border bg-card text-xs"
          title={
            i.available != null
              ? `Tersedia: $${i.available.toFixed(2)}${i.frozen ? ` · Tertahan: $${i.frozen.toFixed(2)}` : ""}`
              : undefined
          }
        >
          <ExchangeIcon exchange={i.key} size={18} />
          <span className="font-bold tracking-wide" style={{ color: i.color }}>{i.label}</span>
          <span className="font-mono font-semibold tabular-nums">
            ${(i.total ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          {i.frozen != null && i.frozen > 0 && (
            <span className="font-mono tabular-nums text-amber-500/90">
              · {i.frozen.toFixed(2)} ditahan
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

// --- Main dashboard -----------------------------------------------------------

export default function Dashboard() {
  const { data: bots, isLoading } = useListBots({
    query: { refetchInterval: 2000, queryKey: getListBotsQueryKey() },
  });
  const { data: krakenBalances } = useGetAccountBalance({ query: { refetchInterval: 30000, queryKey: getGetAccountBalanceQueryKey() } });
  const { data: xtBalances } = useGetXtBalance({ query: { refetchInterval: 300000, retry: false, queryKey: getGetXtBalanceQueryKey() } });
  const { data: mexcBalances } = useGetMexcBalance({ query: { refetchInterval: 300000, retry: false, queryKey: getGetMexcBalanceQueryKey() } });
  const { data: asterBalances } = useGetAsterBalance({ query: { refetchInterval: 300000, retry: false, queryKey: getGetAsterBalanceQueryKey() } });
  const { data: gateBalances } = useGetGateBalance({ query: { refetchInterval: 300000, retry: false, queryKey: getGetGateBalanceQueryKey() } });
  const { data: kucoinBalances } = useGetKucoinBalance({ query: { refetchInterval: 300000, retry: false, queryKey: getGetKucoinBalanceQueryKey() } });
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { isEnabled } = useEnabledExchanges();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editBot, setEditBot] = useState<BotInstance | null>(null);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [emergencyBusy, setEmergencyBusy] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "running" | "stopped">("all");
  const [exchangeFilter, setExchangeFilter] = useState<"all" | "kraken" | "xt" | "mexc" | "aster" | "gate" | "kucoin">("all");

  const openAdd = () => { setEditBot(null); setDialogOpen(true); };
  const openEdit = (bot: BotInstance) => { setEditBot(bot); setDialogOpen(true); };
  const closeDialog = () => { setDialogOpen(false); setEditBot(null); };

  const handleEmergencyStop = async () => {
    setEmergencyBusy(true);
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}api/emergency-stop`, {
        method: "POST",
        headers: { Authorization: `Bearer ${getToken() ?? ""}` },
      });
      const data = await res.json() as { botsTopped: number; krakenCancelled: number; xtCancelled: number; mexcCancelled?: number; asterCancelled?: number; gateCancelled?: number; kucoinCancelled?: number; errors: string[] };
      queryClient.invalidateQueries({ queryKey: getListBotsQueryKey() });
      const parts: string[] = [];
      if (data.botsTopped > 0) parts.push(`${data.botsTopped} bot dihentikan`);
      if (data.krakenCancelled > 0) parts.push(`${data.krakenCancelled} order Kraken dibatalkan`);
      if (data.xtCancelled > 0) parts.push(`${data.xtCancelled} pair XT dibersihkan`);
      if (data.mexcCancelled && data.mexcCancelled > 0) parts.push(`${data.mexcCancelled} pair MEXC dibersihkan`);
      if (data.asterCancelled && data.asterCancelled > 0) parts.push(`${data.asterCancelled} pair Aster dibersihkan`);
      if (data.gateCancelled && data.gateCancelled > 0) parts.push(`${data.gateCancelled} pair Gate dibersihkan`);
      if (data.kucoinCancelled && data.kucoinCancelled > 0) parts.push(`${data.kucoinCancelled} pair KuCoin dibersihkan`);
      toast({
        title: "Emergency Stop selesai",
        description: parts.length > 0 ? parts.join(" · ") : "Tidak ada order aktif yang ditemukan",
      });
      if (data.errors.length > 0) {
        toast({ title: "Beberapa error terjadi", description: data.errors.join(", "), variant: "destructive" });
      }
    } catch {
      toast({ title: "Gagal menjalankan Emergency Stop", description: "Cek koneksi ke server", variant: "destructive" });
    } finally {
      setEmergencyBusy(false);
      setEmergencyOpen(false);
    }
  };

  const runningCount = bots?.filter((b) => b.status.running).length ?? 0;
  const pausedCount = bots?.filter(isPausedAtMax).length ?? 0;
  const cbCount = bots?.filter((b) => b.status.circuitBreakerTripped).length ?? 0;
  const atTopCount = bots?.filter((b) => b.status.running && isTopOfBookMode(b) && b.status.topBidOwner === "bot").length ?? 0;
  const holdMaxCount = bots?.filter((b) => b.status.running && isHoldingAtMax(b)).length ?? 0;
  // Bot mode pro / smart-tembok yang sedang running dengan order aktif —
  // posisinya mengikuti tembok, bukan bersaing jadi top bid.
  const wallCount = bots?.filter(
    (b) => b.status.running && b.status.currentOrderId !== null && (b.config.strategy === "pro" || isSmartWallMode(b))
  ).length ?? 0;
  const stoppedCount = (bots?.length ?? 0) - runningCount;

  // Total modal = saldo USD di semua exchange (ZUSD Kraken + USDT di exchange lain)
  const sumUsd = (list: Array<{ currency: string; available: string; frozen: string }> | undefined) =>
    list?.reduce((acc, a) => {
      if (a.currency.toUpperCase() !== "USDT") return acc;
      return acc + (parseFloat(a.available) || 0) + (parseFloat(a.frozen) || 0);
    }, 0) ?? 0;
  const krakenUsdTotal = krakenBalances?.reduce((acc, a) => {
    if (a.asset !== "ZUSD") return acc;
    return acc + (parseFloat(a.balance) || 0);
  }, 0) ?? 0;
  const totalCapital =
    krakenUsdTotal + sumUsd(xtBalances) + sumUsd(mexcBalances) + sumUsd(asterBalances) + sumUsd(gateBalances) + sumUsd(kucoinBalances);
  const hasCapital = totalCapital > 0;

  // Kolom kartu saldo mengikuti jumlah exchange yang punya saldo:
  // 4 exchange -> 4 sebaris, 6 -> 6 sebaris (tetap wrap di layar sempit).
  const balanceCount = [
    isEnabled("kraken") && krakenBalances && krakenBalances.length > 0,
    isEnabled("xt") && xtBalances && xtBalances.length > 0,
    isEnabled("mexc") && mexcBalances && mexcBalances.length > 0,
    isEnabled("aster") && asterBalances && asterBalances.length > 0,
    isEnabled("gate") && gateBalances && gateBalances.length > 0,
    isEnabled("kucoin") && kucoinBalances && kucoinBalances.length > 0,
  ].filter(Boolean).length;
  const balanceCols =
    balanceCount >= 5 ? "grid-cols-2 md:grid-cols-3 xl:grid-cols-6"
    : balanceCount === 4 ? "grid-cols-2 xl:grid-cols-4"
    : balanceCount === 3 ? "grid-cols-1 sm:grid-cols-3"
    : balanceCount === 2 ? "grid-cols-1 sm:grid-cols-2"
    : "grid-cols-1";
  const hasAnyBalance =
    krakenBalances?.length || xtBalances?.length || mexcBalances?.length ||
    asterBalances?.length || gateBalances?.length || kucoinBalances?.length;

  const visibleBots = (bots ?? []).filter((b) => {
    const exc = (b.config.exchange ?? "kraken") as "kraken" | "xt" | "mexc" | "aster" | "gate" | "kucoin";
    if (!isEnabled(exc)) return false;
    if (exchangeFilter !== "all" && exc !== exchangeFilter) return false;
    if (statusFilter === "running" && !b.status.running) return false;
    if (statusFilter === "stopped" && b.status.running) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!b.id.toLowerCase().includes(q) && !(b.config.pair ?? "").toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const hasFilter = search.trim() !== "" || statusFilter !== "all" || exchangeFilter !== "all";

  // Layout switch (setting di toolbar): "list" → list, default "cards".
  const { layout: botLayout, setLayout: setBotLayout } = useBotLayout();
  const useListLayout = botLayout === "list";

  // Urutan tampil sama untuk kedua layout: bot yang baru disentuh > running > lainnya.
  const sortedBots = (() => {
    const touchOrder = getTouchOrder();
    const statusScore = (bot: BotInstance) => {
      if (bot.status.circuitBreakerTripped) return 2;
      if (bot.status.running) return 0;
      return 1;
    };
    return visibleBots
      .map((bot, index) => ({ bot, index }))
      .sort((a, b) => {
        const ta = touchOrder[a.bot.id] ?? 0;
        const tb = touchOrder[b.bot.id] ?? 0;
        if (ta !== tb) return tb - ta;
        const sa = statusScore(a.bot);
        const sb = statusScore(b.bot);
        if (sa !== sb) return sa - sb;
        return b.index - a.index;
      })
      .map(({ bot }) => bot);
  })();

  // Data untuk BalanceStrip (v2): saldo USD per exchange.
  const balanceItems: BalanceItem[] = [
    {
      key: "kraken", label: "Kraken", color: EXCHANGE_TAG["kraken"].color,
      total: krakenUsdTotal || null,
      available: krakenBalances?.find((a) => a.asset === "ZUSD")?.free != null ? parseFloat(krakenBalances.find((a) => a.asset === "ZUSD")!.free!) : null,
      frozen: krakenBalances?.find((a) => a.asset === "ZUSD")?.used != null ? parseFloat(krakenBalances.find((a) => a.asset === "ZUSD")!.used!) : null,
    },
    { key: "xt", label: "XT", color: EXCHANGE_TAG["xt"].color,
      total: sumUsd(xtBalances) || null,
      available: xtBalances?.find((a) => a.currency.toUpperCase() === "USDT") ? parseFloat(xtBalances.find((a) => a.currency.toUpperCase() === "USDT")!.available) : null,
      frozen: xtBalances?.find((a) => a.currency.toUpperCase() === "USDT") ? parseFloat(xtBalances.find((a) => a.currency.toUpperCase() === "USDT")!.frozen) : null },
    { key: "mexc", label: "MEXC", color: EXCHANGE_TAG["mexc"].color,
      total: sumUsd(mexcBalances) || null,
      available: mexcBalances?.find((a) => a.currency.toUpperCase() === "USDT") ? parseFloat(mexcBalances.find((a) => a.currency.toUpperCase() === "USDT")!.available) : null,
      frozen: mexcBalances?.find((a) => a.currency.toUpperCase() === "USDT") ? parseFloat(mexcBalances.find((a) => a.currency.toUpperCase() === "USDT")!.frozen) : null },
    { key: "aster", label: "Aster", color: EXCHANGE_TAG["aster"].color,
      total: sumUsd(asterBalances) || null,
      available: asterBalances?.find((a) => a.currency.toUpperCase() === "USDT") ? parseFloat(asterBalances.find((a) => a.currency.toUpperCase() === "USDT")!.available) : null,
      frozen: asterBalances?.find((a) => a.currency.toUpperCase() === "USDT") ? parseFloat(asterBalances.find((a) => a.currency.toUpperCase() === "USDT")!.frozen) : null },
    { key: "gate", label: "Gate", color: EXCHANGE_TAG["gate"].color,
      total: sumUsd(gateBalances) || null,
      available: gateBalances?.find((a) => a.currency.toUpperCase() === "USDT") ? parseFloat(gateBalances.find((a) => a.currency.toUpperCase() === "USDT")!.available) : null,
      frozen: gateBalances?.find((a) => a.currency.toUpperCase() === "USDT") ? parseFloat(gateBalances.find((a) => a.currency.toUpperCase() === "USDT")!.frozen) : null },
    { key: "kucoin", label: "KuCoin", color: EXCHANGE_TAG["kucoin"].color,
      total: sumUsd(kucoinBalances) || null,
      available: kucoinBalances?.find((a) => a.currency.toUpperCase() === "USDT") ? parseFloat(kucoinBalances.find((a) => a.currency.toUpperCase() === "USDT")!.available) : null,
      frozen: kucoinBalances?.find((a) => a.currency.toUpperCase() === "USDT") ? parseFloat(kucoinBalances.find((a) => a.currency.toUpperCase() === "USDT")!.frozen) : null },
  ].filter((i) => isEnabled(i.key as ExchangeId));

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <Button
            variant="outline"
            onClick={() => setEmergencyOpen(true)}
            disabled={emergencyBusy}
            className="border-red-700 text-red-400 hover:bg-red-950/50 hover:text-red-300 shrink-0"
          >
            <OctagonX className="w-4 h-4 mr-1.5" />
            Stop Semua
          </Button>
          <Button onClick={openAdd} className="bg-primary text-primary-foreground hover:bg-primary/90 font-bold shrink-0">
            <Plus className="w-4 h-4 mr-1.5" /> Add Bot
          </Button>
        </div>
      </div>

      {/* Baris status: angka bot per keadaan, kiri ke kanan */}
      {(bots?.length ?? 0) > 0 && (
        <div className="flex items-center gap-x-5 gap-y-2 flex-wrap rounded-lg border border-border bg-card/60 px-4 py-2.5 text-sm">
          <span className="flex items-baseline gap-1.5">
            <span className="font-mono font-bold tabular-nums">{bots!.length}</span>
            <span className="text-muted-foreground text-xs">Total bot</span>
          </span>
          <span className="w-px h-4 bg-border/70 hidden sm:block" />
          <span className="flex items-baseline gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 self-center" />
            <span className="font-mono font-bold tabular-nums text-emerald-400">{runningCount}</span>
            <span className="text-muted-foreground text-xs">Running</span>
          </span>
          <span className="flex items-baseline gap-1.5">
            <span className="font-mono font-bold tabular-nums text-emerald-300">{atTopCount}</span>
            <span className="text-muted-foreground text-xs">At Top</span>
          </span>
          {wallCount > 0 && (
            <span className="flex items-baseline gap-1.5">
              <span className="font-mono font-bold tabular-nums text-violet-400">{wallCount}</span>
              <span className="text-muted-foreground text-xs">Tembok</span>
            </span>
          )}
          {holdMaxCount > 0 && (
            <span className="flex items-baseline gap-1.5">
              <span className="font-mono font-bold tabular-nums text-sky-400">{holdMaxCount}</span>
              <span className="text-muted-foreground text-xs">Hold max</span>
            </span>
          )}
          {pausedCount > 0 && (
            <span className="flex items-baseline gap-1.5">
              <span className="font-mono font-bold tabular-nums text-amber-400">{pausedCount}</span>
              <span className="text-muted-foreground text-xs">Paused</span>
            </span>
          )}
          {cbCount > 0 && (
            <span className="flex items-baseline gap-1.5">
              <span className="font-mono font-bold tabular-nums text-red-400">{cbCount}</span>
              <span className="text-muted-foreground text-xs">Circuit breaker</span>
            </span>
          )}
          <span className="flex items-baseline gap-1.5">
            <span className="font-mono font-bold tabular-nums text-muted-foreground">{stoppedCount}</span>
            <span className="text-muted-foreground text-xs">Stopped</span>
          </span>
          {hasCapital && (
            <>
              <span className="w-px h-4 bg-border/70 hidden sm:block" />
              <span className="flex items-baseline gap-1.5 sm:ml-auto">
                <span className="text-muted-foreground text-xs">Total modal</span>
                <span className="font-mono font-bold tabular-nums">
                  ${totalCapital.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </span>
            </>
          )}
        </div>
      )}

      {/* Toolbar: search + status (dengan jumlah) + pilihan exchange */}
      {(bots?.length ?? 0) > 0 && (
        <div className="flex flex-wrap items-center gap-2 p-2 rounded-lg border border-border bg-card/60">
          {/* Search */}
          <div className="relative flex-1 min-w-[160px] max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              placeholder="Cari bot atau pair…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-8 pl-8 pr-7 rounded-md border border-border bg-background text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            />
            {search && (
              <button onClick={() => setSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Status filter — segmented, dengan jumlah */}
          <div className="flex items-center rounded-md border border-border overflow-hidden">
            {([
              ["all", "Semua", bots?.length ?? 0],
              ["running", "Running", runningCount],
              ["stopped", "Stopped", (bots?.length ?? 0) - runningCount],
            ] as const).map(([v, label, count]) => (
              <button
                key={v}
                onClick={() => setStatusFilter(v)}
                className={`h-8 px-3 text-xs font-medium transition-colors border-r border-border last:border-r-0 ${
                  statusFilter === v
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                }`}
              >
                {label}
                <span className={`ml-1.5 tabular-nums ${statusFilter === v ? "opacity-80" : "opacity-60"}`}>{count}</span>
              </button>
            ))}
          </div>

          {/* Exchange filter — dropdown (6 exchange terlalu panjang jadi tombol) */}
          <select
            value={exchangeFilter}
            onChange={(e) => setExchangeFilter(e.target.value as typeof exchangeFilter)}
            className="h-8 px-2 pr-7 rounded-md border border-border bg-background text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
            title="Filter exchange"
          >
            <option value="all">Semua exchange</option>
            <option value="kraken">Kraken</option>
            <option value="xt">XT.com</option>
            <option value="mexc">MEXC</option>
            <option value="aster">AsterDex</option>
            <option value="gate">Gate.io</option>
            <option value="kucoin">KuCoin</option>
          </select>

          {/* Reset */}
          {hasFilter && (
            <button
              onClick={() => { setSearch(""); setStatusFilter("all"); setExchangeFilter("all"); }}
              className="h-8 px-2 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-secondary flex items-center gap-1"
            >
              <X className="w-3 h-3" /> Reset
            </button>
          )}

          {/* Setting tampilan daftar bot: kartu (ori) / kartu v2 (tabel) / list */}
          <div className="ml-auto flex items-center rounded-md border border-border overflow-hidden" title="Tampilan daftar bot">
            {([
              ["cards", "Kartu", LayoutGrid],
              ["cards-v2", "Kartu v2", Table2],
              ["list", "List", ListIcon],
            ] as const).map(([v, label, Icon]) => (
              <button
                key={v}
                onClick={() => setBotLayout(v)}
                className={`h-8 px-2.5 text-xs font-medium flex items-center gap-1.5 transition-colors border-r border-border last:border-r-0 ${
                  botLayout === v
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden md:inline">{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Balance — v2: strip ringkas; v1: kartu kolaps per exchange */}
      {useListLayout && <BalanceStrip items={balanceItems} />}
      {!useListLayout && hasAnyBalance ? (
        <div className={`grid gap-3 ${balanceCols}`}>

          {/* -- Kraken -- */}
          {isEnabled("kraken") && krakenBalances && krakenBalances.length > 0 && (() => {
            const usd   = krakenBalances.find((a) => a.asset === "ZUSD");
            const free  = usd?.free  != null ? parseFloat(usd.free)    : null;
            const used  = usd?.used  != null ? parseFloat(usd.used)    : null;
            const total = usd ? parseFloat(usd.balance) : null;
            const freePct = (total && total > 0 && free != null) ? (free / total) * 100 : 100;
            return (
              <div
                className={`rounded-xl overflow-hidden border transition-colors ${
                  exchangeFilter === "kraken"
                    ? "border-emerald-500/60 bg-emerald-500/[0.07]"
                    : "border-border bg-card"
                }`}
              >
                <div className="h-1" style={{ background: exchangeFilter === "kraken" ? "#34d399" : "#7c3aed" }} />
                <button
                  type="button"
                  onClick={() => setExchangeFilter((f) => (f === "kraken" ? "all" : "kraken"))}
                  title={exchangeFilter === "kraken" ? "Klik untuk hapus filter" : "Tampilkan hanya bot Kraken"}
                  className="w-full text-left p-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ExchangeIcon exchange="kraken" size={22} />
                      <span className="text-xs font-semibold">Kraken</span>
                    </div>
                    {exchangeFilter === "kraken"
                      ? <X className="w-3.5 h-3.5 text-emerald-400" />
                      : <Filter className="w-3.5 h-3.5 text-muted-foreground/70" />}
                  </div>
                  {total != null && (
                    <>
                      <p className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${exchangeFilter === "kraken" ? "text-emerald-400" : ""}`}>
                        ${total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        bebas <span className="text-emerald-500 font-mono">{free != null ? `$${free.toFixed(2)}` : "—"}</span>
                        {used != null && used > 0 && <> · <span className="text-amber-500 font-mono">${used.toFixed(2)}</span> tertahan</>}
                      </p>
                      <div className="mt-2">
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${freePct}%` }} />
                        </div>
                      </div>
                      <div className="mt-2"><ExchangeBotBadges exchange="kraken" bots={bots} /></div>
                    </>
                  )}
                </button>
              </div>
            );
          })()}

          {/* -- XT.com -- */}
          {isEnabled("xt") && xtBalances && xtBalances.length > 0 && (() => {
            const usdt    = xtBalances.find((a) => a.currency.toUpperCase() === "USDT");
            const avail   = usdt ? parseFloat(usdt.available) : null;
            const frozen  = usdt ? parseFloat(usdt.frozen)    : null;
            const total   = avail != null && frozen != null ? avail + frozen : null;
            const freePct = (total && total > 0 && avail != null) ? (avail / total) * 100 : 100;
            return (
              <div
                className={`rounded-xl overflow-hidden border transition-colors ${
                  exchangeFilter === "xt"
                    ? "border-emerald-500/60 bg-emerald-500/[0.07]"
                    : "border-border bg-card"
                }`}
              >
                <div className="h-1" style={{ background: exchangeFilter === "xt" ? "#34d399" : "#0ea5e9" }} />
                <button
                  type="button"
                  onClick={() => setExchangeFilter((f) => (f === "xt" ? "all" : "xt"))}
                  title={exchangeFilter === "xt" ? "Klik untuk hapus filter" : "Tampilkan hanya bot XT.com"}
                  className="w-full text-left p-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ExchangeIcon exchange="xt" size={22} />
                      <span className="text-xs font-semibold">XT.com</span>
                    </div>
                    {exchangeFilter === "xt"
                      ? <X className="w-3.5 h-3.5 text-emerald-400" />
                      : <Filter className="w-3.5 h-3.5 text-muted-foreground/70" />}
                  </div>
                  {total != null && (
                    <>
                      <p className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${exchangeFilter === "xt" ? "text-emerald-400" : ""}`}>
                        ${total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        bebas <span className="text-emerald-500 font-mono">{avail != null ? `$${avail.toFixed(2)}` : "—"}</span>
                        {frozen != null && frozen > 0 && <> · <span className="text-amber-500 font-mono">${frozen.toFixed(2)}</span> tertahan</>}
                      </p>
                      <div className="mt-2">
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${freePct}%` }} />
                        </div>
                      </div>
                      <div className="mt-2"><ExchangeBotBadges exchange="xt" bots={bots} /></div>
                    </>
                  )}
                </button>
              </div>
            );
          })()}

          {/* -- MEXC -- */}
          {isEnabled("mexc") && mexcBalances && mexcBalances.length > 0 && (() => {
            const usdt    = mexcBalances.find((a) => a.currency.toUpperCase() === "USDT");
            const avail   = usdt ? parseFloat(usdt.available) : null;
            const frozen  = usdt ? parseFloat(usdt.frozen)    : null;
            const total   = avail != null && frozen != null ? avail + frozen : null;
            const freePct = (total && total > 0 && avail != null) ? (avail / total) * 100 : 100;
            return (
              <div
                className={`rounded-xl overflow-hidden border transition-colors ${
                  exchangeFilter === "mexc"
                    ? "border-emerald-500/60 bg-emerald-500/[0.07]"
                    : "border-border bg-card"
                }`}
              >
                <div className="h-1" style={{ background: exchangeFilter === "mexc" ? "#34d399" : "#0f766e" }} />
                <button
                  type="button"
                  onClick={() => setExchangeFilter((f) => (f === "mexc" ? "all" : "mexc"))}
                  title={exchangeFilter === "mexc" ? "Klik untuk hapus filter" : "Tampilkan hanya bot MEXC"}
                  className="w-full text-left p-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ExchangeIcon exchange="mexc" size={22} />
                      <span className="text-xs font-semibold">MEXC</span>
                    </div>
                    {exchangeFilter === "mexc"
                      ? <X className="w-3.5 h-3.5 text-emerald-400" />
                      : <Filter className="w-3.5 h-3.5 text-muted-foreground/70" />}
                  </div>
                  {total != null && (
                    <>
                      <p className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${exchangeFilter === "mexc" ? "text-emerald-400" : ""}`}>
                        ${total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        bebas <span className="text-emerald-500 font-mono">{avail != null ? `$${avail.toFixed(2)}` : "—"}</span>
                        {frozen != null && frozen > 0 && <> · <span className="text-amber-500 font-mono">${frozen.toFixed(2)}</span> tertahan</>}
                      </p>
                      <div className="mt-2">
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${freePct}%` }} />
                        </div>
                      </div>
                      <div className="mt-2"><ExchangeBotBadges exchange="mexc" bots={bots} /></div>
                    </>
                  )}
                </button>
              </div>
            );
          })()}

          {/* Aster */}
          {isEnabled("aster") && asterBalances && asterBalances.length > 0 && (() => {
            const usdt    = asterBalances.find((a) => a.currency.toUpperCase() === "USDT");
            const avail   = usdt ? parseFloat(usdt.available) : null;
            const frozen  = usdt ? parseFloat(usdt.frozen)    : null;
            const total   = avail != null && frozen != null ? avail + frozen : null;
            const freePct = (total && total > 0 && avail != null) ? (avail / total) * 100 : 100;
            return (
              <div
                className={`rounded-xl overflow-hidden border transition-colors ${
                  exchangeFilter === "aster"
                    ? "border-emerald-500/60 bg-emerald-500/[0.07]"
                    : "border-border bg-card"
                }`}
              >
                <div className="h-1" style={{ background: exchangeFilter === "aster" ? "#34d399" : "#7c2d12" }} />
                <button
                  type="button"
                  onClick={() => setExchangeFilter((f) => (f === "aster" ? "all" : "aster"))}
                  title={exchangeFilter === "aster" ? "Klik untuk hapus filter" : "Tampilkan hanya bot Aster"}
                  className="w-full text-left p-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ExchangeIcon exchange="aster" size={22} />
                      <span className="text-xs font-semibold">Aster</span>
                    </div>
                    {exchangeFilter === "aster"
                      ? <X className="w-3.5 h-3.5 text-emerald-400" />
                      : <Filter className="w-3.5 h-3.5 text-muted-foreground/70" />}
                  </div>
                  {total != null && (
                    <>
                      <p className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${exchangeFilter === "aster" ? "text-emerald-400" : ""}`}>
                        ${total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        bebas <span className="text-emerald-500 font-mono">{avail != null ? `$${avail.toFixed(2)}` : "—"}</span>
                        {frozen != null && frozen > 0 && <> · <span className="text-amber-500 font-mono">${frozen.toFixed(2)}</span> tertahan</>}
                      </p>
                      <div className="mt-2">
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${freePct}%` }} />
                        </div>
                      </div>
                      <div className="mt-2"><ExchangeBotBadges exchange="aster" bots={bots} /></div>
                    </>
                  )}
                </button>
              </div>
            );
          })()}

          {/* Gate.io */}
          {isEnabled("gate") && gateBalances && gateBalances.length > 0 && (() => {
            const usdt    = gateBalances.find((a) => a.currency.toUpperCase() === "USDT");
            const avail   = usdt ? parseFloat(usdt.available) : null;
            const frozen  = usdt ? parseFloat(usdt.frozen)    : null;
            const total   = avail != null && frozen != null ? avail + frozen : null;
            const freePct = (total && total > 0 && avail != null) ? (avail / total) * 100 : 100;
            return (
              <div
                className={`rounded-xl overflow-hidden border transition-colors ${
                  exchangeFilter === "gate"
                    ? "border-emerald-500/60 bg-emerald-500/[0.07]"
                    : "border-border bg-card"
                }`}
              >
                <div className="h-1" style={{ background: exchangeFilter === "gate" ? "#34d399" : "#1554b8" }} />
                <button
                  type="button"
                  onClick={() => setExchangeFilter((f) => (f === "gate" ? "all" : "gate"))}
                  title={exchangeFilter === "gate" ? "Klik untuk hapus filter" : "Tampilkan hanya bot Gate.io"}
                  className="w-full text-left p-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ExchangeIcon exchange="gate" size={22} />
                      <span className="text-xs font-semibold">Gate.io</span>
                    </div>
                    {exchangeFilter === "gate"
                      ? <X className="w-3.5 h-3.5 text-emerald-400" />
                      : <Filter className="w-3.5 h-3.5 text-muted-foreground/70" />}
                  </div>
                  {total != null && (
                    <>
                      <p className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${exchangeFilter === "gate" ? "text-emerald-400" : ""}`}>
                        ${total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        bebas <span className="text-emerald-500 font-mono">{avail != null ? `$${avail.toFixed(2)}` : "—"}</span>
                        {frozen != null && frozen > 0 && <> · <span className="text-amber-500 font-mono">${frozen.toFixed(2)}</span> tertahan</>}
                      </p>
                      <div className="mt-2">
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${freePct}%` }} />
                        </div>
                      </div>
                      <div className="mt-2"><ExchangeBotBadges exchange="gate" bots={bots} /></div>
                    </>
                  )}
                </button>
              </div>
            );
          })()}

          {/* KuCoin */}
          {isEnabled("kucoin") && kucoinBalances && kucoinBalances.length > 0 && (() => {
            const usdt    = kucoinBalances.find((a) => a.currency.toUpperCase() === "USDT");
            const avail   = usdt ? parseFloat(usdt.available) : null;
            const frozen  = usdt ? parseFloat(usdt.frozen)    : null;
            const total   = avail != null && frozen != null ? avail + frozen : null;
            const freePct = (total && total > 0 && avail != null) ? (avail / total) * 100 : 100;
            return (
              <div
                className={`rounded-xl overflow-hidden border transition-colors ${
                  exchangeFilter === "kucoin"
                    ? "border-emerald-500/60 bg-emerald-500/[0.07]"
                    : "border-border bg-card"
                }`}
              >
                <div className="h-1" style={{ background: exchangeFilter === "kucoin" ? "#34d399" : "#1b8a5a" }} />
                <button
                  type="button"
                  onClick={() => setExchangeFilter((f) => (f === "kucoin" ? "all" : "kucoin"))}
                  title={exchangeFilter === "kucoin" ? "Klik untuk hapus filter" : "Tampilkan hanya bot KuCoin"}
                  className="w-full text-left p-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ExchangeIcon exchange="kucoin" size={22} />
                      <span className="text-xs font-semibold">KuCoin</span>
                    </div>
                    {exchangeFilter === "kucoin"
                      ? <X className="w-3.5 h-3.5 text-emerald-400" />
                      : <Filter className="w-3.5 h-3.5 text-muted-foreground/70" />}
                  </div>
                  {total != null && (
                    <>
                      <p className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${exchangeFilter === "kucoin" ? "text-emerald-400" : ""}`}>
                        ${total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        bebas <span className="text-emerald-500 font-mono">{avail != null ? `$${avail.toFixed(2)}` : "—"}</span>
                        {frozen != null && frozen > 0 && <> · <span className="text-amber-500 font-mono">${frozen.toFixed(2)}</span> tertahan</>}
                      </p>
                      <div className="mt-2">
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${freePct}%` }} />
                        </div>
                      </div>
                      <div className="mt-2"><ExchangeBotBadges exchange="kucoin" bots={bots} /></div>
                    </>
                  )}
                </button>
              </div>
            );
          })()}

        </div>
      ) : null}

      {/* Bot list */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-56 w-full rounded-xl" />)}</div>
      ) : !bots?.length ? (
        <div className="flex flex-col items-center justify-center py-24 text-center space-y-4 border border-dashed border-border rounded-xl">
          <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
            <TrendingUp className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h3 className="font-semibold text-lg">Belum ada bot</h3>
            <p className="text-muted-foreground text-sm mt-1 max-w-xs">Buat bot pertama untuk mulai top-of-book bidding di Kraken.</p>
          </div>
          <Button onClick={openAdd}><Plus className="w-4 h-4 mr-2" /> Add Bot</Button>
        </div>
      ) : visibleBots.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center space-y-3 border border-dashed border-border rounded-xl">
          <Search className="w-8 h-8 text-muted-foreground/40" />
          <div>
            <h3 className="font-semibold">Tidak ada bot yang cocok</h3>
            <p className="text-muted-foreground text-sm mt-1">Coba ubah filter atau kata kunci pencarian.</p>
          </div>
          <button
            onClick={() => { setSearch(""); setStatusFilter("all"); setExchangeFilter("all"); }}
            className="text-sm text-primary hover:underline"
          >
            Reset filter
          </button>
        </div>
      ) : useListLayout ? (
        <BotList bots={sortedBots} onEdit={openEdit} />
      ) : botLayout === "cards-v2" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 items-stretch">
          {sortedBots.map((bot) => <BotCardV2 key={bot.id} bot={bot} onEdit={openEdit} />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {sortedBots.map((bot) => <BotCard key={bot.id} bot={bot} onEdit={openEdit} />)}
        </div>
      )}

      <ErrorBoundary label="modal bot">
        <BotDialog open={dialogOpen} onClose={closeDialog} editBot={editBot} />
      </ErrorBoundary>

      <AlertDialog open={emergencyOpen} onOpenChange={setEmergencyOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-400">
              <OctagonX className="w-5 h-5" /> Emergency Stop
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>Ini akan melakukan <span className="font-semibold text-foreground">dua hal sekaligus</span>:</p>
                <div className="pl-3 border-l-2 border-border space-y-1">
                  <p>• Menghentikan semua bot yang sedang berjalan</p>
                  <p>• Membatalkan semua order beli terbuka di semua exchange (Kraken, XT, MEXC, Aster, Gate &amp; KuCoin)</p>
                </div>
                <p className="text-amber-400 font-medium">Bot tidak dihapus — kamu bisa start ulang kapan saja.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={emergencyBusy}>Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); handleEmergencyStop(); }}
              disabled={emergencyBusy}
              className="bg-red-700 hover:bg-red-600 text-white"
            >
              {emergencyBusy ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Memproses…</> : <><OctagonX className="w-4 h-4 mr-2" /> Ya, Stop Semua</>}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

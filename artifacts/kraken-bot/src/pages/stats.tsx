import { useMemo, useState } from "react";
import {
  useGetFillsStats,
  getGetFillsStatsQueryKey,
} from "@workspace/api-client-react";
import type { FillsStatsItem } from "@workspace/api-client-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { BarChart3 } from "lucide-react";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";

const EXCHANGE_LABEL: Record<string, string> = {
  kraken: "KRAKEN", xt: "XT.COM", mexc: "MEXC", aster: "ASTER", gate: "GATE.IO", kucoin: "KUCOIN",
};

const usd = (v: number) =>
  v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const compactUsd = (v: number) => {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(1)}K`;
  return `$${v.toFixed(2)}`;
};

/** Warna stabil per kategori (dipakai konsisten di chart & tabel). */
const PALETTE = [
  "#2dd4bf", "#60a5fa", "#a78bfa", "#fb923c", "#f472b6", "#facc15",
  "#4ade80", "#38bdf8", "#e879f9", "#fb7185",
];
const colorFor = (key: string) => {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
};

function StatsBarChart({
  title,
  data,
  metric,
  height = 260,
}: {
  title: string;
  data: FillsStatsItem[];
  metric: "usd" | "fills";
  height?: number;
}) {
  const rows = data.map((d) => ({
    label: d.label,
    value: metric === "usd" ? d.totalUsd : d.totalFills,
    fills: d.totalFills,
    usd: d.totalUsd,
    key: d.key,
  }));
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="text-sm font-semibold">{title}</p>
      <ChartContainer
        config={{ value: { label: metric === "usd" ? "USD" : "Fill", color: "#2dd4bf" } }}
        className="mt-2 w-full"
        style={{ height }}
      >
        <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} tick={{ fontSize: 11 }} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={48}
            tick={{ fontSize: 11 }}
            tickFormatter={(v) => (metric === "usd" ? compactUsd(Number(v)) : String(v))}
          />
          <ChartTooltip
            cursor={{ fill: "hsl(var(--muted) / 0.5)" }}
            content={
              <ChartTooltipContent
                formatter={(value, _name, item) => {
                  const p = item?.payload as { usd?: number; fills?: number; key: string } | undefined;
                  return (
                    <div className="text-xs">
                      <p className="font-mono font-semibold">${usd(p?.usd ?? Number(value))}</p>
                      <p className="text-muted-foreground">{p?.fills ?? 0} fill</p>
                    </div>
                  );
                }}
              />
            }
          />
          <Bar dataKey="value" radius={[4, 4, 0, 0]} fill="#2dd4bf" />
        </BarChart>
      </ChartContainer>
    </div>
  );
}

function StatsBreakdown({
  title,
  data,
  metric,
}: {
  title: string;
  data: FillsStatsItem[];
  metric: "usd" | "fills";
}) {
  const max = Math.max(1, ...data.map((d) => (metric === "usd" ? d.totalUsd : d.totalFills)));
  const total = data.reduce((a, d) => a + (metric === "usd" ? d.totalUsd : d.totalFills), 0);

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-muted-foreground">{data.length} item</p>
      </div>
      <div className="mt-3 space-y-2.5">
        {data.map((d) => {
          const val = metric === "usd" ? d.totalUsd : d.totalFills;
          const pct = total > 0 ? (val / total) * 100 : 0;
          return (
            <div key={d.key} className="text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-medium truncate" style={{ color: colorFor(d.key) }}>
                  {d.label}
                </span>
                <span className="font-mono tabular-nums text-muted-foreground shrink-0">
                  {metric === "usd" ? `$${usd(d.totalUsd)}` : `${d.totalFills} fill`}
                  <span className="ml-1.5 text-muted-foreground/60">{pct.toFixed(1)}%</span>
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${(val / max) * 100}%`, background: colorFor(d.key) }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}


export default function Stats() {
  const [rangeDays, setRangeDays] = useState(30);
  const [metric, setMetric] = useState<"usd" | "fills">("usd");

  const { data, isLoading } = useGetFillsStats(
    { days: rangeDays },
    { query: { refetchInterval: 60000, retry: false, queryKey: getGetFillsStatsQueryKey({ days: rangeDays }) } }
  );

  const todayKey = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);
  const today = data?.daily.find((d) => d.key === todayKey);

  const seg = (active: boolean) =>
    `h-8 px-3 text-xs font-medium transition-colors border-r border-border last:border-r-0 ${
      active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-secondary"
    }`;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-primary" /> Statistik
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">Ringkasan fill dari history bot yang tersimpan</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center rounded-md border border-border overflow-hidden" title="Rentang deret harian">
            {([7, 30, 90] as const).map((d) => (
              <button key={d} onClick={() => setRangeDays(d)} className={seg(rangeDays === d)}>
                {d} hari
              </button>
            ))}
          </div>
          <div className="flex items-center rounded-md border border-border overflow-hidden" title="Metrik">
            <button onClick={() => setMetric("usd")} className={seg(metric === "usd")}>USD</button>
            <button onClick={() => setMetric("fills")} className={seg(metric === "fills")}>Fill</button>
          </div>
        </div>
      </div>

      {isLoading || !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}
        </div>
      ) : data.totalFills === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center space-y-4 border border-dashed border-border rounded-xl">
          <BarChart3 className="w-10 h-10 text-muted-foreground/40" />
          <div>
            <h3 className="font-semibold text-lg">Belum ada fill</h3>
            <p className="text-muted-foreground text-sm mt-1 max-w-xs">Statistik muncul setelah bot berhasil mengisi order.</p>
          </div>
        </div>
      ) : (
        <>
          {/* Kartu ringkasan */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Hari Ini</p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-400">
                ${usd(today?.totalUsd ?? 0)}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">{today?.totalFills ?? 0} fill</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
                {rangeDays} Hari Terakhir
              </p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums">
                ${usd(data.daily.reduce((a, d) => a + d.totalUsd, 0))}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {data.daily.reduce((a, d) => a + d.totalFills, 0)} fill
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">Total Semua Waktu</p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums">${usd(data.totalUsd)}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">{data.totalFills} fill</p>
            </div>
          </div>

          {/* Chart harian */}
          <StatsBarChart title={`Fill per Hari — ${rangeDays} hari terakhir`} data={data.daily} metric={metric} />

          {/* Rincian exchange & pair */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <StatsBreakdown
              title="Per Exchange"
              data={data.byExchange.map((d) => ({ ...d, label: EXCHANGE_LABEL[d.key] ?? d.label }))}
              metric={metric}
            />
            <StatsBreakdown title="Per Pair" data={data.byPair.slice(0, 12)} metric={metric} />
          </div>
        </>
      )}
    </div>
  );
}

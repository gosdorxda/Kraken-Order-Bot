import { useState, useEffect } from "react";

const THEME_KEY = "krkn-theme";
const FONT_KEY  = "krkn-font";

export type Theme = "dark" | "light";

export interface FontOption {
  label: string;
  value: string;
}

export const FONT_OPTIONS: FontOption[] = [
  { label: "Inter (Default)", value: "'Inter', sans-serif" },
  { label: "Space Mono",      value: "'Space Mono', monospace" },
  { label: "System UI",       value: "system-ui, sans-serif" },
];

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(
    () => (localStorage.getItem(THEME_KEY) as Theme | null) ?? "dark"
  );

  useEffect(() => {
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const toggleTheme = () => setThemeState((t) => (t === "dark" ? "light" : "dark"));
  return { theme, toggleTheme };
}

export function useFont() {
  const [font, setFontState] = useState<string>(
    () => localStorage.getItem(FONT_KEY) ?? FONT_OPTIONS[0]!.value
  );

  useEffect(() => {
    document.documentElement.style.setProperty("--app-font-sans", font);
    document.documentElement.style.setProperty("--app-font-mono", font);
    document.documentElement.style.fontFamily = font;
    localStorage.setItem(FONT_KEY, font);
  }, [font]);

  return { font, setFont: setFontState, options: FONT_OPTIONS };
}

// ─── Exchange visibility ──────────────────────────────────────────────────────

const DISABLED_EXCHANGES_KEY = "krkn-disabled-exchanges";

export type ExchangeId = "kraken" | "xt" | "mexc" | "aster" | "gate" | "kucoin";

export function useEnabledExchanges() {
  const [disabled, setDisabled] = useState<Set<ExchangeId>>(() => {
    try {
      const stored = localStorage.getItem(DISABLED_EXCHANGES_KEY);
      if (!stored) return new Set<ExchangeId>();
      return new Set<ExchangeId>(JSON.parse(stored) as ExchangeId[]);
    } catch {
      return new Set<ExchangeId>();
    }
  });

  const toggle = (exchange: ExchangeId) => {
    setDisabled((prev) => {
      const next = new Set(prev);
      if (next.has(exchange)) next.delete(exchange);
      else next.add(exchange);
      localStorage.setItem(DISABLED_EXCHANGES_KEY, JSON.stringify([...next]));
      return next;
    });
  };

  const isEnabled = (exchange: ExchangeId) => !disabled.has(exchange);

  return { isEnabled, toggle };
}

// ─── Tampilan daftar bot: kartu (ori) atau list ───────────────────────────────

const BOT_LAYOUT_KEY = "krkn-bot-layout";

/** Layout yang tersedia di UI. Layout lama ("cards", "list") dinonaktifkan
 *  tapi kodenya tetap ada — set ENABLE_LEGACY_LAYOUTS = true untuk mengembalikan. */
const ENABLE_LEGACY_LAYOUTS = false;

export type BotLayout = "cards" | "list" | "cards-v2";

export function useBotLayout() {
  const [layout, setLayoutState] = useState<BotLayout>(() => {
    try {
      const stored = localStorage.getItem(BOT_LAYOUT_KEY);
      // Layout lama dinonaktifkan → paksa ke cards-v2 (kecuali diaktifkan lagi).
      if (!ENABLE_LEGACY_LAYOUTS && (stored === "list" || stored === "cards")) {
        return "cards-v2";
      }
      if (stored === "list") return "list";
      if (stored === "cards-v2") return "cards-v2";
      return "cards";
    } catch {
      return "cards";
    }
  });

  const setLayout = (next: BotLayout) => {
    setLayoutState(next);
    try {
      localStorage.setItem(BOT_LAYOUT_KEY, next);
    } catch {
      // ignore
    }
  };

  return { layout, setLayout };
}

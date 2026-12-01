"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

/** Premium deep accents. `light` is used in light mode, `dark` (a lifted tone) in dark mode. */
export const ACCENTS = {
  teal: { label: "Deep Teal", light: "#115e59", dark: "#2dd4bf" },
  navy: { label: "Navy", light: "#1e3a8a", dark: "#93c5fd" },
  indigo: { label: "Indigo", light: "#3730a3", dark: "#a5b4fc" },
  aubergine: { label: "Aubergine", light: "#581c87", dark: "#d8b4fe" },
  burgundy: { label: "Burgundy", light: "#881337", dark: "#fda4af" },
  rust: { label: "Rust", light: "#9a3412", dark: "#fdba74" },
  bronze: { label: "Bronze", light: "#854d0e", dark: "#fcd34d" },
  espresso: { label: "Espresso", light: "#5b3a24", dark: "#d6b28c" },
  graphite: { label: "Graphite", light: "#1f2937", dark: "#cbd5e1" },
} as const;
export type AccentKey = keyof typeof ACCENTS;
/** A preset key, or a custom "#rrggbb". */
export type Accent = AccentKey | `#${string}`;

export const HEX_RE = /^#[0-9a-f]{6}$/i;
const isAccent = (a: string | null): a is Accent => !!a && (a in ACCENTS || HEX_RE.test(a));

/** Accent colour for the current mode. Custom colours are lifted toward white in dark mode. */
export function accentHex(a: Accent, dark: boolean) {
  if (a in ACCENTS) { const c = ACCENTS[a as AccentKey]; return dark ? c.dark : c.light; }
  return dark ? `color-mix(in srgb, ${a} 55%, #ffffff)` : a;
}

/** True for a custom colour light enough that white text on it would be hard to read. */
function isLightHex(a: Accent) {
  if (!HEX_RE.test(a)) return false;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6;
}

interface ThemeCtx { dark: boolean; toggle: () => void; setDark: (d: boolean) => void; accent: Accent; setAccent: (a: Accent) => void }
const Ctx = createContext<ThemeCtx>({ dark: false, toggle: () => {}, setDark: () => {}, accent: "teal", setAccent: () => {} });

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} };

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [dark, setDarkState] = useState(false);
  const [accent, setAccentState] = useState<Accent>("teal");

  useEffect(() => {
    setDarkState(read("ma-theme") === "dark"); // light by default, like Compass
    const a = read("ma-accent");
    if (isAccent(a)) setAccentState(a);
  }, []);

  // Apply mode + accent as CSS variables on <html>; every component reads var(--accent…).
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", dark);
    const base = accentHex(accent, dark);
    root.style.setProperty("--accent", base);
    root.style.setProperty("--accent-hover", dark ? `color-mix(in srgb, ${base} 80%, #ffffff)` : `color-mix(in srgb, ${base} 82%, #000000)`);
    root.style.setProperty("--accent-soft", dark ? `color-mix(in srgb, ${base} 18%, #0b1220)` : `color-mix(in srgb, ${base} 10%, #ffffff)`);
    root.style.setProperty("--accent-fg", dark || isLightHex(accent) ? "#0b1220" : "#ffffff");
  }, [dark, accent]);

  const setDark = useCallback((d: boolean) => { setDarkState(d); write("ma-theme", d ? "dark" : "light"); }, []);
  const toggle = useCallback(() => setDarkState((d) => { write("ma-theme", d ? "light" : "dark"); return !d; }), []);
  const setAccent = useCallback((a: Accent) => { if (!isAccent(a)) return; setAccentState(a); write("ma-accent", a); }, []);

  return <Ctx.Provider value={{ dark, toggle, setDark, accent, setAccent }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);

import type { CSSProperties } from "react";

/**
 * Per-connection colour, chosen by the admin. Deep, muted tones; the sidebar row gets a soft tint
 * of the same hue (works in light and dark mode via color-mix against the theme background).
 * Keys are stored in the database, so existing keys are kept and mapped to the new palette.
 */
export const CONNECTION_COLORS: Record<string, { label: string; hex: string | null }> = {
  none: { label: "No colour", hex: null },
  green: { label: "Emerald", hex: "#047857" },
  teal: { label: "Teal", hex: "#0f766e" },
  blue: { label: "Ocean", hex: "#0369a1" },
  indigo: { label: "Indigo", hex: "#4338ca" },
  purple: { label: "Plum", hex: "#7e22ce" },
  pink: { label: "Rose", hex: "#be123c" },
  orange: { label: "Copper", hex: "#c2410c" },
  yellow: { label: "Gold", hex: "#a16207" },
  red: { label: "Crimson", hex: "#b91c1c" },
  graphite: { label: "Graphite", hex: "#334155" },
};

export function colorOf(key: string | undefined) {
  const c = CONNECTION_COLORS[key ?? "none"] ?? CONNECTION_COLORS.none;
  const rowStyle: CSSProperties | undefined = c.hex
    ? { backgroundColor: `color-mix(in srgb, ${c.hex} 13%, var(--sidebar))`, boxShadow: `inset 3px 0 0 ${c.hex}` }
    : undefined;
  return { ...c, rowStyle };
}

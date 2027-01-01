// Whole numbers for every amount the player reads (pure, no React). The game
// keeps calculating with the exact values; only the texts are rounded.

// below this absolute value a number is floating point noise and counts as 0
const NOISE = 1e-9;

// how an amount is rounded: to the nearest whole number (half away from zero),
// down (stocks, never more than there is) or up (missing, never "0 missing")
export type Rounding = "round" | "floor" | "ceil";

// the text of a whole number with the thousands separator of the locale
function whole(value: number, locale?: string): string {
  return new Intl.NumberFormat(locale).format(value);
}

function roundAbs(value: number, rounding: Rounding): number {
  switch (rounding) {
    case "floor":
      return Math.floor(value + NOISE);
    case "ceil":
      return Math.ceil(value - NOISE);
    case "round":
      return Math.floor(value + 0.5 + NOISE);
  }
}

// An amount as a whole number: "0" for 0 and noise, "<1" for a positive value
// that rounds to 0. Negative values are shown by their absolute value rounded
// the same way with a minus sign.
export function formatAmount(
  value: number,
  rounding: Rounding = "round",
  locale?: string,
): string {
  const abs = Math.abs(value);
  if (abs < NOISE) return "0";
  const rounded = roundAbs(abs, rounding);
  const text = rounded === 0 ? "<1" : whole(rounded, locale);
  return value < 0 ? `−${text}` : text;
}

// A signed value: sign and the nearest whole number, "+<1" or "−<1" if that is
// 0, "0" for 0 and noise (or `zero` where a text is wanted, e.g. "±0").
export function formatSigned(
  value: number,
  locale?: string,
  zero = "0",
): string {
  if (Math.abs(value) < NOISE) return zero;
  const text = formatAmount(Math.abs(value), "round", locale);
  return `${value < 0 ? "−" : "+"}${text}`;
}

// the count parameter of a plural for an amount: the rounded amount, at least 1
// for a positive one ("<1"), so that the singular is used for it as well
export function getAmountCount(
  value: number,
  rounding: Rounding = "round",
): number {
  const abs = Math.abs(value);
  if (abs < NOISE) return 0;
  return Math.max(1, roundAbs(abs, rounding));
}

// Energy as kWh (1 energy = 1,000 kWh), e.g. 0.335 -> "335 kWh"
export function formatKwh(
  energy: number,
  locale?: string,
  rounding: Rounding = "round",
): string {
  return `${formatAmount(energy * 1000, rounding, locale)} kWh`;
}

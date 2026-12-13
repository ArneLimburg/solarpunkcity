import type { TFunction } from "i18next";
import { formatShortDate } from "../../engine/calendar";
import { AGE_BAND_YEARS, type HistoryPoint } from "../../stats/statistics";

// Math of the statistics charts (pure, no React): scales, paths, bar lengths
// and tooltip texts.

// the number of weeks of the short history view
export const RECENT_WEEKS = 52;

// the drawing area of a line chart (SVG user units)
export const CHART_BOX = {
  width: 600,
  height: 160,
  left: 40,
  right: 12,
  top: 10,
  bottom: 24,
};

export type ChartPoint = {
  week: number;
  value: number;
  x: number;
  y: number;
};

export type Translate = TFunction;

// the points that a view shows: the latest 52 weeks or the whole history
export function visibleHistory(
  history: HistoryPoint[],
  all: boolean,
): HistoryPoint[] {
  return all ? history : history.slice(-RECENT_WEEKS);
}

// maps a value of [d0, d1] linearly to [r0, r1]; an empty domain maps to the
// middle of the range
export function linearScale(
  d0: number,
  d1: number,
  r0: number,
  r1: number,
): (value: number) => number {
  if (d0 === d1) {
    return () => (r0 + r1) / 2;
  }
  return (value) => r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);
}

// the next "round" number (1, 2, 5 times a power of ten) that is at least the
// value; at least 1
export function niceMax(value: number): number {
  if (value <= 1) {
    return 1;
  }
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((s) => s * magnitude >= value)!;
  return step * magnitude;
}

// the points of a series on the week axis; the value axis runs from 0 to yMax
export function chartPoints(
  history: HistoryPoint[],
  select: (point: HistoryPoint) => number,
  yMax: number,
  box = CHART_BOX,
): ChartPoint[] {
  const first = history[0]?.week ?? 0;
  const last = history[history.length - 1]?.week ?? 0;
  const scaleX = linearScale(first, last, box.left, box.width - box.right);
  const scaleY = linearScale(0, yMax, box.height - box.bottom, box.top);
  return history.map((point) => {
    const value = select(point);
    return { week: point.week, value, x: scaleX(point.week), y: scaleY(value) };
  });
}

// the SVG path of a line through the points; empty without points
export function linePath(points: ChartPoint[]): string {
  return points
    .map(
      ({ x, y }, i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`,
    )
    .join(" ");
}

// the length of each bar: the largest count gets maxLength
export function barLengths(counts: number[], maxLength: number): number[] {
  const max = Math.max(0, ...counts);
  return counts.map((count) => (max === 0 ? 0 : (count / max) * maxLength));
}

// e.g. "0–4" for band 0
export function ageRange(band: number): string {
  const from = band * AGE_BAND_YEARS;
  return `${from}–${from + AGE_BAND_YEARS - 1}`;
}

export function historyTooltip(
  t: Translate,
  kind: "population" | "satisfaction",
  point: { week: number; value: number },
): string {
  return t(`statistics.tooltip.${kind}`, {
    date: formatShortDate(point.week),
    value: Math.round(point.value),
  });
}

export function ageTooltip(t: Translate, band: number, count: number): string {
  return t("statistics.tooltip.age", { range: ageRange(band), count });
}

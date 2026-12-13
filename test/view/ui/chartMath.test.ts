import type { TFunction } from "i18next";
import { expect, test } from "vitest";
import {
  CHART_BOX,
  RECENT_WEEKS,
  ageRange,
  ageTooltip,
  barLengths,
  chartPoints,
  historyTooltip,
  linePath,
  linearScale,
  niceMax,
  visibleHistory,
} from "../../../src/view/ui/chartMath";
import type { HistoryPoint } from "../../../src/stats/statistics";

const point = (week: number, population = week): HistoryPoint => ({
  week,
  population,
  satisfaction: 50,
});
const t = ((key: string, options?: object) =>
  `${key} ${JSON.stringify(options ?? {})}`) as unknown as TFunction;

test("the short view keeps the latest 52 weeks, all keeps everything", () => {
  const history = Array.from({ length: 100 }, (_, i) => point(i));
  expect(visibleHistory(history, false)).toHaveLength(RECENT_WEEKS);
  expect(visibleHistory(history, false)[0].week).toBe(48);
  expect(visibleHistory(history, true)).toBe(history);
});

test("a linear scale maps the domain to the range", () => {
  const scale = linearScale(0, 10, 100, 0);
  expect(scale(0)).toBe(100);
  expect(scale(10)).toBe(0);
  expect(scale(5)).toBe(50);
  expect(linearScale(3, 3, 0, 10)(3)).toBe(5);
});

test("niceMax rounds up to 1, 2, 5 or 10 times a power of ten", () => {
  expect(niceMax(0)).toBe(1);
  expect(niceMax(1)).toBe(1);
  expect(niceMax(3)).toBe(5);
  expect(niceMax(12)).toBe(20);
  expect(niceMax(21)).toBe(50);
  expect(niceMax(51)).toBe(100);
  expect(niceMax(100)).toBe(100);
});

test("chart points span the week axis and the value axis", () => {
  const points = chartPoints(
    [point(0, 0), point(10, 20)],
    (p) => p.population,
    20,
  );
  expect(points[0]).toEqual({
    week: 0,
    value: 0,
    x: CHART_BOX.left,
    y: CHART_BOX.height - CHART_BOX.bottom,
  });
  expect(points[1].x).toBe(CHART_BOX.width - CHART_BOX.right);
  expect(points[1].y).toBe(CHART_BOX.top);
  expect(chartPoints([], (p) => p.population, 1)).toEqual([]);
});

test("a single point sits in the middle of the week axis", () => {
  const [only] = chartPoints([point(7)], (p) => p.population, 10);
  expect(only.x).toBe((CHART_BOX.left + CHART_BOX.width - CHART_BOX.right) / 2);
});

test("the line path starts with M and continues with L", () => {
  expect(linePath([])).toBe("");
  expect(
    linePath([
      { week: 0, value: 0, x: 1, y: 2 },
      { week: 1, value: 1, x: 3.25, y: 4 },
    ]),
  ).toBe("M1.0 2.0 L3.3 4.0");
});

test("the largest count gets the full bar length", () => {
  expect(barLengths([2, 4, 1], 100)).toEqual([50, 100, 25]);
  expect(barLengths([0, 0], 100)).toEqual([0, 0]);
  expect(barLengths([], 100)).toEqual([]);
});

test("age ranges and tooltip texts", () => {
  expect(ageRange(0)).toBe("0–4");
  expect(ageRange(3)).toBe("15–19");
  expect(ageTooltip(t, 1, 7)).toBe(
    'statistics.tooltip.age {"range":"5–9","count":7}',
  );
  expect(historyTooltip(t, "population", { week: 0, value: 12.4 })).toBe(
    'statistics.tooltip.population {"date":"1 Jan 2030","value":12}',
  );
});

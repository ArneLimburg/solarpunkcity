import { expect, test } from "vitest";
import { weekToMonth } from "../../src/engine/calendar";
import {
  DROUGHT_FACTOR,
  FROST_FACTOR,
  getHarvestWeatherFactor,
  getWeather,
  isDrought,
  isFrost,
} from "../../src/engine/weather";

const raining = (seed: number, week: number) =>
  getWeather(seed, week).type === "Rainy";
const storm = (seed: number, week: number) =>
  getWeather(seed, week).type === "Storm";

// the first (seed, week) of 40 seeds and 600 weeks with the condition
function find(matches: (seed: number, week: number) => boolean) {
  for (let seed = 1; seed <= 40; seed++) {
    for (let week = 4; week < 600; week++) {
      if (matches(seed, week)) return { seed, week };
    }
  }
  throw new Error("no matching week");
}

const dry = (seed: number, week: number, weeks: number) =>
  Array.from({ length: weeks }, (_, k) => week - k).every(
    (w) => !raining(seed, w),
  );

test("4 weeks without Rainy in July give 0.7", () => {
  const { seed, week } = find((s, w) => weekToMonth(w) === 6 && dry(s, w, 4));
  expect(DROUGHT_FACTOR).toBe(0.7);
  expect(isDrought(seed, week)).toBe(true);
  expect(getHarvestWeatherFactor(seed, week)).toBe(0.7);
});

test("3 weeks without Rainy are no drought", () => {
  const { seed, week } = find(
    (s, w) => weekToMonth(w) === 6 && dry(s, w, 3) && raining(s, w - 3),
  );
  expect(getHarvestWeatherFactor(seed, week)).toBe(1);
});

test("a Rainy week ends the drought", () => {
  const { seed, week } = find(
    (s, w) => weekToMonth(w) === 6 && dry(s, w - 1, 4) && raining(s, w),
  );
  expect(isDrought(seed, week - 1)).toBe(true);
  expect(getHarvestWeatherFactor(seed, week)).toBe(1);
});

test("the same dry weeks in October give 1", () => {
  const { seed, week } = find((s, w) => weekToMonth(w) === 9 && dry(s, w, 4));
  expect(getHarvestWeatherFactor(seed, week)).toBe(1);
});

test("a Storm in April gives frost in that week and the next only", () => {
  const { seed, week } = find(
    (s, w) =>
      weekToMonth(w) === 3 &&
      storm(s, w) &&
      !storm(s, w - 1) &&
      !storm(s, w + 1),
  );
  expect(FROST_FACTOR).toBe(0.8);
  expect(getHarvestWeatherFactor(seed, week - 1)).toBe(1);
  expect(getHarvestWeatherFactor(seed, week)).toBe(0.8);
  expect(getHarvestWeatherFactor(seed, week + 1)).toBe(0.8);
  expect(getHarvestWeatherFactor(seed, week + 2)).toBe(1);
});

test("a Storm in June does not cause frost", () => {
  const { seed, week } = find(
    (s, w) => weekToMonth(w) === 5 && storm(s, w) && weekToMonth(w - 1) === 5,
  );
  expect(isFrost(seed, week)).toBe(false);
  expect(isFrost(seed, week + 1)).toBe(false);
});

test("fog counts neither as rain nor as storm", () => {
  const { seed, week } = find((s, w) => getWeather(s, w).type === "Fog");
  expect(isDrought(seed, week)).toBe(false);
  expect(isFrost(seed, week)).toBe(false);
  expect(getHarvestWeatherFactor(seed, week)).toBe(1);
});

test("a Storm in the last week of May gives frost in the first of June", () => {
  const { seed, week } = find(
    (s, w) => weekToMonth(w) === 4 && weekToMonth(w + 1) === 5 && storm(s, w),
  );
  expect(isFrost(seed, week + 1)).toBe(true);
});

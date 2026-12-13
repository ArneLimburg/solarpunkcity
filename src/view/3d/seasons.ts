import { weekToMonth } from "../../engine/calendar";
import { FOREST_FLOOR_RGB, type Rgb } from "./groundColors";

// the season group (0-3) of a tile: a fixed, scattered quarter of the board
export function getSeasonGroup(q: number, r: number): number {
  // murmur3 finalizer over both coordinates
  let hash = Math.imul(q, 0x9e3779b1) ^ Math.imul(r + 0x7f4a7c15, 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) % 4;
}

// the month (0 = January) a tile shows in a week: its group lags by one week per group
export function getTileSeasonMonth(week: number, q: number, r: number): number {
  return weekToMonth(week - getSeasonGroup(q, r));
}

export const CONIFER_RGB: Rgb = [0.1, 0.4, 0.2];
export const DECIDUOUS_RGB: Rgb = [0.45, 0.75, 0.3];
const SNOWY_CONIFER_RGB: Rgb = [0.75, 0.85, 0.8];
const EARLY_SPRING_FLOOR_RGB: Rgb = [0.28, 0.38, 0.18];
const AUTUMN_FLOOR_RGB: Rgb = [0.35, 0.3, 0.15];
// the snow texture is already white, so it is not tinted
const SNOW_FLOOR_RGB: Rgb = [1, 1, 1];

export type ForestSeasonLook = {
  // null: the deciduous crowns are bare (invisible)
  deciduous: Rgb | null;
  conifer: Rgb;
  floor: Rgb;
  // whether the forest floor shows the snow texture
  snow: boolean;
};

const DECIDUOUS_BY_MONTH: (Rgb | null)[] = [
  null, // Jan
  null, // Feb
  null, // Mar
  [0.6, 0.85, 0.4], // Apr
  DECIDUOUS_RGB, // May
  DECIDUOUS_RGB, // Jun
  DECIDUOUS_RGB, // Jul
  DECIDUOUS_RGB, // Aug
  [0.7, 0.72, 0.25], // Sep
  [0.85, 0.5, 0.15], // Oct
  [0.55, 0.35, 0.15], // Nov
  null, // Dec
];

// the look of the forest in a month (0 = January)
export function getForestSeasonLook(month: number): ForestSeasonLook {
  const snow = month === 11 || month <= 1;
  const floor = snow
    ? SNOW_FLOOR_RGB
    : month === 2
      ? EARLY_SPRING_FLOOR_RGB
      : month >= 9
        ? AUTUMN_FLOOR_RGB
        : FOREST_FLOOR_RGB;
  return {
    deciduous: DECIDUOUS_BY_MONTH[month],
    conifer: snow ? SNOWY_CONIFER_RGB : CONIFER_RGB,
    floor,
    snow,
  };
}

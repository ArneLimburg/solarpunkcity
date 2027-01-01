import { weekToMonth } from "./calendar";

export type WeatherType =
  | "Sunny"
  | "Cloudy"
  | "Rainy"
  | "Windy"
  | "Fog"
  | "Storm";

export const WEATHER_TYPES: WeatherType[] = [
  "Sunny",
  "Cloudy",
  "Rainy",
  "Windy",
  "Fog",
  "Storm",
];

// factors of a weather type for solar fields and wind turbines
export const TYPE_FACTORS: Record<WeatherType, { sun: number; wind: number }> =
  {
    Sunny: { sun: 1.3, wind: 0.7 },
    Cloudy: { sun: 0.7, wind: 1.0 },
    Rainy: { sun: 0.4, wind: 1.1 },
    Windy: { sun: 0.9, wind: 1.6 },
    Fog: { sun: 0.1, wind: 0 },
    Storm: { sun: 0.3, wind: 0 },
  };

// probabilities of the types (in the order of WEATHER_TYPES) per season;
// fog (10 %) only in November to February, the other types share the rest in
// their usual proportions
const WINTER_FOG = [0.135, 0.315, 0.18, 0.18, 0.1, 0.09];
const SPRING = [0.3, 0.3, 0.2, 0.15, 0, 0.05];
const SUMMER = [0.5, 0.2, 0.15, 0.1, 0, 0.05];
const AUTUMN = [0.2, 0.3, 0.25, 0.17, 0, 0.08];
const AUTUMN_FOG = [0.18, 0.27, 0.225, 0.153, 0.1, 0.072];
// by month, January first
const MONTH_PROBABILITIES = [
  WINTER_FOG,
  WINTER_FOG,
  SPRING,
  SPRING,
  SPRING,
  SUMMER,
  SUMMER,
  SUMMER,
  AUTUMN,
  AUTUMN,
  AUTUMN_FOG,
  WINTER_FOG,
];

// seasonal curves by month, January first, scaled so that their mean is 1
function normalize(values: number[]): number[] {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return values.map((value) => value / mean);
}

export const SEASONAL_SUN = normalize([
  0.35, 0.6, 0.95, 1.35, 1.55, 1.6, 1.6, 1.4, 1.05, 0.7, 0.4, 0.35,
]);
export const SEASONAL_WIND = normalize([
  1.35, 1.3, 1.2, 1.0, 0.85, 0.75, 0.7, 0.7, 0.85, 1.05, 1.2, 1.35,
]);

// probability of each weather type in a month (0 = January)
export function getProbabilities(month: number): Record<WeatherType, number> {
  const entries = WEATHER_TYPES.map(
    (type, index) => [type, MONTH_PROBABILITIES[month][index]] as const,
  );
  return Object.fromEntries(entries) as Record<WeatherType, number>;
}

// probability-weighted mean of the type factor in a month
export function expectedTypeFactor(
  month: number,
  kind: "sun" | "wind",
): number {
  return WEATHER_TYPES.reduce(
    (sum, type, index) =>
      sum + MONTH_PROBABILITIES[month][index] * TYPE_FACTORS[type][kind],
    0,
  );
}

// the effective factor of a type in a month; its expectation over the types
// of that month is the seasonal curve, the mean of which over a year is 1
export function effectiveFactor(
  month: number,
  type: WeatherType,
  kind: "sun" | "wind",
): number {
  const seasonal = kind === "sun" ? SEASONAL_SUN : SEASONAL_WIND;
  return (
    (seasonal[month] * TYPE_FACTORS[type][kind]) /
    expectedTypeFactor(month, kind)
  );
}

export const DROUGHT_FACTOR = 0.7;
export const FROST_FACTOR = 0.8;
// weeks without rain (this one included) that make a drought in summer
const DROUGHT_WEEKS = 4;
// weeks a storm in spring keeps the frost (the storm week included)
const FROST_WEEKS = 2;

// months are counted from 0 = January
function isSummer(month: number): boolean {
  return month >= 5 && month <= 7;
}

function isSpring(month: number): boolean {
  return month === 3 || month === 4;
}

// a summer week with no rain in it and in the 3 weeks before
export function isDrought(seed: number, week: number): boolean {
  if (!isSummer(weekToMonth(week))) return false;
  for (let k = 0; k < DROUGHT_WEEKS; k++) {
    if (getWeather(seed, week - k).type === "Rainy") return false;
  }
  return true;
}

// a storm in April or May in this week or the week before
export function isFrost(seed: number, week: number): boolean {
  for (let k = 0; k < FROST_WEEKS; k++) {
    if (
      isSpring(weekToMonth(week - k)) &&
      getWeather(seed, week - k).type === "Storm"
    ) {
      return true;
    }
  }
  return false;
}

// factor of the harvest of a week: the product of the active effects;
// `droughtFactor` is the factor of a farm in a drought (softened by its panels)
export function getHarvestWeatherFactor(
  seed: number,
  week: number,
  droughtFactor: number = DROUGHT_FACTOR,
): number {
  return (
    (isDrought(seed, week) ? droughtFactor : 1) *
    (isFrost(seed, week) ? FROST_FACTOR : 1)
  );
}

export type Weather = {
  type: WeatherType;
  sun: number; // effective factor for solar fields
  wind: number; // effective factor for wind turbines
};

// the weather of a week: a pure function of the game seed and the week
export function getWeather(seed: number, week: number): Weather {
  // murmur3 finalizer: a well mixed number in [0, 1) from seed and week
  let hash = seed ^ Math.imul(week + 1, 0x9e3779b1);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  hash ^= hash >>> 16;
  const roll = (hash >>> 0) / 2 ** 32;
  const month = weekToMonth(week);
  const probabilities = MONTH_PROBABILITIES[month];
  let cumulative = 0;
  // the last type takes what rounding leaves over
  const type = WEATHER_TYPES.find((_, index) => {
    cumulative += probabilities[index];
    return roll < cumulative || index === WEATHER_TYPES.length - 1;
  })!;
  return {
    type,
    sun: effectiveFactor(month, type, "sun"),
    wind: effectiveFactor(month, type, "wind"),
  };
}

import type { TFunction } from "i18next";
import type { GameState, Workforce } from "./game";
import { stockResources } from "./resourceIcons";
import type { Resources } from "./resources";
import type { WeatherType } from "./weather";

export function formatPopulation(state: GameState): string {
  return `${Math.floor(state.population)} / ${Math.floor(state.housing)}`;
}

export function formatFood(state: GameState, t: TFunction): string {
  const sign = state.foodBalance < 0 ? "−" : "+";
  return t("status.foodBalance", {
    stock: Math.floor(state.resources.food),
    capacity: Math.floor(state.capacity.food),
    balance: `${sign}${Math.floor(Math.abs(state.foodBalance))}`,
  });
}

export function formatWood(state: GameState): string {
  return `${Math.floor(state.resources.wood)} / ${Math.floor(
    state.capacity.wood,
  )}`;
}

export function formatPlanks(state: GameState): string {
  return `${Math.floor(state.resources.planks)} / ${Math.floor(
    state.capacity.planks,
  )}`;
}

export function formatEnergy(state: GameState): string {
  return `${Math.floor(state.energyUsed)} / ${Math.floor(state.energyProduced)}`;
}

export function formatWorkersButton(state: GameState, t: TFunction): string {
  return t("status.workersFree", { free: Math.floor(state.resources.labor) });
}

export function formatFreeRow(state: GameState, workforce: Workforce): string {
  if (state.freeLaborShare === null) {
    return `${workforce.free} (–)`;
  }
  return `${workforce.free} (${Math.floor(state.freeLaborShare)} %)`;
}

export function formatPercent(value: number): string {
  return `${Math.floor(value)} %`;
}

// Material Symbols icon of each weather type
export const WEATHER_ICONS: Record<WeatherType, string> = {
  Sunny: "sunny",
  Cloudy: "cloud",
  Rainy: "rainy",
  Windy: "air",
  Storm: "thunderstorm",
};

// a weather factor in whole percent, e.g. 1.25 -> "125 %"
export function formatFactor(factor: number): string {
  return `${Math.round(factor * 100)} %`;
}

export function formatSatisfactionDetail(
  state: GameState,
  t: TFunction,
): string {
  return t("status.satisfactionDetail", {
    ecology: formatPercent(state.ecology),
    work: formatPercent(state.laborFactor),
  });
}

export function formatConstructionSites(
  state: GameState,
  t: TFunction,
): string {
  return state.sitesWaitingForWood > 0
    ? t("status.sitesWaiting", {
        sites: state.constructionSites,
        waiting: state.sitesWaitingForWood,
      })
    : `${state.constructionSites}`;
}

// stocks of the More dropdown: everything but wood and planks (which have
// their own entries in the top HUD) that is above 0
export function getFurtherStocks(
  resources: Resources,
): (typeof stockResources)[number][] {
  return stockResources.filter(
    (name) => name !== "wood" && name !== "planks" && resources[name] > 0,
  );
}

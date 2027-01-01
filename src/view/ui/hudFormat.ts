import type { TFunction } from "i18next";
import type { GameState, Workforce } from "../../game/game";
import { stockResources } from "./resourceIcons";
import { emptyResources, type Resources } from "../../engine/resources";
import type { NextDelivery, TransportTotals } from "../../engine/orders";
import type { WeatherType } from "../../engine/weather";
import { formatAmount, formatSigned, getAmountCount } from "./numberFormat";

// free labor share in percent below which the workers button is an error
const LABOR_FREE_MIN = 10;

export function formatPopulation(state: GameState): string {
  return `${Math.floor(state.population)} / ${Math.floor(state.housing)}`;
}

export function formatFood(state: GameState): string {
  return `${Math.floor(state.resources.food)} / ${Math.floor(
    state.capacity.food,
  )}`;
}

// a weekly balance with sign and whole number, e.g. "+4 / wk", "−<1 / wk"
export function formatBalance(
  balance: number,
  t: TFunction,
  locale: string,
): string {
  const value = formatSigned(balance, locale, "+0");
  return t("status.perWeek", { value });
}

// the change of a stock since the previous week, e.g. "▲ 2"; undefined until
// two weeks are completed
export function formatChange(
  current: number,
  previous: number | undefined,
): string | undefined {
  if (previous === undefined) {
    return undefined;
  }
  const change = Math.floor(current) - Math.floor(previous);
  if (change === 0) {
    return "±0";
  }
  return `${change > 0 ? "▲" : "▼"} ${Math.abs(change)}`;
}

export type HudWarning = "noWoodStorage" | "withoutEnergy" | "negativeFood";

// the problems that the HUD marks with a warning icon
export function getWarnings(state: GameState): HudWarning[] {
  const warnings: HudWarning[] = [];
  if (state.capacity.wood === 0) warnings.push("noWoodStorage");
  if (state.buildingsWithoutEnergy > 0) warnings.push("withoutEnergy");
  if (state.foodBalance < 0) warnings.push("negativeFood");
  return warnings;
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

// stock / capacity of a capped resource, e.g. "12 / 100"
export function formatStock(
  state: GameState,
  name:
    | "stone"
    | "concrete"
    | "rubble"
    | "scrap"
    | "ore"
    | "hydrogen"
    | "steel",
): string {
  return `${Math.floor(state.resources[name])} / ${Math.floor(
    state.capacity[name],
  )}`;
}

// whole units of a figure of the last week's report; 0 without a report
export function wholeUnits(value: number | undefined): number {
  return Math.floor(value ?? 0);
}

export function formatWater(state: GameState): string {
  return `${Math.floor(state.waterUsed)} / ${Math.floor(state.waterProduced)}`;
}

export function formatEnergy(state: GameState): string {
  return `${Math.floor(state.energyUsed)} / ${Math.floor(state.energyProduced)}`;
}

// the energy in the storages as stored / capacity
export function formatStoredEnergy(state: GameState): string {
  return `${Math.floor(state.energyStored)} / ${Math.floor(state.energyCapacity)}`;
}

// the workers button is an error when less than 10 % of the labor was free
export function isLaborShort(state: GameState): boolean {
  return state.freeLaborShare !== null && state.freeLaborShare < LABOR_FREE_MIN;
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
  Fog: "foggy",
  Storm: "thunderstorm",
};

// a weather factor in whole percent, e.g. 1.25 -> "125 %"
export function formatFactor(factor: number): string {
  return `${Math.round(factor * 100)} %`;
}

// the rows "On the way" and "Waiting at producers" of the material
// panels; rows with 0 are left out, only wood waits in yards
export function getTransportRows(
  totals: TransportTotals,
  material: keyof TransportTotals["onTheWay"],
): { id: "onTheWay" | "waiting"; amount: number }[] {
  const rows = [
    { id: "onTheWay" as const, amount: roundAmount(totals.onTheWay[material]) },
    {
      id: "waiting" as const,
      amount: material === "wood" ? roundAmount(totals.waiting) : 0,
    },
  ];
  return rows.filter(({ amount }) => amount > 0);
}

// goods with the floating point noise removed; the rows show them as whole numbers
function roundAmount(amount: number): number {
  return amount < 1e-9 ? 0 : amount;
}

// the next delivery to a site or sawmill, e.g. "2 planks in 3 weeks"
export function formatNextDelivery(
  delivery: NextDelivery,
  t: TFunction,
  locale?: string,
): string {
  if ("noWay" in delivery) {
    return t("buildingInfo.noWay");
  }
  return t("buildingInfo.delivery", {
    amount: formatAmount(delivery.amount, "round", locale),
    material: t(`buildingInfo.unit_${delivery.material}`, {
      count: getAmountCount(delivery.amount),
    }),
    when: t("buildingInfo.inWeeks", { count: delivery.weeks }),
  });
}

// the sites of the last week that wait for materials and the materials they
// lack, each once, in the order of `Resources`
export function getWaitingSites(state: GameState): {
  count: number;
  materials: (keyof Resources)[];
} {
  const waiting = (state.siteReport?.sites ?? []).filter(
    ({ status }) => status === "waitingForMaterials",
  );
  const lacking = new Set(
    waiting.flatMap(({ missingAll }) => missingAll ?? []),
  );
  return {
    count: waiting.length,
    materials: (Object.keys(emptyResources) as (keyof Resources)[]).filter(
      (resource) => lacking.has(resource),
    ),
  };
}

export function formatConstructionSites(
  state: GameState,
  t: TFunction,
): string {
  const { count, materials } = getWaitingSites(state);
  return count > 0
    ? t("status.sitesWaiting", {
        sites: state.constructionSites,
        waiting: count,
        materials: materials
          .map((resource) => t(`demolish.resources.${resource}`))
          .join(", "),
      })
    : `${state.constructionSites}`;
}

// entries of the slim HUD row on phones, in display order
export type HudEntryId =
  | "population"
  | "workers"
  | "food"
  | "wood"
  | "planks"
  | "stone"
  | "concrete"
  | "rubble"
  | "scrap"
  | "ore"
  | "hydrogen"
  | "steel"
  | "water"
  | "energy"
  | "construction";

export type HudEntry = { id: HudEntryId; warning: boolean };

// width a landscape entry needs, in px
const ENTRY_WIDTH = 56;
// room in the landscape row besides the entries: padding left of the row, the space
// for the satisfaction badge on the right and the arrow
const ROW_MARGIN = 8 + 64 + 40;
// entries in the row in portrait
const PORTRAIT_SLOTS = 4;

// number of entries that fit into the row: four in portrait (below 600 px wide
// and at least 500 px high), as many as fit without wrapping otherwise; `reserved` is
// further room in the row (the date on desktop)
export function getSlots(width: number, height: number, reserved = 0): number {
  if (width < 600 && height >= 500) {
    return PORTRAIT_SLOTS;
  }
  return Math.max(1, Math.floor((width - ROW_MARGIN - reserved) / ENTRY_WIDTH));
}

// The entries of the row: the first `slots` in order. An entry with a warning that does not
// fit replaces the last visible entry without a warning (never the population); if there
// is none, the arrow is an error.
export function chooseEntries<T extends HudEntry>(
  entries: T[],
  slots: number,
): { visible: T[]; arrowError: boolean } {
  const visible = entries.slice(0, slots);
  let arrowError = false;
  for (const entry of entries.slice(slots).filter(({ warning }) => warning)) {
    const replaceable = visible.filter(
      ({ id, warning }) => !warning && id !== "population",
    );
    const last = replaceable[replaceable.length - 1];
    if (last === undefined) {
      arrowError = true;
    } else {
      visible[visible.indexOf(last)] = entry;
    }
  }
  visible.sort((a, b) => entries.indexOf(a) - entries.indexOf(b));
  return { visible, arrowError };
}

// resources with their own entry in the top HUD
const OWN_ENTRY: readonly string[] = [
  "wood",
  "planks",
  "ore",
  "hydrogen",
  "steel",
];

// stocks of the More dropdown: everything without an own entry in the top HUD
// that is above 0
export function getFurtherStocks(
  resources: Resources,
): (typeof stockResources)[number][] {
  return stockResources.filter(
    (name) => !OWN_ENTRY.includes(name) && resources[name] > 0,
  );
}

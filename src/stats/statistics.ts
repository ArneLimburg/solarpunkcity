import type { TileEcology } from "../engine/board";
import { ageInWeek } from "../engine/calendar";
import type { HexCoordinates } from "../engine/board";
import type { BuildingType } from "../engine/gameDefinitions";
import {
  getLifeStage,
  type FoodDemandRow,
  type LifeStage,
} from "../population/lifeStages";
import type { Resident } from "../population/residents";

// Weekly history and age statistics (pure, no React and no Babylon).

// the number of points the history keeps
export const HISTORY_WEEKS = 260;
// the width of an age band in years
export const AGE_BAND_YEARS = 5;

export type HistoryPoint = {
  week: number; // completed weekly ticks, 0 for the founding population
  population: number;
  satisfaction: number; // 0-100
};

// the history with the point appended; only the latest HISTORY_WEEKS points stay
export function recordWeek(
  history: HistoryPoint[],
  point: HistoryPoint,
): HistoryPoint[] {
  return [...history, point].slice(-HISTORY_WEEKS);
}

// food produced by one building type in the week
export type FoodProduction = { type: BuildingType; amount: number };

// The food of a completed week: opening + production - consumed - lost =
// closing. `consumed.byStage` is only there when everyone was fed; in a hunger
// week the stock is eaten up and only the pooled total is known.
export type FoodReport = {
  week: number; // completed weekly ticks
  opening: number;
  production: FoodProduction[];
  demand: Record<LifeStage, FoodDemandRow>;
  consumed: { total: number; byStage?: Record<LifeStage, number> };
  unmet: number;
  lost: number; // above the storage capacity
  closing: number;
};

export function buildFoodReport(input: {
  week: number;
  opening: number;
  production: FoodProduction[];
  demand: Record<LifeStage, FoodDemandRow>;
  closing: number;
}): FoodReport {
  const { week, opening, production, demand, closing } = input;
  const produced = production.reduce((sum, { amount }) => sum + amount, 0);
  const available = opening + produced;
  const needed =
    demand.Child.demand + demand.Adult.demand + demand.Retired.demand;
  const fed = available >= needed;
  const total = fed ? needed : available;
  return {
    week,
    opening,
    production,
    demand,
    consumed: {
      total,
      ...(fed && {
        byStage: {
          Child: demand.Child.demand,
          Adult: demand.Adult.demand,
          Retired: demand.Retired.demand,
        },
      }),
    },
    unmet: needed - total,
    lost: available - total - closing,
    closing,
  };
}

export type SiteStatus =
  | "working"
  | "waitingForBuilders"
  | "waitingForMaterials"
  | "finished";

// the order of the groups in the construction section
export const SITE_STATUSES: SiteStatus[] = [
  "working",
  "waitingForBuilders",
  "waitingForMaterials",
  "finished",
];

// a construction site in a completed week; the ID is the placement sequence of
// the placed building, which tells two sites of the same type apart
export type SiteReport = {
  id: number;
  type: BuildingType;
  center: HexCoordinates;
  percent: number; // completed work at the end of the week, rounded down
  builders: number;
  status: SiteStatus;
};

// every construction site of a completed week
export type ConstructionWeekReport = { week: number; sites: SiteReport[] };

// the number of sites per status
export function countSitesByStatus(
  sites: SiteReport[],
): Record<SiteStatus, number> {
  const counts: Record<SiteStatus, number> = {
    working: 0,
    waitingForBuilders: 0,
    waitingForMaterials: 0,
    finished: 0,
  };
  for (const { status } of sites) {
    counts[status]++;
  }
  return counts;
}

// One source of the ecology change of a week. `forestCleared` and
// `forestGrowth` (stands maturing or being cut, cleared land regrowing) have no
// type; `completed` and `removed` are per building type.
export type EcologySource = {
  kind: "forestCleared" | "forestGrowth" | "completed" | "removed";
  type?: BuildingType;
  tiles: number;
  ecologyPerTile: number; // of the first tile; 0 for forestGrowth
  points: number; // percentage points of the city ecology
};

// The ecology of a completed week in percent: the sources add up to
// `closing - opening` (unless the ecology was clamped at 0).
export type EcologyReport = {
  week: number; // completed weekly ticks
  opening: number;
  closing: number;
  change: number;
  sources: EcologySource[];
};

// the ecology in percent of a board: 100 means that all tiles are forest
function ecologyPercent(tiles: TileEcology[], forestEcology: number): number {
  const sum = tiles.reduce((total, { ecology }) => total + ecology, 0);
  return Math.min(
    Math.max((sum / (tiles.length * forestEcology)) * 100, 0),
    100,
  );
}

// Compares the board at the start and at the end of a week tile by tile. A tile
// that stops being forest reports its lost ecology as `forestCleared`, a
// finished building adds its ecology as `completed`, a removed building takes
// it away as `removed`; construction sites count with ecology 0.
export function buildEcologyReport(input: {
  week: number;
  before: TileEcology[];
  after: TileEcology[];
  forestEcology: number;
}): EcologyReport {
  const { week, after, forestEcology } = input;
  // tiles that the board gained since (expansion) count as unchanged
  const known = new Set(input.before.map(({ location }) => location));
  const before = [
    ...input.before,
    ...after.filter(({ location }) => !known.has(location)),
  ];
  const scale = 100 / (after.length * forestEcology);
  const sources = new Map<string, EcologySource>();
  const add = (
    kind: EcologySource["kind"],
    type: BuildingType | undefined,
    tile: TileEcology,
    ecology: number,
  ) => {
    const key = `${kind}:${type}`;
    const source = sources.get(key) ?? {
      kind,
      type,
      tiles: 0,
      ecologyPerTile: kind === "forestGrowth" ? 0 : Math.abs(tile.ecology),
      points: 0,
    };
    source.tiles++;
    source.points += ecology * scale;
    sources.set(key, source);
  };
  const startOf = new Map(before.map((tile) => [tile.location, tile]));
  for (const end of after) {
    const start = startOf.get(end.location)!;
    if (start.type === "Forest" && end.type === "Forest") {
      if (end.ecology !== start.ecology) {
        add("forestGrowth", undefined, end, end.ecology - start.ecology);
      }
    } else if (end.type === "Forest") {
      add("forestGrowth", undefined, end, end.ecology - start.ecology);
    } else if (start.type !== end.type || start.site !== end.site) {
      // demolished buildings leave cleared land, which keeps some ecology
      const leftover = end.type === "ClearedLand" ? end.ecology : 0;
      if (start.type === "Forest") {
        add("forestCleared", undefined, start, leftover - start.ecology);
      } else if (!start.site) {
        add("removed", start.type, start, leftover - start.ecology);
      }
      if (!end.site && end.type !== "ClearedLand") {
        add("completed", end.type, end, end.ecology);
      }
    }
  }
  const opening = ecologyPercent(before, forestEcology);
  const closing = ecologyPercent(after, forestEcology);
  return {
    week,
    opening,
    closing,
    change: closing - opening,
    sources: [...sources.values()],
  };
}

// the residents per five-year band (index 0: 0-4, 1: 5-9, …) up to the oldest
// resident; empty without residents
export function getAgeBands(roster: Resident[], week: number): number[] {
  const bands: number[] = [];
  for (const { birthDate } of roster) {
    const band = Math.floor(ageInWeek(birthDate, week) / AGE_BAND_YEARS);
    while (bands.length <= band) {
      bands.push(0);
    }
    bands[band]++;
  }
  return bands;
}

export function getLifeStageCounts(
  roster: Resident[],
  week: number,
): Record<LifeStage, number> {
  const counts: Record<LifeStage, number> = { Child: 0, Adult: 0, Retired: 0 };
  for (const { birthDate } of roster) {
    counts[getLifeStage(ageInWeek(birthDate, week))]++;
  }
  return counts;
}

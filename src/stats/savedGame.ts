import { exportBoard, restoreBoard, type BoardSave } from "../engine/board";
import { exportOrders, restoreOrders, type OrdersSave } from "../engine/orders";
import {
  exportProduction,
  restoreProduction,
  type ProductionSave,
} from "../engine/productionTick";
import { check } from "../engine/saveData";
import {
  exportGame,
  getPopulation,
  restoreGame,
  getState,
  type GameSave,
} from "../game/game";
import {
  exportPopulation,
  restorePopulation,
  type PopulationSave,
} from "../population/populationTick";
import {
  exportStatistics,
  restoreStatistics,
  type Statistics,
} from "./statisticsStore";

// The whole game as one string and back (pure, no storage and no UI).
//
// Rules for the structure of the save:
// - State that the next weekly tick reads belongs into the save. A module that
//   owns such state exports and restores it itself; this module only puts the
//   parts together.
// - A compatible change keeps SAVE_VERSION: the current code can still open
//   every save written with this version. Data that an older save lacks gets a
//   default when it is restored (0, an empty list, "not extended" ...). Update
//   the structure file in test/stats/saveStructure and commit one more sample
//   in test/stats/saves (version-<n>-<k>.json); the older samples stay and
//   must still be restored.
// - A breaking change raises SAVE_VERSION by 1: there is no sensible default,
//   or existing data was removed, renamed or changed its meaning or type in a
//   way the restore cannot read. Commit a new structure file and a first
//   sample. When in doubt, prefer the default over a new version.
// - The header stays readable in all versions.
// - The current game does not open saves of an older version; it sends the
//   player to the old version of the game in /solarpunkcity/v<n>/ (see
//   src/view/oldVersions.ts).
// - The deployment reads the line `export const SAVE_VERSION = <n>;` below:
//   keep its form and place.

export const SAVE_VERSION = 3;

type Parts = {
  board: BoardSave;
  orders: OrdersSave;
  production: ProductionSave;
  population: PopulationSave;
  game: GameSave;
  statistics: Statistics;
};

export type Save = {
  version: number;
  week: number;
  population: number;
  savedAt: number; // ms since 1970
  game: Parts;
};

// the result of restoreSave: the game is restored, or the text is not readable
// (week and population are those of the header if it is known)
export type RestoreResult =
  | { status: "restored"; week: number; population: number }
  | {
      status: "unreadable";
      reason: string;
      version?: number;
      week?: number;
      population?: number;
    };

function exportParts(): Parts {
  return {
    board: exportBoard(),
    orders: exportOrders(),
    production: exportProduction(),
    population: exportPopulation(),
    game: exportGame(),
    statistics: exportStatistics(),
  };
}

// the parts that refer to the buildings of the board
function restoreRest(parts: Parts) {
  restoreOrders(parts.orders);
  restoreProduction(parts.production);
  restorePopulation(parts.population);
  restoreGame(parts.game);
  restoreStatistics(parts.statistics);
}

export function createSave(): string {
  const save: Save = {
    version: SAVE_VERSION,
    week: getState().week,
    population: getPopulation(),
    savedAt: Date.now(),
    game: exportParts(),
  };
  return JSON.stringify(save);
}

// Restores the game from a save. Text that is not readable (another version,
// broken JSON, impossible data such as an unknown building type) does not
// throw: the result says so and the running game stays as it was.
export function restoreSave(text: string): RestoreResult {
  let save: Partial<Save>;
  try {
    save = JSON.parse(text);
    check(typeof save === "object" && save !== null, "save");
  } catch (error) {
    return { status: "unreadable", reason: (error as Error).message };
  }
  const { version, week, population } = save;
  const header = {
    ...(Number.isInteger(version) && { version }),
    ...(Number.isInteger(week) && { week }),
    ...(Number.isInteger(population) && { population }),
  };
  if (version !== SAVE_VERSION) {
    return {
      status: "unreadable",
      reason: `version ${String(version)}, expected ${SAVE_VERSION}`,
      ...header,
    };
  }
  const previous = exportParts();
  const unreadable = (error: unknown): RestoreResult => ({
    status: "unreadable",
    reason: (error as Error).message,
    ...header,
  });
  // the board checks its data before it changes anything
  try {
    restoreBoard(save.game!.board);
  } catch (error) {
    return unreadable(error);
  }
  try {
    restoreRest(save.game!);
  } catch (error) {
    // a part that is checked after the board was restored: back to what ran
    restoreBoard(previous.board);
    restoreRest(previous);
    return unreadable(error);
  }
  return {
    status: "restored",
    week: getState().week,
    population: getPopulation(),
  };
}

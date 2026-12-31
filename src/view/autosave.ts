import { createSave } from "../stats/savedGame";
import { tryWriteSave, type WriteResult } from "./saveStorage";

// the game saves after every this many weekly ticks
export const SAVE_INTERVAL_WEEKS = 10;

export function isSaveWeek(week: number): boolean {
  return week > 0 && week % SAVE_INTERVAL_WEEKS === 0;
}

// writes the whole city to the browser storage; never throws
export function saveCity(): WriteResult {
  try {
    return tryWriteSave(createSave());
  } catch (error) {
    return { ok: false, reason: (error as Error).message };
  }
}

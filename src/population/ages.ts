import { ageInWeek } from "../engine/calendar";
import type { Resident } from "./residents";

// The age of every resident per week, computed once and used by all phases of
// the weekly tick. An entry is valid for the birth date it was computed from,
// so a changed birth date is never read from a stale entry. Only the weeks
// around the current one are kept.
type AgeTable = Map<number, { birthDate: number; age: number }>;
const KEPT_WEEKS = 2;
const tables = new Map<number, AgeTable>();

function getTable(week: number): AgeTable {
  let table = tables.get(week);
  if (!table) {
    for (const kept of tables.keys()) {
      if (Math.abs(kept - week) > KEPT_WEEKS) tables.delete(kept);
    }
    table = new Map();
    tables.set(week, table);
  }
  return table;
}

// the full years of the resident in the week (`ageInWeek`, once per week)
export function getAge(resident: Resident, week: number): number {
  const table = getTable(week);
  const entry = table.get(resident.id);
  if (entry && entry.birthDate === resident.birthDate) return entry.age;
  const age = ageInWeek(resident.birthDate, week);
  table.set(resident.id, { birthDate: resident.birthDate, age });
  return age;
}

// the residents who turn a year older with the week (their age is higher than
// in the week before)
export function getBirthdays(residents: Resident[], week: number): Resident[] {
  return residents.filter(
    (resident) => getAge(resident, week) > getAge(resident, week - 1),
  );
}

import { ageInWeek } from "../engine/calendar";
import type { Resident, Roster } from "./residents";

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

// The ages of all residents in a week as a column (by slot of the roster),
// computed once per week and kept until a birth date or a slot changes.
const columns = new WeakMap<
  Roster,
  Map<number, { birthVersion: number; ages: Int16Array }>
>();

// signed: a resident born after the week (arrival, birth) has the age -1
export function getAges(roster: Roster, week: number): Int16Array {
  let weeks = columns.get(roster);
  if (!weeks) {
    weeks = new Map();
    columns.set(roster, weeks);
  }
  const kept = weeks.get(week);
  if (kept?.birthVersion === roster.birthVersion) return kept.ages;
  for (const other of weeks.keys()) {
    if (Math.abs(other - week) > KEPT_WEEKS) weeks.delete(other);
  }
  const ages = new Int16Array(roster.capacity);
  for (const slot of roster.order) {
    ages[slot] = ageInWeek(roster.birthDates[slot], week);
  }
  weeks.set(week, { birthVersion: roster.birthVersion, ages });
  return ages;
}

// the slots of the residents who turn a year older with the week, in the order
// of the roster (no Resident objects)
export function getBirthdaySlots(roster: Roster, week: number): number[] {
  const now = getAges(roster, week);
  const before = getAges(roster, week - 1);
  return roster.order.filter((slot) => now[slot] > before[slot]);
}

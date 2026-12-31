import { expect, test } from "vitest";
import {
  addResident,
  createRoster,
  removeResidents,
  SITE_KINDS,
  syncRoster,
  type Roster,
} from "../../src/population/residents";
import { ObjectTable, SlotMap } from "../../src/population/slotMap";

// a map of numbers over the column of the leisure times (-1: none), and a map
// of sites over the first kind of site with the stamps of the order
function maps(roster: Roster) {
  const times = new SlotMap<number>(() => roster, {
    has: (r, slot) => r.places.leisureTimes[slot] >= 0,
    read: (r, slot) => r.places.leisureTimes[slot],
    write: (r, slot, value) => {
      r.places.leisureTimes[slot] = value;
    },
    clear: (r, slot) => {
      r.places.leisureTimes[slot] = -1;
    },
  });
  const sites = new SlotMap<number>(() => roster, {
    has: (r, slot) => r.places.sites.gardens[slot] !== 0,
    read: (r, slot) => r.places.sites.gardens[slot],
    write: (r, slot, value) => {
      r.places.sites.gardens[slot] = value;
    },
    clear: (r, slot) => {
      r.places.sites.gardens[slot] = 0;
    },
    stamps: (r) => r.places.stamps.gardens,
  });
  return { times, sites };
}

test("a slot map reads and writes the column of the resident", () => {
  const roster = createRoster(1);
  syncRoster(roster, 3);
  const { times } = maps(roster);
  expect(times.size).toBe(0);
  expect(times.has(2)).toBe(false);
  expect(times.get(2)).toBeUndefined();
  times.set(2, 0.5).set(1, 0);
  expect(times.size).toBe(2);
  expect(times.has(2)).toBe(true);
  expect(times.get(2)).toBe(0.5);
  expect(roster.places.leisureTimes[roster.order[1]]).toBe(0.5);
  // without stamps in the order of the IDs
  expect([...times.keys()]).toEqual([1, 2]);
  expect([...times.values()]).toEqual([0, 0.5]);
  expect([...times.entries()]).toEqual([
    [1, 0],
    [2, 0.5],
  ]);
  expect([...times]).toEqual([...times.entries()]);
  const seen: [number, number, unknown][] = [];
  times.forEach((time, id, map) => seen.push([id, time, map]));
  expect(seen).toEqual([
    [1, 0, times],
    [2, 0.5, times],
  ]);
});

test("a slot map ignores and does not find unknown residents", () => {
  const roster = createRoster(1);
  syncRoster(roster, 2);
  const { times } = maps(roster);
  times.set(99, 1);
  expect(times.size).toBe(0);
  expect(times.has(99)).toBe(false);
  expect(times.get(99)).toBeUndefined();
  expect(times.delete(99)).toBe(false);
  expect(times.delete(1)).toBe(false);
});

test("deleting and clearing take the values out of the columns", () => {
  const roster = createRoster(1);
  syncRoster(roster, 3);
  const { times } = maps(roster);
  times.set(1, 1).set(2, 2).set(3, 3);
  expect(times.delete(2)).toBe(true);
  expect(times.has(2)).toBe(false);
  expect([...times.keys()]).toEqual([1, 3]);
  // entries may be deleted while looping
  for (const id of times.keys()) {
    times.delete(id);
  }
  expect(times.size).toBe(0);
  times.set(1, 1).set(3, 3);
  times.clear();
  expect(times.size).toBe(0);
  expect(roster.places.leisureTimes[roster.order[0]]).toBe(-1);
});

test("stamps keep the order in which values were set, like a Map", () => {
  const roster = createRoster(1);
  syncRoster(roster, 4);
  const { sites } = maps(roster);
  sites.set(3, 30).set(1, 10).set(4, 40);
  expect([...sites.keys()]).toEqual([3, 1, 4]);
  // setting a value again keeps its place, a deleted one goes to the end
  sites.set(3, 31);
  sites.delete(1);
  sites.set(1, 11);
  sites.set(2, 20);
  expect([...sites]).toEqual([
    [3, 31],
    [4, 40],
    [1, 11],
    [2, 20],
  ]);
});

test("an object table gives the same number to the same object", () => {
  const table = new ObjectTable<{ name: string }>();
  const first = { name: "a" };
  const second = { name: "b" };
  expect(table.numberOf(first)).toBe(1);
  expect(table.numberOf(second)).toBe(2);
  expect(table.numberOf({ ...first })).toBe(3);
  expect(table.numberOf(first)).toBe(1);
  expect(table.objectOf(2)).toBe(second);
});

test("a resident who takes over a freed slot inherits no place", () => {
  const roster = createRoster(3);
  syncRoster(roster, 3);
  const slot = roster.order[1];
  const gone = roster.ids[slot];
  const { places } = roster;
  places.schoolSites[slot] = 4;
  places.schoolOrders[slot] = 9;
  places.waitWeeks[slot] = 8;
  places.leisureTimes[slot] = 0.75;
  for (const kind of SITE_KINDS) {
    places.sites[kind][slot] = 5;
    places.stamps[kind][slot] = 6;
  }
  removeResidents(roster, [gone]);
  expect(roster.free).toContain(slot);
  // the places are cleared when the slot is freed ...
  expect(places.schoolSites[slot]).toBe(0);
  expect(places.leisureTimes[slot]).toBe(-1);
  // ... and the next resident takes the slot
  places.schoolSites[slot] = 4; // a place written after the slot was freed
  places.sites.clubs[slot] = 5;
  const newcomer = addResident(roster, 0);
  expect(roster.order[roster.order.length - 1]).toBe(slot);
  expect(newcomer.id).not.toBe(gone);
  expect(roster.places.schoolSites[slot]).toBe(0);
  expect(roster.places.schoolOrders[slot]).toBe(0);
  expect(roster.places.waitWeeks[slot]).toBe(0);
  expect(roster.places.leisureTimes[slot]).toBe(-1);
  for (const kind of SITE_KINDS) {
    expect(roster.places.sites[kind][slot]).toBe(0);
    expect(roster.places.stamps[kind][slot]).toBe(0);
  }
});

test("the places stay when the columns grow, new slots have none", () => {
  const roster = createRoster(3);
  syncRoster(roster, 2);
  const slot = roster.order[0];
  roster.places.schoolSites[slot] = 3;
  roster.places.sites.stages[slot] = 2;
  roster.places.stamps.stages[slot] = 7;
  roster.places.leisureTimes[slot] = 1.5;
  syncRoster(roster, 40);
  expect(roster.capacity).toBeGreaterThan(16);
  expect(roster.places.schoolSites[slot]).toBe(3);
  expect(roster.places.sites.stages[slot]).toBe(2);
  expect(roster.places.stamps.stages[slot]).toBe(7);
  expect(roster.places.leisureTimes[slot]).toBe(1.5);
  const last = roster.order[39];
  expect(roster.places.leisureTimes[last]).toBe(-1);
  expect(roster.places.leisureTimes.length).toBe(roster.capacity);
});

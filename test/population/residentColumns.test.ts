import { expect, test } from "vitest";
import {
  addResident,
  createRoster,
  getResidentById,
  removeResidents,
  updateResident,
  type Resident,
} from "../../src/population/residents";

test("a resident keeps ID, name, look, family and hobby over 200 weeks of births, deaths and leavers", () => {
  const roster = createRoster(21);
  const tracked = new Map<number, Resident>();
  const track = (resident: Resident) =>
    tracked.set(resident.id, structuredClone(resident));
  for (let i = 0; i < 6; i++) track(addResident(roster, 0));
  for (let week = 1; week <= 200; week++) {
    const living = roster.residents.map(({ id }) => id);
    // a birth to the two oldest, a newcomer, a death and a leaver
    track(addResident(roster, week, living.slice(0, 2)));
    track(addResident(roster, week));
    removeResidents(roster, [living[Math.floor(living.length / 2)]]);
    removeResidents(roster, [roster.residents[roster.residents.length - 1].id]);
    for (const resident of roster.residents) {
      const before = tracked.get(resident.id)!;
      expect(resident).toEqual(before);
    }
  }
  const ids = roster.residents.map(({ id }) => id);
  expect(ids).toEqual([...ids].sort((a, b) => a - b));
  expect(new Set(ids).size).toBe(ids.length);
  expect(roster.nextId).toBe(6 + 2 * 200 + 1);
});

test("the look and the name come from the ID and the seed of the game only", () => {
  const a = createRoster(5);
  const b = createRoster(5);
  for (let i = 0; i < 5; i++) addResident(a, 0);
  // other draws in between do not change the look of the later residents
  for (let i = 0; i < 7; i++) addResident(b, 3, [1]);
  removeResidents(b, [1, 2, 3]);
  expect(getResidentById(b, 3)).toBeUndefined();
  const other = getResidentById(b, 4)!;
  const same = getResidentById(a, 4)!;
  expect(other.name).toBe(same.name);
  expect(other.clothing).toBe(same.clothing);
  expect(other.skin).toBe(same.skin);
});

test("100,000 residents arriving and leaving one after the other reuse the slots", () => {
  const roster = createRoster(1);
  for (let i = 0; i < 10; i++) addResident(roster, 0);
  const capacity = roster.capacity;
  for (let i = 0; i < 100_000; i++) {
    const { id } = addResident(roster, i % 50);
    removeResidents(roster, [id]);
  }
  expect(roster.residents).toHaveLength(10);
  expect(roster.capacity).toBe(capacity);
  expect(roster.ids.length).toBe(capacity);
  expect(roster.nextId).toBe(100_011);
  // the slots of the leavers hold the newcomers' data
  const last = addResident(roster, 0, [2, 3]);
  expect(last.id).toBe(100_011);
  expect(last.parentIds).toEqual([2, 3]);
  expect(last.schoolWeeks).toBe(0);
  expect(last.qualification).toBeUndefined();
});

test("the columns double when the slots run out", () => {
  const roster = createRoster(2);
  for (let i = 0; i < 100; i++) addResident(roster, 0);
  expect(roster.capacity).toBe(128);
  expect(roster.residents.map(({ id }) => id)).toEqual(
    Array.from({ length: 100 }, (_, i) => i + 1),
  );
  expect(getResidentById(roster, 77)!.id).toBe(77);
});

test("updateResident changes single fields and ignores unknown residents", () => {
  const roster = createRoster(3);
  addResident(roster, 0);
  addResident(roster, 0);
  const before = roster.residents;
  updateResident(roster, 2, {
    birthDate: 123,
    parentIds: [1],
    hobby: "Nature watching",
    schoolWeeks: 40,
    qualification: "realschule",
  });
  expect(roster.residents).not.toBe(before);
  expect(roster.residents[0]).toBe(before[0]);
  expect(getResidentById(roster, 2)).toMatchObject({
    birthDate: 123,
    parentIds: [1],
    hobby: "Nature watching",
    schoolWeeks: 40,
    qualification: "realschule",
  });
  updateResident(roster, 2, { parentIds: [1, 5] });
  expect(getResidentById(roster, 2)!.parentIds).toEqual([1, 5]);
  updateResident(roster, 2, { parentIds: [] });
  expect(getResidentById(roster, 2)!.parentIds).toEqual([]);
  updateResident(roster, 99, { schoolWeeks: 1 });
  expect(roster.residents).toHaveLength(2);
  expect(getResidentById(roster, 99)).toBeUndefined();
});

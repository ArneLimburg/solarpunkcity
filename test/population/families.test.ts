import { expect, test } from "vitest";
import { birthTime } from "../../src/engine/calendar";
import {
  BIRTH_SHARE,
  findBirthHome,
  getFamily,
  getLeavers,
  type Household,
} from "../../src/population/families";
import {
  addResident,
  createRoster,
  removeResidents,
  type Resident,
} from "../../src/population/residents";
import { rosterOf } from "./rosterOf";

function resident(id: number, age: number, parentIds: number[] = []): Resident {
  return {
    id,
    clothing: "#ffffff",
    skin: "#ffffff",
    hobby: "Gardening",
    name: `Resident ${id}`,
    age,
    birthDate: birthTime(0, age, 0),
    parentIds,
    schoolWeeks: 0,
  };
}

function household(
  home: string,
  sequence: number,
  capacity: number,
  residents: Resident[],
): Household<string> {
  return { home, sequence, capacity, residents };
}

test("BIRTH_SHARE is 0.3", () => {
  expect(BIRTH_SHARE).toBe(0.3);
});

test("the oldest eligible home gets the birth, the parents have the lowest IDs", () => {
  // sorted by placement, as the caller (`addGrowth`) sorts them once
  const households = [
    household("old", 2, 5, [
      resident(7, 30),
      resident(5, 40),
      resident(6, 20),
      resident(3, 10),
    ]),
    household("young", 9, 5, [resident(1, 30), resident(2, 30)]),
  ];
  expect(findBirthHome(households, new Set(), 0)).toEqual({
    home: "old",
    parentIds: [5, 6],
  });
});

test("full homes, homes with fewer than two adults and taken homes get no birth", () => {
  const adults = [resident(1, 30), resident(2, 30)];
  expect(
    findBirthHome([household("full", 1, 2, adults)], new Set(), 0),
  ).toBeUndefined();
  expect(
    findBirthHome(
      [household("one", 1, 5, [resident(1, 30), resident(2, 10)])],
      new Set(),
      0,
    ),
  ).toBeUndefined();
  expect(
    findBirthHome(
      [household("retired", 1, 5, [resident(1, 30), resident(2, 70)])],
      new Set(),
      0,
    ),
  ).toBeUndefined();
  expect(
    findBirthHome([household("taken", 1, 5, adults)], new Set(["taken"]), 0),
  ).toBeUndefined();
  expect(findBirthHome([], new Set(), 0)).toBeUndefined();
});

test("six unrelated adults: three different couples, then the first again", () => {
  const residents = [1, 2, 3, 4, 5, 6].map((id) => resident(id, 30));
  const couples: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const birth = findBirthHome(
      [household("h", 1, 20, residents)],
      new Set(),
      0,
    )!;
    couples.push(birth.parentIds);
    residents.push(resident(100 + i, 0, birth.parentIds));
  }
  expect(couples).toEqual([
    [1, 2],
    [3, 4],
    [5, 6],
    [1, 2],
  ]);
});

test("parent and adult child or siblings never become a couple", () => {
  const parentAndChild = [resident(1, 60), resident(2, 30, [1])];
  expect(
    findBirthHome([household("a", 1, 5, parentAndChild)], new Set(), 0),
  ).toBeUndefined();
  const siblings = [resident(1, 30, [90, 91]), resident(2, 28, [90, 92])];
  expect(
    findBirthHome([household("b", 1, 5, siblings)], new Set(), 0),
  ).toBeUndefined();
  const mixed = [resident(1, 60), resident(2, 30, [1]), resident(3, 30)];
  expect(
    findBirthHome([household("c", 1, 9, mixed)], new Set(), 0)?.parentIds,
  ).toEqual([2, 3]);
});

test("a home with one couple and no other adults behaves as before", () => {
  const childless = [resident(1, 30), resident(2, 30)];
  expect(
    findBirthHome([household("a", 1, 5, childless)], new Set(), 0),
  ).toEqual({ home: "a", parentIds: [1, 2] });
  const family = [resident(1, 30), resident(2, 30), resident(3, 2, [1, 2])];
  expect(findBirthHome([household("b", 1, 5, family)], new Set(), 0)).toEqual({
    home: "b",
    parentIds: [1, 2],
  });
});

test("a home with only relatives is skipped and the next home is tried", () => {
  const relatives = [resident(1, 30, [90, 91]), resident(2, 28, [90, 91])];
  const strangers = [resident(3, 30), resident(4, 30)];
  expect(
    findBirthHome(
      [
        household("relatives", 1, 5, relatives),
        household("next", 2, 5, strangers),
      ],
      new Set(),
      0,
    ),
  ).toEqual({ home: "next", parentIds: [3, 4] });
});

test("the couple with the fewest children gets the next child", () => {
  const residents = [
    resident(1, 30),
    resident(2, 30),
    resident(3, 30),
    resident(4, 30),
    resident(10, 1, [1, 2]),
    resident(11, 1, [1, 2]),
    resident(12, 1, [3, 4]),
  ];
  expect(
    findBirthHome([household("h", 1, 20, residents)], new Set(), 0)?.parentIds,
  ).toEqual([3, 4]);
});

test("a child is born with age 0 and the parents; newcomers have no parents", () => {
  const roster = createRoster(3);
  const newcomer = addResident(roster, 4);
  const child = addResident(roster, 4, [1, 2]);
  expect(newcomer.parentIds).toEqual([]);
  expect(newcomer.age).toBeGreaterThanOrEqual(18);
  expect(child.age).toBe(0);
  expect(child.parentIds).toEqual([1, 2]);
  expect(child.birthDate).toBe(birthTime(4, 0, 0));
  expect(roster.residents).toEqual([newcomer, child]);
});

test("parentIds stay unchanged when a parent leaves", () => {
  const roster = createRoster(3);
  addResident(roster, 0);
  addResident(roster, 0);
  const child = addResident(roster, 0, [1, 2]);
  removeResidents(roster, [1]);
  expect(roster.residents.map(({ id }) => id)).toEqual([2, 3]);
  expect(child.parentIds).toEqual([1, 2]);
});

function leavers(residents: Resident[], food: number): number[] {
  return getLeavers(rosterOf(residents), 0, food).sort((a, b) => a - b);
}

test("without keepLast the last unit of the looked-at residents may leave too", () => {
  const roster = rosterOf([resident(1, 30), resident(2, 30), resident(3, 30)]);
  const only = new Set([1, 2]);
  expect(getLeavers(roster, 0, 0, only)).toEqual([2]);
  expect(getLeavers(roster, 0, 0, only, false).sort()).toEqual([1, 2]);
});

test("nobody leaves if the food is enough", () => {
  expect(leavers([resident(1, 30), resident(2, 5, [1])], 1.5)).toEqual([]);
});

test("retirees without minor children leave first, the newest first", () => {
  const residents = [
    resident(1, 30),
    resident(2, 70),
    resident(3, 30),
    resident(4, 80),
  ];
  // demand 3.5: the retiree 4 (0.75) is not enough, then 2 as well
  expect(leavers(residents, 2)).toEqual([2, 4]);
  expect(leavers(residents, 2.75)).toEqual([4]);
});

test("adults without minor children leave after the retirees, the newest first", () => {
  const residents = [resident(1, 30), resident(2, 30), resident(3, 30)];
  expect(leavers(residents, 1)).toEqual([2, 3]);
  const mixed = [resident(1, 30), resident(2, 30), resident(3, 70)];
  expect(leavers(mixed, 2)).toEqual([3]);
});

test("whole families leave last, the one of the newest parent first", () => {
  const residents = [
    resident(1, 30),
    resident(2, 30),
    resident(3, 5, [1, 2]),
    resident(4, 30),
    resident(5, 30),
    resident(6, 5, [4, 5]),
    resident(7, 8, [5]),
    resident(8, 30),
  ];
  // demand 6.5 -> the adult 8 leaves first, then the family of 5 (4, 5, 6, 7)
  expect(leavers(residents, 5.5)).toEqual([8]);
  expect(leavers(residents, 3)).toEqual([4, 5, 6, 7, 8]);
});

test("one unit stays, a family stays completely", () => {
  const residents = [
    resident(1, 30),
    resident(2, 30),
    resident(3, 5, [1, 2]),
    resident(4, 30),
  ];
  expect(leavers(residents, 0)).toEqual([4]);
  expect(leavers([resident(1, 30), resident(2, 30)], 0)).toEqual([2]);
  expect(leavers([resident(1, 30)], 0)).toEqual([]);
});

test("a parent whose children are all adults leaves alone", () => {
  const residents = [resident(1, 20, [2]), resident(2, 50)];
  expect(leavers(residents, 1)).toEqual([2]);
});

test("a retiree with a minor child belongs to the family", () => {
  const residents = [
    resident(1, 70),
    resident(2, 5, [1]),
    resident(3, 30),
    resident(4, 30),
  ];
  // the adults 4, 3 leave first, the family of the retiree stays
  expect(leavers(residents, 1.25)).toEqual([3, 4]);
});

test("minors without a parent in the settlement form one unit", () => {
  const residents = [
    resident(1, 30),
    resident(2, 5, [1]),
    resident(3, 5, [9]),
    resident(4, 6, [9, 8]),
  ];
  // the unit of the orphans (newest member) leaves before the family of 1
  expect(leavers(residents, 1.5)).toEqual([3, 4]);
  // the family stays even if it does not fit
  expect(leavers(residents, 0)).toEqual([3, 4]);
});

test("a minor child never stays without the parent who leaves", () => {
  const residents = [
    resident(1, 30),
    resident(2, 30),
    resident(3, 5, [2]),
    resident(4, 30),
  ];
  // the adults 4 and 1 leave, the child stays with the parent 2
  expect(leavers(residents, 1.5)).toEqual([1, 4]);
});

test("getFamily returns the present parents and the children, oldest first", () => {
  const residents = [
    resident(1, 40),
    resident(2, 38),
    resident(3, 5, [1, 2]),
    resident(4, 12, [1, 2]),
    resident(5, 20, [1, 9]), // 9 left the settlement
    resident(6, 30),
  ];
  const family = (id: number) => {
    const { parents, children } = getFamily(residents, id);
    return {
      parents: parents.map(({ id }) => id),
      children: children.map(({ id }) => id),
    };
  };
  expect(family(1)).toEqual({ parents: [], children: [5, 4, 3] });
  expect(family(4)).toEqual({ parents: [1, 2], children: [] });
  expect(family(5)).toEqual({ parents: [1], children: [] });
  expect(family(6)).toEqual({ parents: [], children: [] });
  expect(family(99)).toEqual({ parents: [], children: [] });
});

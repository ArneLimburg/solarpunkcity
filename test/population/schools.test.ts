import { expect, test } from "vitest";
import {
  countNearestChildren,
  countTeachingDemand,
  createEnrollments,
  getClasses,
  getClassSize,
  getSchoolScore,
  getGrade,
  getGradeRows,
  getPlaces,
  getQualification,
  getReachableSchools,
  getSchoolStatus,
  getTeachersNeeded,
  isBikeSchool,
  isEnrolledByBike,
  isSchoolAge,
  updateEnrollments,
  type SchoolChild,
  type SchoolSite,
} from "../../src/population/schools";

const HOME = { q: 0, r: 0 };

function school(
  name: string,
  center: { q: number; r: number },
  places: number,
  sequence = 0,
): SchoolSite<string> {
  return { school: name, center, sequence, places };
}

function children(...ids: number[]): SchoolChild[] {
  return ids.map((id) => ({ id, home: HOME }));
}

const enrolledIn = (
  state: ReturnType<typeof createEnrollments<string>>,
  id: number,
) => state.enrolled.get(id)?.school;

test("two teachers make a class, an odd teacher makes no half class", () => {
  expect(getClasses(0)).toBe(0);
  expect(getClasses(1)).toBe(0);
  expect(getClasses(2)).toBe(1);
  expect(getClasses(3)).toBe(1);
  expect(getClasses(20)).toBe(10);
});

test("a class takes up to 35 children", () => {
  expect(getPlaces(0)).toBe(0);
  expect(getPlaces(1)).toBe(35);
  expect(getPlaces(10)).toBe(350);
});

test("a school needs a pair of teachers per 20 children, capped", () => {
  expect(getTeachersNeeded(0)).toBe(0);
  expect(getTeachersNeeded(1)).toBe(2);
  expect(getTeachersNeeded(20)).toBe(2);
  expect(getTeachersNeeded(21)).toBe(2);
  expect(getTeachersNeeded(200, 20)).toBe(20);
  expect(getTeachersNeeded(120, 20)).toBe(12);
  expect(getTeachersNeeded(300, 20)).toBe(20);
});

test("the class size spreads the students evenly over the classes", () => {
  expect(getClassSize(48, 2)).toBe(24);
  expect(getClassSize(5, 0)).toBe(0);
});

test("the school score falls from 100 at 30 to 20 at 35", () => {
  expect(getSchoolScore(10)).toBe(100);
  expect(getSchoolScore(30)).toBe(100);
  expect(getSchoolScore(32.5)).toBe(60);
  expect(getSchoolScore(35)).toBe(20);
  expect(getSchoolScore(40)).toBe(20);
});

test("the catchment is measured over the network to the footprint", () => {
  const large: SchoolSite<string> = {
    ...school("large", { q: 0, r: 0 }, 60),
    size: 7,
  };
  const reach = (k: number) =>
    getReachableSchools({ q: k, r: -k }, [large]).length;
  expect(reach(5)).toBe(1); // 4 hexes from the outer tile: 8 steps
  expect(reach(6)).toBe(0); // 10 steps
  expect(reach(0)).toBe(1); // on the footprint
  expect(getReachableSchools({ q: 5, r: -5 }, [school("s", HOME, 20)])).toEqual(
    [],
  );
});

test("a child with bike reach is enrolled 12 steps from home, one without is not, 17 steps is too far", () => {
  const home = { q: 6, r: -6 }; // 12 steps from the school
  const state = createEnrollments<string>();
  const kids: SchoolChild[] = [
    { id: 1, home, reach: 16 },
    { id: 2, home },
    { id: 3, home: { q: 9, r: -9 }, reach: 16 }, // 18 steps
  ];
  updateEnrollments(state, kids, [school("s", HOME, 20)], 1);
  expect(enrolledIn(state, 1)).toBe("s");
  expect(getSchoolStatus(state, 2, 10)).toBe("noReachableSchool");
  expect(getSchoolStatus(state, 3, 10)).toBe("noReachableSchool");
});

test("a school within walking distance is listed before a bike school", () => {
  const home = HOME;
  const bike = school("bike", { q: 6, r: -6 }, 5, 0); // 12 steps
  const walk = school("walk", { q: -2, r: 0 }, 5, 1); // 4 steps
  const sites = getReachableSchools(home, [bike, walk], 16);
  expect(sites.map(({ school: name }) => name)).toEqual(["walk", "bike"]);
  expect(getReachableSchools(home, [bike, walk]).map((s) => s.school)).toEqual([
    "walk",
  ]);
  expect(isBikeSchool(home, walk)).toBe(false);
  expect(isBikeSchool(home, bike)).toBe(true);
});

test("a child goes to a bike school only when the walking school is full and moves back when a place frees up", () => {
  const home = HOME;
  const kids: SchoolChild[] = [{ id: 1, home, reach: 16 }];
  const bike = school("bike", { q: 6, r: -6 }, 5, 0);
  const state = createEnrollments<string>();
  updateEnrollments(state, kids, [bike, school("walk", HOME, 0, 1)], 1);
  expect(enrolledIn(state, 1)).toBe("bike");
  expect(
    isEnrolledByBike(state, 1, home, [bike, school("walk", HOME, 0, 1)]),
  ).toBe(true);
  updateEnrollments(state, kids, [bike, school("walk", HOME, 1, 1)], 2);
  expect(enrolledIn(state, 1)).toBe("walk");
  expect(state.enrolled.get(1)!.order).toBe(1);
  // a walking school without a free place keeps the child at the bike school
  const other = createEnrollments<string>();
  updateEnrollments(other, kids, [bike, school("walk", HOME, 0, 1)], 1);
  updateEnrollments(other, kids, [bike, school("walk", HOME, 0, 1)], 2);
  expect(enrolledIn(other, 1)).toBe("bike");
  expect(isEnrolledByBike(other, 2, home, [bike])).toBe(false);
  expect(isEnrolledByBike(other, 1, undefined, [bike])).toBe(false);
});

test("a child with a walking school does not count for a bike school's demand", () => {
  const home = HOME;
  const kids: SchoolChild[] = [{ id: 1, home, reach: 16 }];
  const bike = school("bike", { q: 6, r: -6 }, 5, 0);
  const walk = school("walk", HOME, 5, 1);
  const counts = countTeachingDemand(
    kids,
    [bike, walk],
    createEnrollments<string>(),
  );
  expect(counts.get("walk")).toBe(1);
  expect(counts.has("bike")).toBe(false);
  const far = countTeachingDemand(kids, [bike], createEnrollments<string>());
  expect(far.get("bike")).toBe(1);
});

test("children whose walking school is used up count for the bike school", () => {
  const bike = school("bike", { q: 6, r: -6 }, 5, 0);
  const walk = { ...school("walk", HOME, 5, 1), maxPlaces: 2 };
  const kids: SchoolChild[] = [1, 2, 3, 4].map((id) => ({
    id,
    home: HOME,
    reach: 16,
  }));
  const state = createEnrollments<string>();
  state.enrolled.set(4, { school: "bike", order: 0 });
  const counts = countTeachingDemand(kids, [walk, bike], state);
  // 1 and 2 fill the walking school, 3 and the enrolled 4 go to the bike school
  expect(counts.get("walk")).toBe(2);
  expect(counts.get("bike")).toBe(2);
  // everything used up: the child stays at its school, others take the nearest
  const full = countTeachingDemand(
    kids,
    [
      { ...walk, maxPlaces: 0 },
      { ...bike, maxPlaces: 0 },
    ],
    state,
  );
  expect(full.get("bike")).toBe(1);
  expect(full.get("walk")).toBe(3);
});

test("the school ages are 6 to 17", () => {
  expect([5, 6, 17, 18].map(isSchoolAge)).toEqual([false, true, true, false]);
});

test("the grade is one per 40 weeks, at most 12", () => {
  expect([0, 39, 40, 79, 80, 440, 479, 480, 1000].map(getGrade)).toEqual([
    1, 1, 2, 2, 3, 12, 12, 12, 12,
  ]);
});

test("the grade rows count the students per grade and order them", () => {
  expect(getGradeRows([])).toEqual({ grades: [], ids: [] });
  expect(
    getGradeRows([
      { id: 5, schoolWeeks: 85 },
      { id: 2, schoolWeeks: 0 },
      { id: 9, schoolWeeks: 85 },
      { id: 1, schoolWeeks: 41 },
    ]),
  ).toEqual({
    grades: [
      { grade: 1, count: 1 },
      { grade: 2, count: 1 },
      { grade: 3, count: 2 },
    ],
    ids: [2, 1, 5, 9],
  });
});

test("the qualification follows the school weeks", () => {
  expect([480, 600, 400, 479, 360, 399, 359, 0].map(getQualification)).toEqual([
    "abitur",
    "abitur",
    "realschule",
    "realschule",
    "hauptschule",
    "hauptschule",
    "none",
    "none",
  ]);
});

test("a school is reachable up to 8 steps from the home, nearest first", () => {
  const near = school("near", { q: 4, r: -4 }, 5, 1);
  const far = school("far", { q: 5, r: -5 }, 5, 0);
  const closer = school("closer", { q: 0, r: -2 }, 5, 2);
  expect(
    getReachableSchools(HOME, [far, near, closer]).map((s) => s.school),
  ).toEqual(["closer", "near"]);
  expect(getReachableSchools(undefined, [near])).toEqual([]);
});

test("equally near schools: the older school comes first", () => {
  const young = school("young", { q: 2, r: 0 }, 5, 5);
  const old = school("old", { q: -2, r: 0 }, 5, 1);
  expect(getReachableSchools(HOME, [young, old]).map((s) => s.school)).toEqual([
    "old",
    "young",
  ]);
});

test("the children count for their nearest reachable school only", () => {
  const a = school("a", { q: 1, r: 0 }, 0, 0);
  const b = school("b", { q: -3, r: 0 }, 0, 1);
  const kids: SchoolChild[] = [
    { id: 1, home: HOME },
    { id: 2, home: HOME },
    { id: 3, home: { q: -3, r: 1 } },
    { id: 4, home: { q: 20, r: 0 } },
    { id: 5, home: undefined },
  ];
  expect(countNearestChildren(kids, [a, b])).toEqual(
    new Map([
      ["a", 2],
      ["b", 1],
    ]),
  );
});

test("the teaching demand counts enrolled children and unplaced children by nearest school", () => {
  const a = school("a", { q: 1, r: 0 }, 10, 0);
  const b = school("b", { q: -2, r: 0 }, 10, 1);
  const kids: SchoolChild[] = [
    { id: 1, home: { q: -1, r: 0 } }, // nearest b, enrolled at a
    { id: 2, home: { q: -1, r: 0 } }, // nearest b, waiting
    { id: 3, home: { q: 1, r: 1 } }, // nearest a, new
    { id: 4, home: { q: -4, r: 0 } }, // enrolled at a, which is out of reach
    { id: 5, home: { q: 20, r: 0 } }, // no school in reach
  ];
  const state = createEnrollments<string>();
  state.enrolled.set(1, { school: "a", order: 0 });
  state.enrolled.set(4, { school: "a", order: 1 });
  state.waiting.set(2, 1);
  expect(countTeachingDemand(kids, [a, b], state)).toEqual(
    new Map([
      ["a", 2],
      ["b", 2],
    ]),
  );
});

test("a child 4 hexes from a school is enrolled, one 5 hexes away has no reachable school", () => {
  const state = createEnrollments<string>();
  const kids: SchoolChild[] = [
    { id: 1, home: { q: -4, r: 0 } },
    { id: 2, home: { q: -5, r: 0 } },
    { id: 3, home: undefined },
  ];
  updateEnrollments(state, kids, [school("s", HOME, 20)], 1);
  expect(enrolledIn(state, 1)).toBe("s");
  expect(getSchoolStatus(state, 1, 10)).toBe("enrolled");
  expect(getSchoolStatus(state, 2, 10)).toBe("noReachableSchool");
  expect(getSchoolStatus(state, 3, 10)).toBe("noReachableSchool");
  expect(state.waiting.size).toBe(0);
});

test("the status is undefined outside the ages 6 to 17", () => {
  const state = createEnrollments<string>();
  updateEnrollments(state, children(1), [school("s", HOME, 20)], 1);
  expect(getSchoolStatus(state, 1, 5)).toBeUndefined();
  expect(getSchoolStatus(state, 1, 6)).toBe("enrolled");
  expect(getSchoolStatus(state, 1, 17)).toBe("enrolled");
  expect(getSchoolStatus(state, 1, 18)).toBeUndefined();
});

test("a full reachable school gives waiting, the longest waiting child gets the next place", () => {
  const state = createEnrollments<string>();
  const s = [school("s", HOME, 1)];
  updateEnrollments(state, children(1, 5), s, 1);
  expect(getSchoolStatus(state, 1, 8)).toBe("enrolled");
  expect(getSchoolStatus(state, 5, 8)).toBe("waiting");
  // a child with a lower ID joins the waitlist later
  updateEnrollments(state, children(1, 5, 3), s, 2);
  expect(getSchoolStatus(state, 3, 8)).toBe("waiting");
  // the place of 1 is free: 5 waited longest, although 3 has the lower ID
  updateEnrollments(state, children(5, 3), s, 3);
  expect(getSchoolStatus(state, 5, 8)).toBe("enrolled");
  expect(getSchoolStatus(state, 3, 8)).toBe("waiting");
  // equal waiting time: the lower ID first
  updateEnrollments(state, children(9, 7), s, 4);
  expect(state.enrolled.has(7)).toBe(true);
  expect(state.enrolled.has(9)).toBe(false);
  expect(state.enrolled.has(5)).toBe(false);
});

test("losing places sends the most recently enrolled children to the waitlist", () => {
  const state = createEnrollments<string>();
  updateEnrollments(state, children(1, 2, 3), [school("s", HOME, 3)], 1);
  expect(state.enrolled.size).toBe(3);
  updateEnrollments(state, children(1, 2, 3), [school("s", HOME, 2)], 2);
  expect([...state.enrolled.keys()]).toEqual([1, 2]);
  expect(state.waiting).toEqual(new Map([[3, 2]]));
  // back to full places: the child returns
  updateEnrollments(state, children(1, 2, 3), [school("s", HOME, 3)], 3);
  expect(state.enrolled.size).toBe(3);
  expect(state.waiting.size).toBe(0);
});

test("a child who loses the place moves to another school with a free place", () => {
  const state = createEnrollments<string>();
  const near = (places: number) => school("near", { q: 1, r: 0 }, places, 0);
  const other = school("other", { q: 0, r: 3 }, 5, 1);
  updateEnrollments(state, children(1, 2), [near(2), other], 1);
  expect(enrolledIn(state, 2)).toBe("near");
  updateEnrollments(state, children(1, 2), [near(1), other], 2);
  expect(enrolledIn(state, 1)).toBe("near");
  expect(enrolledIn(state, 2)).toBe("other");
});

test("the nearest school with a free place wins", () => {
  const state = createEnrollments<string>();
  const nearest = school("nearest", { q: 1, r: 0 }, 1, 1);
  const older = school("older", { q: -1, r: 0 }, 2, 0);
  const far = school("far", { q: 0, r: 4 }, 5, 2);
  updateEnrollments(state, children(1, 2, 3, 4, 5), [nearest, older, far], 1);
  // equally near: the older school first; then the next nearest with a place
  expect([1, 2, 3, 4, 5].map((id) => enrolledIn(state, id))).toEqual([
    "older",
    "older",
    "nearest",
    "far",
    "far",
  ]);
});

test("children who leave or lose their school give up their place", () => {
  const state = createEnrollments<string>();
  const kids = children(1, 2);
  updateEnrollments(state, kids, [school("s", HOME, 5)], 1);
  // 2 is no longer of school age, the school is gone for 1
  updateEnrollments(state, children(1), [], 2);
  expect(state.enrolled.size).toBe(0);
  expect(state.waiting.size).toBe(0);
  updateEnrollments(state, children(1), [school("s", HOME, 0)], 3);
  expect(state.waiting).toEqual(new Map([[1, 3]]));
  // the waiting child moves out of reach
  updateEnrollments(
    state,
    [{ id: 1, home: { q: 9, r: 0 } }],
    [school("s", HOME, 0)],
    4,
  );
  expect(state.waiting.size).toBe(0);
});

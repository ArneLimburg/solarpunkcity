import { expect, test } from "vitest";
import {
  ARCADE_CAPACITY,
  CINEMA_CAPACITY,
  CLUB_CAPACITY,
  CONCERT_HALL_CAPACITY,
  CONCERT_HALL_MIN_AGE,
  THEATER_CAPACITY,
  MUSIC_SCHOOL_CAPACITY,
  MUSIC_SCHOOL_MIN_AGE,
  hasMusicSchoolAudience,
  hasTheaterAudience,
  GARDEN_CAPACITY,
  PLAYGROUND_CAPACITY,
  SPORTS_CAPACITY,
  STAGE_CAPACITY,
  STAGE_MIN_AGE,
  isInNeighborhood,
  wantsVenue,
  hasLeisureFactor,
  NATURE_FOREST_TILES,
  NEIGHBORHOOD_RADIUS,
  countForestTiles,
  createLeisureState,
  updateLeisure,
  type GardenSite,
  type LeisureResident,
} from "../../src/population/leisure";
import type { Hobby } from "../../src/population/residents";

const HOME = { q: 0, r: 0 };

function garden(
  name: string,
  center: { q: number; r: number },
  sequence = 0,
): GardenSite<string> {
  return { garden: name, center, sequence };
}

function residents(
  hobby: Hobby,
  ids: number[],
  home: { q: number; r: number } | null = HOME, // null: unhoused
  age = 30,
): LeisureResident[] {
  return ids.map((id) => ({ id, hobby, age, home: home ?? undefined }));
}

const noGardens: GardenSite<string>[] = [];

const noForest = () => 0;

test("the neighborhood is 4 hexes and the constants are as specified", () => {
  expect(NEIGHBORHOOD_RADIUS).toBe(4);
  expect(GARDEN_CAPACITY).toBe(10);
  expect(NATURE_FOREST_TILES).toBe(6);
});

test("a gardener 4 hexes from a garden has access, one 5 hexes away does not", () => {
  const state = createLeisureState<string>();
  const near = residents("Gardening", [1], { q: 4, r: 0 });
  const far = residents("Gardening", [2], { q: 5, r: 0 });
  const access = updateLeisure(
    state,
    [...near, ...far],
    [garden("g", HOME)],
    noForest,
  );
  expect([...access.keys()]).toEqual([1]);
});

test("the eleventh gardener of a garden has no access", () => {
  const state = createLeisureState<string>();
  const ids = Array.from({ length: 11 }, (_, i) => i + 1);
  const access = updateLeisure(
    state,
    residents("Gardening", ids),
    [garden("g", HOME)],
    noForest,
  );
  expect(access.size).toBe(10);
  expect(access.has(11)).toBe(false);
  expect(access.has(10)).toBe(true);
});

test("a gardener keeps their garden across ticks while it stays valid", () => {
  const state = createLeisureState<string>();
  const first = garden("first", { q: 3, r: 0 }, 0);
  const second = garden("second", { q: 0, r: 1 }, 1);
  // resident 2 is nearest to the second garden, resident 1 only reaches the first
  updateLeisure(
    state,
    [...residents("Gardening", [2]), ...residents("Gardening", [1])],
    [first],
    noForest,
  );
  expect(state.gardens.get(2)).toBe("first");
  // a nearer garden appears: resident 2 keeps the first one
  updateLeisure(state, residents("Gardening", [2]), [first, second], noForest);
  expect(state.gardens.get(2)).toBe("first");
  // the garden vanishes: resident 2 moves to the other one
  updateLeisure(state, residents("Gardening", [2]), [second], noForest);
  expect(state.gardens.get(2)).toBe("second");
  // the resident moves out of reach, then dies, then is unhoused
  updateLeisure(
    state,
    residents("Gardening", [2], { q: 20, r: 0 }),
    [second],
    noForest,
  );
  expect(state.gardens.has(2)).toBe(false);
  updateLeisure(state, residents("Gardening", [2]), [second], noForest);
  updateLeisure(state, [], [second], noForest);
  expect(state.gardens.has(2)).toBe(false);
  updateLeisure(state, residents("Gardening", [2]), [second], noForest);
  updateLeisure(state, residents("Gardening", [2], null), [second], noForest);
  expect(state.gardens.has(2)).toBe(false);
});

test("free places go to the nearest garden, ties to the lower resident ID", () => {
  const state = createLeisureState<string>();
  const near = garden("near", { q: 1, r: 0 }, 1);
  const far = garden("far", { q: 3, r: 0 }, 0);
  const ids = Array.from({ length: 11 }, (_, i) => i + 1);
  // the residents come in reverse order, the lower IDs are served first
  const access = updateLeisure(
    state,
    residents("Gardening", ids).reverse(),
    [far, near],
    noForest,
  );
  expect(access.size).toBe(11);
  expect(state.gardens.get(1)).toBe("near");
  expect(state.gardens.get(10)).toBe("near");
  expect(state.gardens.get(11)).toBe("far");
});

test("equally near gardens: the older garden comes first", () => {
  const state = createLeisureState<string>();
  updateLeisure(
    state,
    residents("Gardening", [1]),
    [garden("young", { q: 2, r: 0 }, 5), garden("old", { q: -2, r: 0 }, 1)],
    noForest,
  );
  expect(state.gardens.get(1)).toBe("old");
});

test("a kept garden that is full is given up", () => {
  const state = createLeisureState<string>();
  const g = garden("g", HOME);
  state.gardens.set(99, "g");
  for (let id = 1; id <= 10; id++) {
    state.gardens.set(id, "g");
  }
  const access = updateLeisure(
    state,
    residents("Gardening", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 99]),
    [g],
    noForest,
  );
  expect(access.size).toBe(10);
});

test("a nature watcher with 6 forest tiles in the neighborhood has access, with 5 not", () => {
  const state = createLeisureState<string>();
  const forest = (count: number) => () => count;
  expect(
    updateLeisure(state, residents("Nature watching", [1]), [], forest(6)).has(
      1,
    ),
  ).toBe(true);
  expect(
    updateLeisure(state, residents("Nature watching", [1]), [], forest(5)).has(
      1,
    ),
  ).toBe(false);
});

test("nature watchers do not use gardens and gardeners do not use the forest", () => {
  const state = createLeisureState<string>();
  const access = updateLeisure(
    state,
    [...residents("Nature watching", [1]), ...residents("Gardening", [2])],
    [garden("g", HOME)],
    () => 100,
  );
  expect([...access.keys()].sort()).toEqual([1, 2]);
  const none = updateLeisure(
    createLeisureState<string>(),
    [...residents("Nature watching", [1]), ...residents("Gardening", [2])],
    [],
    () => 0,
  );
  expect(none.size).toBe(0);
});

test("unhoused residents have no access", () => {
  const state = createLeisureState<string>();
  const access = updateLeisure(
    state,
    [
      ...residents("Gardening", [1], null),
      ...residents("Nature watching", [2], null),
    ],
    [garden("g", HOME)],
    () => 100,
  );
  expect(access.size).toBe(0);
});

test("children of 3 to 17 near a playground have access, a child of 2 and an adult do not", () => {
  const state = createLeisureState<string>();
  const access = updateLeisure(
    state,
    [
      ...residents("Nature watching", [1], HOME, 3),
      ...residents("Nature watching", [2], HOME, 17),
      ...residents("Nature watching", [3], HOME, 2),
      ...residents("Nature watching", [4], HOME, 18),
      ...residents("Nature watching", [5], { q: 5, r: 0 }, 10),
    ],
    noGardens,
    noForest,
    [garden("p", HOME)],
  );
  expect([...access.keys()].sort()).toEqual([1, 2]);
  expect(PLAYGROUND_CAPACITY).toBe(10);
});

test("the eleventh child of a playground has none; children keep it", () => {
  const state = createLeisureState<string>();
  const ids = Array.from({ length: 11 }, (_, i) => i + 1);
  const play = garden("p", HOME);
  const access = updateLeisure(
    state,
    residents("Nature watching", ids, HOME, 8),
    noGardens,
    noForest,
    [play],
  );
  expect(access.size).toBe(10);
  expect(access.has(11)).toBe(false);
  // a child who turns 18 gives the place up
  updateLeisure(
    state,
    residents("Nature watching", [1], HOME, 18),
    [],
    noForest,
    [play],
  );
  expect(state.playgrounds.has(1)).toBe(false);
});

test("a child with a garden but no playground has access through the hobby", () => {
  const state = createLeisureState<string>();
  const access = updateLeisure(
    state,
    residents("Gardening", [1], HOME, 10),
    [garden("g", HOME)],
    noForest,
    [],
  );
  expect([...access.keys()]).toEqual([1]);
});

test("arcade gamers of 13 and older near an arcade have access, others do not", () => {
  const state = createLeisureState<string>();
  const access = updateLeisure(
    state,
    [
      ...residents("Arcade gaming", [1], HOME, 13),
      ...residents("Arcade gaming", [2], HOME, 12),
      ...residents("Nature watching", [3], HOME, 30),
      ...residents("Arcade gaming", [4], { q: 5, r: 0 }, 30),
    ],
    noGardens,
    noForest,
    [],
    [garden("a", HOME)],
  );
  expect([...access.keys()]).toEqual([1]);
  expect(ARCADE_CAPACITY).toBe(10);
});

test("the eleventh visitor of an arcade has none; visitors keep it", () => {
  const state = createLeisureState<string>();
  const ids = Array.from({ length: 11 }, (_, i) => i + 1);
  const arcade = garden("a", HOME);
  const access = updateLeisure(
    state,
    residents("Arcade gaming", ids, HOME, 20),
    noGardens,
    noForest,
    [],
    [arcade],
  );
  expect(access.size).toBe(10);
  expect(access.has(11)).toBe(false);
  // without an arcade nobody has access and the places are released
  expect(
    updateLeisure(
      state,
      residents("Arcade gaming", ids, HOME, 20),
      noGardens,
      noForest,
    ).size,
  ).toBe(0);
  expect(state.arcades.size).toBe(0);
});

test("cinema fans of 6 and older near a cinema have access, others do not", () => {
  const state = createLeisureState<string>();
  const access = updateLeisure(
    state,
    [
      ...residents("Cinema", [1], HOME, 6),
      ...residents("Cinema", [2], HOME, 5),
      ...residents("Arcade gaming", [3], HOME, 30),
      ...residents("Cinema", [4], { q: 5, r: 0 }, 30),
    ],
    noGardens,
    noForest,
    [],
    [],
    [garden("c", HOME)],
  );
  expect([...access.keys()]).toEqual([1]);
  expect(CINEMA_CAPACITY).toBe(50);
});

test("the 51st visitor of a cinema has none; visitors keep it", () => {
  const state = createLeisureState<string>();
  const ids = Array.from({ length: 51 }, (_, i) => i + 1);
  const cinema = garden("c", HOME);
  const access = updateLeisure(
    state,
    residents("Cinema", ids, HOME, 20),
    noGardens,
    noForest,
    [],
    [],
    [cinema],
  );
  expect(access.size).toBe(50);
  expect(access.has(51)).toBe(false);
  // a closed cinema gives no access and releases the places
  expect(
    updateLeisure(
      state,
      residents("Cinema", ids, HOME, 20),
      noGardens,
      noForest,
    ).size,
  ).toBe(0);
  expect(state.cinemas.size).toBe(0);
});

test("sports players of 6 and older near a sports field have access, others do not", () => {
  const state = createLeisureState<string>();
  // the field has radius 1: a home 5 hexes from the center is 4 from the nearest tile
  const field = { ...garden("s", HOME), radius: 1 };
  const access = updateLeisure(
    state,
    [
      ...residents("Sports", [1], { q: 5, r: 0 }, 6),
      ...residents("Sports", [2], HOME, 5),
      ...residents("Gardening", [3], HOME, 30),
      ...residents("Sports", [4], { q: 6, r: 0 }, 30),
    ],
    noGardens,
    noForest,
    [],
    [],
    [],
    [field],
  );
  expect([...access.keys()]).toEqual([1]);
  expect(SPORTS_CAPACITY).toBe(30);
});

test("the 31st visitor of a sports field has none; without a field the places are released", () => {
  const state = createLeisureState<string>();
  const ids = Array.from({ length: 31 }, (_, i) => i + 1);
  const field = garden("s", HOME);
  const access = updateLeisure(
    state,
    residents("Sports", ids, HOME, 20),
    noGardens,
    noForest,
    [],
    [],
    [],
    [field],
  );
  expect(access.size).toBe(30);
  expect(access.has(31)).toBe(false);
  expect(
    updateLeisure(
      state,
      residents("Sports", ids, HOME, 20),
      noGardens,
      noForest,
    ).size,
  ).toBe(0);
  expect(state.sportsFields.size).toBe(0);
});

test("dancers of 18 and older near a running club have access, others do not", () => {
  const state = createLeisureState<string>();
  const access = updateLeisure(
    state,
    [
      ...residents("Dancing", [1], HOME, 18),
      ...residents("Dancing", [2], HOME, 17),
      ...residents("Nature watching", [3], HOME, 30),
    ],
    noGardens,
    noForest,
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [garden("c", HOME)],
  );
  expect([...access.keys()]).toEqual([1]);
  expect(CLUB_CAPACITY).toBe(40);
});

test("a stage gives rock fans of 13 or older access, up to 80 per week", () => {
  const state = createLeisureState<string>();
  const ids = Array.from({ length: 82 }, (_, i) => i + 1);
  const access = updateLeisure(
    state,
    [
      ...residents("Rock music", ids, HOME, 20),
      ...residents("Rock music", [100], HOME, 12),
      ...residents("Classical music", [101], HOME, 30),
    ],
    noGardens,
    noForest,
    [],
    [],
    [],
    [],
    [garden("s", HOME)],
  );
  expect(access.size).toBe(STAGE_CAPACITY);
  expect(access.has(80)).toBe(true);
  expect(access.has(81)).toBe(false);
  expect(access.has(100)).toBe(false);
  expect(access.has(101)).toBe(false);
  expect(STAGE_MIN_AGE).toBe(13);
});

test("a concert hall gives classical fans of 10 or older access, up to 40 per week", () => {
  const state = createLeisureState<string>();
  const ids = Array.from({ length: 42 }, (_, i) => i + 1);
  const access = updateLeisure(
    state,
    [
      ...residents("Classical music", ids, HOME, 10),
      ...residents("Classical music", [100], HOME, 9),
      ...residents("Rock music", [101], HOME, 30),
    ],
    noGardens,
    noForest,
    [],
    [],
    [],
    [],
    [],
    [garden("h", HOME)],
  );
  expect(access.size).toBe(CONCERT_HALL_CAPACITY);
  expect(access.has(41)).toBe(false);
  expect(access.has(100)).toBe(false);
  expect(access.has(101)).toBe(false);
  expect(CONCERT_HALL_MIN_AGE).toBe(10);
});

test("without a running venue the music hobbies have no access", () => {
  const state = createLeisureState<string>();
  expect(
    updateLeisure(
      state,
      [
        ...residents("Rock music", [1], HOME, 20),
        ...residents("Classical music", [2], HOME, 20),
      ],
      noGardens,
      noForest,
    ).size,
  ).toBe(0);
});

test("the 41st visitor of a club has none; without a running club nobody has", () => {
  const state = createLeisureState<string>();
  const ids = Array.from({ length: 41 }, (_, i) => i + 1);
  const access = updateLeisure(
    state,
    residents("Dancing", ids, HOME, 20),
    noGardens,
    noForest,
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [garden("c", HOME)],
  );
  expect(access.size).toBe(40);
  expect(access.has(41)).toBe(false);
  expect(
    updateLeisure(
      state,
      residents("Dancing", ids, HOME, 20),
      noGardens,
      noForest,
    ).size,
  ).toBe(0);
  expect(state.clubs.size).toBe(0);
});

test("wantsVenue and isInNeighborhood decide which venues are needed", () => {
  expect(wantsVenue({ hobby: "Rock music", age: 13 }, "OpenAirStage")).toBe(
    true,
  );
  expect(wantsVenue({ hobby: "Rock music", age: 12 }, "OpenAirStage")).toBe(
    false,
  );
  expect(wantsVenue({ hobby: "Rock music", age: 30 }, "ConcertHall")).toBe(
    false,
  );
  expect(wantsVenue({ hobby: "Classical music", age: 10 }, "ConcertHall")).toBe(
    true,
  );
  expect(isInNeighborhood(HOME, { q: 4, r: 0 })).toBe(true);
  expect(isInNeighborhood(HOME, { q: 5, r: 0 })).toBe(false);
  expect(isInNeighborhood(undefined, HOME)).toBe(false);
  expect(wantsVenue({ hobby: "Dancing", age: 18 }, "Club")).toBe(true);
  expect(wantsVenue({ hobby: "Dancing", age: 17 }, "Club")).toBe(false);
  expect(wantsVenue({ hobby: "Gardening", age: 30 }, "Club")).toBe(false);
});

test("theater goers of 10 and older near a staffed theater have access, others do not", () => {
  const state = createLeisureState<string>();
  const access = updateLeisure(
    state,
    [
      ...residents("Theater", [1], HOME, 10),
      ...residents("Theater", [2], HOME, 9),
      ...residents("Gardening", [3], HOME, 30),
      ...residents("Theater", [4], { q: 5, r: 0 }, 30),
    ],
    noGardens,
    noForest,
    [],
    [],
    [],
    [],
    [],
    [],
    [garden("t", HOME)],
  );
  expect([...access.keys()]).toEqual([1]);
  expect(THEATER_CAPACITY).toBe(40);
});

test("the 41st visitor of a theater has none; without a theater nobody has", () => {
  const state = createLeisureState<string>();
  const ids = Array.from({ length: 41 }, (_, i) => i + 1);
  const access = updateLeisure(
    state,
    residents("Theater", ids, HOME, 20),
    noGardens,
    noForest,
    [],
    [],
    [],
    [],
    [],
    [],
    [garden("t", HOME)],
  );
  expect(access.size).toBe(40);
  expect(access.has(41)).toBe(false);
  const without = updateLeisure(
    state,
    residents("Theater", ids, HOME, 20),
    noGardens,
    noForest,
  );
  expect(without.size).toBe(0);
  expect(state.theaters.size).toBe(0);
});

test("a theater has an audience only with an eligible resident nearby", () => {
  const near = { q: NEIGHBORHOOD_RADIUS, r: 0 };
  const far = { q: NEIGHBORHOOD_RADIUS + 1, r: 0 };
  const audience = (list: LeisureResident[]) => hasTheaterAudience(HOME, list);
  expect(audience(residents("Theater", [1], near, 10))).toBe(true);
  expect(audience(residents("Theater", [1], far, 10))).toBe(false);
  expect(audience(residents("Theater", [1], HOME, 9))).toBe(false);
  expect(audience(residents("Gardening", [1], HOME, 30))).toBe(false);
  expect(audience(residents("Theater", [1], null, 30))).toBe(false);
});

test("a resident with bike reach has access to a garden 8 hexes away, 9 are too far", () => {
  const withReach = (id: number, q: number): LeisureResident => ({
    ...residents("Gardening", [id], { q, r: 0 })[0],
    reach: 8,
  });
  const state = createLeisureState<string>();
  const access = updateLeisure(
    state,
    [
      withReach(1, 8),
      withReach(2, 9),
      ...residents("Gardening", [3], { q: 8, r: 0 }),
    ],
    [garden("g", HOME)],
    noForest,
  );
  expect([...access.keys()]).toEqual([1]);
  // the garden is kept while the reach lasts and given up without it
  expect(state.gardens.get(1)).toBe("g");
  updateLeisure(
    state,
    residents("Gardening", [1], { q: 8, r: 0 }),
    [garden("g", HOME)],
    noForest,
  );
  expect(state.gardens.size).toBe(0);
});

test("the reach counts for theaters and venues but not for nature watching", () => {
  const far = { q: 8, r: 0 };
  const [theaterGoer] = residents("Theater", [1], far, 10);
  expect(hasTheaterAudience(HOME, [theaterGoer])).toBe(false);
  expect(hasTheaterAudience(HOME, [{ ...theaterGoer, reach: 8 }])).toBe(true);
  expect(isInNeighborhood(far, HOME)).toBe(false);
  expect(isInNeighborhood(far, HOME, 8)).toBe(true);
  const [watcher] = residents("Nature watching", [2], far, 30);
  const state = createLeisureState<string>();
  const forest = (home: { q: number; r: number }) => (home.q === 0 ? 6 : 0);
  expect(
    updateLeisure(state, [{ ...watcher, reach: 8 }], noGardens, forest).size,
  ).toBe(0);
});

// one week of a stadium; running false: understaffed or without energy
function stadiumWeek(
  state: ReturnType<typeof createLeisureState<string>>,
  people: LeisureResident[],
  week: number,
  running = true,
) {
  return updateLeisure(
    state,
    people,
    noGardens,
    noForest,
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [{ ...garden("st", HOME), running }],
    week,
  );
}

test("a stadium gives fans access in their four-week block and one week after it", () => {
  const state = createLeisureState<string>();
  const people = [
    ...residents("Sports", [1], HOME, 6),
    ...residents("Sports", [2], HOME, 5),
    ...residents("Rock music", [3], HOME, 13),
    ...residents("Rock music", [4], HOME, 12),
  ];
  const access = Array.from({ length: 9 }, (_, week) =>
    [...stadiumWeek(state, people, week).keys()].sort(),
  );
  // matches in weeks 0-3: only sports fans (week 4 is the extra week)
  for (const week of [0, 1, 2, 3]) expect(access[week]).toEqual([1]);
  // concerts in weeks 4-7: rock fans, sports fans keep access in week 4 only
  expect(access[4]).toEqual([1, 3]);
  for (const week of [5, 6, 7]) expect(access[week]).toEqual([3]);
  // matches again in week 8: rock fans keep access one more week
  expect(access[8]).toEqual([1, 3]);
});

test("a stadium that stops holding events gives access for two more weeks only", () => {
  const state = createLeisureState<string>();
  const people = residents("Sports", [1], HOME, 20);
  expect(stadiumWeek(state, people, 2).has(1)).toBe(true);
  expect(stadiumWeek(state, people, 3, false).has(1)).toBe(true);
  expect(stadiumWeek(state, people, 4, false).has(1)).toBe(false);
});

test("a stadium that is not running gives no new access", () => {
  const state = createLeisureState<string>();
  const people = [
    ...residents("Sports", [1], HOME, 20),
    ...residents("Rock music", [2], HOME, 20),
  ];
  expect(stadiumWeek(state, people, 2, false).size).toBe(0);
  expect(stadiumWeek(state, people, 3, false).size).toBe(0);
  expect(state.matches.size).toBe(0);
});

test("a stadium holds 200 visitors per event", () => {
  const state = createLeisureState<string>();
  const ids = Array.from({ length: 202 }, (_, i) => i + 1);
  const access = stadiumWeek(state, residents("Sports", ids, HOME, 20), 0);
  expect(access.size).toBe(200);
  expect(access.has(200)).toBe(true);
  expect(access.has(201)).toBe(false);
});

test("a removed stadium is forgotten", () => {
  const state = createLeisureState<string>();
  stadiumWeek(state, residents("Sports", [1], HOME, 20), 0);
  expect(state.stadiumEvents.size).toBe(1);
  expect(
    updateLeisure(
      state,
      residents("Sports", [1], HOME, 20),
      noGardens,
      noForest,
    ).size,
  ).toBe(0);
  expect(state.stadiumEvents.size).toBe(0);
});

test("wantsVenue needs sports or rock fans for a stadium", () => {
  expect(wantsVenue({ hobby: "Sports", age: 6 }, "Stadium")).toBe(true);
  expect(wantsVenue({ hobby: "Sports", age: 5 }, "Stadium")).toBe(false);
  expect(wantsVenue({ hobby: "Rock music", age: 13 }, "Stadium")).toBe(true);
  expect(wantsVenue({ hobby: "Rock music", age: 12 }, "Stadium")).toBe(false);
  expect(wantsVenue({ hobby: "Cinema", age: 30 }, "Stadium")).toBe(false);
});

test("the leisure factor leaves out children under 3", () => {
  expect(hasLeisureFactor(2)).toBe(false);
  expect(hasLeisureFactor(3)).toBe(true);
});

const withDemand = (
  people: LeisureResident[],
  demand: number,
): LeisureResident[] => people.map((person) => ({ ...person, demand }));

const timeOf = (state: ReturnType<typeof createLeisureState<string>>) => {
  return (
    people: LeisureResident[],
    sites: GardenSite<string>[],
    forest: (home: { q: number; r: number }) => number = noForest,
  ) => updateLeisure(state, people, sites, forest);
};

test("a resident uses their demand of the time of a site", () => {
  const update = timeOf(createLeisureState<string>());
  const time = update(withDemand(residents("Gardening", [1, 2]), 0.5), [
    garden("g", HOME),
  ]);
  expect([...time]).toEqual([
    [1, 0.5],
    [2, 0.5],
  ]);
});

test("a site fills up in time: the last resident gets only the rest", () => {
  const update = timeOf(createLeisureState<string>());
  const ids = Array.from({ length: 11 }, (_, i) => i + 1);
  // 11 residents with 0.95 each against 10 resident-weeks: the 11th gets 0.5
  const time = update(withDemand(residents("Gardening", ids), 0.95), [
    garden("g", HOME),
  ]);
  expect(time.get(10)).toBeCloseTo(0.95);
  expect(time.get(11)).toBeCloseTo(0.5);
  const full = update(withDemand(residents("Gardening", ids), 1), [
    garden("g", HOME),
  ]);
  expect(full.get(10)).toBe(1);
  expect(full.has(11)).toBe(false);
});

test("residents who keep a site are topped up before newcomers", () => {
  const state = createLeisureState<string>();
  const update = timeOf(state);
  const site = garden("g", HOME);
  const ids = Array.from({ length: 11 }, (_, i) => i + 1);
  // every resident has demand 0.5 in week 1: all 11 fit (5.5 of 10)
  update(withDemand(residents("Gardening", ids), 0.5), [site]);
  // in week 2 the demand is 1: 10 resident-weeks, the kept ones first
  const time = update(withDemand(residents("Gardening", ids), 1), [site]);
  expect(time.get(1)).toBe(1);
  expect(time.get(9)).toBe(1);
  expect(time.get(10)).toBe(1);
  expect(time.has(11)).toBe(false);
  expect(state.gardens.has(11)).toBe(false);
});

test("a kept resident is served before newcomers", () => {
  const state = createLeisureState<string>();
  const update = timeOf(state);
  const site = garden("g", HOME);
  update(withDemand(residents("Gardening", [11]), 1), [site]);
  expect(state.gardens.get(11)).toBe("g");
  // the kept resident is served first and uses 1, the newcomers share the 9
  // that are left
  const ids = Array.from({ length: 10 }, (_, i) => i + 1);
  const time = update(withDemand(residents("Gardening", [...ids, 11]), 1), [
    site,
  ]);
  expect(time.get(11)).toBe(1);
  expect(time.has(10)).toBe(false);
  // a kept resident with a higher ID is still served before the newcomers
  const crowded = createLeisureState<string>();
  crowded.gardens.set(12, "g");
  const result = updateLeisure(
    crowded,
    [
      ...withDemand(residents("Gardening", ids), 1),
      ...withDemand(residents("Gardening", [12]), 1),
    ],
    [site],
    noForest,
  );
  expect(result.size).toBe(10);
  expect(result.get(12)).toBe(1);
  expect(result.has(10)).toBe(false);
});

test("a newcomer takes the nearest site that has any time left", () => {
  const update = timeOf(createLeisureState<string>());
  const near = garden("near", { q: 1, r: 0 }, 1);
  const far = garden("far", { q: 3, r: 0 }, 0);
  const ids = Array.from({ length: 11 }, (_, i) => i + 1);
  // the near garden has 0.5 left for resident 11, who gets only that
  const people = [
    ...withDemand(residents("Gardening", ids.slice(0, 10)), 0.95),
    ...withDemand(residents("Gardening", [11]), 1),
  ];
  const time = update(people, [near, far]);
  expect(time.get(11)).toBeCloseTo(0.5);
  const third = update(
    [...people, ...withDemand(residents("Gardening", [12]), 1)],
    [near, far],
  );
  expect(third.get(12)).toBe(1);
});

test("residents with no demand keep their site and use no time", () => {
  const state = createLeisureState<string>();
  const update = timeOf(state);
  const time = update(withDemand(residents("Gardening", [1]), 0), [
    garden("g", HOME),
  ]);
  expect(time.get(1)).toBe(0);
  expect(state.gardens.get(1)).toBe("g");
  const again = update(withDemand(residents("Gardening", [1]), 0), [
    garden("g", HOME),
  ]);
  expect(again.get(1)).toBe(0);
});

test("nature watching fills the whole remaining time", () => {
  const update = timeOf(createLeisureState<string>());
  const time = update(
    withDemand(residents("Nature watching", [1, 2]), 0.7),
    [],
    () => 100,
  );
  expect([...time]).toEqual([
    [1, 0.7],
    [2, 0.7],
  ]);
});

test("the time of several offers adds up to at most the demand", () => {
  const update = timeOf(createLeisureState<string>());
  // a child with the hobby gardening uses the garden and the playground
  const child = withDemand(residents("Gardening", [1], HOME, 10), 0.8);
  const time = update(child, [garden("g", HOME)], noForest);
  expect(time.get(1)).toBe(0.8);
  const both = updateLeisure(
    createLeisureState<string>(),
    withDemand(residents("Gardening", [1], HOME, 10), 0.8),
    [garden("g", HOME)],
    noForest,
    [garden("p", HOME)],
  );
  expect(both.get(1)).toBe(0.8);
});

test("the stadium counts its capacity in time", () => {
  const state = createLeisureState<string>();
  const ids = Array.from({ length: 202 }, (_, i) => i + 1);
  const time = stadiumWeek(
    state,
    withDemand(residents("Sports", ids, HOME, 20), 0.5),
    0,
  );
  // 200 resident-weeks hold 400 residents with 0.5
  expect(time.size).toBe(202);
  expect(time.get(202)).toBe(0.5);
});

test("the forest tiles of the neighborhood are the 61 tiles within 4 hexes", () => {
  const visited: string[] = [];
  const count = countForestTiles({ q: 2, r: -1 }, ({ q, r }) => {
    visited.push(`${q},${r}`);
    return q === 2 && r === -1;
  });
  expect(count).toBe(1);
  expect(new Set(visited).size).toBe(61);
  expect(visited).toContain("6,-1");
  expect(visited).not.toContain("7,-1");
  expect(visited).not.toContain("6,2");
});

const FAR = { q: 30, r: 0 };

test("the report counts served, without a site in reach and with all sites full", () => {
  const state = createLeisureState<string>();
  const near = residents(
    "Gardening",
    Array.from({ length: 11 }, (_, i) => i + 1),
  );
  const far = residents("Gardening", [20, 21], FAR);
  updateLeisure(state, [...near, ...far], [garden("g", HOME)], noForest);
  expect(state.report.offers).toEqual([
    {
      offer: "Gardening",
      eligible: 13,
      served: 10,
      partly: 0,
      without: 3,
      noSite: 2,
      full: 1,
      unstaffed: 0,
      used: 10,
      capacity: GARDEN_CAPACITY,
    },
  ]);
  expect(state.report.sites).toEqual([
    {
      offer: "Gardening",
      garden: "g",
      used: 10,
      capacity: GARDEN_CAPACITY,
    },
  ]);
});

test("a resident who gets only part of their time is served partly", () => {
  const state = createLeisureState<string>();
  const gardeners = residents(
    "Gardening",
    Array.from({ length: 17 }, (_, i) => i + 1),
  ).map((resident) => ({ ...resident, demand: 0.6 }));
  updateLeisure(state, gardeners, [garden("g", HOME)], noForest);
  const [report] = state.report.offers;
  expect(report).toMatchObject({ served: 16, partly: 1, without: 0 });
  expect(report.used).toBeCloseTo(10);
});

test("a resident without leisure time is served and unhoused residents do not count", () => {
  const state = createLeisureState<string>();
  updateLeisure(
    state,
    [
      ...residents("Gardening", [1]).map((r) => ({ ...r, demand: 0 })),
      ...residents("Gardening", [2], null),
    ],
    [],
    noForest,
  );
  expect(state.report.offers).toMatchObject([
    { offer: "Gardening", eligible: 1, served: 1, without: 0 },
  ]);
});

test("the report lists the offers in hobby order and playgrounds last", () => {
  const state = createLeisureState<string>();
  updateLeisure(
    state,
    [
      ...residents("Nature watching", [1]),
      ...residents("Gardening", [2], HOME, 5),
      ...residents("Theater", [3]),
    ],
    [garden("g", HOME)],
    noForest,
    [garden("p", HOME)],
  );
  expect(state.report.offers.map(({ offer }) => offer)).toEqual([
    "Gardening",
    "Nature watching",
    "Theater",
    "Playground",
  ]);
  expect(state.report.offers[3]).toMatchObject({ eligible: 1, served: 1 });
  expect(state.report.sites.map(({ offer }) => offer)).toEqual([
    "Gardening",
    "Playground",
  ]);
});

test("nature watchers with too little forest are without leisure and have no site", () => {
  const state = createLeisureState<string>();
  const watchers = [
    ...residents("Nature watching", [1], HOME),
    ...residents("Nature watching", [2], FAR),
  ];
  updateLeisure(state, watchers, [], (home) =>
    home === HOME ? NATURE_FOREST_TILES : 0,
  );
  expect(state.report.offers).toMatchObject([
    { offer: "Nature watching", served: 1, without: 1, noSite: 1, full: 0 },
  ]);
});

test("a theater goer with only an unstaffed theater in reach lacks actors", () => {
  const state = createLeisureState<string>();
  const goers = [
    ...residents("Theater", [1], HOME),
    ...residents("Theater", [2], FAR),
  ];
  const idle = [garden("idle", { q: 2, r: 0 })];
  updateLeisure(
    state,
    goers,
    [],
    noForest,
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    0,
    idle,
  );
  expect(state.report.offers).toMatchObject([
    { offer: "Theater", without: 2, unstaffed: 1, noSite: 1, full: 0 },
  ]);
  expect(state.report.unstaffed).toEqual(["idle"]);
});

const musicSchools = (
  state: ReturnType<typeof createLeisureState<string>>,
  list: LeisureResident[],
  open: GardenSite<string>[],
  idle: GardenSite<string>[] = [],
) =>
  updateLeisure(
    state,
    list,
    [],
    noForest,
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    0,
    [],
    open,
    idle,
  );

test("music learners of 6 and older near a staffed music school are served, others are not", () => {
  const state = createLeisureState<string>();
  const access = musicSchools(
    state,
    [
      ...residents("Making music", [1], HOME, 6),
      ...residents("Making music", [2], HOME, 5),
      ...residents("Making music", [3], HOME, 80),
      ...residents("Gardening", [4], HOME, 30),
      ...residents("Making music", [5], { q: 5, r: 0 }, 30),
    ],
    [garden("m", HOME)],
  );
  expect([...access.keys()]).toEqual([1, 3]);
  expect(
    state.report.offers.find(({ offer }) => offer === "Making music"),
  ).toMatchObject({ eligible: 3, served: 2, without: 1, noSite: 1 });
  expect(MUSIC_SCHOOL_MIN_AGE).toBe(6);
  expect(MUSIC_SCHOOL_CAPACITY).toBe(20);
  expect(state.musicSchools.size).toBe(2);
});

test("the 21st learner of a music school has none", () => {
  const state = createLeisureState<string>();
  const ids = Array.from({ length: 21 }, (_, i) => i + 1);
  const access = musicSchools(state, residents("Making music", ids, HOME, 20), [
    garden("m", HOME),
  ]);
  expect(access.size).toBe(20);
  expect(access.has(21)).toBe(false);
  expect(state.report.offers).toMatchObject([
    { offer: "Making music", without: 1, full: 1, unstaffed: 0, used: 20 },
  ]);
});

test("learners with only an unstaffed music school in reach count as unstaffed", () => {
  const state = createLeisureState<string>();
  musicSchools(
    state,
    [
      ...residents("Making music", [1], HOME),
      ...residents("Making music", [2], FAR),
    ],
    [],
    [garden("idle", { q: 2, r: 0 })],
  );
  expect(state.report.offers).toMatchObject([
    { offer: "Making music", without: 2, unstaffed: 1, noSite: 1, full: 0 },
  ]);
  expect(state.report.unstaffed).toEqual(["idle"]);
});

test("a music school has an audience only with an eligible resident nearby", () => {
  const near = { q: NEIGHBORHOOD_RADIUS, r: 0 };
  const far = { q: NEIGHBORHOOD_RADIUS + 1, r: 0 };
  const audience = (list: LeisureResident[]) =>
    hasMusicSchoolAudience(HOME, list);
  expect(audience(residents("Making music", [1], near, 6))).toBe(true);
  expect(audience(residents("Making music", [1], far, 6))).toBe(false);
  expect(audience(residents("Making music", [1], HOME, 5))).toBe(false);
  expect(audience(residents("Theater", [1], HOME, 30))).toBe(false);
});

test("in a match week the stadium site serves sports fans and rock fans have no site", () => {
  const state = createLeisureState<string>();
  updateLeisure(
    state,
    [...residents("Sports", [1]), ...residents("Rock music", [2])],
    [],
    noForest,
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [],
    [garden("s", HOME)],
    0,
  );
  expect(state.report.offers).toMatchObject([
    { offer: "Sports", served: 1 },
    { offer: "Rock music", served: 0, without: 1, noSite: 1 },
  ]);
  expect(state.report.sites.map(({ offer }) => offer)).toEqual(["Sports"]);
});

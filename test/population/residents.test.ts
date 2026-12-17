import { expect, test } from "vitest";
import { ageInWeek } from "../../src/engine/calendar";
import {
  CLOTHING_COLORS,
  FIRST_NAMES,
  HOBBY_POOL,
  HOBBY_THRESHOLDS,
  LAST_NAMES,
  addResident,
  MAX_AGE,
  MIN_AGE,
  SKIN_TONES,
  createRoster,
  pickHobby,
  random,
  removeResidents,
  syncRoster,
} from "../../src/population/residents";

test("removeResidents removes by ID and keeps the others", () => {
  const roster = createRoster(1);
  syncRoster(roster, 4);
  const [a, b, c, d] = roster.residents;
  removeResidents(roster, [b.id, c.id]);
  expect(roster.residents).toEqual([a, d]);
  syncRoster(roster, 3);
  expect(roster.residents.map(({ id }) => id)).toEqual([a.id, d.id, 5]);
});

test("a roster grows, shrinks the newest first and never reuses an ID", () => {
  const roster = createRoster(42);
  const first = syncRoster(roster, 5);
  expect(first.map((resident) => resident.id)).toEqual([1, 2, 3, 4, 5]);
  for (const { clothing, skin } of first) {
    expect(CLOTHING_COLORS).toContain(clothing);
    expect(SKIN_TONES).toContain(skin);
  }

  const shrunk = syncRoster(roster, 2);
  expect(shrunk).toEqual(first.slice(0, 2));

  const regrown = syncRoster(roster, 4);
  expect(regrown.slice(0, 2)).toEqual(first.slice(0, 2));
  expect(regrown.map((resident) => resident.id)).toEqual([1, 2, 6, 7]);
});

test("a roster is reproducible from its seed and uses the whole palettes", () => {
  const a = syncRoster(createRoster(7), 200);
  const b = syncRoster(createRoster(7), 200);
  expect(a).toEqual(b);
  expect(new Set(a.map((resident) => resident.clothing)).size).toBe(
    CLOTHING_COLORS.length,
  );
  expect(new Set(a.map((resident) => resident.skin)).size).toBe(
    SKIN_TONES.length,
  );
});

test("every resident has a hobby, resident 1 gardens and the hobby never changes", () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const roster = createRoster(seed);
    expect(syncRoster(roster, 1)[0].hobby).toBe("Gardening");
  }
  const roster = createRoster(11);
  const first = syncRoster(roster, 50);
  for (const { hobby } of first) {
    expect(["Gardening", "Nature watching"]).toContain(hobby);
  }
  expect(new Set(first.map((resident) => resident.hobby)).size).toBe(2);
  syncRoster(roster, 10);
  const regrown = syncRoster(roster, 30);
  expect(regrown.slice(0, 10)).toEqual(first.slice(0, 10));
  const again = syncRoster(createRoster(11), 50);
  expect(again.map((resident) => resident.hobby)).toEqual(
    first.map((resident) => resident.hobby),
  );
});

test("Arcade gaming is only drawn once the arcade is unlocked, with the pool weights", () => {
  const locked = syncRoster(createRoster(3), 300);
  expect(locked.map((resident) => resident.hobby)).not.toContain(
    "Arcade gaming",
  );
  // existing residents keep their hobby when later ones draw with the arcade
  const roster = createRoster(3);
  const before = syncRoster(roster, 100).map((r) => r.hobby);
  const after = syncRoster(roster, 1100, 0, () => true);
  expect(after.slice(0, 100).map((r) => r.hobby)).toEqual(before);
  expect(before).not.toContain("Arcade gaming");
  const share = (hobby: string) =>
    after.slice(100).filter((r) => r.hobby === hobby).length / 1000;
  // weights 2, 2, 1, 2, 2, 1, 1, 1, 1, 2 of 15
  expect(share("Gardening")).toBeCloseTo(2 / 15, 1);
  expect(share("Nature watching")).toBeCloseTo(2 / 15, 1);
  expect(share("Arcade gaming")).toBeCloseTo(1 / 15, 1);
  expect(share("Cinema")).toBeCloseTo(2 / 15, 1);
  expect(share("Sports")).toBeCloseTo(2 / 15, 1);
  expect(share("Rock music")).toBeCloseTo(1 / 15, 1);
  expect(share("Classical music")).toBeCloseTo(1 / 15, 1);
  expect(share("Theater")).toBeCloseTo(1 / 15, 1);
  expect(share("Dancing")).toBeCloseTo(1 / 15, 1);
  expect(share("Making music")).toBeCloseTo(2 / 15, 1);
});

test("Making music is only drawn while a music school stands, with weight 2", () => {
  expect(HOBBY_POOL.find(({ hobby }) => hobby === "Making music")).toEqual({
    hobby: "Making music",
    weight: 2,
    minAge: 6,
    building: "MusicSchool",
  });
  const only = (type: string) => (candidate: string) => candidate === type;
  expect(pickHobby(0.99, () => false)).not.toBe("Making music");
  expect(pickHobby(0.99, only("Cinema"))).not.toBe("Making music");
  expect(pickHobby(0.99, only("MusicSchool"))).toBe("Making music");
  const draw = (finished: string[]) =>
    syncRoster(createRoster(5), 600, 0, (type) => finished.includes(type)).map(
      (resident) => resident.hobby,
    );
  expect(draw([])).not.toContain("Making music");
  expect(draw(["MusicSchool"])).toContain("Making music");
});

test("Cinema is only drawn once the cinema is unlocked, with weight 2", () => {
  expect(HOBBY_POOL.find(({ hobby }) => hobby === "Cinema")).toEqual({
    hobby: "Cinema",
    weight: 2,
    minAge: 6,
    building: "Cinema",
  });
  const withoutCinema = syncRoster(
    createRoster(5),
    300,
    0,
    (type) => type !== "Cinema",
  ).map((resident) => resident.hobby);
  expect(withoutCinema).not.toContain("Cinema");
  expect(withoutCinema).toContain("Arcade gaming");
});

test("Sports is only drawn once the sports field is unlocked", () => {
  const draw = (unlocked: string[]) =>
    syncRoster(createRoster(5), 600, 0, (type) => unlocked.includes(type)).map(
      (resident) => resident.hobby,
    );
  expect(draw([])).not.toContain("Sports");
  expect(draw(["SportsField"])).toContain("Sports");
});

test("Theater is only drawn once planks are achieved, with weight 1", () => {
  const onlyTheater = (type: string) => type === "Theater";
  const noPlanks = (type: string) =>
    type !== "Theater" && type !== "RetroArcade";
  expect(HOBBY_POOL.find((e) => e.hobby === "Theater")).toEqual({
    hobby: "Theater",
    weight: 1,
    minAge: 10,
    building: "Theater",
  });
  const locked = syncRoster(createRoster(5), 300, 0, noPlanks);
  expect(locked.map((resident) => resident.hobby)).not.toContain("Theater");
  const open = syncRoster(createRoster(5), 600, 0, () => true);
  expect(open.map((resident) => resident.hobby)).toContain("Theater");
  expect(pickHobby(0.75, () => true)).toBe("Theater");
  expect(pickHobby(0.99, onlyTheater)).toBe("Theater");
});

test("Dancing is only drawn once the club is unlocked, with weight 1", () => {
  expect(HOBBY_POOL.find(({ hobby }) => hobby === "Dancing")).toEqual({
    hobby: "Dancing",
    weight: 1,
    minAge: 18,
    building: "Club",
  });
  const draw = (unlocked: string[]) =>
    syncRoster(createRoster(5), 600, 0, (type) => unlocked.includes(type)).map(
      (resident) => resident.hobby,
    );
  expect(draw([])).not.toContain("Dancing");
  expect(draw(["Club"])).toContain("Dancing");
});

test("pickHobby weights the offered hobbies over the unit interval", () => {
  const open = () => true;
  expect(pickHobby(0, open)).toBe("Gardening");
  // cumulative weights 2, 4, 5, 7, 9, 10, 11, 12, 13, 15 of 15
  expect(pickHobby(0.13, open)).toBe("Gardening");
  expect(pickHobby(0.14, open)).toBe("Nature watching");
  expect(pickHobby(0.26, open)).toBe("Nature watching");
  expect(pickHobby(0.27, open)).toBe("Arcade gaming");
  expect(pickHobby(0.33, open)).toBe("Arcade gaming");
  expect(pickHobby(0.34, open)).toBe("Cinema");
  expect(pickHobby(0.46, open)).toBe("Cinema");
  expect(pickHobby(0.47, open)).toBe("Sports");
  expect(pickHobby(0.59, open)).toBe("Sports");
  expect(pickHobby(0.6, open)).toBe("Rock music");
  expect(pickHobby(0.66, open)).toBe("Rock music");
  expect(pickHobby(0.67, open)).toBe("Classical music");
  expect(pickHobby(0.73, open)).toBe("Classical music");
  expect(pickHobby(0.74, open)).toBe("Theater");
  expect(pickHobby(0.79, open)).toBe("Theater");
  expect(pickHobby(0.8, open)).toBe("Dancing");
  expect(pickHobby(0.86, open)).toBe("Dancing");
  expect(pickHobby(0.87, open)).toBe("Making music");
  expect(pickHobby(0.99, open)).toBe("Making music");
  expect(pickHobby(0.99, () => false)).toBe("Nature watching");
  expect(pickHobby(0.99, () => false)).not.toBe("Theater");
  // each music hobby needs its own venue type
  const only = (type: string) => (candidate: string) => candidate === type;
  expect(pickHobby(0.99, only("Club"))).toBe("Dancing");
  expect(pickHobby(0.99, only("ConcertHall"))).toBe("Classical music");
});

test("Rock music belongs to the club and needs a finished club", () => {
  expect(HOBBY_POOL.find(({ hobby }) => hobby === "Rock music")).toEqual({
    hobby: "Rock music",
    weight: 1,
    minAge: 13,
    building: "Club",
  });
  const draw = (finished: string[]) =>
    syncRoster(createRoster(5), 600, 0, (type) => finished.includes(type)).map(
      (resident) => resident.hobby,
    );
  // an open-air stage alone, or a club that is not finished, offers neither
  expect(draw(["OpenAirStage"])).not.toContain("Rock music");
  expect(draw([])).not.toContain("Rock music");
  expect(draw([])).not.toContain("Dancing");
  const withClub = draw(["Club"]);
  expect(withClub).toContain("Rock music");
  expect(withClub).toContain("Dancing");
});

test("hobbies stay when the last club is gone later", () => {
  const roster = createRoster(5);
  const before = syncRoster(roster, 600, 0, () => true).map((r) => r.hobby);
  expect(before).toContain("Rock music");
  const after = syncRoster(roster, 900, 0, () => false);
  expect(after.slice(0, 600).map((r) => r.hobby)).toEqual(before);
  expect(after.slice(600).map((r) => r.hobby)).not.toContain("Rock music");
});

test("residents get a name and a starting age once, for good", () => {
  const roster = createRoster(5);
  const first = syncRoster(roster, 30);
  for (const { name, age } of first) {
    const [given, family, ...rest] = name.split(" ");
    expect(FIRST_NAMES).toContain(given);
    expect(LAST_NAMES).toContain(family);
    expect(rest).toEqual([]);
    expect(Number.isInteger(age)).toBe(true);
    expect(age).toBeGreaterThanOrEqual(MIN_AGE);
    expect(age).toBeLessThanOrEqual(MAX_AGE);
  }
  expect(new Set(first.map(({ name }) => name)).size).toBeGreaterThan(10);
  expect(new Set(first.map(({ age }) => age)).size).toBeGreaterThan(5);
  // they stay the same when others leave and arrive
  syncRoster(roster, 10);
  expect(syncRoster(roster, 30).slice(0, 10)).toEqual(first.slice(0, 10));
});

test("residents are as old as generated on the day of joining, starting settlers and newcomers", () => {
  const roster = createRoster(11);
  const starters = syncRoster(roster, 20, 0);
  for (const { age, birthDate } of starters) {
    expect(ageInWeek(birthDate, 0)).toBe(age);
  }
  const all = syncRoster(roster, 40, 37);
  for (const { age, birthDate } of all.slice(20)) {
    expect(ageInWeek(birthDate, 37)).toBe(age);
  }
});

test("birth dates are deterministic for a seed and do not change over ticks", () => {
  const a = syncRoster(createRoster(9), 30, 5);
  const b = syncRoster(createRoster(9), 30, 5);
  expect(a.map(({ birthDate }) => birthDate)).toEqual(
    b.map(({ birthDate }) => birthDate),
  );
  expect(new Set(a.map(({ birthDate }) => birthDate)).size).toBeGreaterThan(20);
  const roster = createRoster(9);
  const first = syncRoster(roster, 10, 0);
  const later = syncRoster(roster, 10, 99);
  expect(later).toEqual(first);
});

test("random numbers are in [0, 1) and differ per seed", () => {
  const owner = { seed: 1 };
  const values = Array.from({ length: 100 }, () => random(owner));
  expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
  expect(Math.max(...values)).toBeLessThan(1);
  expect(random({ seed: 1 })).not.toBe(random({ seed: 2 }));
});

test("pickHobby only offers hobbies that fit the age", () => {
  const draws = Array.from({ length: 200 }, (_, i) => i / 200);
  const hobbies = (age: number) =>
    new Set(draws.map((value) => pickHobby(value, () => true, age)));
  expect(hobbies(0)).toEqual(new Set(["Gardening", "Nature watching"]));
  for (const hobby of [
    "Classical music",
    "Theater",
    "Arcade gaming",
    "Rock music",
    "Dancing",
  ] as const) {
    expect(hobbies(8)).not.toContain(hobby);
  }
  expect(hobbies(8)).toContain("Cinema");
  expect(hobbies(8)).toContain("Sports");
  expect(hobbies(18)).toEqual(new Set(HOBBY_POOL.map(({ hobby }) => hobby)));
});

test("HOBBY_THRESHOLDS are the minimum ages above 0", () => {
  expect(HOBBY_THRESHOLDS).toEqual([6, 10, 13, 18]);
});

test("a newborn only draws hobbies without a minimum age", () => {
  const roster = createRoster(3);
  for (let i = 0; i < 100; i++) {
    const child = addResident(roster, 0, [1], () => true);
    expect(["Gardening", "Nature watching"]).toContain(child.hobby);
  }
});

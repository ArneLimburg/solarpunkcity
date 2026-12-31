import { beforeEach, expect, test, vi } from "vitest";
import {
  INITIAL_ACHIEVED,
  getLock,
  getLockReason,
  isUnlocked,
  type Resource,
} from "../../src/engine/achievements";
import {
  STADIUM_MIN_ROCK_FANS,
  STADIUM_MIN_SPORTS_FANS,
  hasStadiumAudience,
} from "../../src/population/stadium";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

const fans = (hobby: string, count: number) =>
  Array.from({ length: count }, () => ({ hobby }));

const resourcesAchieved = new Set<Resource>([
  ...INITIAL_ACHIEVED,
  "planks",
  "energy",
  "steel",
  "concrete",
]);

test("the audience is 3 rock fans or 36 sports fans", () => {
  expect(STADIUM_MIN_ROCK_FANS).toBe(3);
  expect(STADIUM_MIN_SPORTS_FANS).toBe(36);
  expect(hasStadiumAudience(fans("Rock music", 2))).toBe(false);
  expect(hasStadiumAudience(fans("Sports", 35))).toBe(false);
  expect(hasStadiumAudience(fans("Rock music", 3))).toBe(true);
  expect(hasStadiumAudience(fans("Sports", 36))).toBe(true);
  expect(
    hasStadiumAudience([...fans("Rock music", 2), ...fans("Sports", 35)]),
  ).toBe(false);
});

test("the stadium is unlocked by resources and audience, other types by resources", () => {
  expect(isUnlocked("Stadium", resourcesAchieved, false)).toBe(false);
  expect(isUnlocked("Stadium", resourcesAchieved, true)).toBe(true);
  expect(isUnlocked("Stadium", new Set(INITIAL_ACHIEVED), true)).toBe(false);
  expect(isUnlocked("Club", resourcesAchieved, false)).toBe(true);
});

test("the lock names the missing resources and the missing audience", () => {
  const start = new Set<Resource>(INITIAL_ACHIEVED);
  expect(getLock("Stadium", resourcesAchieved, false)).toEqual({
    resources: [],
    audience: true,
  });
  const noConcrete = new Set<Resource>(resourcesAchieved);
  noConcrete.delete("concrete");
  expect(getLock("Stadium", noConcrete, true)).toEqual({
    resources: ["concrete"],
    audience: false,
  });
  expect(isUnlocked("Stadium", noConcrete, true)).toBe(false);
  expect(getLock("Stadium", start, false)).toEqual({
    resources: ["planks", "steel", "concrete", "energy"],
    audience: true,
  });
  expect(getLock("Stadium", start, true)).toEqual({
    resources: ["planks", "steel", "concrete", "energy"],
    audience: false,
  });
  expect(getLock("Stadium", resourcesAchieved, true)).toBeUndefined();
  expect(getLock("Club", start, false)).toEqual({
    resources: ["planks", "energy"],
    audience: false,
  });
  expect(getLockReason("Club", start)).toEqual(["planks", "energy"]);
  expect(getLock("WoodenHouse", start, false)).toBeUndefined();
});

function prepare() {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 1, r: 0 }, BuildingDefinition.SolarField);
  board.setBuilding({ q: 2, r: 0 }, BuildingDefinition.Sawmill);
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Steelworks);
  board.setBuilding({ q: 4, r: 0 }, BuildingDefinition.ConcretePlant);
  game.grantResources({ planks: 1000, concrete: 1000, labor: 1000 });
}

function setFans(hobby: "Rock music" | "Sports", count: number) {
  game.addResidents(40);
  game
    .getResidents()
    .slice(0, count)
    .forEach(({ id }) => game.setHobby(id, hobby));
}

test("without an audience the stadium cannot be built", () => {
  prepare();
  const center = { q: -3, r: 0 };
  expect(game.getState().achieved).toContain("planks");
  expect(game.isAudienceReached()).toBe(false);
  expect(game.canBuild("Stadium", center)).toBe(false);
  const before = board.getBuilding(center);
  game.build("Stadium", center);
  expect(board.getBuilding(center)).toBe(before);
  expect(game.getState().constructionSites).toBe(0);
});

test("2 rock fans or 35 sports fans are not enough", () => {
  prepare();
  setFans("Rock music", 2);
  expect(game.canBuild("Stadium", { q: -3, r: 0 })).toBe(false);
  setFans("Sports", 35);
  expect(game.isAudienceReached()).toBe(false);
});

test("3 rock fans unlock the stadium for good", () => {
  prepare();
  setFans("Rock music", 3);
  expect(game.canBuild("Stadium", { q: -3, r: 0 })).toBe(true);
  for (const { id } of [...game.getResidents()]) {
    game.setHobby(id, "Gardening");
  }
  expect(game.isAudienceReached()).toBe(true);
  expect(game.canBuild("Stadium", { q: -3, r: 0 })).toBe(true);
});

test("36 sports fans unlock the stadium", () => {
  prepare();
  setFans("Sports", 36);
  expect(game.isAudienceReached()).toBe(true);
  expect(game.canBuild("Stadium", { q: -3, r: 0 })).toBe(true);
});

test("the cheat that achieves everything also reaches the audience", () => {
  expect(game.isAudienceReached()).toBe(false);
  game.unlockAll();
  expect(game.isAudienceReached()).toBe(true);
});

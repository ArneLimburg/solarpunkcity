import { expect, test, vi } from "vitest";

const CLUB = { q: 3, r: 0 };

async function load() {
  vi.resetModules();
  const board = await import("../../src/engine/board");
  const game = await import("../../src/game/game");
  const { BuildingDefinition } = await import(
    "../../src/engine/gameDefinitions"
  );
  return { board, game, BuildingDefinition };
}

// the hobbies of 600 newcomers drawn at once, apart from the first residents
function newcomerHobbies(game: Awaited<ReturnType<typeof load>>["game"]) {
  const known = game.getState().residents.length;
  game.setPopulation(known + 600);
  return game
    .getState()
    .residents.slice(known)
    .map(({ hobby }) => hobby);
}

test("a club under construction offers no rock music or dancing", async () => {
  const { board, game, BuildingDefinition } = await load();
  board.placeBuilding(CLUB, BuildingDefinition.Club, 10);
  const hobbies = newcomerHobbies(game);
  expect(hobbies).not.toContain("Rock music");
  expect(hobbies).not.toContain("Dancing");
});

test("a finished club offers both and demolishing it keeps the hobbies", async () => {
  const { board, game, BuildingDefinition } = await load();
  board.setBuilding(CLUB, BuildingDefinition.Club);
  const hobbies = newcomerHobbies(game);
  expect(hobbies).toContain("Rock music");
  expect(hobbies).toContain("Dancing");
  const before = game.getState().residents.map(({ hobby }) => hobby);
  board.setBuilding(CLUB, BuildingDefinition.WoodenHouse);
  expect(game.getState().residents.map(({ hobby }) => hobby)).toEqual(before);
  expect(newcomerHobbies(game)).not.toContain("Rock music");
});

test("sports are only drawn while a finished sports field stands", async () => {
  const { board, game, BuildingDefinition } = await load();
  expect(newcomerHobbies(game)).not.toContain("Sports");
  board.setBuilding(CLUB, BuildingDefinition.SportsField);
  expect(newcomerHobbies(game)).toContain("Sports");
});

import { beforeEach, expect, test, vi } from "vitest";

// neutral weather: the solar fields deliver exactly 2 energy each
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

// full work efficiency: the output depends on the buildings only
vi.mock("../../src/population/satisfaction", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/population/satisfaction")
  >()),
  getWorkEfficiency: () => 1,
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

const mine = { q: 12, r: -33 };

// a far mine in the mountains, staffed by the settlement at the center
function runFarMine(railway: boolean) {
  board.setBuilding({ q: 3, r: 0 }, definitions.BuildingDefinition.Supermarket);
  game.grantResources({ food: 100 });
  game.setPopulation(30);
  for (const coords of [{ q: 12, r: -31 }, { q: 12, r: -32 }, mine]) {
    board.setBuilding(coords, definitions.BuildingDefinition.Mine);
  }
  for (const q of [11, 12, 13]) {
    board.setBuilding({ q, r: -30 }, definitions.BuildingDefinition.SolarField);
  }
  if (railway) {
    for (let q = -6; q <= 6; q++) {
      board.setBuilding({ q, r: 6 }, definitions.BuildingDefinition.Track);
    }
  }
  game.calculateWeek();
  return game.getBuildingReport(mine);
}

test("the output of a far mine is the same with and without a railway", () => {
  const without = runFarMine(false);
  expect(without).toMatchObject({ workers: 6, produced: { ore: 30 } });
  vi.resetModules();
  return Promise.all([
    import("../../src/engine/board"),
    import("../../src/game/game"),
    import("../../src/engine/gameDefinitions"),
  ]).then(([b, g, d]) => {
    board = b;
    game = g;
    definitions = d;
    expect(runFarMine(true)).toEqual(without);
  });
});

test("the workers of a far mine lose points and the state offers them", () => {
  runFarMine(false);
  const loss = game.getCommuteLoss();
  expect(loss.workers).toBeGreaterThan(0);
  expect(loss.points).toBeGreaterThanOrEqual(10 * loss.workers);
  expect(loss.points).toBeLessThanOrEqual(20 * loss.workers);
});

// a mine at the end of a railway: the workers ride and the state names the way
function runRailMine() {
  board.setBuilding({ q: 3, r: 0 }, definitions.BuildingDefinition.Supermarket);
  game.grantResources({ food: 100 });
  game.setPopulation(30);
  for (const coords of [
    { q: 14, r: 0 },
    { q: 15, r: 0 },
    { q: 16, r: 0 },
  ]) {
    board.setBuilding(coords, definitions.BuildingDefinition.Mine);
  }
  for (const [q, r] of [
    [14, -1],
    [15, -1],
    [16, -1],
    [13, 0],
    [12, 0],
    [13, -1],
    [12, -1],
  ]) {
    board.setBuilding({ q, r }, definitions.BuildingDefinition.SolarField);
  }
  for (let q = -6; q <= 20; q++) {
    board.setBuilding({ q, r: 1 }, definitions.BuildingDefinition.Track);
  }
  game.calculateWeek();
  game.calculateWeek();
}

test("a worker of a mine at the end of a railway rides the train", () => {
  runRailMine();
  const ids = game.getResidents().map(({ id }) => id);
  const works = ids.map((id) => [id, game.getWorkOf(id)] as const);
  const rider = works.find(([, work]) => work?.way.means === "train");
  expect(rider).toBeDefined();
  expect(rider![1]).toMatchObject({ type: "Mine" });
  expect(rider![1]!.way.steps).toBeGreaterThan(16);
  // a resident without a workplace has no way
  expect(works.some(([, work]) => work === undefined)).toBe(true);
  // the report of the network counts the passenger for work
  const report = game.getPassengerReportAt({ q: 0, r: 1 });
  expect(report?.passengers.work).toBeGreaterThan(0);
  expect(game.getPassengerReportAt({ q: 0, r: 9 })).toBeUndefined();
  // the home shows the reach and the longest way
  const home = game.getHome(rider![0])!;
  const occupants = game.getOccupants(home);
  const reach = game.getHomeRailReach(home, occupants);
  expect(reach.riders).toBeGreaterThan(0);
  expect(game.getLongestWayToWork(occupants.map(({ id }) => id))).toMatchObject(
    { type: "Mine", way: { means: "train" } },
  );
  expect(game.getLongestWayToWork([])).toBeUndefined();
  // of equal ways the first one stays
  expect(game.getLongestWayToWork([rider![0], rider![0]])).toEqual(rider![1]);
  // buildings next to a station are within walking reach of it
  expect(game.getStationReachCenters([{ q: 0, r: 1 }])).toContainEqual(
    home.center,
  );
  expect(game.getStationReachCenters([{ q: 0, r: 40 }])).toEqual([]);
  // bare cleared land is no building and gets no mark
  const cleared = { q: 0, r: 3 };
  board.setBuilding(cleared, definitions.BuildingDefinition.ClearedLand);
  expect(game.getStationReachCenters([{ q: 0, r: 1 }])).not.toContainEqual(
    cleared,
  );
});

test("without work nobody loses points for the way", () => {
  game.setPopulation(10);
  game.calculateWeek();
  expect(game.getCommuteLoss()).toEqual({ workers: 0, points: 0 });
});

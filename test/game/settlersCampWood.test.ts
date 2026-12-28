import { beforeEach, expect, test, vi } from "vitest";

let game: typeof import("../../src/game/game");
let board: typeof import("../../src/engine/board");
let stands: typeof import("../../src/engine/forestStands");
let woodcutter: typeof import("../../src/engine/woodcutter");
let hex: typeof import("../../src/engine/hexGeometry");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  stands = await import("../../src/engine/forestStands");
  woodcutter = await import("../../src/engine/woodcutter");
  hex = await import("../../src/engine/hexGeometry");
});

const CAMP = { q: 0, r: 0 };
// far from the river and the camp
const SITE = { q: -20, r: 5 };

const campReport = () => game.getBuildingReport(CAMP)!;
const forestryWorkers = () => game.getState().workforce?.forestry ?? 0;

// the forest tiles within reach of a center
const forestInReach = (center: { q: number; r: number }) =>
  board
    .getFootprint(center, woodcutter.HARVEST_RADIUS)
    .filter(
      (tile) =>
        hex.hexDistance(tile, center) <= woodcutter.HARVEST_RADIUS &&
        board.getBuilding(tile)?.type === "Forest",
    );

// the mature stands of the forest tiles in reach of the camp
const matureInReach = () =>
  forestInReach(CAMP).reduce(
    (sum, tile) =>
      sum +
      stands.getMatureStands(
        board.getPlacedBuilding(tile)!,
        game.getState().week,
      ),
    0,
  );

// runs weeks until the site is finished; returns the weeks it took
function weeksToFinish(center: { q: number; r: number }, limit: number) {
  const site = board.getPlacedBuilding(center)!;
  let weeks = 0;
  while (site.remainingWork !== undefined && weeks < limit) {
    game.calculateWeek();
    weeks++;
  }
  return weeks;
}

test("a homestead on a grown forest tile is finished without a woodcutter", () => {
  game.build("OrganicHomestead", SITE);
  expect(weeksToFinish(SITE, 40)).toBeLessThan(40);
  expect(board.getPlacedBuilding(SITE)!.remainingWork).toBeUndefined();
});

test("a sports field on seven grown forest tiles is finished without a woodcutter", () => {
  game.build("SportsField", SITE);
  expect(weeksToFinish(SITE, 400)).toBeLessThan(400);
  expect(board.getPlacedBuilding(SITE)!.remainingWork).toBeUndefined();
}, 60_000);

// runs weeks until a worker is left over for the camp (the site has used up
// its wood and waits for materials)
// returns the mature stands in reach before that week
function weekWithCampWork() {
  let mature = matureInReach();
  for (let week = 0; week < 40; week++) {
    mature = matureInReach();
    game.calculateWeek();
    if (campReport().workers === 1) {
      break;
    }
  }
  return mature;
}

test("the camp gathers 1 wood with 1 worker and cuts one stand in reach", () => {
  game.build("OrganicHomestead", SITE);
  const mature = weekWithCampWork();
  expect(campReport().produced.wood).toBe(1);
  expect(campReport().workers).toBe(1);
  expect(campReport().consumed.labor).toBe(1);
  expect(forestryWorkers()).toBe(1);
  expect(matureInReach()).toBe(mature - 1);
  // never the own tile
  expect(board.getBuilding(CAMP)?.type).toBe("SettlersCamp");
}, 60_000);

test("the work slots of the camp come after those of the sites", () => {
  game.build("OrganicHomestead", SITE);
  weekWithCampWork();
  const keys = game.getWorkSlots().map(({ key }) => key);
  expect(keys).toContain("0,0");
  expect(keys[keys.length - 1]).toBe("0,0");
}, 60_000);

test("the camp still produces its food", () => {
  game.build("OrganicHomestead", SITE);
  weekWithCampWork();
  expect(campReport().produced.food).toBe(2);
  expect(campReport().produced.wood).toBe(1);
}, 60_000);

test("the camp gathers into its yard and stops while the yard is full", () => {
  const camp = board.getPlacedBuilding(CAMP)!;
  game.calculateWeek();
  expect(campReport().produced.wood).toBe(1);
  expect(campReport().workers).toBe(1);
  expect(camp.yard).toBe(1);
  expect(game.getState().resources.wood).toBe(0);
  camp.yard = woodcutter.YARD_CAPACITY - 0.5;
  game.calculateWeek();
  expect(campReport().produced.wood).toBe(0);
  expect(campReport().workers).toBe(0);
  expect(forestryWorkers()).toBe(0);
});

test("the camp gathers nothing when no labor is left", () => {
  // enough sites take all the labor
  for (let i = 0; i < 12; i++) {
    game.build("OrganicHomestead", { q: -20, r: -10 + i * 3 });
  }
  game.calculateWeek();
  expect(game.getState().workforce?.free).toBe(0);
  expect(campReport().produced.wood).toBe(0);
  expect(campReport().workers).toBe(0);
  expect(forestryWorkers()).toBe(0);
});

test("the camp gathers nothing when no mature stand is in reach", () => {
  game.build("OrganicHomestead", SITE);
  const week = game.getState().week;
  for (const tile of forestInReach(CAMP)) {
    stands.cutStands(board.getPlacedBuilding(tile)!, week, 3);
  }
  expect(matureInReach()).toBe(0);
  game.calculateWeek();
  expect(campReport().produced.wood).toBe(0);
  expect(campReport().workers).toBe(0);
  expect(forestryWorkers()).toBe(0);
});

test("the forest report of the camp lists its tiles, stands and last week's harvest", () => {
  game.build("OrganicHomestead", SITE);
  weekWithCampWork();
  const report = game.getForestReport(CAMP)!;
  expect(report.tiles).toBe(forestInReach(CAMP).length);
  expect(report.mature).toBeGreaterThan(0);
  expect(report.saplings).toBeGreaterThanOrEqual(0);
  expect(report.harvested).toBe(1);
}, 30_000);

test("the forest report of the camp skips tiles taken by a woodcutter", () => {
  const before = game.getForestReport(CAMP)!.tiles;
  const cutter = { q: 1, r: 0 };
  game.build("Woodcutter", cutter);
  game.finishConstruction();
  const reach = new Set(forestInReach(cutter).map(({ q, r }) => `${q},${r}`));
  const expected = forestInReach(CAMP).filter(
    ({ q, r }) => !reach.has(`${q},${r}`),
  );
  expect(expected.length).toBeLessThan(before);
  expect(game.getForestReport(CAMP)!.tiles).toBe(expected.length);
});

test("a tile in reach of a woodcutter and the camp is harvested by the woodcutter only", () => {
  const cutter = { q: 1, r: 0 };
  game.build("Woodcutter", cutter);
  game.finishConstruction();
  const reach = new Set(forestInReach(cutter).map(({ q, r }) => `${q},${r}`));
  // the forest of the camp that the woodcutter does not reach is built over
  for (const tile of forestInReach(CAMP)) {
    if (!reach.has(`${tile.q},${tile.r}`)) {
      game.build("WoodStorage", tile);
      game.finishConstruction();
    }
  }
  game.build("OrganicHomestead", SITE);
  game.calculateWeek();
  expect(game.getBuildingReport(cutter)!.produced.wood).toBeGreaterThan(0);
  expect(campReport().produced.wood).toBe(0);
  expect(campReport().workers).toBe(0);
});

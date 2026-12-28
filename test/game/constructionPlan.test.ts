import { beforeEach, expect, test, vi } from "vitest";

// the city satisfaction of every week, set by the tests
const mocked = vi.hoisted(() => ({ satisfaction: 50 }));

vi.mock("../../src/population/satisfaction", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/population/satisfaction")>();
  return {
    ...original,
    calculateSatisfaction: (
      ...args: Parameters<typeof original.calculateSatisfaction>
    ) => ({
      ...original.calculateSatisfaction(...args),
      satisfaction: mocked.satisfaction,
    }),
  };
});

// no births and no weather: these tests are about the construction
vi.mock("../../src/population/families", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/population/families")>()),
  BIRTH_SHARE: 0,
}));
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getHarvestWeatherFactor: () => 1,
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  mocked.satisfaction = 50;
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

const first = { q: 1, r: 0 };
const second = { q: 2, r: 0 };
const third = { q: 3, r: 0 };

// the satisfaction of a completed week sets the work rate of the next sites
function setSatisfaction(satisfaction: number) {
  mocked.satisfaction = satisfaction;
  game.calculateWeek();
}

test("a 20 worker-week project with 4 builders plans 7, 5 and 4 weeks", () => {
  const project = {
    ...definitions.BuildingDefinition.OrganicHomestead,
    cost: {
      ...definitions.BuildingDefinition.OrganicHomestead.cost,
      labor: 20,
    },
    maxBuilders: 4,
  };
  const plans = [0.75, 1, 1.25].map((rate, index) => {
    const center = { q: index + 5, r: 5 };
    board.placeBuilding(center, project, 20, 0, rate);
    return board.getPlacedBuilding(center)!.originalPlan;
  });
  expect(plans).toEqual([7, 5, 4]);
});

test("identical sites with different satisfaction differ", () => {
  setSatisfaction(0);
  game.build("OrganicHomestead", first);
  setSatisfaction(100);
  game.build("OrganicHomestead", second);
  const slow = game.getConstructionReport(first)!;
  const fast = game.getConstructionReport(second)!;
  expect(slow.workRate).toBe(0.75);
  expect(slow.originalPlan).toBe(22);
  expect(fast.workRate).toBe(1.25);
  expect(fast.originalPlan).toBe(13);
});

test("a later satisfaction change keeps the existing site, new ones differ", () => {
  setSatisfaction(0);
  game.build("OrganicHomestead", first);
  setSatisfaction(100);
  expect(game.getConstructionReport(first)).toMatchObject({
    workRate: 0.75,
    originalPlan: 22,
  });
  game.build("OrganicHomestead", second);
  expect(game.getConstructionReport(second)).toMatchObject({
    workRate: 1.25,
    originalPlan: 13,
  });
  expect(game.getConstructionReport(first)!.workRate).toBe(0.75);
});

test("the builders complete builders x work rate worker-weeks", () => {
  setSatisfaction(100);
  game.build("OrganicHomestead", first);
  game.grantResources({ wood: 10 });
  game.calculateWeek();
  expect(game.getConstructionReport(first)).toMatchObject({
    builders: 2,
    work: 2.5,
    remainingWork: 29.5,
    estimate: 12,
  });
});

test("the material of a finished building is its cost at any work rate", () => {
  const used: number[] = [];
  for (const satisfaction of [0, 50, 100]) {
    mocked.satisfaction = satisfaction;
    game.calculateWeek();
    const center = { q: 8 + used.length * 3, r: -4 };
    game.build("OrganicHomestead", center);
    game.grantResources({ wood: 20 });
    const site = board.getPlacedBuilding(center)!;
    const supply = site.siteWood!;
    const before = game.getState().resources.wood;
    const yardBefore = board.getPlacedBuilding({ q: 0, r: 0 })?.yard ?? 0;
    // the wood the settlers' camp gathers meanwhile goes into its yard; the
    // site orders what it needs from the yard and the stock
    let gathered = 0;
    for (let week = 0; week < 40 && site.remainingWork !== undefined; week++) {
      game.calculateWeek();
      gathered += game.getBuildingReport({ q: 0, r: 0 })?.produced.wood ?? 0;
    }
    expect(site.remainingWork).toBeUndefined();
    const yardAfter = board.getPlacedBuilding({ q: 0, r: 0 })?.yard ?? 0;
    used.push(
      before -
        game.getState().resources.wood +
        supply +
        yardBefore +
        gathered -
        yardAfter -
        (site.siteWood ?? 0),
    );
  }
  expect(used).toEqual([4, 4, 4]);
}, 30_000);

test("sites wait for builders or materials and the estimate resumes", () => {
  game.build("OrganicHomestead", first);
  game.build("OrganicHomestead", second);
  game.build("OrganicHomestead", third);
  // the stock is empty: the oldest site has builders but no material
  const wood = game.getState().resources.wood;
  game.grantResources({ wood: -wood });
  const site = board.getPlacedBuilding(first)!;
  site.siteWood = 0;
  game.calculateWeek();
  expect(game.getConstructionReport(first)).toMatchObject({
    status: "waitingForMaterials",
  });
  expect(game.getConstructionReport(first)!.estimate).toBeUndefined();
  expect(game.getConstructionReport(third)!.status).toBe("waitingForBuilders");
  game.grantResources({ wood: 10 });
  game.calculateWeek();
  const resumed = game.getConstructionReport(first)!;
  expect(resumed.status).toBeUndefined();
  expect(resumed.estimate).toBe(
    Math.ceil(resumed.remainingWork / resumed.work),
  );
});

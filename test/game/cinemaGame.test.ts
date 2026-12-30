import { expect, test, vi } from "vitest";

const CINEMA = { q: 2, r: 0 };
const SOLAR = { q: 3, r: 0 }; // next to the cinema: one power network

type Options = {
  viewer?: boolean; // the first two residents are cinema fans (else gardeners)
  power?: boolean; // a solar field
  busy?: boolean; // a building placed before the cinema takes all the labor
  cinema?: boolean;
};

// an apartment building with the two first residents (adults), a supermarket
// for food, a cinema and what the options say; ticks once on the same seed
async function run({
  viewer = true,
  power = true,
  busy = false,
  cinema = true,
}: Options) {
  vi.resetModules();
  const board = await import("../../src/engine/board");
  const game = await import("../../src/game/game");
  const { BuildingDefinition } = await import(
    "../../src/engine/gameDefinitions"
  );
  game.setWeatherOverride({ sun: 1, wind: 1 });
  board.setBuilding({ q: 0, r: 0 }, BuildingDefinition.AppartmentBuilding);
  board.setBuilding({ q: 10, r: 0 }, BuildingDefinition.Supermarket);
  if (busy) {
    board.setBuilding(
      { q: -3, r: 0 },
      {
        ...BuildingDefinition.CommunityGarden,
        type: "Mine", // staffed before the cinema
        consumes: { ...BuildingDefinition.CommunityGarden.consumes, labor: 2 },
      },
    );
  }
  if (power) {
    board.setBuilding(SOLAR, BuildingDefinition.SolarField);
  }
  if (cinema) {
    board.setBuilding(CINEMA, BuildingDefinition.Cinema);
  }
  for (const { id } of [...game.getResidents()]) {
    game.setResidentAge(id, 30);
  }
  for (const resident of [...game.getResidents()].slice(0, 2)) {
    game.setHobby(resident.id, viewer ? "Cinema" : "Gardening");
  }
  // enough for the two residents, too little for newcomers: they would draw
  // their hobby depending on whether the cinema stands
  game.grantResources({ food: 2 });
  const state = game.calculateWeek();
  const { withoutAccess } = state.satisfactionFactors.find(
    ({ id }) => id === "dailyLife",
  )!;
  return { state, withoutAccess, report: game.getBuildingReport(CINEMA) };
}

test("a running cinema gives its viewers leisure access", async () => {
  const running = await run({});
  expect(running.report).toMatchObject({
    workers: 1,
    consumed: { labor: 1, energy: 1 },
  });
  expect(running.report?.status).toBeUndefined();
  const without = await run({ cinema: false });
  expect(without.withoutAccess - running.withoutAccess).toBe(2);
});

test("without energy the cinema does not run and gives no access", async () => {
  const running = await run({});
  const dark = await run({ power: false });
  expect(dark.report?.workers).toBe(0);
  expect(dark.state.energyUsed).toBe(0);
  const without = await run({ power: false, cinema: false });
  expect(dark.withoutAccess).toBe(without.withoutAccess);
  expect(dark.withoutAccess).toBeGreaterThan(running.withoutAccess);
});

test("without a projectionist the cinema does not run and gives no access", async () => {
  const busy = await run({ busy: true });
  expect(busy.report?.workers).toBe(0);
  const without = await run({ busy: true, cinema: false });
  expect(busy.withoutAccess).toBe(without.withoutAccess);
});

test("without eligible residents nearby the cinema is not needed and uses nothing", async () => {
  const idle = await run({ viewer: false });
  expect(idle.report).toMatchObject({ workers: 0, status: "not-needed" });
  expect(idle.report?.consumed.labor).toBe(0);
  expect(idle.report?.consumed.energy).toBe(0);
  const without = await run({ viewer: false, cinema: false });
  // the cinema takes no energy: only the apartment building uses some
  expect(idle.state.energyUsed).toBe(without.state.energyUsed);
  expect(idle.state.resources.labor).toBe(without.state.resources.labor);
});

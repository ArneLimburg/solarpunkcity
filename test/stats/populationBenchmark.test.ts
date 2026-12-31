import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";

// Benchmark of the weekly tick for 10,000 to 1,000,000 residents (see
// docs/performance.md). Not part of `npm test`; run it with
// `npx vitest run --config vitest.benchmark.config.ts`. The test "strict budget
// of 50 ms for a city of 100,000" asserts the budget of 100,000 residents.
// The phases are timed from outside: the mocks below wrap the phase functions
// that `game.ts` imports and add up their run time, the game code is untouched.

const PHASES = [
  "aging",
  "feeding",
  "schools",
  "leisure",
  "satisfaction",
  "statistics",
  "production",
] as const;
type Phase = (typeof PHASES)[number];

const WARM_UP_WEEKS = 1;
const MEASURED_WEEKS = 5;
const HOME_PLACES = 300; // like the high-rise
const HOUSING_MARGIN = 1.05; // free places: growth is possible, but limited
const STRICT_BUDGET_MS = 50;
// a size stops after this time, between two weeks, and reports what it has
const SIZE_LIMIT_MS = 90_000;
const TIMEOUT_MS = 60 * 60 * 1000;

// run time of the phases in the current tick (a phase may run several times)
const timers = vi.hoisted(() => ({}) as Record<string, number>);

function timed<Args extends unknown[], Result>(
  phase: string,
  fn: (...args: Args) => Result,
): (...args: Args) => Result {
  return (...args) => {
    const start = performance.now();
    try {
      return fn(...args);
    } finally {
      timers[phase] = (timers[phase] ?? 0) + performance.now() - start;
    }
  };
}

// The mocks are registered again for every size (`vi.doMock`, not hoisted): a
// hoisted `vi.mock` keeps the module its factory built, which `vi.resetModules`
// does not drop, so the second size would run on the state of the first.
function mockPhases() {
  vi.doMock("../../src/population/populationTick", async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("../../src/population/populationTick")
      >();
    return {
      ...original,
      ageResidents: timed("aging", original.ageResidents),
      feedResidents: timed("feeding", original.feedResidents),
      staffSchools: timed("schools", original.staffSchools),
      updateLeisureAccess: timed("leisure", original.updateLeisureAccess),
      getSatisfactionResidents: timed(
        "satisfaction",
        original.getSatisfactionResidents,
      ),
    };
  });

  vi.doMock("../../src/population/satisfaction", async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("../../src/population/satisfaction")
      >();
    return {
      ...original,
      calculateSatisfaction: timed(
        "satisfaction",
        original.calculateSatisfaction,
      ),
    };
  });

  vi.doMock("../../src/engine/productionTick", async (importOriginal) => {
    const original =
      await importOriginal<typeof import("../../src/engine/productionTick")>();
    return {
      ...original,
      startWeek: timed("production", original.startWeek),
      distributeEnergy: timed("production", original.distributeEnergy),
      applyEnergy: timed("production", original.applyEnergy),
      produceFood: timed("production", original.produceFood),
      reportStaffing: timed("production", original.reportStaffing),
      construct: timed("production", original.construct),
      runWoodProductions: timed("production", original.runWoodProductions),
      runOtherProductions: timed("production", original.runOtherProductions),
      staffTheaters: timed("production", original.staffTheaters),
    };
  });
}

// mulberry32
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

type Measurement = Record<Phase | "tick", { median: number; max: number }> & {
  weeks: number; // measured weeks, without the warm-up
};

// the synthetic city: the board is expanded until it has room for all
// buildings, which are spread evenly over the tiles around the camp
async function buildCity(population: number) {
  const board = await import("../../src/engine/board");
  const game = await import("../../src/game/game");
  const populationTick = await import("../../src/population/populationTick");
  const { BuildingDefinition } = await import(
    "../../src/engine/gameDefinitions"
  );
  const { emptyResources } = await import("../../src/engine/resources");
  const { birthTime } = await import("../../src/engine/calendar");
  const { hexDistance } = await import("../../src/engine/hexGeometry");

  // the residents first, without homes: ages and families are set on the
  // live roster, then the homes are assigned family by family
  game.setPopulation(population);
  const residents = populationTick.getResidents();
  const random = seededRandom(population);
  const between = (min: number, max: number) =>
    min + Math.floor(random() * (max - min + 1));
  const setAge = (index: number, age: number, parentIds: number[] = []) => {
    // through the roster API: the objects are only views of the columns
    const { id } = residents[index];
    populationTick.setResidentBirthDate(id, birthTime(0, age, between(0, 364)));
    populationTick.setResidentParents(id, parentIds);
  };
  for (let index = 0; index < population; ) {
    const roll = random();
    const left = population - index;
    if (roll < 0.45 && left >= 3) {
      // a family: two adults and one to three children
      const children = Math.min(between(1, 3), left - 2);
      const parents = [residents[index].id, residents[index + 1].id];
      setAge(index, between(25, 55));
      setAge(index + 1, between(25, 55));
      for (let child = 0; child < children; child++) {
        setAge(index + 2 + child, between(0, 17), parents);
      }
      index += 2 + children;
    } else if (roll < 0.65 && left >= 2) {
      setAge(index, between(65, 95));
      setAge(index + 1, between(65, 95));
      index += 2;
    } else {
      setAge(index, between(18, 64));
      index += 1;
    }
  }

  const homes = Math.ceil((population * HOUSING_MARGIN) / HOME_PLACES);
  const kinds: { building: Building; count: number }[] = [
    {
      building: {
        ...BuildingDefinition.AppartmentBuilding,
        resident: HOME_PLACES,
      },
      count: homes,
    },
    { building: BuildingDefinition.School, count: Math.ceil(population / 500) },
    {
      building: BuildingDefinition.CommunityGarden,
      count: Math.ceil(population / 1000),
    },
    {
      building: BuildingDefinition.Playground,
      count: Math.ceil(population / 2000),
    },
    {
      // the food stock of the whole city and a source of food for the homes
      building: {
        ...BuildingDefinition.Supermarket,
        storage: { ...emptyResources, food: 1e12 },
      },
      count: Math.ceil(population / 5000),
    },
  ];
  const total = kinds.reduce((sum, { count }) => sum + count, 0);

  const freeTiles = () => {
    const bounds = board.getBoardBounds();
    const free = [];
    for (let q = bounds.qMin; q <= bounds.qMax; q++) {
      for (let r = -board.GRID_RADIUS; r <= board.GRID_RADIUS; r++) {
        const tile = { q, r };
        if (
          board.isOnBoard(tile) &&
          board.getBuilding(tile)?.type === "Forest"
        ) {
          free.push(tile);
        }
      }
    }
    return free;
  };
  while (freeTiles().length < total) {
    board.expandBoard();
  }
  const tiles = freeTiles().sort(
    (a, b) =>
      hexDistance({ q: 0, r: 0 }, a) - hexDistance({ q: 0, r: 0 }, b) ||
      a.q - b.q ||
      a.r - b.r,
  );
  // every kind is spread evenly over the order of the tiles
  const order = kinds
    .flatMap(({ building, count }) =>
      Array.from({ length: count }, (_, k) => ({
        building,
        position: (k + 0.5) / count,
      })),
    )
    .sort((a, b) => a.position - b.position);
  for (const [index, { building }] of order.entries()) {
    board.placeBuilding(tiles[index], building);
  }

  game.grantResources({ food: 1e12 });
  populationTick.updateHomes(0);
  return { game, tiles: board.getBoardBounds(), buildings: total, homes };
}

async function measure(population: number): Promise<Measurement> {
  vi.resetModules();
  mockPhases();
  const setupStart = performance.now();
  const city = await buildCity(population);
  const { recordStatistics } = await import("../../src/stats/statisticsStore");
  const setupSeconds = (performance.now() - setupStart) / 1000;
  globalThis.gc?.();
  const heapMb = process.memoryUsage().heapUsed / 1024 / 1024;
  process.stdout.write(
    `  city of ${population.toLocaleString("en")} residents set up in ${setupSeconds.toFixed(1)} s, heap ${heapMb.toFixed(0)} MB\n`,
  );

  const runs: Record<string, number[]> = {};
  const runStart = performance.now();
  let stopped = false;
  for (let week = 0; week < WARM_UP_WEEKS + MEASURED_WEEKS; week++) {
    if (performance.now() - runStart > SIZE_LIMIT_MS) {
      stopped = true;
      process.stdout.write(`  stopped after ${SIZE_LIMIT_MS / 1000} s\n`);
      break;
    }
    for (const phase of PHASES) timers[phase] = 0;
    const start = performance.now();
    const state = city.game.calculateWeek();
    timers.statistics = 0;
    const statisticsStart = performance.now();
    recordStatistics(state);
    timers.statistics = performance.now() - statisticsStart;
    const tick = performance.now() - start;
    process.stdout.write(
      `  week ${week + 1}${week < WARM_UP_WEEKS ? " (warm-up)" : ""}: ${(tick / 1000).toFixed(1)} s\n`,
    );
    if (week < WARM_UP_WEEKS) continue;
    for (const [name, value] of [["tick", tick], ...Object.entries(timers)]) {
      (runs[name] ??= []).push(value as number);
    }
  }

  const result = { weeks: runs.tick?.length ?? 0 } as Measurement;
  for (const name of ["tick", ...PHASES] as const) {
    const values = runs[name] ?? [0];
    result[name] = { median: median(values), max: Math.max(...values) };
  }
  const rows = (["tick", ...PHASES] as const).map(
    (name) =>
      `| ${name.padEnd(12)} | ${result[name].median.toFixed(1).padStart(12)} | ${result[name].max.toFixed(1).padStart(12)} |`,
  );
  process.stdout.write(
    [
      `Population ${population.toLocaleString("en")}: ${city.homes} homes, ${city.buildings} buildings, board q ${city.tiles.qMin}..${city.tiles.qMax}, setup ${setupSeconds.toFixed(1)} s, heap after setup ${heapMb.toFixed(0)} MB, residents after the run ${city.game.getState().population.toLocaleString("en")}, ${result.weeks} of ${MEASURED_WEEKS} weeks measured${stopped ? " (stopped early)" : ""}`,
      "| phase        |    median ms |       max ms |",
      "| ------------ | -----------: | -----------: | ",
      ...rows,
    ].join("\n") + "\n",
  );
  return result;
}

describe("weekly tick benchmark", () => {
  beforeEach(() => {
    vi.spyOn(Math, "random").mockImplementation(seededRandom(20260101));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // the sizes are only reported, never asserted; one that takes too long
  // stops early and reports the weeks it has measured
  test.each([
    { label: "10,000", population: 10_000 },
    { label: "100,000", population: 100_000 },
    { label: "300,000", population: 300_000 },
    { label: "1,000,000", population: 1_000_000 },
  ])(
    "$label residents",
    async ({ population }) => {
      await measure(population);
    },
    TIMEOUT_MS,
  );

  // an empty map (forest only, no residents) of the sizes of the board: the
  // week must not depend on the number of tiles (#800)
  test.each([
    { label: "2,791", tiles: 2_791 },
    { label: "27,191", tiles: 27_191 },
    { label: "82,091", tiles: 82_091 },
  ])(
    "empty map with $label tiles",
    async ({ tiles }) => {
      vi.resetModules();
      const board = await import("../../src/engine/board");
      const game = await import("../../src/game/game");
      while (board.getTileEcologies(0).length < tiles) {
        board.expandBoard();
      }
      const times: number[] = [];
      for (let week = 0; week < WARM_UP_WEEKS + MEASURED_WEEKS; week++) {
        const start = performance.now();
        game.calculateWeek();
        if (week >= WARM_UP_WEEKS) {
          times.push(performance.now() - start);
        }
      }
      process.stdout.write(
        `empty map, ${board.getTileEcologies(0).length} tiles: tick median ${median(times).toFixed(2)} ms\n`,
      );
      expect(board.getTileEcologies(0).length).toBe(tiles);
    },
    TIMEOUT_MS,
  );

  test(
    "strict budget of 50 ms for a city of 100,000",
    async () => {
      const result = await measure(100_000);
      expect(result.weeks).toBeGreaterThan(0);
      expect(result.tick.median).toBeLessThanOrEqual(STRICT_BUDGET_MS);
    },
    TIMEOUT_MS,
  );
});

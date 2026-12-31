import { beforeEach, describe, expect, test, vi } from "vitest";
import type { PlacedBuilding } from "../../src/engine/board";
import type { Trip } from "../../src/engine/orders";
import { emptyResources } from "../../src/engine/resources";
import type { Weather } from "../../src/engine/weather";

type Modules = {
  board: typeof import("../../src/engine/board");
  tick: typeof import("../../src/engine/productionTick");
  orders: typeof import("../../src/engine/orders");
  definitions: typeof import("../../src/engine/gameDefinitions");
  areas: typeof import("../../src/engine/areas");
};

async function load(): Promise<Modules> {
  vi.resetModules();
  return {
    board: await import("../../src/engine/board"),
    tick: await import("../../src/engine/productionTick"),
    orders: await import("../../src/engine/orders"),
    definitions: await import("../../src/engine/gameDefinitions"),
    areas: await import("../../src/engine/areas"),
  };
}

const population = {
  countOccupants: () => 0,
  isIdleCinema: () => false,
  isIdleBikeWorkshop: () => false,
  isIdleVenue: () => false,
  isVenue: () => false,
  hasAudience: () => false,
  isSchool: () => false,
};
const weather = (sun: number): Weather => ({ type: "Cloudy", sun, wind: 1 });

const WOODCUTTER = { q: -8, r: -8 };
const DEPOT = { q: -8, r: -6 };
const SITE = { q: -20, r: 14 };

function find(
  { areas }: Modules,
  area: "sea" | "mountain",
): { q: number; r: number } {
  for (let r = -40; r <= 70; r++) {
    if (areas.getArea({ q: 0, r }) === area) {
      return { q: 0, r };
    }
  }
  throw new Error(`no ${area} tile`);
}

// a city with everything the save has to carry
function build(m: Modules) {
  const { board, definitions, tick, orders } = m;
  const def = definitions.BuildingDefinition;
  const at = (center: { q: number; r: number }) =>
    board.getPlacedBuilding(center)!;
  const finishExtension = (
    host: PlacedBuilding,
    type: "FieldSolar",
    field: number,
  ) => {
    const site = board.placeExtension(host, type, 1, field);
    site.remainingWork = 0;
    board.completeSites();
  };
  board.expandBoard();
  board.placeBuilding({ q: -20, r: -8 }, def.OrganicHomestead);
  board.placeBuilding({ q: -20, r: -5 }, def.ResidentialTower, 0, 0, 1, "up");
  board.placeBuilding({ q: -20, r: 0 }, def.Farm);
  finishExtension(at({ q: -20, r: 0 }), "FieldSolar", 0);
  finishExtension(at({ q: -20, r: 0 }), "FieldSolar", 4);
  board.placeBuilding({ q: -20, r: 8 }, def.Stadium);
  board.placeBuilding(SITE, def.Farm, 7, 2.5, 0.5);
  at(SITE).remainingConcrete = 1.5;
  at(SITE).maintenanceArrears = 0.25;
  board.placeBuilding({ q: -14, r: -8 }, def.AppartmentBuilding);
  const supermarket = board.placeExtension(
    at({ q: -14, r: -8 }),
    "Supermarket",
  );
  supermarket.remainingWork = 0;
  board.completeSites();
  board.placeBuilding({ q: -14, r: 0 }, def.Farm);
  board.placeExtension(at({ q: -14, r: 0 }), "FieldSolar", 1, 2);
  board.placeExtension(at({ q: -14, r: 0 }), "FieldSolar", 1, 5);
  board.setBuilding({ q: -14, r: 5 }, def.Forest, { cutWeeks: [3, 4] });
  board.setBuilding({ q: -14, r: 6 }, def.ClearedLand, { clearedSince: 9 });
  board.placeBuilding({ q: -14, r: 10 }, def.WoodStorage);
  at({ q: -14, r: 10 }).stock = { wood: 4 };
  board.placeBuilding({ q: -14, r: 12 }, def.Sawmill);
  at({ q: -14, r: 12 }).sawmillWood = 2;
  board.placeBuilding(board.getRiverCourse(30)[10], def.Bridge);
  board.placeBuilding(find(m, "sea"), def.OffshoreWindTurbine);
  board.placeBuilding(find(m, "mountain"), def.WindTurbine, 5);
  board.placeBuilding(WOODCUTTER, def.Woodcutter);
  at(WOODCUTTER).yard = 5;
  board.placeBuilding(DEPOT, def.CargoBikeDepot);
  board.placeBuilding({ q: -8, r: 6 }, def.SolarField);
  board.placeBuilding({ q: -8, r: 7 }, def.BatteryStorage);
  board.expandBoard();
  board.setBuilding({ q: -38, r: 0 }, def.Forest, { cutWeeks: [] });
  const trips = orders.getTrips() as Trip[];
  trips.push(
    {
      material: "wood",
      amount: 2,
      back: 0,
      source: at(WOODCUTTER),
      destination: at(SITE),
      weeks: 3,
      workerWeeks: 5,
      elapsed: 1,
      depot: at(DEPOT),
    },
    {
      material: "planks",
      amount: 0,
      back: 1,
      source: at(WOODCUTTER),
      destination: board.createDetached(),
      weeks: 2,
      workerWeeks: 4,
      elapsed: 2,
    },
  );
  at(SITE).siteWood = at(SITE).remainingWood;
  tick.applyEnergy(tick.distributeEnergy(weather(1), population));
  tick.construct(4, emptyResources);
}

// everything a getter of the board returns, with objects as sequences
function plain(placed: PlacedBuilding): unknown {
  return {
    ...placed,
    building: placed.building.type,
    host: placed.host?.sequence,
    facilityOf: placed.facilityOf?.sequence,
    facilities: placed.facilities?.map(plain),
  };
}

function snapshot({ board }: Modules) {
  const tiles: unknown[] = [];
  for (let r = -45; r <= 75; r++) {
    for (let q = -45; q <= 45; q++) {
      const placed = board.getPlacedBuilding({ q, r });
      if (placed) {
        tiles.push([q, r, plain(placed)]);
      }
    }
  }
  return {
    tiles,
    bounds: board.getBoardBounds(),
    expansions: board.getExpansions(),
    placed: board.getPlacedBuildings().map(plain),
    sites: board.getConstructionSites().map(plain),
    extensionSites: board.getExtensionSites().map(plain),
    queue: board.getSiteQueue().map(plain),
    ecologies: board.getTileEcologies(5),
    tileBuildings: board.getTileBuildings(5),
    built: board.getBuiltTiles(),
  };
}

function simplify(trips: readonly Trip[]) {
  return trips.map((trip) => ({
    ...trip,
    source: trip.source.sequence,
    destination: trip.destination.sequence,
    depot: trip.depot?.sequence,
  }));
}

let original: Modules;

beforeEach(async () => {
  original = await load();
  build(original);
});

async function restoreInto(save: unknown) {
  const next = await load();
  const data = JSON.parse(JSON.stringify(save)) as {
    board: Parameters<Modules["board"]["restoreBoard"]>[0];
    orders: Parameters<Modules["orders"]["restoreOrders"]>[0];
    production: Parameters<Modules["tick"]["restoreProduction"]>[0];
  };
  next.board.restoreBoard(data.board);
  next.orders.restoreOrders(data.orders);
  next.tick.restoreProduction(data.production);
  return next;
}

function save(m: Modules) {
  return {
    board: m.board.exportBoard(),
    orders: m.orders.exportOrders(),
    production: m.tick.exportProduction(),
  };
}

describe("restoring a saved city", () => {
  test("every getter of the board returns the same", async () => {
    const restored = await restoreInto(save(original));
    expect(snapshot(restored)).toEqual(snapshot(original));
    expect(snapshot(original).placed.length).toBeGreaterThan(10);
  });

  test("buildings are the current definitions and references are the same objects", async () => {
    const { board, definitions } = await restoreInto(save(original));
    const farm = board.getPlacedBuilding({ q: -14, r: 0 })!;
    expect(farm.building).toBe(definitions.BuildingDefinition.Farm);
    const [site] = board.getExtensionSites();
    expect(site.host).toBe(farm);
    expect(site.building.cost.labor).toBeGreaterThan(0);
    const house = board.getPlacedBuilding({ q: -14, r: -8 })!;
    expect(house.facilities).toHaveLength(1);
    expect(house.facilities![0].facilityOf).toBe(house);
    expect(house.facilities![0].building).toBe(
      definitions.BuildingDefinition.Supermarket,
    );
    expect(board.getPlacedBuildings()).toContain(house.facilities![0]);
    expect(board.isStanding(house.facilities![0])).toBe(true);
  });

  test("the order of placed buildings, site queue and ecologies is the same", async () => {
    const restored = await restoreInto(save(original));
    for (const { board } of [original, restored]) {
      expect(
        board.getPlacedBuildings().map(({ sequence }) => sequence),
      ).toEqual(
        original.board.getPlacedBuildings().map(({ sequence }) => sequence),
      );
    }
    expect(
      restored.board.getSiteQueue().map(({ sequence }) => sequence),
    ).toEqual(original.board.getSiteQueue().map(({ sequence }) => sequence));
    expect(restored.board.getTileEcologies(5)).toEqual(
      original.board.getTileEcologies(5),
    );
    expect(restored.board.getSiteQueue().length).toBeGreaterThanOrEqual(2);
  });

  test("a new building gets the next sequence and the board version rises", async () => {
    const restored = await restoreInto(save(original));
    const before = restored.board.getBoardVersion();
    restored.board.placeBuilding(
      { q: 5, r: 5 },
      restored.definitions.BuildingDefinition.Well,
    );
    original.board.placeBuilding(
      { q: 5, r: 5 },
      original.definitions.BuildingDefinition.Well,
    );
    expect(restored.board.getPlacedBuilding({ q: 5, r: 5 })!.sequence).toBe(
      original.board.getPlacedBuilding({ q: 5, r: 5 })!.sequence,
    );
    expect(restored.board.getBoardVersion()).toBeGreaterThan(before);
  });

  test("running trips survive, with their references", async () => {
    const restored = await restoreInto(save(original));
    const trips = restored.orders.getTrips();
    expect(trips).toHaveLength(2);
    expect(trips[0].source).toBe(restored.board.getPlacedBuilding(WOODCUTTER));
    expect(trips[0].destination).toBe(restored.board.getPlacedBuilding(SITE));
    expect(trips[0].depot).toBe(restored.board.getPlacedBuilding(DEPOT));
    expect(trips[1].depot).toBeUndefined();
    expect(restored.board.isStanding(trips[1].destination)).toBe(false);
    expect(simplify(trips)[0]).toEqual(simplify(original.orders.getTrips())[0]);
    expect(trips[1]).toMatchObject({ material: "planks", back: 1, elapsed: 2 });
    // a trip whose source is gone is saved as gone and comes back as gone
    original.board.clearTile(DEPOT);
    const again = await restoreInto(save(original));
    expect(again.orders.getTrips()[0].depot).toBeDefined();
    expect(again.board.isStanding(again.orders.getTrips()[0].depot!)).toBe(
      false,
    );
  });

  test("the charge of the energy storages survives", async () => {
    const before = original.tick.exportProduction();
    expect(before.storedEnergy.length).toBeGreaterThan(0);
    expect(before.storedEnergy[0][1]).toBeGreaterThan(0);
    const restored = await restoreInto(save(original));
    expect(restored.tick.exportProduction()).toEqual(before);
    for (const { tick } of [original, restored]) {
      tick.applyEnergy(tick.distributeEnergy(weather(0), population));
    }
    expect(restored.tick.getEnergyStorage().total).toEqual(
      original.tick.getEnergyStorage().total,
    );
    expect(
      restored.tick.getEnergyStorage().total.discharged,
    ).toBeGreaterThanOrEqual(0);
  });

  test("the last work of a site survives and stale entries are dropped", async () => {
    const { tick, board } = original;
    const site = board.getPlacedBuilding(SITE)!;
    const before = tick.exportProduction().siteLastWork;
    expect(before).toEqual([[site.sequence, expect.any(Number)]]);
    const restored = await restoreInto(save(original));
    expect(restored.tick.exportProduction().siteLastWork).toEqual(before);
    // a site that is replaced by another building is no longer saved
    board.placeBuilding(SITE, original.definitions.BuildingDefinition.Farm);
    expect(tick.exportProduction().siteLastWork).toEqual([]);
  });
});

describe("tiles that are not on the board", () => {
  test("without their saved positions they come last", async () => {
    const data = save(original);
    expect(data.board.offBoard).toHaveLength(2);
    data.board.offBoard = [];
    const restored = await restoreInto(data);
    const keys = restored.board
      .getPlacedBuildings()
      .map(({ center }) => `${center.q},${center.r}`);
    expect(keys.slice(-2)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^0,/)]),
    );
  });
});

describe("the size of a save", () => {
  test("an untouched start board is small", async () => {
    const { board } = await load();
    const data = board.exportBoard();
    expect(data.tiles).toEqual([]);
    expect(JSON.stringify(data).length).toBeLessThan(1000);
  });
});

describe("impossible data", () => {
  test("an unknown building type throws and leaves everything as it was", async () => {
    const data = save(original);
    data.board.tiles[0].type = "Nope" as never;
    const before = snapshot(original);
    const trips = simplify(original.orders.getTrips());
    expect(() => original.board.restoreBoard(data.board)).toThrow(
      "unknown building type Nope",
    );
    expect(snapshot(original)).toEqual(before);
    expect(simplify(original.orders.getTrips())).toEqual(trips);
  });

  const mutations: [
    string,
    (data: ReturnType<typeof save>["board"]) => void,
  ][] = [
    ["expansions below 0", (d) => (d.expansions = -1)],
    ["too many expansions", (d) => (d.expansions = 41)],
    ["a fraction as expansions", (d) => (d.expansions = 0.5)],
    [
      "expansion sequences that do not fit",
      (d) => (d.expansionSequences = [1]),
    ],
    [
      "expansion sequences that are no numbers",
      (d) => (d.expansionSequences = ["a", "b"] as never),
    ],
    [
      "no expansion sequences",
      (d) => (d.expansionSequences = undefined as never),
    ],
    ["a next sequence that is no integer", (d) => (d.nextSequence = 1.5)],
    ["tiles that are no list", (d) => (d.tiles = "x" as never)],
    ["sites that are no list", (d) => (d.extensionSites = "x" as never)],
    ["off-board tiles that are no list", (d) => (d.offBoard = "x" as never)],
    [
      "off-board tiles without a position",
      (d) => (d.offBoard = [["x", "0,31"]] as never),
    ],
    ["off-board tiles without a key", (d) => (d.offBoard = [[1, 5]] as never)],
    ["a type that is no string", (d) => (d.tiles[0].type = 5 as never)],
    ["a missing center", (d) => (d.tiles[0].center = undefined)],
    [
      "a center that is no pair of integers",
      (d) => (d.tiles[0].center = [0.5, 1]),
    ],
    [
      "a sequence that is no integer",
      (d) => (d.tiles[0].sequence = "x" as never),
    ],
    ["a duplicate sequence", (d) => d.tiles.push({ ...d.tiles[0] })],
    ["a number that is no number", (d) => (d.tiles[0].tile = "x" as never)],
    [
      "an unknown orientation",
      (d) => (d.tiles[0].orientation = "left" as never),
    ],
    ["an unknown extension", (d) => (d.tiles[0].extension = "Bogus" as never)],
    [
      "an extension that is no string",
      (d) => (d.tiles[0].extension = 7 as never),
    ],
    [
      "extensions that are no list",
      (d) => (d.tiles[0].extensions = "x" as never),
    ],
    ["fields that are no list", (d) => (d.tiles[0].fields = "x" as never)],
    ["fields without finished panels", (d) => (d.tiles[0].fields = [1])],
    [
      "fields that do not match the finished panels",
      (d) => {
        const farm = d.tiles.find(({ fields }) => fields)!;
        farm.fields = [...farm.fields!, 1];
      },
    ],
    [
      "stock of an unknown material",
      (d) => (d.tiles[0].stock = { gold: 1 } as never),
    ],
    [
      "stock that is no number",
      (d) => (d.tiles[0].stock = { wood: "x" } as never),
    ],
    ["stands that are no list", (d) => (d.tiles[0].cutWeeks = "x" as never)],
    [
      "stands that are no numbers",
      (d) => (d.tiles[0].cutWeeks = ["x"] as never),
    ],
    [
      "facilities that are no list",
      (d) => (d.tiles[0].facilities = "x" as never),
    ],
    [
      "an unknown facility",
      (d) => (d.tiles[0].facilities = [{ type: "Nope", sequence: 1 }] as never),
    ],
    ["a site without host", (d) => (d.extensionSites[0].host = 9999)],
    [
      "a site with an unknown extension",
      (d) => (d.extensionSites[0].extension = "Bogus" as never),
    ],
  ];

  test.each(mutations)("%s throw", async (_, mutate) => {
    const data = save(original).board;
    mutate(data);
    const before = snapshot(original);
    expect(() => original.board.restoreBoard(data)).toThrow(
      "Invalid save data",
    );
    expect(snapshot(original)).toEqual(before);
  });

  test("orders with impossible trips throw and keep the trips", () => {
    const { orders } = original;
    const good = orders.exportOrders();
    const broken = [
      { trips: "x" },
      { trips: [{ ...good.trips[0], material: "gold" }] },
      { trips: [{ ...good.trips[0], amount: "x" }] },
      { trips: [{ ...good.trips[0], source: 9999 }] },
    ];
    for (const data of broken) {
      expect(() => orders.restoreOrders(data as never)).toThrow(
        "Invalid save data",
      );
    }
    expect(orders.getTrips()).toHaveLength(2);
  });

  test("production with impossible values throws", () => {
    const { tick } = original;
    const good = tick.exportProduction();
    const [sequence] = good.storedEnergy[0];
    expect(good.storedEnergy.length).toBeGreaterThan(0);
    for (const data of [
      { ...good, storedEnergy: "x" },
      { ...good, storedEnergy: [[9999, 1]] },
      { ...good, siteLastWork: [[sequence, "x"]] },
    ]) {
      expect(() => tick.restoreProduction(data as never)).toThrow(
        "Invalid save data",
      );
    }
    expect(tick.exportProduction()).toEqual(good);
  });
});

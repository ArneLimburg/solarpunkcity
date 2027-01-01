import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../../src/engine/board";
import type { Walker } from "../../../src/view/walking/walkers";
import {
  hexDistance,
  hexToPixel,
  pixelToHex,
} from "../../../src/engine/hexGeometry";
import { random } from "../../../src/population/residents";

let board: typeof import("../../../src/engine/board");
let net: typeof import("../../../src/engine/edgeNetwork");
let settlers: typeof import("../../../src/view/walking/walkability") &
  typeof import("../../../src/view/walking/walkers");
let definitions: typeof import("../../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  net = await import("../../../src/engine/edgeNetwork");
  settlers = {
    ...(await import("../../../src/view/walking/walkability")),
    ...(await import("../../../src/view/walking/walkers")),
  };
  definitions = await import("../../../src/engine/gameDefinitions");
});

const ORIGIN = { q: 0, r: 0 };

function areaTiles(): HexCoordinates[] {
  const tiles: HexCoordinates[] = [];
  for (let q = -4; q <= 4; q++) {
    for (let r = -4; r <= 4; r++) {
      if (hexDistance({ q, r }, ORIGIN) <= 3) {
        tiles.push({ q, r });
      }
    }
  }
  return tiles;
}

const same = (a: HexCoordinates, b: HexCoordinates) =>
  a.q === b.q && a.r === b.r;

// puts the walker (without route) on the center of the tile
function place(walker: Walker, tile: HexCoordinates) {
  walker.rest = tile;
  walker.x = settlers.tileX(tile);
  walker.z = settlers.tileZ(tile);
  walker.path = [];
  walker.step = 0;
}

// turns every tile near the camp into a river (not walkable, not built, so the
// settlement area does not grow), except the camp and the given ones
function blockAllExcept(free: HexCoordinates[]) {
  for (const tile of areaTiles()) {
    if (!free.some((other) => same(other, tile)) && !same(tile, ORIGIN)) {
      block(tile);
    }
  }
}

function block(tile: HexCoordinates) {
  board.setBuilding(tile, definitions.BuildingDefinition.River);
}

function inArea(tile: HexCoordinates): boolean {
  return settlers.getUsableTiles().some((other) => same(other, tile));
}

// plans the walk of the walker like the renderer does (through its queue)
function plan(walker: Walker) {
  if (walker.needsRoute) {
    settlers.planWalk(walker);
  }
}

// advances in frames of 1/30 s and plans every route that is asked for; calls
// `onFrame` after each frame
function run(walker: Walker, seconds: number, onFrame = () => {}) {
  for (let i = 0; i < seconds * 30; i++) {
    plan(walker);
    settlers.advanceWalker(walker, 1 / 30);
    onFrame();
  }
}

// the destinations of the walker in the order it chooses them
function destinations(walker: Walker, seconds: number): HexCoordinates[] {
  const seen: HexCoordinates[] = [];
  run(walker, seconds, () => {
    const [destination] = walker.destination;
    if (destination && !same(destination, seen.at(-1) ?? ORIGIN)) {
      seen.push(destination);
    }
  });
  return seen;
}

test("a pausing settler follows the hobby", () => {
  for (const [hobby, activity] of [
    ["Gardening", "Gardening"],
    ["Nature watching", "Observing a butterfly"],
  ] as const) {
    const walker = settlers.createWalker(1, 3, hobby);
    walker.pause = 1;
    walker.walking = false;
    expect(settlers.getActivity(walker)).toBe(activity);
  }
});

test("the stadium staff are athletes in match weeks and musicians in concert weeks", () => {
  board.placeBuilding(
    { q: 4, r: 8 },
    definitions.BuildingDefinition.Stadium,
    0,
    0,
  );
  const walker = settlers.createWalker(1, 3);
  walker.task = "4,8";
  for (const [week, occupation, working] of [
    [0, "Athlete", "Playing a match"],
    [3, "Athlete", "Playing a match"],
    [4, "Musician", "Playing a concert"],
    [7, "Musician", "Playing a concert"],
    [8, "Athlete", "Playing a match"],
  ] as const) {
    expect(settlers.getOccupation(walker, week)).toBe(occupation);
    expect(settlers.getActivity(walker, week)).toBe("Walking to the stadium");
    walker.working = true;
    expect(settlers.getActivity(walker, week)).toBe(working);
    walker.working = false;
  }
});

test("the stage crew of a stadium sets up the stage in concert weeks", () => {
  board.placeBuilding(
    { q: 4, r: 8 },
    definitions.BuildingDefinition.Stadium,
    0,
    0,
  );
  const walker = settlers.createWalker(1, 3);
  walker.task = "4,8";
  walker.workSpot = { x: 0, z: 0, heading: 0, index: 4 };
  expect(settlers.getOccupation(walker, 4)).toBe("Stage crew");
  expect(settlers.getActivity(walker, 4)).toBe("Walking to the stadium");
  walker.working = true;
  expect(settlers.getActivity(walker, 4)).toBe("Setting up the stage");
  // musicians and players keep their jobs
  walker.workSpot.index = 3;
  expect(settlers.getOccupation(walker, 4)).toBe("Musician");
  expect(settlers.getOccupation(walker, 0)).toBe("Athlete");
});

test("a worker at the workplace walks to the work spot and faces its heading", () => {
  const walker = settlers.createWalker(1, 3);
  walker.task = "0,0";
  walker.working = true;
  walker.x = 0;
  walker.z = 0;
  walker.workSpot = { x: 0.5, z: 0, heading: Math.PI / 2, index: 0 };
  settlers.advanceWalker(walker, 0.5);
  expect(walker.x).toBeCloseTo(0.25);
  expect(walker.walking).toBe(true);
  settlers.advanceWalker(walker, 5);
  expect(walker.x).toBe(0.5);
  expect(walker.heading).toBeCloseTo(Math.PI / 2);
  settlers.advanceWalker(walker, 1);
  expect(walker.x).toBe(0.5);
  expect(walker.walking).toBe(false);
});

test("the audience of a stadium goes there and watches a match or listens to a concert", () => {
  const sports = settlers.createWalker(1, 3, "Sports");
  const rock = settlers.createWalker(2, 3, "Rock music");
  for (const walker of [sports, rock]) {
    walker.visit = { site: "0,0", stadium: true, x: 0, z: 0, heading: 0 };
    walker.visitStage = "route";
    expect(settlers.getActivity(walker)).toBe("Going to the stadium");
    walker.visitStage = "tending";
  }
  // the event of the week decides, not the hobby the walker was created with
  expect(settlers.getActivity(sports, 0)).toBe("Watching a match");
  expect(settlers.getActivity(rock, 0)).toBe("Watching a match");
  expect(settlers.getActivity(sports, 4)).toBe("Listening to a concert");
  expect(settlers.getActivity(rock, 4)).toBe("Listening to a concert");
});

test("a guest of a club goes there and dances", () => {
  const dancer = settlers.createWalker(1, 3, "Dancing");
  dancer.visit = { site: "0,0", club: true, x: 0, z: 0, heading: 0 };
  dancer.visitStage = "route";
  expect(settlers.getActivity(dancer)).toBe("Going to the club");
  dancer.visitStage = "tending";
  expect(settlers.getActivity(dancer)).toBe("Dancing at the club");
});

test("the occupation and the activities follow the workplace of the task", () => {
  const { BuildingDefinition: defs } = definitions;
  const place = (center: HexCoordinates, type: keyof typeof defs, work = 0) =>
    board.placeBuilding(center, defs[type], work, 0);
  place({ q: 4, r: 4 }, "Farm", 3); // construction site
  place({ q: 8, r: 4 }, "Farm");
  place({ q: 12, r: 4 }, "OrganicHomestead");
  place({ q: 16, r: 4 }, "AgroIndustrial");
  place({ q: 20, r: 4 }, "Sawmill");
  place({ q: 24, r: 4 }, "WindTurbine");
  place({ q: 28, r: 4 }, "School");
  place({ q: 32, r: 4 }, "Theater");
  place({ q: 36, r: 4 }, "Cinema");
  place({ q: 40, r: 4 }, "OpenAirStage");
  place({ q: 44, r: 4 }, "ConcertHall");
  place({ q: 48, r: 4 }, "Club");
  place({ q: 52, r: 4 }, "Supermarket");
  place({ q: 56, r: 4 }, "Well");
  place({ q: 60, r: 4 }, "Waterworks");
  place({ q: 64, r: 4 }, "Electrolyzer");
  const cases: [string, string, string, string][] = [
    ["4,4", "Builder", "Walking to construction site", "Building"],
    ["8,4", "Farm worker", "Walking to farm", "Farming"],
    ["12,4", "Farm worker", "Walking to farm", "Farming"],
    ["16,4", "Farm worker", "Walking to farm", "Farming"],
    ["-8,2", "Forestry worker", "Walking to forest", "Working in the forest"],
    ["20,4", "Sawmill worker", "Walking to sawmill", "Sawing planks"],
    ["24,4", "Worker", "Walking", "Working"],
    ["28,4", "Teacher", "Walking to school", "Teaching"],
    ["32,4", "Actor", "Walking to the theater", "Rehearsing"],
    ["36,4", "Projectionist", "Walking to the cinema", "Showing a film"],
    ["40,4", "Musician", "Walking to the stage", "Playing a concert"],
    ["44,4", "Musician", "Walking to the concert hall", "Playing a concert"],
    ["48,4", "DJ", "Walking to the club", "Playing music"],
    // supplies are not farms: only the four farms have farm workers
    ["52,4", "Worker", "Walking", "Working"],
    ["56,4", "Worker", "Walking", "Working"],
    ["60,4", "Worker", "Walking", "Working"],
    ["64,4", "Worker", "Walking", "Working"],
    ["99,99", "Worker", "Walking", "Working"], // the workplace is gone
  ];
  for (const [task, occupation, travelling, working] of cases) {
    const walker = settlers.createWalker(1, 3);
    expect(settlers.getOccupation(walker)).toBe("No current job");
    walker.task = task;
    expect(settlers.getOccupation(walker)).toBe(occupation);
    expect(settlers.getActivity(walker)).toBe(travelling);
    walker.working = true;
    expect(settlers.getActivity(walker)).toBe(working);
  }
  // a pupil goes to school instead of teaching there
  const pupil = settlers.createWalker(2, 3);
  settlers.startTask(pupil, "28,4", [{ q: 28, r: 4 }], true);
  expect(settlers.getOccupation(pupil)).toBe("Pupil");
  expect(settlers.getActivity(pupil)).toBe("Walking to school");
  pupil.working = true;
  expect(settlers.getActivity(pupil)).toBe("Attending school");
  settlers.clearTask(pupil);
  expect(pupil.pupil).toBe(false);
  // without a route the settler waits, without a task it works for nobody
  const walker = settlers.createWalker(1, 3);
  walker.task = "4,4";
  walker.blocked = true;
  expect(settlers.getActivity(walker)).toBe("Idle");
  walker.task = undefined;
  walker.working = true;
  expect(settlers.getActivity(walker)).toBe("Working");
});

// ---- walkability ----

test("only forest tiles on the board are walkable", () => {
  expect(settlers.isWalkable({ q: 5, r: 0 })).toBe(true);
  // camp
  expect(settlers.isWalkable(ORIGIN)).toBe(false);
  // placed building
  board.placeBuilding({ q: 10, r: 0 }, definitions.BuildingDefinition.Farm);
  expect(settlers.isWalkable({ q: 10, r: 0 })).toBe(false);
  expect(settlers.isWalkable({ q: 11, r: 0 })).toBe(false); // footprint
  // construction site
  board.placeBuilding(
    { q: -10, r: 0 },
    definitions.BuildingDefinition.OrganicHomestead,
    4,
    0,
  );
  expect(settlers.isWalkable({ q: -10, r: 0 })).toBe(false);
  // off the board
  expect(settlers.isWalkable({ q: 31, r: 0 })).toBe(false);
  expect(settlers.isWalkable({ q: board.GRID_RADIUS, r: 1 })).toBe(false);
});

test("on the initial board the settlement area holds the walkable tiles within 3 of the camp", () => {
  const tiles = settlers.getUsableTiles();
  // 37 tiles minus the camp
  expect(tiles).toHaveLength(36);
  expect(tiles.some((tile) => same(tile, ORIGIN))).toBe(false);
  const expected = areaTiles().filter(settlers.isWalkable);
  expect(tiles).toHaveLength(expected.length);
  expect(expected.every(inArea)).toBe(true);
  block({ q: 1, r: 0 });
  expect(settlers.getUsableTiles()).toHaveLength(35);
});

test("the settlement area is a belt of 3 tiles around every built tile", () => {
  const farm = definitions.BuildingDefinition.Farm;
  // single tile at distance 3 (in), 4 (out)
  board.setBuilding(
    { q: 20, r: 0 },
    definitions.BuildingDefinition.WoodStorage,
  );
  expect(inArea({ q: 17, r: 0 })).toBe(true);
  expect(inArea({ q: 16, r: 0 })).toBe(false);
  // the built tile itself
  expect(inArea({ q: 20, r: 0 })).toBe(false);
  // a river tile next to a building
  block({ q: 19, r: 0 });
  expect(inArea({ q: 19, r: 0 })).toBe(false);
  expect(inArea({ q: 18, r: 0 })).toBe(true);
  // a construction site counts
  board.placeBuilding({ q: -20, r: 0 }, farm, 4, 0);
  expect(inArea({ q: -24, r: 0 })).toBe(true);
  expect(inArea({ q: -25, r: 0 })).toBe(false);
  // one tile of a multi-tile footprint is enough
  board.placeBuilding({ q: 0, r: 20 }, farm);
  const edge = { q: 1 + 3, r: 20 };
  expect(inArea(edge)).toBe(true);
  expect(inArea({ q: edge.q + 1, r: 20 })).toBe(false);
  // two far buildings: both belts, not the gap
  expect(inArea({ q: 17, r: 0 })).toBe(true);
  expect(inArea({ q: -24, r: 0 })).toBe(true);
  expect(inArea({ q: -10, r: 0 })).toBe(false);
  // the area is cached until the board changes
  expect(settlers.getUsableTiles()).toEqual(settlers.getUsableTiles());
  expect(board.getBoardVersion()).toBeGreaterThan(0);
});

test("the scene coordinates match the hex geometry", () => {
  for (const tile of areaTiles()) {
    const pixel = hexToPixel(tile.q, tile.r);
    expect(settlers.tileX(tile)).toBeCloseTo(pixel.x);
    expect(settlers.tileZ(tile)).toBeCloseTo(pixel.z);
  }
});

// ---- walkers ----

test("settlers start on tiles near the camp with their own positions and phases and wait for their first walk", () => {
  const walkers = [1, 2, 3, 4].map((id) => settlers.createWalker(id, id * 77));
  for (const walker of walkers) {
    expect(walker.needsRoute).toBe(true);
    expect(inArea(settlers.getStandingTile(walker))).toBe(true);
    expect(settlers.isRoaming(walker)).toBe(true);
  }
  expect(new Set(walkers.map((walker) => walker.x)).size).toBe(4);
  expect(new Set(walkers.map((walker) => walker.phase)).size).toBe(4);
  // the same seed gives the same settler
  expect(settlers.createWalker(1, 77)).toEqual(walkers[0]);
  // before the route is planned it stands still
  settlers.advanceWalker(walkers[0], 5);
  expect(walkers[0]).toMatchObject({ walking: false, bob: 0 });
});

test("a settler walks from destination to destination, turns, bobs and pauses 1 to 3 s at each", () => {
  const walker = settlers.createWalker(1, 3);
  const headings = new Set<number>();
  let paused = 0;
  let walked = 0;
  let bobbed = false;
  let pauseFrames = 0;
  const pauses: number[] = [];
  run(walker, 200, () => {
    headings.add(Math.round(walker.heading * 10));
    if (walker.walking) {
      walked++;
      bobbed ||= walker.bob > 0;
      if (pauseFrames > 0) {
        pauses.push(pauseFrames / 30);
        pauseFrames = 0;
      }
    } else {
      expect(walker.bob).toBe(0);
      paused++;
      pauseFrames += walker.pause > 0 ? 1 : 0;
    }
  });
  expect(headings.size).toBeGreaterThan(3);
  expect(paused).toBeGreaterThan(0);
  expect(walked).toBeGreaterThan(0);
  expect(bobbed).toBe(true);
  expect(walker.bob).toBeLessThanOrEqual(settlers.BOB_HEIGHT);
  expect(pauses.length).toBeGreaterThan(3);
  for (const pause of pauses) {
    expect(pause).toBeGreaterThanOrEqual(settlers.PAUSE_MIN - 0.1);
    expect(pause).toBeLessThanOrEqual(settlers.PAUSE_MAX + 0.1);
  }
});

test("over several walks a settler visits different destinations of the area, never its own tile or the last destination", () => {
  const walker = settlers.createWalker(1, 3);
  const seen = destinations(walker, 600);
  expect(seen.length).toBeGreaterThan(10);
  expect(
    new Set(seen.map((tile) => `${tile.q},${tile.r}`)).size,
  ).toBeGreaterThan(5);
  seen.forEach((tile, i) => {
    expect(inArea(tile)).toBe(true);
    if (i > 0) {
      expect(same(tile, seen[i - 1])).toBe(false);
    }
  });
  // planning directly: neither the standing tile nor the last destination
  for (let i = 0; i < 100; i++) {
    const standing = settlers.getStandingTile(walker);
    const last = walker.destination[0];
    settlers.planWalk(walker);
    const [next] = walker.destination;
    expect(same(next, standing)).toBe(false);
    expect(same(next, last)).toBe(false);
    // the route ends in the center of the destination
    expect(walker.path.at(-1)).toEqual({
      x: settlers.tileX(next),
      z: settlers.tileZ(next),
      edge: undefined,
    });
    expect(walker.needsRoute).toBe(false);
    expect(walker.blocked).toBe(false);
    place(walker, next);
  }
});

test("the previous destination is reused only when no other tile exists", () => {
  const free = [
    { q: 1, r: 0 },
    { q: 2, r: 0 },
  ];
  blockAllExcept(free);
  const walker = settlers.createWalker(1, 3);
  const standing = settlers.getStandingTile(walker);
  const other = free.find((tile) => !same(tile, standing))!;
  // the previous destination is the only other tile: it is reused
  walker.destination = [other];
  settlers.planWalk(walker);
  expect(walker.destination).toEqual([other]);
  // only the standing tile is left: nowhere to go
  blockAllExcept([standing]);
  place(walker, standing);
  settlers.planWalk(walker);
  expect(walker.blocked).toBe(true);
  expect(walker.path).toEqual([]);
});

test("every edge of a route is walkable", () => {
  const walker = settlers.createWalker(1, 3);
  for (let i = 0; i < 200; i++) {
    settlers.planWalk(walker);
    for (const { edge } of walker.path) {
      expect(edge === undefined || net.isEdgeWalkable(edge[0], edge[1])).toBe(
        true,
      );
    }
    place(walker, walker.destination[0]);
  }
  // a route around a building on the way
  blockAllExcept([
    { q: 1, r: 0 },
    { q: 2, r: 0 },
    { q: 3, r: 0 },
    { q: 3, r: -1 },
  ]);
  board.setBuilding({ q: 4, r: 0 }, definitions.BuildingDefinition.Forest);
  board.setBuilding({ q: 4, r: -1 }, definitions.BuildingDefinition.Forest);
  const second = settlers.createWalker(2, 1);
  place(second, { q: 1, r: 0 });
  for (let i = 0; i < 20; i++) {
    settlers.planWalk(second);
    for (const { edge } of second.path) {
      expect(edge === undefined || net.isEdgeWalkable(edge[0], edge[1])).toBe(
        true,
      );
    }
    place(second, second.destination[0]);
  }
});

test("the heading turns the short way at a limited speed", () => {
  const walker = settlers.createWalker(1, 3);
  plan(walker);
  settlers.advanceWalker(walker, 0.01);
  const before = walker.heading;
  walker.heading = before + 3;
  const start = walker.heading;
  settlers.advanceWalker(walker, 0.01);
  expect(Math.abs(walker.heading - start)).toBeCloseTo(
    settlers.TURN_SPEED * 0.01,
  );
  walker.heading = 100; // many turns away: still the short way
  settlers.advanceWalker(walker, 0.01);
  expect(Math.abs(walker.heading - 100)).toBeCloseTo(
    settlers.TURN_SPEED * 0.01,
  );
});

test("the same elapsed time gives the same movement at any frame rate", () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const walkers = [10, 30, 60, 144].map(() => settlers.createWalker(1, seed));
    [10, 30, 60, 144].forEach((fps, i) => {
      plan(walkers[i]);
      for (let frame = 0; frame < fps * 20; frame++) {
        settlers.advanceWalker(walkers[i], 1 / fps);
      }
    });
    for (const walker of walkers) {
      expect(walker.x).toBeCloseTo(walkers[0].x, 3);
      expect(walker.z).toBeCloseTo(walkers[0].z, 3);
      expect(walker.heading).toBeCloseTo(walkers[0].heading, 3);
    }
  }
});

test("settlers stay on the board next to the settlement area", () => {
  for (let id = 1; id <= 10; id++) {
    const walker = settlers.createWalker(id, id);
    run(walker, 100, () => {
      const tile = pixelToHex(walker);
      expect(board.isOnBoard(tile)).toBe(true);
      // they walk along the edges, which touch the tiles outside the area
      expect(hexDistance(tile, ORIGIN)).toBeLessThanOrEqual(4);
    });
  }
});

test("a settler whose route is still walkable keeps it when a far building is placed", () => {
  const walker = settlers.createWalker(1, 9);
  settlers.planWalk(walker);
  const path = walker.path;
  expect(settlers.isWalkAffected(walker)).toBe(false);
  board.placeBuilding({ q: 0, r: -15 }, definitions.BuildingDefinition.Farm);
  expect(settlers.isWalkAffected(walker)).toBe(false);
  expect(walker.path).toBe(path);
});

test("the route to a building on sea or mountain tiles ends at the nearest tile of the edge row", async () => {
  const areas = await import("../../../src/engine/areas");
  for (const area of ["sea", "mountain"] as const) {
    const r = area === "sea" ? 40 : -32;
    let tile: HexCoordinates | undefined;
    for (let q = -80; q <= 80 && !tile; q++) {
      tile = areas.getArea({ q, r }) === area ? { q, r } : undefined;
    }
    board.placeBuilding(tile!, definitions.BuildingDefinition.WindTurbine);
    const edge = areas.getNearestEdgeTile(tile!);
    expect(board.isOnBoard(edge)).toBe(true);
    const walker = settlers.createWalker(1, 9);
    place(walker, ORIGIN);
    settlers.startTask(walker, "work", [tile!]);
    settlers.planRoute(walker);
    expect(walker.blocked).toBe(false);
    expect(walker.path.at(-1)).toMatchObject({
      x: settlers.tileX(edge),
      z: settlers.tileZ(edge),
    });
    // the settler already stands on the edge tile
    place(walker, edge);
    board.placeBuilding(edge, definitions.BuildingDefinition.Farm);
    settlers.planRoute(walker);
    expect(walker.path).toHaveLength(1);
    expect(walker.path[0]).toMatchObject({
      x: settlers.tileX(edge),
      z: settlers.tileZ(edge),
    });
  }
});

test("a destination that leaves the area or a blocked route is replanned from the current tile", () => {
  const walker = settlers.createWalker(1, 9);
  // an edge on the route is blocked when both of its tiles become water
  place(walker, { q: -3, r: 0 });
  settlers.startTask(walker, "work", [{ q: 3, r: 0 }]);
  settlers.planRoute(walker);
  expect(settlers.isRouteBlocked(walker)).toBe(false);
  const edge = walker.path
    .map((point) => point.edge)
    .find((e) => e && !same(e[0], ORIGIN) && !same(e[1], ORIGIN))!;
  block(edge[0]);
  block(edge[1]);
  expect(settlers.isRouteBlocked(walker)).toBe(true);
  // the destination is no walkable tile any more
  settlers.clearTask(walker);
  settlers.planWalk(walker);
  expect(settlers.isWalkAffected(walker)).toBe(false);
  block(walker.destination[0]);
  expect(settlers.isWalkAffected(walker)).toBe(true);
  settlers.replanRoute(walker);
  expect(walker.path).toEqual([]);
  expect(walker.needsRoute).toBe(true);
  settlers.planWalk(walker);
  expect(walker.blocked).toBe(false);
});

test("with no reachable destination the walker stands still and plans again after the next board change", () => {
  const walker = settlers.createWalker(1, 9);
  const standing = settlers.getStandingTile(walker);
  blockAllExcept([standing]);
  plan(walker);
  expect(walker.blocked).toBe(true);
  expect(settlers.isWalkAffected(walker)).toBe(true);
  const { x, z } = walker;
  run(walker, 20);
  expect(walker).toMatchObject({ x, z, walking: false });
  expect(walker.needsRoute).toBe(false); // it does not search again by itself
  // a free neighbor makes a walk possible again
  const free = [
    { q: standing.q + 1, r: standing.r },
    { q: standing.q - 1, r: standing.r },
    { q: standing.q, r: standing.r + 1 },
    { q: standing.q, r: standing.r - 1 },
  ].find((tile) => !same(tile, ORIGIN) && hexDistance(tile, ORIGIN) <= 3)!;
  board.setBuilding(free, definitions.BuildingDefinition.Forest);
  settlers.replanRoute(walker);
  settlers.planWalk(walker);
  expect(walker.blocked).toBe(false);
  expect(walker.destination).toEqual([free]);
});

test("a walker without any tile in the area stays at the origin and keeps asking", () => {
  blockAllExcept([]);
  const walker = settlers.createWalker(1, 5);
  expect(walker).toMatchObject({ x: 0, z: 0, needsRoute: true });
  plan(walker);
  expect(walker.blocked).toBe(true);
});

test("a settler takes an existing trail among equally short routes", () => {
  const start = { q: -8, r: 0 };
  const target = { q: -5, r: 0 };
  board.setBuilding(start, definitions.BuildingDefinition.WoodenHouse);
  board.setBuilding(target, definitions.BuildingDefinition.WoodenHouse);
  const edgesOf = (walker: Walker) =>
    walker.path
      .map((point) => point.edge)
      .filter((edge) => edge !== undefined)
      .map(([a, b]) => net.getEdgeKey(a, b));
  const walker = settlers.createWalker(1, 9);
  const route = () => {
    place(walker, start);
    settlers.startTask(walker, "work", [target]);
    settlers.planRoute(walker);
    return edgesOf(walker);
  };
  const plain = route();
  const plainSet = new Set(plain);
  // a trail on an equally short route that avoids the plain one
  settlers.setEdgePreference((edge) => (plainSet.has(edge) ? 0 : 1));
  const trail = route();
  expect(trail).toHaveLength(plain.length);
  expect(trail).not.toEqual(plain);
  const trailSet = new Set(trail);
  settlers.setEdgePreference((edge) => (trailSet.has(edge) ? 2 : 0));
  expect(route()).toEqual(trail);
  settlers.setEdgePreference(undefined);
  expect(route()).toEqual(plain);
});

test("a task or a visit ends with a new walk", () => {
  const walker = settlers.createWalker(1, 9);
  const target = { q: 3, r: 0 };
  settlers.startTask(walker, "work", [target]);
  expect(settlers.isRoaming(walker)).toBe(false);
  settlers.planRoute(walker);
  expect(walker.path.at(-1)).toMatchObject({
    x: settlers.tileX(target),
    z: settlers.tileZ(target),
  });
  settlers.clearTask(walker);
  expect(settlers.isRoaming(walker)).toBe(true);
  expect(walker).toMatchObject({ needsRoute: true, path: [] });
  settlers.planWalk(walker);
  expect(walker.blocked).toBe(false);
  settlers.startVisit(walker, { site: "g", x: 0, z: 0, heading: 0 }, [target]);
  settlers.endVisit(walker, true);
  expect(settlers.isRoaming(walker)).toBe(true);
  expect(walker.needsRoute).toBe(true);
});

test("a settler on a stand spot stands at the height of the tier, at 0 on the way", () => {
  const walker = settlers.createWalker(1, 9);
  const tile = { q: 0, r: 0 };
  settlers.startVisit(
    walker,
    { site: "s", x: 1, z: 0, heading: 1, elevation: 0.3 },
    [tile],
  );
  expect(walker.elevation).toBe(0);
  settlers.planRoute(walker);
  settlers.advanceWalker(walker, 0.1);
  expect(walker.elevation).toBe(0);
  for (let i = 0; i < 400 && walker.visitStage !== "tending"; i++) {
    settlers.advanceWalker(walker, 0.5);
  }
  expect(walker.visitStage).toBe("tending");
  expect(walker.elevation).toBe(0.3);
  settlers.endVisit(walker, true);
  expect(walker.elevation).toBe(0);
});

test("newcomers spawn in the belt of a far building and nowhere else", () => {
  board.placeBuilding(
    { q: 0, r: -10 },
    definitions.BuildingDefinition.OrganicHomestead,
  );
  const area = settlers.getUsableTiles();
  expect(area.length).toBeGreaterThan(36);
  const far = new Set<number>();
  for (let id = 1; id <= 60; id++) {
    const walker = settlers.createWalker(id, id * 31);
    const tile = settlers.getStandingTile(walker);
    expect(inArea(tile)).toBe(true);
    if (hexDistance(tile, ORIGIN) > 3) {
      far.add(id);
    }
  }
  expect(far.size).toBeGreaterThan(0);
  expect(far.size).toBeLessThan(60);
});

test("a settler standing on a tile that became a building walks off it", () => {
  const walker = settlers.createWalker(1, 9);
  const standing = settlers.getStandingTile(walker);
  board.setBuilding(standing, definitions.BuildingDefinition.Farm);
  settlers.planWalk(walker);
  expect(walker.blocked).toBe(false);
  // it leaves the building at a corner of its footprint
  const placed = board.getPlacedBuilding(standing)!;
  const corners = board
    .getFootprint(placed.center, board.getFootprintRadius(placed.building.size))
    .flatMap(net.getTileCorners);
  expect(walker.path[0].edge).toBeUndefined();
  expect(
    corners.some(
      (corner) =>
        corner.x === walker.path[0].x && corner.z === walker.path[0].z,
    ),
  ).toBe(true);
  const seconds = 1 / 30;
  for (let i = 0; i < 20 * 30; i++) {
    const { x, z } = walker;
    settlers.advanceWalker(walker, seconds);
    plan(walker);
    expect(Math.hypot(walker.x - x, walker.z - z)).toBeLessThanOrEqual(
      settlers.WALK_SPEED * seconds + 1e-6,
    );
  }
});

// ---- home trips ----

const HOME = [ORIGIN];
const NEIGHBORS = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

// a walker whose next draw is below (or not below) the home trip chance and
// that does not stand next to the home
function homeWalker(trip: boolean): Walker {
  for (let id = 1; id < 500; id++) {
    const walker = settlers.createWalker(id, id);
    const draw = random({ seed: walker.seed });
    if (
      draw < settlers.HOME_TRIP_CHANCE === trip &&
      hexDistance(settlers.getStandingTile(walker), ORIGIN) >= 2
    ) {
      settlers.setHome(walker, HOME);
      return walker;
    }
  }
  throw new Error("no walker found");
}

test("a roaming settler goes home to a walkable neighbor, pauses there and walks on", () => {
  const walker = homeWalker(true);
  settlers.planWalk(walker);
  expect(walker.homeStage).toBe("going");
  expect(hexDistance(walker.destination[0], ORIGIN)).toBe(1);
  expect(settlers.isWalkable(walker.destination[0])).toBe(true);
  expect(settlers.getActivity(walker)).toBe("Going home");
  // a tick (the same home again) does not restart the trip
  const path = walker.path;
  settlers.setHome(walker, [{ ...ORIGIN }]);
  expect(walker.path).toBe(path);
  expect(walker.homeStage).toBe("going");
  while (walker.homeStage === "going") {
    settlers.advanceWalker(walker, 1 / 30);
  }
  expect(walker.homeStage).toBe("at");
  expect(walker.pause).toBeGreaterThanOrEqual(settlers.HOME_PAUSE_MIN);
  expect(walker.pause).toBeLessThanOrEqual(settlers.HOME_PAUSE_MAX);
  expect(settlers.getActivity(walker)).toBe("At home");
  settlers.advanceWalker(walker, settlers.HOME_PAUSE_MAX + 1);
  expect(walker.needsRoute).toBe(true); // the routine continues
  settlers.setHome(walker, undefined);
  settlers.planWalk(walker);
  expect(walker.homeStage).toBeUndefined();
});

test("a settler without a home or with a high draw takes a local walk", () => {
  const walker = homeWalker(false);
  settlers.planWalk(walker);
  expect(walker.homeStage).toBeUndefined();
  const unhoused = settlers.createWalker(1, 1);
  settlers.planWalk(unhoused);
  expect(unhoused.homeStage).toBeUndefined();
  expect(unhoused.homeUnreachable).toBe(false);
});

test("a settler who already stands next to the home pauses there at once", () => {
  const walker = homeWalker(true);
  const next = NEIGHBORS[0];
  walker.rest = next;
  walker.x = settlers.tileX(next);
  walker.z = settlers.tileZ(next);
  settlers.planWalk(walker);
  expect(walker.homeStage).toBe("at");
  expect(walker.path).toEqual([]);
  expect(walker.pause).toBeGreaterThan(0);
});

test("work and visits end a home trip", () => {
  const walker = homeWalker(true);
  settlers.planWalk(walker);
  settlers.startTask(walker, "1,0", [NEIGHBORS[0]]);
  expect(walker.homeStage).toBeUndefined();
  const other = homeWalker(true);
  settlers.planWalk(other);
  settlers.startVisit(other, { site: "1,0", x: 0, z: 0, heading: 0 }, [
    NEIGHBORS[0],
  ]);
  expect(other.homeStage).toBeUndefined();
});

test("a new home redirects a running trip and removing it ends the trip", () => {
  const walker = homeWalker(true);
  settlers.planWalk(walker);
  settlers.setHome(walker, [{ q: -3, r: 0 }]);
  expect(walker.homeStage).toBe("going");
  expect(walker.needsRoute).toBe(true);
  settlers.planWalk(walker);
  expect(hexDistance(walker.destination[0], { q: -3, r: 0 })).toBe(1);
  settlers.setHome(walker, undefined);
  expect(walker.homeStage).toBeUndefined();
  expect(walker.needsRoute).toBe(true);
  expect(walker.home).toBeUndefined();
  // without a trip, a changed home does not touch the walker
  walker.needsRoute = false;
  settlers.setHome(walker, HOME);
  expect(walker.needsRoute).toBe(false);
});

test("without a route the settler keeps the home, is marked and a board change that opens a route clears the mark", () => {
  const walker = homeWalker(true);
  for (const tile of NEIGHBORS) {
    block(tile);
  }
  settlers.planWalk(walker);
  expect(walker.home).toBe(HOME);
  expect(walker.homeUnreachable).toBe(true);
  expect(walker.homeStage).toBeUndefined();
  expect(walker.blocked).toBe(false); // a local walk instead
  expect(walker.path.length).toBeGreaterThan(0);
  settlers.updateHomeReachability(walker);
  expect(walker.homeUnreachable).toBe(true);
  board.setBuilding(NEIGHBORS[0], definitions.BuildingDefinition.Forest);
  settlers.updateHomeReachability(walker);
  expect(walker.homeUnreachable).toBe(false);
  // nothing to retry for a settler without the mark or without a home
  settlers.updateHomeReachability(walker);
  settlers.updateHomeReachability(settlers.createWalker(2, 2));
  expect(walker.homeUnreachable).toBe(false);
});

// a river along the column q = 1; its left bank has q < 1 and its right bank
// q > 1 (the fractional axial q of a point on the left bank is below 1)
function buildRiver() {
  for (let r = -board.GRID_RADIUS; r <= board.GRID_RADIUS; r++) {
    if (board.isOnBoard({ q: 1, r })) {
      block({ q: 1, r });
    }
  }
}

const fractionalQ = (p: { x: number; z: number }) =>
  (Math.sqrt(3) / 3) * p.x - (1 / 3) * p.z;

// a walker on a bank corner, slightly inside the river tile (1, 0)
function bankWalker(destination: HexCoordinates): Walker {
  const walker = settlers.createWalker(1, 1);
  const corner = net.getCorner({ q: 0, r: 0 }, { q: 0, r: 1 }, { q: 1, r: 0 });
  const center = hexToPixel(1, 0);
  walker.x = corner.x + (center.x - corner.x) * 0.1;
  walker.z = corner.z + (center.z - corner.z) * 0.1;
  walker.destination = [destination];
  walker.visit = undefined;
  return walker;
}

test("a walker on a bank corner that rounds to the river stays on its bank", () => {
  buildRiver();
  const walker = bankWalker({ q: 0, r: -2 });
  expect(same(pixelToHex(walker), { q: 1, r: 0 })).toBe(true);
  expect(same(settlers.getStandingTile(walker), { q: 1, r: 0 })).toBe(false);
  settlers.planRoute(walker);
  expect(walker.blocked).toBe(false);
  for (const point of [{ x: walker.x, z: walker.z }, ...walker.path]) {
    expect(fractionalQ(point)).toBeLessThan(1);
  }
  for (const { edge } of walker.path) {
    if (edge) {
      expect(net.isEdgeWalkable(edge[0], edge[1])).toBe(true);
    }
  }
});

test("a walker on a bank corner is blocked from a destination on the other bank", () => {
  buildRiver();
  const walker = bankWalker({ q: 2, r: 0 });
  settlers.planRoute(walker);
  expect(walker.blocked).toBe(true);
  expect(walker.path).toEqual([]);
});

test("a settler on a remaining tile of a partly overbuilt sports field walks into the new one", () => {
  const { BuildingDefinition: defs } = definitions;
  board.placeBuilding({ q: 0, r: 0 }, defs.SportsField, 0, 0);
  board.placeBuilding({ q: 1, r: 1 }, defs.SportsField, 0, 0);
  const walker = settlers.createWalker(1, 1);
  place(walker, { q: 0, r: 0 });
  const destination = [
    { q: 1, r: 1 },
    { q: 1, r: 0 },
  ];
  walker.destination = destination;
  walker.visit = undefined;
  expect(() => settlers.planRoute(walker)).not.toThrow();
  expect(walker.blocked).toBe(false);
  expect(walker.path.length).toBeGreaterThan(0);
  let arrived = false;
  run(walker, 5, () => {
    arrived ||= destination.some((tile) =>
      same(settlers.getStandingTile(walker), tile),
    );
  });
  expect(arrived).toBe(true);
});

test("the standing tile of a walker in open water is that water tile", () => {
  const tile = { q: 5, r: 5 };
  block(tile);
  for (const d of settlers.DIRECTIONS) {
    block({ q: tile.q + d.q, r: tile.r + d.r });
  }
  const walker = settlers.createWalker(1, 1);
  place(walker, tile);
  expect(same(settlers.getStandingTile(walker), tile)).toBe(true);
});

test("a roaming walker never changes the bank of the river", () => {
  buildRiver();
  const walker = settlers.createWalker(1, 7);
  place(walker, { q: 0, r: 0 });
  run(walker, 300, () => {
    expect(fractionalQ(walker)).toBeLessThan(1.05);
  });
});

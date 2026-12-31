import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let net: typeof import("../../src/engine/edgeNetwork");
let rail: typeof import("../../src/engine/railNetwork");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  net = await import("../../src/engine/edgeNetwork");
  rail = await import("../../src/engine/railNetwork");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

// a straight row of tiles in the far south west, away from the river
const row = (from: number, count: number, r = 10): HexCoordinates[] =>
  Array.from({ length: count }, (_, i) => ({ q: -30 + from + i, r }));

function lay(tiles: HexCoordinates[], finished = true) {
  for (const tile of tiles) {
    board.placeBuilding(
      tile,
      definitions.BuildingDefinition.Track,
      finished ? 0 : 8,
    );
  }
}

// the 1-based positions in the row that carry a station
const stationsOf = (tiles: HexCoordinates[]) =>
  tiles.flatMap((tile, i) => (rail.isStation(tile) ? [i + 1] : []));

test("a track has the specified figures", () => {
  expect(definitions.BuildingDefinition.Track).toMatchObject({
    size: 1,
    ecology: 0.5,
    cost: { steel: 2, planks: 1, labor: 8 },
    maxBuilders: 2,
    recycling: { steel: 1 },
  });
  expect(definitions.BuildingTypes.Track.category).toBe("MOBILITY");
  expect(definitions.isInBuildMenu("Track")).toBe(true);
  expect(definitions.BuildingDefinition.RailBridge.cost).toMatchObject({
    steel: 6,
    planks: 8,
    labor: 24,
  });
});

test("a straight track of 13 tiles has stations on tiles 1, 7 and 13", () => {
  const tiles = row(0, 13);
  lay(tiles);
  expect(stationsOf(tiles)).toEqual([1, 7, 13]);
});

test("a track of 10 tiles has stations on 1, 7 and 10, extended to 11 on 1, 7 and 11", () => {
  const tiles = row(0, 11);
  lay(tiles.slice(0, 10));
  expect(stationsOf(tiles)).toEqual([1, 7, 10]);
  lay(tiles.slice(10));
  expect(stationsOf(tiles)).toEqual([1, 7, 11]);
});

test("a single track tile and tracks under construction have no station", () => {
  const tiles = row(0, 3);
  lay([tiles[0]]);
  lay(tiles.slice(1), false);
  expect(rail.getStations()).toEqual([]);
  expect(rail.getRailNetworks()).toHaveLength(1);
});

test("the count starts at the oldest tile, also in the middle", () => {
  const tiles = row(0, 9);
  lay([tiles[4]]);
  lay(tiles.filter((_, i) => i !== 4));
  // the oldest tile is tile 5: a station there (4 steps to each end) and
  // on both ends
  expect(stationsOf(tiles)).toEqual([1, 5, 9]);
});

test("every end of a branch is a station", () => {
  // a Y: a stem of 3 tiles and two arms of 3 tiles each
  const stem = row(0, 4);
  const arm1 = [
    { q: stem[3].q + 1, r: 10 },
    { q: stem[3].q + 2, r: 10 },
  ];
  const arm2 = [
    { q: stem[3].q, r: 11 },
    { q: stem[3].q - 1, r: 12 },
  ];
  lay([...stem, ...arm1, ...arm2]);
  expect(rail.getStations().length).toBe(3);
  expect(rail.isStation(stem[0])).toBe(true);
  expect(rail.isStation(arm1[1])).toBe(true);
  expect(rail.isStation(arm2[1])).toBe(true);
  expect(rail.isStation(stem[3])).toBe(false);
});

test("a ring has no ends: only the oldest tile is a station", () => {
  const center = { q: -20, r: 10 };
  const ring = [
    { q: 1, r: 0 },
    { q: 1, r: -1 },
    { q: 0, r: -1 },
    { q: -1, r: 0 },
    { q: -1, r: 1 },
    { q: 0, r: 1 },
  ].map(({ q, r }) => ({ q: center.q + q, r: center.r + r }));
  lay(ring);
  expect(rail.getStations()).toEqual([ring[0]]);
});

test("joining two networks applies the count of the older one", () => {
  const first = row(0, 5);
  const second = row(6, 8);
  lay(first);
  lay(second);
  expect(rail.getRailNetworks()).toHaveLength(2);
  // the older network has stations on 1 and 5, the younger on 6, 12 and 13
  expect(stationsOf([...first, ...second])).toEqual([1, 5, 6, 12, 13]);
  const bridge = row(5, 1);
  lay(bridge);
  const all = [...first, ...bridge, ...second];
  expect(rail.getRailNetworks()).toHaveLength(1);
  expect(stationsOf(all)).toEqual([1, 7, 13, 14]);
});

test("the network with the next tile: a new network", () => {
  const next = rail.getNetworkWithTile(row(0, 1)[0]);
  expect(next).toEqual({
    length: 1,
    stations: 0,
    stationTiles: [],
    trains: 0,
  });
});

test("the network with the next tile: an extended network", () => {
  const tiles = row(0, 12);
  lay(tiles.slice(0, 11));
  const before = rail.summarizeNetwork(rail.getRailNetworks()[0]);
  expect(before).toMatchObject({ length: 11, stations: 3, trains: 1 });
  const next = rail.getNetworkWithTile(tiles[11]);
  expect(next).toMatchObject({ length: 12, stations: 3, trains: 1 });
  // the end moves to the new tile; the future stations are marked
  expect(next.stationTiles).toEqual([tiles[0], tiles[6], tiles[11]]);
  // nothing was built
  expect(rail.getRailNetworks()[0].tiles).toHaveLength(11);
});

test("the network with the next tile: two networks joined", () => {
  const first = row(0, 5);
  const second = row(6, 8);
  lay(first);
  lay(second);
  const joint = row(5, 1)[0];
  const next = rail.getNetworkWithTile(joint);
  expect(next).toMatchObject({ length: 14, stations: 4, trains: 1 });
  expect(next.stationTiles).toEqual([
    first[0],
    { q: -30 + 6, r: 10 },
    { q: -30 + 12, r: 10 },
    { q: -30 + 13, r: 10 },
  ]);
});

test("demolition splits a network", () => {
  const tiles = row(0, 13);
  lay(tiles);
  board.setBuilding(tiles[6], definitions.BuildingDefinition.ClearedLand);
  expect(rail.getRailNetworks()).toHaveLength(2);
  // the older network keeps its count, the other one starts at its oldest tile
  expect(stationsOf(tiles)).toEqual([1, 6, 8, 13]);
});

test("walking routes are the same before and after a track on cleared land", () => {
  const tiles = row(0, 3);
  for (const tile of tiles) {
    board.setBuilding(tile, definitions.BuildingDefinition.ClearedLand);
  }
  const target = [{ q: tiles[2].q + 3, r: 10 }];
  const keys = (route: ReturnType<typeof net.findEdgeRoute>) =>
    route?.map((node) => node.key);
  const before = keys(net.findEdgeRoute(tiles[0], target));
  expect(before).toBeDefined();
  lay(tiles);
  expect(keys(net.findEdgeRoute(tiles[0], target))).toEqual(before);
});

test("getTrackRoute lists the tiles of the shortest way along the track, both ends included", () => {
  const tiles = row(1, 4);
  // a branch that is not on the way
  const branch = { q: tiles[1].q, r: tiles[1].r + 1 };
  lay([...tiles, branch]);
  const [network] = rail.getRailNetworks();
  expect(rail.getTrackRoute(network, tiles[0], tiles[3])).toEqual(tiles);
  expect(rail.getTrackRoute(network, tiles[3], tiles[0])).toEqual(
    [...tiles].reverse(),
  );
  expect(rail.getTrackRoute(network, tiles[0], branch)).toEqual([
    tiles[0],
    tiles[1],
    branch,
  ]);
  expect(rail.getTrackRoute(network, tiles[2], tiles[2])).toEqual([tiles[2]]);
  // a tile that is not on the network has no route
  expect(
    rail.getTrackRoute(network, tiles[0], { q: tiles[0].q, r: 20 }),
  ).toEqual([]);
});

test("a rail bridge connects tracks on both banks and adds no walking route", () => {
  const course = board.getRiverCourse(board.GRID_RADIUS);
  const site = course.find((tile) => tile.r === 0)!;
  const west = { q: site.q - 1, r: 0 };
  const east = { q: site.q + 1, r: 0 };
  expect(game.canPlace("Track", site)).toBe(true);
  expect(game.canPlace("Bridge", site)).toBe(true);
  const crossing = () =>
    net.findEdgeRoute(west, [east])?.some((node) => node.tiles.length === 1) ??
    false;
  const noRoute = net.findEdgeRoute(west, [east]);
  lay([west, east]);
  expect(rail.getRailNetworks()).toHaveLength(2);
  board.placeBuilding(site, definitions.BuildingDefinition.RailBridge, 0);
  expect(board.getBuilding(site)!.type).toBe("RailBridge");
  expect(rail.getRailNetworks()).toHaveLength(1);
  expect(rail.getStations()).toEqual([west, east]);
  expect(net.isLand(site)).toBe(false);
  expect(crossing()).toBe(false);
  // the route around the river is no shorter than before
  expect(net.findEdgeRoute(west, [east])).toEqual(noRoute);
});

test("a track on a river tile is built as a rail bridge, one per tile", () => {
  const course = board.getRiverCourse(board.GRID_RADIUS);
  const site = course.find((tile) => tile.r === 0)!;
  const mouth = course[course.length - 1];
  expect(game.canPlace("Track", mouth)).toBe(false);
  game.grantResources({ steel: 6, planks: 8 });
  expect(game.canPlace("Track", site)).toBe(true);
  game.build("Track", site);
  expect(board.getBuilding(site)!.type).toBe("RailBridge");
  expect(game.canPlace("Track", site)).toBe(false);
  expect(game.canPlace("Bridge", site)).toBe(false);
  game.build("Track", { q: site.q + 1, r: 0 });
  expect(board.getBuilding({ q: site.q + 1, r: 0 })!.type).toBe("Track");
});

test("a bridge tile takes no track and a rail bridge is demolished to the river", () => {
  const course = board.getRiverCourse(board.GRID_RADIUS);
  const site = course.find((tile) => tile.r === 0)!;
  board.placeBuilding(site, definitions.BuildingDefinition.Bridge, 0);
  expect(game.canPlace("Track", site)).toBe(false);
  board.setBuilding(site, definitions.BuildingDefinition.River);
  board.placeBuilding(site, definitions.BuildingDefinition.RailBridge, 0);
  const placed = board.getPlacedBuilding(site)!;
  expect(game.demolish(placed)).toBe(true);
  expect(board.getBuilding(site)!.type).toBe("River");
});

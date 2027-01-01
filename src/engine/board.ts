import {
  BuildingDefinition,
  BuildingTypes,
  type Building,
  type BuildingType,
} from "./gameDefinitions";
import { check, isInteger, isNumber } from "./saveData";
import {
  ExtensionDefinitions,
  getExtensionSiteBuilding,
  getFieldCount,
  getResidentPlaces,
  isGroundFloorExtension,
  type ExtensionType,
} from "./extensions";
import {
  SAPLING_WEEKS,
  STANDS_PER_TILE,
  freshlyCut,
  getForestEcology,
  getMatureStands,
  takeCutTiles,
} from "./forestStands";
import { STOCK_MATERIALS, type StockMaterial } from "./stocks";

// half the height of the board (mountain edge r = -GRID_RADIUS to sea edge
// r = GRID_RADIUS) and the size of the start board
export const GRID_RADIUS = 30;

// the board grows by this many tiles on each of the four slanted edges
export const EXPANSION_STEP = 5;
// share of the tiles that are neither forest nor river that triggers a step
export const EXPANSION_SHARE = 0.25;
// at most 461 tiles wide: 40 steps of 5 tiles on each edge
export const MAX_EXPANSIONS = 40;

// the four slanted edges of the board: qMin <= q <= qMax and sMin <= s <= sMax
// with s = -q - r (the rows r = ±GRID_RADIUS never move)
export type BoardBounds = {
  qMin: number;
  qMax: number;
  sMin: number;
  sMax: number;
};

function startBounds(): BoardBounds {
  return {
    qMin: -GRID_RADIUS,
    qMax: GRID_RADIUS,
    sMin: -GRID_RADIUS,
    sMax: GRID_RADIUS,
  };
}

// whether the board grows by one step: enough used tiles and steps left
export function shouldExpand(
  usedTiles: number,
  totalTiles: number,
  expansions: number,
  maxExpansions = MAX_EXPANSIONS,
): boolean {
  return (
    expansions < maxExpansions && usedTiles >= EXPANSION_SHARE * totalTiles
  );
}

export type HexCoordinates = {
  q: number;
  r: number;
};

// a building that was placed on the board, shared by all tiles of its footprint;
// as long as remainingWork is set it is a construction site
export type PlacedBuilding = {
  building: Building;
  center: HexCoordinates;
  // size 3 only: which way the triangle of tiles points (see getTriangle)
  orientation?: Orientation;
  remainingWork?: number;
  // construction sites only: construction material (wood, or planks for
  // buildings with a plank cost) in the site's own supply and material that is
  // still to be used up (the cost minus the material already used)
  siteWood?: number;
  remainingWood?: number;
  // construction sites with a concrete cost: concrete in the site's own supply
  // and concrete still to be used up
  siteConcrete?: number;
  remainingConcrete?: number;
  // construction sites with a steel cost: steel in the site's own supply and
  // steel still to be used up
  siteSteel?: number;
  remainingSteel?: number;
  // finished steelworks and concrete plants: own supply of ore or stone (missing
  // means empty), delivery time plus one week of consumption, lost when the
  // plant is replaced
  plantOre?: number;
  plantStone?: number;
  // construction sites only: worker-weeks per builder and week, locked from the
  // satisfaction when the site was placed, and the planned weeks at that rate
  workRate?: number;
  originalPlan?: number;
  // finished sawmills: own wood supply (missing means empty), at most one
  // week's consumption, lost when the sawmill is replaced
  sawmillWood?: number;
  // finished buildings with a storage for wood or planks: the stock they hold
  // (see stocks.ts)
  stock?: Partial<Record<StockMaterial, number>>;
  // finished woodcutters and settlers' camps: the wood in the yard (missing
  // means empty); it counts neither for the wood nor for the capacity of the city
  yard?: number;
  // finished buildings: maintenance not done yet in worker-weeks (missing
  // means none, see maintenance.ts)
  maintenanceArrears?: number;
  sequence: number; // placement order, oldest first
  // forest tiles: weeks of the cuts of the stands that were cut (see
  // forestStands.ts); missing means three mature stands
  cutWeeks?: number[];
  // cleared land: the week it was cleared; it becomes forest after a while
  clearedSince?: number;
  // finished buildings: the extensions they hold (see extensions.ts)
  extensions?: ExtensionType[];
  // extension sites: the extension and the finished building it extends; the
  // site has the footprint of the host and the cost of the extension and is
  // not on the board, but in the same queue as the construction sites
  extension?: ExtensionType;
  host?: PlacedBuilding;
  // finished buildings: the entries of the finished ground-floor facilities, in
  // the order they were finished; each has the standalone definition, the
  // center of the house and the sequence of its site, and is listed by
  // getPlacedBuildings but is not on the board
  facilities?: PlacedBuilding[];
  // the entry of a ground-floor facility: the house it is part of
  facilityOf?: PlacedBuilding;
  // ground-floor extension sites and their facility entries: the index of the
  // tile of the house the facility keeps until it is cancelled or removed;
  // field solar sites: the index of the field (see FIELD_SOLAR_RING)
  tile?: number;
  // finished farms: the indexes of the fields with finished solar panels, in
  // the order of the "FieldSolar" entries of `extensions` (one per field)
  fields?: number[];
};

let nextSequence = 0;
let extensionSites: PlacedBuilding[] = [];
let boardVersion = 0;
let bounds = startBounds();
let expansions = 0;
// the next sequence at the time of each expansion (for the save)
let expansionSequences: number[] = [];
// the tiles that addMissingTiles made; one that still is as made is not saved
const startTiles = new WeakSet<PlacedBuilding>();
const tiles = new Map<HexLocation, PlacedBuilding>();
// the values kept per tile (see "kept values" below); undefined while the board
// is being restored
let kept: TileIndex | undefined;
// the week the forest tiles of the index are valued in
let indexWeek = 0;
// how many tiles the index looked at since the start (for tests)
let tilesLooked = 0;
addMissingTiles();
kept = buildIndex();
type HexLocation = string;

export function getBoardBounds(): BoardBounds {
  return { ...bounds };
}

export function getExpansions(): number {
  return expansions;
}

// moves the four slanted edges outward by one step; the new tiles are forest
export function expandBoard() {
  bounds = {
    qMin: bounds.qMin - EXPANSION_STEP,
    qMax: bounds.qMax + EXPANSION_STEP,
    sMin: bounds.sMin - EXPANSION_STEP,
    sMax: bounds.sMax + EXPANSION_STEP,
  };
  expansions++;
  expansionSequences.push(nextSequence);
  addMissingTiles();
  boardVersion++;
}

// at the end of the weekly tick: grows the board by one step when a quarter of
// it is used (limit as parameter for tests)
export function expandBoardIfNeeded(maxExpansions = MAX_EXPANSIONS): boolean {
  if (
    !shouldExpand(
      getBuiltTileCount(),
      getIndex().totals.count,
      expansions,
      maxExpansions,
    )
  ) {
    return false;
  }
  expandBoard();
  return true;
}

// increases whenever buildings are placed or completed (for caches)
export function getBoardVersion(): number {
  return boardVersion;
}

// every tile that holds anything other than forest or water: the camp, buildings
// and construction sites
export function getBuiltTiles(): HexCoordinates[] {
  const built: HexCoordinates[] = [];
  for (const [location, placed] of landEntries()) {
    const category = BuildingTypes[placed.building.type].category;
    if (category !== "FOREST" && category !== "WATER") {
      const [q, r] = location.split(",").map(Number);
      built.push({ q, r });
    }
  }
  return built;
}

// the entries of the land tiles; buildings on sea and mountain tiles (see areas.ts) are
// entries too, but count neither for the growth of the board nor for the ecology
function landEntries(): [HexLocation, PlacedBuilding][] {
  return [...tiles].filter(([location]) => {
    const [q, r] = location.split(",").map(Number);
    return isOnBoard({ q, r });
  });
}

// takes a building off a tile that is not land: the tile is empty again and has no entry
export function clearTile(location: HexCoordinates) {
  boardVersion++;
  tiles.delete(toHexLocation(location));
  retile(toHexLocation(location));
}

function uniquePlaced(): PlacedBuilding[] {
  return [...new Set(tiles.values())];
}

// every finished building once, as placed (for production and housing)
// The list is built once per board version; callers get a copy.
let finishedCache: { version: number; list: PlacedBuilding[] } | undefined;
export function getPlacedBuildings(): PlacedBuilding[] {
  if (finishedCache?.version !== boardVersion) {
    finishedCache = {
      version: boardVersion,
      list: uniquePlaced()
        .filter((placed) => placed.remainingWork === undefined)
        .flatMap((placed) =>
          placed.facilities ? [placed, ...placed.facilities] : [placed],
        ),
    };
  }
  return [...finishedCache.list];
}

// the places of a placed building: its residents minus what a finished
// ground-floor extension takes (the one place that decides it)
export function getPlacedResident(placed: PlacedBuilding): number {
  return getResidentPlaces(
    placed.building.resident,
    placed.extensions,
    placed.building.type,
  );
}

// every finished building once (for production and housing)
export function getBuildings(): Building[] {
  return getPlacedBuildings().map((placed) => placed.building);
}

// the placed building (with its center) that covers a tile
export function getPlacedBuilding(
  location: HexCoordinates,
): PlacedBuilding | undefined {
  return tiles.get(toHexLocation(location));
}

// whether a placed building (or ground-floor facility) is still on the board
export function isStanding(placed: PlacedBuilding): boolean {
  const house = placed.facilityOf ?? placed;
  return (
    tiles.get(toHexLocation(placed.center)) === house &&
    (house === placed || house.facilities?.includes(placed) === true)
  );
}

// the construction sites in placement order (oldest first)
export function getConstructionSites(): PlacedBuilding[] {
  return uniquePlaced()
    .filter((placed) => placed.remainingWork !== undefined)
    .sort((a, b) => a.sequence - b.sequence);
}

// the extension sites in the order they were ordered; a site whose building
// was demolished or replaced is gone
export function getExtensionSites(): PlacedBuilding[] {
  extensionSites = extensionSites.filter(
    ({ host }) => tiles.get(toHexLocation(host!.center)) === host,
  );
  return [...extensionSites].sort((a, b) => a.sequence - b.sequence);
}

// all sites of buildings and extensions in the order they were ordered (oldest
// first); they share the builders and the planks
export function getSiteQueue(): PlacedBuilding[] {
  return [...getConstructionSites(), ...getExtensionSites()].sort(
    (a, b) => a.sequence - b.sequence,
  );
}

// the extension types a finished building holds or is building
export function getExtensionTypes(host: PlacedBuilding): ExtensionType[] {
  return [
    ...(host.extensions ?? []),
    ...getExtensionSites()
      .filter((site) => site.host === host)
      .map((site) => site.extension!),
  ];
}

// reduces the remaining work of a site; it stays a site until completeSites
export function workOnSite(site: PlacedBuilding, workers: number) {
  site.remainingWork = site.remainingWork! - workers;
}

// the state of a new site: work, supply, material still to be used up and the
// planned weeks at the work rate
function getSiteState(
  building: Building,
  remainingWork: number,
  siteWood: number,
  workRate: number,
): Partial<PlacedBuilding> {
  return {
    remainingWork,
    siteWood,
    workRate,
    originalPlan: Math.ceil(
      (remainingWork / (building.maxBuilders * workRate)) * (1 - 1e-9),
    ),
    // no building costs both wood and planks
    remainingWood: building.cost.wood + building.cost.planks,
    ...(building.cost.concrete > 0 && {
      siteConcrete: 0,
      remainingConcrete: building.cost.concrete,
    }),
    ...(building.cost.steel > 0 && {
      siteSteel: 0,
      remainingSteel: building.cost.steel,
    }),
  };
}

// the wings of a house that a finished or ordered facility holds
export function getUsedFacilityTiles(host: PlacedBuilding): Set<number> {
  return new Set([
    ...(host.facilities ?? []).map(({ tile }) => tile!),
    ...getExtensionSites()
      .filter(
        (site) => site.host === host && isGroundFloorExtension(site.extension!),
      )
      .map(({ tile }) => tile!),
  ]);
}

// the first tile of a house that no finished or ordered facility holds
function getFreeFacilityTile(host: PlacedBuilding): number {
  const used = getUsedFacilityTiles(host);
  let tile = 0;
  while (used.has(tile)) {
    tile++;
  }
  return tile;
}

// orders an extension of a finished building: a site at the end of the queue;
// `tile` is the field of solar panels or the wing of a ground-floor facility
// (without one the first free wing)
export function placeExtension(
  host: PlacedBuilding,
  extension: ExtensionType,
  workRate = 1,
  tile?: number,
): PlacedBuilding {
  const building = getExtensionSiteBuilding(extension, host.building.type);
  if (tile === undefined && isGroundFloorExtension(extension)) {
    tile = getFreeFacilityTile(host);
  }
  const site: PlacedBuilding = {
    building,
    center: host.center,
    sequence: nextSequence++,
    extension,
    host,
    ...(tile !== undefined && { tile }),
    ...getSiteState(building, building.cost.labor, 0, workRate),
  };
  extensionSites.push(site);
  boardVersion++;
  return site;
}

// drops an extension site (cancelled)
export function removeExtensionSite(site: PlacedBuilding) {
  extensionSites = extensionSites.filter((other) => other !== site);
  boardVersion++;
}

// the extension sites of a building for one extension (one per field for field
// solar), in the order they were ordered
export function getHostSites(
  host: PlacedBuilding,
  extension: ExtensionType,
): PlacedBuilding[] {
  return getExtensionSites().filter(
    (site) => site.host === host && site.extension === extension,
  );
}

// takes a finished extension off its building (all its fields for field solar);
// false if it does not hold it
export function removeFinishedExtension(
  host: PlacedBuilding,
  extension: ExtensionType,
): boolean {
  if (
    !host.extensions?.includes(extension) ||
    tiles.get(toHexLocation(host.center)) !== host
  ) {
    return false;
  }
  host.extensions = host.extensions.filter((held) => held !== extension);
  if (extension === "FieldSolar") {
    delete host.fields;
  }
  if (isGroundFloorExtension(extension)) {
    host.facilities = host.facilities!.filter(
      ({ building }) => building.type !== extension,
    );
    if (host.facilities.length === 0) {
      delete host.facilities;
    }
  }
  boardVersion++;
  return true;
}

// turns the sites without remaining work into finished buildings; finished
// extensions go to their building and are not returned
export function completeSites(): PlacedBuilding[] {
  const finishedExtensions = getExtensionSites().filter(
    (site) => site.remainingWork! <= 0,
  );
  for (const site of finishedExtensions) {
    const host = site.host!;
    (host.extensions ??= []).push(site.extension!);
    if (site.extension === "FieldSolar") {
      (host.fields ??= []).push(site.tile!);
    }
    if (isGroundFloorExtension(site.extension!)) {
      (host.facilities ??= []).push({
        building: BuildingDefinition[site.extension as BuildingType],
        center: host.center,
        sequence: site.sequence,
        facilityOf: host,
        tile: site.tile,
      });
    }
  }
  extensionSites = extensionSites.filter(
    (site) => !finishedExtensions.includes(site),
  );
  const completed = getConstructionSites().filter(
    (site) => site.remainingWork! <= 0,
  );
  for (const site of completed) {
    delete site.remainingWork;
    delete site.siteWood;
    delete site.remainingWood;
    delete site.siteConcrete;
    delete site.remainingConcrete;
    delete site.siteSteel;
    delete site.remainingSteel;
    delete site.workRate;
    delete site.originalPlan;
    for (const tile of getPlacedFootprint(site)) {
      retile(toHexLocation(tile));
    }
  }
  boardVersion++;
  return completed;
}

// the building of every tile (for per-tile values such as ecology); the tiles
// of a construction site count with ecology 0
// the ecology of a forest tile depends on its mature stands in the week
export function getTileBuildings(week: number): Building[] {
  return landEntries().map(([, placed]) => {
    if (placed.remainingWork !== undefined) {
      return { ...placed.building, ecology: 0 };
    }
    return placed.building === BuildingDefinition.Forest
      ? {
          ...placed.building,
          ecology: getForestEcology(getMatureStands(placed, week)),
        }
      : placed.building;
  });
}

// what the ecology report compares: every tile with its building type, its
// ecology (as in getTileBuildings) and whether it is a construction site;
// keyed by the tile location
export type TileEcology = {
  location: string;
  type: Building["type"];
  ecology: number;
  site: boolean;
};

export function getTileEcologies(week: number): TileEcology[] {
  const buildings = getTileBuildings(week);
  return landEntries().map(([location, placed], i) => ({
    location,
    type: placed.building.type,
    ecology: buildings[i].ecology,
    site: placed.remainingWork !== undefined,
  }));
}

// ---- kept values ----
// The ecology, the counts per building type and the built tiles are kept and
// updated when a tile changes (placing, finishing, demolishing, clearing,
// regrowth, a cut stand, stands that grow up with the week), so that a week
// looks only at the tiles that changed. getTileEcologies is the full
// calculation that the kept values must equal.

// what the index keeps of a land tile; order is the position in the list of
// land tiles (the order of the reports)
type Counted = TileEcology & { built: boolean; order: number };

// kept sums: tiles per ecology value, per type, built tiles, land tiles
type Totals = {
  byEcology: Map<number, number>;
  byType: Map<Building["type"], number>;
  built: number;
  count: number;
};

type TileIndex = {
  counted: Map<HexLocation, Counted>;
  totals: Totals;
  // the tiles as they were at the end of the last weekly tick, for the tiles
  // that changed since (undefined: the tile is new)
  sinceTick: Map<HexLocation, Counted | undefined>;
  // forest tiles with stands that are still growing, and cleared land
  growing: Set<HexLocation>;
  cleared: Set<HexLocation>;
  nextOrder: number;
};

function addToMap<Key>(map: Map<Key, number>, key: Key, step: number) {
  const next = (map.get(key) ?? 0) + step;
  if (next === 0) {
    map.delete(key);
  } else {
    map.set(key, next);
  }
}

function addToTotals(totals: Totals, tile: Counted, step: number) {
  addToMap(totals.byEcology, tile.ecology, step);
  addToMap(totals.byType, tile.type, step);
  totals.built += tile.built ? step : 0;
  totals.count += step;
}

function buildIndex(): TileIndex {
  const state: TileIndex = {
    counted: new Map(),
    totals: { byEcology: new Map(), byType: new Map(), built: 0, count: 0 },
    sinceTick: new Map(),
    growing: new Set(),
    cleared: new Set(),
    nextOrder: 0,
  };
  for (const [location] of landEntries()) {
    retileIn(state, location);
  }
  state.sinceTick.clear();
  return state;
}

// the tile as the ecology report sees it in a week
function evaluateTile(
  location: HexLocation,
  placed: PlacedBuilding,
  order: number,
): Counted {
  const site = placed.remainingWork !== undefined;
  const category = BuildingTypes[placed.building.type].category;
  return {
    location,
    type: placed.building.type,
    ecology: site
      ? 0
      : placed.building === BuildingDefinition.Forest
        ? getForestEcology(getMatureStands(placed, indexWeek))
        : placed.building.ecology,
    site,
    built: category !== "FOREST" && category !== "WATER",
    order,
  };
}

// looks at one tile again after it changed and updates the kept values; land
// never turns into something else than land, a tile off the board is ignored
function retileIn(state: TileIndex, location: HexLocation) {
  const placed = tiles.get(location);
  const [q, r] = location.split(",").map(Number);
  if (placed === undefined || !isOnBoard({ q, r })) {
    return;
  }
  tilesLooked++;
  const old = state.counted.get(location);
  if (old) {
    addToTotals(state.totals, old, -1);
  }
  if (!state.sinceTick.has(location)) {
    state.sinceTick.set(location, old);
  }
  const tile = evaluateTile(location, placed, old?.order ?? state.nextOrder++);
  state.counted.set(location, tile);
  addToTotals(state.totals, tile, 1);
  const growing =
    !tile.site &&
    placed.building === BuildingDefinition.Forest &&
    getMatureStands(placed, indexWeek) < STANDS_PER_TILE;
  setMember(state.growing, location, growing);
  setMember(state.cleared, location, placed.clearedSince !== undefined);
}

function setMember(
  set: Set<HexLocation>,
  location: HexLocation,
  member: boolean,
) {
  if (member) {
    set.add(location);
  } else {
    set.delete(location);
  }
}

function retile(location: HexLocation) {
  retileIn(kept!, location);
}

// brings the kept values up to date for a week: forest tiles whose stands grew
// up and the tiles whose stands were cut since
function syncIndex(week: number): TileIndex {
  const state = kept!;
  if (week !== indexWeek) {
    indexWeek = week;
    for (const location of [...state.growing]) {
      retileIn(state, location);
    }
  }
  for (const tile of takeCutTiles()) {
    retileIn(state, toHexLocation((tile as PlacedBuilding).center));
  }
  return state;
}

function getIndex(): TileIndex {
  return kept!;
}

// how many tiles the kept values looked at since the start
export function getTilesLooked(): number {
  return tilesLooked;
}

function sumOf(byEcology: Map<number, number>): number {
  let sum = 0;
  for (const [ecology, tiles] of byEcology) {
    sum += ecology * tiles;
  }
  return sum;
}

// the sum of the ecology of all land tiles in a week and their number
export function getEcologyTotals(week: number): {
  sum: number;
  tiles: number;
} {
  const { totals } = syncIndex(week);
  return { sum: sumOf(totals.byEcology), tiles: totals.count };
}

// how many land tiles hold anything other than forest or water (kept; the
// same as getBuiltTiles().length)
export function getBuiltTileCount(): number {
  return getIndex().totals.built;
}

// how many land tiles hold each building type
export function getTileCounts(): Map<Building["type"], number> {
  return new Map(getIndex().totals.byType);
}

// what the ecology report of a weekly tick compares: the tiles that changed
// since the last one, in the order of the land tiles (a tile that is new does
// not count as changed), and the sums at the start and at the end
export type EcologyChanges = {
  changes: { before: TileEcology; after: TileEcology }[];
  tiles: number;
  openingSum: number;
  closingSum: number;
};

export function takeEcologyChanges(week: number): EcologyChanges {
  const state = syncIndex(week);
  const opening = new Map(state.totals.byEcology);
  const changed = [...state.sinceTick]
    .filter((entry): entry is [HexLocation, Counted] => entry[1] !== undefined)
    .map(([location, before]) => ({
      before,
      after: state.counted.get(location)!,
    }))
    .sort((a, b) => a.after.order - b.after.order);
  for (const { before, after } of changed) {
    addToMap(opening, after.ecology, -1);
    addToMap(opening, before.ecology, 1);
  }
  state.sinceTick.clear();
  return {
    changes: changed.map(({ before, after }) => ({
      before: toTileEcology(before),
      after: toTileEcology(after),
    })),
    tiles: state.totals.count,
    openingSum: sumOf(opening),
    closingSum: sumOf(state.totals.byEcology),
  };
}

function toTileEcology({ location, type, ecology, site }: Counted) {
  return { location, type, ecology, site };
}

// the tiles as they were at the end of the last weekly tick (for the save)
export function exportEcologyBaseline(week: number): TileEcology[] {
  const state = syncIndex(week);
  return landEntries().flatMap(([location]) => {
    const tile = state.sinceTick.has(location)
      ? state.sinceTick.get(location)
      : state.counted.get(location);
    return tile ? [toTileEcology(tile)] : [];
  });
}

// the kept values for a restored board and week; the baseline is what the
// next ecology report compares with
export function restoreEcologyBaseline(baseline: TileEcology[], week: number) {
  indexWeek = week;
  takeCutTiles();
  const state = buildIndex();
  kept = state;
  for (const tile of baseline) {
    const now = state.counted.get(tile.location);
    if (now) {
      state.sinceTick.set(tile.location, {
        ...tile,
        built: now.built,
        order: now.order,
      });
    }
  }
}

// turns cleared land that has been free for SAPLING_WEEKS into forest with
// three freshly cut stands; returns the tiles that changed
export function regrowClearedLand(week: number): HexCoordinates[] {
  const state = syncIndex(week);
  const changed = [...state.cleared]
    .filter(
      (location) => week - tiles.get(location)!.clearedSince! >= SAPLING_WEEKS,
    )
    .sort((a, b) => state.counted.get(a)!.order - state.counted.get(b)!.order)
    .map((location) => tiles.get(location)!.center);
  for (const tile of changed) {
    setBuilding(tile, BuildingDefinition.Forest, {
      cutWeeks: freshlyCut(week),
    });
  }
  return changed;
}

export function getBuilding(location: HexCoordinates) {
  return tiles.get(toHexLocation(location))?.building;
}

export function isUnderConstruction(location: HexCoordinates): boolean {
  return tiles.get(toHexLocation(location))?.remainingWork !== undefined;
}

// places a building on a single tile; forest and cleared land may carry the
// state of their stands or their clearing week
export function setBuilding(
  location: HexCoordinates,
  building: Building,
  state: Pick<PlacedBuilding, "cutWeeks" | "clearedSince"> = {},
) {
  boardVersion++;
  tiles.set(toHexLocation(location), {
    building,
    center: location,
    sequence: nextSequence++,
    ...state,
  });
  retile(toHexLocation(location));
}

// places a building on its whole footprint around the center; with
// remainingWork > 0 it is a construction site, which starts with siteWood in
// its supply
export function placeBuilding(
  center: HexCoordinates,
  building: Building,
  remainingWork = 0,
  siteWood = 0,
  workRate = 1,
  orientation?: Orientation,
) {
  boardVersion++;
  const placed: PlacedBuilding = {
    building,
    center,
    ...(orientation && { orientation }),
    sequence: nextSequence++,
    ...(remainingWork > 0 &&
      getSiteState(building, remainingWork, siteWood, workRate)),
  };
  for (const tile of getPlacedFootprint(placed)) {
    tiles.set(toHexLocation(tile), placed);
    retile(toHexLocation(tile));
  }
}

// footprint radius of the round building sizes 1, 7 and 19
export function getFootprintRadius(size: number): number {
  return { 1: 0, 7: 1, 19: 2 }[size]!;
}

// the three tiles of a size 3 building share one hex corner: "down" is the
// triangle with its third tile south of the others, "up" the one with it north
export type Orientation = "up" | "down";

// the tiles of a triangle; center is its westernmost tile (may be off the board)
export function getTriangle(
  center: HexCoordinates,
  orientation: Orientation,
): HexCoordinates[] {
  return [
    center,
    { q: center.q + 1, r: center.r },
    orientation === "down"
      ? { q: center.q, r: center.r + 1 }
      : { q: center.q + 1, r: center.r - 1 },
  ];
}

// the tiles of a building of this size at a position (may be off the board);
// the orientation only matters for size 3
export function getBuildingFootprint(
  size: number,
  center: HexCoordinates,
  orientation: Orientation = "down",
): HexCoordinates[] {
  return size === 3
    ? getTriangle(center, orientation)
    : getFootprint(center, getFootprintRadius(size));
}

// the tiles of a placed building
export function getPlacedFootprint(placed: PlacedBuilding): HexCoordinates[] {
  return getBuildingFootprint(
    placed.building.size,
    placed.center,
    placed.orientation,
  );
}

// all tiles with a hex distance <= radius from the center (may be off the board)
export function getFootprint(
  center: HexCoordinates,
  radius: number,
): HexCoordinates[] {
  const footprint: HexCoordinates[] = [];
  for (let dq = -radius; dq <= radius; dq++) {
    for (let dr = -radius; dr <= radius; dr++) {
      if (Math.abs(dq + dr) <= radius) {
        footprint.push({ q: center.q + dq, r: center.r + dr });
      }
    }
  }
  return footprint;
}

export function isOnBoard(coords: HexCoordinates): boolean {
  const s = -coords.q - coords.r;
  return (
    Math.abs(coords.r) <= GRID_RADIUS &&
    coords.q >= bounds.qMin &&
    coords.q <= bounds.qMax &&
    s >= bounds.sMin &&
    s <= bounds.sMax
  );
}

function toHexLocation(coords: HexCoordinates): HexLocation {
  return `${coords.q},${coords.r}`;
}

// the river from the mountain edge (r = -radius) to the sea edge (r = radius): exactly one tile
// per row, each adjacent to the previous one, following a gentle S-curve
export function getRiverCourse(radius: number): HexCoordinates[] {
  const target = (r: number) =>
    4 + 4 * Math.sin((Math.PI * (r + radius)) / radius);
  const u = (tile: HexCoordinates) => tile.q + tile.r / 2;
  let tile: HexCoordinates = {
    q: Math.round(target(-radius) + radius / 2),
    r: -radius,
  };
  const course = [tile];
  for (let r = -radius + 1; r <= radius; r++) {
    const straight = { q: tile.q, r };
    const west = { q: tile.q - 1, r };
    const distance = (candidate: HexCoordinates) =>
      Math.abs(u(candidate) - target(r));
    tile = distance(west) < distance(straight) ? west : straight;
    course.push(tile);
  }
  return course;
}

// fills every tile of the bounds that has no entry yet: river, camp and forest
function addMissingTiles() {
  const board = tiles;
  const river = new Set(getRiverCourse(GRID_RADIUS).map(toHexLocation));
  for (let q = bounds.qMin; q <= bounds.qMax; q++) {
    for (let r = -GRID_RADIUS; r <= GRID_RADIUS; r++) {
      const location = toHexLocation({ q, r });
      if (!isOnBoard({ q, r })) {
        continue;
      }
      if (!board.has(location)) {
        const placed: PlacedBuilding = {
          building: river.has(location)
            ? BuildingDefinition.River
            : q === 0 && r === 0
              ? BuildingDefinition.SettlersCamp
              : BuildingDefinition.Forest,
          center: { q, r },
          sequence: nextSequence++,
        };
        startTiles.add(placed);
        board.set(location, placed);
      }
      // new tiles, and tiles with a building that the board has grown around
      if (kept && !kept.counted.has(location)) {
        retile(location);
      }
    }
  }
}

// ---- save and restore ----

const NUMBER_FIELDS = [
  "remainingWork",
  "siteWood",
  "remainingWood",
  "remainingConcrete",
  "remainingSteel",
  "siteConcrete",
  "siteSteel",
  "plantOre",
  "plantStone",
  "workRate",
  "originalPlan",
  "sawmillWood",
  "yard",
  "maintenanceArrears",
  "clearedSince",
  "tile",
] as const;

// a placed building as plain data: its type name instead of the definition,
// the sequence of the host instead of the object; the center is missing in
// facilities (the one of the house)
export type SavedPlaced = {
  type: BuildingType;
  sequence: number;
  center?: [number, number];
  host?: number;
  orientation?: Orientation;
  extension?: ExtensionType;
  extensions?: ExtensionType[];
  fields?: number[];
  stock?: Partial<Record<StockMaterial, number>>;
  cutWeeks?: number[];
  facilities?: SavedPlaced[];
} & Partial<Record<(typeof NUMBER_FIELDS)[number], number>>;

export type BoardSave = {
  expansions: number;
  expansionSequences: number[];
  nextSequence: number;
  // every building once in placement order, without the untouched start tiles
  tiles: SavedPlaced[];
  extensionSites: SavedPlaced[];
  // the tiles that are not on the board (sea, mountains) with their position
  // in the order of all tiles, which the rules iterate
  offBoard: [number, string][];
};

function isUntouched(placed: PlacedBuilding): boolean {
  return (
    startTiles.has(placed) &&
    Object.values(placed).filter((value) => value !== undefined).length === 3
  );
}

function exportPlaced(placed: PlacedBuilding, withCenter = true): SavedPlaced {
  const { building, center, host, facilities, facilityOf, ...rest } = placed;
  void facilityOf;
  const saved = Object.fromEntries(
    Object.entries(rest).filter(([, value]) => value !== undefined),
  ) as SavedPlaced;
  saved.type = building.type;
  if (withCenter) {
    saved.center = [center.q, center.r];
  }
  if (host) {
    saved.host = host.sequence;
  }
  if (facilities) {
    saved.facilities = facilities.map((facility) =>
      exportPlaced(facility, false),
    );
  }
  return structuredClone(saved);
}

// the state of the board as plain JSON data
export function exportBoard(): BoardSave {
  return {
    expansions,
    expansionSequences: [...expansionSequences],
    nextSequence,
    tiles: uniquePlaced()
      .filter((placed) => !isUntouched(placed))
      .sort((a, b) => a.sequence - b.sequence)
      .map((placed) => exportPlaced(placed)),
    extensionSites: getExtensionSites().map((site) => exportPlaced(site)),
    offBoard: [...tiles.keys()]
      .map((key, at): [number, HexLocation] => [at, key])
      .filter(([, key]) => {
        const [q, r] = key.split(",").map(Number);
        return !isOnBoard({ q, r });
      }),
  };
}

// every placed building, facility and extension site by its sequence
export function getSequenceIndex(): Map<number, PlacedBuilding> {
  const placed = uniquePlaced();
  return new Map(
    [
      ...placed,
      ...placed.flatMap((house) => house.facilities ?? []),
      ...getExtensionSites(),
    ].map((one) => [one.sequence, one]),
  );
}

// a building that is no longer on the board, for references that outlive it
export function createDetached(): PlacedBuilding {
  return {
    building: BuildingDefinition.Forest,
    center: { q: 0, r: 0 },
    sequence: -1,
  };
}

function parseDefinition(type: unknown): Building {
  check(
    typeof type === "string" &&
      Object.prototype.hasOwnProperty.call(BuildingDefinition, type),
    `unknown building type ${String(type)}`,
  );
  return BuildingDefinition[type as BuildingType];
}

function parseExtension(extension: unknown): ExtensionType {
  check(
    typeof extension === "string" &&
      Object.prototype.hasOwnProperty.call(ExtensionDefinitions, extension),
    `unknown extension ${String(extension)}`,
  );
  return extension as ExtensionType;
}

// shares a value out over `count` parts that add up to it: whole numbers as
// evenly as possible (the first parts get the rest), other values equally
function shareOut(value: number, count: number): number[] {
  const base = Number.isInteger(value)
    ? Math.floor(value / count)
    : value / count;
  const rest = Number.isInteger(value) ? value - base * count : 0;
  return Array.from({ length: count }, (_, part) =>
    part < rest ? base + 1 : base,
  );
}

function parseNumbers(values: unknown): number[] {
  check(
    Array.isArray(values) && values.every(isNumber),
    "a list of numbers is expected",
  );
  return values;
}

// the building of the saved data on a center; facilities and sites pass the
// building they get from the type of their house or extension
function parsePlaced(
  saved: SavedPlaced,
  building: Building,
  center: HexCoordinates,
): PlacedBuilding {
  check(isInteger(saved.sequence), "sequence");
  const placed: PlacedBuilding = { building, center, sequence: saved.sequence };
  // a damaged save holds null where a delivery once made NaN: nothing was
  // delivered and the full cost remains
  saved = { ...saved };
  const isNull = (value: unknown) => value === null;
  for (const [site, remaining, cost] of [
    ["siteSteel", "remainingSteel", building.cost.steel],
    ["siteConcrete", "remainingConcrete", building.cost.concrete],
  ] as const) {
    if (isNull(saved[site]) || isNull(saved[remaining])) {
      saved[site] = 0;
      saved[remaining] = cost;
    }
    // a site that lacks the delivered amount starts with 0
    if (saved.remainingWork !== undefined && cost > 0) {
      saved[site] ??= 0;
    }
  }
  for (const field of NUMBER_FIELDS) {
    if (saved[field] !== undefined) {
      check(isNumber(saved[field]), field);
      placed[field] = saved[field];
    }
  }
  if (saved.orientation !== undefined) {
    check(["up", "down"].includes(saved.orientation), "orientation");
    placed.orientation = saved.orientation;
  }
  if (saved.extension !== undefined) {
    placed.extension = parseExtension(saved.extension);
  }
  if (saved.extensions !== undefined) {
    check(Array.isArray(saved.extensions), "extensions");
    placed.extensions = saved.extensions.map(parseExtension);
  }
  if (saved.fields !== undefined) {
    placed.fields = parseNumbers(saved.fields);
    check(
      placed.fields.length ===
        (placed.extensions ?? []).filter((held) => held === "FieldSolar")
          .length,
      "fields",
    );
  } else if (placed.extensions?.includes("FieldSolar")) {
    // a save from before the solar panels belonged to single fields: the
    // finished extension covers all fields of the farm
    const all = Array.from(
      { length: getFieldCount(building.type) },
      (_, field) => field,
    );
    placed.extensions = [
      ...placed.extensions.filter((held) => held !== "FieldSolar"),
      ...all.map((): ExtensionType => "FieldSolar"),
    ];
    placed.fields = all;
  }
  if (saved.stock !== undefined) {
    check(
      Object.values(saved.stock).every(isNumber) &&
        Object.keys(saved.stock).every((key) =>
          (STOCK_MATERIALS as readonly string[]).includes(key),
        ),
      "stock",
    );
    placed.stock = { ...saved.stock };
  }
  if (saved.cutWeeks !== undefined) {
    placed.cutWeeks = parseNumbers(saved.cutWeeks);
  }
  return placed;
}

function parseHouse(saved: SavedPlaced): PlacedBuilding {
  check(Array.isArray(saved.center) && saved.center.every(isInteger), "center");
  const [q, r] = saved.center;
  const placed = parsePlaced(saved, parseDefinition(saved.type), { q, r });
  if (saved.facilities !== undefined) {
    check(Array.isArray(saved.facilities), "facilities");
    placed.facilities = saved.facilities.map((facility) => ({
      ...parsePlaced(facility, parseDefinition(facility.type), placed.center),
      facilityOf: placed,
    }));
  }
  return placed;
}

// brings the board back to a saved state; impossible data throws before any
// state changes. Caches keyed by the board version are dropped.
export function restoreBoard(data: BoardSave) {
  check(
    isInteger(data.expansions) &&
      data.expansions >= 0 &&
      data.expansions <= MAX_EXPANSIONS,
    "expansions",
  );
  check(
    Array.isArray(data.expansionSequences) &&
      data.expansionSequences.length === data.expansions &&
      data.expansionSequences.every(isInteger),
    "expansionSequences",
  );
  check(isInteger(data.nextSequence), "nextSequence");
  check(
    Array.isArray(data.tiles) && Array.isArray(data.extensionSites),
    "tiles",
  );
  check(
    Array.isArray(data.offBoard) &&
      data.offBoard.every(
        ([at, key]) => isInteger(at) && typeof key === "string",
      ),
    "offBoard",
  );
  const houses = data.tiles.map(parseHouse);
  const sequences = new Set(houses.map(({ sequence }) => sequence));
  check(sequences.size === houses.length, "duplicate sequence");
  const index = new Map(houses.map((house) => [house.sequence, house]));
  let followingSequence = data.nextSequence;
  const sites = data.extensionSites.flatMap((saved) => {
    const host = index.get(saved.host!);
    check(host !== undefined, "host of an extension site");
    const extension = parseExtension(saved.extension);
    const building = getExtensionSiteBuilding(extension, host.building.type);
    if (extension === "FieldSolar" && saved.tile === undefined) {
      // a save from before the solar panels belonged to single fields: one
      // site per field, the work and the material are shared out
      const count = getFieldCount(host.building.type);
      const work = shareOut(saved.remainingWork!, count);
      const supply = shareOut(saved.siteWood ?? 0, count);
      const remaining = shareOut(saved.remainingWood ?? 0, count);
      return work.map((remainingWork, field) => {
        // the steel of the whole-farm order is no part of a field
        const { remainingSteel, ...rest } = saved;
        void remainingSteel;
        return {
          ...parsePlaced(
            {
              ...rest,
              sequence: field === 0 ? saved.sequence : followingSequence++,
              tile: field,
              remainingWork,
              siteWood: supply[field],
              remainingWood: remaining[field],
            },
            building,
            host.center,
          ),
          host,
        };
      });
    }
    return [
      {
        ...parsePlaced(saved, building, host.center),
        host,
      },
    ];
  });
  kept = undefined;
  tiles.clear();
  bounds = startBounds();
  expansions = 0;
  nextSequence = 0;
  expansionSequences = [];
  addMissingTiles();
  for (const sequence of data.expansionSequences) {
    nextSequence = sequence;
    expandBoard();
  }
  const footprint = new Map<HexLocation, PlacedBuilding>();
  for (const placed of houses) {
    for (const tile of getPlacedFootprint(placed)) {
      footprint.set(toHexLocation(tile), placed);
    }
  }
  const positions = new Map(data.offBoard.map(([at, key]) => [key, at]));
  const entries = [...tiles].map(
    ([key, placed]): [HexLocation, PlacedBuilding] => [
      key,
      footprint.get(key) ?? placed,
    ],
  );
  // the tiles that are not on the board go back to where they were inserted
  const late = [...footprint]
    .filter(([key]) => !tiles.has(key))
    .map(([key, placed]) => ({
      entry: [key, placed] as [HexLocation, PlacedBuilding],
      at: positions.get(key) ?? Number.MAX_SAFE_INTEGER,
    }))
    .sort((a, b) => a.at - b.at);
  for (const { entry, at } of late) {
    entries.splice(at, 0, entry);
  }
  tiles.clear();
  for (const [key, placed] of entries) {
    tiles.set(key, placed);
  }
  extensionSites = sites;
  nextSequence = followingSequence;
  finishedCache = undefined;
  boardVersion++;
  takeCutTiles();
  kept = buildIndex();
}

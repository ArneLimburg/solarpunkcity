import {
  getBoardVersion,
  getBuilding,
  getPlacedBuilding,
  getPlacedFootprint,
  GRID_RADIUS,
  isOnBoard,
  isUnderConstruction,
  type HexCoordinates,
} from "./board";
import { getNearestEdgeTile } from "./areas";
import { BuildingTypes } from "./gameDefinitions";
import { hexToPixel, tileKey } from "./hexGeometry";

// Routes over the corners and edges of the hex tiles (pure, no React and no
// Babylon). A corner is identified by its three adjacent tiles, an edge by its
// two; every edge (and every leg from a tile center to a corner) has the
// length HEX_SIZE, so lengths are counted in edges.

// a point of the network: a corner of the hex tiles (three tiles) or the
// center of a tile (one tile); `key` is the same whichever tile it is
// addressed from
export type NetworkNode = {
  key: string;
  x: number;
  z: number;
  tiles: HexCoordinates[];
};

const DIRECTIONS: readonly HexCoordinates[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

function add(a: HexCoordinates, b: HexCoordinates): HexCoordinates {
  return { q: a.q + b.q, r: a.r + b.r };
}

// the key of the edge between two adjacent tiles (tiles off the board count)
export function getEdgeKey(a: HexCoordinates, b: HexCoordinates): string {
  const [x, y] = [a, b].sort((s, t) => s.q - t.q || s.r - t.r);
  return `${x.q},${x.r}|${y.q},${y.r}`;
}

// the key of the corner between three mutually adjacent tiles
export function getCornerKey(
  a: HexCoordinates,
  b: HexCoordinates,
  c: HexCoordinates,
): string {
  // a sorting network on three tiles (no allocation: this runs for every
  // corner of every search)
  let x = a;
  let y = b;
  let z = c;
  let swap: HexCoordinates;
  if (x.q > y.q || (x.q === y.q && x.r > y.r)) {
    swap = x;
    x = y;
    y = swap;
  }
  if (y.q > z.q || (y.q === z.q && y.r > z.r)) {
    swap = y;
    y = z;
    z = swap;
  }
  if (x.q > y.q || (x.q === y.q && x.r > y.r)) {
    swap = x;
    x = y;
    y = swap;
  }
  return `${x.q},${x.r}|${y.q},${y.r}|${z.q},${z.r}`;
}

const cornerCache = new Map<string, NetworkNode>();

// the corner between three mutually adjacent tiles, at their centroid
export function getCorner(
  a: HexCoordinates,
  b: HexCoordinates,
  c: HexCoordinates,
): NetworkNode {
  const key = getCornerKey(a, b, c);
  let corner = cornerCache.get(key);
  if (!corner) {
    const points = [a, b, c].map((tile) => hexToPixel(tile.q, tile.r));
    corner = {
      key,
      x: (points[0].x + points[1].x + points[2].x) / 3,
      z: (points[0].z + points[1].z + points[2].z) / 3,
      tiles: [a, b, c],
    };
    cornerCache.set(key, corner);
  }
  return corner;
}

// the six corners of a tile
export function getTileCorners(tile: HexCoordinates): NetworkNode[] {
  return DIRECTIONS.map((direction, i) =>
    getCorner(
      tile,
      add(tile, direction),
      add(tile, DIRECTIONS[(i + 1) % DIRECTIONS.length]),
    ),
  );
}

// the center of a tile as a node (for additional links)
export function getCenterNode(tile: HexCoordinates): NetworkNode {
  const { x, z } = hexToPixel(tile.q, tile.r);
  return { key: `center:${tileKey(tile)}`, x, z, tiles: [tile] };
}

// a bridge stays water: its edges to the river tiles are blocked, only its
// links (see getBridgeLinks) cross
export function isLand(tile: HexCoordinates): boolean {
  return (
    isOnBoard(tile) &&
    BuildingTypes[getBuilding(tile)!.type].category !== "WATER" &&
    getBuilding(tile)!.type !== "Bridge" &&
    getBuilding(tile)!.type !== "RailBridge" // carries no pedestrians
  );
}

// a land tile of a river bank (the plant of a hydro power plant stands in the
// river)
function isBank(tile: HexCoordinates): boolean {
  return isLand(tile) && getBuilding(tile)!.type !== "HydroPowerPlant";
}

// the neighbors on the east and the west bank of a river tile
const EAST_BANK = [DIRECTIONS[0], DIRECTIONS[1], DIRECTIONS[5]];
const WEST_BANK = [DIRECTIONS[2], DIRECTIONS[3], DIRECTIONS[4]];

// whether a bridge may stand on the tile: a river tile (not a hydro power
// plant) with land on both banks, not at the river mouth
export function isBridgeSite(tile: HexCoordinates): boolean {
  return (
    isOnBoard(tile) &&
    getBuilding(tile)!.type === "River" &&
    tile.r < GRID_RADIUS &&
    [EAST_BANK, WEST_BANK].every((bank) =>
      bank.some((direction) => isBank(add(tile, direction))),
    )
  );
}

// the corners of a finished bridge tile that lie on a land bank
function getBridgeCorners(tile: HexCoordinates): NetworkNode[] {
  return getTileCorners(tile).filter((corner) =>
    corner.tiles.some(
      (other) => tileKey(other) !== tileKey(tile) && isBank(other),
    ),
  );
}

function isFinishedBridge(tile: HexCoordinates): boolean {
  return (
    isOnBoard(tile) &&
    getBuilding(tile)!.type === "Bridge" &&
    !isUnderConstruction(tile)
  );
}

// the links of finished bridges, derived from the board: the tile center to
// every corner on a land bank, in both directions
function getBridgeLinks(node: NetworkNode): NetworkNode[] {
  if (node.tiles.length === 1) {
    return isFinishedBridge(node.tiles[0])
      ? getBridgeCorners(node.tiles[0])
      : [];
  }
  return node.tiles
    .filter(
      (tile) =>
        isFinishedBridge(tile) &&
        getBridgeCorners(tile).some((corner) => corner.key === node.key),
    )
    .map(getCenterNode);
}

// an edge is walkable iff one of its tiles is land (rivers, the sea and the
// mountains are not) and its tiles are not in the same building footprint
export function isEdgeWalkable(a: HexCoordinates, b: HexCoordinates): boolean {
  if (!isLand(a) && !isLand(b)) {
    return false;
  }
  if (!isOnBoard(a) || !isOnBoard(b)) {
    return true;
  }
  return getPlacedBuilding(a) !== getPlacedBuilding(b);
}

// additional links between nodes (bridges), in both directions
const links = new Map<string, NetworkNode[]>();
let linkVersion = 0;

export function addNetworkLink(a: NetworkNode, b: NetworkNode) {
  links.set(a.key, [...(links.get(a.key) ?? []), b]);
  links.set(b.key, [...(links.get(b.key) ?? []), a]);
  linkVersion++;
}

export function clearNetworkLinks() {
  links.clear();
  linkVersion++;
}

// identifies the state of the network (board and links): distances computed
// for one version stay valid as long as it does not change
export function getNetworkVersion(): string {
  return `${getBoardVersion()}/${linkVersion}`;
}

// numeric ids of the nodes (stable for the lifetime of the module), so that
// searches can work with numbers instead of strings
const nodeIds = new Map<string, number>();
const idNodes: NetworkNode[] = [];

export function getNodeId(node: NetworkNode): number {
  let id = nodeIds.get(node.key);
  if (id === undefined) {
    id = idNodes.length;
    nodeIds.set(node.key, id);
    idNodes.push(node);
  }
  return id;
}

export function getNodeById(id: number): NetworkNode {
  return idNodes[id];
}

// the neighbors of nodes (by id), computed on demand and valid for one board
// version
let graphBoardVersion = -1;
let graphLinkVersion = -1;
let neighbors: (number[] | undefined)[] = [];

function getNeighborIds(id: number): number[] {
  const boardVersion = getBoardVersion();
  if (boardVersion !== graphBoardVersion || linkVersion !== graphLinkVersion) {
    neighbors = [];
    graphBoardVersion = boardVersion;
    graphLinkVersion = linkVersion;
  }
  let result = neighbors[id];
  if (!result) {
    const node = idNodes[id];
    result = [];
    if (node.tiles.length === 3) {
      const [a, b, c] = node.tiles;
      for (const [p, q, r] of [
        [a, b, c],
        [a, c, b],
        [b, c, a],
      ]) {
        if (isEdgeWalkable(p, q)) {
          // the other corner of the edge: the third tile mirrored at it
          result.push(
            getNodeId(
              getCorner(p, q, { q: p.q + q.q - r.q, r: p.r + q.r - r.r }),
            ),
          );
        }
      }
    }
    for (const linked of [
      ...(links.get(node.key) ?? []),
      ...getBridgeLinks(node),
    ]) {
      result.push(getNodeId(linked));
    }
    neighbors[id] = result;
  }
  return result;
}

// The connected regions of the network: nodes joined by walkable edges or
// links share a region number. Labeled on demand (a flood fill of the region
// of the first node asked for) and valid for one network version.
let regionVersion = "";
let regions = new Map<number, number>();
let regionCount = 0;

export function getRegion(id: number): number {
  const version = getNetworkVersion();
  if (version !== regionVersion) {
    regionVersion = version;
    regions = new Map();
    regionCount = 0;
  }
  let region = regions.get(id);
  if (region === undefined) {
    region = regionCount++;
    regions.set(id, region);
    const queue = [id];
    for (let head = 0; head < queue.length; head++) {
      for (const next of getNeighborIds(queue[head])) {
        if (!regions.has(next)) {
          regions.set(next, region);
          queue.push(next);
        }
      }
    }
  }
  return region;
}

// the corners on the outer boundary of a footprint (tiles in that order)
export function getBoundaryCorners(tiles: HexCoordinates[]): NetworkNode[] {
  const inside = new Set(tiles.map(tileKey));
  const boundary = new Map<string, NetworkNode>();
  for (const tile of tiles) {
    for (const corner of getTileCorners(tile)) {
      if (corner.tiles.some((other) => !inside.has(tileKey(other)))) {
        boundary.set(corner.key, corner);
      }
    }
  }
  return [...boundary.values()];
}

// The tiles a way starts or ends at: a footprint on land as it is; a building on sea or
// mountain tiles counts as standing on the nearest tile of the edge row (nobody walks there).
export function getWayTiles(footprint: HexCoordinates[]): HexCoordinates[] {
  if (footprint.every(isOnBoard)) {
    return footprint;
  }
  const count = footprint.length;
  return [
    getNearestEdgeTile({
      q: footprint.reduce((sum, { q }) => sum + q, 0) / count,
      r: footprint.reduce((sum, { r }) => sum + r, 0) / count,
    }),
  ];
}

function getFootprintOf(tile: HexCoordinates): HexCoordinates[] {
  return getWayTiles(getPlacedFootprint(getPlacedBuilding(tile)!));
}

// The shortest route from the footprint `fromTile` belongs to to the
// destination footprint: the corners from the chosen start corner to the
// chosen goal corner. Empty if both overlap, undefined if there is none.
// The length is always the minimum; among routes of that length the one with
// the highest sum of `preference` (per edge key, default 0) wins, remaining
// ties keep the order of the search.
export function findEdgeRoute(
  fromTile: HexCoordinates,
  target: HexCoordinates[],
  preference?: (edgeKey: string) => number,
): NetworkNode[] | undefined {
  const start = getFootprintOf(fromTile);
  const destination = getWayTiles(target);
  const goalCorners = getBoundaryCorners(destination);
  const destinationKeys = new Set(destination.map(tileKey));
  if (start.some((tile) => destinationKeys.has(tileKey(tile)))) {
    return [];
  }
  const startCorners = getBoundaryCorners(start);
  // no search without a shared region
  const startRegions = new Set(
    startCorners.map((n) => getRegion(getNodeId(n))),
  );
  if (!goalCorners.some((n) => startRegions.has(getRegion(getNodeId(n))))) {
    return undefined;
  }
  // the stored distances to the destination (a goal corner of a shared region
  // is always reached)
  const field = getDistanceField(destination);
  let shortest = Infinity;
  for (const corner of startCorners) {
    shortest = Math.min(shortest, getFieldDistance(field, getNodeId(corner)));
  }
  let layer = startCorners.filter(
    (corner) => getFieldDistance(field, getNodeId(corner)) === shortest,
  );
  const parents = new Map<number, NetworkNode | undefined>();
  const scores = new Map<number, number>();
  for (const corner of layer) {
    parents.set(getNodeId(corner), undefined);
    scores.set(getNodeId(corner), 0);
  }
  for (let remaining = shortest; remaining > 0; remaining--) {
    const next: NetworkNode[] = [];
    for (const node of layer) {
      const id = getNodeId(node);
      for (const neighborId of getNeighborIds(id)) {
        if (getFieldDistance(field, neighborId) !== remaining - 1) {
          continue;
        }
        const neighbor = getNodeById(neighborId);
        const score =
          scores.get(id)! +
          (preference ? edgePreference(node, neighbor, preference) : 0);
        if (!scores.has(neighborId)) {
          next.push(neighbor);
        } else if (score <= scores.get(neighborId)!) {
          continue;
        }
        parents.set(neighborId, node);
        scores.set(neighborId, score);
      }
    }
    layer = next;
  }
  let best = layer[0];
  for (const node of layer) {
    if (scores.get(getNodeId(node))! > scores.get(getNodeId(best))!) {
      best = node;
    }
  }
  const route = [best];
  for (let p = parents.get(getNodeId(best)); p; p = parents.get(getNodeId(p))) {
    route.unshift(p);
  }
  return route;
}

// How many distance fields were computed (for tests and diagnostics).
let fieldCalculations = 0;

export function getDistanceFieldCalculations(): number {
  return fieldCalculations;
}

// The distance in edges from every reachable corner to the boundary of a
// destination footprint, stored by node id.
// One field serves every settler with this destination; fields are valid for
// one network version and at most MAX_STORED_FIELDS are kept, the least
// recently used one is dropped first.
export const MAX_STORED_FIELDS = 500;

const fields = new Map<string, Uint16Array>();
let fieldsVersion = "";

const NOT_REACHED = 0xffff;

// the distance of a node (NOT_REACHED if the destination cannot be reached
// from it; ids of nodes found after the field was computed read as undefined)
function getFieldDistance(field: Uint16Array, id: number): number {
  return field[id];
}

function getDistanceField(destination: HexCoordinates[]): Uint16Array {
  const version = getNetworkVersion();
  if (version !== fieldsVersion) {
    fieldsVersion = version;
    fields.clear();
  }
  const key = destination.map(tileKey).join(";");
  let field = fields.get(key);
  if (field) {
    // most recently used last
    fields.delete(key);
  } else {
    field = computeDistanceField(destination);
    if (fields.size >= MAX_STORED_FIELDS) {
      fields.delete(fields.keys().next().value!);
    }
  }
  fields.set(key, field);
  return field;
}

function computeDistanceField(destination: HexCoordinates[]): Uint16Array {
  fieldCalculations++;
  const queue = getBoundaryCorners(destination).map(getNodeId);
  // nodes get their ids while the search discovers them: the array is sized
  // once the search is over
  const depths = new Map<number, number>();
  for (const id of queue) {
    depths.set(id, 1);
  }
  for (let head = 0; head < queue.length; head++) {
    const depth = depths.get(queue[head])!;
    for (const next of getNeighborIds(queue[head])) {
      if (!depths.has(next)) {
        depths.set(next, depth + 1);
        queue.push(next);
      }
    }
  }
  const field = new Uint16Array(idNodes.length).fill(NOT_REACHED);
  for (const [id, depth] of depths) {
    field[id] = depth - 1;
  }
  return field;
}

// the preference of the edge between two corners (a link has no edge: 0)
function edgePreference(
  a: NetworkNode,
  b: NetworkNode,
  preference: (edgeKey: string) => number,
): number {
  const shared = a.tiles.filter((tile) =>
    b.tiles.some((other) => tileKey(tile) === tileKey(other)),
  );
  return shared.length === 2 ? preference(getEdgeKey(shared[0], shared[1])) : 0;
}

// the length in edges from the outer boundary of a footprint to every node
// reachable within maxLength (by node id, nearest first)
export function getNetworkDistanceIds(
  fromTiles: HexCoordinates[],
  maxLength: number,
): Map<number, number> {
  const distances = new Map<number, number>();
  const queue = getBoundaryCorners(fromTiles).map(getNodeId);
  const depths: number[] = [];
  for (const id of queue) {
    distances.set(id, 0);
    depths.push(0);
  }
  for (let head = 0; head < queue.length; head++) {
    const depth = depths[head];
    if (depth < maxLength) {
      for (const next of getNeighborIds(queue[head])) {
        if (!distances.has(next)) {
          distances.set(next, depth + 1);
          queue.push(next);
          depths.push(depth + 1);
        }
      }
    }
  }
  return distances;
}

// the same by node key
export function getNetworkDistances(
  fromTiles: HexCoordinates[],
  maxLength: number,
): Map<string, number> {
  return new Map(
    [...getNetworkDistanceIds(fromTiles, maxLength)].map(([id, distance]) => [
      getNodeById(id).key,
      distance,
    ]),
  );
}

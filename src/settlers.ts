import {
  getBoardVersion,
  getBuilding,
  getBuiltTiles,
  getFootprint,
  getFootprintRadius,
  getPlacedBuilding,
  isOnBoard,
  type HexCoordinates,
} from "./board";
import { birthTime } from "./calendar";
import { BuildingTypes, type BuildingType } from "./gameDefinitions";
import type { Qualification } from "./schools";

// Residents (one record per person) and the walking settlers (pure movement
// rules, no React and no Babylon).

// muted and bright shades of clothing
export const CLOTHING_COLORS = [
  "#c0392b",
  "#e67e22",
  "#f1c40f",
  "#27ae60",
  "#16a085",
  "#2980b9",
  "#8e44ad",
  "#d35498",
  "#7f8c8d",
  "#a0522d",
  "#556b2f",
  "#708090",
  "#e8d5a3",
  "#4a6fa5",
  "#b5651d",
  "#ffffff",
];

// from light beige to deep brown
export const SKIN_TONES = [
  "#f5deb3",
  "#f1c27d",
  "#e0ac69",
  "#c68642",
  "#8d5524",
  "#5c3a21",
  "#3b2219",
];

export const FIRST_NAMES = [
  "Amara",
  "Bruno",
  "Clara",
  "Dario",
  "Elif",
  "Finn",
  "Greta",
  "Hugo",
  "Ines",
  "Jonas",
  "Kira",
  "Leon",
  "Mila",
  "Nico",
  "Olga",
  "Pavel",
];

export const LAST_NAMES = [
  "Alder",
  "Brook",
  "Cedar",
  "Dale",
  "Elm",
  "Fern",
  "Grove",
  "Heath",
  "Ivy",
  "Juniper",
  "Moss",
  "Reed",
];

export const MIN_AGE = 18;
export const MAX_AGE = 65;

export type Hobby =
  | "Gardening"
  | "Nature watching"
  | "Arcade gaming"
  | "Cinema"
  | "Sports";

// the hobbies a new resident draws from; a hobby with a building type is only
// handed out once that type is unlocked. Later leisure offers add an entry.
export const HOBBY_POOL: readonly {
  hobby: Hobby;
  weight: number;
  building?: BuildingType;
}[] = [
  { hobby: "Gardening", weight: 2 },
  { hobby: "Nature watching", weight: 2 },
  { hobby: "Arcade gaming", weight: 1, building: "RetroArcade" },
  { hobby: "Cinema", weight: 2, building: "Cinema" },
  { hobby: "Sports", weight: 2, building: "SportsField" },
];

// the hobby for a draw `value` in [0, 1), weighted over the hobbies that need
// no building type or whose type `isUnlocked`
export function pickHobby(
  value: number,
  isUnlocked: (type: BuildingType) => boolean,
): Hobby {
  const offered = HOBBY_POOL.filter(
    ({ building }) => !building || isUnlocked(building),
  );
  let rest = value * offered.reduce((sum, { weight }) => sum + weight, 0);
  return offered.find(({ weight }) => (rest -= weight) < 0)!.hobby;
}

export type Resident = {
  id: number; // unique within a game, never reused
  clothing: string; // "#rrggbb"
  skin: string; // "#rrggbb"
  hobby: Hobby; // drawn once when the resident joins
  name: string; // generated once
  age: number; // age in whole years when the resident arrived
  birthDate: number; // UTC time of the birth, generated once
  parentIds: number[]; // IDs of the parents, empty for newcomers; stay valid after a death
  schoolWeeks: number; // weeks with a school place
  qualification?: Qualification; // school qualification, set in the tick of the 18th birthday
};

export type Roster = {
  residents: Resident[]; // oldest first
  nextId: number;
  seed: number;
};

// mulberry32; advances the seed of the owner and returns a number in [0, 1)
export function random(owner: { seed: number }): number {
  owner.seed = (owner.seed + 0x6d2b79f5) | 0;
  let t = owner.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createRoster(seed: number): Roster {
  return { residents: [], nextId: 1, seed };
}

// Adds residents with new IDs and colors, or removes the newest residents,
// until the roster has the population's size. Newcomers join in the given
// week. Returns the residents.
export function syncRoster(
  roster: Roster,
  population: number,
  week = 0,
  isUnlocked: (type: BuildingType) => boolean = () => false,
): Resident[] {
  while (roster.residents.length < population) {
    addResident(roster, week, [], isUnlocked);
  }
  roster.residents.length = population;
  return [...roster.residents];
}

// Adds one resident with a new ID and colors and returns them: an adult
// newcomer, or a child of age 0 born in the given week if `parentIds` is given.
export function addResident(
  roster: Roster,
  week: number,
  parentIds: number[] = [],
  isUnlocked: (type: BuildingType) => boolean = () => false,
): Resident {
  const id = roster.nextId++;
  const clothing =
    CLOTHING_COLORS[Math.floor(random(roster) * CLOTHING_COLORS.length)];
  const skin = SKIN_TONES[Math.floor(random(roster) * SKIN_TONES.length)];
  const drawn = pickHobby(random(roster), isUnlocked);
  // the first resident always gardens, so every game has a gardener
  const hobby: Hobby = id === 1 ? "Gardening" : drawn;
  // name and age use their own numbers: the colors above do not depend on them
  const own = { seed: roster.seed ^ Math.imul(id, 0x9e3779b1) };
  const first = FIRST_NAMES[Math.floor(random(own) * FIRST_NAMES.length)];
  const last = LAST_NAMES[Math.floor(random(own) * LAST_NAMES.length)];
  const drawnAge = MIN_AGE + Math.floor(random(own) * (MAX_AGE - MIN_AGE + 1));
  const dayOffset = Math.floor(random(own) * 365);
  const isChild = parentIds.length > 0;
  const age = isChild ? 0 : drawnAge;
  const resident: Resident = {
    id,
    clothing,
    skin,
    hobby,
    name: `${first} ${last}`,
    age,
    birthDate: birthTime(week, age, isChild ? 0 : dayOffset),
    parentIds: [...parentIds],
    schoolWeeks: 0,
  };
  roster.residents.push(resident);
  return resident;
}

// Removes the residents with the given IDs; the others keep their IDs.
export function removeResidents(roster: Roster, ids: number[]) {
  const gone = new Set(ids);
  roster.residents = roster.residents.filter(({ id }) => !gone.has(id));
}

// ---- walkable tiles ----

export const SETTLEMENT_BELT = 3; // hex distance to the nearest built tile

const ORIGIN: HexCoordinates = { q: 0, r: 0 };
const DIRECTIONS: readonly HexCoordinates[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export function hexDistance(a: HexCoordinates, b: HexCoordinates): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
}

// A tile is walkable iff it is on the board and holds a building of the
// category FOREST. Camp, buildings, construction sites (and rivers) are not.
export function isWalkable(coords: HexCoordinates): boolean {
  return (
    isOnBoard(coords) &&
    BuildingTypes[getBuilding(coords)!.type].category === "FOREST"
  );
}

// The settlement area: the walkable tiles within SETTLEMENT_BELT tiles of a
// built tile (camp, building or construction site). Computed again only when
// the board changed.
let areaVersion = -1;
let areaTiles: HexCoordinates[] = [];
let areaKeys = new Set<string>();
let hikeTiles: HexCoordinates[] = [];
let hikeKeys = new Set<string>();
export const HIKE_MAX = 8; // hex distance to the nearest built tile

function updateArea() {
  const version = getBoardVersion();
  if (version === areaVersion) {
    return;
  }
  const near = new Map<string, HexCoordinates>();
  for (const built of getBuiltTiles()) {
    for (const tile of getFootprint(built, SETTLEMENT_BELT)) {
      near.set(`${tile.q},${tile.r}`, tile);
    }
  }
  areaTiles = [...near.values()].filter(isWalkable);
  areaKeys = new Set(areaTiles.map((tile) => `${tile.q},${tile.r}`));
  // the hike destinations: walkable tiles outside the area (so more than
  // SETTLEMENT_BELT tiles) within HIKE_MAX tiles of a built tile
  const far = new Map<string, HexCoordinates>();
  for (const built of getBuiltTiles()) {
    for (const tile of getFootprint(built, HIKE_MAX)) {
      const key = `${tile.q},${tile.r}`;
      if (!areaKeys.has(key) && isWalkable(tile)) {
        far.set(key, tile);
      }
    }
  }
  hikeTiles = [...far.values()];
  hikeKeys = new Set(far.keys());
  areaVersion = version;
}

// walkable and inside the settlement area
function isUsable(coords: HexCoordinates): boolean {
  updateArea();
  return areaKeys.has(`${coords.q},${coords.r}`);
}

export function getUsableTiles(): HexCoordinates[] {
  updateArea();
  return [...areaTiles];
}

export function getHikeTiles(): HexCoordinates[] {
  updateArea();
  return [...hikeTiles];
}

function isHikeTile(coords: HexCoordinates): boolean {
  updateArea();
  return hikeKeys.has(`${coords.q},${coords.r}`);
}

function isSame(a: HexCoordinates, b: HexCoordinates): boolean {
  return a.q === b.q && a.r === b.r;
}

// ---- walking ----

export const WALK_SPEED = 0.5; // scene units per second
export const TURN_SPEED = 6; // radians per second
export const BOB_FREQUENCY = 9; // radians per second of walking
export const BOB_HEIGHT = 0.012;
export const PAUSE_MIN = 1;
export const PAUSE_MAX = 3; // seconds

export type Walker = {
  id: number;
  hobby: Hobby; // decides what the settler does during pauses
  seed: number; // own random numbers: movement does not depend on the frame rate
  rest: HexCoordinates; // tile of a walker without route
  pause: number; // remaining seconds of standing still
  x: number;
  z: number;
  heading: number; // radians around the y axis, 0 looks to +z
  phase: number; // bobbing, radians
  walking: boolean;
  bob: number; // current height above the ground
  // The task: the workplace the settler walks to and works in (key of the
  // workplace, its tiles). A settler without task and visit walks randomly
  // from one tile of the settlement area to the next (`destination` is then
  // the tile it walks to or rested on last).
  task: string | undefined;
  destination: HexCoordinates[];
  path: HexCoordinates[]; // planned route, from the tile it started on
  step: number; // index of the tile of the path the settler walks to
  needsRoute: boolean; // the route is searched in one of the next frames
  blocked: boolean; // no route: the settler waits until the map changes
  working: boolean; // arrived at the workplace
  // The visit: the community garden (key) the settler walks to (route, then
  // the spot) and tends a bed in; it shares the route machinery of the task.
  visit: VisitPlan | undefined;
  visitStage: "route" | "spot" | "tending";
  visitLeft: number; // seconds of tending that are left
  cooldown: number; // seconds until the next visit may start
  // The hike of a roaming settler: out to a far forest tile, away (the pause
  // there), back into the settlement area. It holds a hike slot.
  hike: "out" | "away" | "back" | undefined;
  // The tiles of the home (undefined: unhoused) and the home trip of a roaming
  // settler: "going" on the route to the home, "at" during the pause in front
  // of it.
  home: HexCoordinates[] | undefined;
  homeStage: "going" | "at" | undefined;
  homeUnreachable: boolean; // a home trip found no route
};

export const HOME_TRIP_CHANCE = 0.25; // of a new walk
export const HOME_PAUSE_MIN = 5;
export const HOME_PAUSE_MAX = 10; // seconds
export const HIKE_CHANCE = 0.15; // per new walk of a roaming settler
export const HIKE_SHARE = 0.1; // of the roaming settlers hike at most
export const HIKE_PAUSE_MIN = 3;
export const HIKE_PAUSE_MAX = 6; // seconds at the destination
export const VISIT_DURATION = 20; // seconds of real time at the bed
export const VISIT_COOLDOWN = 30; // seconds after a visit before the next one

export type VisitPlan = {
  garden: string;
  x: number; // scene coordinates of the spot
  z: number;
  heading: number; // facing the bed
};

export type Activity =
  | "Walking"
  | "Walking to the community garden"
  | "Tending the community garden"
  | "Walking to construction site"
  | "Building"
  | "Walking to farm"
  | "Farming"
  | "Walking to forest"
  | "Working in the forest"
  | "Walking to sawmill"
  | "Sawing planks"
  | "Working"
  | "Gardening"
  | "Observing a butterfly"
  | "Hiking"
  | "Going home"
  | "At home"
  | "Idle";

const SQRT3 = Math.sqrt(3);

// scene position of a tile center (same as hexToPixel with HEX_SIZE 1)
export function tileX(tile: HexCoordinates): number {
  return SQRT3 * tile.q + (SQRT3 / 2) * tile.r;
}

export function tileZ(tile: HexCoordinates): number {
  return 1.5 * tile.r;
}

function stay(walker: Walker, tile: HexCoordinates) {
  walker.rest = tile;
  walker.pause = 0;
  walker.walking = false;
  walker.bob = 0;
}

// the tile the walker is standing on
export function getStandingTile(walker: Walker): HexCoordinates {
  if (walker.path.length > 0) {
    const next = walker.path[walker.step];
    const close =
      Math.hypot(tileX(next) - walker.x, tileZ(next) - walker.z) < SQRT3 / 2;
    return walker.step === 0 || close ? next : walker.path[walker.step - 1];
  }
  return walker.rest;
}

// a settler on a random tile of the settlement area (uniformly) that waits
// for the route of its first walk
export function createWalker(
  id: number,
  seed: number,
  hobby: Hobby = "Gardening",
): Walker {
  const walker: Walker = {
    id,
    hobby,
    seed,
    rest: ORIGIN,
    pause: 0,
    x: tileX(ORIGIN),
    z: tileZ(ORIGIN),
    heading: 0,
    phase: 0,
    walking: false,
    bob: 0,
    task: undefined,
    destination: [],
    path: [],
    step: 0,
    needsRoute: true,
    blocked: false,
    working: false,
    visit: undefined,
    visitStage: "route",
    visitLeft: 0,
    cooldown: 0,
    hike: undefined,
    home: undefined,
    homeStage: undefined,
    homeUnreachable: false,
  };
  walker.phase = random(walker) * Math.PI * 2;
  const tiles = getUsableTiles();
  if (tiles.length > 0) {
    const tile = tiles[Math.floor(random(walker) * tiles.length)];
    stay(walker, tile);
    walker.x = tileX(tile);
    walker.z = tileZ(tile);
  }
  return walker;
}

function turn(walker: Walker, target: number, seconds: number) {
  let delta = target - walker.heading;
  delta -= Math.PI * 2 * Math.round(delta / (Math.PI * 2));
  const maxTurn = TURN_SPEED * seconds;
  walker.heading += Math.max(-maxTurn, Math.min(maxTurn, delta));
}

// Walks straight towards the center of the goal tile (and stands exactly on it
// when it arrives); returns the seconds that are left after arriving.
function walkToward(
  walker: Walker,
  goal: HexCoordinates,
  seconds: number,
): number {
  return walkToPoint(walker, tileX(goal), tileZ(goal), seconds);
}

function walkToPoint(
  walker: Walker,
  goalX: number,
  goalZ: number,
  seconds: number,
): number {
  const dx = goalX - walker.x;
  const dz = goalZ - walker.z;
  const distance = Math.hypot(dx, dz);
  const step = Math.min(seconds, distance / WALK_SPEED);
  const fraction = (step * WALK_SPEED) / distance;
  walker.walking ||= step > 0;
  walker.x += dx * fraction;
  walker.z += dz * fraction;
  walker.phase += step * BOB_FREQUENCY;
  turn(walker, Math.atan2(dx, dz), step);
  if (step * WALK_SPEED >= distance - 1e-9) {
    walker.x = goalX;
    walker.z = goalZ;
  }
  return seconds - step;
}

function isAt(walker: Walker, tile: HexCoordinates): boolean {
  return walker.x === tileX(tile) && walker.z === tileZ(tile);
}

// Walks along the planned route; returns the seconds that are left and whether
// the settler arrived at its end (the route is then used up).
function followPath(walker: Walker, seconds: number): [number, boolean] {
  let remaining = seconds;
  while (remaining > 0 && walker.step < walker.path.length) {
    const goal = walker.path[walker.step];
    remaining = walkToward(walker, goal, remaining);
    if (isAt(walker, goal)) {
      walker.step++;
    }
  }
  const arrived = walker.path.length > 0 && walker.step >= walker.path.length;
  if (arrived) {
    walker.rest = walker.path[walker.path.length - 1];
    walker.path = [];
    walker.step = 0;
  }
  return [remaining, arrived];
}

function setBob(walker: Walker) {
  walker.bob = walker.walking
    ? Math.abs(Math.sin(walker.phase)) * BOB_HEIGHT
    : 0;
}

// Walks along the planned route; arriving at its end means working.
function advanceTask(walker: Walker, seconds: number) {
  walker.working ||= followPath(walker, seconds)[1];
  setBob(walker);
}

// Walks the route to the garden, then to the visitor spot, and tends the bed
// there until the visit time is over (the renderer ends the visit).
function advanceVisit(walker: Walker, visit: VisitPlan, seconds: number) {
  let remaining = seconds;
  if (walker.visitStage === "route") {
    const [left, arrived] = followPath(walker, remaining);
    remaining = left;
    if (arrived) {
      walker.visitStage = "spot";
    }
  }
  if (walker.visitStage === "spot") {
    remaining = walkToPoint(walker, visit.x, visit.z, remaining);
    if (walker.x === visit.x && walker.z === visit.z) {
      walker.visitStage = "tending";
      walker.visitLeft = VISIT_DURATION;
    }
  }
  if (walker.visitStage === "tending") {
    turn(walker, visit.heading, remaining);
    walker.visitLeft = Math.max(0, walker.visitLeft - remaining);
  }
  setBob(walker);
}

// Walks the planned route to the destination, pauses there and then asks for
// the next route (needsRoute; the renderer plans it through its queue). Without
// a route (waiting or blocked) the settler stands still.
function advanceWalk(walker: Walker, seconds: number) {
  let remaining = seconds;
  while (remaining > 0) {
    if (walker.path.length > 0) {
      const [left, arrived] = followPath(walker, remaining);
      remaining = left;
      if (!arrived) {
        break;
      }
      if (walker.homeStage === "going") {
        startHomePause(walker);
      } else if (walker.hike === "out") {
        walker.hike = "away";
        walker.pause =
          HIKE_PAUSE_MIN + random(walker) * (HIKE_PAUSE_MAX - HIKE_PAUSE_MIN);
      } else {
        walker.hike = undefined; // back in the settlement area
        walker.pause = PAUSE_MIN + random(walker) * (PAUSE_MAX - PAUSE_MIN);
      }
    } else if (walker.pause > 0) {
      const step = Math.min(walker.pause, remaining);
      walker.pause -= step;
      remaining -= step;
      walker.needsRoute = walker.pause <= 0;
    } else {
      break;
    }
  }
  setBob(walker);
}

// Moves the walker by the elapsed seconds. Random numbers are only drawn when
// a tile is reached, so the result hardly depends on how the time is split into
// frames. Allocates nothing.
export function advanceWalker(walker: Walker, seconds: number) {
  walker.walking = false;
  walker.cooldown = Math.max(0, walker.cooldown - seconds);
  if (walker.visit) {
    advanceVisit(walker, walker.visit, seconds);
  } else if (walker.task !== undefined) {
    advanceTask(walker, seconds);
  } else {
    advanceWalk(walker, seconds);
  }
}

// ---- tasks and routes ----

type Job = {
  occupation: string;
  travelling: Activity; // on the route to the workplace
  working: Activity; // at the workplace
};

const BUILDER: Job = {
  occupation: "Builder",
  travelling: "Walking to construction site",
  working: "Building",
};
const FARM_WORKER: Job = {
  occupation: "Farm worker",
  travelling: "Walking to farm",
  working: "Farming",
};
const FORESTRY_WORKER: Job = {
  occupation: "Forestry worker",
  travelling: "Walking to forest",
  working: "Working in the forest",
};
const SAWMILL_WORKER: Job = {
  occupation: "Sawmill worker",
  travelling: "Walking to sawmill",
  working: "Sawing planks",
};
const WORKER: Job = {
  occupation: "Worker",
  travelling: "Walking",
  working: "Working",
};

// The job at the workplace of a task (key: center of the placed building),
// derived from the board: a construction site, or the type of the building.
function getJob(task: string): Job {
  const [q, r] = task.split(",").map(Number);
  const placed = getPlacedBuilding({ q, r });
  if (!placed) {
    return WORKER;
  }
  if (placed.remainingWork !== undefined) {
    return BUILDER;
  }
  if (placed.building.type === "Sawmill") {
    return SAWMILL_WORKER;
  }
  const category = BuildingTypes[placed.building.type].category;
  if (category === "FARM") {
    return FARM_WORKER;
  }
  return category === "FOREST" ? FORESTRY_WORKER : WORKER;
}

// the job of the settler's current task, as shown in the profile
export function getOccupation(walker: Walker): string {
  return walker.task === undefined
    ? "No current job"
    : getJob(walker.task).occupation;
}

// what the settler does now; Gardening and Observing a butterfly are flavor
// activities during the pauses after a walk (they change nothing in the game)
export function getActivity(walker: Walker): Activity {
  if (walker.working) {
    return (walker.task === undefined ? WORKER : getJob(walker.task)).working;
  }
  if (walker.task !== undefined && !walker.blocked) {
    return getJob(walker.task).travelling;
  }
  if (walker.visit) {
    return walker.visitStage === "tending"
      ? "Tending the community garden"
      : "Walking to the community garden";
  }
  if (walker.hike !== undefined) {
    return "Hiking";
  }
  if (walker.homeStage === "going") {
    return "Going home";
  }
  if (walker.homeStage === "at" && walker.pause > 0) {
    return "At home";
  }
  if (walker.walking) {
    return "Walking";
  }
  if (walker.pause > 0) {
    return walker.hobby === "Gardening" ? "Gardening" : "Observing a butterfly";
  }
  return "Idle";
}

// The shortest route (as tiles, from `from` to the first tile of the
// destination) over walkable tiles. The destination and the building the
// settler starts in may be entered, but other buildings may not. Undefined if
// there is none.
export function findRoute(
  from: HexCoordinates,
  destination: HexCoordinates[],
): HexCoordinates[] | undefined {
  const key = (tile: HexCoordinates) => `${tile.q},${tile.r}`;
  const enterable = new Set(destination.map(key));
  const start = getPlacedBuilding(from)!;
  for (const tile of getFootprint(
    start.center,
    getFootprintRadius(start.building.size),
  )) {
    enterable.add(key(tile));
  }
  const parents = new Map<string, HexCoordinates | undefined>();
  parents.set(key(from), undefined);
  const queue = [from];
  const goals = new Set(destination.map(key));
  for (let head = 0; head < queue.length; head++) {
    const tile = queue[head];
    if (goals.has(key(tile))) {
      const route = [tile];
      for (let p = parents.get(key(tile)); p; p = parents.get(key(p))) {
        route.unshift(p);
      }
      return route;
    }
    for (const direction of DIRECTIONS) {
      const next = { q: tile.q + direction.q, r: tile.r + direction.r };
      if (
        !parents.has(key(next)) &&
        isOnBoard(next) &&
        (isWalkable(next) || enterable.has(key(next)))
      ) {
        parents.set(key(next), tile);
        queue.push(next);
      }
    }
  }
  return undefined;
}

// Gives the settler a workplace: it leaves its loop and waits for its route.
export function startTask(
  walker: Walker,
  task: string,
  destination: HexCoordinates[],
) {
  stay(walker, getStandingTile(walker));
  walker.path = [];
  walker.step = 0;
  walker.task = task;
  walker.hike = undefined; // a task ends the hike and frees its slot
  walker.homeStage = undefined;
  walker.visit = undefined; // work wins
  walker.destination = destination;
  walker.working = false;
  walker.blocked = false;
  walker.needsRoute = true;
}

// Sends the settler to a visitor spot of a garden: it leaves its loop and
// waits for its route to the garden tile.
export function startVisit(
  walker: Walker,
  plan: VisitPlan,
  destination: HexCoordinates[],
) {
  stay(walker, getStandingTile(walker));
  walker.path = [];
  walker.step = 0;
  walker.task = undefined;
  walker.hike = undefined; // a visit ends the hike and frees its slot
  walker.homeStage = undefined;
  walker.visit = plan;
  walker.visitStage = "route";
  walker.destination = destination;
  walker.working = false;
  walker.blocked = false;
  walker.needsRoute = true;
}

// Ends the visit (or drops its plan); the settler continues with a random walk
// (it waits for its route). With `rest` the next visit has to wait for the
// cooldown.
export function endVisit(walker: Walker, rest: boolean) {
  stay(walker, getStandingTile(walker));
  walker.path = [];
  walker.step = 0;
  walker.visit = undefined;
  walker.destination = [];
  walker.blocked = false;
  walker.needsRoute = true;
  if (rest) {
    walker.cooldown = VISIT_COOLDOWN;
  }
}

// Takes the workplace away; the settler continues with a random walk (it
// waits for its route).
export function clearTask(walker: Walker) {
  stay(walker, getStandingTile(walker));
  walker.path = [];
  walker.step = 0;
  walker.task = undefined;
  walker.destination = [];
  walker.working = false;
  walker.blocked = false;
  walker.needsRoute = true;
}

// Searches the route from the tile the settler is standing on. Without one the
// settler waits.
export function planRoute(walker: Walker) {
  walker.needsRoute = false;
  const route = findRoute(getStandingTile(walker), walker.destination);
  walker.blocked = route === undefined;
  walker.path = route ?? [];
  walker.step = 0;
}

// whether the rest of the planned route got blocked by the board
export function isRouteBlocked(walker: Walker): boolean {
  return walker.path
    .slice(walker.step)
    .some(
      (tile) =>
        !isWalkable(tile) &&
        !walker.destination.some((goal) => isSame(goal, tile)) &&
        !(getPlacedBuilding(tile) === getPlacedBuilding(walker.path[0])),
    );
}

// Stops where it is and asks for a new route from there.
export function replanRoute(walker: Walker) {
  stay(walker, getStandingTile(walker));
  walker.path = [];
  walker.step = 0;
  walker.working = false;
  walker.needsRoute = true;
}

// ---- random walks ----

// whether the settler has neither task nor visit and walks randomly
export function isRoaming(walker: Walker): boolean {
  return walker.task === undefined && walker.visit === undefined;
}

// the walkable tiles next to the home (where a settler waits in front of it)
function getHomeEntrances(home: HexCoordinates[]): HexCoordinates[] {
  const key = (tile: HexCoordinates) => `${tile.q},${tile.r}`;
  const inside = new Set(home.map(key));
  const entrances = new Map<string, HexCoordinates>();
  for (const tile of home) {
    for (const direction of DIRECTIONS) {
      const next = { q: tile.q + direction.q, r: tile.r + direction.r };
      if (!inside.has(key(next)) && isWalkable(next)) {
        entrances.set(key(next), next);
      }
    }
  }
  return [...entrances.values()];
}

function startHomePause(walker: Walker) {
  walker.homeStage = "at";
  walker.pause =
    HOME_PAUSE_MIN + random(walker) * (HOME_PAUSE_MAX - HOME_PAUSE_MIN);
}

// Plans the way to the nearest tile next to the home. Without a route the
// settler keeps its home and is marked as unable to reach it.
function planHomeTrip(walker: Walker, from: HexCoordinates): boolean {
  const route = findRoute(from, getHomeEntrances(walker.home!));
  walker.homeUnreachable = route === undefined;
  if (!route) {
    return false;
  }
  walker.blocked = false;
  walker.destination = [route[route.length - 1]];
  walker.homeStage = "going";
  if (route.length === 1) {
    startHomePause(walker); // already in front of the home
  } else {
    walker.path = route;
  }
  return true;
}

// Retries the route to the home of a settler marked as unable to reach it
// (the board changed): the mark is cleared if there is a route now.
export function updateHomeReachability(walker: Walker) {
  if (walker.home && walker.homeUnreachable) {
    walker.homeUnreachable = !findRoute(
      getStandingTile(walker),
      getHomeEntrances(walker.home),
    );
  }
}

// Sets the home tiles of the settler (undefined: unhoused). A changed home
// redirects a running trip to the new home or ends it.
export function setHome(walker: Walker, home: HexCoordinates[] | undefined) {
  const same =
    walker.home === home ||
    (home !== undefined &&
      walker.home?.length === home.length &&
      home.every((tile, i) => isSame(tile, walker.home![i])));
  if (same) {
    return;
  }
  walker.home = home;
  walker.homeUnreachable = false;
  if (walker.homeStage !== undefined) {
    stay(walker, getStandingTile(walker));
    walker.path = [];
    walker.step = 0;
    walker.homeStage = home ? "going" : undefined;
    walker.needsRoute = true;
  }
}

// Picks a random tile of the settlement area (not the one the settler stands
// on, not the last destination unless there is no other) and searches the
// route to it from the tile the settler is standing on; tiles without a route
// are skipped. Without any reachable tile the settler stands still (blocked)
// until the board changes.
//
// A roaming settler of a group with a free hike slot (`group`) starts a hike
// with the probability HIKE_CHANCE: it picks a random reachable forest tile
// outside the settlement area (HIKE_MAX tiles from a built tile at most). After
// the pause there, the next call plans the way back to a random reachable tile
// of the settlement area. Without a reachable tile the hike ends (the slot is
// free) and the settler takes a normal local walk.
export function planWalk(walker: Walker, group?: readonly Walker[]) {
  walker.needsRoute = false;
  walker.path = [];
  walker.step = 0;
  walker.blocked = true;
  const from = getStandingTile(walker);
  // a running trip that lost its route or home is planned again
  const forced = walker.homeStage === "going";
  walker.homeStage = undefined;
  if (
    walker.hike === undefined &&
    walker.home &&
    (forced || random(walker) < HOME_TRIP_CHANCE) &&
    planHomeTrip(walker, from)
  ) {
    return;
  }
  if (
    walker.hike === undefined &&
    group &&
    hasFreeHikeSlot(group) &&
    random(walker) < HIKE_CHANCE
  ) {
    walker.hike = "out";
  }
  if (walker.hike !== undefined) {
    const out = walker.hike === "out";
    walker.hike = out ? "out" : "back";
    const tiles = out ? getHikeTiles() : getUsableTiles();
    if (
      planTo(
        walker,
        from,
        tiles.filter((tile) => !isSame(tile, from)),
      )
    ) {
      return;
    }
    walker.hike = undefined;
  }
  const last = walker.destination[0];
  const others = getUsableTiles().filter((tile) => !isSame(tile, from));
  const fresh = others.filter((tile) => !last || !isSame(tile, last));
  planTo(walker, from, fresh.length > 0 ? fresh : others);
}

// Takes the candidates in random order until one has a route; false if none.
function planTo(
  walker: Walker,
  from: HexCoordinates,
  candidates: HexCoordinates[],
): boolean {
  while (candidates.length > 0) {
    const index = Math.floor(random(walker) * candidates.length);
    const [target] = candidates.splice(index, 1);
    const route = findRoute(from, [target]);
    if (route) {
      walker.destination = [target];
      walker.path = route;
      walker.blocked = false;
      return true;
    }
  }
  return false;
}

// Whether one more settler of the group may hike: at most HIKE_SHARE of the
// roaming settlers hike at the same time (a shrinking group starts no new hike
// until a slot is free).
export function hasFreeHikeSlot(group: readonly Walker[]): boolean {
  const roaming = group.filter(isRoaming).length;
  const hiking = group.filter(({ hike }) => hike !== undefined).length;
  return hiking < Math.floor(HIKE_SHARE * roaming);
}

// Sends a roaming settler on a hike at once, whatever the slots are (dev hook,
// tests); it waits for its route.
export function startHike(walker: Walker) {
  stay(walker, getStandingTile(walker));
  walker.path = [];
  walker.step = 0;
  walker.homeStage = undefined; // a running trip home ends
  walker.hike = "out";
  walker.needsRoute = true;
}

// whether the board changed so that a random walk needs a new route: nothing
// was reachable, the destination left the settlement area or the rest of the
// route is not walkable any more
export function isWalkAffected(walker: Walker): boolean {
  return (
    walker.blocked ||
    (walker.path.length > 0 &&
      (!(walker.hike === "out"
        ? isHikeTile(walker.destination[0])
        : isUsable(walker.destination[0])) ||
        isRouteBlocked(walker)))
  );
}

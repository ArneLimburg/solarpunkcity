import {
  getPlacedBuilding,
  isOnBoard,
  type HexCoordinates,
} from "../../engine/board";
import {
  findEdgeRoute,
  getEdgeKey,
  getWayTiles,
  isEdgeWalkable,
  isLand,
  type NetworkNode,
} from "../../engine/edgeNetwork";
import { BuildingTypes, type BuildingType } from "../../engine/gameDefinitions";
import { hexDistance, hexToPixel, pixelToHex } from "../../engine/hexGeometry";
import type {
  CarrierKind,
  CarrierTrip,
  TripMaterial,
} from "../../engine/orders";
import { random, type Hobby } from "../../population/residents";
import { getStadiumEvent } from "../../population/stadium";
import { getPawnBob } from "../3d/bicycle";
import { STADIUM_MUSICIANS, type WorkSpot } from "./workSpots";
import {
  advanceRide,
  planRail,
  startRide,
  type RailPlan,
  type Ride,
} from "./passengers";
import {
  DIRECTIONS,
  getHikeSpots,
  getHikeTiles,
  getUsableSpots,
  getUsableTiles,
  isHikeTile,
  isSame,
  isUsable,
  isWalkable,
} from "./walkability";

// The walking settlers (pure movement rules, no React and no Babylon).

const ORIGIN: HexCoordinates = { q: 0, r: 0 };

// ---- walking ----

export const WALK_SPEED = 0.5; // scene units per second
export const BIKE_SPEED = 2 * WALK_SPEED; // view only, no rule effect
export const TURN_SPEED = 6; // radians per second
export const BOB_FREQUENCY = 9; // radians per second of walking
export const BOB_HEIGHT = 0.012;
export const PAUSE_MIN = 1;
export const PAUSE_MAX = 3; // seconds

// A point of a planned route. Arriving at a point that has an `edge` (the two
// tiles it runs between) completes that edge, which is reported once; the legs
// into the first corner and out of the last one have none.
export type RoutePoint = {
  x: number;
  z: number;
  edge: readonly [HexCoordinates, HexCoordinates] | undefined;
  // a station of a ride by train: the settler waits here for the train and
  // continues at the target station (`passengers.ts`)
  ride?: RailPlan;
};

export type Walker = {
  id: number;
  hobby: Hobby; // decides what the settler does during pauses
  seed: number; // own random numbers: movement does not depend on the frame rate
  rest: HexCoordinates; // last tile it stood on (used if it is off the board)
  // the land tile of the last corner it stood on; the bank it leaves a site
  // on a river tile to
  bank?: HexCoordinates;
  edges: string[]; // keys of the edges completed since the last drain
  pause: number; // remaining seconds of standing still
  x: number;
  z: number;
  heading: number; // radians around the y axis, 0 looks to +z
  phase: number; // bobbing, radians
  walking: boolean;
  bob: number; // current height above the ground
  cycling: boolean; // rides a bicycle (no bob, the pawn sits at saddle height)
  // has bike reach (set by the rules): rides on trips to a destination (work,
  // school, visit, home), walks on random walks and hikes
  bike: boolean;
  // has a seat in a train (set by the rules): takes the train on trips to a
  // destination (work, school, visit) if that is shorter than the way on foot
  rider: boolean;
  // the ride by train under way: the settler is not drawn while it rides
  ride: Ride | undefined;
  elevation: number; // height of the spot in the stands the settler stands on
  // The task: the workplace the settler walks to and works in (key of the
  // workplace, its tiles). A settler without task and visit walks randomly
  // from one tile of the settlement area to the next (`destination` is then
  // the tile it walks to or rested on last).
  task: string | undefined;
  pupil: boolean; // the task is a school place, not a workplace
  // The trip of a carrier (the task is its key): the settler walks between
  // source and destination, `carryLeg` "out" with the goods, "back" without
  carry: CarrierTrip | undefined;
  carryLeg: "corner" | "out" | "back";
  destination: HexCoordinates[];
  path: RoutePoint[]; // planned route: corners of the edges, then the target
  step: number; // index of the point of the path the settler walks to
  needsRoute: boolean; // the route is searched in one of the next frames
  blocked: boolean; // no route: the settler waits until the map changes
  working: boolean; // arrived at the workplace
  // the spot (scene coordinates, number in the staff of the site) the settler
  // stands on at a workplace that has spots; undefined: any tile of it
  workSpot: (WorkSpot & { index: number }) | undefined;
  // The visit: the community garden (key) the settler walks to (route, then
  // the spot) and tends a bed in; it shares the route machinery of the task.
  visit: VisitPlan | undefined;
  visitStage: "route" | "spot" | "tending";
  visitLeft: number; // seconds of tending that are left
  moveIndex: number; // the point of the plan's moves the settler walks to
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
  site: string; // center of the visited building ("q,r")
  arcade?: boolean; // a retro arcade
  sports?: boolean; // a sports field
  theater?: boolean; // a theater
  cinema?: boolean; // a cinema
  music?: boolean; // a music school
  club?: boolean; // a club
  concert?: boolean; // an open-air stage or a concert hall
  stadium?: boolean; // a stadium
  // scene points the visitor moves between while playing, instead of standing
  // at the spot (the first is the spot)
  moves?: { x: number; z: number }[];
  playground?: boolean; // a playground, otherwise the community garden
  x: number; // scene coordinates of the spot
  z: number;
  heading: number; // facing the bed
  elevation?: number; // height of the spot (seat in the stands), default 0
};

export type Activity =
  | "Walking"
  | "Walking to the community garden"
  | "Tending the community garden"
  | "Going to the playground"
  | "Playing at the playground"
  | "Going to the arcade"
  | "Playing arcade games"
  | "Going to the sports field"
  | "Playing sports"
  | "Going to the theater"
  | "Watching a play"
  | "Walking to the theater"
  | "Rehearsing"
  | "Going to the cinema"
  | "Watching a film"
  | "Walking to the cinema"
  | "Showing a film"
  | "Going to the music school"
  | "Practicing an instrument"
  | "Going to the club"
  | "Dancing at the club"
  | "Walking to the club"
  | "Playing music"
  | "Going to a concert"
  | "Listening to a concert"
  | "Walking to the stage"
  | "Walking to the concert hall"
  | "Playing a concert"
  | "Going to the stadium"
  | "Watching a match"
  | "Walking to the stadium"
  | "Playing a match"
  | "Setting up the stage"
  | "Walking to construction site"
  | "Building"
  | "Walking to farm"
  | "Farming"
  | "Walking to forest"
  | "Working in the forest"
  | "Walking to sawmill"
  | "Sawing planks"
  | "Walking to school"
  | "Attending school"
  | "Teaching"
  | "Working"
  | "Gardening"
  | "Observing a butterfly"
  | "Hiking"
  | "Going home"
  | "At home"
  | "Idle"
  | CarryingActivity
  | CyclingActivity;

// what a carrier does on its trips (on foot or on a cargo bike)
export type CarryingActivity =
  | "Carries wood to the wood storage"
  | "Carries wood to the sawmill"
  | "Carries wood to the construction site"
  | "Carries planks to the construction site"
  | "Carries steel to the construction site"
  | "Carries concrete to the construction site"
  | "Carries ore to the steelworks"
  | "Carries stone to the concrete plant"
  | "Carries food to the supermarket"
  | "Returns from a delivery";

// the activity of a carrier with goods, by material and receiver; a pair that
// the orders never make has no entry
const CARRYING_ACTIVITIES: Partial<
  Record<`${TripMaterial}:${CarrierKind}`, CarryingActivity>
> = {
  "wood:woodStorage": "Carries wood to the wood storage",
  "wood:sawmill": "Carries wood to the sawmill",
  "wood:site": "Carries wood to the construction site",
  "planks:site": "Carries planks to the construction site",
  "steel:site": "Carries steel to the construction site",
  "concrete:site": "Carries concrete to the construction site",
  "ore:steelworks": "Carries ore to the steelworks",
  "stone:concretePlant": "Carries stone to the concrete plant",
  "food:supermarket": "Carries food to the supermarket",
};

// what a settler on a bicycle does instead of walking to a destination
export type CyclingActivity =
  | "Cycling to the community garden"
  | "Cycling to the playground"
  | "Cycling to the arcade"
  | "Cycling to the sports field"
  | "Cycling to the theater"
  | "Cycling to the cinema"
  | "Cycling to the music school"
  | "Cycling to the club"
  | "Cycling to a concert"
  | "Cycling to the stage"
  | "Cycling to the concert hall"
  | "Cycling to the stadium"
  | "Cycling to construction site"
  | "Cycling to farm"
  | "Cycling to forest"
  | "Cycling to sawmill"
  | "Cycling to school"
  | "Cycling to work"
  | "Cycling home";

const CYCLING_ACTIVITIES: Partial<Record<Activity, CyclingActivity>> = {
  "Walking to the community garden": "Cycling to the community garden",
  "Going to the playground": "Cycling to the playground",
  "Going to the arcade": "Cycling to the arcade",
  "Going to the sports field": "Cycling to the sports field",
  "Going to the theater": "Cycling to the theater",
  "Walking to the theater": "Cycling to the theater",
  "Going to the cinema": "Cycling to the cinema",
  "Walking to the cinema": "Cycling to the cinema",
  "Going to the music school": "Cycling to the music school",
  "Going to the club": "Cycling to the club",
  "Walking to the club": "Cycling to the club",
  "Going to a concert": "Cycling to a concert",
  "Walking to the stage": "Cycling to the stage",
  "Walking to the concert hall": "Cycling to the concert hall",
  "Going to the stadium": "Cycling to the stadium",
  "Walking to the stadium": "Cycling to the stadium",
  "Walking to construction site": "Cycling to construction site",
  "Walking to farm": "Cycling to farm",
  "Walking to forest": "Cycling to forest",
  "Walking to sawmill": "Cycling to sawmill",
  "Walking to school": "Cycling to school",
  "Going home": "Cycling home",
};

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
  walker.cycling = false;
  walker.bob = 0;
  walker.elevation = 0;
  walker.ride = undefined;
}

// the tile that contains the position of the walker; on the bank of water the
// position may round to the water tile, then the nearest land tile next to it
// is meant (routes never start at the corners of water tiles)
export function getStandingTile(walker: Walker): HexCoordinates {
  const tile = pixelToHex(walker);
  if (!isOnBoard(tile)) {
    return walker.rest;
  }
  if (isLand(tile)) {
    return tile;
  }
  // at the center of a site in the river: the bank it came from
  const bank = walker.bank;
  if (bank && getNeighborTiles(tile).some((n) => isSame(n, bank))) {
    const center = hexToPixel(tile.q, tile.r);
    if ((center.x - walker.x) ** 2 + (center.z - walker.z) ** 2 < 0.6) {
      return bank;
    }
  }
  let nearest = tile;
  let nearestDistance = Infinity;
  for (const neighbor of getNeighborTiles(tile)) {
    if (isLand(neighbor)) {
      const { x, z } = hexToPixel(neighbor.q, neighbor.r);
      const distance = (x - walker.x) ** 2 + (z - walker.z) ** 2;
      if (distance < nearestDistance) {
        nearest = neighbor;
        nearestDistance = distance;
      }
    }
  }
  return nearest;
}

function getNeighborTiles(tile: HexCoordinates): HexCoordinates[] {
  return DIRECTIONS.map((d) => ({ q: tile.q + d.q, r: tile.r + d.r }));
}

// hands over the edges the walker completed and forgets them
export function drainEdges(walker: Walker): string[] {
  return walker.edges.splice(0);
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
    edges: [],
    pause: 0,
    x: tileX(ORIGIN),
    z: tileZ(ORIGIN),
    heading: 0,
    phase: 0,
    walking: false,
    bob: 0,
    cycling: false,
    bike: false,
    rider: false,
    ride: undefined,
    elevation: 0,
    task: undefined,
    pupil: false,
    carry: undefined,
    carryLeg: "out",
    destination: [],
    path: [],
    step: 0,
    needsRoute: true,
    blocked: false,
    working: false,
    workSpot: undefined,
    visit: undefined,
    visitStage: "route",
    visitLeft: 0,
    moveIndex: 0,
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

// Walks straight towards the point (and stands exactly on it when it
// arrives); returns the seconds that are left after arriving.
function walkToPoint(
  walker: Walker,
  goalX: number,
  goalZ: number,
  seconds: number,
): number {
  const dx = goalX - walker.x;
  const dz = goalZ - walker.z;
  const distance = Math.hypot(dx, dz);
  const speed = walker.cycling ? BIKE_SPEED : WALK_SPEED;
  const step = Math.min(seconds, distance / speed);
  const fraction = (step * speed) / distance;
  walker.walking ||= step > 0;
  walker.x += dx * fraction;
  walker.z += dz * fraction;
  walker.phase += step * BOB_FREQUENCY;
  turn(walker, Math.atan2(dx, dz), step);
  if (step * speed >= distance - 1e-9) {
    walker.x = goalX;
    walker.z = goalZ;
  }
  return seconds - step;
}

// Walks along the planned route; returns the seconds that are left and whether
// the settler arrived at its end (the route is then used up).
function followPath(walker: Walker, seconds: number): [number, boolean] {
  let remaining = seconds;
  while (remaining > 0 && walker.step < walker.path.length) {
    if (walker.ride) {
      const state = advanceRide(walker.ride, remaining);
      if (state === "waiting" || state === "riding") {
        walker.walking = false;
        return [0, false];
      }
      if (state === "broken") {
        // the track is gone: the settler continues on foot from the station
        replanRoute(walker);
        return [0, false];
      }
      const { x, z } = hexToPixel(walker.ride.to.q, walker.ride.to.r);
      walker.x = x;
      walker.z = z;
      walker.bank = walker.ride.to;
      walker.ride = undefined;
    }
    const goal = walker.path[walker.step];
    remaining = walkToPoint(walker, goal.x, goal.z, remaining);
    if (walker.x === goal.x && walker.z === goal.z) {
      if (goal.edge) {
        walker.edges.push(getEdgeKey(goal.edge[0], goal.edge[1]));
      }
      walker.step++;
      walker.bank = getStandingTile(walker);
      if (goal.ride) {
        walker.ride = startRide(goal.ride);
      }
    }
  }
  const arrived = walker.path.length > 0 && walker.step >= walker.path.length;
  if (arrived) {
    walker.rest = getStandingTile(walker);
    walker.path = [];
    walker.step = 0;
  }
  return [remaining, arrived];
}

function setBob(walker: Walker) {
  walker.bob = getPawnBob(
    walker.cycling,
    walker.walking,
    walker.phase,
    BOB_HEIGHT,
  );
}

// Walks along the planned route; arriving at its end means working.
function advanceTask(walker: Walker, seconds: number) {
  let remaining = seconds;
  if (!walker.working) {
    const [left, arrived] = followPath(walker, remaining);
    remaining = left;
    walker.working = arrived;
    walker.cycling &&= !arrived; // gets off at the workplace
  }
  const spot = walker.workSpot;
  if (walker.working && spot) {
    if (walker.x !== spot.x || walker.z !== spot.z) {
      remaining = walkToPoint(walker, spot.x, spot.z, remaining);
    }
    turn(walker, spot.heading, remaining);
  }
  setBob(walker);
}

// Walks the route of the leg; at its end the carrier turns around and asks
// for the route of the other leg (needsRoute). After the corner of its old
// route ("corner") it starts with the goods if the trip still has them.
function advanceCarry(walker: Walker, seconds: number) {
  if (walker.path.length > 0) {
    const trip = walker.carry!;
    const [, arrived] = followPath(walker, seconds);
    if (arrived) {
      const goods =
        walker.carryLeg === "corner" ? trip.loaded : walker.carryLeg === "back";
      walker.carryLeg = goods ? "out" : "back";
      walker.destination = goods ? trip.destination : trip.source;
      walker.needsRoute = true;
    }
  }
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
      walker.cycling = false; // gets off at the spot
    }
  }
  if (walker.visitStage === "spot") {
    // the route ended at the spot (see planRoute)
    walker.visitStage = "tending";
    walker.elevation = visit.elevation ?? 0;
    walker.visitLeft = VISIT_DURATION;
    walker.moveIndex = 1;
  }
  if (walker.visitStage === "tending") {
    walker.visitLeft = Math.max(0, walker.visitLeft - remaining);
    const moves = visit.moves;
    if (moves) {
      // consecutive points differ, so every walk takes time
      while (remaining > 0) {
        const goal = moves[walker.moveIndex % moves.length];
        remaining = walkToPoint(walker, goal.x, goal.z, remaining);
        if (walker.x === goal.x && walker.z === goal.z) {
          walker.moveIndex++;
        }
      }
    } else {
      turn(walker, visit.heading, remaining);
    }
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
        walker.cycling = false; // gets off in front of the home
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
  } else if (walker.carry) {
    advanceCarry(walker, seconds);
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
const FARM_WORKER_TYPES: readonly BuildingType[] = [
  "OrganicHomestead",
  "Farm",
  "AgroIndustrial",
  "VerticalFarm",
];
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
const TEACHER: Job = {
  occupation: "Teacher",
  travelling: "Walking to school",
  working: "Teaching",
};
const ACTOR: Job = {
  occupation: "Actor",
  travelling: "Walking to the theater",
  working: "Rehearsing",
};
const PROJECTIONIST: Job = {
  occupation: "Projectionist",
  travelling: "Walking to the cinema",
  working: "Showing a film",
};
const DJ: Job = {
  occupation: "DJ",
  travelling: "Walking to the club",
  working: "Playing music",
};
const STAGE_MUSICIAN: Job = {
  occupation: "Musician",
  travelling: "Walking to the stage",
  working: "Playing a concert",
};
const HALL_MUSICIAN: Job = {
  occupation: "Musician",
  travelling: "Walking to the concert hall",
  working: "Playing a concert",
};
const ATHLETE: Job = {
  occupation: "Athlete",
  travelling: "Walking to the stadium",
  working: "Playing a match",
};
const STADIUM_MUSICIAN: Job = {
  occupation: "Musician",
  travelling: "Walking to the stadium",
  working: "Playing a concert",
};
const STAGE_CREW: Job = {
  occupation: "Stage crew",
  travelling: "Walking to the stadium",
  working: "Setting up the stage",
};
const PUPIL: Job = {
  occupation: "Pupil",
  travelling: "Walking to school",
  working: "Attending school",
};
const WORKER: Job = {
  occupation: "Worker",
  travelling: "Walking",
  working: "Working",
};

// The job at the workplace of a task (key: center of the placed building),
// derived from the board: a construction site, or the type of the building.
// A pupil goes to school instead of working there.
function getJob(task: string, pupil = false, week = 0, index = 0): Job {
  if (pupil) {
    return PUPIL;
  }
  const [q, r] = task.split(",").map(Number);
  const placed = getPlacedBuilding({ q, r });
  if (!placed) {
    return WORKER;
  }
  if (placed.remainingWork !== undefined) {
    return BUILDER;
  }
  if (
    placed.building.type === "School" ||
    placed.building.type === "LargeSchool"
  ) {
    return TEACHER;
  }
  if (placed.building.type === "Sawmill") {
    return SAWMILL_WORKER;
  }
  if (placed.building.type === "Theater") {
    return ACTOR;
  }
  if (placed.building.type === "Cinema") {
    return PROJECTIONIST;
  }
  if (placed.building.type === "Club") {
    return DJ;
  }
  if (placed.building.type === "OpenAirStage") {
    return STAGE_MUSICIAN;
  }
  if (placed.building.type === "ConcertHall") {
    return HALL_MUSICIAN;
  }
  if (placed.building.type === "Stadium") {
    if (getStadiumEvent(week) === "match") {
      return ATHLETE;
    }
    return index < STADIUM_MUSICIANS ? STADIUM_MUSICIAN : STAGE_CREW;
  }
  const category = BuildingTypes[placed.building.type].category;
  if (FARM_WORKER_TYPES.includes(placed.building.type)) {
    return FARM_WORKER;
  }
  return category === "FOREST" ? FORESTRY_WORKER : WORKER;
}

// the job of the settler's current task, as shown in the profile
export function getOccupation(walker: Walker, week = 0): string {
  if (walker.carry) {
    return "Carrier";
  }
  return walker.task === undefined
    ? "No current job"
    : getJob(walker.task, walker.pupil, week, walker.workSpot?.index)
        .occupation;
}

// what the settler does now; Gardening and Observing a butterfly are flavor
// activities during the pauses after a walk (they change nothing in the game)
export function getActivity(walker: Walker, week = 0): Activity {
  const activity = getWalkingActivity(walker, week);
  if (!walker.cycling) {
    return activity;
  }
  // the unnamed workplace is the only trip that is just "Walking"
  return activity === "Walking" && walker.task !== undefined
    ? "Cycling to work"
    : (CYCLING_ACTIVITIES[activity] ?? activity);
}

function getWalkingActivity(walker: Walker, week: number): Activity {
  if (walker.carry) {
    const { material, kind } = walker.carry;
    // a receiver that changed on the way (a finished site) has no entry
    return (
      (walker.carryLeg !== "back" &&
        CARRYING_ACTIVITIES[`${material}:${kind}`]) ||
      "Returns from a delivery"
    );
  }
  if (walker.working) {
    return (
      walker.task === undefined
        ? WORKER
        : getJob(walker.task, walker.pupil, week, walker.workSpot?.index)
    ).working;
  }
  if (walker.task !== undefined && !walker.blocked) {
    return getJob(walker.task, walker.pupil, week, walker.workSpot?.index)
      .travelling;
  }
  if (walker.visit?.stadium) {
    if (walker.visitStage !== "tending") {
      return "Going to the stadium";
    }
    // the audience of the event of the week (see getLeisureAssignments)
    return getStadiumEvent(week) === "match"
      ? "Watching a match"
      : "Listening to a concert";
  }
  if (walker.visit?.arcade) {
    return walker.visitStage === "tending"
      ? "Playing arcade games"
      : "Going to the arcade";
  }
  if (walker.visit?.sports) {
    return walker.visitStage === "tending"
      ? "Playing sports"
      : "Going to the sports field";
  }
  if (walker.visit?.theater) {
    return walker.visitStage === "tending"
      ? "Watching a play"
      : "Going to the theater";
  }
  if (walker.visit?.cinema) {
    return walker.visitStage === "tending"
      ? "Watching a film"
      : "Going to the cinema";
  }
  if (walker.visit?.music) {
    return walker.visitStage === "tending"
      ? "Practicing an instrument"
      : "Going to the music school";
  }
  if (walker.visit?.club) {
    return walker.visitStage === "tending"
      ? "Dancing at the club"
      : "Going to the club";
  }
  if (walker.visit?.concert) {
    return walker.visitStage === "tending"
      ? "Listening to a concert"
      : "Going to a concert";
  }
  if (walker.visit?.playground) {
    return walker.visitStage === "tending"
      ? "Playing at the playground"
      : "Going to the playground";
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

// Gives the settler a workplace: it leaves its loop and waits for its route.
export function startTask(
  walker: Walker,
  task: string,
  destination: HexCoordinates[],
  pupil = false,
) {
  stay(walker, getStandingTile(walker));
  walker.path = [];
  walker.step = 0;
  walker.task = task;
  walker.pupil = pupil;
  walker.carry = undefined;
  walker.hike = undefined; // a task ends the hike and frees its slot
  walker.homeStage = undefined;
  walker.visit = undefined; // work wins
  walker.workSpot = undefined;
  walker.destination = destination;
  walker.working = false;
  walker.blocked = false;
  walker.needsRoute = true;
}

// Binds the settler to a trip: it finishes the way to the next corner of its
// route, then walks between source and destination, with the goods on the
// way to the destination. `task` is the key of the trip.
export function startCarry(walker: Walker, trip: CarrierTrip) {
  const corner = walker.path[walker.step];
  walker.task = trip.key;
  walker.pupil = false;
  walker.carry = trip;
  walker.hike = undefined;
  walker.homeStage = undefined;
  walker.visit = undefined;
  walker.workSpot = undefined;
  walker.working = false;
  walker.blocked = false;
  walker.destination = trip.loaded ? trip.destination : trip.source;
  if (corner) {
    walker.path = [corner];
    walker.step = 0;
    walker.carryLeg = "corner";
    walker.needsRoute = false;
    return;
  }
  stay(walker, getStandingTile(walker));
  walker.path = [];
  walker.step = 0;
  walker.carryLeg = trip.loaded ? "out" : "back";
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
  walker.workSpot = undefined;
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
  walker.workSpot = undefined;
  walker.pupil = false;
  walker.carry = undefined;
  walker.destination = [];
  walker.working = false;
  walker.blocked = false;
  walker.needsRoute = true;
}

// ---- starting places ----

// the bank of a site in the river from which the home of the walker can be
// reached (undefined without a home or such a bank: the nearest land tile)
function getHomeBank(
  walker: Walker,
  site: HexCoordinates,
): HexCoordinates | undefined {
  if (!walker.home) {
    return undefined;
  }
  const entrances = getHomeEntrances(walker.home);
  return getNeighborTiles(site).find(
    (bank) => isLand(bank) && findEdgeRoute(bank, entrances) !== undefined,
  );
}

// Puts a new figure with a task at its workplace: on its work spot, otherwise
// on a tile of the site; it works at once. A carrier starts at the end of its
// trip that its first leg leaves and walks at once.
export function placeAtWork(walker: Walker) {
  const spot = walker.workSpot;
  const { carry } = walker;
  const tiles = !carry
    ? walker.destination
    : walker.carryLeg === "back"
      ? carry.destination
      : carry.source;
  const tile = tiles[Math.floor(random(walker) * tiles.length)];
  walker.x = spot?.x ?? tileX(tile);
  walker.z = spot?.z ?? tileZ(tile);
  walker.heading = spot?.heading ?? walker.heading;
  stay(walker, tile);
  walker.bank = isLand(tile) ? tile : getHomeBank(walker, tile);
  walker.path = [];
  walker.step = 0;
  walker.working = carry === undefined;
  walker.blocked = false;
  walker.needsRoute = carry !== undefined;
}

// Puts a new figure with a visit on its visitor spot; it tends at once.
export function placeAtVisit(walker: Walker) {
  const plan = walker.visit!;
  walker.x = plan.x;
  walker.z = plan.z;
  walker.heading = plan.heading;
  stay(walker, getStandingTile(walker));
  walker.path = [];
  walker.step = 0;
  walker.visitStage = "spot";
  walker.blocked = false;
  walker.needsRoute = false;
}

// Puts a new figure on a walkable tile next to its home, where it pauses before
// its first walk. False without a home or such a tile: the figure stays where
// it is (a random tile) and takes a walk.
export function placeAtHome(walker: Walker): boolean {
  const entrances = walker.home ? getHomeEntrances(walker.home) : [];
  if (entrances.length === 0) {
    return false;
  }
  const tile = entrances[Math.floor(random(walker) * entrances.length)];
  walker.x = tileX(tile);
  walker.z = tileZ(tile);
  stay(walker, tile);
  walker.path = [];
  walker.step = 0;
  walker.blocked = false;
  walker.needsRoute = false;
  startHomePause(walker);
  return true;
}

// the edge between two consecutive corners: the two tiles they have in common
// (a link such as a bridge has none)
function getSharedEdge(a: NetworkNode, b: NetworkNode): RoutePoint["edge"] {
  const shared = a.tiles.filter((tile) => b.tiles.some((o) => isSame(tile, o)));
  return shared.length === 2 ? [shared[0], shared[1]] : undefined;
}

// preference of the existing trails among equally short routes (set by the
// renderer that owns the trails; undefined: none)
let edgePreference: ((edgeKey: string) => number) | undefined;

export function setEdgePreference(
  preference: ((edgeKey: string) => number) | undefined,
) {
  edgePreference = preference;
}

// The route over the edges from the tile `from` to the destination tiles: the
// corners of `findEdgeRoute`, then the target (the center of the destination
// tile it ends at, or `target` if given). The settler walks straight to the
// first corner and from the last corner to the target. Undefined if there is
// no route; a single point if the settler is in the destination already.
function planEdgeRoute(
  from: HexCoordinates,
  destination: HexCoordinates[],
  target?: { x: number; z: number },
): RoutePoint[] | undefined {
  const corners = findEdgeRoute(from, destination, edgePreference);
  if (!corners) {
    return undefined;
  }
  const points: RoutePoint[] = corners.map((corner, i) => ({
    x: corner.x,
    z: corner.z,
    edge: i > 0 ? getSharedEdge(corners[i - 1], corner) : undefined,
  }));
  const last = corners[corners.length - 1];
  // the destination tile at the end (without corners: the one in the building
  // the settler stands in); a building on sea or mountain tiles ends at the
  // nearest tile of the edge row
  const wayTiles = getWayTiles(destination);
  const goal = last
    ? wayTiles.find((tile) => last.tiles.some((o) => isSame(tile, o)))!
    : (wayTiles.find(
        (tile) => getPlacedBuilding(tile) === getPlacedBuilding(from),
      ) ??
      // overlapping footprints: the nearest tile of the destination
      [...wayTiles].sort(
        (a, b) => hexDistance(a, from) - hexDistance(b, from),
      )[0]);
  points.push({
    x: target?.x ?? tileX(goal),
    z: target?.z ?? tileZ(goal),
    edge: undefined,
  });
  return points;
}

// the length of a route that starts at a point
function getRouteLength(
  x: number,
  z: number,
  points: readonly RoutePoint[],
): number {
  let length = 0;
  for (const point of points) {
    length += Math.hypot(point.x - x, point.z - z);
    x = point.x;
    z = point.z;
  }
  return length;
}

// The route over a ride by train: on foot to the station near the settler, the
// ride (the last point of the first leg), then on foot from the station near
// the destination. Undefined if there are no two stations, a leg has no route
// or the ride does not make the way shorter than the way on foot.
function planRide(
  walker: Walker,
  standing: HexCoordinates,
  direct: RoutePoint[],
): RoutePoint[] | undefined {
  const plan = planRail(standing, walker.destination);
  if (!plan) {
    return undefined;
  }
  const out = planEdgeRoute(standing, [plan.from]);
  const back = planEdgeRoute(plan.to, walker.destination, walker.visit);
  if (!out || !back) {
    return undefined;
  }
  const station = out[out.length - 1];
  const via = [...out.slice(0, -1), { ...station, ride: plan }, ...back];
  const arrival = hexToPixel(plan.to.q, plan.to.r);
  return getRouteLength(walker.x, walker.z, out) +
    getRouteLength(arrival.x, arrival.z, back) <
    getRouteLength(walker.x, walker.z, direct)
    ? via
    : undefined;
}

// Puts the settler on a ride between two stations at once (dev hook): it
// stands at the first station, waits for a train, rides, and stands at the
// second one.
export function startRideNow(walker: Walker, plan: RailPlan) {
  const from = hexToPixel(plan.from.q, plan.from.r);
  const to = hexToPixel(plan.to.q, plan.to.r);
  stay(walker, plan.from);
  walker.task = undefined;
  walker.visit = undefined;
  walker.carry = undefined;
  walker.hike = undefined;
  walker.homeStage = undefined;
  walker.x = from.x;
  walker.z = from.z;
  walker.path = [
    { x: from.x, z: from.z, edge: undefined, ride: plan },
    { x: to.x, z: to.z, edge: undefined },
  ];
  walker.step = 0;
  walker.needsRoute = false;
  walker.blocked = false;
}

// Searches the route from the tile the settler is standing on. Without one the
// settler waits.
export function planRoute(walker: Walker) {
  walker.needsRoute = false;
  const standing = getStandingTile(walker);
  const direct = planEdgeRoute(standing, walker.destination, walker.visit);
  const route =
    (walker.rider &&
      !walker.carry &&
      direct &&
      planRide(walker, standing, direct)) ||
    direct;
  walker.blocked = route === undefined;
  walker.path = route ?? [];
  walker.step = 0;
  walker.cycling = (walker.carry?.bike ?? walker.bike) && route !== undefined;
}

// whether an edge of the rest of the planned route got blocked by the board
export function isRouteBlocked(walker: Walker): boolean {
  return walker.path
    .slice(walker.step)
    .some(({ edge }) => edge && !isEdgeWalkable(edge[0], edge[1]));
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
  const route = planEdgeRoute(from, getHomeEntrances(walker.home!));
  walker.homeUnreachable = route === undefined;
  if (!route) {
    return false;
  }
  walker.blocked = false;
  walker.destination = [pixelToHex(route[route.length - 1])];
  walker.homeStage = "going";
  if (route.length === 1) {
    startHomePause(walker); // already in front of the home
  } else {
    walker.path = route;
    walker.cycling = walker.bike;
  }
  return true;
}

// Retries the route to the home of a settler marked as unable to reach it
// (the board changed): the mark is cleared if there is a route now.
export function updateHomeReachability(walker: Walker) {
  if (walker.home && walker.homeUnreachable) {
    walker.homeUnreachable = !findEdgeRoute(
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
    const notHere = (tile: HexCoordinates) => !isSame(tile, from);
    if (
      planToSpot(
        walker,
        from,
        (out ? getHikeSpots() : getUsableSpots()).filter(notHere),
        (out ? getHikeTiles() : getUsableTiles()).filter(notHere),
      )
    ) {
      return;
    }
    walker.hike = undefined;
  }
  const last = walker.destination[0];
  const pick = (tiles: HexCoordinates[]) => {
    const others = tiles.filter((tile) => !isSame(tile, from));
    const fresh = others.filter((tile) => !last || !isSame(tile, last));
    return fresh.length > 0 ? fresh : others;
  };
  planToSpot(walker, from, pick(getUsableSpots()), pick(getUsableTiles()));
}

// Plans to a random reachable excursion spot; if none is reachable, to any
// reachable tile of the area.
function planToSpot(
  walker: Walker,
  from: HexCoordinates,
  spots: HexCoordinates[],
  tiles: HexCoordinates[],
): boolean {
  return planTo(walker, from, spots) || planTo(walker, from, tiles);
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
    const route = planEdgeRoute(from, [target]);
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

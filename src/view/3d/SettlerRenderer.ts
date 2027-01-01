import {
  Color3,
  Matrix,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Vector3,
  VertexData,
  type LinesMesh,
  type Scene,
} from "@babylonjs/core";
import { PART_KIND, PART_WANTED, PartSelectPlugin } from "./PartSelectPlugin";
import {
  PART_BICYCLE,
  PART_CARGO_BIKE,
  PART_CRATE,
  PART_HAIR,
  getAccessoryGeometry,
} from "./settlerAccessories";
import { getPlacedBuilding, type HexCoordinates } from "../../engine/board";
import type { CarrierTrip } from "../../engine/orders";
import { getWorkSpots } from "../walking/workSpots";
import { guardStep } from "../errorGuard";
import { HEX_SIZE, TILE_TOP, pixelToHex } from "../../engine/hexGeometry";
import {
  advanceWalker,
  clearTask,
  createWalker,
  drainEdges,
  endVisit,
  getActivity,
  getOccupation,
  getStandingTile,
  isRoaming,
  isRouteBlocked,
  isWalkAffected,
  placeAtHome,
  placeAtVisit,
  placeAtWork,
  planRoute,
  planWalk,
  replanRoute,
  setEdgePreference,
  setHome,
  startCarry,
  startHike,
  startRideNow,
  startTask,
  updateHomeReachability,
  startVisit,
  tileX,
  tileZ,
  VISIT_COOLDOWN,
  type Activity,
  type RoutePoint,
  type Walker,
} from "../walking/walkers";
import { MAX_FIGURES, getFigureAreas } from "../walking/figureChoice";
import type { RailPlan } from "../walking/passengers";
import type { ShownFigure } from "../../population/figureChoice";
import { planWithinBudget } from "../walking/routeQueue";
import { getPlace, type Place, type PlaceSources } from "../walking/places";
import type { Resident } from "../../population/residents";
import {
  HAIR_COLORS,
  getAppearance,
  type Appearance,
} from "./settlerAppearance";
import { assignPupils, assignTasks, type WorkSlot } from "../../engine/tasks";
import {
  assignVisits,
  getVisitChance,
  getVisitDraw,
  getSiteKey,
  getVisitSites,
  getVisitSpots,
  type LeisureTarget,
  type Visit,
} from "../walking/visits";
import { createTrails, TRAIL_PREFERENCE, type Trail } from "../walking/trails";
import { ageInWeek } from "../../engine/calendar";
import { getMovementPoints } from "./sportsField";
import {
  BICYCLE_COLOR,
  CARGO_PLATFORM_TOP,
  CARGO_PLATFORM_Z,
  CRATE_COLOR,
  CRATE_SIZE,
  SADDLE_Z,
  getBicycleGeometry,
  getCargoBikeGeometry,
  getCrateGeometry,
  getPawnLift,
  getStandingHeight,
} from "./bicycle";

const BODY_HEIGHT = 0.2;
const HEAD_DIAMETER = 0.09;
const HEAD_FORWARD = 0.02; // the head sits a bit in front: shows the heading
const HEAD_HEIGHT = BODY_HEIGHT + HEAD_DIAMETER / 2 - 0.01;
const MAX_FRAME_SECONDS = 0.25; // a long pause (hidden tab) must not teleport anyone
const MIN_CAPACITY = 16;
const MARKER_SIZE = 0.1;
const HAIR_DIAMETER = HEAD_DIAMETER * 1.1;
const HAIR_LIFT = 0.012; // the cap sits a bit above the center of the head
const HAIR_BACK = 0.012; // and a bit behind it
const ROUTE_HEIGHT = TILE_TOP + 0.02;

// the marker has a layer of its own, so that the preview camera can leave it out
export const MARKER_LAYER_MASK = 0x10000000;
export const DEFAULT_LAYER_MASK = 0x0fffffff;

export type SettlerPose = {
  x: number;
  z: number;
  bob: number;
  heading: number;
  pausing: boolean;
  cycling: boolean;
};

export type SettlerView = {
  getTarget: () => { x: number; z: number };
  isInView: (x: number, z: number) => boolean;
};

const CHOICE_SECONDS = 1;

// the weekly lists of the residents who have a figure (see getFigureLists)
export type FigureLists = {
  workerIds: number[];
  // the workplaces the rules assigned (missing: the renderer chooses them)
  workplaces?: Map<number, string>;
  assignments: Map<number, LeisureTarget>;
  places: Map<number, string>;
  homes: Map<number, HexCoordinates[]>;
  bikes: Set<number>;
  // the residents with a seat in a train
  riders: Set<number>;
};

// Where the figures come from when not everybody has one: the rules know the
// residents, the renderer only asks for the ones it shows.
export type FigureSource = {
  // the number of residents; above MAX_FIGURES the figures are chosen
  count: () => number;
  // the residents who get a figure, given the figures now, the selected
  // resident and the camera target
  choose: (
    shown: ShownFigure[],
    selectedId: number | undefined,
    camera: { x: number; z: number },
  ) => Resident[];
  // the weekly lists of the given figures, for figures that come later than
  // the weekly assignment (none: they stay as they are)
  lists?: (ids: number[]) => FigureLists;
};

export type SettlerInfo = {
  id: number;
  x: number;
  z: number;
  tile: HexCoordinates;
  heading: number;
  phase: number;
  walking: boolean;
  pausing: boolean;
  cycling: boolean;
  appearance: Appearance;
};

export type SettlerRenderer = {
  // simulates the given seconds at once, in steps of at most one capped frame
  advance: (seconds: number) => void;
  // shows exactly the given residents (keeps the figures of known IDs) with
  // the appearance of their age in the given week (the start by default);
  // `population` is the number of all residents (the given ones by default)
  sync: (residents: Resident[], week?: number, population?: number) => void;
  // where the figures come from above MAX_FIGURES residents
  setFigureSource: (source: FigureSource | undefined) => void;
  // shows the residents that the figure source chooses now, in the given week
  resync: (week: number) => void;
  // the IDs of the residents who have a figure
  getFigureIds: () => number[];
  // the buildings changed: affected figures pick another way
  boardChanged: () => void;
  // the camera: the ground point it looks at and whether a ground point is in
  // view; above MAX_FIGURES residents the figures are chosen by it
  setView: (view: SettlerView) => void;
  getSettlers: () => SettlerInfo[];
  // the ID of the frontmost figure at the screen position, if any; hit testing
  // only happens here, on demand
  pick: (x: number, y: number) => number | undefined;
  // marks the resident (undefined: nobody); the marker follows the figure and
  // disappears when the resident is gone
  select: (id: number | undefined) => void;
  getMarker: () => { id: number | undefined; visible: boolean };
  // where one resident stands now, undefined for an unknown ID
  getPose: (id: number) => SettlerPose | undefined;
  // what the resident does now, undefined for an unknown ID
  getActivity: (id: number) => Activity | undefined;
  // the job of the resident's current task, undefined for an unknown ID
  getOccupation: (id: number) => string | undefined;
  // sends a roaming resident on a hike at once (dev hook); false if the ID is
  // unknown or the resident has a task or visit
  startHike: (id: number) => boolean;
  // lets the resident ride a bicycle or not (dev hook); false for an unknown ID
  setCycling: (id: number, cycling: boolean) => boolean;
  // the bicycles that are drawn (one per cycling settler)
  getBicycleCount: () => number;
  // The settlers take the places that the weekly simulation staffed (those
  // with an unchanged workplace keep walking), the others have no task. Only
  // the given residents work (all if omitted).
  assignWork: (
    slots: WorkSlot[],
    workerIds?: number[],
    assignments?: Map<number, LeisureTarget>,
    // school key by resident ID: the children with a place walk to school
    places?: Map<number, string>,
    // workplace key by resident ID as the rules assigned it; without it the
    // renderer chooses the workplaces itself
    workplaces?: Map<number, string>,
    // the trips under way: a free resident is bound to each of them
    carriers?: CarrierTrip[],
  ) => void;
  // The residents with bike reach (decided by the rules): they ride a bicycle
  // on their next trips to a destination; everybody else walks.
  assignBikes: (ids: Set<number>) => void;
  // The residents with a seat in a train: on their next trips to a destination
  // they take the train if that is shorter than the way on foot.
  assignRiders: (ids: Set<number>) => void;
  // The figures that wait for a train or ride in one, by run (stations): the
  // trains of the map follow them (a picture, no effect on the rules).
  getRides: () => (RailPlan & { riding: boolean })[];
  // sends a figure to ride between two stations at once (dev hook); false for
  // an unknown ID
  sendByTrain: (id: number, plan: RailPlan) => boolean;
  // the ride of the resident ("waiting" at the station, "riding" hidden in the
  // train), undefined without one or for an unknown ID
  getRide: (id: number) => "waiting" | "riding" | undefined;
  // The tiles of the home of each resident (missing: unhoused); settlers walk
  // home from time to time.
  assignHomes: (homes: Map<number, HexCoordinates[]>) => void;
  // where the resident is this week: workplace or school, leisure site, home;
  // known for every resident, with or without a figure
  getPlace: (id: number) => Place;
  // whether the resident has a home but no route to it, undefined for an
  // unknown ID
  isHomeUnreachable: (id: number) => boolean | undefined;
  // the line along the remaining route of the selected settler
  getRoute: () => { visible: boolean; tiles: HexCoordinates[] };
  // receives the keys of the edges the settlers completed in a step (for the
  // trails; undefined: nobody listens)
  setEdgeListener: (listener: ((edges: string[]) => void) | undefined) => void;
  // the wear trails of the edges and their change counter (rises when a level changes)
  getTrails: () => Trail[];
  // wears the edges as if settlers had walked them
  addTrailEdges: (edges: string[]) => void;
  getTrailVersion: () => number;
  // triangles of one figure (with a hair cap)
  getTriangleCount: () => number;
  // base meshes (one draw call each)
  getMeshCount: () => number;
};

type Part = {
  mesh: Mesh;
  matrices: Float32Array; // 16 floats per figure, rewritten every frame
  colors: Float32Array; // 4 floats per figure
};

function createPart(mesh: Mesh, scene: Scene, selectsParts = false): Part {
  const material = new StandardMaterial(`${mesh.name}Material`, scene);
  if (selectsParts) {
    new PartSelectPlugin(material);
  }
  // the colors come from the instances
  material.diffuseColor = Color3.White();
  material.specularColor = Color3.Black();
  mesh.material = material;
  mesh.isPickable = false;
  // the base mesh bounds do not follow the instances: never cull the figures
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.setEnabled(false);
  return {
    mesh,
    matrices: new Float32Array(0),
    colors: new Float32Array(0),
  };
}

function writeColor(colors: Float32Array, index: number, color: string) {
  const value = parseInt(color.slice(1), 16);
  colors[index * 4] = ((value >> 16) & 255) / 255;
  colors[index * 4 + 1] = ((value >> 8) & 255) / 255;
  colors[index * 4 + 2] = (value & 255) / 255;
  colors[index * 4 + 3] = 1;
}

// translation, rotation around y and uniform scale (row-major like Babylon's
// matrices)
function writeMatrix(
  matrices: Float32Array,
  index: number,
  x: number,
  y: number,
  z: number,
  sin: number,
  cos: number,
  scale: number,
) {
  const o = index * 16;
  matrices[o] = cos * scale;
  matrices[o + 2] = -sin * scale;
  matrices[o + 5] = scale;
  matrices[o + 8] = sin * scale;
  matrices[o + 10] = cos * scale;
  matrices[o + 12] = x;
  matrices[o + 13] = y;
  matrices[o + 14] = z;
  matrices[o + 15] = 1;
}

// Draws every settler as a pawn (an ellipsoid body and a round head) with two
// base meshes that use thin instances, and a third one for the hair caps of
// the retirees and the bicycles (one geometry, every instance draws one of the
// two parts): three draw calls for any population.
export function createSettlerRenderer(
  scene: Scene,
  seed: number,
  now: () => number = () => performance.now(),
): SettlerRenderer {
  const body = createPart(
    MeshBuilder.CreateSphere(
      "settlerBody",
      { segments: 3, diameterX: 0.12, diameterY: BODY_HEIGHT, diameterZ: 0.12 },
      scene,
    ),
    scene,
  );
  const head = createPart(
    MeshBuilder.CreateSphere(
      "settlerHead",
      { segments: 2, diameter: HEAD_DIAMETER },
      scene,
    ),
    scene,
  );
  // A flat half sphere on the back of the head (instances for retirees only)
  // and one bicycle per cycling settler: the shapes of one mesh. The hair
  // instances come first in its buffers, the bicycles follow.
  const hairShape = VertexData.CreateSphere({
    segments: 2,
    diameter: HAIR_DIAMETER,
    slice: 0.5,
  });
  const hairTriangles = hairShape.indices!.length / 3;
  const accessories = getAccessoryGeometry(
    {
      positions: hairShape.positions!,
      normals: hairShape.normals!,
      indices: hairShape.indices!,
    },
    getBicycleGeometry(),
    getCargoBikeGeometry(),
    getCrateGeometry(),
  );
  const accessoryMesh = new Mesh("settlerAccessories", scene);
  accessoryMesh.setVerticesData("position", accessories.positions);
  accessoryMesh.setVerticesData("normal", accessories.normals);
  accessoryMesh.setVerticesData(PART_KIND, accessories.kinds, false, 1);
  accessoryMesh.setIndices(accessories.indices);
  const accessory = createPart(accessoryMesh, scene, true);
  let wanted = new Float32Array(0); // the part of each instance
  const figureParts = [body, head];
  const parts = [body, head, accessory];
  let bicycleCount = 0;
  let accessoryCount = 0; // the instances that are drawn: hair, then bicycles
  let accessoryStale = false; // the buffers were reallocated or hair changed
  let kindsChanged = false; // an instance draws another part than before
  // thin instances are picked on demand only (the meshes are not pickable)
  for (const part of figureParts) {
    part.mesh.thinInstanceEnablePicking = true;
  }

  // a cone above the head of the selected settler: one draw call
  const marker = MeshBuilder.CreateCylinder(
    "selectionMarker",
    { diameterTop: MARKER_SIZE, diameterBottom: 0, height: MARKER_SIZE },
    scene,
  );
  const markerMaterial = new StandardMaterial("selectionMarkerMaterial", scene);
  markerMaterial.diffuseColor = Color3.Black();
  markerMaterial.emissiveColor = new Color3(1, 0.85, 0.1);
  markerMaterial.specularColor = Color3.Black();
  marker.material = markerMaterial;
  marker.isPickable = false;
  marker.layerMask = MARKER_LAYER_MASK;
  marker.setEnabled(false);

  // the number of all residents; the walkers are those that have a figure
  let population = 0;
  let source: FigureSource | undefined;
  let view: SettlerView = {
    getTarget: () => ({ x: 0, z: 0 }),
    isInView: () => false,
  };
  let sinceChoice = 0;
  let walkers: Walker[] = [];
  // the appearance of each walker (same order), from the age in the last sync
  let looks: Appearance[] = [];
  let hairCount = 0;
  let capacity = 0;
  let selectedId: number | undefined;
  let tasks = new Map<number, string>();
  let edgeListener: ((edges: string[]) => void) | undefined;
  const trails = createTrails();
  setEdgePreference((edge) => TRAIL_PREFERENCE[trails.getEdgeLevel(edge)]);
  let routeQueue: Walker[] = [];
  const queued = new Set<Walker>();
  // the reserved garden spots by resident ID
  let visits = new Map<number, Visit>();
  // the ages of the residents in the last sync and the number of the last
  // leisure decision, which the visit draws are derived from
  let ages = new Map<number, number>();
  let currentWeek = 0; // the stadium staff plays what the week holds
  let decision = 0;
  // the homes by resident ID; walkers created later get theirs
  let homes = new Map<number, HexCoordinates[]>();
  // The places of the week (see getPlace); the figures created after the first
  // assignment wait in `pending`, without a route, until the rules told where
  // their residents are, and start there.
  let sources: PlaceSources = {
    pupils: new Map(),
    tasks: new Map(),
    slots: new Map(),
    assignments: new Map(),
    homes,
  };
  let residentIds: number[] = [];
  let assigned = false;
  let pending = new Set<number>();
  // the pending figures that already saw one assignment of work
  let seen = new Set<number>();

  // the route line of the selected settler: a thin line mesh that is built
  // again when the remaining route changes (a step, a new route)
  let routeLine: LinesMesh | undefined;
  let linePath: RoutePoint[] | undefined;
  let lineStep = -1;
  const updateRouteLine = () => {
    const walker = walkers.find(({ id }) => id === selectedId);
    const path = walker?.path;
    const step = walker?.step ?? -1;
    if (path === linePath && step === lineStep) {
      return;
    }
    routeLine?.dispose();
    routeLine = undefined;
    linePath = path;
    lineStep = step;
    const points = path?.slice(Math.max(step, 0)) ?? [];
    if (points.length >= 2) {
      routeLine = MeshBuilder.CreateLines(
        "settlerRoute",
        {
          points: points.map(
            (point) => new Vector3(point.x, ROUTE_HEIGHT, point.z),
          ),
        },
        scene,
      );
      routeLine.color = new Color3(1, 0.85, 0.1);
      routeLine.alpha = 0.6;
      routeLine.isPickable = false;
    }
  };

  const moveMarker = () => {
    const index = walkers.findIndex(({ id }) => id === selectedId);
    marker.setEnabled(index >= 0);
    if (index >= 0) {
      const walker = walkers[index];
      const { scale } = looks[index];
      marker.position.set(
        walker.x,
        getStandingHeight(walker.elevation) +
          (walker.bob + getPawnLift(walker.cycling) + HEAD_HEIGHT) * scale +
          MARKER_SIZE,
        walker.z,
      );
    }
  };

  // writes one bicycle, cargo bike or crate (the instance of the given slot
  // after the hair); a changed part is noted for the buffers
  const writeAccessory = (
    slot: number,
    part: number,
    color: string,
    ...placement: [number, number, number, number, number, number]
  ) => {
    if (wanted[slot] !== part) {
      wanted[slot] = part;
      writeColor(accessory.colors, slot, color);
      kindsChanged = true;
    }
    writeMatrix(accessory.matrices, slot, ...placement);
  };

  const write = () => {
    let hairIndex = 0;
    let bikeIndex = 0; // bicycles and crates
    let bikes = 0;
    for (let i = 0; i < walkers.length; i++) {
      const walker = walkers[i];
      const { hair: cap } = looks[i];
      // a figure in a train is not drawn (its pawn shrinks to nothing)
      const riding = walker.ride?.stage === "riding";
      const scale = riding ? 0 : looks[i].scale;
      const sin = Math.sin(walker.heading);
      const cos = Math.cos(walker.heading);
      const y =
        getStandingHeight(walker.elevation) +
        (walker.bob + getPawnLift(walker.cycling)) * scale;
      const cargo = walker.cycling && walker.carry?.bike === true;
      if (walker.cycling && !riding) {
        // the saddle is under the pawn
        bikes++;
        writeAccessory(
          hairCount + bikeIndex++,
          cargo ? PART_CARGO_BIKE : PART_BICYCLE,
          BICYCLE_COLOR,
          walker.x - sin * SADDLE_Z * scale,
          getStandingHeight(walker.elevation),
          walker.z - cos * SADDLE_Z * scale,
          sin,
          cos,
          scale,
        );
      }
      if (walker.carry && walker.carryLeg === "out") {
        // the crate sits on the platform of the cargo bike, otherwise the
        // carrier holds it in front of the body
        const forward = (cargo ? CARGO_PLATFORM_Z - SADDLE_Z : 0.09) * scale;
        const height = cargo ? CARGO_PLATFORM_TOP + CRATE_SIZE / 2 : 0.11;
        writeAccessory(
          hairCount + bikeIndex++,
          PART_CRATE,
          CRATE_COLOR,
          walker.x + sin * forward,
          getStandingHeight(walker.elevation) + height * scale,
          walker.z + cos * forward,
          sin,
          cos,
          scale,
        );
      }
      writeMatrix(
        body.matrices,
        i,
        walker.x,
        y + (BODY_HEIGHT / 2) * scale,
        walker.z,
        sin,
        cos,
        scale,
      );
      const headX = walker.x + sin * HEAD_FORWARD * scale;
      const headY = y + HEAD_HEIGHT * scale;
      const headZ = walker.z + cos * HEAD_FORWARD * scale;
      writeMatrix(head.matrices, i, headX, headY, headZ, sin, cos, scale);
      if (cap) {
        writeMatrix(
          accessory.matrices,
          hairIndex++,
          headX - sin * HAIR_BACK * scale,
          headY + HAIR_LIFT * scale,
          headZ - cos * HAIR_BACK * scale,
          sin,
          cos,
          scale,
        );
      }
    }
    if (walkers.length > 0) {
      for (const part of figureParts) {
        part.mesh.thinInstanceBufferUpdated("matrix");
      }
    }
    const total = hairCount + bikeIndex;
    bicycleCount = bikes;
    if (total !== accessoryCount || accessoryStale) {
      accessoryCount = total;
      accessoryStale = false;
      kindsChanged = false;
      accessory.mesh.setEnabled(total > 0);
      const { mesh } = accessory;
      mesh.thinInstanceSetBuffer("matrix", accessory.matrices, 16, false);
      mesh.thinInstanceSetBuffer("color", accessory.colors, 4, false);
      mesh.thinInstanceSetBuffer(PART_WANTED, wanted, 1, false);
      mesh.thinInstanceCount = total;
    } else if (total > 0) {
      accessory.mesh.thinInstanceBufferUpdated("matrix");
      if (kindsChanged) {
        // bicycles and crates traded places
        accessory.mesh.thinInstanceBufferUpdated("color");
        accessory.mesh.thinInstanceBufferUpdated(PART_WANTED);
        kindsChanged = false;
      }
    }
    if (selectedId !== undefined) {
      moveMarker();
      updateRouteLine();
    }
  };

  // every settler waits in the queue at most once
  const enqueue = (walker: Walker) => {
    if (!queued.has(walker) && !pending.has(walker.id)) {
      queued.add(walker);
      routeQueue.push(walker);
    }
  };

  // searches the routes of the next few settlers that wait for one
  const planRoutes = () => {
    planWithinBudget(
      routeQueue,
      (walker) => {
        queued.delete(walker);
        if (isRoaming(walker)) {
          planWalk(walker, walkers);
        } else {
          planRoute(walker);
          if (walker.visit && walker.blocked) {
            stopVisit(walker, false); // no way to the garden: the spot is free
          }
        }
      },
      now,
    );
  };

  // frees the spot of the walker, which continues with a random walk
  const stopVisit = (walker: Walker, rest: boolean) => {
    visits.delete(walker.id);
    endVisit(walker, rest);
  };

  const requestRoute = (walker: Walker) => {
    replanRoute(walker);
    enqueue(walker);
  };

  // The idle residents get a spot at the site the leisure rules assigned to
  // them; visits that are no longer valid (a task, a changed assignment, a
  // missing site) end here, the others go on.
  const assignSiteVisits = (assignments: Map<number, LeisureTarget>) => {
    const sites = getVisitSites();
    decision++;
    visits = assignVisits(
      visits,
      walkers.map((walker) => {
        const hasTask = walker.task !== undefined;
        let ready = walker.cooldown <= 0;
        const target = assignments.get(walker.id);
        const assigned =
          target &&
          sites.find(({ key }) => key === getSiteKey(target, target.facility));
        if (
          ready &&
          !hasTask &&
          assigned &&
          !visits.has(walker.id) &&
          getVisitDraw(walker.id, decision) >=
            getVisitChance(assigned.type, ages.get(walker.id)!)
        ) {
          // the decision is against the visit: the next one comes after the
          // cooldown
          walker.cooldown = VISIT_COOLDOWN;
          ready = false;
        }
        return { id: walker.id, hasTask, ready };
      }),
      sites,
      assignments,
      currentWeek,
    );
    for (const walker of walkers) {
      const visit = visits.get(walker.id);
      // no spot (a task already ended the visit of the walker), or an
      // unchanged visit that keeps walking or tending
      if (visit === undefined) {
        if (walker.visit) {
          stopVisit(walker, false);
        }
        continue;
      }
      const site = sites.find(({ key }) => key === visit.site)!;
      const { spots, headings, elevations } =
        site.spotSet ?? getVisitSpots(site.type, currentWeek, site.facility);
      const spot = spots[visit.spot];
      const x = tileX(site.center) + spot.x * HEX_SIZE;
      const z = tileZ(site.center) + spot.z * HEX_SIZE;
      // unchanged: keeps walking or tending (a changed spot of the same site,
      // after a change of the stadium event, starts a new visit)
      if (
        visit.site === walker.visit?.site &&
        walker.visit.x === x &&
        walker.visit.z === z
      ) {
        continue;
      }
      startVisit(
        walker,
        {
          site: site.key,
          playground: site.type === "Playground",
          arcade: site.type === "RetroArcade",
          sports: site.type === "SportsField",
          theater: site.type === "Theater",
          cinema: site.type === "Cinema",
          music: site.type === "MusicSchool",
          concert: site.type === "OpenAirStage" || site.type === "ConcertHall",
          club: site.type === "Club",
          stadium: site.type === "Stadium",
          moves:
            site.type === "SportsField"
              ? getMovementPoints(visit.spot, HEX_SIZE).map(({ x, z }) => ({
                  x: tileX(site.center) + x,
                  z: tileZ(site.center) + z,
                }))
              : undefined,
          x,
          z,
          heading: headings[visit.spot],
          elevation: (elevations?.[visit.spot] ?? 0) * HEX_SIZE,
        },
        site.tiles,
      );
      enqueue(walker);
    }
  };

  // The workers of a site with work spots (the stadium) stand on the spots of
  // the event of the week: worker i, in the order of the resident IDs, on spot
  // i. The others keep a tile of the workplace.
  const assignWorkSpots = () => {
    const staff = new Map<string, Walker[]>();
    for (const walker of walkers) {
      if (walker.task !== undefined && !walker.pupil && !walker.carry) {
        staff.set(walker.task, [...(staff.get(walker.task) ?? []), walker]);
      }
    }
    for (const [key, workers] of staff) {
      const [q, r] = key.split(",").map(Number);
      const placed = getPlacedBuilding({ q, r });
      const spots =
        placed?.remainingWork === undefined && placed
          ? getWorkSpots(placed.building.type, currentWeek)
          : undefined;
      workers
        .sort((a, b) => a.id - b.id)
        .forEach((walker, index) => {
          const spot = spots?.[index];
          walker.workSpot = spot && {
            x: tileX({ q, r }) + spot.x * HEX_SIZE,
            z: tileZ({ q, r }) + spot.z * HEX_SIZE,
            heading: spot.heading,
            index,
          };
        });
    }
  };

  // Starts the new figures that saw an assignment of work where their residents
  // are: at work, in class or on a visitor spot, otherwise at the home. One
  // without a home yet waits for it unless it is in `final` (then it starts on
  // its random tile, as without a home).
  const settle = (final: ReadonlySet<number>) => {
    for (const walker of walkers) {
      const { id } = walker;
      if (
        !seen.has(id) ||
        !(
          walker.task !== undefined ||
          walker.visit ||
          walker.home ||
          final.has(id)
        )
      ) {
        continue;
      }
      pending.delete(id);
      seen.delete(id);
      if (walker.task !== undefined) {
        placeAtWork(walker);
      } else if (walker.visit) {
        placeAtVisit(walker);
      } else {
        placeAtHome(walker);
      }
      if (walker.needsRoute) {
        enqueue(walker);
      }
    }
  };

  // the last arguments of assignWork, applied again to figures that are new
  let lastWork: {
    slots: Parameters<SettlerRenderer["assignWork"]>[0];
    workerIds: Parameters<SettlerRenderer["assignWork"]>[1];
    assignments: Map<number, LeisureTarget>;
    places: NonNullable<Parameters<SettlerRenderer["assignWork"]>[3]>;
    workplaces: Parameters<SettlerRenderer["assignWork"]>[4];
    carriers: CarrierTrip[];
  } = {
    slots: [],
    workerIds: undefined,
    assignments: new Map(),
    places: new Map(),
    workplaces: undefined,
    carriers: [],
  };

  // Gives the residents their tasks and visits and starts the new figures that
  // saw it where they are (without a write).
  const applyWork = () => {
    const { slots, workerIds, assignments, places, workplaces, carriers } =
      lastWork;
    const working = workerIds && new Set(workerIds);
    const pupils = assignPupils(places, slots);
    // every trip under way binds one resident; they come before the
    // workplaces
    const trips = new Map(carriers.map((trip) => [trip.key, trip]));
    const carrySlots = carriers.map(
      ({ key, destination }): WorkSlot => ({
        key,
        tiles: destination,
        workers: 1,
      }),
    );
    const tiles = new Map(
      [...carrySlots, ...slots].map(({ key, tiles }) => [key, tiles]),
    );
    if (workplaces) {
      const placed = new Map(
        residentIds.flatMap((id) => {
          const key = workplaces.get(id);
          return !pupils.has(id) && key !== undefined && tiles.has(key)
            ? [[id, key] as [number, string]]
            : [];
        }),
      );
      const carrying = assignTasks(
        tasks,
        residentIds.filter(
          (id) =>
            !pupils.has(id) && !placed.has(id) && (!working || working.has(id)),
        ),
        carrySlots,
      );
      tasks = new Map([...placed, ...carrying]);
    } else {
      tasks = assignTasks(
        tasks,
        residentIds.filter(
          (id) => !pupils.has(id) && (!working || working.has(id)),
        ),
        [...carrySlots, ...slots],
      );
    }
    sources = {
      pupils,
      tasks,
      slots: tiles,
      assignments,
      homes,
    };
    const waited = new Set(seen);
    assigned = true;
    for (const walker of walkers) {
      const pupil = pupils.has(walker.id);
      const task = pupil ? pupils.get(walker.id) : tasks.get(walker.id);
      const trip = task === undefined ? undefined : trips.get(task);
      if (task === walker.task && pupil === walker.pupil) {
        if (trip) {
          walker.carry = trip; // the same trip, as it is now
        }
        continue;
      }
      if (task === undefined) {
        clearTask(walker);
      } else if (trip) {
        startCarry(walker, trip);
        enqueue(walker);
      } else {
        startTask(walker, task, tiles.get(task)!, pupil);
        enqueue(walker);
      }
    }
    assignWorkSpots();
    assignSiteVisits(assignments);
    for (const id of pending) {
      seen.add(id);
    }
    settle(waited);
  };

  const showLook = (shown: Resident[]) => {
    looks = shown.map((resident) => getAppearance(resident, currentWeek));
    const caps = looks.flatMap(({ hair: cap }) => (cap ? [cap] : []));
    hairCount = caps.length;
    caps.forEach((cap, i) => {
      writeColor(accessory.colors, i, HAIR_COLORS[cap]);
      wanted[i] = PART_HAIR;
    });
    accessoryStale = true; // the hair instances come first: all move
    write();
  };

  // the figures with their position and whether the camera sees them
  const getShown = (): ShownFigure[] =>
    walkers.map(({ id, x, z }) => ({
      id,
      x,
      z,
      inView: view.isInView(x, z),
    }));

  // shows the residents the source chooses (above MAX_FIGURES residents)
  const chooseFromSource = () => {
    if (source && population > MAX_FIGURES) {
      showResidents(source.choose(getShown(), selectedId, view.getTarget()));
    }
  };

  // Shows the given residents: known figures keep their walkers, new ones are
  // created (and start at their place of the week), the others are forgotten.
  const showChosen = (residents: Resident[]) => {
    if (
      residents.length === walkers.length &&
      walkers.every((walker, i) => walker.id === residents[i].id)
    ) {
      showLook(residents);
      return;
    }
    const known = new Map(walkers.map((walker) => [walker.id, walker]));
    let created = false;
    // the weekly lists of the new set of figures (only theirs are made)
    const lists = source?.lists?.(residents.map(({ id }) => id));
    if (lists) {
      homes = lists.homes;
      sources = { ...sources, homes };
      lastWork = {
        ...lastWork,
        workerIds: lists.workerIds,
        workplaces: lists.workplaces,
        assignments: lists.assignments,
        places: lists.places,
      };
    }
    walkers = residents.map((resident) => {
      let walker = known.get(resident.id);
      if (!walker) {
        walker = createWalker(
          resident.id,
          seed ^ Math.imul(resident.id, 0x9e3779b1),
          resident.hobby,
        );
        created = true;
        if (assigned) {
          pending.add(resident.id); // placed once the rules assigned it
        }
      }
      setHome(walker, homes.get(resident.id));
      if (lists) {
        walker.bike = lists.bikes.has(resident.id);
        walker.rider = lists.riders.has(resident.id);
      }
      return walker;
    });
    const shownIds = new Set(walkers.map(({ id }) => id));
    // a pending figure of a resident that is gone or without a figure now
    // is forgotten
    pending = new Set([...pending].filter((id) => shownIds.has(id)));
    seen = new Set([...seen].filter((id) => pending.has(id)));
    if (walkers.length > capacity) {
      capacity = Math.max(walkers.length, capacity * 2, MIN_CAPACITY);
      for (const part of figureParts) {
        part.matrices = new Float32Array(capacity * 16);
        part.colors = new Float32Array(capacity * 4);
      }
      // room for a hair cap, a bicycle and a crate per figure
      accessory.matrices = new Float32Array(capacity * 3 * 16);
      accessory.colors = new Float32Array(capacity * 3 * 4);
      wanted = new Float32Array(capacity * 3);
      accessoryStale = true;
    }
    const present = new Set(walkers);
    routeQueue = routeQueue.filter((walker) => present.has(walker));
    for (const walker of queued) {
      if (!present.has(walker)) {
        queued.delete(walker);
      }
    }
    visits = new Map([...visits].filter(([id]) => shownIds.has(id)));
    residents.forEach((resident, i) => {
      writeColor(body.colors, i, resident.clothing);
      writeColor(head.colors, i, resident.skin);
    });
    for (const part of figureParts) {
      part.mesh.setEnabled(walkers.length > 0);
      if (walkers.length > 0) {
        part.mesh.thinInstanceSetBuffer("matrix", part.matrices, 16, false);
        part.mesh.thinInstanceSetBuffer("color", part.colors, 4, false);
        part.mesh.thinInstanceCount = walkers.length;
      }
    }
    if (assigned && created) {
      // the new figures start where their residents are, within this tick
      applyWork();
    }
    showLook(residents);
  };

  // Shows the residents (the figures of the others are forgotten) with the look
  // of their age in the current week and the hobbies they have now.
  const showResidents = (residents: Resident[]) => {
    // a hobby that changed is what the figure does in its pauses
    const hobbies = new Map(residents.map(({ id, hobby }) => [id, hobby]));
    for (const walker of walkers) {
      walker.hobby = hobbies.get(walker.id) ?? walker.hobby;
    }
    // the figures keep their walkers; only the look follows the age
    ages = new Map(
      residents.map(({ id, birthDate }) => [
        id,
        ageInWeek(birthDate, currentWeek),
      ]),
    );
    residentIds = residents.map(({ id }) => id);
    showChosen(residents);
  };

  const step = (seconds: number) => {
    // above the limit the choice follows the camera once a second
    sinceChoice += seconds;
    if (sinceChoice >= CHOICE_SECONDS) {
      sinceChoice = 0;
      chooseFromSource();
    }
    // not everybody has a figure: only trails near figures fade
    trails.advance(
      seconds,
      population > MAX_FIGURES
        ? getFigureAreas(walkers, selectedId, view.getTarget())
        : undefined,
    );
    for (const walker of walkers) {
      if (walker.needsRoute) {
        enqueue(walker); // a new walk, a new task or a new visit
      }
    }
    planRoutes();
    for (let i = 0; i < walkers.length; i++) {
      const walker = walkers[i];
      advanceWalker(walker, seconds);
      if (walker.edges.length > 0) {
        const edges = drainEdges(walker);
        trails.addEdges(edges);
        edgeListener?.(edges);
      }
      if (
        walker.visit &&
        walker.visitStage === "tending" &&
        walker.visitLeft <= 0
      ) {
        stopVisit(walker, true);
      }
    }
    write();
  };

  scene.onBeforeRenderObservable.add(() => {
    const engine = scene.getEngine();
    // the preview renders the same state again: no second simulation step
    if (engine.activeView) {
      return;
    }
    guardStep("settlers", () =>
      step(Math.min(engine.getDeltaTime() / 1000, MAX_FRAME_SECONDS)),
    );
  });

  return {
    advance: (seconds) => {
      for (let left = seconds; left > 0; left -= MAX_FRAME_SECONDS) {
        step(Math.min(left, MAX_FRAME_SECONDS));
      }
    },
    sync: (residents, week = 0, total = residents.length) => {
      currentWeek = week;
      population = total;
      assignWorkSpots(); // a new block of events: new spots
      showResidents(residents);
    },
    setFigureSource: (newSource) => {
      source = newSource;
    },
    resync: (week) => {
      currentWeek = week;
      population = source!.count();
      assignWorkSpots(); // a new block of events: new spots
      showResidents(source!.choose(getShown(), selectedId, view.getTarget()));
    },
    getFigureIds: () => walkers.map(({ id }) => id),
    setView: (newView) => {
      view = newView;
    },
    boardChanged: () => {
      for (const walker of walkers) {
        // a blocked route is searched again from where the settler stands, and
        // so is the wait without any route
        if (
          isRoaming(walker)
            ? isWalkAffected(walker)
            : walker.blocked ||
              (walker.path.length > 0 && isRouteBlocked(walker))
        ) {
          requestRoute(walker);
        }
      }
      // the way home may be open now
      for (const walker of walkers) {
        updateHomeReachability(walker);
      }
      // a demolished or replaced garden frees its spots at once
      const sites = new Set(getVisitSites().map(({ key }) => key));
      for (const walker of walkers) {
        if (walker.visit && !sites.has(walker.visit.site)) {
          stopVisit(walker, false);
        }
      }
      write();
    },
    assignWork: (
      slots,
      workerIds,
      assignments = new Map(),
      places = new Map(),
      workplaces,
      carriers = [],
    ) => {
      lastWork = {
        slots,
        workerIds,
        assignments,
        places,
        workplaces,
        carriers,
      };
      applyWork();
      write();
    },
    assignBikes: (ids) => {
      for (const walker of walkers) {
        walker.bike = ids.has(walker.id);
      }
    },
    assignRiders: (ids) => {
      for (const walker of walkers) {
        walker.rider = ids.has(walker.id);
      }
    },
    getRides: () =>
      walkers.flatMap(({ ride }) =>
        ride
          ? [{ from: ride.from, to: ride.to, riding: ride.stage === "riding" }]
          : [],
      ),
    sendByTrain: (id, plan) => {
      const walker = walkers.find((w) => w.id === id);
      if (!walker) {
        return false;
      }
      startRideNow(walker, plan);
      write();
      return true;
    },
    getRide: (id) => walkers.find((w) => w.id === id)?.ride?.stage,
    assignHomes: (assignedHomes) => {
      homes = assignedHomes;
      sources = { ...sources, homes };
      for (const walker of walkers) {
        setHome(walker, homes.get(walker.id));
        if (walker.needsRoute) {
          enqueue(walker);
        }
      }
      settle(new Set(seen));
    },
    getPlace: (id) => getPlace(id, sources),
    isHomeUnreachable: (id) => {
      const walker = walkers.find((w) => w.id === id);
      return walker && walker.homeUnreachable;
    },
    getRoute: () => {
      const walker = walkers.find(({ id }) => id === selectedId);
      return {
        visible: routeLine !== undefined,
        tiles: walker
          ? walker.path.slice(walker.step).map((point) => pixelToHex(point))
          : [],
      };
    },
    setEdgeListener: (listener) => {
      edgeListener = listener;
    },
    getTrails: trails.getTrails,
    addTrailEdges: trails.addEdges,
    getTrailVersion: trails.getVersion,
    getSettlers: () =>
      walkers.map((walker, i) => ({
        appearance: looks[i],
        id: walker.id,
        x: walker.x,
        z: walker.z,
        tile: getStandingTile(walker),
        heading: walker.heading,
        phase: walker.phase,
        walking: walker.walking,
        pausing: walker.pause > 0,
        cycling: walker.cycling,
      })),
    pick: (x, y) => {
      if (walkers.length === 0) {
        return undefined;
      }
      for (const part of figureParts) {
        // Babylon keeps the matrices it picks with from the first pick on, and
        // the bounds of the base mesh do not follow the instances either
        const picked = part.mesh.thinInstanceGetWorldMatrices();
        for (let i = 0; i < walkers.length; i++) {
          Matrix.FromArrayToRef(part.matrices, i * 16, picked[i]);
        }
        part.mesh.thinInstanceRefreshBoundingInfo(false);
      }
      const hit = scene.pick(
        x,
        y,
        (mesh) => mesh === body.mesh || mesh === head.mesh,
      );
      return hit?.hit ? walkers[hit.thinInstanceIndex]?.id : undefined;
    },
    select: (id) => {
      selectedId = id;
      chooseFromSource(); // a resident without a figure gets one at once
      moveMarker();
      updateRouteLine();
    },
    getMarker: () => ({ id: selectedId, visible: marker.isEnabled() }),
    getPose: (id) => {
      const walker = walkers.find((w) => w.id === id);
      return (
        walker && {
          x: walker.x,
          z: walker.z,
          bob: walker.bob,
          heading: walker.heading,
          pausing: walker.pause > 0,
          cycling: walker.cycling,
        }
      );
    },
    getActivity: (id) => {
      const walker = walkers.find((w) => w.id === id);
      return walker && getActivity(walker, currentWeek);
    },
    getOccupation: (id) => {
      const walker = walkers.find((w) => w.id === id);
      return walker && getOccupation(walker, currentWeek);
    },
    startHike: (id) => {
      const walker = walkers.find((w) => w.id === id);
      if (!walker || !isRoaming(walker)) {
        return false;
      }
      startHike(walker);
      enqueue(walker);
      return true;
    },
    setCycling: (id, cycling) => {
      const walker = walkers.find((w) => w.id === id);
      if (!walker) {
        return false;
      }
      walker.cycling = cycling;
      walker.bob = 0; // the next step sets it again
      write();
      return true;
    },
    getBicycleCount: () => bicycleCount,
    getTriangleCount: () =>
      figureParts.reduce(
        (sum, part) => sum + part.mesh.getTotalIndices() / 3,
        hairTriangles,
      ),
    getMeshCount: () => parts.length,
  };
}

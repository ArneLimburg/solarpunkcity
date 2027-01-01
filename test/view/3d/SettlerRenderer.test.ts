import { beforeEach, expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";

type FakeMesh = {
  name: string;
  material?: unknown;
  isPickable: boolean;
  alwaysSelectAsActiveMesh: boolean;
  thinInstanceCount: number;
  enabled: boolean;
  buffers: Record<string, Float32Array>;
  setEnabled: (enabled: boolean) => void;
  thinInstanceSetBuffer: ReturnType<typeof vi.fn>;
  thinInstanceBufferUpdated: ReturnType<typeof vi.fn>;
  getTotalIndices: () => number;
  thinInstanceEnablePicking: boolean;
  thinInstanceRefreshBoundingInfo: ReturnType<typeof vi.fn>;
  thinInstanceGetWorldMatrices: () => unknown[];
  position: { x: number; y: number; z: number; set: (...a: number[]) => void };
  isEnabled: () => boolean;
  dispose: ReturnType<typeof vi.fn>;
  layerMask?: number;
  color?: unknown;
  alpha?: number;
  points?: unknown[];
  setVerticesData: ReturnType<typeof vi.fn>;
  setIndices: ReturnType<typeof vi.fn>;
};

// no births: the growth test counts on adult newcomers
vi.mock("../../../src/population/families", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../../src/population/families")
  >()),
  BIRTH_SHARE: 0,
}));

const meshes: FakeMesh[] = [];
const refresh = vi.hoisted(() => vi.fn());
// the world matrices Babylon picks with
const cache = [{ id: "first" }, { id: "second" }, { id: "third" }];

function fakeMesh(name: string, indices: number): FakeMesh {
  const mesh: FakeMesh = {
    name,
    isPickable: true,
    alwaysSelectAsActiveMesh: false,
    thinInstanceCount: 0,
    enabled: true,
    buffers: {},
    setEnabled: (enabled) => {
      mesh.enabled = enabled;
    },
    thinInstanceSetBuffer: vi.fn((kind: string, data: Float32Array) => {
      mesh.buffers[kind] = data;
    }),
    thinInstanceBufferUpdated: vi.fn(),
    getTotalIndices: () => indices,
    thinInstanceEnablePicking: false,
    thinInstanceRefreshBoundingInfo: vi.fn(),
    thinInstanceGetWorldMatrices: () => cache,
    position: {
      x: 0,
      y: 0,
      z: 0,
      set: (x, y, z) => Object.assign(mesh.position, { x, y, z }),
    },
    isEnabled: () => mesh.enabled,
    dispose: vi.fn(),
    setVerticesData: vi.fn(),
    setIndices: vi.fn(),
  };
  meshes.push(mesh);
  return mesh;
}

vi.mock("@babylonjs/core", () => {
  class Vector3 {}
  class Color3 {
    static White = () => new Color3();
    static Black = () => new Color3();
  }
  class StandardMaterial {}
  const Matrix = { FromArrayToRef: refresh };
  // the accessory mesh is built from vertex data
  class Mesh {
    constructor(name: string) {
      return fakeMesh(name, 432);
    }
  }
  // the hair cap: 64 triangles
  const VertexData = {
    CreateSphere: () => ({
      positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
      normals: [0, 0, 1, 0, 0, 1, 0, 0, 1],
      indices: Array.from({ length: 192 }, (_, i) => i % 3),
    }),
  };
  return {
    Mesh,
    VertexData,
    Vector3,
    Color3,
    Matrix,
    StandardMaterial,
    MeshBuilder: {
      CreateSphere: (name: string) =>
        fakeMesh(name, name === "settlerBody" ? 300 : 192),
      CreateCylinder: (name: string) => fakeMesh(name, 60),
      CreateLines: (name: string, options: { points: unknown[] }) =>
        Object.assign(fakeMesh(name, 0), { points: options.points }),
    },
  };
});

vi.mock("../../../src/view/3d/PartSelectPlugin", () => ({
  PART_KIND: "partKind",
  PART_WANTED: "partWanted",
  PartSelectPlugin: class {},
}));

import {
  DEFAULT_LAYER_MASK,
  MARKER_LAYER_MASK,
  createSettlerRenderer,
  type FigureSource,
} from "../../../src/view/3d/SettlerRenderer";
import type { CarrierTrip } from "../../../src/engine/orders";
import {
  PART_BICYCLE,
  PART_CARGO_BIKE,
  PART_CRATE,
} from "../../../src/view/3d/settlerAccessories";
import { hexDistance, hexToPixel } from "../../../src/engine/hexGeometry";
import { chooseFigures } from "../../../src/population/figureChoice";
import {
  CLOTHING_COLORS,
  SKIN_TONES,
  createRoster,
  syncRoster,
  type Resident,
} from "../../../src/population/residents";

const frame = {
  seconds: 0.1,
  render: () => {},
  activeView: null as unknown,
};
const pick = vi.fn();

function createScene(): Scene {
  return {
    pick,
    onBeforeRenderObservable: {
      add: (callback: () => void) => {
        frame.render = callback;
      },
    },
    getEngine: () => ({
      getDeltaTime: () => frame.seconds * 1000,
      get activeView() {
        return frame.activeView;
      },
    }),
  } as unknown as Scene;
}

beforeEach(async () => {
  // an apartment from another test would let settlers start across the river,
  // where no route leads to the west
  const { setBuilding } = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  setBuilding({ q: 5, r: 5 }, BuildingDefinition.Forest);
  // a frozen clock: the route budget never ends a frame early (a search on a
  // cold cache would otherwise take longer than 4 ms)
  vi.spyOn(performance, "now").mockReturnValue(0);
  meshes.length = 0;
  frame.seconds = 0.1;
  frame.activeView = null;
  pick.mockReset();
  refresh.mockReset();
});

function colorOf(buffer: Float32Array, index: number) {
  const [r, g, b] = [0, 1, 2].map((i) =>
    Math.round(buffer[index * 4 + i] * 255)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${r}${g}${b}`;
}

test("base meshes with thin instances draw all settlers", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  const [body, head] = meshes;
  // body, head, accessories (hair and bicycle) and the selection marker
  expect(meshes).toHaveLength(4);
  expect(renderer.getMeshCount()).toBe(3);
  expect(renderer.getTriangleCount()).toBe((300 + 192 + 192) / 3);
  for (const mesh of meshes.slice(0, 3)) {
    expect(mesh.isPickable).toBe(false);
    expect(mesh.alwaysSelectAsActiveMesh).toBe(true);
  }
  for (const mesh of meshes.slice(0, 2)) {
    expect(mesh.thinInstanceEnablePicking).toBe(true);
  }
  expect(meshes[2].thinInstanceEnablePicking).toBe(false);
  // the vertices know their part
  expect(meshes[2].setVerticesData).toHaveBeenCalledWith(
    "partKind",
    expect.any(Array),
    false,
    1,
  );
  for (const mesh of meshes) {
    expect(mesh.enabled).toBe(false); // nobody there yet
  }
  expect(meshes[3].isPickable).toBe(false);

  const residents = syncRoster(createRoster(3), 2);
  renderer.sync(residents);
  expect(renderer.getSettlers()).toHaveLength(2);
  for (const mesh of meshes.slice(0, 2)) {
    expect(mesh.enabled).toBe(true);
    expect(mesh.thinInstanceCount).toBe(2);
    expect(mesh.thinInstanceSetBuffer).toHaveBeenCalledTimes(2);
  }
  // clothing on the body, skin on the head, straight from the residents
  residents.forEach((resident, i) => {
    expect(colorOf(body.buffers.color, i)).toBe(resident.clothing);
    expect(colorOf(head.buffers.color, i)).toBe(resident.skin);
  });
  // translation of the first figure: on the ground, the head above the body
  const bodyMatrix = body.buffers.matrix;
  const headMatrix = head.buffers.matrix;
  expect(bodyMatrix[15]).toBe(1);
  expect(bodyMatrix[13]).toBeGreaterThan(0.1);
  expect(headMatrix[13]).toBeGreaterThan(bodyMatrix[13]);
  expect(headMatrix.every(Number.isFinite)).toBe(true);
});

test("the figures move every frame", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 2));
  const before = renderer.getSettlers();
  const updates = meshes[0].thinInstanceBufferUpdated.mock.calls.length;
  for (let i = 0; i < 20; i++) {
    frame.render();
  }
  const after = renderer.getSettlers();
  expect(after[0].x).not.toBe(before[0].x);
  expect(after.map((settler) => settler.id)).toEqual([1, 2]);
  expect(meshes[0].thinInstanceBufferUpdated.mock.calls.length).toBe(
    updates + 20,
  );
  expect(meshes[0].thinInstanceBufferUpdated).toHaveBeenCalledWith("matrix");
  // a long frame (hidden tab) is cut to a quarter of a second
  frame.seconds = 60;
  const x = after[0].x;
  const z = after[0].z;
  frame.render();
  const jumped = renderer.getSettlers()[0];
  expect(Math.hypot(jumped.x - x, jumped.z - z)).toBeLessThan(0.2);
});

test("advance simulates the seconds in capped steps, independent of frames", () => {
  const residents = syncRoster(createRoster(3), 2);
  const framed = createSettlerRenderer(createScene(), 1);
  framed.sync(residents);
  frame.seconds = 0.25;
  for (let i = 0; i < 6; i++) {
    frame.render();
  }
  const advanced = createSettlerRenderer(createScene(), 1);
  advanced.sync(residents);
  advanced.advance(1.5);
  expect(advanced.getSettlers()).toEqual(framed.getSettlers());
  advanced.advance(0); // nothing to simulate
  expect(advanced.getSettlers()).toEqual(framed.getSettlers());
});

test("a view's pass renders the figures without moving them again", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 2));
  const before = renderer.getSettlers();
  frame.activeView = {};
  for (let i = 0; i < 20; i++) {
    frame.render();
  }
  expect(renderer.getSettlers()).toEqual(before);
});

test("the pose of a resident is exposed, the marker has a layer of its own", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  expect(meshes[3].layerMask).toBe(MARKER_LAYER_MASK);
  expect(MARKER_LAYER_MASK & DEFAULT_LAYER_MASK).toBe(0);
  renderer.sync(syncRoster(createRoster(3), 2));
  for (let i = 0; i < 10; i++) {
    frame.render();
  }
  const [first] = renderer.getSettlers();
  const pose = renderer.getPose(first.id)!;
  expect(pose).toMatchObject({
    x: first.x,
    z: first.z,
    heading: first.heading,
    pausing: first.pausing,
  });
  expect(Number.isFinite(pose.bob)).toBe(true);
  expect(renderer.getPose(999)).toBeUndefined();
});

test("an unchanged roster changes nothing, a changed one keeps known figures", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  const roster = createRoster(3);
  renderer.sync(syncRoster(roster, 3));
  for (let i = 0; i < 10; i++) {
    frame.render();
  }
  const before = renderer.getSettlers();
  const setBuffer = meshes[0].thinInstanceSetBuffer.mock.calls.length;
  renderer.sync(syncRoster(roster, 3));
  expect(meshes[0].thinInstanceSetBuffer.mock.calls.length).toBe(setBuffer);

  // the newest leaves, the others keep their identity and place
  renderer.sync(syncRoster(roster, 2));
  expect(renderer.getSettlers()).toEqual(before.slice(0, 2));
  expect(meshes[0].thinInstanceCount).toBe(2);
  // newcomers
  renderer.sync(syncRoster(roster, 4));
  const regrown = renderer.getSettlers();
  expect(regrown.map((settler) => settler.id)).toEqual([1, 2, 4, 5]);
  expect(regrown.slice(0, 2)).toEqual(before.slice(0, 2));
});

test("colors stay the same through animation, shrinking, regrowth and rebuilds", () => {
  const roster = createRoster(11);
  const renderer = createSettlerRenderer(createScene(), 1);
  const expected = new Map<number, [string, string]>();
  const check = (r: typeof renderer, bodies: FakeMesh, heads: FakeMesh) =>
    r.getSettlers().forEach((settler, i) => {
      const colors = expected.get(settler.id)!;
      expect(colorOf(bodies.buffers.color, i)).toBe(colors[0]);
      expect(colorOf(heads.buffers.color, i)).toBe(colors[1]);
      expect(CLOTHING_COLORS).toContain(colors[0]);
      expect(SKIN_TONES).toContain(colors[1]);
    });
  const show = (count: number) => {
    const residents = syncRoster(roster, count);
    for (const { id, clothing, skin } of residents) {
      expected.set(id, expected.get(id) ?? [clothing, skin]);
    }
    renderer.sync(residents);
    return residents;
  };
  show(30); // more than the first buffer capacity: the buffers grow
  check(renderer, meshes[0], meshes[1]);
  frame.render();
  check(renderer, meshes[0], meshes[1]);
  show(5);
  frame.render();
  check(renderer, meshes[0], meshes[1]);
  const residents = show(40);
  expect(meshes[0].thinInstanceCount).toBe(40);
  check(renderer, meshes[0], meshes[1]);

  // a new renderer for the same residents draws the same colors
  const rebuilt = createSettlerRenderer(createScene(), 2);
  rebuilt.sync(residents);
  check(rebuilt, meshes[4], meshes[5]);
});

test("children are smaller and retirees wear a hair cap, and a birthday changes the same figure", async () => {
  const { birthTime } = await import("../../../src/engine/calendar");
  const renderer = createSettlerRenderer(createScene(), 1);
  const [body, head, hair, marker] = meshes;
  const [a, b, c, d] = syncRoster(createRoster(3), 4).map((resident, i) => ({
    ...resident,
    birthDate: birthTime(0, [8, 30, 70, 71][i], 0),
  }));
  renderer.sync([a, b, c, d], 0);
  expect(renderer.getSettlers().map(({ appearance }) => appearance)).toEqual([
    { scale: 0.65 },
    { scale: 1 },
    { scale: 1, hair: "white" }, // ID 3 is odd: the variant follows the ID
    { scale: 1, hair: "silver" },
  ]);
  const ids = renderer.getSettlers().map(({ id }) => id);
  const variants = [c, d].map(({ id }) => (id % 2 === 0 ? "silver" : "white"));
  expect(
    renderer
      .getSettlers()
      .slice(2)
      .map((s) => s.appearance.hair),
  ).toEqual(variants);
  // only the retirees have a hair cap, in the color of their variant
  expect(hair.enabled).toBe(true);
  expect(hair.thinInstanceCount).toBe(2);
  expect(hair.buffers.matrix.length).toBeGreaterThanOrEqual(32);
  expect(Array.from(hair.buffers.partWanted.slice(0, 2))).toEqual([0, 0]);
  const colors = { silver: "#b8b8b8", white: "#ececec" } as const;
  variants.forEach((variant, i) =>
    expect(colorOf(hair.buffers.color, i)).toBe(colors[variant]),
  );
  // the child is scaled uniformly, the adult is not
  expect(body.buffers.matrix[0]).toBeCloseTo(0.65 * Math.cos(0), 5);
  expect(body.buffers.matrix[5]).toBeCloseTo(0.65, 5);
  expect(body.buffers.matrix[16 + 5]).toBe(1);
  expect(head.buffers.matrix[5]).toBeCloseTo(0.65, 5);
  expect(hair.buffers.matrix[5]).toBe(1);
  const adultHeight =
    head.buffers.matrix[16 + 13] - body.buffers.matrix[16 + 13];
  const childHeight = head.buffers.matrix[13] - body.buffers.matrix[13];
  expect(childHeight).toBeCloseTo(adultHeight * 0.65, 5);

  // the marker above the child is lower than above an adult
  renderer.select(ids[0]);
  const childMarker = marker.position.y;
  renderer.select(ids[1]);
  expect(marker.position.y).toBeGreaterThan(childMarker);

  // the 18th birthday: same figure, full size, the route stays
  renderer.select(ids[0]);
  renderer.sync([{ ...a, birthDate: birthTime(0, 18, 0) }, b, c, d], 0);
  expect(renderer.getSettlers()[0].appearance).toEqual({ scale: 1 });
  expect(renderer.getSettlers().map(({ id }) => id)).toEqual(ids);
  expect(renderer.getMarker()).toEqual({ id: ids[0], visible: true });
  expect(body.buffers.matrix[5]).toBe(1);

  // the 65th birthday of the adult adds a cap, nobody else loses theirs
  renderer.sync([a, { ...b, birthDate: birthTime(0, 65, 0) }, c, d], 0);
  expect(hair.thinInstanceCount).toBe(3);

  // without retirees there is no cap
  renderer.sync([a, b], 0);
  renderer.sync([a, b], 0);
  expect(hair.thinInstanceCount).toBe(0);
  expect(hair.enabled).toBe(false);
  const updates = hair.thinInstanceBufferUpdated.mock.calls.length;
  frame.render();
  expect(hair.thinInstanceBufferUpdated).toHaveBeenCalledTimes(updates);
});

test("without residents nothing is drawn", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  const roster = createRoster(3);
  renderer.sync(syncRoster(roster, 3));
  renderer.sync(syncRoster(roster, 0));
  expect(renderer.getSettlers()).toEqual([]);
  expect(meshes.map((mesh) => mesh.enabled)).toEqual([
    false,
    false,
    false,
    false,
  ]);
  const updates = meshes[0].thinInstanceBufferUpdated.mock.calls.length;
  frame.render();
  renderer.boardChanged();
  expect(meshes[0].thinInstanceBufferUpdated).toHaveBeenCalledTimes(updates);
});

test("population, roster and figures agree through growth, shrinkage and regrowth", async () => {
  const board = await import("../../../src/engine/board");
  const game = await import("../../../src/game/game");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  const { isWalkable, getUsableTiles } = await import(
    "../../../src/view/walking/walkability"
  );
  board.setBuilding({ q: 5, r: 5 }, BuildingDefinition.AppartmentBuilding);
  // a supermarket keeps the food stock between the weeks
  board.setBuilding({ q: -5, r: 5 }, BuildingDefinition.Supermarket);
  const renderer = createSettlerRenderer(createScene(), 1);

  const everSeen = new Set<number>();
  const removed = new Set<number>();
  let previous = [...game.getResidents()];
  const week = () => {
    const state = game.calculateWeek();
    const residents = [...game.getResidents()];
    renderer.sync(residents);
    const ids = residents.map((resident) => resident.id);
    expect(residents).toHaveLength(state.population);
    expect(renderer.getSettlers().map((settler) => settler.id)).toEqual(ids);
    // survivors keep identity and colors, the newest leave first
    const common = Math.min(previous.length, residents.length);
    expect(residents.slice(0, common)).toEqual(previous.slice(0, common));
    for (const { id } of previous.slice(common)) {
      removed.add(id);
    }
    for (const id of ids) {
      expect(removed.has(id)).toBe(false); // IDs are never reused
      everSeen.add(id);
    }
    // newcomers stand on walkable tiles of the settlement area
    for (const { tile } of renderer.getSettlers()) {
      expect(isWalkable(tile)).toBe(true);
      expect(getUsableTiles().some((t) => hexDistance(t, tile) === 0)).toBe(
        true,
      );
    }
    previous = residents;
    return state.population;
  };

  expect(game.getState().population).toBe(2);
  renderer.sync([...game.getResidents()]);
  expect(renderer.getSettlers()).toHaveLength(2);

  game.grantResources({ food: 100 });
  const grown = [week(), week(), week(), week()];
  expect(grown).toEqual([3, 4, 5, 6]);

  game.grantResources({ food: -10000 }); // famine
  expect(week()).toBe(1);
  expect(renderer.getSettlers()).toHaveLength(1);
  expect(removed.size).toBe(5);

  game.grantResources({ food: 10000 });
  expect(week()).toBe(1); // the famine week still weighs on satisfaction
  expect(week()).toBe(2);
  expect(week()).toBe(3);
  expect(renderer.getSettlers().map((settler) => settler.id)).toEqual([
    1, 7, 8,
  ]);
  expect(everSeen.size).toBe(8);
});

test("picking resolves the thin instance to the resident ID", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  const [body, head] = meshes;
  pick.mockReturnValue({ hit: true, thinInstanceIndex: 0 });
  expect(renderer.pick(5, 6)).toBeUndefined(); // nobody there
  expect(pick).not.toHaveBeenCalled();

  renderer.sync(syncRoster(createRoster(3), 2));
  pick.mockReturnValue({ hit: true, thinInstanceIndex: 1 });
  expect(renderer.pick(5, 6)).toBe(2);
  expect(pick).toHaveBeenCalledWith(5, 6, expect.any(Function));
  expect(body.thinInstanceRefreshBoundingInfo).toHaveBeenCalledWith(false);
  // the pick matrices follow the figures (2 settlers, 2 parts)
  expect(refresh).toHaveBeenCalledTimes(4);
  expect(refresh).toHaveBeenCalledWith(body.buffers.matrix, 16, cache[1]);
  const predicate = pick.mock.calls[0][2];
  expect(predicate(body)).toBe(true);
  expect(predicate(head)).toBe(true);
  expect(predicate(meshes[2])).toBe(false); // hair caps and bicycles are not picked

  pick.mockReturnValue({ hit: true, thinInstanceIndex: -1 });
  expect(renderer.pick(5, 6)).toBeUndefined();
  pick.mockReturnValue({ hit: false, thinInstanceIndex: -1 });
  expect(renderer.pick(5, 6)).toBeUndefined();
  pick.mockReturnValue(null);
  expect(renderer.pick(5, 6)).toBeUndefined();
});

test("the marker follows the selected settler and goes with the resident", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  const marker = meshes[3];
  const roster = createRoster(3);
  renderer.sync(syncRoster(roster, 3));
  expect(renderer.getMarker()).toEqual({ id: undefined, visible: false });

  renderer.select(2);
  expect(renderer.getMarker()).toEqual({ id: 2, visible: true });
  for (let i = 0; i < 5; i++) {
    frame.render();
    const settler = renderer.getSettlers()[1];
    expect(marker.position.x).toBe(settler.x);
    expect(marker.position.z).toBe(settler.z);
    expect(marker.position.y).toBeGreaterThan(0.3);
  }

  // other residents leaving and the figures reordering keep the link
  renderer.sync(syncRoster(roster, 2).slice(1));
  frame.render();
  expect(marker.position.x).toBe(renderer.getSettlers()[0].x);

  // the selected resident leaves
  renderer.sync(syncRoster(roster, 1));
  expect(renderer.getMarker()).toEqual({ id: 2, visible: false });
  renderer.select(undefined);
  expect(renderer.getMarker()).toEqual({ id: undefined, visible: false });
});

test("the activity of a settler without a task: Walking or a flavor activity, unknown for strangers", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 2));
  expect(renderer.getActivity(99)).toBeUndefined();
  const seen = new Set<string | undefined>();
  for (let i = 0; i < 1000; i++) {
    frame.render();
    seen.add(renderer.getActivity(1));
    seen.add(renderer.getActivity(2));
  }
  expect(seen.has("Walking")).toBe(true);
  expect(seen.has("Gardening") || seen.has("Observing a butterfly")).toBe(true);
  expect(seen.has("Working")).toBe(false);
});

const WORKPLACE = { q: -8, r: 2 }; // forest, far west of the camp (the river is east)
const slot = (workers: number, tile = WORKPLACE) => ({
  key: `${tile.q},${tile.r}`,
  tiles: [tile],
  workers,
});

function runFrames(count: number) {
  for (let i = 0; i < count; i++) {
    frame.render();
  }
}

test("only the given residents get a task, the others stay without a job", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 3));
  renderer.assignWork([slot(3)], [2, 3]);
  expect(renderer.getOccupation(1)).toBe("No current job");
  expect(renderer.getOccupation(2)).toBe("Forestry worker");
  expect(renderer.getOccupation(3)).toBe("Forestry worker");
  // a retired worker loses the task, the place goes to the remaining adult
  renderer.assignWork([slot(3)], [3]);
  expect(renderer.getOccupation(2)).toBe("No current job");
  expect(renderer.getOccupation(3)).toBe("Forestry worker");
});

test("a roaming settler can be sent hiking, one with a task cannot", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(2), 2));
  renderer.assignWork([slot(1)], [2]);
  expect(renderer.startHike(99)).toBe(false);
  expect(renderer.startHike(2)).toBe(false);
  expect(renderer.startHike(1)).toBe(true);
  expect(renderer.getActivity(1)).toBe("Hiking");
  runFrames(3);
  expect(renderer.getActivity(1)).toBe("Hiking");
});

test("settlers take the staffed places, walk there, work and go free again", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 3));
  renderer.select(1);
  renderer.assignWork([slot(2)]);
  expect(renderer.getActivity(1)).toBe("Walking to forest"); // route still searched
  expect(renderer.getOccupation(1)).toBe("Forestry worker");
  expect(renderer.getOccupation(3)).toBe("No current job");
  expect(renderer.getOccupation(99)).toBeUndefined();
  expect(renderer.getActivity(3)).not.toBe("Working");
  frame.render();
  expect(renderer.getRoute().visible).toBe(true);
  const route = renderer.getRoute().tiles;
  expect(route.length).toBeGreaterThan(1);
  expect(route.at(-1)).toEqual(WORKPLACE);
  const line = meshes.find((mesh) => mesh.name === "settlerRoute")!;
  expect(line.points).toHaveLength(route.length);
  expect(line.isPickable).toBe(false);

  // a new week with the same places changes nothing: the walk goes on
  renderer.assignWork([slot(2)]);
  expect(renderer.getActivity(1)).toBe("Walking to forest");
  runFrames(3);
  expect(renderer.getRoute().tiles.at(-1)).toEqual(WORKPLACE);

  runFrames(1500);
  expect(renderer.getActivity(1)).toBe("Working in the forest");
  expect(renderer.getActivity(2)).toBe("Working in the forest");
  expect(renderer.getActivity(3)).not.toBe("Working in the forest");
  expect(renderer.getSettlers()[0].tile).toEqual(WORKPLACE);
  // arrived: the line is gone
  expect(renderer.getRoute()).toEqual({ visible: false, tiles: [] });
  expect(line.dispose).toHaveBeenCalled();

  // fewer places: the one that loses its place goes free
  renderer.assignWork([slot(1)]);
  expect(renderer.getActivity(1)).toBe("Working in the forest");
  expect(renderer.getActivity(2)).not.toBe("Working in the forest");
  renderer.assignWork([]);
  expect(renderer.getActivity(1)).not.toBe("Working in the forest");
  expect(renderer.getOccupation(1)).toBe("No current job");
  runFrames(5);
  expect(renderer.getSettlers()[0].walking).toBe(true);

  // deselecting and unknown selections have no line
  renderer.select(undefined);
  expect(renderer.getRoute()).toEqual({ visible: false, tiles: [] });
  renderer.select(99);
  expect(renderer.getRoute().visible).toBe(false);
});

test("the workplaces of the rules decide who works where", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  const mill = { q: -12, r: 5 };
  board.placeBuilding(mill, BuildingDefinition.Sawmill);
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 3));
  // resident 2 works at the mill, 3 at a place that is gone, 1 has none
  renderer.assignWork(
    [slot(2, mill)],
    undefined,
    undefined,
    undefined,
    new Map([
      [2, `${mill.q},${mill.r}`],
      [3, "gone"],
    ]),
  );
  expect(renderer.getOccupation(2)).toBe("Sawmill worker");
  expect(renderer.getOccupation(1)).toBe("No current job");
  expect(renderer.getOccupation(3)).toBe("No current job");
  await restoreForest([mill]);
});

test("occupations agree with the tasks of the work slots and follow site completion", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  const { assignTasks } = await import("../../../src/engine/tasks");
  const site = { q: -11, r: 3 };
  const mill = { q: -12, r: 5 };
  board.placeBuilding(site, BuildingDefinition.OrganicHomestead, 2, 0);
  board.placeBuilding(mill, BuildingDefinition.Sawmill);
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 5));
  const slots = [slot(2, site), slot(1, mill), slot(1)];
  renderer.assignWork(slots);
  const tasks = assignTasks(new Map(), [1, 2, 3, 4, 5], slots);
  const names: Record<string, string> = {
    [`${site.q},${site.r}`]: "Builder",
    [`${mill.q},${mill.r}`]: "Sawmill worker",
    [`${WORKPLACE.q},${WORKPLACE.r}`]: "Forestry worker",
  };
  for (const id of [1, 2, 3, 4, 5]) {
    const task = tasks.get(id);
    expect(renderer.getOccupation(id)).toBe(
      task === undefined ? "No current job" : names[task],
    );
  }
  expect(renderer.getOccupation(5)).toBe("No current job");

  // the site is finished: its builders take the next task or have none
  board.completeSites();
  renderer.assignWork([slot(2, mill), slot(1)]);
  expect(renderer.getOccupation(1)).toBe("Sawmill worker"); // the next task
  expect(renderer.getOccupation(2)).toBe("No current job");
  expect(renderer.getOccupation(3)).toBe("Sawmill worker");
  expect(renderer.getOccupation(4)).toBe("Forestry worker");
  await restoreForest([site, mill]);
});

test("children with a school place walk to the school, teachers work there", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  const school = { q: -11, r: 3 };
  board.placeBuilding(school, BuildingDefinition.School);
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 3));
  const key = `${school.q},${school.r}`;
  const slots = [slot(1, school)];
  // resident 1 is a pupil (not a worker), 2 teaches, 3 has no place
  renderer.assignWork(slots, [2, 3], undefined, new Map([[1, key]]));
  expect(renderer.getOccupation(1)).toBe("Pupil");
  expect(renderer.getActivity(1)).toBe("Walking to school");
  expect(renderer.getOccupation(2)).toBe("Teacher");
  expect(renderer.getActivity(2)).toBe("Walking to school");
  expect(renderer.getOccupation(3)).toBe("No current job");
  // the next week with the same place keeps the walk going
  renderer.assignWork(slots, [2, 3], undefined, new Map([[1, key]]));
  runFrames(1500);
  expect(renderer.getActivity(1)).toBe("Attending school");
  expect(renderer.getActivity(2)).toBe("Teaching");
  // the place is gone: the child roams again
  renderer.assignWork(slots, [2, 3]);
  expect(renderer.getOccupation(1)).toBe("No current job");
  expect(renderer.getActivity(1)).not.toBe("Attending school");
  await restoreForest([school]);
});

test("movement leaves production, construction and the weekly results unchanged", async () => {
  const game = await import("../../../src/game/game");
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync([...game.getResidents()]);
  const before = game.getState();
  const slots = game.getWorkSlots();
  renderer.assignWork([slot(2), ...slots]);
  runFrames(600);
  expect(game.getState()).toEqual(before);
  expect(game.getWorkSlots()).toEqual(slots);
});

// a clock that runs 1 ms per reading: the 4 ms budget plans four routes
const PER_FRAME = 4;
const tickingClock = () => {
  let time = 0;
  return () => time++;
};

test("route searches are spread across the frames", () => {
  const renderer = createSettlerRenderer(createScene(), 1, tickingClock());
  renderer.sync(syncRoster(createRoster(3), 20));
  renderer.assignWork([slot(20)]);
  frame.render();
  const walking = () =>
    renderer.getSettlers().filter((settler) => settler.walking).length;
  expect(walking()).toBe(PER_FRAME);
  frame.render();
  expect(walking()).toBe(2 * PER_FRAME);
  runFrames(2);
  runFrames(3);
  expect(walking()).toBe(20);
  // a task that is gone before its route was searched needs no search
  renderer.assignWork([]);
  renderer.assignWork([slot(20)]);
  renderer.assignWork([]);
  frame.render();
  expect(renderer.getActivity(1)).not.toBe("Working");
  // leaving residents leave the queue
  renderer.assignWork([]);
  renderer.assignWork([slot(20)]);
  renderer.sync(syncRoster(createRoster(3), 1));
  frame.render();
  expect(renderer.getSettlers()).toHaveLength(1);
});

test("random walks are planned through the shared queue, a few per frame", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  const renderer = createSettlerRenderer(createScene(), 1, tickingClock());
  renderer.sync(syncRoster(createRoster(3), 20));
  const walking = () =>
    renderer.getSettlers().filter((settler) => settler.walking).length;
  expect(walking()).toBe(0);
  frame.render();
  expect(walking()).toBe(PER_FRAME);
  frame.render();
  expect(walking()).toBe(2 * PER_FRAME);
  runFrames(3);
  expect(walking()).toBe(20);

  // they keep walking from destination to destination and rest in between
  const seen = new Set<string>();
  for (let i = 0; i < 600; i++) {
    frame.render();
    for (const id of [1, 2, 3, 4, 5]) {
      seen.add(renderer.getActivity(id)!);
    }
  }
  expect(seen).toContain("Walking");
  expect(seen.has("Gardening") || seen.has("Observing a butterfly")).toBe(true);

  // everything around the camp is built over: nobody can go anywhere and all
  // wait for the next board change
  const tiles: { q: number; r: number }[] = [];
  for (let q = -3; q <= 3; q++) {
    for (let r = -3; r <= 3; r++) {
      if (
        Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= 3 &&
        (q !== 0 || r !== 0)
      ) {
        tiles.push({ q, r });
        board.setBuilding({ q, r }, BuildingDefinition.River);
      }
    }
  }
  const walled = () =>
    renderer
      .getSettlers()
      .filter(({ tile }) =>
        tiles.some(
          (t) =>
            t.q === tile.q &&
            t.r === tile.r &&
            Math.max(Math.abs(t.q), Math.abs(t.r), Math.abs(t.q + t.r)) <= 2,
        ),
      );
  renderer.boardChanged();
  runFrames(5);
  expect(walled().length).toBeGreaterThan(0);
  expect(walled().every(({ walking }) => !walking)).toBe(true);
  renderer.boardChanged();
  runFrames(5);
  expect(walled().every(({ walking }) => !walking)).toBe(true);
  await restoreForest(tiles);
  renderer.boardChanged();
  runFrames(5);
  expect(walking()).toBeGreaterThan(0);
});

test("a blocked route is searched again, none at all makes the settler wait", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 1));
  renderer.select(1);
  renderer.assignWork([slot(1)]);
  runFrames(2);
  const first = renderer.getRoute().tiles;
  const middle = first[Math.floor(first.length / 2)];
  expect(hexDistance(middle, WORKPLACE)).toBeGreaterThan(2);
  // water around the middle of the route: its edges there are blocked
  const blocked = [
    middle,
    ...DIRECTIONS.map(({ q, r }) => ({ q: middle.q + q, r: middle.r + r })),
  ];
  for (const tile of blocked) {
    board.setBuilding(tile, BuildingDefinition.River);
  }
  renderer.boardChanged();
  runFrames(1);
  const second = renderer.getRoute().tiles;
  expect(second).not.toEqual(first);
  expect(second.at(-1)).toEqual(WORKPLACE);

  // the workplace is walled in: the settler waits where it is
  const around = [
    { q: -7, r: 2 },
    { q: -7, r: 1 },
    { q: -8, r: 1 },
    { q: -9, r: 2 },
    { q: -9, r: 3 },
    { q: -8, r: 3 },
  ];
  for (const tile of around) {
    board.setBuilding(tile, BuildingDefinition.River);
  }
  renderer.boardChanged();
  runFrames(1);
  expect(renderer.getActivity(1)).toBe("Idle");
  expect(renderer.getSettlers()[0].walking).toBe(false);
  renderer.boardChanged(); // still nothing
  runFrames(1);
  expect(renderer.getActivity(1)).toBe("Idle");
  // a gap opens again
  board.setBuilding(around[3], BuildingDefinition.Forest);
  renderer.boardChanged();
  runFrames(1);
  expect(renderer.getActivity(1)).toBe("Walking to forest");
  expect(renderer.getRoute().tiles.at(-1)).toEqual(WORKPLACE);

  for (const tile of [...blocked, ...around]) {
    board.setBuilding(tile, BuildingDefinition.Forest);
  }
});

test("the completed edges of the walks are reported to the listener", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 1));
  renderer.assignWork([slot(1)]);
  const reported: string[] = [];
  renderer.setEdgeListener((edges) => reported.push(...edges));
  runFrames(600);
  expect(reported.length).toBeGreaterThan(0);
  expect(reported.every((key) => /^-?\d+,-?\d+\|-?\d+,-?\d+$/.test(key))).toBe(
    true,
  );
  // without a listener the edges are dropped
  renderer.setEdgeListener(undefined);
  const count = reported.length;
  renderer.assignWork([]);
  runFrames(600);
  expect(reported).toHaveLength(count);
});

test("a changed board moves the affected figures to other ways", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 20));
  // everything around the camp becomes a storage
  for (let q = -3; q <= 3; q++) {
    for (let r = -3; r <= 3; r++) {
      if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= 3) {
        board.setBuilding({ q, r }, BuildingDefinition.WoodStorage);
      }
    }
  }
  renderer.boardChanged();
  expect(renderer.getSettlers().every((settler) => !settler.walking)).toBe(
    true,
  );
  expect(meshes[0].thinInstanceBufferUpdated).toHaveBeenCalled();
});

const GARDEN = { q: -5, r: 2 }; // forest west of the camp, like the workplace
const DIRECTIONS = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];
const TO_GARDEN = "Walking to the community garden";
const TENDING = "Tending the community garden";

// n residents who all garden (the hobby is drawn per resident otherwise)
function gardeners(n: number) {
  return syncRoster(createRoster(3), n).map((resident) => ({
    ...resident,
    hobby: "Gardening" as const,
  }));
}

// the leisure rules assign the residents to the garden
function assigned(...ids: number[]) {
  return new Map(ids.map((id) => [id, GARDEN]));
}

async function placeGarden(center = GARDEN, remainingWork = 0) {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  board.placeBuilding(
    center,
    BuildingDefinition.CommunityGarden,
    remainingWork,
  );
}

async function restoreForest(tiles: { q: number; r: number }[]) {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  for (const tile of tiles) {
    board.setBuilding(tile, BuildingDefinition.Forest);
  }
}

function runUntil(done: () => boolean, limit = 1000) {
  for (let i = 0; i < limit && !done(); i++) {
    frame.render();
  }
}

test("a gardener walks to the garden, tends a bed for 20 s and rests for 30 s", async () => {
  await placeGarden();
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(gardeners(1));
  renderer.select(1);
  const tick = () => renderer.assignWork([], undefined, assigned(1));
  tick();
  // the route goes through the shared queue: it is searched in the next frame
  expect(renderer.getActivity(1)).toBe(TO_GARDEN);
  expect(renderer.getRoute().tiles).toEqual([]);
  frame.render();
  expect(renderer.getRoute().tiles.at(-1)).toEqual(GARDEN);

  // the weekly tick keeps the walk going
  tick();
  runFrames(2);
  expect(renderer.getActivity(1)).toBe(TO_GARDEN);
  expect(renderer.getRoute().tiles.at(-1)).toEqual(GARDEN);

  runUntil(() => renderer.getActivity(1) === TENDING);
  expect(renderer.getActivity(1)).toBe(TENDING);
  runFrames(5);
  const [settler] = renderer.getSettlers();
  expect(settler.x).toBeCloseTo(
    Math.sqrt(3) * GARDEN.q + (Math.sqrt(3) / 2) * GARDEN.r - 0.2,
  );
  expect(settler.z).toBeCloseTo(1.5 * GARDEN.r);
  expect(Math.cos(settler.heading)).toBeCloseTo(-1); // faces the bed
  expect(settler.walking).toBe(false);

  // a new week does not restart the visit
  tick();
  runFrames(180);
  expect(renderer.getActivity(1)).toBe(TENDING);
  runFrames(30);
  expect(renderer.getActivity(1)).not.toBe(TENDING);
  expect(renderer.getActivity(1)).not.toBe(TO_GARDEN);

  // the cooldown: not before 30 s
  tick();
  expect(renderer.getActivity(1)).not.toBe(TO_GARDEN);
  runFrames(250);
  tick();
  expect(renderer.getActivity(1)).not.toBe(TO_GARDEN);
  runFrames(60);
  tick();
  expect(renderer.getActivity(1)).toBe(TO_GARDEN);
  await restoreForest([GARDEN]);
});

test("a visit ends when the assignment disappears or moves to a site without a free spot", async () => {
  await placeGarden();
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(gardeners(1));
  renderer.assignWork([], undefined, assigned(1));
  expect(renderer.getActivity(1)).toBe(TO_GARDEN);
  // the rules assign a site without visitor spots (a playground)
  renderer.assignWork([], undefined, new Map([[1, { q: -9, r: -9 }]]));
  expect(renderer.getActivity(1)).not.toBe(TO_GARDEN);
  renderer.assignWork([], undefined, assigned(1));
  expect(renderer.getActivity(1)).toBe(TO_GARDEN);
  renderer.assignWork([]);
  expect(renderer.getActivity(1)).not.toBe(TO_GARDEN);
  await restoreForest([GARDEN]);
});

test("a garden takes two visitors, a task, leaving and demolition free spots", async () => {
  await placeGarden();
  const renderer = createSettlerRenderer(createScene(), 1);
  const residents = gardeners(3);
  renderer.sync(residents);
  const all = assigned(1, 2, 3);
  renderer.assignWork([], undefined, all);
  const visitors = () =>
    [1, 2, 3].filter((id) => renderer.getActivity(id) === TO_GARDEN);
  expect(visitors()).toEqual([1, 2]);
  runFrames(3);

  // work wins: the settler leaves, the third gardener takes the spot
  renderer.assignWork([slot(1)], undefined, all);
  expect(renderer.getActivity(1)).toBe("Walking to forest");
  expect(visitors()).toEqual([2, 3]);

  // a resident who leaves frees the spot at the next tick
  renderer.assignWork([], undefined, all);
  renderer.sync(residents.filter(({ id }) => id !== 2));
  renderer.assignWork([], undefined, all);
  expect(visitors()).toEqual([1, 3]);

  // demolition frees the spots at once
  await restoreForest([GARDEN]);
  renderer.boardChanged();
  expect(visitors()).toEqual([]);
  renderer.assignWork([], undefined, all);
  expect(visitors()).toEqual([]);
});

test("residents visit an arcade by the draw of their age band, at most four, and a decline waits for the cooldown", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  const { birthTime } = await import("../../../src/engine/calendar");
  const { getVisitDraw, getVisitChance } = await import(
    "../../../src/view/walking/visits"
  );
  board.placeBuilding(GARDEN, BuildingDefinition.RetroArcade, 0);
  const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const withAge = (age: number) =>
    gardeners(ids.length).map((resident) => ({
      ...resident,
      birthDate: birthTime(0, age, 0),
    }));
  const all = new Map(ids.map((id) => [id, GARDEN]));
  const visitors = (renderer: ReturnType<typeof createSettlerRenderer>) =>
    ids.filter((id) => renderer.getActivity(id) === "Going to the arcade");
  const wanted = (chance: number, decision: number) =>
    ids.filter((id) => getVisitDraw(id, decision) < chance).slice(0, 4);

  // 20 years: 25 %
  const young = createSettlerRenderer(createScene(), 1);
  young.sync(withAge(20));
  young.assignWork([], undefined, all);
  expect(wanted(0.25, 1).length).toBeGreaterThan(0);
  expect(visitors(young)).toEqual(wanted(0.25, 1));

  // a child never goes; the same draws, no visit
  const child = createSettlerRenderer(createScene(), 1);
  child.sync(withAge(8));
  child.assignWork([], undefined, all);
  expect(visitors(child)).toEqual([]);

  // a retiree can still go (1 %): only a draw below that
  const old = createSettlerRenderer(createScene(), 1);
  old.sync(withAge(70));
  old.assignWork([], undefined, all);
  expect(visitors(old)).toEqual(wanted(0.01, 1));

  // a birthday that crosses a band changes the chance (25 -> 12 %)
  expect(getVisitChance("RetroArcade", 24)).toBe(0.25);
  expect(getVisitChance("RetroArcade", 25)).toBe(0.12);
  const birthday = createSettlerRenderer(createScene(), 1);
  birthday.sync(withAge(24));
  birthday.sync(withAge(25), 0);
  birthday.assignWork([], undefined, all);
  expect(visitors(birthday)).toEqual(wanted(0.12, 1));

  // a decline starts the cooldown: nobody is asked again at once
  const declined = ids.filter((id) => !wanted(0.25, 1).includes(id));
  young.assignWork([], undefined, all);
  expect(visitors(young).filter((id) => declined.includes(id))).toEqual([]);
  await restoreForest([GARDEN]);
});

test("guests walk to a theater and watch a play", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  board.placeBuilding(GARDEN, BuildingDefinition.Theater, 0);
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(
    gardeners(2).map((resident) => ({
      ...resident,
      hobby: "Theater" as const,
    })),
  );
  renderer.assignWork([], undefined, assigned(1, 2));
  expect(renderer.getActivity(1)).toBe("Going to the theater");
  runUntil(() => renderer.getActivity(1) === "Watching a play", 3000);
  expect(renderer.getActivity(1)).toBe("Watching a play");
});

test("guests walk to a stage or a concert hall and listen to a concert", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  for (const [definition, hobby] of [
    [BuildingDefinition.OpenAirStage, "Rock music"],
    [BuildingDefinition.ConcertHall, "Classical music"],
  ] as const) {
    board.placeBuilding(GARDEN, definition, 0);
    const renderer = createSettlerRenderer(createScene(), 1);
    renderer.sync(gardeners(2).map((resident) => ({ ...resident, hobby })));
    renderer.assignWork([], undefined, assigned(1, 2));
    expect(renderer.getActivity(1)).toBe("Going to a concert");
    runUntil(() => renderer.getActivity(1) === "Listening to a concert", 3000);
    expect(renderer.getActivity(1)).toBe("Listening to a concert");
    // the stage covers seven tiles
    await restoreForest([
      GARDEN,
      ...[
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, -1],
        [-1, 1],
      ].map(([q, r]) => ({ q: GARDEN.q + q, r: GARDEN.r + r })),
    ]);
  }
});

test("guests walk to a club and dance", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  board.placeBuilding(GARDEN, BuildingDefinition.Club, 0);
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(
    gardeners(2).map((resident) => ({ ...resident, hobby: "Dancing" })),
  );
  renderer.assignWork([], undefined, assigned(1, 2));
  expect(renderer.getActivity(1)).toBe("Going to the club");
  runUntil(() => renderer.getActivity(1) === "Dancing at the club", 3000);
  expect(renderer.getActivity(1)).toBe("Dancing at the club");
  await restoreForest([GARDEN]);
});

// the stadium covers 19 tiles around the garden tile
function stadiumTiles() {
  const tiles = [];
  for (let dq = -2; dq <= 2; dq++) {
    for (let dr = -2; dr <= 2; dr++) {
      if (Math.abs(dq + dr) <= 2) {
        tiles.push({ q: GARDEN.q + dq, r: GARDEN.r + dr });
      }
    }
  }
  return tiles;
}

test("guests walk to a stadium and watch a match or listen to a concert", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  for (const [hobby, activity, week] of [
    ["Sports", "Watching a match", 0],
    ["Rock music", "Listening to a concert", 4],
  ] as const) {
    board.placeBuilding(GARDEN, BuildingDefinition.Stadium, 0);
    const renderer = createSettlerRenderer(createScene(), 1);
    renderer.sync(
      gardeners(2).map((resident) => ({ ...resident, hobby })),
      week,
    );
    renderer.assignWork([], undefined, assigned(1, 2));
    expect(renderer.getActivity(1)).toBe("Going to the stadium");
    runUntil(() => renderer.getActivity(1) === activity, 4000);
    expect(renderer.getActivity(1)).toBe(activity);
    await restoreForest(stadiumTiles());
  }
});

test("the staff of a stadium work as athletes in match weeks and as musicians in concert weeks", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  board.placeBuilding(GARDEN, BuildingDefinition.Stadium, 0);
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(gardeners(2), 0);
  renderer.assignWork([slot(1, GARDEN)]);
  const worker = [1, 2].find((id) => renderer.getOccupation(id) === "Athlete");
  expect(worker).toBeDefined();
  renderer.sync(gardeners(2), 4);
  expect(renderer.getOccupation(worker!)).toBe("Musician");
  await restoreForest(stadiumTiles());
});

test("an arrived stadium worker stands on their spot, and on the spot of the new event after a block change", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  const { HEX_SIZE } = await import("../../../src/engine/hexGeometry");
  const { getWorkSpots } = await import("../../../src/view/walking/workSpots");
  const { tileX, tileZ } = await import("../../../src/view/walking/walkers");
  board.placeBuilding(GARDEN, BuildingDefinition.Stadium, 0);
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(gardeners(2), 0);
  renderer.assignWork([
    { ...slot(2, GARDEN), tiles: stadiumTiles() }, // the route ends at the footprint
  ]);
  // workers get the spots in the order of the resident IDs
  const standsOn = (week: number) => {
    const spot = getWorkSpots("Stadium", week)![1];
    const pose = renderer.getPose(2)!;
    return (
      Math.abs(pose.x - (tileX(GARDEN) + spot.x * HEX_SIZE)) < 1e-9 &&
      Math.abs(pose.z - (tileZ(GARDEN) + spot.z * HEX_SIZE)) < 1e-9 &&
      // the heading may differ by whole turns
      Math.abs(Math.sin(pose.heading - spot.heading)) < 1e-9 &&
      Math.cos(pose.heading - spot.heading) > 0
    );
  };
  runUntil(() => standsOn(0), 5000);
  expect(standsOn(0)).toBe(true);
  expect(renderer.getOccupation(2)).toBe("Athlete");
  renderer.sync(gardeners(2), 4);
  runUntil(() => standsOn(4), 5000);
  expect(standsOn(4)).toBe(true);
  expect(renderer.getOccupation(2)).toBe("Musician");
  await restoreForest(stadiumTiles());
});

test("guests walk to a cinema and watch a film", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  board.placeBuilding(GARDEN, BuildingDefinition.Cinema, 0);
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(
    gardeners(2).map((resident) => ({
      ...resident,
      hobby: "Cinema" as const,
    })),
  );
  renderer.assignWork([], undefined, assigned(1, 2));
  expect(renderer.getActivity(1)).toBe("Going to the cinema");
  runUntil(() => renderer.getActivity(1) === "Watching a film", 3000);
  expect(renderer.getActivity(1)).toBe("Watching a film");
});

test("learners walk to a music school and practice an instrument", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  board.placeBuilding(GARDEN, BuildingDefinition.MusicSchool, 0);
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(
    gardeners(2).map((resident) => ({
      ...resident,
      hobby: "Making music" as const,
    })),
  );
  renderer.assignWork([], undefined, assigned(1, 2));
  expect(renderer.getActivity(1)).toBe("Going to the music school");
  runUntil(() => renderer.getActivity(1) === "Practicing an instrument", 3000);
  expect(renderer.getActivity(1)).toBe("Practicing an instrument");
});

test("players walk to a sports field, take the first spots and move on the pitch", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  const { hexToPixel, pixelToHex } = await import(
    "../../../src/engine/hexGeometry"
  );
  board.placeBuilding(GARDEN, BuildingDefinition.SportsField, 0);
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(
    gardeners(2).map((resident) => ({ ...resident, hobby: "Sports" as const })),
  );
  renderer.assignWork([], undefined, assigned(1, 2));
  expect(renderer.getActivity(1)).toBe("Going to the sports field");
  expect(renderer.getActivity(2)).toBe("Going to the sports field");
  runUntil(() => renderer.getActivity(1) === "Playing sports", 3000);
  expect(renderer.getActivity(1)).toBe("Playing sports");

  // the player moves between points, all of them on the center tile
  const center = hexToPixel(GARDEN.q, GARDEN.r);
  const seen = new Set<string>();
  for (let i = 0; i < 150; i++) {
    frame.render();
    const settler = renderer.getSettlers().find(({ id }) => id === 1)!;
    expect(renderer.getActivity(1)).toBe("Playing sports");
    expect(pixelToHex({ x: settler.x, z: settler.z })).toEqual(GARDEN);
    seen.add(`${(settler.x - center.x).toFixed(1)},${settler.z.toFixed(1)}`);
  }
  expect(seen.size).toBeGreaterThan(2);
  await restoreForest([GARDEN]);
});

test("construction sites are not visited", async () => {
  await placeGarden(GARDEN, 12);
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(gardeners(1));
  renderer.assignWork([], undefined, assigned(1));
  expect(renderer.getActivity(1)).not.toBe(TO_GARDEN);
  await restoreForest([GARDEN]);
});

test("an unreachable garden frees the spot at once", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  await placeGarden();
  const around = DIRECTIONS.map(({ q, r }) => ({
    q: GARDEN.q + q,
    r: GARDEN.r + r,
  }));
  for (const tile of around) {
    board.setBuilding(tile, BuildingDefinition.River);
  }
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(gardeners(2));
  renderer.assignWork([], undefined, assigned(1, 2));
  expect(renderer.getActivity(1)).toBe(TO_GARDEN);
  frame.render();
  expect(renderer.getActivity(1)).not.toBe(TO_GARDEN);
  expect(renderer.getActivity(2)).not.toBe(TO_GARDEN);

  // the way opens again: the next tick sends them
  await restoreForest([around[0]]);
  renderer.boardChanged();
  renderer.assignWork([], undefined, assigned(1, 2));
  expect(renderer.getActivity(1)).toBe(TO_GARDEN);
  expect(renderer.getActivity(2)).toBe(TO_GARDEN);
  frame.render();
  expect(renderer.getActivity(1)).toBe(TO_GARDEN);

  // the way gets blocked again on the walk
  board.setBuilding(around[0], BuildingDefinition.River);
  renderer.boardChanged();
  frame.render();
  expect(renderer.getActivity(1)).not.toBe(TO_GARDEN);
  await restoreForest([GARDEN, ...around]);
});

const HOME_TILES = [{ q: 0, r: 0 }];
const HOME_NEIGHBORS = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

// earlier tests wall the camp in: its surroundings are forest again
async function openCamp() {
  const tiles: { q: number; r: number }[] = [];
  for (let q = -3; q <= 3; q++) {
    for (let r = -3; r <= 3; r++) {
      if (Math.abs(q + r) <= 3 && (q !== 0 || r !== 0)) {
        tiles.push({ q, r });
      }
    }
  }
  await restoreForest(tiles);
}

test("a settler with a home walks home, stays there and ends the trip when unhoused", async () => {
  await openCamp();
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.assignHomes(new Map([[1, HOME_TILES]]));
  renderer.sync(syncRoster(createRoster(3), 1));
  renderer.assignWork([]);
  expect(renderer.isHomeUnreachable(1)).toBe(false);
  expect(renderer.isHomeUnreachable(99)).toBeUndefined();
  runUntil(() => renderer.getActivity(1) === "Going home", 3000);
  runUntil(() => renderer.getActivity(1) === "At home", 3000);
  // a weekly tick with the same home does not restart the trip
  renderer.assignHomes(new Map([[1, [...HOME_TILES]]]));
  expect(renderer.getActivity(1)).toBe("At home");
  renderer.assignHomes(new Map());
  runFrames(1);
  expect(renderer.getActivity(1)).not.toBe("At home");
});

test("a settler with bike reach cycles home, the others walk", async () => {
  await openCamp();
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.assignHomes(new Map([[1, HOME_TILES]]));
  renderer.sync(syncRoster(createRoster(3), 1));
  renderer.assignBikes(new Set([1]));
  renderer.assignWork([]);
  runUntil(() => renderer.getActivity(1) === "Cycling home", 3000);
  expect(renderer.getSettlers()[0].cycling).toBe(true);
  runUntil(() => renderer.getActivity(1) === "At home", 3000);
  expect(renderer.getSettlers()[0].cycling).toBe(false);
  renderer.assignBikes(new Set());
  expect(renderer.getSettlers()[0].cycling).toBe(false);
});

test("a figure sent by train waits, rides unseen and stands at the target station", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  await openCamp();
  const track = Array.from({ length: 8 }, (_, i) => ({ q: -12 + i, r: 8 }));
  for (const tile of track) {
    board.placeBuilding(tile, BuildingDefinition.Track, 0);
  }
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 1));
  renderer.assignRiders(new Set([1]));
  expect(renderer.sendByTrain(99, { from: track[0], to: track[7] })).toBe(
    false,
  );
  expect(renderer.getRide(1)).toBeUndefined();
  expect(renderer.getRides()).toEqual([]);
  expect(renderer.sendByTrain(1, { from: track[0], to: track[7] })).toBe(true);
  frame.seconds = 0.1;
  runFrames(2);
  // waiting at the first station: the run is known, the figure is drawn
  expect(renderer.getRide(1)).toBe("waiting");
  expect(renderer.getRides()).toEqual([
    { from: track[0], to: track[7], riding: false },
  ]);
  const { x } = renderer.getSettlers()[0];
  expect(x).toBeCloseTo(hexToPixel(track[0].q, track[0].r).x);
  // no train comes: it changes the station after thirty seconds
  runFrames(310);
  expect(renderer.getRide(1)).toBeUndefined();
  expect(renderer.getRides()).toEqual([]);
  expect(renderer.getSettlers()[0].x).toBeCloseTo(
    hexToPixel(track[7].q, track[7].r).x,
  );
  for (const tile of track) {
    board.setBuilding(tile, BuildingDefinition.Forest);
  }
});

test("a figure in a train is not drawn, and a bicycle stays at the station", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  const passengers = await import("../../../src/view/walking/passengers");
  await openCamp();
  const track = Array.from({ length: 8 }, (_, i) => ({ q: -12 + i, r: 8 }));
  for (const tile of track) {
    board.placeBuilding(tile, BuildingDefinition.Track, 0);
  }
  passengers.setTrainService({
    standing: () => "train",
    arrived: () => false,
  });
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 1));
  renderer.sendByTrain(1, { from: track[0], to: track[7] });
  renderer.setCycling(1, true);
  frame.seconds = 0.1;
  runFrames(3);
  expect(renderer.getRide(1)).toBe("riding");
  expect(renderer.getRides()[0].riding).toBe(true);
  // the pawn shrank to nothing and has no bicycle
  expect(renderer.getBicycleCount()).toBe(0);
  passengers.setTrainService(undefined);
  for (const tile of track) {
    board.setBuilding(tile, BuildingDefinition.Forest);
  }
});

test("a home without a route is kept and marked until a board change opens one", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  await openCamp();
  for (const tile of HOME_NEIGHBORS) {
    board.setBuilding(tile, BuildingDefinition.River);
  }
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 1));
  renderer.assignHomes(new Map([[1, HOME_TILES]]));
  runUntil(() => renderer.isHomeUnreachable(1) === true, 3000);
  board.setBuilding(HOME_NEIGHBORS[0], BuildingDefinition.Forest);
  renderer.boardChanged();
  expect(renderer.isHomeUnreachable(1)).toBe(false);
  await restoreForest(HOME_NEIGHBORS);
});

test("visits leave production, construction and the weekly results unchanged", async () => {
  const game = await import("../../../src/game/game");
  await placeGarden();
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(gardeners(3));
  const before = game.calculateWeek();
  const slots = game.getWorkSlots();
  renderer.assignWork([], undefined, assigned(1, 2, 3));
  runFrames(600);
  // the week's resources, workforce and satisfaction stay as they were
  expect(game.getState()).toEqual(before);
  expect(game.getWorkSlots()).toEqual(slots);
  await restoreForest([GARDEN]);
});

test("a cycling settler gets one bicycle and sits at saddle height without bob", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  const [body, , bicycle] = meshes;
  expect(bicycle.name).toBe("settlerAccessories");
  expect(bicycle.setIndices).toHaveBeenCalledTimes(1);
  renderer.sync(syncRoster(createRoster(3), 2));
  expect(renderer.getBicycleCount()).toBe(0);
  expect(bicycle.enabled).toBe(false);
  expect(renderer.setCycling(999, true)).toBe(false);

  const before = body.buffers.matrix[13];
  expect(renderer.setCycling(1, true)).toBe(true);
  expect(renderer.getBicycleCount()).toBe(1);
  expect(bicycle.enabled).toBe(true);
  expect(bicycle.thinInstanceCount).toBe(1);
  expect(colorOf(bicycle.buffers.color, 0)).toBe("#2b2f33");
  expect(body.buffers.matrix[13]).toBeCloseTo(before + 0.1, 5);
  expect(renderer.getSettlers()[0].cycling).toBe(true);
  expect(renderer.getPose(1)!.cycling).toBe(true);
  for (let i = 0; i < 20; i++) {
    frame.render();
  }
  expect(renderer.getPose(1)!.bob).toBe(0);
  expect(bicycle.thinInstanceBufferUpdated).toHaveBeenCalledWith("matrix");

  expect(renderer.setCycling(1, false)).toBe(true);
  expect(renderer.getBicycleCount()).toBe(0);
  expect(bicycle.enabled).toBe(false);
  expect(bicycle.thinInstanceCount).toBe(0);
});

test("the bicycle buffers follow a growing roster", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  const bicycle = meshes[2];
  renderer.sync(syncRoster(createRoster(3), 2));
  renderer.setCycling(1, true);
  renderer.sync(syncRoster(createRoster(40), 40)); // the buffers grow
  expect(renderer.getBicycleCount()).toBe(1);
  expect(bicycle.buffers.matrix.length).toBeGreaterThanOrEqual(40 * 16);
});

test("hair caps and bicycles are instances of the same mesh", async () => {
  const { birthTime } = await import("../../../src/engine/calendar");
  const renderer = createSettlerRenderer(createScene(), 1);
  const accessory = meshes[2];
  const [a, b, c] = syncRoster(createRoster(3), 3).map((resident, i) => ({
    ...resident,
    birthDate: birthTime(0, [30, 70, 71][i], 0),
  }));
  renderer.sync([a, b, c], 0);
  renderer.setCycling(a.id, true);
  renderer.setCycling(b.id, true);
  // two hair caps first, then the two bicycles
  expect(accessory.thinInstanceCount).toBe(4);
  expect(Array.from(accessory.buffers.partWanted.slice(0, 4))).toEqual([
    0, 0, 1, 1,
  ]);
  expect(colorOf(accessory.buffers.color, 0)).not.toBe("#2b2f33");
  expect(colorOf(accessory.buffers.color, 2)).toBe("#2b2f33");
  expect(colorOf(accessory.buffers.color, 3)).toBe("#2b2f33");
  // a new retiree moves the bicycles back
  renderer.sync([a, b, c], 0);
  expect(accessory.thinInstanceCount).toBe(4);
});

// a founder and two newcomers; the figures of the newcomers start where the
// rules put the residents
function newcomers() {
  const all = gardeners(3);
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(all.slice(0, 1));
  renderer.assignWork([]); // the first assignment: the founder starts as today
  return { renderer, all };
}

function standing(
  renderer: ReturnType<typeof createSettlerRenderer>,
  id: number,
) {
  return renderer.getSettlers().find((settler) => settler.id === id)!;
}

test("new figures of workers and pupils start at their workplace and school", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  const school = { q: -11, r: 3 };
  board.placeBuilding(school, BuildingDefinition.School);
  const { renderer, all } = newcomers();
  const founder = { ...standing(renderer, 1) };
  renderer.sync(all);
  const key = `${school.q},${school.r}`;
  const slots = [slot(1, WORKPLACE), slot(1, school)];
  // resident 2 works in the forest, 3 is a pupil
  renderer.assignWork(slots, [2], undefined, new Map([[3, key]]));
  expect(renderer.getActivity(2)).toBe("Working in the forest");
  expect(standing(renderer, 2).tile).toEqual(WORKPLACE);
  expect(renderer.getActivity(3)).toBe("Attending school");
  expect(standing(renderer, 3).tile).toEqual(school);
  // nobody was moved
  expect(standing(renderer, 1)).toEqual(founder);
  expect(renderer.getPlace(2)).toEqual({
    kind: "work",
    key: "-8,2",
    tiles: [WORKPLACE],
  });
  expect(renderer.getPlace(3).kind).toBe("school");
  await restoreForest([school]);
});

test("a new visitor starts on a visitor spot, one without a free spot at the home", async () => {
  await openCamp();
  await placeGarden();
  const { renderer, all } = newcomers();
  // the order of the app: work of the week (old roster), roster, homes
  renderer.assignWork([], undefined, assigned(2, 3, 4));
  renderer.sync([...all, { ...all[2], id: 4 }]);
  // placed within the same tick: nobody has to wait for the next assignment
  renderer.assignHomes(
    new Map([
      [2, HOME_TILES],
      [3, HOME_TILES],
      [4, HOME_TILES],
    ]),
  );
  runFrames(1); // arrived on the spot: the figure starts tending
  const visitors = [2, 3, 4].filter(
    (id) => renderer.getActivity(id) === TENDING,
  );
  const others = [2, 3, 4].filter((id) => !visitors.includes(id));
  // a garden has two spots at most: someone is at home
  expect(visitors.length).toBeGreaterThan(0);
  expect(others.length).toBeGreaterThan(0);
  for (const id of visitors) {
    expect(standing(renderer, id).tile).toEqual(GARDEN);
  }
  for (const id of others) {
    expect(renderer.getActivity(id)).toBe("At home");
    const tile = standing(renderer, id).tile;
    expect(HOME_NEIGHBORS.some((n) => n.q === tile.q && n.r === tile.r)).toBe(
      true,
    );
    expect(renderer.getPlace(id).kind).toBe("leisure");
  }
  await restoreForest([GARDEN]);
});

test("a new resident at home starts next to the home, without a home on a usable tile", async () => {
  await openCamp();
  const { renderer, all } = newcomers();
  renderer.sync(all);
  // the new figures wait for the homes of the tick
  expect(renderer.getActivity(2)).not.toBe("At home");
  const before = { ...standing(renderer, 3) };
  runFrames(5);
  expect(standing(renderer, 3)).toEqual(before); // no route yet
  renderer.assignHomes(new Map([[2, HOME_TILES]]));
  expect(renderer.getActivity(2)).toBe("At home");
  const tile = standing(renderer, 2).tile;
  expect(HOME_NEIGHBORS.some((n) => n.q === tile.q && n.r === tile.r)).toBe(
    true,
  );
  expect(renderer.getPlace(2)).toEqual({ kind: "home", tiles: HOME_TILES });
  // resident 3 has no home: it starts as before
  expect(renderer.getActivity(3)).not.toBe("At home");
  expect(renderer.getPlace(3)).toEqual({ kind: "none", tiles: [] });
  runFrames(5);
  expect(renderer.getActivity(3)).not.toBe("At home");
  expect(standing(renderer, 3).walking).toBe(true);
});

test("a new resident with a task is placed at the sync, before the homes arrive", async () => {
  await openCamp();
  const { renderer, all } = newcomers();
  // the work of the week (old roster) knows the newcomer already
  renderer.assignWork([slot(1)], [2]);
  renderer.sync(all);
  expect(renderer.getActivity(2)).toBe("Working in the forest");
  expect(standing(renderer, 2).tile).toEqual(WORKPLACE);
  // resident 3 has no task: it waits for the homes of the tick
  expect(renderer.getActivity(3)).not.toBe("At home");
  renderer.assignHomes(new Map([[3, HOME_TILES]]));
  expect(renderer.getActivity(3)).toBe("At home");
  // a resident that leaves the roster is forgotten
  const waiting = { ...all[2], id: 9 };
  renderer.sync([all[0], waiting]);
  renderer.sync([all[0]]);
  renderer.assignWork([]);
  expect(renderer.getSettlers()).toHaveLength(1);
});

test("a figure that cannot be placed at a home takes a walk", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  await openCamp();
  for (const tile of HOME_NEIGHBORS) {
    board.setBuilding(tile, BuildingDefinition.River);
  }
  const { renderer, all } = newcomers();
  renderer.assignHomes(new Map([[2, HOME_TILES]]));
  renderer.sync(all.slice(0, 2));
  renderer.assignWork([]);
  expect(renderer.getActivity(2)).not.toBe("At home");
  await restoreForest(HOME_NEIGHBORS);
});

test("the place of a resident follows the assignments, with or without a figure", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  const slots = [slot(1)];
  renderer.assignWork(slots, [7], new Map([[8, GARDEN]]));
  expect(renderer.getPlace(7)).toEqual({ kind: "none", tiles: [] });
  renderer.sync(syncRoster(createRoster(3), 1));
  renderer.assignWork(slots, [1]);
  expect(renderer.getPlace(1).kind).toBe("work");
  renderer.assignWork([], [1], new Map([[1, GARDEN]]));
  expect(renderer.getPlace(1)).toEqual({
    kind: "leisure",
    key: `${GARDEN.q},${GARDEN.r}`,
    tiles: [GARDEN],
  });
  renderer.assignHomes(new Map([[1, HOME_TILES]]));
  renderer.assignWork([]);
  expect(renderer.getPlace(1)).toEqual({ kind: "home", tiles: HOME_TILES });
  expect(renderer.getPlace(99)).toEqual({ kind: "none", tiles: [] });
});

// a figure source of generated residents, all living at the origin
function sourceOf(
  residents: Resident[],
  listed: number[][] = [],
): FigureSource {
  return {
    count: () => residents.length,
    choose: (shown, selectedId, camera) => {
      const ids = chooseFigures(
        [{ x: 0, z: 0, ids: residents.map(({ id }) => id) }],
        selectedId === undefined ? undefined : { id: selectedId, x: 0, z: 0 },
        shown,
        camera,
      );
      return residents.filter(({ id }) => ids.has(id));
    },
    lists: (ids) => {
      listed.push(ids);
      return {
        workerIds: ids,
        assignments: new Map(),
        places: new Map(),
        homes: new Map(),
        bikes: new Set(ids.slice(0, 1)),
        riders: new Set(ids.slice(1, 2)),
      };
    },
  };
}

test("without a camera the figures are chosen around the origin", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  const residents = syncRoster(createRoster(1), 1200);
  renderer.setFigureSource(sourceOf(residents));
  renderer.resync(0);
  expect(renderer.getSettlers()).toHaveLength(1000);
  // the figures are asked whether they are in view
  renderer.resync(1);
  expect(renderer.getSettlers()).toHaveLength(1000);
  expect(renderer.getFigureIds()).toHaveLength(1000);
});

test("a figure source without lists and no source at all leave the figures as they are", () => {
  const residents = syncRoster(createRoster(1), 1200);
  const renderer = createSettlerRenderer(createScene(), 1);
  // without a source the given residents stay, nobody chooses
  renderer.sync(residents.slice(0, 1100), 0, 1200);
  frame.seconds = 0.25;
  runFrames(4);
  renderer.select(residents[0].id);
  expect(renderer.getSettlers()).toHaveLength(1100);
  const full = sourceOf(residents);
  renderer.setFigureSource({ count: full.count, choose: full.choose });
  renderer.resync(0);
  expect(renderer.getSettlers()).toHaveLength(1000);
  renderer.setFigureSource(undefined);
});

test("a settler sent out on a hike comes back into the settlement area and no longer hikes", async () => {
  await openCamp();
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 2));
  renderer.assignWork([]);
  expect(renderer.startHike(1)).toBe(true);
  expect(renderer.getActivity(1)).toBe("Hiking");
  runFrames(3);
  expect(renderer.getActivity(1)).toBe("Hiking");
  // the camp is the only building: the settlement area reaches 3 tiles
  runUntil(() => renderer.getActivity(1) !== "Hiking", 20000);
  expect(renderer.getActivity(1)).not.toBe("Hiking");
  const [settler] = renderer.getSettlers();
  expect(hexDistance(settler.tile, { q: 0, r: 0 })).toBeLessThanOrEqual(3);
});

test("settlers walking to and fro between two workplaces wear an edge into a narrow trail", async () => {
  const board = await import("../../../src/engine/board");
  const { BuildingDefinition } = await import(
    "../../../src/engine/gameDefinitions"
  );
  await openCamp();
  const east = { q: 2, r: 0 };
  const west = { q: -2, r: 0 };
  board.placeBuilding(east, BuildingDefinition.WoodStorage);
  board.placeBuilding(west, BuildingDefinition.WoodStorage);
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 2));
  expect(renderer.getTrails()).toEqual([]);
  expect(renderer.getTrailVersion()).toBe(0);
  for (let round = 0; round < 20; round++) {
    for (const tile of [east, west]) {
      renderer.assignWork([slot(2, tile)]);
      runFrames(300);
    }
    if (renderer.getTrails().some(({ level }) => level === "narrow")) {
      break;
    }
  }
  const trail = renderer.getTrails().find(({ level }) => level === "narrow")!;
  expect(trail).toBeDefined();
  expect(trail.edge).toMatch(/^-?\d+,-?\d+\|-?\d+,-?\d+$/);
  expect(trail.wear).toBeGreaterThanOrEqual(3);
  expect(renderer.getTrailVersion()).toBeGreaterThan(0);
  await restoreForest([east, west]);
});

test("the first two settlers of a new game start at most 3 tiles from the camp, at different positions", async () => {
  // a new game: only the camp stands on the board
  vi.resetModules();
  const fresh = await import("../../../src/view/3d/SettlerRenderer");
  const renderer = fresh.createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(2), 2));
  const settlers = renderer.getSettlers();
  expect(settlers).toHaveLength(2);
  for (const settler of settlers) {
    expect(hexDistance(settler.tile, { q: 0, r: 0 })).toBeLessThanOrEqual(3);
  }
  expect(settlers[0].phase).not.toBe(settlers[1].phase);
  expect(`${settlers[0].x},${settlers[0].z}`).not.toBe(
    `${settlers[1].x},${settlers[1].z}`,
  );
  // they walk, turn and pause now and then
  const seen = { moved: false, turned: false, paused: false };
  frame.seconds = 0.25;
  for (let i = 0; i < 400; i++) {
    frame.render();
    renderer.getSettlers().forEach((now, index) => {
      seen.moved ||= now.x !== settlers[index].x || now.z !== settlers[index].z;
      seen.turned ||= now.heading !== settlers[index].heading;
      seen.paused ||= now.pausing;
    });
  }
  expect(seen).toEqual({ moved: true, turned: true, paused: true });
});

test("with 5,000 residents only 1,000 figures are moved and drawn, around the camera and the selection", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.setView({
    getTarget: () => ({ x: 0, z: 0 }),
    isInView: () => false,
  });
  const residents = syncRoster(createRoster(1), 5000);
  const listed: number[][] = [];
  renderer.setFigureSource(sourceOf(residents, listed));
  renderer.resync(0);
  expect(renderer.getSettlers()).toHaveLength(1000);
  expect(meshes[0].thinInstanceCount).toBe(1000);
  // the lists of the week are made for the figures only
  expect(listed.at(-1)).toHaveLength(1000);
  const shown = new Set(renderer.getSettlers().map(({ id }) => id));
  const lonely = residents.find(({ id }) => !shown.has(id))!;
  // a resident without a figure has no task and no place of its own
  renderer.assignWork([slot(5000)]);
  expect(renderer.getPlace(lonely.id).kind).toBe("none");
  expect(renderer.getPose(lonely.id)).toBeUndefined();
  // the choice is renewed once a second and stays at 1,000
  frame.seconds = 0.25;
  runFrames(4);
  expect(renderer.getSettlers()).toHaveLength(1000);
  // selecting a resident without a figure gives it one at once, with its lists
  renderer.select(lonely.id);
  expect(renderer.getSettlers()).toHaveLength(1000);
  expect(renderer.getPose(lonely.id)).toBeDefined();
  expect(renderer.getMarker()).toEqual({ id: lonely.id, visible: true });
  expect(listed.at(-1)).toContain(lonely.id);
  expect(renderer.getPlace(lonely.id).kind).toBe("work");
});

const SOURCE_TILE = { q: -8, r: 2 };
const TARGET_TILE = { q: -6, r: 2 };
const carryTrip = (
  key: string,
  overrides: Partial<CarrierTrip> = {},
): CarrierTrip => ({
  key,
  material: "planks",
  kind: "site",
  source: [SOURCE_TILE],
  destination: [TARGET_TILE],
  bike: false,
  loaded: true,
  ...overrides,
});

test("every trip binds one free resident who keeps it for the whole trip and is free afterwards", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(4), 4));
  const carriers = () =>
    [1, 2, 3, 4].filter((id) => renderer.getOccupation(id) === "Carrier");
  const trips = [carryTrip("carry:1"), carryTrip("carry:2", { bike: true })];
  renderer.assignWork(
    [slot(1)],
    undefined,
    undefined,
    undefined,
    undefined,
    trips,
  );
  // the trips come before the workplace: two carriers and one worker
  expect(carriers()).toHaveLength(trips.length);
  const first = carriers();
  expect(renderer.getActivity(first[0])).toBe(
    "Carries planks to the construction site",
  );
  expect(renderer.getPlace(first[0]).kind).toBe("work");

  // the next week with the same trips: the same residents
  runFrames(30);
  renderer.assignWork([slot(1)], undefined, undefined, undefined, undefined, [
    trips[0],
    { ...trips[1], loaded: false },
  ]);
  expect(carriers()).toEqual(first);

  // a third trip binds one more resident, the first two stay
  renderer.assignWork([], undefined, undefined, undefined, undefined, [
    ...trips,
    carryTrip("carry:3"),
  ]);
  expect(carriers()).toHaveLength(3);
  expect(first.every((id) => carriers().includes(id))).toBe(true);

  // the trips are over: everybody is free again
  renderer.assignWork([], undefined, undefined, undefined, undefined, []);
  expect(carriers()).toEqual([]);
  expect(renderer.getOccupation(first[0])).toBe("No current job");

  // only residents who work may carry
  renderer.assignWork([], [2], undefined, undefined, undefined, trips);
  expect(carriers()).toEqual([2]);
});

test("with the workplaces of the rules, trips bind only free residents who work", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  renderer.sync(syncRoster(createRoster(3), 3));
  const slots = [slot(1)];
  const key = slots[0].key;
  renderer.assignWork(
    slots,
    [1, 2],
    undefined,
    undefined,
    new Map([[1, key]]),
    [carryTrip("carry:1"), carryTrip("carry:2")],
  );
  expect(renderer.getOccupation(1)).not.toBe("Carrier");
  expect(renderer.getOccupation(2)).toBe("Carrier");
  expect(renderer.getOccupation(3)).not.toBe("Carrier");
});

test("a carrier walks with a crate to the destination and returns without it", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  const accessories = meshes[2];
  renderer.sync(syncRoster(createRoster(2), 2));
  const parts = () => [
    ...accessories.buffers.partWanted.slice(0, accessories.thinInstanceCount),
  ];
  renderer.assignWork([], undefined, undefined, undefined, undefined, [
    carryTrip("carry:1"),
  ]);
  const [id] = [1, 2].filter((i) => renderer.getOccupation(i) === "Carrier");
  frame.render();
  // on foot with a crate: no bicycle
  expect(parts()).toEqual([PART_CRATE]);
  expect(renderer.getBicycleCount()).toBe(0);
  // at the destination it turns around and drops the crate
  runUntil(() => renderer.getActivity(id) === "Returns from a delivery", 3000);
  expect(parts()).toEqual([]);
  runUntil(
    () =>
      renderer.getActivity(id) === "Carries planks to the construction site",
    3000,
  );
  expect(parts()).toEqual([PART_CRATE]);
});

test("a carrier of a depot rides a cargo bike with the crate on it, the figures still need three meshes", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  const accessories = meshes[2];
  renderer.sync(syncRoster(createRoster(2), 2));
  renderer.assignWork([], undefined, undefined, undefined, undefined, [
    carryTrip("carry:1", { bike: true }),
  ]);
  frame.render();
  expect(renderer.getBicycleCount()).toBe(1);
  expect([
    ...accessories.buffers.partWanted.slice(0, accessories.thinInstanceCount),
  ]).toEqual([PART_CARGO_BIKE, PART_CRATE]);
  // the bike and the crate of the same instance slots are told apart again
  // when the trip ends and the settler rides a plain bicycle
  renderer.assignWork([], undefined, undefined, undefined, undefined, []);
  renderer.setCycling(1, true);
  renderer.setCycling(2, true);
  expect(renderer.getBicycleCount()).toBe(2);
  expect([
    ...accessories.buffers.partWanted.slice(0, accessories.thinInstanceCount),
  ]).toEqual([PART_BICYCLE, PART_BICYCLE]);
  expect(renderer.getMeshCount()).toBe(3);
});

test("a crate that takes the place of a bicycle changes the part of the instance and not the count", () => {
  const renderer = createSettlerRenderer(createScene(), 1);
  const accessories = meshes[2];
  const parts = () => [
    ...accessories.buffers.partWanted.slice(0, accessories.thinInstanceCount),
  ];
  renderer.sync(syncRoster(createRoster(2), 2));
  renderer.setCycling(1, true);
  expect(parts()).toEqual([PART_BICYCLE]);
  accessories.thinInstanceBufferUpdated.mockClear();
  // the cyclist gets a trip: it gets off and carries a crate
  renderer.assignWork([], [1], undefined, undefined, undefined, [
    carryTrip("carry:1"),
  ]);
  expect(parts()).toEqual([PART_CRATE]);
  expect(accessories.thinInstanceBufferUpdated).toHaveBeenCalledWith(
    "partWanted",
  );
  expect(accessories.thinInstanceBufferUpdated).toHaveBeenCalledWith("color");
});

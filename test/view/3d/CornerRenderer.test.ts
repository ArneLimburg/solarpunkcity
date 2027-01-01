import { expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";

type FakeMesh = {
  name: string;
  shape: unknown[];
  material?: { name: string };
  isPickable: boolean;
  position: { y: number };
  buffer?: Float32Array;
  thinInstanceSetBuffer: ReturnType<typeof vi.fn>;
  thinInstanceRefreshBoundingInfo: ReturnType<typeof vi.fn>;
};

const created = vi.hoisted(() => [] as unknown[]);

vi.mock("@babylonjs/core", () => {
  class Vector3 {
    static One = () => new Vector3(1, 1, 1);
    static Up = () => new Vector3(0, 1, 0);
    x: number;
    y: number;
    z: number;
    constructor(x = 0, y = 0, z = 0) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
  }
  class Color3 {}
  return {
    Vector3,
    Color3,
    Quaternion: {
      RotationAxis: (_axis: unknown, angle: number) => ({ angle }),
    },
    // a matrix is [angle, x, z] padded to 16 floats
    Matrix: {
      Compose: (
        _scale: unknown,
        rotation: { angle: number },
        position: { x: number; z: number },
      ) => ({
        asArray: () => [
          rotation.angle,
          position.x,
          position.z,
          ...new Array(13).fill(0),
        ],
      }),
    },
    MeshBuilder: {
      ExtrudePolygon: (name: string, options: { shape: unknown[] }) => {
        const mesh: FakeMesh = {
          name,
          shape: options.shape,
          isPickable: true,
          position: { y: 0 },
          thinInstanceSetBuffer: vi.fn(
            (_kind: string, buffer: Float32Array | null) =>
              (mesh.buffer = buffer ?? undefined),
          ),
          thinInstanceRefreshBoundingInfo: vi.fn(),
        };
        created.push(mesh);
        return mesh;
      },
    },
  };
});
vi.mock("../../../src/view/3d/TileRenderer", () => ({
  makeMaterial: (name: string) => ({ name }),
}));

import { createCornerRenderer } from "../../../src/view/3d/CornerRenderer";
import { CORNER_SEGMENTS } from "../../../src/view/3d/hexCorners";
import {
  GRID_RADIUS,
  expandBoard,
  getBoardBounds,
  isOnBoard,
  type HexCoordinates,
} from "../../../src/engine/board";

const callbacks: Array<() => void> = [];
const scene = {
  onBeforeRenderObservable: { add: (fn: () => void) => callbacks.push(fn) },
} as unknown as Scene;
// draws one picture: runs the before-render callbacks of all renderers
const draw = () => callbacks.forEach((fn) => fn());
const materials = {
  forestFloor: { name: "forestFloor" },
  meadow: { name: "meadow" },
  farmland: { name: "farmland" },
  water: { name: "water" },
} as never;

// 6 corners per tile; the 6 * GRID_RADIUS + 6 outward corners on the rim of the board belong to
// a single tile and are not filled
const filled = (tileCount: number) => 6 * tileCount - (6 * GRID_RADIUS + 6);

function allTiles() {
  const tiles: HexCoordinates[] = [];
  const { qMin, qMax } = getBoardBounds();
  for (let q = qMin; q <= qMax; q++) {
    for (let r = -GRID_RADIUS; r <= GRID_RADIUS; r++) {
      if (isOnBoard({ q, r })) tiles.push({ q, r });
    }
  }
  return tiles;
}

function setup() {
  created.length = 0;
  const grounds: Record<string, string> = {};
  const getGround = (c: HexCoordinates) =>
    grounds[`${c.q},${c.r}`] ?? "forestFloor";
  const tiles = allTiles();
  const renderer = createCornerRenderer(scene, materials, tiles, getGround);
  const meshes = created as FakeMesh[];
  const count = (name: string) =>
    (meshes.find((m) => m.name === `corner_${name}`)!.buffer?.length ?? 0) / 16;
  return { renderer, grounds, meshes, count, tiles };
}

test("one non-pickable corner mesh per material shares the corner piece shape", () => {
  const { meshes } = setup();
  expect(meshes.map((m) => m.material!.name)).toEqual([
    "forestFloor",
    "meadow",
    "farmland",
    "water",
    "cornerMixed",
  ]);
  // only the water corners lie below the land
  expect(meshes.map((m) => m.position.y)).toEqual([0, 0, 0, -0.05, 0]);
  expect(meshes.every((m) => !m.isPickable)).toBe(true);
  expect(meshes.every((m) => m.shape.length === CORNER_SEGMENTS + 2)).toBe(
    true,
  );
});

test("on the all-forest board the corners are filled except the outermost", () => {
  const { renderer, count, tiles } = setup();
  expect(count("forestFloor")).toBe(filled(tiles.length));
  expect(count("meadow")).toBe(0);
  expect(count("farmland")).toBe(0);
  expect(count("cornerMixed")).toBe(0);
  expect(renderer.getMaterialName({ tile: { q: 0, r: 0 }, corner: 0 })).toBe(
    "forestFloor",
  );
  expect(
    renderer.getMaterialName({ tile: { q: GRID_RADIUS, r: 0 }, corner: 0 }),
  ).toBeUndefined();
});

test("a matrix places a piece at its tile and rotates it to its corner", () => {
  const { meshes, tiles } = setup();
  const buffer = meshes[0].buffer!;
  expect(buffer.length).toBe(16 * filled(tiles.length));
  const angles = new Set<number>();
  for (let i = 0; i < buffer.length; i += 16) angles.add(buffer[i]);
  expect(angles.size).toBe(6);
});

test("a changed ground moves the fills of its vertices to the majority material", () => {
  const { renderer, grounds, count } = setup();
  grounds["0,0"] = "farmland";
  renderer.update([{ q: 0, r: 0 }]);
  // corner 0 of (0,0) meets (1,0) and (0,1): one farmland and two forest → forest
  expect(renderer.getMaterialName({ tile: { q: 0, r: 0 }, corner: 0 })).toBe(
    "forestFloor",
  );
  grounds["1,0"] = "farmland";
  renderer.update([{ q: 1, r: 0 }]);
  // two farmland and one forest → farmland, also for the pieces of the neighbors
  expect(renderer.getMaterialName({ tile: { q: 0, r: 0 }, corner: 0 })).toBe(
    "farmland",
  );
  expect(renderer.getMaterialName({ tile: { q: 1, r: 0 }, corner: 2 })).toBe(
    "farmland",
  );
  expect(renderer.getMaterialName({ tile: { q: 0, r: 1 }, corner: 4 })).toBe(
    "farmland",
  );
  draw();
  expect(count("farmland")).toBeGreaterThan(0);
});

test("three different grounds at a vertex give the mixed fill", () => {
  const { renderer, grounds, count } = setup();
  grounds["0,0"] = "farmland";
  grounds["1,0"] = "meadow";
  renderer.update([
    { q: 0, r: 0 },
    { q: 1, r: 0 },
  ]);
  expect(renderer.getMaterialName({ tile: { q: 0, r: 0 }, corner: 0 })).toBe(
    "cornerMixed",
  );
  draw();
  // the two tiles share two vertices, each with a forest tile as the third one
  expect(count("cornerMixed")).toBe(6);
});

test("a corner between three snow tiles uses the snow material", () => {
  created.length = 0;
  const snowMaterials = {
    forestFloor: { name: "forestFloor" },
    forestFloorSnow: { name: "forestFloorSnow" },
  } as never;
  const snow = new Set(["0,0", "1,0", "0,1"]);
  const renderer = createCornerRenderer(
    scene,
    snowMaterials,
    allTiles(),
    (c) => (snow.has(`${c.q},${c.r}`) ? "forestFloorSnow" : "forestFloor"),
  );
  expect(renderer.getMaterialName({ tile: { q: 0, r: 0 }, corner: 0 })).toBe(
    "forestFloorSnow",
  );
  expect(renderer.getMaterialName({ tile: { q: -1, r: 0 }, corner: 0 })).toBe(
    "forestFloor",
  );
});

test("an update without a changed material sets no instance buffer", () => {
  const { renderer, meshes } = setup();
  for (const mesh of meshes) mesh.thinInstanceSetBuffer.mockClear();
  renderer.update([{ q: 0, r: 0 }]);
  draw();
  expect(
    meshes.every((m) => m.thinInstanceSetBuffer.mock.calls.length === 0),
  ).toBe(true);
});

test("a picture without changes rebuilds nothing", () => {
  const { meshes } = setup();
  draw();
  for (const mesh of meshes) mesh.thinInstanceSetBuffer.mockClear();
  draw();
  expect(
    meshes.every((m) => m.thinInstanceSetBuffer.mock.calls.length === 0),
  ).toBe(true);
});

test("several updates rebuild each material once with the next picture", () => {
  const { renderer, grounds, meshes, count } = setup();
  draw();
  for (const mesh of meshes) mesh.thinInstanceSetBuffer.mockClear();
  for (const key of ["0,0", "1,0", "0,1"]) {
    grounds[key] = "farmland";
    const [q, r] = key.split(",").map(Number);
    renderer.update([{ q, r }]);
  }
  expect(
    meshes.every((m) => m.thinInstanceSetBuffer.mock.calls.length === 0),
  ).toBe(true);
  draw();
  const byName = (name: string) =>
    meshes.find((m) => m.name === `corner_${name}`)!;
  expect(byName("farmland").thinInstanceSetBuffer).toHaveBeenCalledTimes(1);
  expect(byName("forestFloor").thinInstanceSetBuffer).toHaveBeenCalledTimes(1);
  expect(byName("meadow").thinInstanceSetBuffer).not.toHaveBeenCalled();
  expect(count("farmland")).toBeGreaterThan(0);
  // the same instances as an immediate rebuild: a fresh renderer on the same ground
  const { count: freshCount } = (() => {
    const fresh = createCornerRenderer(
      scene,
      materials,
      allTiles(),
      (c) => grounds[`${c.q},${c.r}`] ?? "forestFloor",
    );
    void fresh;
    const list = created as FakeMesh[];
    return {
      count: (name: string) =>
        (list.filter((m) => m.name === `corner_${name}`).pop()!.buffer
          ?.length ?? 0) / 16,
    };
  })();
  expect(freshCount("farmland")).toBe(count("farmland"));
  expect(freshCount("forestFloor")).toBe(count("forestFloor"));
});

test("getMaterialName answers directly after an update", () => {
  const { renderer, grounds } = setup();
  grounds["0,0"] = "farmland";
  grounds["1,0"] = "farmland";
  renderer.update([
    { q: 0, r: 0 },
    { q: 1, r: 0 },
  ]);
  expect(renderer.getMaterialName({ tile: { q: 0, r: 0 }, corner: 0 })).toBe(
    "farmland",
  );
});

test("a tile that turns to snow rebuilds only the materials that change", () => {
  created.length = 0;
  const snowMaterials = {
    forestFloor: { name: "forestFloor" },
    forestFloorSnow: { name: "forestFloorSnow" },
    water: { name: "water" },
  } as never;
  const snow = new Set<string>();
  const renderer = createCornerRenderer(
    scene,
    snowMaterials,
    allTiles(),
    (c) => (snow.has(`${c.q},${c.r}`) ? "forestFloorSnow" : "forestFloor"),
  );
  const meshes = created as FakeMesh[];
  const byName = (name: string) =>
    meshes.find((m) => m.name === `corner_${name}`)!;
  for (const mesh of meshes) mesh.thinInstanceSetBuffer.mockClear();
  const forestBefore = byName("forestFloor").buffer!.length;

  for (const key of ["0,0", "1,0", "0,1"]) snow.add(key);
  renderer.update([
    { q: 0, r: 0 },
    { q: 1, r: 0 },
    { q: 0, r: 1 },
  ]);
  draw();

  const rebuilt = meshes
    .filter((m) => m.thinInstanceSetBuffer.mock.calls.length > 0)
    .map((m) => m.name);
  expect(rebuilt.sort()).toEqual([
    "corner_forestFloor",
    "corner_forestFloorSnow",
  ]);
  expect(renderer.getMaterialName({ tile: { q: 0, r: 0 }, corner: 0 })).toBe(
    "forestFloorSnow",
  );
  expect(byName("forestFloorSnow").buffer!.length).toBeGreaterThan(0);
  expect(
    byName("forestFloor").buffer!.length +
      byName("forestFloorSnow").buffer!.length,
  ).toBe(forestBefore);
});

test("tiles outside the board are ignored by an update", () => {
  const { renderer, count, tiles } = setup();
  renderer.update([{ q: GRID_RADIUS + 1, r: 0 }]);
  draw();
  expect(count("forestFloor")).toBe(filled(tiles.length));
});

// keep this test last: the board stays grown afterwards
test("tiles the board gained get their pieces and fill the old rim", () => {
  const { renderer, count, tiles } = setup();
  const rim = { tile: { q: GRID_RADIUS, r: 0 }, corner: 0 };
  expect(renderer.getMaterialName(rim)).toBeUndefined();
  const before = count("forestFloor");

  expandBoard();
  const added = allTiles().filter(
    (tile) => !tiles.some((old) => old.q === tile.q && old.r === tile.r),
  );
  renderer.addTiles(added);
  draw();
  expect(renderer.getMaterialName(rim)).toBe("forestFloor");
  expect(count("forestFloor")).toBeGreaterThan(before + 6 * added.length - 400);
  expect(count("forestFloor")).toBeLessThan(before + 6 * added.length);
  expect(renderer.getMaterialName({ tile: added[0], corner: 0 })).toBe(
    "forestFloor",
  );
});

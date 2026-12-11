import { expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";

type FakeMesh = {
  name: string;
  material?: unknown;
  isPickable: boolean;
  isVisible: boolean;
  thinInstanceSetBuffer: ReturnType<typeof vi.fn>;
  thinInstanceRefreshBoundingInfo: ReturnType<typeof vi.fn>;
  thinInstanceSetMatrixAt: ReturnType<typeof vi.fn>;
  thinInstanceBufferUpdated: ReturnType<typeof vi.fn>;
};

const meshes: FakeMesh[] = [];

function fakeMesh(name: string): FakeMesh {
  const mesh: FakeMesh = {
    name,
    isPickable: true,
    isVisible: true,
    thinInstanceSetBuffer: vi.fn(),
    thinInstanceRefreshBoundingInfo: vi.fn(),
    thinInstanceSetMatrixAt: vi.fn(),
    thinInstanceBufferUpdated: vi.fn(),
  };
  meshes.push(mesh);
  return mesh;
}

vi.mock("@babylonjs/core", () => {
  class Vector3 {
    static Zero = () => new Vector3();
    static Up = () => new Vector3();
  }
  class Color3 {
    static Black = () => new Color3();
    static White = () => new Color3(1, 1, 1);
    r: number;
    g: number;
    b: number;
    constructor(r = 0, g = 0, b = 0) {
      this.r = r;
      this.g = g;
      this.b = b;
    }
  }
  class StandardMaterial {}
  return {
    Vector3,
    Color3,
    StandardMaterial,
    Texture: { BILINEAR_SAMPLINGMODE: 2 },
    RawTexture: { CreateRGBATexture: () => ({ snow: true }) },
    Quaternion: {
      Identity: () => ({}),
      RotationAxis: () => ({}),
    },
    Matrix: {
      Compose: () => ({ asArray: () => new Array(16).fill(0) }),
    },
    MeshBuilder: {
      CreateCylinder: (name: string) => fakeMesh(name),
      CreateIcoSphere: (name: string) => fakeMesh(name),
    },
  };
});

import { createForest } from "../src/ForestRenderer";
import { getSeasonGroup, getTileSeasonMonth } from "../src/seasons";

const noFloor = () => {};

const colorBuffer = (mesh: FakeMesh) =>
  mesh.thinInstanceSetBuffer.mock.calls.find(
    (call) => call[0] === "color",
  )![1] as Float32Array;

test("a week sets instance colors, bare crowns and the floor look of the changed tiles", () => {
  meshes.length = 0;
  const paint = vi.fn();
  const tile = { q: 0, r: 0 };
  const forest = createForest(
    {} as Scene,
    [tile],
    1,
    () => ({ x: 0, z: 0 }),
    paint,
  );
  const group = getSeasonGroup(0, 0);
  expect(forest.getSeason(tile)).toEqual({
    group,
    month: undefined,
    deciduousVisible: true,
    snow: false,
  });
  const [trunk, conifer, deciduous] = meshes;
  expect(colorBuffer(conifer)[0]).toBeCloseTo(0.1);
  expect(trunk.thinInstanceSetBuffer).toHaveBeenCalledTimes(1);

  // winter: bare crowns hidden per instance, snow floor, snowy conifers
  forest.setWeek(0);
  expect(forest.getSeason(tile)).toEqual({
    group,
    month: getTileSeasonMonth(0, 0, 0),
    deciduousVisible: false,
    snow: true,
  });
  expect(paint).toHaveBeenCalledWith([
    { coords: tile, color: [1, 1, 1], snow: true },
  ]);
  expect(colorBuffer(conifer)[0]).toBeCloseTo(0.75);
  const hidden = deciduous.thinInstanceSetMatrixAt.mock.calls.length;
  expect(hidden).toBeGreaterThan(0);
  expect(deciduous.thinInstanceBufferUpdated).toHaveBeenCalledWith("matrix");
  expect(conifer.thinInstanceBufferUpdated).toHaveBeenCalledWith("color");

  // the same week again touches nothing
  paint.mockClear();
  forest.setWeek(0);
  expect(paint).not.toHaveBeenCalled();
  expect(deciduous.thinInstanceSetMatrixAt).toHaveBeenCalledTimes(hidden);

  // stands keep working in a bare month and keep the deciduous crowns hidden
  forest.setStands(tile, 2, 1);
  expect(forest.getTreeCount(tile)).toBe(3);
  expect(deciduous.thinInstanceSetMatrixAt.mock.calls.length).toBe(2 * hidden);

  // April: leafy again, plain floor
  forest.setWeek(17);
  expect(forest.getSeason(tile)).toEqual({
    group,
    month: 3,
    deciduousVisible: true,
    snow: false,
  });
  expect(colorBuffer(deciduous)[0]).toBeCloseTo(0.6);
  expect(colorBuffer(conifer)[0]).toBeCloseTo(0.1);
  expect(paint).toHaveBeenCalledTimes(1);
  expect(deciduous.thinInstanceSetMatrixAt.mock.calls.length).toBe(3 * hidden);

  // May: only colors change, the matrices stay
  forest.setWeek(21);
  expect(colorBuffer(deciduous)[0]).toBeCloseTo(0.45);
  expect(deciduous.thinInstanceSetMatrixAt.mock.calls.length).toBe(3 * hidden);
  for (const mesh of meshes) {
    expect(mesh.thinInstanceSetBuffer.mock.calls.length).toBe(
      mesh === trunk ? 1 : 2,
    );
  }
});

test("the forest uses 3 unpickable base meshes with thin instances", () => {
  meshes.length = 0;
  const forest = createForest(
    {} as Scene,
    [
      { q: 0, r: 0 },
      { q: 1, r: 0 },
    ],
    1,
    (tile) => ({ x: tile.q, z: tile.r }),
    noFloor,
  );
  expect(meshes).toHaveLength(3);
  for (const mesh of meshes) {
    expect(mesh.isPickable).toBe(false);
    expect(mesh.thinInstanceSetBuffer.mock.calls[0][0]).toBe("matrix");
  }
  // one trunk per tree
  const trunkBuffer = meshes[0].thinInstanceSetBuffer.mock.calls[0][1];
  expect(trunkBuffer).toHaveLength(10 * 16);
  expect(forest.getTreeCount({ q: 0, r: 0 })).toBe(5);
  expect(forest.getTreeCount({ q: 1, r: 0 })).toBe(5);
  expect(forest.getTreeCount({ q: 5, r: 5 })).toBe(0);
});

test("clearing a tile hides its trees and leaves other tiles alone", () => {
  meshes.length = 0;
  const forest = createForest(
    {} as Scene,
    [
      { q: 0, r: 0 },
      { q: 1, r: 0 },
    ],
    1,
    () => ({ x: 0, z: 0 }),
    noFloor,
  );
  forest.clearTile({ q: 0, r: 0 });
  expect(forest.getTreeCount({ q: 0, r: 0 })).toBe(0);
  expect(forest.getTreeCount({ q: 1, r: 0 })).toBe(5);
  const hidden = meshes.reduce(
    (sum, mesh) => sum + mesh.thinInstanceSetMatrixAt.mock.calls.length,
    0,
  );
  expect(hidden).toBe(10); // trunk and crown of 5 trees
  expect(meshes[0].thinInstanceBufferUpdated).toHaveBeenCalledWith("matrix");

  // clearing again or clearing an unknown tile does nothing
  forest.clearTile({ q: 0, r: 0 });
  forest.clearTile({ q: 9, r: 9 });
  const hiddenAfter = meshes.reduce(
    (sum, mesh) => sum + mesh.thinInstanceSetMatrixAt.mock.calls.length,
    0,
  );
  expect(hiddenAfter).toBe(10);
});

test("stands rewrite the trees of a tile only when its picture changes", () => {
  meshes.length = 0;
  const forest = createForest(
    {} as Scene,
    [{ q: 0, r: 0 }],
    1,
    () => ({ x: 0, z: 0 }),
    noFloor,
  );
  const writes = () =>
    meshes.reduce(
      (sum, mesh) => sum + mesh.thinInstanceSetMatrixAt.mock.calls.length,
      0,
    );
  forest.setStands({ q: 0, r: 0 }, 3, 0);
  expect(writes()).toBe(0);

  forest.setStands({ q: 0, r: 0 }, 2, 1);
  expect(forest.getTreeCount({ q: 0, r: 0 })).toBe(3);
  expect(forest.getSaplingCount({ q: 0, r: 0 })).toBe(1);
  expect(writes()).toBe(10);

  forest.setStands({ q: 0, r: 0 }, 2, 1);
  expect(writes()).toBe(10);

  forest.setStands({ q: 0, r: 0 }, 3, 0);
  expect(forest.getTreeCount({ q: 0, r: 0 })).toBe(5);
  expect(forest.getSaplingCount({ q: 0, r: 0 })).toBe(0);

  forest.setStands({ q: 8, r: 8 }, 0, 0);
  expect(forest.getSaplingCount({ q: 8, r: 8 })).toBe(0);
});

test("tiles added later get trees without moving the existing ones", () => {
  meshes.length = 0;
  const forest = createForest(
    {} as Scene,
    [{ q: 0, r: 0 }],
    1,
    (tile) => ({ x: tile.q, z: tile.r }),
    noFloor,
  );
  forest.setWeek(0);
  const winterConifer = colorBuffer(meshes[1])[0];
  forest.addTiles([
    { q: 1, r: 0 },
    { q: 2, r: 0 },
  ]);
  // the colors of the existing tile are kept, the new tiles start with the default
  const uploaded = meshes[1].thinInstanceSetBuffer.mock.calls
    .filter((call) => call[0] === "color")
    .pop()![1] as Float32Array;
  expect(uploaded[0]).toBeCloseTo(winterConifer);
  expect(forest.getTreeCount({ q: 1, r: 0 })).toBe(5);
  expect(forest.getTreeCount({ q: 2, r: 0 })).toBe(5);
  // matrices uploaded twice; the crowns also upload their colors twice
  expect(meshes[0].thinInstanceSetBuffer).toHaveBeenCalledTimes(2);
  expect(meshes[1].thinInstanceSetBuffer).toHaveBeenCalledTimes(4);
  expect(meshes[2].thinInstanceSetBuffer).toHaveBeenCalledTimes(4);
  // one trunk per tree of all three tiles
  expect(meshes[0].thinInstanceSetBuffer.mock.calls[1][1]).toHaveLength(
    15 * 16,
  );
  // the new trees behave like the old ones
  forest.setStands({ q: 2, r: 0 }, 1, 1);
  expect(forest.getTreeCount({ q: 2, r: 0 })).toBe(2);
});

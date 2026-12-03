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
import type { StandardMaterial } from "@babylonjs/core";

const NORMAL_TEXTURE = { normal: true };

function fakeFloor() {
  return { diffuseTexture: NORMAL_TEXTURE } as unknown as StandardMaterial & {
    diffuseTexture: unknown;
    diffuseColor: { r: number; g: number; b: number };
  };
}

test("a month sets colors, bare crowns and the floor without touching matrices", () => {
  meshes.length = 0;
  const floor = fakeFloor();
  const forest = createForest(
    {} as Scene,
    [{ q: 0, r: 0 }],
    1,
    () => ({ x: 0, z: 0 }),
    floor,
  );
  expect(forest.getSeason()).toEqual({
    month: undefined,
    deciduousVisible: true,
    snow: false,
  });
  const [, conifer, deciduous] = meshes as (FakeMesh & {
    material: { diffuseColor: { r: number } };
  })[];

  forest.setMonth(0);
  expect(forest.getSeason()).toEqual({
    month: 0,
    deciduousVisible: false,
    snow: true,
  });
  expect(deciduous.isVisible).toBe(false);
  expect(conifer.material.diffuseColor.r).toBe(0.75);
  expect(floor.diffuseTexture).toEqual({ snow: true });
  expect(floor.diffuseColor).toMatchObject({ r: 1, g: 1, b: 1 });

  forest.setMonth(3);
  expect(forest.getSeason()).toEqual({
    month: 3,
    deciduousVisible: true,
    snow: false,
  });
  expect(deciduous.material.diffuseColor.r).toBe(0.6);
  expect(conifer.material.diffuseColor.r).toBe(0.1);
  expect(floor.diffuseTexture).toBe(NORMAL_TEXTURE);

  // stands keep working in a bare month
  forest.setMonth(1);
  forest.setStands({ q: 0, r: 0 }, 2, 1);
  expect(forest.getTreeCount({ q: 0, r: 0 })).toBe(3);
  for (const mesh of meshes) {
    expect(mesh.thinInstanceSetBuffer).toHaveBeenCalledTimes(1);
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
    fakeFloor(),
  );
  expect(meshes).toHaveLength(3);
  for (const mesh of meshes) {
    expect(mesh.isPickable).toBe(false);
    expect(mesh.thinInstanceSetBuffer).toHaveBeenCalledTimes(1);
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
    fakeFloor(),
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
    fakeFloor(),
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

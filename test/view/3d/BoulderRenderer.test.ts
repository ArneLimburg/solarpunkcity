import { beforeEach, expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";

type FakeMesh = {
  name: string;
  isPickable: boolean;
  isVisible: boolean;
  material?: { backFaceCulling: boolean };
  matrices: Float32Array | null;
  colors: Float32Array | null;
  refreshed: number;
};

const meshes = vi.hoisted(() => [] as FakeMesh[]);

vi.mock("@babylonjs/core", async (importOriginal) => {
  const original = await importOriginal<typeof import("@babylonjs/core")>();
  class Mesh implements FakeMesh {
    isPickable = true;
    isVisible = true;
    material?: { backFaceCulling: boolean };
    matrices: Float32Array | null = null;
    colors: Float32Array | null = null;
    refreshed = 0;
    name: string;
    constructor(name: string) {
      this.name = name;
      meshes.push(this);
    }
    thinInstanceSetBuffer(kind: string, buffer: Float32Array | null) {
      if (kind === "matrix") this.matrices = buffer;
      else this.colors = buffer;
    }
    thinInstanceRefreshBoundingInfo() {
      this.refreshed++;
    }
  }
  class VertexData {
    applyToMesh() {}
  }
  class StandardMaterial {
    backFaceCulling = true;
  }
  return { ...original, Mesh, VertexData, StandardMaterial };
});

let renderer: import("../../../src/view/3d/BoulderRenderer").BoulderRenderer;
let board: typeof import("../../../src/engine/board");
let boulders: typeof import("../../../src/view/3d/boulders");

beforeEach(async () => {
  vi.resetModules();
  meshes.length = 0;
  board = await import("../../../src/engine/board");
  boulders = await import("../../../src/view/3d/boulders");
  const { createBoulderRenderer } = await import(
    "../../../src/view/3d/BoulderRenderer"
  );
  renderer = createBoulderRenderer({} as Scene);
});

test("all boulders are one not pickable mesh with one color per boulder", () => {
  expect(meshes).toHaveLength(1);
  expect(meshes[0].isPickable).toBe(false);
  expect(meshes[0].isVisible).toBe(true);
  const stats = renderer.getStats();
  const tiles = boulders.getMountainTiles();
  expect(stats.tiles).toBe(tiles.length);
  expect(stats.meshes).toBe(1);
  expect(stats.boulders).toBeGreaterThanOrEqual(3 * tiles.length);
  expect(stats.boulders).toBeLessThanOrEqual(6 * tiles.length);
  expect(stats.triangles / tiles.length).toBeLessThanOrEqual(200);
  expect(meshes[0].matrices).toHaveLength(stats.boulders * 16);
  expect(meshes[0].colors).toHaveLength(stats.boulders * 4);
});

test("a covered tile loses its boulders and gets them back", () => {
  const before = renderer.getStats();
  const tile = { q: 12, r: -31 };
  const count = boulders.getBoulders(tile).length;
  renderer.setCovered([tile], true);
  expect(renderer.getStats().tiles).toBe(before.tiles - 1);
  expect(renderer.getStats().boulders).toBe(before.boulders - count);
  renderer.setCovered([tile], false);
  expect(renderer.getStats()).toEqual(before);
  // a tile of the land has no boulders
  renderer.setCovered([{ q: 0, r: 0 }], false);
  renderer.setCovered([{ q: 0, r: 0 }], true);
  expect(renderer.getStats()).toEqual(before);
});

test("without boulders the mesh is hidden", () => {
  renderer.setCovered(boulders.getMountainTiles(), true);
  expect(renderer.getStats().boulders).toBe(0);
  expect(meshes[0].matrices).toBeNull();
  expect(meshes[0].colors).toBeNull();
  expect(meshes[0].isVisible).toBe(false);
});

test("a grown board gets boulders on its new mountain tiles", () => {
  const before = renderer.getStats();
  renderer.addTiles();
  expect(renderer.getStats()).toEqual(before);
  board.expandBoard();
  renderer.addTiles();
  expect(renderer.getStats().tiles).toBe(boulders.getMountainTiles().length);
  expect(renderer.getStats().tiles).toBeGreaterThan(before.tiles);
});

test("a mountain tile that holds a building gets no boulders when it is added", () => {
  const old = new Set(
    boulders.getMountainTiles().map((tile) => `${tile.q},${tile.r}`),
  );
  board.expandBoard();
  const added = boulders
    .getMountainTiles()
    .filter((tile) => !old.has(`${tile.q},${tile.r}`));
  board.setBuilding(added[0], { type: "Mine" } as never);
  renderer.addTiles();
  expect(renderer.getStats().tiles).toBe(
    boulders.getMountainTiles().length - 1,
  );
});

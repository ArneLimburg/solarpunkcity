import { expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";
import { createTrailRenderer } from "../../../src/view/3d/TrailRenderer";
import { TRAIL_WIDTH } from "../../../src/view/3d/trailGeometry";
import { NARROW_TRAIL_RGB } from "../../../src/view/3d/groundColors";

type FakeMesh = {
  name: string;
  material?: { diffuseColor: unknown; zOffset: number };
  vertexData?: { positions: number[] };
  isPickable: boolean;
  thinInstanceCount: number;
  buffer?: Float32Array;
  thinInstanceSetBuffer: (
    kind: string,
    buffer: Float32Array,
    stride: number,
    staticBuffer: boolean,
  ) => void;
  isEnabled: () => boolean;
};

const meshes = vi.hoisted(() => [] as unknown[]);

vi.mock("@babylonjs/core", async () => {
  const actual =
    await vi.importActual<typeof import("@babylonjs/core")>("@babylonjs/core");
  class Mesh {
    name: string;
    isPickable = true;
    thinInstanceCount = 0;
    material?: unknown;
    vertexData?: unknown;
    buffer?: Float32Array;
    constructor(name: string) {
      this.name = name;
      meshes.push(this);
    }
    thinInstanceSetBuffer(_kind: string, buffer: Float32Array) {
      this.buffer = buffer;
    }
    isEnabled() {
      return true;
    }
  }
  class VertexData {
    positions: number[] = [];
    applyToMesh(mesh: Mesh) {
      mesh.vertexData = this;
    }
  }
  class StandardMaterial {
    diffuseColor: unknown;
    zOffset = 0;
  }
  return { ...actual, Mesh, VertexData, StandardMaterial };
});

test("one thin-instanced mesh per level shows the trails of its level", () => {
  const renderer = createTrailRenderer({} as Scene);
  const [narrow, wide] = meshes as FakeMesh[];
  expect(narrow.name).toBe("trail_narrow");
  expect(wide.name).toBe("trail_wide");
  expect(narrow.isPickable).toBe(false);
  expect(narrow.material!.zOffset).toBeLessThan(0);
  expect(narrow.material!.diffuseColor).toMatchObject({
    r: NARROW_TRAIL_RGB[0],
  });
  expect(Math.max(...narrow.vertexData!.positions)).toBeGreaterThan(0);
  expect(renderer.getStats()).toEqual({ narrow: 0, wide: 0, meshes: 2 });

  renderer.setTrails([
    { edge: "0,0|1,0", wear: 4, level: "narrow" },
    { edge: "0,0|0,1", wear: 20, level: "wide" },
    { edge: "1,0|0,1", wear: 20, level: "wide" },
    { edge: "0,0|-1,1", wear: 0.1, level: "none" },
  ]);
  expect(renderer.getStats()).toEqual({ narrow: 1, wide: 2, meshes: 2 });
  expect(narrow.thinInstanceCount).toBe(1);
  expect(wide.thinInstanceCount).toBe(2);
  expect(wide.buffer).toHaveLength(32);
  // translation of the first narrow instance: the middle of the edge, above the ground
  expect(narrow.buffer![12]).toBeCloseTo(Math.sqrt(3) / 2);
  expect(narrow.buffer![13]).toBeGreaterThan(0.1);
  expect(narrow.buffer![14]).toBeCloseTo(0);
  expect(TRAIL_WIDTH.narrow).toBeLessThan(TRAIL_WIDTH.wide);

  renderer.setTrails([]);
  expect(renderer.getStats()).toEqual({ narrow: 0, wide: 0, meshes: 2 });
});

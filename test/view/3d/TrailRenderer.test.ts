import { expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";
import { createTrailRenderer } from "../../../src/view/3d/TrailRenderer";
import { TRAIL_WIDTH } from "../../../src/view/3d/trailGeometry";
import {
  BIKE_PATH_LINE_RGB,
  BIKE_PATH_RGB,
  NARROW_TRAIL_RGB,
} from "../../../src/view/3d/groundColors";

type FakeMesh = {
  name: string;
  material?: { diffuseColor: unknown; zOffset: number };
  vertexData?: { positions: number[]; colors?: number[] };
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
  const [narrow, wide, bikePath] = meshes as FakeMesh[];
  expect(narrow.name).toBe("trail_narrow");
  expect(wide.name).toBe("trail_wide");
  expect(narrow.isPickable).toBe(false);
  expect(narrow.material!.zOffset).toBeLessThan(0);
  expect(narrow.material!.diffuseColor).toMatchObject({
    r: NARROW_TRAIL_RGB[0],
  });
  expect(Math.max(...narrow.vertexData!.positions)).toBeGreaterThan(0);
  expect(renderer.getStats()).toEqual({
    narrow: 0,
    wide: 0,
    bikePath: 0,
    meshes: 3,
  });
  expect(bikePath.name).toBe("trail_bikePath");
  // surface and center line have their own vertex colors, no extra draw call
  const colors = bikePath.vertexData!.colors!;
  expect(colors).toHaveLength((bikePath.vertexData!.positions.length / 3) * 4);
  expect(colors.slice(0, 3)).toEqual(BIKE_PATH_RGB);
  expect(colors.slice(-4, -1)).toEqual(BIKE_PATH_LINE_RGB);
  expect(narrow.vertexData!.colors).toBeUndefined();

  renderer.setTrails([
    { edge: "0,0|1,0", wear: 4, level: "narrow" },
    { edge: "0,0|0,1", wear: 20, level: "wide" },
    { edge: "1,0|0,1", wear: 20, level: "wide" },
    { edge: "1,0|1,-1", wear: 40, level: "bikePath" },
    { edge: "0,0|-1,1", wear: 0.1, level: "none" },
  ]);
  expect(renderer.getStats()).toEqual({
    narrow: 1,
    wide: 2,
    bikePath: 1,
    meshes: 3,
  });
  expect(narrow.thinInstanceCount).toBe(1);
  expect(wide.thinInstanceCount).toBe(2);
  expect(bikePath.thinInstanceCount).toBe(1);
  expect(wide.buffer).toHaveLength(32);
  // translation of the first narrow instance: the middle of the edge, above the ground
  expect(narrow.buffer![12]).toBeCloseTo(Math.sqrt(3) / 2);
  expect(narrow.buffer![13]).toBeGreaterThan(0.1);
  expect(narrow.buffer![14]).toBeCloseTo(0);
  expect(TRAIL_WIDTH.narrow).toBeLessThan(TRAIL_WIDTH.wide);

  renderer.setTrails([]);
  expect(renderer.getStats()).toEqual({
    narrow: 0,
    wide: 0,
    bikePath: 0,
    meshes: 3,
  });
});

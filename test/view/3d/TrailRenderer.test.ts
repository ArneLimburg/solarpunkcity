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
  material?: { diffuseColor: unknown; zOffset: number; zOffsetUnits: number };
  vertexData?: { positions: number[]; colors?: number[] };
  isPickable: boolean;
  position: { y: number };
  isEnabled: () => boolean;
};

const meshes = vi.hoisted(() => [] as unknown[]);

vi.mock("@babylonjs/core", async () => {
  const actual =
    await vi.importActual<typeof import("@babylonjs/core")>("@babylonjs/core");
  class Mesh {
    name: string;
    isPickable = true;
    position = { y: 0 };
    material?: unknown;
    vertexData?: unknown;
    constructor(name: string) {
      this.name = name;
      meshes.push(this);
    }
    isEnabled() {
      return true;
    }
  }
  class VertexData {
    positions: number[] = [];
    colors?: number[];
    applyToMesh(mesh: Mesh) {
      mesh.vertexData = this;
    }
  }
  class StandardMaterial {
    diffuseColor: unknown;
    zOffset = 1;
    zOffsetUnits = 0;
  }
  return { ...actual, Mesh, VertexData, StandardMaterial };
});

test("one merged mesh per level shows the trails of its level", () => {
  const renderer = createTrailRenderer({} as Scene);
  const [narrow, wide, bikePath] = meshes as FakeMesh[];
  expect(narrow.name).toBe("trail_narrow");
  expect(wide.name).toBe("trail_wide");
  expect(narrow.isPickable).toBe(false);
  expect(narrow.material!.zOffset).toBe(0);
  expect(narrow.material!.zOffsetUnits).toBeLessThan(0);
  expect(narrow.material!.diffuseColor).toMatchObject({
    r: NARROW_TRAIL_RGB[0],
  });
  expect(narrow.vertexData!.positions).toHaveLength(9);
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
  // one merged geometry per level, above the ground
  expect(narrow.position.y).toBeGreaterThan(0.1);
  expect(narrow.vertexData!.positions.length).toBeGreaterThan(9);
  expect(wide.vertexData!.positions.length).toBeGreaterThan(9);
  // the center line of the bike path has its own vertex colors
  expect(bikePath.vertexData!.colors!.slice(-4, -1)).toEqual(
    BIKE_PATH_LINE_RGB,
  );
  expect(TRAIL_WIDTH.narrow).toBeLessThan(TRAIL_WIDTH.wide);
  // the higher level lies higher and has the stronger depth bias
  const layers = renderer.getLayers();
  expect(layers.wide.y).toBeGreaterThan(layers.narrow.y);
  expect(layers.bikePath.y).toBeGreaterThan(layers.wide.y);
  expect(layers.wide.zOffsetUnits).toBeLessThan(layers.narrow.zOffsetUnits);
  expect(layers.bikePath.zOffsetUnits).toBeLessThan(layers.wide.zOffsetUnits);
  expect(layers.bikePath.zOffset).toBe(0);

  renderer.setTrails([]);
  expect(renderer.getStats()).toEqual({
    narrow: 0,
    wide: 0,
    bikePath: 0,
    meshes: 3,
  });
});

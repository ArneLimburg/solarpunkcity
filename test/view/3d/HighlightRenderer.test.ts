import { expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";

type FakeMesh = {
  name: string;
  options: { shape: unknown[] };
  material?: {
    diffuseColor: { r: number; g: number; b: number };
    emissiveColor: { r: number };
    alpha: number;
    zOffset: number;
  };
  isPickable: boolean;
  enabled: boolean;
  buffer?: Float32Array;
  setEnabled: (enabled: boolean) => void;
  isEnabled: () => boolean;
  thinInstanceSetBuffer: (
    kind: string,
    data: Float32Array,
    stride: number,
    isStatic: boolean,
  ) => void;
};

const created = vi.hoisted(() => [] as unknown[]);

vi.mock("@babylonjs/core", async () => {
  const actual =
    await vi.importActual<typeof import("@babylonjs/core")>("@babylonjs/core");
  const MeshBuilder = {
    CreatePolygon: (name: string, options: { shape: unknown[] }) => {
      const mesh = {
        name,
        options,
        isPickable: true,
        enabled: true,
        buffer: undefined as Float32Array | undefined,
        setEnabled(enabled: boolean) {
          this.enabled = enabled;
        },
        isEnabled() {
          return this.enabled;
        },
        thinInstanceSetBuffer(_kind: string, data: Float32Array) {
          this.buffer = data;
        },
      };
      created.push(mesh);
      return mesh;
    },
  };
  class StandardMaterial {
    alpha = 1;
    zOffset = 0;
  }
  return { ...actual, MeshBuilder, StandardMaterial };
});

import { createHighlightRenderer } from "../../../src/view/3d/HighlightRenderer";
import { hexToPixel } from "../../../src/engine/hexGeometry";
import { placeBuilding } from "../../../src/engine/board";
import { BuildingDefinition } from "../../../src/engine/gameDefinitions";

function setup() {
  const callbacks: (() => void)[] = [];
  const scene = {
    onBeforeRenderObservable: {
      add: (callback: () => void) => callbacks.push(callback),
    },
  } as unknown as Scene;
  const state = { reduced: false, time: 0 };
  const renderer = createHighlightRenderer(
    scene,
    () => state.reduced,
    () => state.time,
  );
  const mesh = created[created.length - 1] as FakeMesh;
  return { renderer, mesh, state, frame: () => callbacks.forEach((c) => c()) };
}

test("one flat red mesh with a thin instance per marked tile", () => {
  const { renderer, mesh } = setup();
  expect(mesh.name).toBe("highlight");
  expect(mesh.isPickable).toBe(false);
  // rounded corners: more points than a plain hexagon
  expect(mesh.options.shape.length).toBeGreaterThan(6);
  expect(mesh.material!.diffuseColor).toMatchObject({ r: 0.9, g: 0.2, b: 0.2 });
  expect(mesh.material!.emissiveColor.r).toBeGreaterThan(0);
  expect(mesh.material!.zOffset).toBeLessThan(0);
  expect(renderer.getStats()).toMatchObject({
    centers: [],
    tiles: 0,
    meshes: 0,
  });

  // footprints of size 1, 7 and 19: still one mesh, one instance per tile
  const small = { q: 5, r: 0 };
  const medium = { q: -8, r: 3 };
  const large = { q: 0, r: -9 };
  placeBuilding(small, BuildingDefinition.Sawmill);
  placeBuilding(medium, BuildingDefinition.LargeSchool);
  placeBuilding(large, BuildingDefinition.Stadium);
  renderer.setCenters([small, medium, large]);
  expect(renderer.getStats()).toMatchObject({
    centers: [small, medium, large],
    tiles: 27,
    meshes: 1,
  });
  expect(mesh.buffer).toHaveLength(27 * 16);
  // the translation of the first instance is the first tile, above the ground
  const { x, z } = hexToPixel(small.q, small.r);
  expect(mesh.buffer![12]).toBeCloseTo(x);
  expect(mesh.buffer![13]).toBeGreaterThan(0);
  expect(mesh.buffer![14]).toBeCloseTo(z);

  // the same mesh is reused; nothing marked hides it
  renderer.setCenters([small]);
  expect(created).toHaveLength(1);
  expect(renderer.getStats()).toMatchObject({ tiles: 1, meshes: 1 });
  renderer.setCenters([]);
  expect(renderer.getStats()).toMatchObject({
    centers: [],
    tiles: 0,
    meshes: 0,
  });
});

test("the opacity pulses in the render loop and stands still with reduced motion", () => {
  const { renderer, state, frame } = setup();
  const alphas = new Set<number>();
  for (const time of [0, 750, 1500, 2250]) {
    state.time = time;
    frame();
    alphas.add(renderer.getStats().alpha);
  }
  expect(alphas.size).toBeGreaterThan(1);
  expect(Math.max(...alphas)).toBeLessThanOrEqual(0.6 + 1e-9);
  expect(Math.min(...alphas)).toBeGreaterThanOrEqual(0.35 - 1e-9);

  state.reduced = true;
  alphas.clear();
  for (const time of [0, 750, 1500, 2250]) {
    state.time = time;
    frame();
    alphas.add(renderer.getStats().alpha);
  }
  expect(alphas.size).toBe(1);
});

import { expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";

type FakeMesh = {
  name: string;
  isPickable: boolean;
  enabled: boolean;
  buffers: Record<string, { data: Float32Array; stride: number }>;
};

const created = vi.hoisted(() => [] as unknown[]);

vi.mock("@babylonjs/core", async () => {
  const actual =
    await vi.importActual<typeof import("@babylonjs/core")>("@babylonjs/core");
  const MeshBuilder = {
    CreatePolygon: (name: string) => {
      const mesh = {
        name,
        isPickable: true,
        enabled: true,
        buffers: {} as Record<string, unknown>,
        setEnabled(enabled: boolean) {
          this.enabled = enabled;
        },
        isEnabled() {
          return this.enabled;
        },
        thinInstanceSetBuffer(
          kind: string,
          data: Float32Array,
          stride: number,
        ) {
          this.buffers[kind] = { data, stride };
        },
      };
      created.push(mesh);
      return mesh;
    },
  };
  class StandardMaterial {}
  return { ...actual, MeshBuilder, StandardMaterial };
});

import { createNetworkTintRenderer } from "../../../src/view/3d/NetworkTintRenderer";
import { NETWORK_COLORS } from "../../../src/view/3d/networkTint";

test("the tint is one mesh with a color per instance, however many networks", () => {
  const renderer = createNetworkTintRenderer({} as Scene);
  const mesh = created[0] as FakeMesh;
  expect(created).toHaveLength(1);
  expect(mesh.isPickable).toBe(false);
  expect(renderer.getStats()).toEqual({ tiles: 0, colors: [], meshes: 0 });

  renderer.setTiles([
    { q: 0, r: 0, color: 0 },
    { q: 1, r: 0, color: 0 },
    { q: 5, r: 0, color: 1 },
  ]);
  expect(renderer.getStats()).toEqual({ tiles: 3, colors: [0, 1], meshes: 1 });
  expect(mesh.buffers.matrix.data).toHaveLength(3 * 16);
  expect(mesh.buffers.color.stride).toBe(4);
  expect(Array.from(mesh.buffers.color.data.slice(8, 12))).toEqual(
    [...NETWORK_COLORS[1], 1].map((value) => Math.fround(value)),
  );

  renderer.setTiles([]);
  expect(renderer.getStats()).toEqual({ tiles: 0, colors: [], meshes: 0 });
  expect(created).toHaveLength(1);
});

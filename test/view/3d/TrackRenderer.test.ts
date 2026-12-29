import { expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";
import { createTrackRenderer } from "../../../src/view/3d/TrackRenderer";

type FakeMesh = {
  name: string;
  isPickable: boolean;
  enabled: boolean;
  vertexData?: { positions: number[] };
};

const meshes = vi.hoisted(() => [] as unknown[]);

vi.mock("@babylonjs/core", async () => {
  const actual =
    await vi.importActual<typeof import("@babylonjs/core")>("@babylonjs/core");
  class Mesh {
    name: string;
    isPickable = true;
    enabled = true;
    position = { y: 0 };
    vertexData?: unknown;
    constructor(name: string) {
      this.name = name;
      meshes.push(this);
    }
    setEnabled(enabled: boolean) {
      this.enabled = enabled;
    }
  }
  class VertexData {
    positions: number[] = [];
    applyToMesh(mesh: Mesh) {
      mesh.vertexData = this;
    }
  }
  class StandardMaterial {}
  return { ...actual, Mesh, VertexData, StandardMaterial };
});

const shape = (q: number, mask: number, station = false, bridge = false) => ({
  tile: { q, r: 0 },
  mask,
  station,
  bridge,
});

test("all tracks are one merged mesh that is rebuilt only when the shapes change", () => {
  const renderer = createTrackRenderer({} as Scene, 1);
  const [mesh] = meshes as FakeMesh[];
  expect(mesh.isPickable).toBe(false);
  expect(renderer.getStats()).toMatchObject({ tiles: 0, meshes: 0 });

  const tracks = [
    shape(0, 1, true),
    shape(1, 0b001001),
    shape(2, 8, false, true),
  ];
  renderer.setTracks(tracks);
  const stats = renderer.getStats();
  expect(stats).toMatchObject({ tiles: 3, meshes: 1, shapes: 3 });
  expect(stats.maxTriangles).toBeGreaterThan(0);
  expect(stats.maxTriangles).toBeLessThanOrEqual(1000);
  expect(stats.triangles).toBeGreaterThan(stats.maxTriangles);
  const shown = mesh.vertexData;
  expect(shown!.positions.length).toBeGreaterThan(0);
  expect(mesh.enabled).toBe(true);

  // the same tracks: nothing is rebuilt
  renderer.setTracks(tracks.map((t) => ({ ...t })));
  expect(mesh.vertexData).toBe(shown);

  // a neighbor appears: the shape changes, known shapes are reused
  renderer.setTracks([
    shape(0, 1, true),
    shape(1, 0b001001),
    shape(2, 0b001001),
  ]);
  expect(mesh.vertexData).not.toBe(shown);
  expect(renderer.getStats()).toMatchObject({ tiles: 3, shapes: 3 });

  renderer.setTracks([]);
  expect(renderer.getStats()).toMatchObject({
    tiles: 0,
    meshes: 0,
    maxTriangles: 0,
  });
  expect(mesh.enabled).toBe(false);
});

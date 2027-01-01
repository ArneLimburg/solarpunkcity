import { expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";
import { createCableRenderer } from "../../../src/view/3d/CableRenderer";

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
    isEnabled() {
      return this.enabled;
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

test("all cables are one merged mesh, rebuilt only when the pylons change", () => {
  const renderer = createCableRenderer({} as Scene);
  const [mesh] = meshes as FakeMesh[];
  expect(meshes).toHaveLength(1);
  expect(mesh.isPickable).toBe(false);
  expect(renderer.getStats()).toEqual({
    cables: 0,
    groundCables: 0,
    meshes: 0,
  });

  renderer.setPylons([
    { q: 0, r: 0 },
    { q: 2, r: 0 },
    { q: 4, r: 0 },
  ]);
  expect(renderer.getStats()).toEqual({
    cables: 2,
    groundCables: 0,
    meshes: 1,
  });
  const shown = mesh.vertexData;
  expect(shown!.positions.length).toBeGreaterThan(0);

  // the same pylons: nothing is rebuilt
  renderer.setPylons([
    { q: 0, r: 0 },
    { q: 2, r: 0 },
    { q: 4, r: 0 },
  ]);
  expect(mesh.vertexData).toBe(shown);

  // a pylon demolished: one cable left
  renderer.setPylons([
    { q: 0, r: 0 },
    { q: 2, r: 0 },
  ]);
  expect(renderer.getStats()).toEqual({
    cables: 1,
    groundCables: 0,
    meshes: 1,
  });

  renderer.setPylons([{ q: 0, r: 0 }]);
  expect(renderer.getStats()).toEqual({
    cables: 0,
    groundCables: 0,
    meshes: 0,
  });
});

test("ground cables are part of the same mesh", () => {
  const renderer = createCableRenderer({} as Scene, true);
  const mesh = meshes[meshes.length - 1] as FakeMesh;
  const ground = { from: { q: 0, r: 0 }, to: { q: 1, r: 0 } };
  renderer.setCables([], [ground]);
  expect(renderer.getStats()).toEqual({
    cables: 0,
    groundCables: 1,
    meshes: 1,
  });
  const shown = mesh.vertexData;
  expect(shown!.positions.length).toBeGreaterThan(0);
  renderer.setCables([], [ground]);
  expect(mesh.vertexData).toBe(shown);
  renderer.setCables([{ from: { q: 0, r: 0 }, to: { q: 2, r: 0 } }], [ground]);
  expect(mesh.vertexData!.positions.length).toBeGreaterThan(
    shown!.positions.length,
  );
  expect(renderer.getStats().meshes).toBe(1);
});

test("the preview shows exactly the given cables in a mesh of its own", () => {
  const renderer = createCableRenderer({} as Scene, true);
  const mesh = meshes[meshes.length - 1] as FakeMesh;
  expect(mesh.name).toBe("cable-preview");
  const cable = { from: { q: 0, r: 0 }, to: { q: 2, r: 0 } };
  renderer.setCables([cable]);
  expect(renderer.getStats()).toEqual({
    cables: 1,
    groundCables: 0,
    meshes: 1,
  });
  const shown = mesh.vertexData;
  renderer.setCables([cable]);
  expect(mesh.vertexData).toBe(shown);
  renderer.setCables([]);
  expect(renderer.getStats()).toEqual({
    cables: 0,
    groundCables: 0,
    meshes: 0,
  });
});

test("sea cables use their own points, in a mesh of their own, also in the preview", () => {
  const cable = { from: { q: 0, r: 0 }, to: { q: 2, r: 0 } };
  const getPoints = vi.fn((): [number, number, number][] => [
    [0, -0.1, 0],
    [1, -0.1, 0],
  ]);
  const sea = createCableRenderer({} as Scene, false, getPoints);
  expect((meshes[meshes.length - 1] as FakeMesh).name).toBe("sea-cables");
  // nothing shown yet: nothing to rebuild
  sea.refresh();
  expect(sea.getStats()).toEqual({ cables: 0, groundCables: 0, meshes: 0 });
  sea.setCables([cable]);
  expect(getPoints).toHaveBeenCalledWith(cable);
  expect(sea.getStats()).toEqual({ cables: 1, groundCables: 0, meshes: 1 });
  // the points changed (another coast): the same cables are built again
  const mesh = meshes[meshes.length - 1] as FakeMesh;
  const shown = mesh.vertexData;
  sea.refresh();
  expect(mesh.vertexData).not.toBe(shown);
  expect(sea.getStats()).toEqual({ cables: 1, groundCables: 0, meshes: 1 });
  createCableRenderer({} as Scene, true, getPoints);
  expect((meshes[meshes.length - 1] as FakeMesh).name).toBe(
    "sea-cable-preview",
  );
});

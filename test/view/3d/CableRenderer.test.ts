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
  expect(renderer.getStats()).toEqual({ cables: 0, meshes: 0 });

  renderer.setPylons([
    { q: 0, r: 0 },
    { q: 2, r: 0 },
    { q: 4, r: 0 },
  ]);
  expect(renderer.getStats()).toEqual({ cables: 2, meshes: 1 });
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
  expect(renderer.getStats()).toEqual({ cables: 1, meshes: 1 });

  renderer.setPylons([{ q: 0, r: 0 }]);
  expect(renderer.getStats()).toEqual({ cables: 0, meshes: 0 });
});

test("the preview shows exactly the given cables in a mesh of its own", () => {
  const renderer = createCableRenderer({} as Scene, true);
  const mesh = meshes[meshes.length - 1] as FakeMesh;
  expect(mesh.name).toBe("cable-preview");
  const cable = { from: { q: 0, r: 0 }, to: { q: 2, r: 0 } };
  renderer.setCables([cable]);
  expect(renderer.getStats()).toEqual({ cables: 1, meshes: 1 });
  const shown = mesh.vertexData;
  renderer.setCables([cable]);
  expect(mesh.vertexData).toBe(shown);
  renderer.setCables([]);
  expect(renderer.getStats()).toEqual({ cables: 0, meshes: 0 });
});

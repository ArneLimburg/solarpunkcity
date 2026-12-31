import { expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";

vi.mock("@babylonjs/core", () => {
  class StandardMaterial {
    alpha = 1;
  }
  class Color3 {
    static Black = () => ({});
  }
  class TransformNode {
    enabled = true;
    position = {
      x: 0,
      y: 0,
      z: 0,
      set(x: number, y: number, z: number) {
        Object.assign(this, { x, y, z });
      },
    };
    rotation = { y: 0 };
    setEnabled(enabled: boolean) {
      this.enabled = enabled;
    }
  }
  class Vector3 {
    x: number;
    y: number;
    z: number;
    constructor(x = 0, y = 0, z = 0) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
  }
  return { StandardMaterial, Color3, TransformNode, Vector3 };
});

import { hexToPixel } from "../../../src/engine/hexGeometry";
import { createHologram } from "../../../src/view/3d/Hologram";
import type { FarmRenderer } from "../../../src/view/3d/FarmRenderer";
import type { WoodStorageRenderer } from "../../../src/view/3d/WoodStorageRenderer";

type FakeClone = {
  isVisible: boolean;
  isPickable: boolean;
  material?: unknown;
};

function fakeTemplate(name: string) {
  const clones: FakeClone[] = [];
  return {
    name,
    clones,
    clone: vi.fn(() => {
      const clone: FakeClone = { isVisible: false, isPickable: true };
      clones.push(clone);
      return clone;
    }),
  };
}

function setup() {
  const farmTemplate = fakeTemplate("Farm");
  const storageTemplate = fakeTemplate("Storage");
  const farms = {
    getMeshes: vi.fn(() => [farmTemplate]),
  } as unknown as FarmRenderer;
  const woodStorage = {
    meshes: [storageTemplate],
  } as unknown as WoodStorageRenderer;
  const hologram = createHologram({} as Scene, farms, woodStorage);
  return { farms, farmTemplate, storageTemplate, hologram };
}

test("the hologram clones the model once and follows the tile", () => {
  const { farms, farmTemplate, hologram } = setup();
  hologram.update("Farm", { q: 1, r: 0 });
  hologram.update("Farm", { q: 2, r: 0 });
  expect(farms.getMeshes).toHaveBeenCalledTimes(1);
  expect(farmTemplate.clone).toHaveBeenCalledTimes(1);
  expect(farmTemplate.clones[0]).toMatchObject({
    isVisible: true,
    isPickable: false,
  });
  expect(farmTemplate.clones[0].material).toMatchObject({ alpha: 0.45 });
});

test("a triangle hologram stands on the middle of its three tiles", () => {
  const { farmTemplate, hologram } = setup();
  const roots: {
    position: { x: number; z: number };
    rotation: { y: number };
  }[] = [];
  farmTemplate.clone.mockImplementation(((_name: string, root: never) => {
    roots.push(root);
    return { isVisible: false, isPickable: true };
  }) as never);
  hologram.update("Farm", { q: 0, r: 0 }, "down");
  const root = roots[0];
  const a = hexToPixel(0, 0);
  const b = hexToPixel(1, 0);
  const c = hexToPixel(0, 1);
  expect(root.position.x).toBeCloseTo((a.x + b.x + c.x) / 3);
  expect(root.position.z).toBeCloseTo((a.z + b.z + c.z) / 3);
  expect(root.rotation.y).toBe(0);
  hologram.update("Farm", { q: 0, r: 0 }, "up");
  expect(root.rotation.y).toBe(Math.PI);
});

test("the hologram of the wood storage uses the log meshes", () => {
  const { storageTemplate, hologram } = setup();
  hologram.update("WoodStorage", { q: 0, r: 0 });
  expect(storageTemplate.clone).toHaveBeenCalledTimes(1);
});

test("types without a model get an empty hologram", () => {
  const { farms, hologram } = setup();
  hologram.update("Forest", { q: 0, r: 0 });
  expect(farms.getMeshes).not.toHaveBeenCalled();
});

test("the hologram hides without type or tile and switches types", () => {
  const { farmTemplate, storageTemplate, hologram } = setup();
  hologram.update("Farm", { q: 1, r: 0 });
  hologram.update("WoodStorage", { q: 1, r: 0 });
  hologram.update(undefined, { q: 1, r: 0 });
  hologram.update("WoodStorage", null);
  hologram.update(undefined, null);
  // switching back and forth reuses the cached models
  hologram.update("Farm", { q: 1, r: 0 });
  expect(farmTemplate.clone).toHaveBeenCalledTimes(1);
  expect(storageTemplate.clone).toHaveBeenCalledTimes(1);
});

test("the solar field shows the panels of one field on a free field of a farm", async () => {
  const board = await import("../../../src/engine/board");
  const definitions = await import("../../../src/engine/gameDefinitions");
  const game = await import("../../../src/game/game");
  game.unlockAll();
  board.placeBuilding({ q: 2, r: 5 }, definitions.BuildingDefinition.Farm);
  const fieldTemplate = fakeTemplate("Field");
  const otherTemplate = fakeTemplate("SolarField");
  const getMeshes = vi.fn((_type: string, skin?: string) =>
    skin === "field" ? [fieldTemplate] : [otherTemplate],
  );
  const hologram = createHologram(
    {} as Scene,
    { getMeshes } as unknown as FarmRenderer,
    { meshes: [] } as unknown as WoodStorageRenderer,
  );
  hologram.update("SolarField", { q: 3, r: 5 });
  expect(getMeshes).toHaveBeenCalledWith("Farm", "field");
  expect(fieldTemplate.clone).toHaveBeenCalledTimes(1);
  // the center of the farm is no field: no blueprint
  hologram.update("SolarField", { q: 2, r: 5 });
  expect(fieldTemplate.clone).toHaveBeenCalledTimes(1);
  // elsewhere the solar field is shown as before
  hologram.update("SolarField", { q: 20, r: -10 });
  expect(otherTemplate.clone).toHaveBeenCalledTimes(1);
});

test("a facility shows its own model on a wing of a house", async () => {
  const board = await import("../../../src/engine/board");
  const definitions = await import("../../../src/engine/gameDefinitions");
  const game = await import("../../../src/game/game");
  game.unlockAll();
  board.placeBuilding({ q: 2, r: 5 }, definitions.BuildingDefinition.HighRise);
  const shopTemplate = fakeTemplate("Supermarket");
  const getMeshes = vi.fn(() => [shopTemplate]);
  const hologram = createHologram(
    {} as Scene,
    { getMeshes } as unknown as FarmRenderer,
    { meshes: [] } as unknown as WoodStorageRenderer,
  );
  hologram.update("Supermarket", { q: 3, r: 5 });
  expect(getMeshes).toHaveBeenCalledWith("Supermarket");
  expect(shopTemplate.clone).toHaveBeenCalledTimes(1);
});

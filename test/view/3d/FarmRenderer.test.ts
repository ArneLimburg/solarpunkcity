import { expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";

type FakeInstance = {
  position: { set: ReturnType<typeof vi.fn> };
  rotation: { y: number };
  isPickable: boolean;
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  dispose: ReturnType<typeof vi.fn>;
};
type FakeMesh = {
  name: string;
  isVisible: boolean;
  isPickable: boolean;
  material?: { alpha: number };
  colors?: number[];
  instances: FakeInstance[];
};

const meshes: FakeMesh[] = [];

vi.mock("@babylonjs/core", () => {
  class Mesh implements FakeMesh {
    isVisible = true;
    isPickable = true;
    material?: { alpha: number };
    colors?: number[];
    instances: FakeInstance[] = [];
    name: string;
    constructor(name: string) {
      this.name = name;
      meshes.push(this);
    }
    createInstance() {
      const instance: FakeInstance = {
        position: { set: vi.fn() },
        rotation: { y: 0 },
        isPickable: true,
        enabled: true,
        setEnabled(enabled: boolean) {
          instance.enabled = enabled;
        },
        dispose: vi.fn(),
      };
      this.instances.push(instance);
      return instance;
    }
  }
  class VertexData {
    colors?: number[];
    applyToMesh = vi.fn((mesh: { colors?: number[] }) => {
      mesh.colors = this.colors;
    });
  }
  class StandardMaterial {
    alpha = 1;
    emissiveColor?: unknown;
    disableLighting = false;
  }
  class Color3 {
    static Black = () => ({});
    static White = () => ({ white: true });
  }
  return { Mesh, VertexData, StandardMaterial, Color3 };
});

import {
  createFarmRenderer,
  isModelType,
} from "../../../src/view/3d/FarmRenderer";
import { PREVIEW_CAMERA_NAME } from "../../../src/view/3d/settlerPreview";

// a scene whose camera is at the given distance above the origin
function createScene() {
  const frames: (() => void)[] = [];
  const camera: {
    name: string;
    position: { x: number; y: number; z: number };
  } = { name: "main", position: { x: 0, y: 0.1, z: 0 } };
  const state = { activeCamera: camera as typeof camera | null };
  const scene = {
    get activeCamera() {
      return state.activeCamera;
    },
    onBeforeRenderObservable: {
      add: (frame: () => void) => frames.push(frame),
    },
  } as unknown as Scene;
  return {
    scene,
    camera,
    state,
    // renders a frame with the camera at the distance from the tile at the origin
    frame: (distance: number) => {
      camera.position.y = 0.1 + distance;
      frames.forEach((callback) => callback());
    },
  };
}

test("a model switches to its far model from 60 units and back below 55", () => {
  meshes.length = 0;
  const { scene, frame } = createScene();
  const model = createFarmRenderer(scene, 1).create("Farm", { x: 0, z: 0 });
  const [full] = meshes;
  expect(model.lod).toBe("full");
  expect(meshes).toHaveLength(1);

  frame(59);
  expect(model.lod).toBe("full");
  frame(60);
  expect(model.lod).toBe("far");
  const far = meshes.find((mesh) => mesh.name === "FarmFar")!;
  expect(far.material?.alpha).toBe(1);
  expect(full.instances[0].enabled).toBe(false);
  expect(far.instances[0].enabled).toBe(true);

  // between 55 and 60 the level stays
  frame(57);
  expect(model.lod).toBe("far");
  frame(54);
  expect(model.lod).toBe("full");
  expect(full.instances[0].enabled).toBe(true);
  expect(far.instances[0].enabled).toBe(false);
  // the far mesh is built once
  frame(90);
  expect(meshes.filter((mesh) => mesh.name === "FarmFar")).toHaveLength(1);
  expect(far.instances).toHaveLength(1);

  model.dispose();
  expect(far.instances[0].dispose).toHaveBeenCalled();
  expect(full.instances[0].dispose).toHaveBeenCalled();
  // a disposed model is no longer switched
  frame(10);
  expect(model.lod).toBe("far");
});

test("the settler preview camera and a missing camera do not switch the level", () => {
  meshes.length = 0;
  const { scene, frame, state, camera } = createScene();
  const model = createFarmRenderer(scene, 1).create("Farm", { x: 0, z: 0 });
  camera.name = PREVIEW_CAMERA_NAME;
  frame(90);
  expect(model.lod).toBe("full");
  state.activeCamera = null;
  frame(90);
  expect(model.lod).toBe("full");
});

test("a stadium shows the far model of its current skin only", () => {
  meshes.length = 0;
  const { scene, frame } = createScene();
  const stadium = createFarmRenderer(scene, 1).create("Stadium", {
    x: 0,
    z: 0,
  });
  expect(stadium.lod).toBe("full");
  frame(90);
  expect(stadium.lod).toBe("far");
  const far = (name: string) => meshes.find((mesh) => mesh.name === name)!;
  expect(far("StadiumFar").instances[0].enabled).toBe(true);
  expect(far("StadiumStageFar").instances[0].enabled).toBe(false);
  stadium.setSkin!("stage");
  expect(far("StadiumFar").instances[0].enabled).toBe(false);
  expect(far("StadiumStageFar").instances[0].enabled).toBe(true);
  stadium.dispose();
  expect(far("StadiumStageFar").instances[0].dispose).toHaveBeenCalled();
});

test("each farm type is built once and shown with instances", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Farm", { x: 1, z: 2 });
  const second = renderer.create("Farm", { x: 3, z: 4 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].isVisible).toBe(false);
  expect(meshes[0].isPickable).toBe(false);
  expect(meshes[0].instances).toHaveLength(2);
  expect(meshes[0].instances[0].isPickable).toBe(false);
  expect(meshes[0].instances[1].position.set).toHaveBeenCalledWith(3, 0.1, 4);
  expect(first.triangles).toBeGreaterThan(0);
  expect(second.triangles).toBe(first.triangles);

  first.dispose();
  expect(meshes[0].instances[0].dispose).toHaveBeenCalled();
  expect(meshes[0].instances[1].dispose).not.toHaveBeenCalled();
});

test("glass parts go into a separate transparent mesh", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const model = renderer.create("AgroIndustrial", { x: 0, z: 0 });
  expect(meshes).toHaveLength(2);
  expect(meshes[0].material?.alpha).toBe(1);
  expect(meshes[1].material?.alpha).toBe(0.4);
  expect(model.triangles).toBeGreaterThan(0);
  model.dispose();
  expect(meshes[1].instances[0].dispose).toHaveBeenCalled();
});

test("the apartment building is built from code with an opaque and a rotor mesh", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const model = renderer.create("AppartmentBuilding", { x: 0, z: 0 });
  renderer.create("AppartmentBuilding", { x: 3, z: 3 });
  renderer.create("AppartmentBuilding", { x: 6, z: 6 });
  expect(meshes.map((mesh) => mesh.name)).toEqual([
    "AppartmentBuilding",
    "AppartmentBuildingRotor",
  ]);
  expect(meshes[0].instances).toHaveLength(3);
  expect(model.triangles).toBeGreaterThan(0);
  expect(model.triangles).toBeLessThanOrEqual(1000);
});

test("all wooden houses share the opaque and glass meshes within the budget", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("WoodenHouse", { x: 0, z: 0 });
  const second = renderer.create("WoodenHouse", { x: 5, z: 5 });
  const third = renderer.create("WoodenHouse", { x: 9, z: 9 });
  expect(meshes.length).toBeLessThanOrEqual(2);
  expect(meshes[0].instances).toHaveLength(3);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(third.triangles).toBe(first.triangles);
});

test("the settlers' camp is built from code with one opaque mesh", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const model = renderer.create("SettlersCamp", { x: 0, z: 0 });
  expect(meshes).toHaveLength(1);
  expect(model.triangles).toBeGreaterThan(0);
  expect(model.triangles).toBeLessThan(1000);
});

test("all sawmills share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Sawmill", { x: 0, z: 0 });
  const second = renderer.create("Sawmill", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
});

test("all woodcutters share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Woodcutter", { x: 0, z: 0 });
  const second = renderer.create("Woodcutter", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("Woodcutter")).toBe(true);
});

test("all bike workshops share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("BikeWorkshop", { x: 0, z: 0 });
  const second = renderer.create("BikeWorkshop", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("BikeWorkshop")).toBe(true);
});

test("all wells share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Well", { x: 0, z: 0 });
  const second = renderer.create("Well", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("Well")).toBe(true);
});

test("all pylons share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Pylon", { x: 0, z: 0 });
  renderer.create("Pylon", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(isModelType("Pylon")).toBe(true);
});

test("all pumped storage plants share their meshes", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("PumpedStorage", { x: 0, z: 0 });
  const count = meshes.length;
  const second = renderer.create("PumpedStorage", { x: 9, z: 9 });
  expect(meshes).toHaveLength(count);
  expect(count).toBeLessThanOrEqual(3);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(7000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("PumpedStorage")).toBe(true);
});

test("all geothermal power plants share their meshes", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("GeothermalPowerPlant", { x: 0, z: 0 });
  const count = meshes.length;
  const second = renderer.create("GeothermalPowerPlant", { x: 9, z: 9 });
  expect(meshes).toHaveLength(count);
  expect(count).toBeLessThanOrEqual(3);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(7000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("GeothermalPowerPlant")).toBe(true);
});

test("all vertical farms share their meshes", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("VerticalFarm", { x: 0, z: 0 });
  const count = meshes.length;
  const second = renderer.create("VerticalFarm", { x: 9, z: 9 });
  expect(meshes).toHaveLength(count);
  expect(count).toBeLessThanOrEqual(3);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(7000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("VerticalFarm")).toBe(true);
});

test("a vertical farm shows 20 floors or the scaffold, each a template of its own", () => {
  meshes.length = 0;
  const { scene, frame } = createScene();
  const renderer = createFarmRenderer(scene, 1);
  const farm = renderer.create("VerticalFarm", { x: 0, z: 0 });
  const plainTriangles = farm.triangles;
  expect(farm.extended).toBe(false);
  expect(farm.scaffold).toBe(false);
  const names = () => meshes.map((mesh) => mesh.name);
  const count = meshes.length;

  farm.setScaffold!(true);
  expect(farm.scaffold).toBe(true);
  expect(farm.extended).toBe(false);
  expect(names()).toContain("VerticalFarmScaffold");
  expect(farm.triangles).toBeGreaterThan(plainTriangles);

  farm.setExtended!(true);
  expect(farm.extended).toBe(true);
  expect(farm.scaffold).toBe(false);
  expect(names()).toContain("VerticalFarmFloors");
  expect(farm.triangles).not.toBe(plainTriangles);
  expect(farm.triangles).toBeLessThanOrEqual(7000);
  // the full model, the floors and the scaffold are three templates of at
  // most three meshes; only the shown one has enabled instances
  expect(meshes.length - count).toBeLessThanOrEqual(6);

  // the far model shows the extended skin too
  frame(90);
  expect(farm.lod).toBe("far");
  const far = (name: string) => meshes.find((mesh) => mesh.name === name)!;
  expect(far("VerticalFarmFloorsFar").instances[0].enabled).toBe(true);
  expect(far("VerticalFarmFar").instances[0].enabled).toBe(false);

  farm.setExtended!(false);
  farm.setScaffold!(false);
  expect(farm.extended).toBe(false);
  expect(farm.triangles).toBe(plainTriangles);

  farm.dispose();
  expect(far("VerticalFarmFloorsFar").instances[0].dispose).toHaveBeenCalled();
});

test("a school campus shows three floors or the scaffold, at most 6 meshes", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const campus = renderer.create("LargeSchool", { x: 0, z: 0 });
  renderer.create("LargeSchool", { x: 9, z: 9 });
  const plainTriangles = campus.triangles;
  expect(campus.extended).toBe(false);
  campus.setScaffold!(true);
  expect(campus.scaffold).toBe(true);
  expect(campus.triangles).toBeGreaterThan(plainTriangles);
  campus.setExtended!(true);
  expect(campus.extended).toBe(true);
  expect(campus.scaffold).toBe(false);
  expect(campus.triangles).toBeLessThanOrEqual(7000);
  expect(meshes.map((mesh) => mesh.name)).toContain("LargeSchoolFloors");
  expect(meshes.length).toBeLessThanOrEqual(9);
  campus.setExtended!(false);
  campus.setScaffold!(false);
  expect(campus.triangles).toBe(plainTriangles);
});

test("only vertical farms have a scaffold", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  expect(renderer.create("Farm", { x: 0, z: 0 }).scaffold).toBeUndefined();
  expect(renderer.create("Farm", { x: 0, z: 0 }).setScaffold).toBeUndefined();
});

test("all high-rises share their meshes", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("HighRise", { x: 0, z: 0 });
  const count = meshes.length;
  const second = renderer.create("HighRise", { x: 9, z: 9 });
  expect(meshes).toHaveLength(count);
  expect(count).toBeLessThanOrEqual(3);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(4000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("HighRise")).toBe(true);
});

test("all skyscrapers share their meshes", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Skyscraper", { x: 0, z: 0 });
  const count = meshes.length;
  const second = renderer.create("Skyscraper", { x: 9, z: 9 });
  expect(meshes).toHaveLength(count);
  expect(count).toBeLessThanOrEqual(3);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(4000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("Skyscraper")).toBe(true);
});

test("the fronts of a high-rise are templates of their own, made once and shown while the facility exists", () => {
  meshes.length = 0;
  const { scene, frame } = createScene();
  const renderer = createFarmRenderer(scene, 1);
  const first = renderer.create("HighRise", { x: 0, z: 0 });
  const second = renderer.create("HighRise", { x: 9, z: 9 });
  const plain = first.triangles;
  expect(first.fronts).toEqual([]);
  expect(first.lod).toBe("full");
  expect(meshes.filter(({ name }) => name.includes("Club"))).toHaveLength(0);

  first.setFronts!([
    { facility: "Club", tile: 5 },
    { facility: "Cinema", tile: 1 },
  ]);
  expect(first.fronts).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(plain);
  expect(second.triangles).toBe(plain);
  const club = meshes.filter(({ name }) => name === "HighRiseClub");
  expect(club).toHaveLength(1);
  expect(club[0].instances).toHaveLength(1);
  expect(club[0].instances[0].enabled).toBe(true);
  // a second high-rise and another wing reuse the geometry
  second.setFronts!([{ facility: "Club", tile: 0 }]);
  expect(meshes.filter(({ name }) => name === "HighRiseClub")).toHaveLength(1);
  expect(club[0].instances).toHaveLength(2);
  // the front stands on the wing of its tile
  expect(club[0].instances[0].position.set.mock.calls[0]).not.toEqual(
    club[0].instances[1].position.set.mock.calls[0],
  );

  // removed: the front goes
  first.setFronts!([{ facility: "Cinema", tile: 1 }]);
  expect(club[0].instances[0].dispose).toHaveBeenCalled();
  expect(club[0].instances[1].dispose).not.toHaveBeenCalled();

  // far away the fronts switch to their far models with the tower
  first.setFronts!([{ facility: "Club", tile: 5 }]);
  frame(60);
  expect(first.lod).toBe("far");
  expect(club[0].instances[2].enabled).toBe(false);

  first.dispose();
  expect(club[0].instances[2].dispose).toHaveBeenCalled();
});

test("the fronts of a skyscraper are the templates of the high-rise, no meshes of their own", () => {
  meshes.length = 0;
  const { scene, frame } = createScene();
  const renderer = createFarmRenderer(scene, 1);
  const tower = renderer.create("HighRise", { x: 0, z: 0 });
  const sky = renderer.create("Skyscraper", { x: 9, z: 9 });
  const plain = sky.triangles;
  expect(sky.fronts).toEqual([]);
  tower.setFronts!([{ facility: "Club", tile: 0 }]);
  const club = meshes.filter(({ name }) => name === "HighRiseClub");
  expect(club).toHaveLength(1);
  sky.setFronts!([
    { facility: "Club", tile: 0 },
    { facility: "Cinema", tile: 3 },
  ]);
  expect(sky.fronts).toHaveLength(2);
  expect(sky.triangles).toBeGreaterThan(plain);
  expect(meshes.some(({ name }) => name.startsWith("Skyscraper"))).toBe(true);
  expect(meshes.filter(({ name }) => name === "SkyscraperClub")).toHaveLength(
    0,
  );
  expect(meshes.filter(({ name }) => name === "HighRiseClub")).toHaveLength(1);
  expect(club[0].instances).toHaveLength(2);
  sky.setFronts!([]);
  expect(club[0].instances[1].dispose).toHaveBeenCalled();
  sky.setFronts!([{ facility: "Club", tile: 0 }]);
  frame(60);
  expect(sky.lod).toBe("far");
  sky.dispose();
});

test("the fronts of a residential tower are one template per facility type, moved to the wing of the tile", () => {
  meshes.length = 0;
  const { scene, frame } = createScene();
  const renderer = createFarmRenderer(scene, 1);
  const first = renderer.create("ResidentialTower", { x: 0, z: 0 }, 0);
  const second = renderer.create("ResidentialTower", { x: 9, z: 9 }, Math.PI);
  const plain = first.triangles;
  expect(first.fronts).toEqual([]);
  expect(first.lod).toBe("full");

  first.setFronts!([
    { facility: "Club", tile: 0 },
    { facility: "Cinema", tile: 2 },
  ]);
  expect(first.fronts).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(plain);
  expect(second.triangles).toBe(plain);
  const club = meshes.filter(({ name }) => name === "ResidentialTowerClub");
  expect(club).toHaveLength(1);
  expect(club[0].instances).toHaveLength(1);
  // a second tower and another wing reuse the geometry
  second.setFronts!([{ facility: "Club", tile: 1 }]);
  first.setFronts!([
    { facility: "Club", tile: 0 },
    { facility: "Cinema", tile: 2 },
    { facility: "Club", tile: 1 },
  ]);
  expect(
    meshes.filter(({ name }) => name === "ResidentialTowerClub"),
  ).toHaveLength(1);
  expect(club[0].instances).toHaveLength(3);

  // removed: only that front goes, the others stay; a changed facility on a
  // tile replaces the front
  first.setFronts!([
    { facility: "Cinema", tile: 2 },
    { facility: "Cinema", tile: 1 },
  ]);
  expect(club[0].instances[0].dispose).toHaveBeenCalled();
  expect(club[0].instances[2].dispose).toHaveBeenCalled();
  expect(first.fronts).toHaveLength(2);

  frame(60);
  expect(first.lod).toBe("far");

  first.dispose();
  second.dispose();
});

test("all concrete plants share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("ConcretePlant", { x: 0, z: 0 });
  const second = renderer.create("ConcretePlant", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("ConcretePlant")).toBe(true);
});

test("all mines share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Mine", { x: 0, z: 0 });
  const second = renderer.create("Mine", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("Mine")).toBe(true);
});

test("all battery storages share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("BatteryStorage", { x: 0, z: 0 });
  const second = renderer.create("BatteryStorage", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("BatteryStorage")).toBe(true);
});

test("all hydrogen power plants share their meshes with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("HydrogenPowerPlant", { x: 0, z: 0 });
  const second = renderer.create("HydrogenPowerPlant", { x: 5, z: 5 });
  expect(meshes.length).toBeLessThanOrEqual(3);
  for (const mesh of meshes) {
    expect(mesh.instances).toHaveLength(2);
  }
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("HydrogenPowerPlant")).toBe(true);
});

test("all waterworks share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Waterworks", { x: 0, z: 0 });
  const second = renderer.create("Waterworks", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("Waterworks")).toBe(true);
});

test("all electrolyzers share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Electrolyzer", { x: 0, z: 0 });
  const second = renderer.create("Electrolyzer", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("Electrolyzer")).toBe(true);
});

test("all hydrogen storages share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("HydrogenStorage", { x: 0, z: 0 });
  const second = renderer.create("HydrogenStorage", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("HydrogenStorage")).toBe(true);
});

test("all steelworks share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Steelworks", { x: 0, z: 0 });
  const second = renderer.create("Steelworks", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("Steelworks")).toBe(true);
});

test("all quarries share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Quarry", { x: 0, z: 0 });
  const second = renderer.create("Quarry", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("Quarry")).toBe(true);
});

test("all recycling yards share one opaque mesh with vertex colors", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("RecyclingYard", { x: 0, z: 0 });
  const second = renderer.create("RecyclingYard", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThanOrEqual(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("RecyclingYard")).toBe(true);
});

test("all supermarkets share an opaque and a glass mesh", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Supermarket", { x: 0, z: 0 });
  const second = renderer.create("Supermarket", { x: 5, z: 5 });
  expect(meshes).toHaveLength(2);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
});

test("all hydro power plants share one opaque mesh and are turned to the river", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("HydroPowerPlant", { x: 0, z: 0 }, 0.5);
  const second = renderer.create("HydroPowerPlant", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(meshes[0].instances[0].rotation.y).toBe(0.5);
  expect(meshes[0].instances[1].rotation.y).toBe(0);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
});

test("all solar fields share one opaque mesh within the budget", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("SolarField", { x: 0, z: 0 });
  const second = renderer.create("SolarField", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
});

test("all community gardens share one opaque mesh within the budget", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("CommunityGarden", { x: 0, z: 0 });
  const second = renderer.create("CommunityGarden", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
});

test("all playgrounds share one opaque mesh within the budget", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Playground", { x: 0, z: 0 });
  const second = renderer.create("Playground", { x: 5, z: 5 });
  expect(meshes).toHaveLength(1);
  expect(meshes[0].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("Playground")).toBe(true);
});

test("all retro arcades share an opaque, a glass and an emissive sign mesh", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("RetroArcade", { x: 0, z: 0 });
  const second = renderer.create("RetroArcade", { x: 5, z: 5 });
  expect(meshes.map((mesh) => mesh.name)).toEqual([
    "RetroArcade",
    "RetroArcadeGlass",
    "RetroArcadeGlow",
  ]);
  expect(meshes[2].material).toMatchObject({ disableLighting: true });
  expect(meshes[2].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("RetroArcade")).toBe(true);
});

test("all theaters share their geometry within the budget", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Theater", { x: 0, z: 0 });
  const second = renderer.create("Theater", { x: 5, z: 5 });
  expect(meshes.length).toBeLessThanOrEqual(3);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("Theater")).toBe(true);
});

test("all music schools share their geometry within the budget", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("MusicSchool", { x: 0, z: 0 });
  const second = renderer.create("MusicSchool", { x: 5, z: 5 });
  expect(meshes.length).toBeLessThanOrEqual(3);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("MusicSchool")).toBe(true);
});

test("all clubs share an opaque, a glass and an emissive mesh", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Club", { x: 0, z: 0 });
  const second = renderer.create("Club", { x: 5, z: 5 });
  expect(meshes.map((mesh) => mesh.name)).toEqual([
    "Club",
    "ClubGlass",
    "ClubGlow",
  ]);
  expect(meshes[2].material).toMatchObject({
    disableLighting: true,
    emissiveColor: { white: true },
  });
  expect(meshes[2].instances).toHaveLength(2);
  // the strips and the sign of all glow colors are in the emissive mesh: its
  // vertex colors contain the pink sign and at least the cyan and yellow strips
  const colors = meshes[2].colors ?? [];
  const vertexColors = new Set<string>();
  for (let i = 0; i < colors.length; i += 4) {
    vertexColors.add(colors.slice(i, i + 3).join(","));
  }
  expect(vertexColors.size).toBeGreaterThanOrEqual(3);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("Club")).toBe(true);
});

test("all concert halls share one opaque and one glass mesh within the budget", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("ConcertHall", { x: 0, z: 0 });
  const second = renderer.create("ConcertHall", { x: 5, z: 5 });
  expect(meshes).toHaveLength(2);
  expect(meshes[0].instances).toHaveLength(2);
  expect(meshes[1].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("ConcertHall")).toBe(true);
});

test("all cinemas share an opaque, a glass and an emissive mesh within the budget", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("Cinema", { x: 0, z: 0 });
  const second = renderer.create("Cinema", { x: 5, z: 5 });
  expect(meshes.map((mesh) => mesh.name)).toEqual([
    "Cinema",
    "CinemaGlass",
    "CinemaGlow",
  ]);
  expect(meshes[2].instances).toHaveLength(2);
  expect(meshes[2].material).toMatchObject({ disableLighting: true });
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("Cinema")).toBe(true);
});

test("all schools share one opaque and one glass mesh within the budget", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("School", { x: 0, z: 0 });
  const second = renderer.create("School", { x: 5, z: 5 });
  expect(meshes).toHaveLength(2);
  expect(meshes[0].instances).toHaveLength(2);
  expect(meshes[1].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(1000);
  expect(second.triangles).toBe(first.triangles);
});

test("all large schools share one opaque and one glass mesh within the budget", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("LargeSchool", { x: 0, z: 0 });
  const second = renderer.create("LargeSchool", { x: 9, z: 9 });
  expect(meshes).toHaveLength(2);
  expect(meshes[0].instances).toHaveLength(2);
  expect(meshes[1].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(7000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("LargeSchool")).toBe(true);
});

test("all sports fields share one opaque and one glass mesh within the budget", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("SportsField", { x: 0, z: 0 });
  const second = renderer.create("SportsField", { x: 9, z: 9 });
  expect(meshes).toHaveLength(2);
  expect(meshes[0].instances).toHaveLength(2);
  expect(meshes[1].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(7000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("SportsField")).toBe(true);
});

test("all open-air stages share one opaque and one glass mesh within the budget", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const first = renderer.create("OpenAirStage", { x: 0, z: 0 });
  const second = renderer.create("OpenAirStage", { x: 9, z: 9 });
  expect(meshes).toHaveLength(2);
  expect(meshes[0].instances).toHaveLength(2);
  expect(meshes[1].instances).toHaveLength(2);
  expect(first.triangles).toBeGreaterThan(0);
  expect(first.triangles).toBeLessThan(7000);
  expect(second.triangles).toBe(first.triangles);
  expect(isModelType("OpenAirStage")).toBe(true);
});

test("a stadium has an instance group per skin and shows one of them", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const stadium = renderer.create("Stadium", { x: 0, z: 0 });
  expect(isModelType("Stadium")).toBe(true);
  // opaque, glass and light strip of the pitch and of the stage
  expect(meshes.map((mesh) => mesh.name)).toEqual([
    "Stadium",
    "StadiumGlass",
    "StadiumGlow",
    "StadiumStage",
    "StadiumStageGlass",
    "StadiumStageGlow",
  ]);
  const enabled = () => meshes.map((mesh) => mesh.instances[0].enabled);
  expect(stadium.skin).toBe("pitch");
  expect(stadium.extended).toBeUndefined();
  expect(enabled()).toEqual([true, true, true, false, false, false]);
  const pitchTriangles = stadium.triangles;
  expect(pitchTriangles).toBeGreaterThan(0);
  expect(pitchTriangles).toBeLessThan(19000);

  stadium.setSkin!("stage");
  expect(stadium.skin).toBe("stage");
  expect(enabled()).toEqual([false, false, false, true, true, true]);
  expect(stadium.triangles).toBeGreaterThan(0);
  expect(stadium.triangles).toBeLessThan(19000);
  expect(stadium.triangles).not.toBe(pitchTriangles);

  stadium.dispose();
  for (const mesh of meshes) {
    expect(mesh.instances[0].dispose).toHaveBeenCalled();
  }
});

test("farms share the panels of one field and show them only over the fields that have them", () => {
  meshes.length = 0;
  const { scene, frame } = createScene();
  const renderer = createFarmRenderer(scene, 1);
  const plain = renderer.create("Farm", { x: 0, z: 0 });
  const other = renderer.create("AgroIndustrial", { x: 5, z: 5 });
  const names = () => meshes.map((mesh) => mesh.name);
  expect(names()).not.toContain("FarmField");
  expect(plain.extended).toBe(false);
  expect(plain.fields).toEqual([]);
  expect(plain.skin).toBeUndefined();
  expect(plain.setSkin).toBeUndefined();
  expect(plain.setExtended).toBeUndefined();
  const plainTriangles = plain.triangles;

  plain.setFields!([2]);
  const panels = meshes.find((mesh) => mesh.name === "FarmField")!;
  const count = meshes.length;
  expect(plain.extended).toBe(true);
  expect(plain.fields).toEqual([2]);
  expect(panels.instances).toHaveLength(1);
  expect(panels.instances[0].enabled).toBe(true);
  const oneField = plain.triangles - plainTriangles;
  expect(oneField).toBeGreaterThan(0);
  expect(plain.triangles).toBeLessThan(7000);

  // the same field again changes nothing, another one is added
  plain.setFields!([2, 4]);
  expect(panels.instances).toHaveLength(2);
  expect(plain.triangles).toBe(plainTriangles + 2 * oneField);

  // the other farm type shares the template
  other.setFields!([0, 11]);
  expect(meshes).toHaveLength(count);
  expect(panels.instances).toHaveLength(4);

  // the far model shows the panels too
  frame(90);
  expect(plain.lod).toBe("far");
  const far = (name: string) => meshes.find((mesh) => mesh.name === name)!;
  expect(far("FarmFar").instances[0].enabled).toBe(true);
  expect(far("FarmFieldFar").instances[0].enabled).toBe(true);

  // a field loses its panels
  plain.setFields!([4]);
  expect(plain.fields).toEqual([4]);
  expect(panels.instances[0].dispose).toHaveBeenCalled();
  expect(panels.instances[1].dispose).not.toHaveBeenCalled();
  plain.setFields!([]);
  expect(plain.extended).toBe(false);
  expect(plain.triangles).toBe(plainTriangles);

  plain.dispose();
  expect(panels.instances[1].dispose).toHaveBeenCalled();
  expect(panels.instances[2].dispose).not.toHaveBeenCalled();
});

test("a pumped storage plant builds the extended variant only when it is shown", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const plant = renderer.create("PumpedStorage", { x: 0, z: 0 });
  const count = meshes.length;
  expect(plant.extended).toBe(false);
  expect(plant.skin).toBeUndefined();
  expect(plant.scaffold).toBeUndefined();
  const plainTriangles = plant.triangles;

  plant.setExtended!(true);
  expect(plant.extended).toBe(true);
  expect(plant.triangles).toBeGreaterThan(plainTriangles);
  expect(plant.triangles).toBeLessThanOrEqual(7000);
  // opaque, glass and glow of both variants stay within three each
  expect(
    meshes.filter((mesh) => mesh.name.startsWith("PumpedStorageLarge")),
  ).not.toHaveLength(0);
  expect(meshes.length - count).toBeLessThanOrEqual(3);

  plant.setExtended!(false);
  expect(plant.triangles).toBe(plainTriangles);
});

test("farms without fields have no panel variant", () => {
  meshes.length = 0;
  const { scene, frame } = createScene();
  const model = createFarmRenderer(scene, 1).create("OrganicHomestead", {
    x: 0,
    z: 0,
  });
  expect(model.setExtended).toBeUndefined();
  expect(model.extended).toBeUndefined();
  expect(model.lod).toBe("full");
  frame(90);
  expect(model.lod).toBe("far");
  model.dispose();
  expect(meshes[0].instances[0].dispose).toHaveBeenCalled();
});

test("a wind turbine has a tower mesh and a rotor mesh as templates", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const templates = renderer.getMeshes("WindTurbine");
  expect(templates.map((mesh) => mesh.name)).toEqual([
    "WindTurbine",
    "WindTurbineRotor",
  ]);
  expect(renderer.getTriangles("WindTurbine")).toBeGreaterThan(0);
  expect(renderer.getTriangles("WindTurbine")).toBeLessThan(1000);
});

test("a large wind turbine has a tower mesh and a rotor mesh as templates", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  expect(
    renderer.getMeshes("LargeWindTurbine").map((mesh) => mesh.name),
  ).toEqual(["LargeWindTurbine", "LargeWindTurbineRotor"]);
  expect(renderer.getTriangles("LargeWindTurbine")).toBeGreaterThan(0);
  expect(renderer.getTriangles("LargeWindTurbine")).toBeLessThan(1000);
  expect(isModelType("LargeWindTurbine")).toBe(true);
});

test("an apartment building has a template per facility without a second rotor", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const plain = renderer.getMeshes("AppartmentBuilding").map((m) => m.name);
  expect(plain).toEqual(["AppartmentBuilding", "AppartmentBuildingRotor"]);
  const club = renderer.getMeshes("AppartmentBuilding", "Club");
  expect(club.map((m) => m.name)).toEqual([
    "AppartmentBuildingClub",
    "AppartmentBuildingClubGlass",
    "AppartmentBuildingClubGlow",
  ]);
  expect(renderer.getMeshes("AppartmentBuilding", "Club")).toBe(club);
  expect(renderer.getTriangles("AppartmentBuilding", "Club")).toBeGreaterThan(
    0,
  );
});

test("the template meshes of a type are exposed and built once", () => {
  meshes.length = 0;
  const renderer = createFarmRenderer(createScene().scene, 1);
  const templates = renderer.getMeshes("Farm");
  expect(templates).toHaveLength(1);
  expect(renderer.getMeshes("Farm")).toBe(templates);
  expect(meshes).toHaveLength(1);
});

test("isModelType accepts the farms, the apartment building, the camp and the sawmill only", () => {
  expect(isModelType("Sawmill")).toBe(true);
  expect(isModelType("Supermarket")).toBe(true);
  expect(isModelType("Farm")).toBe(true);
  expect(isModelType("AppartmentBuilding")).toBe(true);
  expect(isModelType("WoodenHouse")).toBe(true);
  expect(isModelType("SettlersCamp")).toBe(true);
  expect(isModelType("HydroPowerPlant")).toBe(true);
  expect(isModelType("SolarField")).toBe(true);
  expect(isModelType("CommunityGarden")).toBe(true);
  expect(isModelType("WindTurbine")).toBe(true);
  expect(isModelType("School")).toBe(true);
  expect(isModelType("Forest")).toBe(false);
});

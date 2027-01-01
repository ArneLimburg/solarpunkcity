import { expect, test, vi } from "vitest";
import type { BoulderRenderer } from "../../../src/view/3d/BoulderRenderer";
import type { CornerRenderer } from "../../../src/view/3d/CornerRenderer";
import type {
  ConstructionRenderer,
  ConstructionSite,
} from "../../../src/view/3d/ConstructionRenderer";
import type { FarmRenderer } from "../../../src/view/3d/FarmRenderer";
import type { ForestRenderer } from "../../../src/view/3d/ForestRenderer";
import type { WindTurbineRenderer } from "../../../src/view/3d/WindTurbineRenderer";
import type { WoodStorageRenderer } from "../../../src/view/3d/WoodStorageRenderer";
import type {
  GroundMaterials,
  TileRenderer,
} from "../../../src/view/3d/TileRenderer";
import { GRID_RADIUS, getRiverCourse } from "../../../src/engine/board";
import { hexToPixel } from "../../../src/engine/hexGeometry";
import { getHydroPowerPlantRotation } from "../../../src/view/3d/hydroPowerPlant";
import { getBridgeRotation } from "../../../src/view/3d/bridge";

vi.mock("@babylonjs/core", () => ({
  Vector3: class {
    x: number;
    y: number;
    z: number;
    constructor(x = 0, y = 0, z = 0) {
      this.x = x;
      this.y = y;
      this.z = z;
    }
  },
}));

import {
  placeBuilding,
  type PlacedModel,
} from "../../../src/view/3d/placeBuilding";

function setup() {
  const dispose = vi.fn();
  const model: PlacedModel = { dispose, triangles: 5 };
  const clearTile = vi.fn();
  const create = vi.fn(() => model);
  const models: Record<string, PlacedModel> = {};
  const setGrounds = vi.fn();
  const materials = {
    meadow: { name: "meadow" },
    farmland: { name: "farmland" },
    soil: { name: "soil" },
    gravel: { name: "gravel" },
    earth: { name: "earth" },
    rock: { name: "rock" },
    water: { name: "water" },
  } as GroundMaterials;
  const setCovered = vi.fn();
  const update = vi.fn();
  const siteDispose = vi.fn();
  const site: ConstructionSite = {
    dispose: siteDispose,
    setProgress: vi.fn(),
    getFill: () => 0,
    setEnabled: vi.fn(),
    isEnabled: () => true,
  };
  const createSite = vi.fn(() => site);
  const sites: Record<string, ConstructionSite> = {};
  const createLogYard = vi.fn(() => model);
  const createTurbine = vi.fn(() => model);
  const createLargeTurbine = vi.fn(() => model);
  const createOffshoreTurbine = vi.fn(() => model);
  const createApartment = vi.fn(() => model);
  const createWoodenHouse = vi.fn(() => model);
  const parts = {
    corners: { update } as unknown as CornerRenderer,
    forest: { clearTile } as unknown as ForestRenderer,
    farms: { create } as unknown as FarmRenderer,
    woodStorage: { create: createLogYard } as unknown as WoodStorageRenderer,
    windTurbines: { create: createTurbine } as unknown as WindTurbineRenderer,
    largeWindTurbines: {
      create: createLargeTurbine,
    } as unknown as WindTurbineRenderer,
    offshoreWindTurbines: {
      create: createOffshoreTurbine,
    } as unknown as WindTurbineRenderer,
    apartmentRotors: {
      create: createApartment,
    } as unknown as WindTurbineRenderer,
    woodenHouseRotors: {
      create: createWoodenHouse,
    } as unknown as WindTurbineRenderer,
    tiles: { setGrounds } as unknown as TileRenderer,
    materials,
    boulders: { setCovered } as unknown as BoulderRenderer,
    models,
    construction: {
      create: createSite,
      createSkin: createSite,
    } as ConstructionRenderer,
    sites,
  };
  return {
    parts,
    createSite,
    site,
    siteDispose,
    sites,
    dispose,
    model,
    clearTile,
    create,
    createLogYard,
    createTurbine,
    createLargeTurbine,
    createOffshoreTurbine,
    createApartment,
    createWoodenHouse,
    models,
    update,
    setGrounds,
    setCovered,
  };
}

test("a wood storage shows the log yard on gravel", () => {
  const { parts, create, createLogYard, models, model, setGrounds } = setup();
  placeBuilding({ q: 0, r: 0 }, "WoodStorage", parts);
  expect(setGrounds.mock.calls[0][1]).toBe(parts.materials.gravel);
  expect(createLogYard).toHaveBeenCalledWith(hexToPixel(0, 0));
  expect(create).not.toHaveBeenCalled();
  expect(models["0,0"]).toBe(model);
});

test("a sawmill shows its model on compacted earth", () => {
  const { parts, create, models, model, setGrounds } = setup();
  placeBuilding({ q: 0, r: 0 }, "Sawmill", parts);
  expect(setGrounds.mock.calls[0][1]).toBe(parts.materials.earth);
  expect(create).toHaveBeenCalledWith("Sawmill", hexToPixel(0, 0));
  expect(models["0,0"]).toBe(model);
});

test("a supermarket shows its model on a meadow, the gravel is part of the model", () => {
  const { parts, create, models, model, setGrounds } = setup();
  placeBuilding({ q: 0, r: 0 }, "Supermarket", parts);
  expect(setGrounds.mock.calls[0][1]).toBe(parts.materials.meadow);
  expect(create).toHaveBeenCalledWith("Supermarket", hexToPixel(0, 0));
  expect(models["0,0"]).toBe(model);
});

test.each([
  ["OrganicHomestead", "farmland"],
  ["Farm", "farmland"],
  ["VerticalFarm", "farmland"],
  ["Well", "earth"],
  ["Waterworks", "earth"],
  ["Electrolyzer", "earth"],
  ["Steelworks", "earth"],
  ["Supermarket", "meadow"],
  ["HydrogenStorage", "meadow"],
] as const)("the ground below a %s is %s", (type, ground) => {
  const { parts, setGrounds } = setup();
  placeBuilding({ q: 0, r: 0 }, type, parts);
  expect(setGrounds.mock.calls[0][1]).toBe(parts.materials[ground]);
});

test("a wind turbine is shown by the wind turbine renderer on a meadow", () => {
  const { parts, create, createTurbine, models, model, setGrounds } = setup();
  placeBuilding({ q: 1, r: 2 }, "WindTurbine", parts);
  expect(setGrounds.mock.calls[0][1]).toBe(parts.materials.meadow);
  expect(createTurbine).toHaveBeenCalledWith({ q: 1, r: 2 }, hexToPixel(1, 2));
  expect(create).not.toHaveBeenCalled();
  expect(models["1,2"]).toBe(model);
});

test("a finished large wind turbine has a turning rotor, a site shows a blueprint", () => {
  const { parts, create, createLargeTurbine, createSite, models, model } =
    setup();
  placeBuilding({ q: 1, r: 2 }, "LargeWindTurbine", parts);
  expect(createLargeTurbine).toHaveBeenCalledWith(
    { q: 1, r: 2 },
    hexToPixel(1, 2),
  );
  expect(create).not.toHaveBeenCalled();
  expect(models["1,2"]).toBe(model);
  placeBuilding({ q: 3, r: 2 }, "LargeWindTurbine", parts, true);
  expect(createLargeTurbine).toHaveBeenCalledTimes(1);
  expect(createSite).toHaveBeenCalledWith(
    "LargeWindTurbine",
    hexToPixel(3, 2),
    0,
  );
});

test("an offshore wind turbine stands at sea: a turning rotor, no ground tile, a site shows a blueprint", () => {
  const {
    parts,
    create,
    createOffshoreTurbine,
    createSite,
    models,
    model,
    clearTile,
    setGrounds,
    update,
  } = setup();
  placeBuilding({ q: 0, r: 41 }, "OffshoreWindTurbine", parts);
  expect(createOffshoreTurbine).toHaveBeenCalledWith(
    { q: 0, r: 41 },
    hexToPixel(0, 41),
  );
  expect(create).not.toHaveBeenCalled();
  expect(models["0,41"]).toBe(model);
  expect(clearTile).not.toHaveBeenCalled();
  expect(setGrounds).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
  placeBuilding({ q: 4, r: 41 }, "OffshoreWindTurbine", parts, true);
  expect(createOffshoreTurbine).toHaveBeenCalledTimes(1);
  expect(createSite).toHaveBeenCalledWith(
    "OffshoreWindTurbine",
    hexToPixel(4, 41),
    0,
  );
});

test("a finished apartment building has a turning rooftop rotor, a site does not", () => {
  const { parts, create, createApartment, createSite, models, model } = setup();
  placeBuilding({ q: 1, r: 2 }, "AppartmentBuilding", parts);
  expect(createApartment).toHaveBeenCalledWith(
    { q: 1, r: 2 },
    hexToPixel(1, 2),
  );
  expect(create).not.toHaveBeenCalled();
  expect(models["1,2"]).toBe(model);
  placeBuilding({ q: 3, r: 2 }, "AppartmentBuilding", parts, true);
  expect(createApartment).toHaveBeenCalledTimes(1);
  expect(createSite).toHaveBeenCalledWith(
    "AppartmentBuilding",
    hexToPixel(3, 2),
    0,
  );
});

test("a finished wooden house has a turning rotor, a site does not", () => {
  const { parts, create, createWoodenHouse, createSite, models, model } =
    setup();
  placeBuilding({ q: 1, r: 2 }, "WoodenHouse", parts);
  expect(createWoodenHouse).toHaveBeenCalledWith(
    { q: 1, r: 2 },
    hexToPixel(1, 2),
  );
  expect(create).not.toHaveBeenCalled();
  expect(models["1,2"]).toBe(model);
  placeBuilding({ q: 3, r: 2 }, "WoodenHouse", parts, true);
  expect(createWoodenHouse).toHaveBeenCalledTimes(1);
  expect(createSite).toHaveBeenCalledWith("WoodenHouse", hexToPixel(3, 2), 0);
});

test("a wind turbine site shows a blueprint, no turbine", () => {
  const { parts, createTurbine, createSite, sites, site } = setup();
  placeBuilding({ q: 1, r: 2 }, "WindTurbine", parts, true);
  expect(createTurbine).not.toHaveBeenCalled();
  expect(createSite).toHaveBeenCalledWith("WindTurbine", hexToPixel(1, 2), 0);
  expect(sites["1,2"]).toBe(site);
});

test("a hydro power plant keeps the water and is turned to the river", () => {
  const { parts, create, models, model, setGrounds } = setup();
  const tile = getRiverCourse(GRID_RADIUS)[3];
  placeBuilding(tile, "HydroPowerPlant", parts);
  expect(setGrounds).toHaveBeenCalledWith([tile], parts.materials.water);
  expect(create).toHaveBeenCalledWith(
    "HydroPowerPlant",
    hexToPixel(tile.q, tile.r),
    getHydroPowerPlantRotation(tile),
  );
  expect(models[`${tile.q},${tile.r}`]).toBe(model);
});

test("a bridge keeps the water and is turned across the river", () => {
  const { parts, create, models, model, setGrounds } = setup();
  const tile = getRiverCourse(GRID_RADIUS)[3];
  placeBuilding(tile, "Bridge", parts);
  expect(setGrounds).toHaveBeenCalledWith([tile], parts.materials.water);
  expect(create).toHaveBeenCalledWith(
    "Bridge",
    hexToPixel(tile.q, tile.r),
    getBridgeRotation(tile),
  );
  expect(models[`${tile.q},${tile.r}`]).toBe(model);
});

test("a bridge site shows a turned blueprint over the water", () => {
  const { parts, create, createSite, site, sites, setGrounds } = setup();
  const tile = getRiverCourse(GRID_RADIUS)[3];
  placeBuilding(tile, "Bridge", parts, true);
  expect(setGrounds).toHaveBeenCalledWith([tile], parts.materials.water);
  expect(create).not.toHaveBeenCalled();
  expect(createSite).toHaveBeenCalledWith(
    "Bridge",
    hexToPixel(tile.q, tile.r),
    getBridgeRotation(tile),
  );
  expect(sites[`${tile.q},${tile.r}`]).toBe(site);
});

test("a restored river tile shows water and cleared land shows soil", () => {
  const { parts, create, models, setGrounds } = setup();
  const tile = getRiverCourse(GRID_RADIUS)[3];
  placeBuilding(tile, "River", parts);
  expect(setGrounds).toHaveBeenCalledWith([tile], parts.materials.water);
  placeBuilding(tile, "ClearedLand", parts);
  expect(setGrounds).toHaveBeenLastCalledWith([tile], parts.materials.soil);
  expect(create).not.toHaveBeenCalled();
  expect(models).toEqual({});
});

test("a hydro power plant site keeps the water and shows a turned blueprint", () => {
  const { parts, create, createSite, site, sites, models, setGrounds } =
    setup();
  const tile = getRiverCourse(GRID_RADIUS)[3];
  placeBuilding(tile, "HydroPowerPlant", parts, true);
  expect(setGrounds).toHaveBeenCalledWith([tile], parts.materials.water);
  expect(create).not.toHaveBeenCalled();
  expect(createSite).toHaveBeenCalledWith(
    "HydroPowerPlant",
    hexToPixel(tile.q, tile.r),
    getHydroPowerPlantRotation(tile),
  );
  expect(sites[`${tile.q},${tile.r}`]).toBe(site);
  expect(models).toEqual({});
});

test("a residential tower stands on the shared corner, turned with its orientation", () => {
  const { parts, create, createSite, models, model, sites, site } = setup();
  const down = [hexToPixel(0, 0), hexToPixel(1, 0), hexToPixel(0, 1)];
  const corner = {
    x: (down[0].x + down[1].x + down[2].x) / 3,
    z: (down[0].z + down[1].z + down[2].z) / 3,
  };
  placeBuilding({ q: 0, r: 0 }, "ResidentialTower", parts, false, "down");
  expect(create).toHaveBeenCalledWith("ResidentialTower", corner, 0);
  expect(models["0,0"]).toBe(model);
  placeBuilding({ q: 0, r: 0 }, "ResidentialTower", parts, false, "up");
  expect(create).toHaveBeenLastCalledWith(
    "ResidentialTower",
    expect.anything(),
    Math.PI,
  );
  placeBuilding({ q: 0, r: 0 }, "ResidentialTower", parts, true, "down");
  expect(createSite).toHaveBeenCalledWith("ResidentialTower", corner, 0);
  expect(sites["0,0"]).toBe(site);
  placeBuilding({ q: 0, r: 0 }, "ResidentialTower", parts, true, "up");
  expect(createSite).toHaveBeenLastCalledWith(
    "ResidentialTower",
    expect.anything(),
    Math.PI,
  );
});

test("a wood storage under construction shows a blueprint, no log yard", () => {
  const { parts, createLogYard, createSite, sites, site, models } = setup();
  placeBuilding({ q: 0, r: 0 }, "WoodStorage", parts, true);
  expect(createLogYard).not.toHaveBeenCalled();
  expect(createSite).toHaveBeenCalledWith("WoodStorage", hexToPixel(0, 0), 0);
  expect(sites["0,0"]).toBe(site);
  expect(models).toEqual({});
});

test("a site without a model has no blueprint", () => {
  const { parts, createSite, sites } = setup();
  placeBuilding({ q: 0, r: 0 }, "Forest", parts, true);
  expect(createSite).not.toHaveBeenCalled();
  expect(sites).toEqual({});
});

test("blueprints on the footprint are disposed", () => {
  const { parts, siteDispose, sites, site } = setup();
  sites["1,0"] = site;
  placeBuilding({ q: 0, r: 0 }, "Farm", parts);
  expect(siteDispose).toHaveBeenCalledTimes(1);
  expect(sites["1,0"]).toBeUndefined();
});

test("a model building clears the footprint and shows its model", () => {
  const { parts, clearTile, create, models, model, update, setGrounds } =
    setup();
  placeBuilding({ q: 0, r: 0 }, "Farm", parts);
  expect(clearTile).toHaveBeenCalledTimes(7);
  expect(update).toHaveBeenCalledTimes(1);
  expect(update.mock.calls[0][0]).toHaveLength(7);
  // farms get farmland on their whole footprint
  expect(setGrounds).toHaveBeenCalledTimes(1);
  expect(setGrounds.mock.calls[0][0]).toHaveLength(7);
  expect(setGrounds.mock.calls[0][0]).toContainEqual({ q: 1, r: 0 });
  expect(setGrounds.mock.calls[0][1]).toBe(parts.materials.farmland);
  expect(create).toHaveBeenCalledWith("Farm", hexToPixel(0, 0));
  expect(models["0,0"]).toBe(model);
});

test("a construction site shows bare soil and a blueprint, no model", () => {
  const { parts, clearTile, create, createSite, models, update, setGrounds } =
    setup();
  placeBuilding({ q: 0, r: 0 }, "Farm", parts, true);
  expect(createSite).toHaveBeenCalledWith("Farm", hexToPixel(0, 0), 0);
  expect(clearTile).toHaveBeenCalledTimes(7);
  expect(update).toHaveBeenCalledTimes(1);
  expect(setGrounds).toHaveBeenCalledTimes(1);
  expect(setGrounds.mock.calls[0][1]).toBe(parts.materials.soil);
  expect(create).not.toHaveBeenCalled();
  expect(models).toEqual({});
});

test("previous models on the footprint are disposed", () => {
  const { parts, dispose, models, model } = setup();
  models["1,0"] = model;
  placeBuilding({ q: 0, r: 0 }, "Farm", parts);
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(models["1,0"]).toBeUndefined();
});

test("a building without a model only changes trees and ground", () => {
  const { parts, clearTile, create, models, setGrounds } = setup();
  placeBuilding({ q: 0, r: 0 }, "Forest", parts);
  expect(clearTile).toHaveBeenCalled();
  expect(setGrounds).toHaveBeenCalledWith(
    [{ q: 0, r: 0 }],
    parts.materials.meadow,
  );
  expect(create).not.toHaveBeenCalled();
  expect(models).toEqual({});
});

test("finished buildings in the mountains stand on rock and clear the boulders of all their tiles", () => {
  const { parts, setGrounds, setCovered } = setup();
  placeBuilding({ q: 12, r: -31 }, "Mine", parts);
  expect(setGrounds.mock.calls[0][1]).toBe(parts.materials.rock);
  expect(setCovered).toHaveBeenLastCalledWith([{ q: 12, r: -31 }], true);
  placeBuilding({ q: 3, r: -32 }, "PumpedStorage", parts);
  expect(setGrounds.mock.calls[1][1]).toBe(parts.materials.rock);
  const [covered, flag] = setCovered.mock.calls[1];
  expect(covered).toHaveLength(7);
  expect(flag).toBe(true);
});

test("a mine site keeps bare soil and clears the boulders, emptying the tile brings them back", () => {
  const { parts, setGrounds, setCovered } = setup();
  placeBuilding({ q: 12, r: -31 }, "Mine", parts, true);
  expect(setGrounds.mock.calls[0][1]).toBe(parts.materials.soil);
  expect(setCovered).toHaveBeenLastCalledWith([{ q: 12, r: -31 }], true);
  placeBuilding({ q: 12, r: -31 }, "ClearedLand", parts);
  expect(setCovered).toHaveBeenLastCalledWith([{ q: 12, r: -31 }], false);
});

test("a production building on land keeps its ground and touches no boulders", () => {
  const { parts, setGrounds, setCovered } = setup();
  placeBuilding({ q: 0, r: 0 }, "ConcretePlant", parts);
  expect(setGrounds.mock.calls[0][1]).not.toBe(parts.materials.rock);
  expect(setCovered).not.toHaveBeenCalled();
});

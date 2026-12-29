import { expect, test, vi } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import {
  FAR_BUDGET,
  filterFarParts,
  getFarParts,
  getPartSize,
} from "../../../src/view/3d/farModel";
import { EMISSIVE_COLORS, part } from "../../../src/view/3d/farms";
import { HEX_SIZE } from "../../../src/engine/hexGeometry";

// only the layouts are needed, not the rendering
vi.mock("@babylonjs/core", () => ({}));

import { getLayout, type ModelType } from "../../../src/view/3d/FarmRenderer";

const triangles = (parts: Parameters<typeof buildGeometry>[0]) =>
  buildGeometry(parts).indices.length / 3;

// every model type has to be listed here
const MODEL_TYPES: Record<ModelType, true> = {
  OrganicHomestead: true,
  Farm: true,
  AgroIndustrial: true,
  AppartmentBuilding: true,
  WoodenHouse: true,
  SettlersCamp: true,
  Sawmill: true,
  BatteryStorage: true,
  HydrogenPowerPlant: true,
  Waterworks: true,
  Electrolyzer: true,
  HydrogenStorage: true,
  Steelworks: true,
  Woodcutter: true,
  BikeWorkshop: true,
  CargoBikeDepot: true,
  CareCenter: true,
  Daycare: true,
  Well: true,
  Bridge: true,
  Pylon: true,
  PumpedStorage: true,
  GeothermalPowerPlant: true,
  HighRise: true,
  ResidentialTower: true,
  VerticalFarm: true,
  Skyscraper: true,
  ConcretePlant: true,
  Mine: true,
  Quarry: true,
  RecyclingYard: true,
  Supermarket: true,
  HydroPowerPlant: true,
  SolarField: true,
  CommunityGarden: true,
  Playground: true,
  RetroArcade: true,
  Theater: true,
  MusicSchool: true,
  ConcertHall: true,
  Club: true,
  Cinema: true,
  School: true,
  LargeSchool: true,
  SportsField: true,
  OpenAirStage: true,
  Stadium: true,
  WindTurbine: true,
  LargeWindTurbine: true,
  OffshoreWindTurbine: true,
};

test.each(Object.keys(MODEL_TYPES) as ModelType[])(
  "the far model of %s is small, opaque and without glow",
  (type) => {
    for (const skin of ["pitch", "stage"] as const) {
      const layout = getLayout(type, HEX_SIZE, skin);
      const far = getFarParts(layout, HEX_SIZE);
      expect(triangles(far)).toBeGreaterThan(0);
      // a model so small that its largest part alone exceeds 10 % keeps it
      if (far.length > 1) {
        expect(triangles(far)).toBeLessThanOrEqual(
          triangles(layout) * FAR_BUDGET,
        );
      }
      expect(far.some((p) => p.color === "glass")).toBe(false);
      expect(far.some((p) => EMISSIVE_COLORS.includes(p.color))).toBe(false);
    }
  },
);

test("the part size is its largest dimension", () => {
  expect(getPartSize(part("box", "wood", [0, 0, 0], [1, 3, 2]))).toBe(3);
});

test("the filter keeps big parts, makes glass opaque and drops glow", () => {
  const big = part("box", "wood", [0, 0, 0], [1, 1, 1]);
  const small = part("box", "wood", [0, 0, 0], [0.2, 0.1, 0.2]);
  const glass = part("openBox", "glass", [0, 0, 0], [1, 1, 1]);
  const glow = part("box", "glow", [0, 0, 0], [1, 1, 1]);
  const neon = part("box", "neon", [0, 0, 0], [1, 1, 1]);
  const kept = filterFarParts([big, small, glass, glow, neon], 0.25);
  expect(kept).toEqual([big, { ...glass, color: "farGlass" }]);
  expect(filterFarParts([small], 0.2)).toEqual([small]);
});

test("the minimum size starts at a quarter of the hex size", () => {
  const parts = [
    part("box", "wood", [0, 0, 0], [1, 1, 1]),
    part("box", "wood", [0, 0, 0], [0.3, 0.3, 0.3]),
    part("box", "wood", [0, 0, 0], [0.2, 0.2, 0.2]),
    ...Array.from({ length: 200 }, () =>
      part("sphere", "plant", [0, 0, 0], [0.01, 0.01, 0.01]),
    ),
  ];
  expect(getFarParts(parts, 1)).toHaveLength(2);
  expect(getFarParts(parts, 0.8)).toHaveLength(3);
  expect(getFarParts(parts, 2)).toHaveLength(1);
});

test("a model of small parts only keeps them", () => {
  const parts = [part("box", "wood", [0, 0, 0], [0.1, 0.1, 0.1])];
  expect(getFarParts(parts, 1)).toHaveLength(1);
});

test("the minimum size rises until the budget holds", () => {
  const sizes = [1, 0.9, 0.8, 0.5, 0.4, 0.3];
  const parts = [
    ...sizes.map((size) => part("box", "wood", [0, 0, 0], [size, size, size])),
    // tiny parts make the full model big: 552 triangles, budget 55
    ...Array.from({ length: 40 }, () =>
      part("box", "wood", [0, 0, 0], [0.01, 0.01, 0.01]),
    ),
  ];
  // the six boxes (72 triangles) are too many, without the two smallest
  // (48 triangles) they fit
  expect(getFarParts(parts, 1).map(getPartSize)).toEqual([1, 0.9, 0.8, 0.5]);
  const few = [
    ...sizes.map((size) => part("box", "wood", [0, 0, 0], [size, size, size])),
    ...Array.from({ length: 4 }, () =>
      part("box", "wood", [0, 0, 0], [0.01, 0.01, 0.01]),
    ),
  ];
  // 120 triangles, budget 12: only the largest box remains
  const far = getFarParts(few, 1);
  expect(far).toHaveLength(1);
  expect(getPartSize(far[0])).toBe(1);
});

test("parts of one size that exceed the budget are taken by volume", () => {
  const largest = part("box", "wood", [0, 0, 0], [1, 1, 1]);
  const parts = [
    part("box", "wood", [0, 0, 0], [1, 0.5, 0.5]),
    largest,
    part("box", "wood", [0, 0, 0], [1, 1, 0.9]),
    // 36 + 96 triangles: budget 13, room for one box
    ...Array.from({ length: 8 }, () =>
      part("box", "wood", [0, 0, 0], [0.01, 0.01, 0.01]),
    ),
  ];
  expect(getFarParts(parts, 1)).toEqual([largest]);
});

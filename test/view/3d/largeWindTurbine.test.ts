import { expect, test, vi } from "vitest";

vi.mock("@babylonjs/core", () => ({ Vector3: class {} }));

import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import {
  LARGE_HUB_HEIGHT,
  LARGE_ROTOR_RADIUS,
  LARGE_ROTOR_RPM,
  MIN_BLADE_CLEARANCE,
  getLargeHubPosition,
  getLargeWindTurbineLayout,
  getLargeWindTurbineRotorLayout,
} from "../../../src/view/3d/largeWindTurbine";
import {
  HUB_HEIGHT,
  ROTOR_RADIUS,
  ROTOR_RPM,
  getRotorAngle,
} from "../../../src/view/3d/windTurbine";

// the inner radius of a hex with side 1
const INNER_RADIUS = Math.sqrt(3) / 2;

test("the hub is at 3.9 and the rotor radius 1.65, much larger than the small turbine", () => {
  expect(LARGE_HUB_HEIGHT).toBe(3.9);
  expect(LARGE_ROTOR_RADIUS).toBe(1.65);
  expect(LARGE_HUB_HEIGHT).toBeGreaterThan(HUB_HEIGHT);
  expect(LARGE_ROTOR_RADIUS).toBeGreaterThan(ROTOR_RADIUS);
  expect(getLargeHubPosition(1).y).toBe(3.9);
  expect(getLargeHubPosition(2).y).toBe(7.8);
  const nacelle = (size: number) =>
    getLargeWindTurbineLayout(size).find((p) => p.shape === "box")!;
  expect(nacelle(1).y).toBeCloseTo(LARGE_HUB_HEIGHT);
  expect(nacelle(2).y).toBeCloseTo(LARGE_HUB_HEIGHT * 2);
});

test("the blade tips stay at least 2.2 above the ground and within the radius", () => {
  expect(LARGE_HUB_HEIGHT - LARGE_ROTOR_RADIUS).toBeGreaterThanOrEqual(
    MIN_BLADE_CLEARANCE,
  );
  for (const size of [1, 2]) {
    const hub = getLargeHubPosition(size);
    const blades = getLargeWindTurbineRotorLayout(size).filter(
      (p) => p.shape === "box",
    );
    expect(blades).toHaveLength(3);
    for (const blade of blades) {
      expect(blade.width).toBeLessThan(blade.depth);
      expect(blade.x).toBeCloseTo(hub.x);
      const tip = Math.hypot(
        Math.hypot(blade.y - hub.y, blade.z - hub.z) + blade.height / 2,
        blade.depth / 2,
      );
      expect(tip).toBeLessThanOrEqual(LARGE_ROTOR_RADIUS * size);
      expect(tip).toBeGreaterThan(LARGE_ROTOR_RADIUS * size * 0.9);
    }
    const angles = blades.map((blade) => blade.tilt);
    expect(angles[1] - angles[0]).toBeCloseTo((2 * Math.PI) / 3);
    expect(angles[2] - angles[1]).toBeCloseTo((2 * Math.PI) / 3);
    expect(getLargeWindTurbineRotorLayout(size)).toHaveLength(4);
  }
});

test("the foundation is round and the tower tapers, both inside the tile", () => {
  const [foundation, ...rest] = getLargeWindTurbineLayout(1);
  expect(foundation).toMatchObject({ shape: "cylinder", color: "concrete" });
  expect(foundation.width / 2).toBeLessThan(INNER_RADIUS);
  const tower = rest.filter((p) => p.shape === "cylinder");
  expect(tower.length).toBeGreaterThan(1);
  for (let i = 0; i < tower.length; i++) {
    expect(tower[i].color).toBe("white");
    expect(tower[i].width / 2).toBeLessThan(foundation.width / 2);
    if (i > 0) {
      expect(tower[i].width).toBeLessThan(tower[i - 1].width);
    }
  }
  const top = Math.max(...tower.map((p) => p.y + p.height / 2));
  expect(top).toBeCloseTo(LARGE_HUB_HEIGHT - 0.15);
});

test("the rotor turns 18 rpm, slower than the small one", () => {
  expect(LARGE_ROTOR_RPM).toBe(18);
  expect(LARGE_ROTOR_RPM).toBeLessThan(ROTOR_RPM);
  const tile = { q: 1, r: 2 };
  const start = getRotorAngle(tile, 0, LARGE_ROTOR_RPM);
  // a full turn takes 60 / 18 seconds
  expect(getRotorAngle(tile, 60 / 18, LARGE_ROTOR_RPM)).toBeCloseTo(start);
});

test("the model stays below 1,000 triangles", () => {
  const triangles =
    (buildGeometry(getLargeWindTurbineLayout(1)).indices.length +
      buildGeometry(getLargeWindTurbineRotorLayout(1)).indices.length) /
    3;
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThan(1000);
});

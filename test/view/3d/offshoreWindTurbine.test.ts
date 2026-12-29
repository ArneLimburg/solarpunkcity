import { expect, test, vi } from "vitest";

vi.mock("@babylonjs/core", () => ({ Vector3: class {} }));

import {
  DIRECTIONS,
  hexDistance,
  hexToPixel,
} from "../../../src/engine/hexGeometry";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import {
  OFFSHORE_HUB_HEIGHT,
  OFFSHORE_ROTOR_RADIUS,
  OFFSHORE_ROTOR_RPM,
  getOffshoreHubPosition,
  getOffshoreWindTurbineLayout,
  getOffshoreWindTurbineRotorLayout,
} from "../../../src/view/3d/offshoreWindTurbine";
import { OFFSHORE_WIND_TURBINE_MIN_DISTANCE } from "../../../src/engine/gameDefinitions";
import { LARGE_ROTOR_RPM } from "../../../src/view/3d/largeWindTurbine";
import { getRotorAngle } from "../../../src/view/3d/windTurbine";

test("the hub is at 5, the rotor radius 2.8 and it turns about 8 times a minute", () => {
  expect(OFFSHORE_HUB_HEIGHT).toBe(5);
  expect(OFFSHORE_ROTOR_RADIUS).toBe(2.8);
  expect(OFFSHORE_ROTOR_RPM).toBe(8);
  expect(OFFSHORE_ROTOR_RPM).toBeLessThan(LARGE_ROTOR_RPM);
  expect(getOffshoreHubPosition(1).y).toBe(5);
  expect(getOffshoreHubPosition(2).y).toBe(10);
  const tile = { q: 1, r: 2 };
  const start = getRotorAngle(tile, 0, OFFSHORE_ROTOR_RPM);
  expect(getRotorAngle(tile, 60 / 8, OFFSHORE_ROTOR_RPM)).toBeCloseTo(start);
});

test("a yellow foundation stands in the water below a slim white tower", () => {
  const [foundation, ...rest] = getOffshoreWindTurbineLayout(1);
  expect(foundation).toMatchObject({ shape: "cylinder", color: "sunflower" });
  expect(foundation.y - foundation.height / 2).toBeLessThan(0);
  expect(foundation.width / 2).toBeLessThan(Math.sqrt(3) / 2);
  const tower = rest.filter((p) => p.shape === "cylinder");
  expect(tower.length).toBeGreaterThan(1);
  for (const [i, segment] of tower.entries()) {
    expect(segment.color).toBe("white");
    if (i > 0) {
      expect(segment.width).toBeLessThan(tower[i - 1].width);
    }
  }
  const nacelle = rest.find((p) => p.shape === "box")!;
  expect(nacelle.y).toBeCloseTo(OFFSHORE_HUB_HEIGHT);
});

test("the rotor has a hub and three blades within the radius", () => {
  const hub = getOffshoreHubPosition(1);
  const parts = getOffshoreWindTurbineRotorLayout(1);
  expect(parts).toHaveLength(4);
  for (const blade of parts.filter((p) => p.shape === "box")) {
    const tip = Math.hypot(
      Math.hypot(blade.y - hub.y, blade.z - hub.z) + blade.height / 2,
      blade.depth / 2,
    );
    expect(tip).toBeLessThanOrEqual(OFFSHORE_ROTOR_RADIUS);
    expect(tip).toBeGreaterThan(OFFSHORE_ROTOR_RADIUS * 0.9);
  }
});

test("the model stays below 1,000 triangles", () => {
  const triangles =
    (buildGeometry(getOffshoreWindTurbineLayout(1)).indices.length +
      buildGeometry(getOffshoreWindTurbineRotorLayout(1)).indices.length) /
    3;
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThanOrEqual(1000);
});

test("two rotors at the minimum distance do not overlap in any wind direction", () => {
  // the offsets of all tiles at the minimum distance, in the plane
  const offsets = [];
  for (let q = -8; q <= 8; q++) {
    for (let r = -8; r <= 8; r++) {
      if (
        hexDistance({ q: 0, r: 0 }, { q, r }) >=
        OFFSHORE_WIND_TURBINE_MIN_DISTANCE
      ) {
        offsets.push(hexToPixel(q, r));
      }
    }
  }
  expect(offsets.length).toBeGreaterThan(DIRECTIONS.length);
  // both turbines face the same wind, so their hubs keep the distance of their
  // tiles; each rotor sweeps a disc around its hub, inside a sphere of the
  // rotor radius, so the rotors are apart if the spheres are, whatever the
  // direction of the wind
  for (const offset of offsets) {
    expect(Math.hypot(offset.x, offset.z)).toBeGreaterThan(
      2 * OFFSHORE_ROTOR_RADIUS,
    );
  }
});

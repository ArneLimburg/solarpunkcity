import { expect, test } from "vitest";
import {
  APARTMENT_FACILITIES,
  APARTMENT_ROTOR_RPM,
  VISITOR_SPOTS,
  getApartmentHubPosition,
  getApartmentLayout,
  getApartmentRotorLayout,
} from "../../../src/view/3d/apartment";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import {
  EMISSIVE_COLORS,
  FarmPalette,
  rotateY,
  type FarmPart,
} from "../../../src/view/3d/farms";
import { pixelToHex } from "../../../src/engine/hexGeometry";

test("the apartment building has a non-empty, deterministic layout", () => {
  const layout = getApartmentLayout(1);
  expect(layout.length).toBeGreaterThan(0);
  expect(getApartmentLayout(1)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
});

test("no part leaves 80 % of the hex radius", () => {
  for (const part of getApartmentLayout(1)) {
    for (const [sx, sz] of [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]) {
      const corner = rotateY(
        { x: (sx * part.width) / 2, z: (sz * part.depth) / 2 },
        part.rotation,
      );
      expect(
        Math.hypot(part.x + corner.x, part.z + corner.z),
      ).toBeLessThanOrEqual(0.8 + 1e-9);
    }
  }
});

test("the building is about 1.5 tall with a roof above and within budget", () => {
  const layout = getApartmentLayout(1);
  const tower = layout[0];
  expect(tower.height).toBeCloseTo(1.5);
  expect(Math.max(...layout.map((p) => p.y + p.height / 2))).toBeGreaterThan(
    1.5,
  );
  expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(1000);
  const colors = new Set(layout.map((p) => p.color));
  for (const color of ["ochre", "darkGlass", "solar", "plant", "wood"]) {
    expect(colors.has(color as never)).toBe(true);
  }
});

test("the rotor parts at angle 0 complete the previous layout", () => {
  const rotor = getApartmentRotorLayout(1);
  expect(rotor).toHaveLength(3);
  const hub = getApartmentHubPosition(1);
  const layout = getApartmentLayout(1);
  // the mast stays in the static layout, the blades are only in the rotor
  expect(layout[layout.length - 1].shape).toBe("cylinder");
  expect(layout.some((p) => p.color === "concrete" && p.width === 0.01)).toBe(
    false,
  );
  // blade 0 points up from the hub, 0.03 in front of the mast
  expect(rotor[0].x).toBeCloseTo(0.33);
  expect(rotor[0].y).toBeCloseTo(hub.y + 0.14);
  expect(rotor[0].z).toBeCloseTo(hub.z);
  expect(getApartmentRotorLayout(2)[0].y).toBeCloseTo(rotor[0].y * 2);
  expect(getApartmentHubPosition(2).y).toBeCloseTo(hub.y * 2);
  expect(APARTMENT_ROTOR_RPM).toBe(60);
});

test("the building with its rotor stays below 1,000 triangles", () => {
  const all = [...getApartmentLayout(1), ...getApartmentRotorLayout(1)];
  expect(buildGeometry(all).indices.length / 3).toBeLessThan(1000);
});

const key = (part: FarmPart) => JSON.stringify(part);
const top = (part: FarmPart) => part.y + part.height / 2;

test.each(APARTMENT_FACILITIES)(
  "the %s variant differs from the plain house only on the ground floor",
  (facility) => {
    const plain = getApartmentLayout(1);
    const variant = getApartmentLayout(1, facility);
    const plainKeys = new Set(plain.map(key));
    const variantKeys = new Set(variant.map(key));
    const removed = plain.filter((part) => !variantKeys.has(key(part)));
    const added = variant.filter((part) => !plainKeys.has(key(part)));
    // the front windows are replaced, the front differs
    expect(removed.length).toBeGreaterThan(0);
    expect(added.length).toBeGreaterThan(0);
    // below the first floor (story height 0.3, awning included)
    for (const part of [...removed, ...added]) {
      expect(top(part)).toBeLessThanOrEqual(0.3 + 1e-9);
    }
    // the upper floors, roof and mast are kept
    expect(variant.filter((part) => top(part) > 0.3).map(key)).toEqual(
      plain.filter((part) => top(part) > 0.3).map(key),
    );
    // inside the tile
    for (const part of added) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const corner = rotateY(
            { x: (sx * part.width) / 2, z: (sz * part.depth) / 2 },
            part.rotation,
          );
          const hex = pixelToHex({
            x: part.x + corner.x,
            z: part.z + corner.z,
          });
          expect(Math.abs(hex.q) + Math.abs(hex.r)).toBe(0);
        }
      }
    }
    // within budget, including the rotor
    const all = [...variant, ...getApartmentRotorLayout(1)];
    expect(buildGeometry(all).indices.length / 3).toBeLessThanOrEqual(1000);
    // at most three meshes (opaque, glass, glow)
    const meshes = new Set(
      variant.map((part) =>
        part.color === "glass"
          ? "glass"
          : EMISSIVE_COLORS.includes(part.color)
            ? "glow"
            : "opaque",
      ),
    );
    expect(meshes.size).toBeLessThanOrEqual(3);
    expect(getApartmentLayout(1, facility)).toEqual(variant);
  },
);

test("each facility has a front of its own", () => {
  const fronts = APARTMENT_FACILITIES.map((facility) =>
    getApartmentLayout(1, facility).map(key).join(),
  );
  expect(new Set(fronts).size).toBe(APARTMENT_FACILITIES.length);
});

test("the visitor spots lie inside the tile and outside the walls", () => {
  expect(VISITOR_SPOTS.length).toBeGreaterThanOrEqual(6);
  for (const { x, z } of VISITOR_SPOTS) {
    const hex = pixelToHex({ x, z });
    expect(Math.abs(hex.q) + Math.abs(hex.r)).toBe(0);
    // the tower reaches to 0.4 on every side
    expect(Math.max(Math.abs(x), Math.abs(z))).toBeGreaterThan(0.4);
    // and none stands under an awning or crate in front of the door
    for (const part of getApartmentLayout(1, "Club")) {
      const inside =
        Math.abs(x - part.x) < part.width / 2 &&
        Math.abs(z - part.z) < part.depth / 2 &&
        top(part) > 0 &&
        part.y - part.height / 2 < 0.1;
      expect(inside).toBe(false);
    }
  }
});

test("the layout scales with the hex size", () => {
  const small = getApartmentLayout(1);
  getApartmentLayout(2).forEach((part, i) => {
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
  });
});

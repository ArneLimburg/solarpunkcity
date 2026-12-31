import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import {
  FIELD_SOLAR_RING,
  getFieldCenters,
  getFieldPanelLayout,
  getFieldSolarLayout,
} from "../../../src/view/3d/fieldSolar";
import { getFarmLayout, ring } from "../../../src/view/3d/farms";
import { PANEL_TILT } from "../../../src/view/3d/solarField";

const panels = (type: "Farm" | "AgroIndustrial", hexSize = 1) =>
  getFieldSolarLayout(type, hexSize).filter((p) => p.color === "solar");

// the tile of the ring that holds the point, or undefined
function tileOf(distance: number, x: number, z: number) {
  return ring(distance).find(
    (tile) =>
      Math.abs(x - tile.x) <= Math.sqrt(3) / 2 &&
      Math.abs(z - tile.z) + Math.abs(x - tile.x) / Math.sqrt(3) <= 1,
  );
}

test("panels cover exactly the 6 fields of a farm and the 12 of an agro-industrial farm", () => {
  for (const [type, fields] of [
    ["Farm", 6],
    ["AgroIndustrial", 12],
  ] as const) {
    const tiles = new Set(
      panels(type).map((p) => {
        const tile = tileOf(FIELD_SOLAR_RING[type]!, p.x, p.z);
        expect(tile).toBeDefined();
        return `${tile!.dq},${tile!.dr}`;
      }),
    );
    expect(tiles.size).toBe(fields);
  }
});

test("the panels of one field stay inside its tile and all fields together are the whole layout", () => {
  for (const type of ["Farm", "AgroIndustrial"] as const) {
    const one = getFieldPanelLayout(1);
    const centers = getFieldCenters(type, 1);
    expect(centers).toHaveLength(FIELD_SOLAR_RING[type]! * 6);
    for (const p of one) {
      for (const dx of [-1, 1]) {
        for (const dz of [-1, 1]) {
          const x = p.x + (dx * p.width) / 2;
          const z = p.z + (dz * p.depth * Math.cos(p.tilt)) / 2;
          expect(Math.abs(x)).toBeLessThanOrEqual(Math.sqrt(3) / 2);
          expect(Math.abs(z) + Math.abs(x) / Math.sqrt(3)).toBeLessThanOrEqual(
            1,
          );
        }
      }
    }
    const all = getFieldSolarLayout(type, 1);
    expect(all).toHaveLength(one.length * centers.length);
    centers.forEach((center, field) => {
      one.forEach((p, index) => {
        const together = all[field * one.length + index];
        expect(together.x).toBeCloseTo(p.x + center.x);
        expect(together.z).toBeCloseTo(p.z + center.z);
        expect(together.y).toBe(p.y);
        expect(together.color).toBe(p.color);
      });
    });
  }
  expect(getFieldCenters("OrganicHomestead", 1)).toEqual([]);
});

test("farms without fields get no panels", () => {
  expect(getFieldSolarLayout("OrganicHomestead", 1)).toEqual([]);
});

test("every part lies inside the footprint and the panels are above the crop rows", () => {
  for (const [type, distance] of [
    ["Farm", 1],
    ["AgroIndustrial", 2],
  ] as const) {
    const fields = getFarmLayout(type, 1).filter(
      (p) => (p.color === "grain" || p.color === "plant") && p.height === 0.08,
    );
    expect(fields.length).toBe(distance === 1 ? 24 : 48);
    const cropTop = Math.max(...fields.map((p) => p.y + p.height / 2));
    for (const p of getFieldSolarLayout(type, 1)) {
      // the extreme points along X and Z of the part
      for (const dx of [-1, 1]) {
        for (const dz of [-1, 1]) {
          const x = p.x + (dx * p.width) / 2;
          const z = p.z + (dz * p.depth * Math.cos(p.tilt)) / 2;
          expect(tileOf(distance, x, z)).toBeDefined();
        }
      }
    }
    for (const p of panels(type)) {
      const lowest = p.y - (p.depth / 2) * Math.sin(-p.tilt);
      expect(lowest).toBeGreaterThan(cropTop);
    }
  }
});

test("all panels face the same direction", () => {
  for (const type of ["Farm", "AgroIndustrial"] as const) {
    for (const p of panels(type)) {
      expect(p.rotation).toBe(0);
      expect(p.tilt).toBe(PANEL_TILT);
    }
  }
});

test("the extended farms stay within the triangle budget and scale with the hex size", () => {
  for (const [type, budget] of [
    ["Farm", 7000],
    ["AgroIndustrial", 19000],
  ] as const) {
    const triangles = (hexSize: number) =>
      buildGeometry([
        ...getFarmLayout(type, hexSize),
        ...getFieldSolarLayout(type, hexSize),
      ]).indices.length / 3;
    expect(triangles(1)).toBeLessThan(budget);
    expect(triangles(2)).toBe(triangles(1));
    expect(getFieldSolarLayout(type, 2)[0].x).toBe(
      getFieldSolarLayout(type, 1)[0].x * 2,
    );
  }
});

import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, type FarmPart } from "../../../src/view/3d/farms";
import {
  getPumpedStorageLayout,
  PENSTOCK,
  TILE_CENTERS,
} from "../../../src/view/3d/pumpedStorage";

const parts = () => getPumpedStorageLayout(1);
const byColor = (color: string) => parts().filter((p) => p.color === color);
const inHex = (x: number, z: number, center: { x: number; z: number }) =>
  Math.abs(x - center.x) <= Math.sqrt(3) / 2 + 1e-9 &&
  Math.abs(x - center.x) / Math.sqrt(3) + Math.abs(z - center.z) <= 1 + 1e-9;
const inFootprint = (x: number, z: number) =>
  TILE_CENTERS.some((center) => inHex(x, z, center));

describe("the pumped storage plant model", () => {
  test("every color is part of the palette", () => {
    for (const p of parts()) {
      expect(FarmPalette).toHaveProperty(p.color);
    }
  });

  test("a lower basin with water, a powerhouse with a green roof and solar panels", () => {
    expect(byColor("glass").filter((p) => p.width > 1)).toHaveLength(1);
    expect(byColor("stone").some((p) => p.width > 1.5)).toBe(true);
    expect(byColor("wood")).toHaveLength(1);
    expect(byColor("moss")).toHaveLength(1);
    const panels = byColor("solar");
    expect(panels).toHaveLength(2);
    expect(panels.every((p) => p.tilt !== 0)).toBe(true);
  });

  test("the penstock runs from the powerhouse towards the mountain edge", () => {
    const pipe = byColor("concrete").find((p) => p.shape === "log")!;
    const reach = (Math.abs(Math.sin(pipe.tilt)) * pipe.height) / 2;
    expect(pipe.z - reach).toBeCloseTo(PENSTOCK.endZ);
    expect(pipe.z + reach).toBeCloseTo(PENSTOCK.startZ);
    // it leaves the back tiles and climbs up the slope behind the plant
    expect(pipe.z - reach).toBeLessThan(-3);
    const top = pipe.y + (Math.cos(pipe.tilt) * pipe.height) / 2;
    const bottom = pipe.y - (Math.cos(pipe.tilt) * pipe.height) / 2;
    expect(top).toBeGreaterThan(bottom);
    expect(byColor("darkWood").filter((p) => p.width === 0.08)).toHaveLength(5);
  });

  test("every part lies on the seven tiles", () => {
    const corners = (p: FarmPart) =>
      [-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => ({
          x: p.x + (sx * p.width) / 2,
          z: p.z + (sz * p.depth) / 2,
        })),
      );
    // the penstock with its supports and portal leaves the tiles up the slope
    const onTiles = (q: FarmPart) => q.z - q.depth / 2 > -2.3;
    for (const p of parts().filter(
      (q) => (q.tilt === 0 || q.shape === "box") && onTiles(q),
    )) {
      for (const { x, z } of corners(p)) {
        expect(inFootprint(x, z)).toBe(true);
      }
    }
    // the tilted pipe starts on the tiles and ends beyond them
    const pipe = byColor("concrete").find((p) => p.shape === "log")!;
    expect(inFootprint(PENSTOCK.x, PENSTOCK.startZ)).toBe(true);
    expect(inFootprint(PENSTOCK.x, PENSTOCK.endZ)).toBe(false);
    expect(pipe.x).toBe(PENSTOCK.x);
  });

  test("the model stays below 7,000 triangles and scales with the hex size", () => {
    const triangles = buildGeometry(parts()).indices.length / 3;
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThanOrEqual(7000);
    expect(getPumpedStorageLayout(2)[0].width).toBe(parts()[0].width * 2);
  });
});

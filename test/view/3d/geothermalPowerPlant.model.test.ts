import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette } from "../../../src/view/3d/farms";
import {
  getGeothermalPowerPlantLayout,
  TILE_CENTERS,
} from "../../../src/view/3d/geothermalPowerPlant";

const parts = () => getGeothermalPowerPlantLayout(1);
const byColor = (color: string) => parts().filter((p) => p.color === color);
const inHex = (x: number, z: number, center: { x: number; z: number }) =>
  Math.abs(x - center.x) <= Math.sqrt(3) / 2 + 1e-9 &&
  Math.abs(x - center.x) / Math.sqrt(3) + Math.abs(z - center.z) <= 1 + 1e-9;
const inFootprint = (x: number, z: number) =>
  TILE_CENTERS.some((center) => inHex(x, z, center));

describe("the geothermal power plant model", () => {
  test("every color is part of the palette", () => {
    for (const p of parts()) {
      expect(FarmPalette).toHaveProperty(p.color);
    }
  });

  test("a timber hall with a green roof and solar panels, four coolers with fans", () => {
    expect(byColor("wood")).toHaveLength(1);
    expect(byColor("moss").filter((p) => p.width > 1)).toHaveLength(1);
    expect(byColor("solar")).toHaveLength(2);
    expect(byColor("concrete")).toHaveLength(4);
    expect(
      byColor("darkGlass").filter((p) => p.shape === "cylinder"),
    ).toHaveLength(4);
  });

  test("two well heads lead to the hall through insulated pipes", () => {
    const heads = byColor("stone").filter((p) => Math.abs(p.x) > 1.5);
    expect(heads).toHaveLength(2);
    const pipes = byColor("white").filter(
      (p) => p.shape === "box" && p.width === 1,
    );
    expect(pipes).toHaveLength(2);
    for (const pipe of pipes) {
      expect(Math.abs(pipe.x) - pipe.width / 2).toBeCloseTo(0.5);
    }
  });

  test("every part lies on the seven tiles", () => {
    for (const p of parts()) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          expect(
            inFootprint(p.x + (sx * p.width) / 2, p.z + (sz * p.depth) / 2),
          ).toBe(true);
        }
      }
    }
  });

  test("the model stays below 7,000 triangles and scales with the hex size", () => {
    const triangles = buildGeometry(parts()).indices.length / 3;
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThanOrEqual(7000);
    expect(getGeothermalPowerPlantLayout(2)[0].width).toBe(
      parts()[0].width * 2,
    );
  });
});

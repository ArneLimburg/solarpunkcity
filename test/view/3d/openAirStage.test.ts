import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, type FarmPart } from "../../../src/view/3d/farms";
import {
  getOpenAirStageLayout,
  getVisitorSpots,
  TILE_CENTERS,
  VISITOR_SPOTS,
} from "../../../src/view/3d/openAirStage";

const parts = () => getOpenAirStageLayout(1);
const byColor = (color: string) => parts().filter((p) => p.color === color);
const inHex = (x: number, z: number, center: { x: number; z: number }) =>
  Math.abs(x - center.x) <= Math.sqrt(3) / 2 + 1e-9 &&
  Math.abs(x - center.x) / Math.sqrt(3) + Math.abs(z - center.z) <= 1 + 1e-9;
const inFootprint = (x: number, z: number) =>
  TILE_CENTERS.some((center) => inHex(x, z, center));

describe("the open-air stage model", () => {
  test("every color is part of the palette", () => {
    for (const p of parts()) {
      expect(FarmPalette).toHaveProperty(p.color);
    }
  });

  test("a timber stage with a roof on four posts", () => {
    expect(byColor("wood").filter((p) => p.width === 1)).toHaveLength(1);
    expect(byColor("roof").filter((p) => p.shape === "prism")).toHaveLength(2);
    expect(byColor("darkWood").filter((p) => p.height === 0.32)).toHaveLength(
      4,
    );
  });

  test("two speaker towers and two light masts", () => {
    expect(byColor("darkGlass")).toHaveLength(2);
    expect(byColor("sunflower")).toHaveLength(2);
    expect(byColor("darkWood").filter((p) => p.height === 0.5)).toHaveLength(2);
  });

  test("a meadow on the ring and a few trees", () => {
    expect(
      byColor("plant").filter((p) => p.shape === "box").length,
    ).toBeGreaterThanOrEqual(7);
    expect(byColor("bark")).toHaveLength(4);
    expect(byColor("plant").filter((p) => p.shape === "sphere")).toHaveLength(
      4,
    );
  });

  test("a kiosk with a door, a window and solar panels", () => {
    const panels = byColor("solar");
    expect(panels).toHaveLength(2);
    expect(panels.every((p) => p.tilt > 0)).toBe(true);
    expect(byColor("glass")).toHaveLength(1);
    expect(byColor("darkWood").filter((p) => p.height === 0.14)).toHaveLength(
      1,
    );
  });

  test("every part lies on the seven tiles", () => {
    const corners = (p: FarmPart) =>
      [-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => ({
          x: p.x + (sx * p.width) / 2,
          z: p.z + (sz * p.depth) / 2,
        })),
      );
    for (const p of parts()) {
      for (const { x, z } of corners(p)) {
        expect(inFootprint(x, z)).toBe(true);
      }
    }
  });

  test("ten distinct visitor spots lie on the meadow", () => {
    expect(VISITOR_SPOTS).toHaveLength(10);
    expect(new Set(VISITOR_SPOTS.map(({ x, z }) => `${x}/${z}`)).size).toBe(10);
    for (const { x, z } of VISITOR_SPOTS) {
      expect(inFootprint(x, z)).toBe(true);
    }
  });

  test("the visitor spots scale with the hex size", () => {
    expect(getVisitorSpots(1)).toEqual(VISITOR_SPOTS);
    expect(getVisitorSpots(2)[1]).toEqual({
      x: VISITOR_SPOTS[1].x * 2,
      z: VISITOR_SPOTS[1].z * 2,
    });
  });

  test("the model stays below 7,000 triangles and scales with the hex size", () => {
    const triangles = buildGeometry(parts()).indices.length / 3;
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThan(7000);
    expect(getOpenAirStageLayout(2)[0].width).toBe(parts()[0].width * 2);
  });
});

import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, type FarmPart } from "../../../src/view/3d/farms";
import { hexToPixel, pixelToHex } from "../../../src/engine/hexGeometry";
import {
  getMovementPoints,
  getSportsFieldLayout,
  getVisitorSpots,
  PITCH,
  TILE_CENTERS,
  VISITOR_SPOTS,
} from "../../../src/view/3d/sportsField";

const parts = () => getSportsFieldLayout(1);
const byColor = (color: string) => parts().filter((p) => p.color === color);
const inHex = (x: number, z: number, center: { x: number; z: number }) =>
  Math.abs(x - center.x) <= Math.sqrt(3) / 2 + 1e-9 &&
  Math.abs(x - center.x) / Math.sqrt(3) + Math.abs(z - center.z) <= 1 + 1e-9;
const inFootprint = (x: number, z: number) =>
  TILE_CENTERS.some((center) => inHex(x, z, center));

describe("the sports field model", () => {
  test("every color is part of the palette", () => {
    for (const p of parts()) {
      expect(FarmPalette).toHaveProperty(p.color);
    }
  });

  test("a grass pitch with white lines and two goals on the center tile", () => {
    const grass = byColor("plant").find((p) => p.shape === "box")!;
    expect(grass.x).toBe(0);
    expect(grass.z).toBe(0);
    expect(grass.width).toBe(PITCH.width);
    expect(byColor("white").filter((p) => p.height === 0.004)).toHaveLength(5);
    const posts = byColor("white").filter((p) => p.height === 0.14);
    expect(posts).toHaveLength(4);
    const bars = byColor("white").filter((p) => p.depth === 0.26);
    expect(bars).toHaveLength(2);
    expect(Math.min(...bars.map((g) => g.x))).toBeLessThan(0);
    expect(Math.max(...bars.map((g) => g.x))).toBeGreaterThan(0);
  });

  test("a running track surrounds the pitch", () => {
    const track = byColor("awning");
    expect(track).toHaveLength(4);
    const reach = (p: FarmPart) => [
      Math.abs(p.x) + p.width / 2,
      Math.abs(p.z) + p.depth / 2,
    ];
    expect(Math.max(...track.map((p) => reach(p)[0]))).toBeGreaterThan(
      PITCH.width / 2,
    );
    expect(Math.max(...track.map((p) => reach(p)[1]))).toBeGreaterThan(
      PITCH.depth / 2,
    );
  });

  test("a timber grandstand with a green roof", () => {
    const rows = byColor("wood").filter((p) => p.width === 1);
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((p) => p.height)).size).toBe(3);
    expect(byColor("moss").filter((p) => p.shape === "prism")).toHaveLength(1);
    expect(byColor("darkWood").filter((p) => p.height === 0.28)).toHaveLength(
      4,
    );
  });

  test("a changing hut with a door, a window and solar panels", () => {
    expect(byColor("roof").filter((p) => p.shape === "prism")).toHaveLength(1);
    const panels = byColor("solar");
    expect(panels).toHaveLength(2);
    expect(panels.every((p) => p.tilt > 0)).toBe(true);
    expect(byColor("glass")).toHaveLength(1);
    expect(byColor("darkWood").filter((p) => p.height === 0.14)).toHaveLength(
      1,
    );
  });

  test("trees stand along the edge", () => {
    expect(byColor("bark")).toHaveLength(8);
    expect(byColor("plant").filter((p) => p.shape === "sphere")).toHaveLength(
      8,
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

  test("eight distinct visitor spots lie on the pitch", () => {
    expect(VISITOR_SPOTS).toHaveLength(8);
    expect(new Set(VISITOR_SPOTS.map(({ x, z }) => `${x}/${z}`)).size).toBe(8);
    for (const { x, z } of VISITOR_SPOTS) {
      expect(Math.abs(x)).toBeLessThan(PITCH.width / 2);
      expect(Math.abs(z)).toBeLessThan(PITCH.depth / 2);
    }
  });

  test("the visitor spots scale with the hex size", () => {
    expect(getVisitorSpots(1)).toEqual(VISITOR_SPOTS);
    expect(getVisitorSpots(2)[1]).toEqual({
      x: VISITOR_SPOTS[1].x * 2,
      z: VISITOR_SPOTS[1].z * 2,
    });
  });

  test("the movement points of every spot stay inside the center tile, start at the spot and differ in a row", () => {
    const center = hexToPixel(2, -1);
    VISITOR_SPOTS.forEach((spot, index) => {
      const points = getMovementPoints(index, 1);
      expect(points[0]).toEqual(spot);
      points.forEach((point, i) => {
        const next = points[(i + 1) % points.length];
        expect(point.x === next.x && point.z === next.z).toBe(false);
        expect(
          pixelToHex({ x: center.x + point.x, z: center.z + point.z }),
        ).toEqual({ q: 2, r: -1 });
      });
    });
    expect(getMovementPoints(0, 2)[1].x).toBe(getMovementPoints(0, 1)[1].x * 2);
  });

  test("the model stays below 7,000 triangles and scales with the hex size", () => {
    const triangles = buildGeometry(parts()).indices.length / 3;
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThan(7000);
    expect(getSportsFieldLayout(2)[0].width).toBe(parts()[0].width * 2);
  });
});

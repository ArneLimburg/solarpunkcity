import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { getFarParts } from "../../../src/view/3d/farModel";
import { FarmPalette, rotateY } from "../../../src/view/3d/farms";
import {
  HIGH_RISE_FACILITIES,
  TILE_CENTERS,
  getHighRiseFrontLayout,
  getHighRiseFrontPlacement,
  getHighRiseWingTile,
} from "../../../src/view/3d/highRise";
import {
  SKYSCRAPER_FLOORS,
  SKYSCRAPER_HEIGHT,
  SKYSCRAPER_SECTIONS,
  getSkyscraperLayout,
} from "../../../src/view/3d/skyscraper";

const parts = () => getSkyscraperLayout(1);
const inHex = (x: number, z: number, center: { x: number; z: number }) =>
  Math.abs(x - center.x) <= Math.sqrt(3) / 2 + 1e-9 &&
  Math.abs(x - center.x) / Math.sqrt(3) + Math.abs(z - center.z) <= 1 + 1e-9;
const inFootprint = (x: number, z: number) =>
  TILE_CENTERS.some((center) => inHex(x, z, center));

describe("the fronts of the skyscraper", () => {
  test("each front stays inside its outer tile", () => {
    for (const [tile, facility] of HIGH_RISE_FACILITIES.entries()) {
      const { x, z, angle } = getHighRiseFrontPlacement(tile);
      for (const p of getHighRiseFrontLayout(1, facility)) {
        const moved = rotateY(p, angle);
        expect(inHex(x + moved.x, z + moved.z, getHighRiseWingTile(tile))).toBe(
          true,
        );
      }
    }
  });

  test("the skyscraper with all six fronts has at most 7,000 triangles", () => {
    const all = [
      ...parts(),
      ...HIGH_RISE_FACILITIES.flatMap((facility) =>
        getHighRiseFrontLayout(1, facility),
      ),
    ];
    expect(buildGeometry(all).indices.length / 3).toBeLessThanOrEqual(7000);
  });
});

describe("the skyscraper model", () => {
  test("every color is part of the palette", () => {
    for (const p of parts()) {
      expect(FarmPalette).toHaveProperty(p.color);
    }
  });

  test("it has 50 floors of the high-rise floor height, 15 units high", () => {
    expect(SKYSCRAPER_FLOORS).toBe(50);
    expect(SKYSCRAPER_HEIGHT).toBeCloseTo(15);
    const last = SKYSCRAPER_SECTIONS[SKYSCRAPER_SECTIONS.length - 1];
    expect(last.to).toBe(50);
    const bodies = parts().filter((p) => p.color === "white");
    const top = Math.max(...bodies.map((p) => p.y + p.height / 2));
    expect(top).toBeCloseTo(15);
  });

  test("the tower narrows in two steps, each with a planted terrace", () => {
    const widths = SKYSCRAPER_SECTIONS.map((s) => s.width);
    expect(widths[1]).toBeLessThan(widths[0]);
    expect(widths[2]).toBeLessThan(widths[1]);
    const bodies = parts().filter((p) => p.color === "white");
    expect(bodies.map((p) => p.width)).toEqual(widths);
    const terraces = parts().filter(
      (p) => p.color === "moss" && p.height === 0.03 && p.y > 1,
    );
    // two terraces and the roof
    expect(terraces).toHaveLength(3);
  });

  test("balconies and terraces are planted, the upper facade has solar panels and the roof a garden", () => {
    const solar = parts().filter((p) => p.color === "solar");
    expect(solar.some((p) => p.y > 7.5 && p.y < 15)).toBe(true);
    expect(solar.some((p) => p.y > 15)).toBe(true);
    expect(
      parts().filter((p) => p.color === "plant" && p.shape === "sphere").length,
    ).toBeGreaterThan(10);
  });

  test("the ground floor has one wing on each of the six outer tiles", () => {
    const wings = parts().filter(
      (p) => p.color === "plank" && p.height === 0.4,
    );
    expect(wings).toHaveLength(6);
    for (const center of TILE_CENTERS.slice(1)) {
      expect(wings.filter((w) => inHex(w.x, w.z, center))).toHaveLength(1);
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

  test("the model stays below 4,000 triangles and scales with the hex size", () => {
    const triangles = buildGeometry(parts()).indices.length / 3;
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThanOrEqual(4000);
    expect(getSkyscraperLayout(2)[0].width).toBe(parts()[0].width * 2);
  });

  test("the far model keeps the height and the steps", () => {
    const far = getFarParts(parts(), 1);
    const top = Math.max(...far.map((p) => p.y + p.height / 2));
    expect(top).toBeGreaterThanOrEqual(SKYSCRAPER_HEIGHT);
    const bodies = far.filter((p) => p.color === "white");
    expect(bodies.map((p) => p.width)).toEqual(
      SKYSCRAPER_SECTIONS.map((s) => s.width),
    );
  });
});

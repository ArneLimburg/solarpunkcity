import { describe, expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import {
  FarmPalette,
  rotateY,
  type FarmPart,
} from "../../../src/view/3d/farms";
import {
  FIELD,
  getStadiumLayout,
  getStadiumSkin,
  getVisitorSpots,
  STAND_SPOTS,
  TILE_CENTERS,
  VISITOR_SPOTS,
} from "../../../src/view/3d/stadiumModel";

const inHex = (x: number, z: number, center: { x: number; z: number }) =>
  Math.abs(x - center.x) <= Math.sqrt(3) / 2 + 1e-9 &&
  Math.abs(x - center.x) / Math.sqrt(3) + Math.abs(z - center.z) <= 1 + 1e-9;
const inFootprint = (x: number, z: number) =>
  TILE_CENTERS.some((center) => inHex(x, z, center));
const corners = (p: FarmPart) =>
  [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) => {
      const turned = rotateY(
        { x: (sx * p.width) / 2, z: (sz * p.depth) / 2 },
        p.rotation,
      );
      return { x: p.x + turned.x, z: p.z + turned.z };
    }),
  );
const byColor = (parts: FarmPart[], color: string) =>
  parts.filter((p) => p.color === color);

describe("the stadium model", () => {
  test("it stands on 19 tiles", () => {
    expect(TILE_CENTERS).toHaveLength(19);
    expect(new Set(TILE_CENTERS.map(({ x, z }) => `${x}/${z}`)).size).toBe(19);
  });

  test("every color is part of the palette", () => {
    for (const skin of ["pitch", "stage"] as const) {
      for (const p of getStadiumLayout(1, skin)) {
        expect(FarmPalette).toHaveProperty(p.color);
      }
    }
  });

  test("every part of both skins lies on the 19 tiles", () => {
    for (const skin of ["pitch", "stage"] as const) {
      for (const p of getStadiumLayout(1, skin)) {
        for (const { x, z } of corners(p)) {
          expect(inFootprint(x, z)).toBe(true);
        }
      }
    }
  });

  test("the pitch is the default skin", () => {
    expect(getStadiumLayout(1)).toEqual(getStadiumLayout(1, "pitch"));
  });

  test("seats are green and white, the facade has solar panels and struts", () => {
    const parts = getStadiumLayout(1);
    expect(byColor(parts, "moss").length).toBeGreaterThan(0);
    expect(byColor(parts, "white").length).toBeGreaterThan(0);
    expect(byColor(parts, "solar").length).toBeGreaterThanOrEqual(8);
    expect(byColor(parts, "glass").length).toBeGreaterThan(0);
    const struts = parts.filter(
      (p) => p.color === "white" && p.height === 0.7 && p.shape === "box",
    );
    expect(struts.length).toBeGreaterThan(10);
  });

  test("the roof slopes inwards and carries a light strip", () => {
    const parts = getStadiumLayout(1);
    const roofs = parts.filter((p) => p.tilt !== 0 && p.color === "white");
    expect(roofs).toHaveLength(4);
    expect(roofs.every((p) => p.tilt < 0)).toBe(true);
    expect(byColor(parts, "glow")).toHaveLength(4);
  });

  test("solar panels cover every roof side and corner in both skins", () => {
    for (const skin of ["pitch", "stage"] as const) {
      const roofPanels = getStadiumLayout(1, skin).filter(
        (p) => p.color === "solar" && p.y > 0.67,
      );
      const sides = roofPanels.filter((p) => p.tilt < 0);
      expect(sides.filter((p) => p.z > 1).length).toBeGreaterThan(0);
      expect(sides.filter((p) => p.z < -1).length).toBeGreaterThan(0);
      expect(sides.filter((p) => p.x > 1).length).toBeGreaterThan(0);
      expect(sides.filter((p) => p.x < -1).length).toBeGreaterThan(0);
      const cornerPanels = roofPanels.filter((p) => p.shape === "cylinder");
      expect(cornerPanels).toHaveLength(4);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          expect(cornerPanels.some((p) => p.x * sx > 1 && p.z * sz > 0.5)).toBe(
            true,
          );
        }
      }
    }
  });

  test("the forecourt has paths and trees on the outer ring", () => {
    const parts = getStadiumLayout(1);
    expect(byColor(parts, "gravel")).toHaveLength(4);
    expect(byColor(parts, "bark")).toHaveLength(12);
  });

  test("the pitch has grass, lines and two goals", () => {
    const parts = getStadiumLayout(1, "pitch");
    const grass = byColor(parts, "plant").find((p) => p.width === FIELD.width)!;
    expect(grass.depth).toBe(FIELD.depth);
    const posts = parts.filter((p) => p.height === 0.14 && p.width === 0.02);
    expect(posts).toHaveLength(4);
    expect(byColor(getStadiumLayout(1, "stage"), "earth")).toHaveLength(1);
  });

  test("the stage skin has a roofed stage and speaker towers instead", () => {
    const parts = getStadiumLayout(1, "stage");
    expect(byColor(parts, "wood")).toHaveLength(1);
    expect(byColor(parts, "darkWood")).toHaveLength(4);
    expect(byColor(parts, "darkGlass")).toHaveLength(2);
    expect(parts.filter((p) => p.shape === "prism")).toHaveLength(1);
    expect(byColor(parts, "plant").some((p) => p.width === FIELD.width)).toBe(
      false,
    );
  });

  test("players, musicians and audience have visitor spots on their ground", () => {
    const { players, musicians, audience } = VISITOR_SPOTS;
    const { crew } = VISITOR_SPOTS;
    expect(players).toHaveLength(22);
    expect(musicians).toHaveLength(4);
    expect(crew).toHaveLength(18);
    expect(audience.length).toBeGreaterThan(8);
    const all = [...players.slice(0, 11), ...crew, ...musicians, ...audience];
    expect(new Set(all.map(({ x, z }) => `${x}/${z}`)).size).toBe(
      all.length - 0,
    );
    for (const { x, z } of all) {
      expect(Math.abs(x)).toBeLessThan(FIELD.width / 2);
      expect(Math.abs(z)).toBeLessThan(FIELD.depth / 2);
    }
    // the musicians stand on the stage platform, the audience in front of it
    const platform = getStadiumLayout(1, "stage").find(
      (p) => p.color === "wood",
    )!;
    for (const { x, z } of musicians) {
      expect(Math.abs(x - platform.x)).toBeLessThan(platform.width / 2);
      expect(Math.abs(z - platform.z)).toBeLessThan(platform.depth / 2);
    }
    for (const { x } of audience) {
      expect(x).toBeGreaterThan(platform.x + platform.width / 2);
    }
  });

  test("the 40 stand spots sit in the stands at the height of their tier", () => {
    expect(STAND_SPOTS).toHaveLength(40);
    expect(STAND_SPOTS.filter(({ z }) => z < 0)).toHaveLength(20);
    expect(new Set(STAND_SPOTS.map(({ y }) => y)).size).toBe(3);
    for (const { x, z, y, heading } of STAND_SPOTS) {
      // outside the field, inside the stands
      expect(Math.abs(z)).toBeGreaterThan(FIELD.depth / 2);
      expect(Math.abs(z)).toBeLessThan(FIELD.depth / 2 + 0.75);
      expect(Math.abs(x)).toBeLessThan(FIELD.width / 2);
      // the tier of the spot: 0.25 wide, 0.14 high
      const tier = Math.floor((Math.abs(z) - FIELD.depth / 2) / 0.25);
      expect(y).toBeCloseTo(0.14 * (tier + 1));
      // facing the center of the field
      expect(Math.sin(heading) * 1).toBeCloseTo(-x / Math.hypot(x, z));
      expect(Math.cos(heading)).toBeCloseTo(-z / Math.hypot(x, z));
    }
  });

  test("the visitor spots scale with the hex size", () => {
    expect(getVisitorSpots(1)).toEqual(VISITOR_SPOTS);
    expect(getVisitorSpots(2).players[1]).toEqual({
      x: VISITOR_SPOTS.players[1].x * 2,
      z: VISITOR_SPOTS.players[1].z * 2,
    });
  });

  test("a match week shows the pitch, a concert week the stage", () => {
    for (const week of [0, 1, 2, 3]) {
      expect(getStadiumSkin(week)).toBe("pitch");
    }
    for (const week of [4, 5, 6, 7]) {
      expect(getStadiumSkin(week)).toBe("stage");
    }
  });

  test("each skin stays below 19,000 triangles and scales with the hex size", () => {
    for (const skin of ["pitch", "stage"] as const) {
      const triangles =
        buildGeometry(getStadiumLayout(1, skin)).indices.length / 3;
      expect(triangles).toBeGreaterThan(0);
      expect(triangles).toBeLessThan(19000);
    }
    expect(getStadiumLayout(2)[0].width).toBe(getStadiumLayout(1)[0].width * 2);
  });
});

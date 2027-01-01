import { describe, expect, test } from "vitest";
import { getArea } from "../../../src/engine/areas";
import {
  EXPANSION_STEP,
  GRID_RADIUS,
  MAX_EXPANSIONS,
  expandBoard,
  getExpansions,
  getRiverCourse,
} from "../../../src/engine/board";
import { TILE_TOP, hexToPixel } from "../../../src/engine/hexGeometry";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, type FarmPart } from "../../../src/view/3d/farms";
import { getLayout } from "../../../src/view/3d/FarmRenderer";
import { getMountainHeight } from "../../../src/view/3d/mountains";
import {
  getAddedPumpedStorageParts,
  EXTENDED_PENSTOCKS,
  getExtendedPumpedStorageGroups,
  getExtendedPumpedStorageLayout,
  getPumpedStorageLayout,
  PENSTOCK,
  TILE_CENTERS,
  UPPER_BASIN,
} from "../../../src/view/3d/pumpedStorage";

const parts = () => getPumpedStorageLayout(1);
const byColor = (color: string) => parts().filter((p) => p.color === color);
const inHex = (x: number, z: number, center: { x: number; z: number }) =>
  Math.abs(x - center.x) <= Math.sqrt(3) / 2 + 1e-9 &&
  Math.abs(x - center.x) / Math.sqrt(3) + Math.abs(z - center.z) <= 1 + 1e-9;
const inFootprint = (x: number, z: number) =>
  TILE_CENTERS.some((center) => inHex(x, z, center));

describe("the blueprint of the large basin", () => {
  const key = (p: FarmPart) => JSON.stringify(p);

  test("holds only the added or enlarged parts", () => {
    const added = getAddedPumpedStorageParts(1);
    const present = new Set(getPumpedStorageLayout(1).map(key));
    const extended = getExtendedPumpedStorageLayout(1);
    expect(added.length).toBeGreaterThan(0);
    expect(added.length).toBeLessThan(extended.length);
    // nothing of the present model is drawn twice
    expect(added.some((p) => present.has(key(p)))).toBe(false);
    // everything else of the extended plant is there already
    const addedKeys = new Set(added.map(key));
    expect(
      extended
        .filter((p) => !addedKeys.has(key(p)))
        .every((p) => present.has(key(p))),
    ).toBe(true);
  });

  test("is the layout of the basin skin", () => {
    expect(getLayout("PumpedStorage", 1, "basin")).toEqual(
      getAddedPumpedStorageParts(1),
    );
  });

  test("includes the upper basin and the penstocks", () => {
    const { penstocks, upperBasin } = getExtendedPumpedStorageGroups(1);
    const addedKeys = new Set(getAddedPumpedStorageParts(1).map(key));
    expect(upperBasin.every((p) => addedKeys.has(key(p)))).toBe(true);
    expect(penstocks.some((p) => addedKeys.has(key(p)))).toBe(true);
  });
});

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

describe("the extended pumped storage plant model", () => {
  const extended = () => getExtendedPumpedStorageLayout(1);
  const groups = () => getExtendedPumpedStorageGroups(1);

  test("it stays below 7,000 triangles and uses palette colors", () => {
    const triangles = buildGeometry(extended()).indices.length / 3;
    expect(triangles).toBeGreaterThan(
      buildGeometry(parts()).indices.length / 3,
    );
    expect(triangles).toBeLessThanOrEqual(7000);
    for (const p of extended()) {
      expect(FarmPalette).toHaveProperty(p.color);
    }
    expect(getExtendedPumpedStorageLayout(2)[0].width).toBe(
      extended()[0].width * 2,
    );
  });

  test("it has a larger basin, a longer powerhouse and three penstocks", () => {
    const widest = (list: FarmPart[], color: string) =>
      Math.max(...list.filter((p) => p.color === color).map((p) => p.width));
    for (const color of ["stone", "glass", "wood"]) {
      expect(widest(extended(), color)).toBeGreaterThan(widest(parts(), color));
    }
    const pipes = extended().filter((p) => p.shape === "log");
    expect(pipes.map((p) => p.x).sort()).toEqual(
      [...EXTENDED_PENSTOCKS.xs].sort(),
    );
    expect(parts().filter((p) => p.shape === "log")).toHaveLength(1);
  });

  test("everything on the ground stays inside the seven tiles", () => {
    expect(groups().ground.length).toBeGreaterThan(0);
    for (const p of groups().ground) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          expect(
            inFootprint(p.x + (sx * p.width) / 2, p.z + (sz * p.depth) / 2),
          ).toBe(true);
        }
      }
    }
  });

  test("only the penstocks and the upper basin lie on the slope behind the tiles", () => {
    for (const p of [...groups().penstocks, ...groups().upperBasin]) {
      expect(p.z - p.depth / 2).toBeLessThan(0);
    }
    expect(groups().upperBasin.length).toBeGreaterThan(0);
    for (const p of groups().upperBasin) {
      expect(p.z + p.depth / 2).toBeLessThanOrEqual(UPPER_BASIN.frontZ + 1e-9);
      expect(p.z - p.depth / 2).toBeGreaterThanOrEqual(
        UPPER_BASIN.backZ - 1e-9,
      );
    }
    // the penstocks end at the dam
    for (const p of groups().penstocks.filter((q) => q.shape === "log")) {
      const reach = (Math.abs(Math.sin(p.tilt)) * p.height) / 2;
      expect(p.z - reach).toBeCloseTo(EXTENDED_PENSTOCKS.endZ);
    }
  });

  test("neighbors three tiles apart do not overlap", () => {
    const half = (3 * Math.sqrt(3)) / 2;
    for (const p of extended()) {
      expect(p.x + p.width / 2).toBeLessThanOrEqual(half + 1e-9);
      expect(p.x - p.width / 2).toBeGreaterThanOrEqual(-half - 1e-9);
    }
  });

  test("the upper basin lies on the slope at every place, also on the full board", () => {
    const course = getRiverCourse(GRID_RADIUS);
    const samples: { x: number; z: number }[] = [];
    for (let i = 0; i <= 8; i++) {
      for (let j = 0; j <= 4; j++) {
        samples.push({
          x: -UPPER_BASIN.halfWidth + (i * 2 * UPPER_BASIN.halfWidth) / 8,
          z:
            UPPER_BASIN.frontZ +
            (j * (UPPER_BASIN.backZ - UPPER_BASIN.frontZ)) / 4,
        });
      }
    }
    let plants = 0;
    for (const expansions of [0, 1, MAX_EXPANSIONS]) {
      while (getExpansions() < expansions) {
        expandBoard();
      }
      for (let q = -80; q <= 80; q++) {
        const r = -GRID_RADIUS - 2;
        const onMountain = [
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [-1, 1],
          [1, -1],
          [0, -1],
        ].every(([dq, dr]) => getArea({ q: q + dq, r: r + dr }) === "mountain");
        if (!onMountain) {
          continue;
        }
        plants++;
        const center = hexToPixel(q, r);
        for (const { x, z } of samples) {
          const ground =
            getMountainHeight(
              center.x + x,
              center.z + z,
              GRID_RADIUS,
              course,
              expansions * EXPANSION_STEP,
            ) - TILE_TOP;
          // the walls reach into the ground and the water stays above it
          expect(ground).toBeGreaterThan(UPPER_BASIN.bottom);
          expect(ground).toBeLessThan(UPPER_BASIN.waterY - 0.05);
        }
      }
    }
    expect(plants).toBeGreaterThan(50);
  });
});

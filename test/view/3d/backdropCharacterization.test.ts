import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { GRID_RADIUS, getRiverCourse } from "../../../src/engine/board";
import { createMountainData } from "../../../src/view/3d/mountains";
import {
  getBeachPolygons,
  getMouthChannel,
  getSeaRings,
  getSeaSector,
} from "../../../src/view/3d/sea";

// Checksums of the mountain and sea data without an edge extension: the scene must look exactly
// as before. Numbers are rounded so that the last bits of the math functions do not matter.
const checksum = (value: unknown) =>
  createHash("sha256")
    .update(
      JSON.stringify(value, (_, v) =>
        typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v,
      ),
    )
    .digest("hex");

const course = getRiverCourse(GRID_RADIUS);

test("the mountain data without extension is unchanged", () => {
  expect(checksum(createMountainData(GRID_RADIUS, course))).toBe(
    "d5eb685175e5554999f8fb3e2ccba28946ddc9664774b1ce511a517c8b2ca226",
  );
});

test("the sea data without extension is unchanged", () => {
  expect(
    checksum({
      sector: getSeaSector(GRID_RADIUS),
      rings: getSeaRings(),
      channel: getMouthChannel(GRID_RADIUS, course),
      beach: getBeachPolygons(GRID_RADIUS, course),
    }),
  ).toBe("eea5e0911d64c8990370dfed733a9faae4d0c08d164731062d4cbaf95f8440bb");
});

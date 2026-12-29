import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { GRID_RADIUS, getRiverCourse } from "../../../src/engine/board";
import { createMountainData } from "../../../src/view/3d/mountains";
import {
  getBeachPolygons,
  getMouthChannel,
  getSeaRings,
  getSeaSector,
} from "../../../src/engine/sea";

// Checksums of the mountain and sea data without an edge extension: the scene must look exactly
// as before (the mountain checksum was regenerated when the three mountain rows became flat). Numbers are rounded so that the last bits of the math functions do not matter.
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
    "5abcdf27d9c4cec597e1d2fb2b3b0382b691ccf8382f4845406dc5a9e7354e9a",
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

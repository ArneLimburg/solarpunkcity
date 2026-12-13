import { readdirSync } from "node:fs";
import { expect, test } from "vitest";

test("src/ contains only main.tsx, global.d.ts and the layer folders", () => {
  const entries = readdirSync(new URL("../src", import.meta.url)).sort();
  expect(entries).toEqual(
    [
      "engine",
      "game",
      "global.d.ts",
      "main.tsx",
      "population",
      "stats",
      "view",
    ].sort(),
  );
});

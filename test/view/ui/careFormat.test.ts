import type { TFunction } from "i18next";
import { expect, test } from "vitest";
import { getCareTexts } from "../../../src/view/ui/careFormat";

const t = ((key: string, options?: object) =>
  `${key} ${JSON.stringify(options ?? {})}`) as unknown as TFunction;

test("the lines of a staffed care center name residents and workers", () => {
  expect(
    getCareTexts(t, {
      residents: 42,
      cared: 42,
      workers: 9,
      needed: 9,
      maxWorkers: 10,
    }),
  ).toEqual({
    residents: 'buildingInfo.careResidents {"residents":42,"max":50}',
    workers: 'buildingInfo.careWorkers {"workers":9,"needed":9}',
  });
});

test("missing workers name the residents without care", () => {
  const texts = getCareTexts(t, {
    residents: 12,
    cared: 5,
    workers: 1,
    needed: 3,
    maxWorkers: 10,
  });
  expect(texts.workers).toContain('"workers":1,"needed":3');
  expect(texts.unserved).toBe('buildingInfo.careUnserved {"count":7}');
});

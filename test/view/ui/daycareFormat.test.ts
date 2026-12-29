import type { TFunction } from "i18next";
import { expect, test } from "vitest";
import { getDaycareTexts } from "../../../src/view/ui/daycareFormat";

const t = ((key: string, options?: object) =>
  `${key} ${JSON.stringify(options ?? {})}`) as unknown as TFunction;

test("the lines of a staffed daycare name children and workers", () => {
  expect(
    getDaycareTexts(t, {
      children: 42,
      lookedAfter: 42,
      workers: 6,
      needed: 6,
      maxWorkers: 10,
    }),
  ).toEqual({
    children: 'buildingInfo.daycareChildren {"children":42,"max":80}',
    workers: 'buildingInfo.daycareWorkers {"workers":6,"needed":6}',
  });
});

test("missing workers name the children without care", () => {
  const texts = getDaycareTexts(t, {
    children: 20,
    lookedAfter: 8,
    workers: 1,
    needed: 3,
    maxWorkers: 10,
  });
  expect(texts.workers).toContain('"workers":1,"needed":3');
  expect(texts.unserved).toBe('buildingInfo.daycareUnserved {"count":12}');
});

import type { TFunction } from "i18next";
import { expect, test } from "vitest";
import { getSupermarketTexts } from "../../../src/view/ui/supermarketFormat";

const t = ((key: string, options?: object) =>
  `${key} ${JSON.stringify(options ?? {})}`) as unknown as TFunction;

test("the lines of a staffed supermarket name customers and workers", () => {
  expect(
    getSupermarketTexts(
      t,
      {
        customers: 1240,
        served: 1240,
        workers: 13,
        needed: 13,
        maxWorkers: 15,
      },
      "en",
    ),
  ).toEqual({
    customers:
      'buildingInfo.supermarketCustomers {"customers":"1,240","max":"1,500"}',
    workers: 'buildingInfo.supermarketWorkers {"workers":13,"needed":13}',
  });
});

test("missing workers name the residents that are not served", () => {
  const texts = getSupermarketTexts(
    t,
    { customers: 250, served: 200, workers: 2, needed: 3, maxWorkers: 15 },
    "de",
  );
  expect(texts.customers).toContain('"max":"1.500"');
  expect(texts.workers).toContain('"workers":2,"needed":3');
  expect(texts.unserved).toBe('buildingInfo.supermarketUnserved {"count":50}');
});

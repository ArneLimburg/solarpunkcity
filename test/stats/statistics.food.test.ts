import { expect, test } from "vitest";
import { birthTime } from "../../src/engine/calendar";
import {
  getFoodDemand,
  getFoodDemandByStage,
} from "../../src/population/lifeStages";
import type { Resident } from "../../src/population/residents";
import { buildFoodReport } from "../../src/stats/statistics";
import { rosterOf } from "../population/rosterOf";

function resident(id: number, birthDate: number): Resident {
  return {
    id,
    clothing: "#ffffff",
    skin: "#f5deb3",
    hobby: "Gardening",
    name: `Resident ${id}`,
    age: 0,
    birthDate,
    parentIds: [],
    schoolWeeks: 0,
  };
}

const mixed = rosterOf([
  resident(1, birthTime(10, 5, 0)),
  resident(2, birthTime(10, 8, 0)),
  resident(3, birthTime(10, 30, 0)),
  resident(4, birthTime(10, 70, 0)),
]);

test("a mixed-age week reports children, adults and retirees summing to the demand", () => {
  const rows = getFoodDemandByStage(mixed, 10);
  expect(rows.Child).toEqual({ headcount: 2, rate: 0.5, demand: 1 });
  expect(rows.Adult).toEqual({ headcount: 1, rate: 1, demand: 1 });
  expect(rows.Retired).toEqual({ headcount: 1, rate: 0.75, demand: 0.75 });
  expect(rows.Child.demand + rows.Adult.demand + rows.Retired.demand).toBe(
    getFoodDemand(mixed, 10),
  );
});

test("a week with production, consumption and lost food reconciles exactly", () => {
  const demand = getFoodDemandByStage(mixed, 10); // 2.75
  const report = buildFoodReport({
    week: 11,
    opening: 10,
    production: [
      { type: "Farm", amount: 4 },
      { type: "SettlersCamp", amount: 1.5 },
    ],
    demand,
    closing: 12,
  });
  expect(report.consumed.total).toBe(2.75);
  expect(report.consumed.byStage).toEqual({
    Child: 1,
    Adult: 1,
    Retired: 0.75,
  });
  expect(report.unmet).toBe(0);
  expect(report.lost).toBe(0.75);
  expect(report.opening + 5.5 - report.consumed.total - report.lost).toBe(
    report.closing,
  );
});

test("a hunger week reports the pooled total and the unmet demand separately", () => {
  const report = buildFoodReport({
    week: 11,
    opening: 0.5,
    production: [{ type: "Farm", amount: 1 }],
    demand: getFoodDemandByStage(mixed, 10),
    closing: 0,
  });
  expect(report.consumed).toEqual({ total: 1.5 });
  expect(report.unmet).toBe(1.25);
  expect(report.lost).toBe(0);
  expect(report.opening + 1 - report.consumed.total - report.lost).toBe(0);
});

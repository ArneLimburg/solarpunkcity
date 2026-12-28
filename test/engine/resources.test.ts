import { describe, expect, test } from "vitest";
import {
  addResources,
  emptyResources,
  hasEnoughResources,
  subtractResources,
  type Resources,
} from "../../src/engine/resources";

const keys = Object.keys(emptyResources) as (keyof Resources)[];

const a: Resources = {
  food: 10,
  water: 20,
  labor: 30,
  wood: 40,
  planks: 45,
  stone: 47,
  rubble: 48,
  scrap: 49,
  ore: 50,
  steel: 60,
  glass: 70,
  concrete: 75,
  hydrogen: 80,
  electronics: 90,
  energy: 100,
};
const b: Resources = {
  food: 1,
  water: 2,
  labor: 3,
  wood: 4,
  planks: 4.5,
  stone: 4.7,
  rubble: 4.8,
  scrap: 4.9,
  ore: 5,
  steel: 6,
  glass: 7,
  concrete: 7.5,
  hydrogen: 8,
  electronics: 9,
  energy: 10,
};

describe("addResources", () => {
  test("adds each resource individually", () => {
    expect(addResources(a, b)).toEqual({
      food: 11,
      water: 22,
      labor: 33,
      wood: 44,
      planks: 49.5,
      stone: 51.7,
      rubble: 52.8,
      scrap: 53.9,
      ore: 55,
      steel: 66,
      glass: 77,
      concrete: 82.5,
      hydrogen: 88,
      electronics: 99,
      energy: 110,
    });
  });
});

describe("subtractResources", () => {
  test("subtracts each resource individually", () => {
    expect(subtractResources(a, b)).toEqual({
      food: 9,
      water: 18,
      labor: 27,
      wood: 36,
      planks: 40.5,
      stone: 42.3,
      rubble: 43.2,
      scrap: 44.1,
      ore: 45,
      steel: 54,
      glass: 63,
      concrete: 67.5,
      hydrogen: 72,
      electronics: 81,
      energy: 90,
    });
  });
});

describe("hasEnoughResources", () => {
  test("is true for exactly equal values", () => {
    expect(hasEnoughResources(a, { ...a })).toBe(true);
  });

  test("is true for empty cost", () => {
    expect(hasEnoughResources(a, emptyResources)).toBe(true);
    expect(hasEnoughResources(emptyResources, emptyResources)).toBe(true);
  });

  test.each(keys)("is false if only %s is short by 1", (key) => {
    const available = { ...a, [key]: a[key] - 1 };
    expect(hasEnoughResources(available, a)).toBe(false);
  });
});

describe("immutability", () => {
  test("does not modify its inputs", () => {
    const inputA = { ...a };
    const inputB = { ...b };

    addResources(inputA, inputB);
    subtractResources(inputA, inputB);
    addResources(emptyResources, inputA);
    subtractResources(emptyResources, inputA);
    hasEnoughResources(inputA, emptyResources);
    hasEnoughResources(emptyResources, inputA);

    expect(inputA).toEqual(a);
    expect(inputB).toEqual(b);
    expect(Object.values(emptyResources).every((v) => v === 0)).toBe(true);
    expect(Object.keys(emptyResources)).toHaveLength(15);
  });
});

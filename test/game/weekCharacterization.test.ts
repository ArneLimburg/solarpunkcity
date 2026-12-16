import { beforeEach, expect, test, vi } from "vitest";
import type { BuildingType } from "../../src/engine/gameDefinitions";
import type { HexCoordinates } from "../../src/engine/board";
import { ageInWeek } from "../../src/engine/calendar";
import { HOBBY_POOL } from "../../src/population/residents";
import { getLifeStage } from "../../src/population/lifeStages";

// Characterization of the weekly tick: 100 weeks of a settlement that uses
// every phase, with the real rules (no mocks) and a seeded Math.random. The
// snapshot pins the game rules for refactorings of `calculateWeek`.

const WEEKS = 100;

// mulberry32
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");

beforeEach(async () => {
  vi.resetModules();
  vi.spyOn(Math, "random").mockImplementation(seededRandom(20260101));
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
});

// rounds floating point noise away so that the snapshot stays readable
function round(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function roundAll<T extends Record<string, unknown>>(record: T) {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [
      key,
      typeof value === "number" ? round(value) : value,
    ]),
  );
}

function nonZero(resources: Record<string, number>) {
  return Object.fromEntries(
    Object.entries(resources).filter(([, value]) => value !== 0),
  );
}

function place(type: BuildingType, coords: HexCoordinates) {
  if (!game.canBuild(type, coords)) {
    throw new Error(`cannot build ${type} at ${coords.q},${coords.r}`);
  }
  game.build(type, coords);
}

// what happens in which week: the settlement starts with finished buildings,
// builds more sites that wait for planks, and loses its farm and its energy
function act(week: number) {
  switch (week) {
    case 0:
      game.unlockAll();
      game.grantResources({ wood: 200 });
      place("Farm", { q: -6, r: 2 });
      place("WoodenHouse", { q: 2, r: 0 });
      place("WoodenHouse", { q: 2, r: -2 });
      place("AppartmentBuilding", { q: -1, r: -1 });
      place("Woodcutter", { q: -1, r: 2 });
      place("WoodStorage", { q: -2, r: 2 });
      place("SolarField", { q: -2, r: -2 });
      place("WindTurbine", { q: -3, r: -2 });
      place("Sawmill", { q: 0, r: -3 });
      place("Sawmill", { q: 1, r: -4 });
      place("CommunityGarden", { q: 1, r: -1 });
      place("Playground", { q: 1, r: -2 });
      game.finishConstruction();
      game.grantResources({ food: 20 });
      game.setPopulation(14);
      // children of school age who need teachers
      for (const [index, { id }] of game
        .getState()
        .residents.slice(0, 5)
        .entries()) {
        game.setResidentAge(id, 7 + index * 2);
      }
      // sites without planks in stock wait for the sawmills
      place("School", { q: -2, r: 0 });
      place("AppartmentBuilding", { q: -3, r: 0 });
      break;
    case 30:
      place("WoodenHouse", { q: 3, r: -1 });
      break;
    case 50:
      // hunger: the settlement loses its farm
      game.demolish(board.getPlacedBuilding({ q: -6, r: 2 })!);
      break;
    case 70:
      // buildings without energy: the settlement loses its power plants
      game.demolish(board.getPlacedBuilding({ q: -2, r: -2 })!);
      game.demolish(board.getPlacedBuilding({ q: -3, r: -2 })!);
      break;
    default:
  }
}

function summarize() {
  const state = game.getState();
  const stages = { Child: 0, Adult: 0, Retired: 0 };
  for (const { birthDate } of state.residents) {
    stages[getLifeStage(ageInWeek(birthDate, state.week))]++;
  }
  const placed = [
    ...new Set(
      board
        .getBuiltTiles()
        .map((tile) => board.getPlacedBuilding(tile)!)
        .filter(({ building }) => building.type !== "SettlersCamp"),
    ),
  ].sort((a, b) => a.sequence - b.sequence);
  return {
    week: state.week,
    resources: roundAll(state.resources),
    population: state.population,
    populationChanges: state.populationChanges,
    stages,
    satisfaction: round(state.satisfaction),
    satisfactionFactors: state.satisfactionFactors.map((factor) =>
      JSON.stringify(factor, (_key, value) =>
        typeof value === "number" ? round(value) : value,
      ),
    ),
    workEfficiency: round(state.workEfficiency),
    workforce: JSON.stringify(state.workforce),
    foodBalance: round(state.foodBalance),
    energyProduced: round(state.energyProduced),
    energyUsed: round(state.energyUsed),
    buildingsWithoutEnergy: state.buildingsWithoutEnergy,
    sitesWaitingForWood: state.sitesWaitingForWood,
    buildings: placed.map(({ building, center }) => {
      const report = game.getBuildingReport(center);
      const construction = game.getConstructionReport(center);
      const school = game.getSchoolReport(center);
      return JSON.stringify(
        {
          type: building.type,
          at: `${center.q},${center.r}`,
          report: report && {
            ...report,
            produced: nonZero(report.produced),
            consumed: nonZero(report.consumed),
          },
          construction,
          // without the students, who are residents
          school: school && { ...school, students: school.students.length },
        },
        (_key, value) => (typeof value === "number" ? round(value) : value),
      );
    }),
  };
}

test("no resident has a hobby below its minimum age after any tick", () => {
  // the residents whose age the setup sets by hand keep their drawn hobby
  const set = new Set<number>();
  for (let week = 0; week < WEEKS; week++) {
    act(week);
    if (week === 0) {
      // act() ran setResidentAge for the first five residents
      game
        .getState()
        .residents.slice(0, 5)
        .forEach(({ id }) => set.add(id));
    }
    game.calculateWeek();
    const state = game.getState();
    for (const { id, hobby, birthDate } of state.residents) {
      if (set.has(id)) continue;
      const minAge = HOBBY_POOL.find((entry) => entry.hobby === hobby)!.minAge;
      expect(ageInWeek(birthDate, state.week)).toBeGreaterThanOrEqual(minAge);
    }
  }
}, 60_000);

test("the weekly tick of a settlement over 100 weeks", () => {
  const summaries = [];
  for (let week = 0; week < WEEKS; week++) {
    act(week);
    game.calculateWeek();
    summaries.push(summarize());
  }
  expect(summaries).toMatchSnapshot();
}, 60_000);

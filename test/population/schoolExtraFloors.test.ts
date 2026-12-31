import { beforeEach, expect, test, vi } from "vitest";
import { birthTime } from "../../src/engine/calendar";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";
import { hexDistance } from "../../src/engine/hexGeometry";
import type { PlacedBuilding } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let population: typeof import("../../src/population/populationTick");
let extensions: typeof import("../../src/engine/extensions");

const unlocked = () => true;

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  population = await import("../../src/population/populationTick");
  extensions = await import("../../src/engine/extensions");
  population.startPopulation(1, 0);
});

// a campus at (2, 0) with the given number of 8-year-old children in big homes
// around it, all in reach
function setUpCampus(children: number): PlacedBuilding {
  const center = { q: 2, r: 0 };
  board.placeBuilding(center, BuildingDefinition.LargeSchool);
  const tiles: { q: number; r: number }[] = [];
  for (let q = -5; q <= 5; q++) {
    for (let r = -5; r <= 5; r++) {
      const distance = hexDistance({ q, r }, center);
      if (distance > 1 && distance <= 5 && (q !== 0 || r !== 0)) {
        tiles.push({ q, r });
      }
    }
  }
  tiles.sort((a, b) => hexDistance(a, center) - hexDistance(b, center));
  for (const tile of tiles) {
    board.placeBuilding(tile, {
      ...BuildingDefinition.OrganicHomestead,
      resident: 40,
    });
  }
  population.setPopulation(children + 2, 0, unlocked);
  for (const resident of population.getResidents().slice(2)) {
    population.setResidentBirthDate(resident.id, birthTime(1, 8, 0));
  }
  population.updateHomes(0);
  return board.getPlacedBuilding(center)!;
}

test("the extra floors of the campus cost 60 planks, 120 concrete, 30 steel and 360 labor", () => {
  expect(extensions.getExtensionCost("ExtraFloors", "LargeSchool")).toEqual({
    wood: 0,
    planks: 60,
    concrete: 120,
    steel: 30,
    labor: 360,
    maxBuilders: 12,
  });
  expect(
    extensions.getExtensionRequiredResources("ExtraFloors", "LargeSchool"),
  ).toEqual(["planks", "concrete", "steel", "labor"]);
  expect(extensions.getExtensionCost("ExtraFloors", "School")).toBeUndefined();
  expect(
    extensions.getExtensionCapacityFactor(["ExtraFloors"], "LargeSchool"),
  ).toBe(3);
  expect(
    extensions.getExtensionCapacityFactor(["ExtraFloors"], "VerticalFarm"),
  ).toBe(2);
});

test("the campus employs at most 20 teachers before and during construction, 60 after, 20 after the removal", () => {
  const school = setUpCampus(1100);
  game.unlockAll();
  const maximum = () => {
    population.staffSchools(100, 1);
    return population.getSchoolReport(school)!.maxTeachers;
  };
  expect(maximum()).toBe(20);
  expect(game.startExtension(school, "ExtraFloors")).toBe(true);
  expect(maximum()).toBe(20);
  const [site] = board.getExtensionSites();
  site.remainingWork = 0;
  game.finishConstruction();
  expect(school.extensions).toEqual(["ExtraFloors"]);
  expect(maximum()).toBe(60);
  expect(game.removeExtension(school, "ExtraFloors")).toBe(true);
  expect(maximum()).toBe(20);
});

test("with 1,100 children an extended campus enrolls 1,050 and a normal one 350", () => {
  const school = setUpCampus(1100);
  population.staffSchools(100, 1);
  expect(population.getSchoolReport(school)).toMatchObject({
    teachers: 20,
    used: 350,
  });
  school.extensions = ["ExtraFloors"];
  population.staffSchools(100, 2);
  expect(population.getSchoolReport(school)).toMatchObject({
    teachers: 60,
    maxTeachers: 60,
    classes: 30,
    used: 1050,
    places: 1050,
  });
});

test("an extended campus with 100 children employs only 10 teachers", () => {
  const school = setUpCampus(100);
  school.extensions = ["ExtraFloors"];
  expect(population.staffSchools(100, 1).teachers).toBe(10);
  expect(population.getSchoolReport(school)).toMatchObject({
    teachers: 10,
    maxTeachers: 60,
  });
});

test("after the removal the children enrolled last wait, the others keep their place", () => {
  const school = setUpCampus(1100);
  school.extensions = ["ExtraFloors"];
  population.staffSchools(100, 1);
  expect(population.getSchoolReport(school)!.used).toBe(1050);
  const enrolled = (week: number) =>
    new Set(
      population
        .getSatisfactionResidents(week)
        .filter(({ schoolStatus }) => schoolStatus === "enrolled")
        .map(({ id }) => id),
    );
  const before = enrolled(1);
  school.extensions = [];
  population.staffSchools(100, 2);
  const after = enrolled(2);
  expect(after.size).toBe(350);
  expect(population.getSchoolReport(school)!.waiting).toBeGreaterThan(0);
  for (const id of after) {
    expect(before.has(id)).toBe(true);
  }
});

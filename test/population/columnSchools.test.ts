import { beforeEach, expect, test, vi } from "vitest";
import { ageInWeek, birthTime } from "../../src/engine/calendar";
import {
  BuildingDefinition,
  type Building,
} from "../../src/engine/gameDefinitions";
import { hexDistance } from "../../src/engine/hexGeometry";
import { getGrade, isSchoolAge } from "../../src/population/schools";
import { random } from "../../src/population/residents";

let board: typeof import("../../src/engine/board");
let population: typeof import("../../src/population/populationTick");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  population = await import("../../src/population/populationTick");
  population.startPopulation(4, 0);
});

// 2,000 residents of all ages in eight homes next to schools, gardens and
// playgrounds; returns the birth dates by resident ID
function setUpCity(): Map<number, number> {
  const kinds: Building[] = [
    ...Array.from({ length: 8 }, () => ({
      ...BuildingDefinition.AppartmentBuilding,
      resident: 300,
    })),
    ...Array.from({ length: 4 }, () => BuildingDefinition.School),
    ...Array.from({ length: 3 }, () => BuildingDefinition.CommunityGarden),
    ...Array.from({ length: 2 }, () => BuildingDefinition.Playground),
  ];
  const tiles: { q: number; r: number }[] = [];
  for (let q = -3; q <= 3; q++) {
    for (let r = -3; r <= 3; r++) {
      const tile = { q, r };
      if (
        board.isOnBoard(tile) &&
        hexDistance({ q: 0, r: 0 }, tile) <= 3 &&
        board.getBuilding(tile)?.type === "Forest"
      ) {
        tiles.push(tile);
      }
    }
  }
  tiles.sort(
    (a, b) =>
      hexDistance({ q: 0, r: 0 }, a) - hexDistance({ q: 0, r: 0 }, b) ||
      a.q - b.q ||
      a.r - b.r,
  );
  kinds.forEach((building, index) =>
    board.placeBuilding(tiles[index], building),
  );
  population.setPopulation(2000, 0, () => true);
  const draw = { seed: 11 };
  const birthDates = new Map<number, number>();
  for (const { id } of population.getResidents()) {
    const age = Math.floor(random(draw) * 100);
    const birthDate = birthTime(0, age, Math.floor(random(draw) * 365));
    population.setResidentBirthDate(id, birthDate);
    birthDates.set(id, birthDate);
  }
  population.updateHomes(0);
  return birthDates;
}

test("for 2,000 residents the schools and the leisure of 20 weeks equal a plain calculation without Resident objects", () => {
  const birthDates = setUpCity();
  const created = population.countResidentObjects();
  const weeksAtSchool = new Map<number, number>();
  let enrolledTotal = 0;
  let accessTotal = 0;
  for (let week = 1; week <= 20; week++) {
    const { staffing } = population.staffSchools(40, week);
    population.updateLeisureAccess(
      week,
      () => true,
      () => true,
    );
    const places = population.getSchoolPlaces();
    // the plain calculation: school-age children from the birth dates
    const children = new Set(
      [...birthDates]
        .filter(([, birthDate]) => isSchoolAge(ageInWeek(birthDate, week)))
        .map(([id]) => id),
    );
    for (const id of places.keys()) {
      weeksAtSchool.set(id, (weeksAtSchool.get(id) ?? 0) + 1);
      expect(children.has(id)).toBe(true);
    }
    const gaps = population.getSchoolGaps();
    expect(places.size + gaps.waiting + gaps.withoutSchool).toBe(children.size);
    for (const { school, workers } of staffing) {
      const report = population.getSchoolReport(school)!;
      const key = `${school.center.q},${school.center.r}`;
      const enrolled = [...places].filter(([, site]) => site === key);
      expect(report.used).toBe(enrolled.length);
      expect(report.classes).toBe(Math.floor(workers / 2));
      expect(report.grades.reduce((sum, { count }) => sum + count, 0)).toBe(
        enrolled.length,
      );
    }
    enrolledTotal += places.size;
    accessTotal += population.getLeisureAssignments().size;
  }
  expect(enrolledTotal).toBeGreaterThan(0);
  expect(accessTotal).toBeGreaterThan(0);
  expect(population.countResidentObjects()).toBe(created);

  // the weeks at school are written to the column, as many as the weeks with a
  // place; the students of a school are listed by grade and ID
  for (const resident of population.getResidents()) {
    expect(resident.schoolWeeks).toBe(weeksAtSchool.get(resident.id) ?? 0);
  }
  for (const { report } of population.getSchoolReports()) {
    const grades = report.students.map(({ schoolWeeks, id }) => ({
      grade: getGrade(schoolWeeks),
      id,
    }));
    expect(grades).toEqual(
      [...grades].sort((a, b) => a.grade - b.grade || a.id - b.id),
    );
    expect(report.students).toHaveLength(report.used);
  }
});

test("the students of a report skip residents who have left since", () => {
  setUpCity();
  population.staffSchools(40, 1);
  const { report } = population
    .getSchoolReports()
    .find(({ report }) => report.used > 0)!;
  const before = report.students.length;
  population.setPopulation(1, 1, () => true);
  expect(report.students.length).toBeLessThan(before);
});

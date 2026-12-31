import { beforeEach, expect, test, vi } from "vitest";
import { ageInWeek, birthTime } from "../../src/engine/calendar";
import {
  BuildingDefinition,
  type Building,
} from "../../src/engine/gameDefinitions";
import { hexDistance } from "../../src/engine/hexGeometry";
import type { PlacedBuilding } from "../../src/engine/board";
import type { Shape } from "../../src/population/reach";
import {
  getClasses,
  getGrade,
  getPlaces,
  isSchoolAge,
} from "../../src/population/schools";
import {
  buildFamilyIndex,
  getRemainingTime,
} from "../../src/population/satisfaction";
import { random } from "../../src/population/residents";

const WALK_REACH = 8;

let board: typeof import("../../src/engine/board");
let population: typeof import("../../src/population/populationTick");
let reachModule: typeof import("../../src/population/reach");
let mobility: typeof import("../../src/population/mobility");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  population = await import("../../src/population/populationTick");
  reachModule = await import("../../src/population/reach");
  mobility = await import("../../src/population/mobility");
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
    ...Array.from({ length: 8 }, () => BuildingDefinition.School),
    ...Array.from({ length: 3 }, () => BuildingDefinition.CommunityGarden),
    ...Array.from({ length: 2 }, () => BuildingDefinition.Playground),
    BuildingDefinition.BikeWorkshop,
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
  // the schools stand on the outermost tiles, some of them out of walking
  // reach of some homes
  const schools = kinds.filter(({ type }) => type === "School");
  const others = [
    ...kinds.filter(({ type }) => type === "BikeWorkshop"),
    ...kinds.filter(({ type }) => type !== "School" && type !== "BikeWorkshop"),
  ];
  others.forEach((building, index) =>
    board.placeBuilding(tiles[index], building),
  );
  schools.forEach((building, index) =>
    board.placeBuilding(tiles[tiles.length - 1 - index * 2], building),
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

type Tile = { q: number; r: number };
type RefSite = {
  key: string;
  center: Tile;
  sequence: number;
  shape: Shape;
};

// the reference calculation: plain objects and arrays, written from the rules
// (school: keep the place while in reach and the places suffice, the newest go
// back to the waitlist, the waitlist by longest wait and lower ID takes the
// nearest school with a free place, then children at a bike school move to a
// school within walking distance; leisure: a site is kept while in reach with
// free time, the others take the nearest site with free time in ID order)
const keyOf = ({ q, r }: Tile) => `${q},${r}`;

function distanceTo(home: Tile, site: RefSite): number {
  return reachModule.getReachDistance(home, site.center, site.shape);
}

function toSite(placed: PlacedBuilding): RefSite {
  return {
    key: keyOf(placed.center),
    center: placed.center,
    sequence: placed.sequence,
    shape: { size: placed.building.size, orientation: placed.orientation },
  };
}

function reachableSites(
  home: Tile | undefined,
  sites: RefSite[],
  reach: number,
) {
  if (!home) {
    return [];
  }
  const inReach: { site: RefSite; distance: number }[] = [];
  for (const site of sites) {
    const distance = distanceTo(home, site);
    if (distance <= reach) {
      inReach.push({ site, distance });
    }
  }
  inReach.sort(
    (a, b) => a.distance - b.distance || a.site.sequence - b.site.sequence,
  );
  return inReach.map(({ site }) => site);
}

type RefChild = { id: number; home: Tile | undefined; reach: number };

class ReferenceSchools {
  enrolled = new Map<number, { school: string; order: number }>();
  waiting = new Map<number, number>();
  nextOrder = 0;
  weeks = new Map<number, number>();

  update(
    children: RefChild[],
    schools: (RefSite & { places: number })[],
    week: number,
  ) {
    const reachable = new Map(
      children.map(({ id, home, reach }) => [
        id,
        reachableSites(home, schools, reach),
      ]),
    );
    for (const [id, { school }] of [...this.enrolled]) {
      if (!reachable.get(id)?.some((site) => site.key === school)) {
        this.enrolled.delete(id);
      }
    }
    for (const id of [...this.waiting.keys()]) {
      if (!reachable.get(id)?.length) {
        this.waiting.delete(id);
      }
    }
    for (const { id } of children) {
      if (
        reachable.get(id)!.length > 0 &&
        !this.enrolled.has(id) &&
        !this.waiting.has(id)
      ) {
        this.waiting.set(id, week);
      }
    }
    const used = new Map<string, number>();
    for (const school of schools) {
      const here = [...this.enrolled]
        .filter(([, entry]) => entry.school === school.key)
        .sort(([, a], [, b]) => b.order - a.order); // newest first
      let count = here.length;
      for (const [id] of here) {
        if (count <= school.places) break;
        this.enrolled.delete(id);
        this.waiting.set(id, week);
        count--;
      }
      used.set(school.key, count);
    }
    const queue = [...this.waiting].sort(
      ([idA, sinceA], [idB, sinceB]) => sinceA - sinceB || idA - idB,
    );
    for (const [id] of queue) {
      const site = reachable
        .get(id)!
        .find((candidate) => used.get(candidate.key)! < places(candidate));
      if (site) {
        used.set(site.key, used.get(site.key)! + 1);
        this.waiting.delete(id);
        this.enrolled.set(id, { school: site.key, order: this.nextOrder++ });
      }
    }
    function places(site: RefSite) {
      return schools.find(({ key }) => key === site.key)!.places;
    }
    const homeOf = new Map(children.map(({ id, home }) => [id, home!]));
    const bikeStudents = [...this.enrolled]
      .filter(([id, { school }]) =>
        this.isBike(homeOf.get(id)!, schools, school),
      )
      .sort(([, a], [, b]) => a.order - b.order);
    for (const [id, { school }] of bikeStudents) {
      const home = homeOf.get(id)!;
      const site = reachable
        .get(id)!
        .find(
          (candidate) =>
            distanceTo(home, candidate) <= WALK_REACH &&
            used.get(candidate.key)! < places(candidate),
        );
      if (site) {
        used.set(school, used.get(school)! - 1);
        used.set(site.key, used.get(site.key)! + 1);
        this.enrolled.set(id, { school: site.key, order: this.nextOrder++ });
      }
    }
    for (const id of this.enrolled.keys()) {
      this.weeks.set(id, (this.weeks.get(id) ?? 0) + 1);
    }
    return reachable;
  }

  isBike(home: Tile, schools: RefSite[], key: string): boolean {
    return (
      distanceTo(home, schools.find((site) => site.key === key)!) > WALK_REACH
    );
  }
}

// the leisure of one offer: the reference of the allocation
function referenceAllocate(
  residents: { id: number; home: Tile; reach: number; demand: number }[],
  sites: RefSite[],
  kept: Map<number, string>,
  capacity: number,
): Map<number, number> {
  const used = new Map(sites.map(({ key }) => [key, 0]));
  const received = new Map<number, number>();
  const take = (resident: { id: number; demand: number }, key: string) => {
    const time = Math.min(resident.demand, capacity - used.get(key)!);
    used.set(key, used.get(key)! + time);
    received.set(resident.id, time);
  };
  for (const [id, key] of [...kept]) {
    const resident = residents.find((candidate) => candidate.id === id);
    const site = sites.find((candidate) => candidate.key === key);
    if (
      resident &&
      site &&
      distanceTo(resident.home, site) <= resident.reach &&
      capacity - used.get(key)! > 1e-9
    ) {
      take(resident, key);
    } else {
      kept.delete(id);
    }
  }
  const waiting = residents
    .filter(({ id }) => !kept.has(id))
    .sort((a, b) => a.id - b.id);
  for (const resident of waiting) {
    const site = reachableSites(resident.home, sites, resident.reach).find(
      ({ key }) => capacity - used.get(key)! > 1e-9,
    );
    if (site) {
      take(resident, site.key);
      kept.set(resident.id, site.key);
    }
  }
  return received;
}

test("for 2,000 residents the schools and the leisure of 20 weeks equal a plain calculation without Resident objects", () => {
  const birthDates = setUpCity();
  const ids = [...birthDates.keys()];
  const hobbies = new Map(
    population.getResidents().map(({ id, hobby }) => [id, hobby]),
  );
  const created = population.countResidentObjects();
  const getReach = mobility.getReach;
  const getPlacedBuildings = board.getPlacedBuildings;
  const schoolSites = getPlacedBuildings()
    .filter(({ building }) => building.type === "School")
    .sort((a, b) => a.sequence - b.sequence);
  const gardens = getPlacedBuildings()
    .filter(({ building }) => building.type === "CommunityGarden")
    .sort((a, b) => a.sequence - b.sequence)
    .map(toSite);
  const playgrounds = getPlacedBuildings()
    .filter(({ building }) => building.type === "Playground")
    .sort((a, b) => a.sequence - b.sequence)
    .map(toSite);
  const workshopCenters = getPlacedBuildings()
    .filter(({ building }) => building.type === "BikeWorkshop")
    .map(({ center }) => center);
  const reference = new ReferenceSchools();
  const keptGardens = new Map<number, string>();
  const keptPlaygrounds = new Map<number, string>();
  let workshops: Tile[] = []; // the staffed workshops of the last leisure update
  let enrolledTotal = 0;
  let accessTotal = 0;
  let studentObjects = 0;
  for (let week = 1; week <= 20; week++) {
    const ageOf = (id: number) => ageInWeek(birthDates.get(id)!, week);
    const homeOf = (id: number) => population.getHome(id)?.center;

    // schools
    const { staffing } = population.staffSchools(40, week);
    const sites = schoolSites.map((placed) => ({
      ...toSite(placed),
      places: getPlaces(
        getClasses(staffing.find(({ school }) => school === placed)!.workers),
      ),
    }));
    const children: RefChild[] = ids
      .filter((id) => isSchoolAge(ageOf(id)))
      .map((id) => ({
        id,
        home: homeOf(id),
        reach: getReach({ age: ageOf(id), home: homeOf(id) }, workshops),
      }));
    const reachable = reference.update(children, sites, week);

    const places = population.getSchoolPlaces();
    expect(places).toEqual(
      new Map([...reference.enrolled].map(([id, { school }]) => [id, school])),
    );
    const gaps = population.getSchoolGaps();
    const waiting = children.filter(({ id }) => reference.waiting.has(id));
    const without = children.filter(
      ({ id }) => !reference.enrolled.has(id) && !reference.waiting.has(id),
    );
    expect(gaps.waiting).toBe(waiting.length);
    expect(gaps.withoutSchool).toBe(without.length);
    const withoutHomes = new Map<number, { center: Tile; children: number }>();
    for (const { id } of without) {
      const home = population.getHome(id);
      if (home) {
        const entry = withoutHomes.get(home.sequence) ?? {
          center: { q: home.center.q, r: home.center.r },
          children: 0,
        };
        entry.children++;
        withoutHomes.set(home.sequence, entry);
      }
    }
    expect(gaps.homes).toEqual(
      [...withoutHomes].sort(([a], [b]) => a - b).map(([, entry]) => entry),
    );
    for (const site of sites) {
      const report = population.getSchoolReport(
        schoolSites.find(({ sequence }) => sequence === site.sequence)!,
      )!;
      const students = [...reference.enrolled]
        .filter(([, { school }]) => school === site.key)
        .map(([id]) => ({
          id,
          grade: getGrade(reference.weeks.get(id) ?? 0),
        }))
        .sort((a, b) => a.grade - b.grade || a.id - b.id);
      const grades: { grade: number; count: number }[] = [];
      for (const { grade } of students) {
        if (grades[grades.length - 1]?.grade === grade) {
          grades[grades.length - 1].count++;
        } else {
          grades.push({ grade, count: 1 });
        }
      }
      expect(report.places).toBe(site.places);
      expect(report.used).toBe(students.length);
      expect(report.classes).toBe(site.places / 35);
      expect(report.grades).toEqual(grades);
      // the students are made on demand: only these reads create objects
      const objectsBefore = population.countResidentObjects();
      expect(report.students.map(({ id }) => id)).toEqual(
        students.map(({ id }) => id),
      );
      studentObjects += population.countResidentObjects() - objectsBefore;
      expect(report.waiting).toBe(
        waiting.filter(({ id }) => reachable.get(id)![0]?.key === site.key)
          .length,
      );
      expect(report.byBike).toBe(
        students.filter(({ id }) =>
          reference.isBike(homeOf(id)!, sites, site.key),
        ).length,
      );
    }
    enrolledTotal += places.size;

    // leisure: the demand is the input (the remaining time of the daily life)
    const satisfaction = population.getSatisfactionResidents(week);
    const family = buildFamilyIndex(satisfaction);
    const demands = new Map(
      satisfaction.map((resident) => [
        resident.id,
        Math.max(
          0,
          getRemainingTime(
            resident,
            { ecology: 0, workShare: 0, foodFactor: 0 },
            (family.childrenOf.get(resident.id)?.length ?? 0) > 0,
          ) ?? 0,
        ),
      ]),
    );
    population.updateLeisureAccess(
      week,
      () => true,
      () => true,
    );
    workshops = workshopCenters;
    const housed = ids
      .filter((id) => homeOf(id) !== undefined)
      .map((id) => ({
        id,
        home: homeOf(id)!,
        reach: getReach({ age: ageOf(id), home: homeOf(id) }, workshops),
        demand: demands.get(id) ?? 1,
        age: ageOf(id),
        hobby: hobbies.get(id),
      }));
    const gardeners = referenceAllocate(
      housed.filter(({ hobby }) => hobby === "Gardening"),
      gardens,
      keptGardens,
      10,
    );
    const players = referenceAllocate(
      housed.filter(({ age }) => age >= 3 && age <= 17),
      playgrounds,
      keptPlaygrounds,
      10,
    );
    const nature = new Set(
      housed
        .filter(
          ({ hobby, home, reach }) =>
            hobby === "Nature watching" &&
            reachModule.getForestDistance(home) <= reach,
        )
        .map(({ id }) => id),
    );
    const expectedTimes = new Map<number, number>();
    for (const { id, demand } of housed) {
      const received =
        (gardeners.get(id) ?? 0) +
        (players.get(id) ?? 0) +
        (nature.has(id) ? demand : 0);
      if (gardeners.has(id) || players.has(id) || nature.has(id)) {
        expectedTimes.set(id, Math.min(demand, received));
      }
    }
    const times = new Map(
      population
        .getSatisfactionResidents(week)
        .filter(({ leisureTime }) => leisureTime > 0)
        .map(({ id, leisureTime }) => [id, leisureTime]),
    );
    for (const [id, time] of expectedTimes) {
      if (time > 1e-9) {
        expect(times.get(id)).toBeCloseTo(time, 9);
      }
    }
    expect(times.size).toBe(
      [...expectedTimes.values()].filter((time) => time > 1e-9).length,
    );
    const expectedAssignments = new Map<number, Tile>();
    for (const [kept, sitesOf] of [
      [keptPlaygrounds, playgrounds],
      [keptGardens, gardens],
    ] as const) {
      for (const [id, key] of kept) {
        const { center } = sitesOf.find((site) => site.key === key)!;
        expectedAssignments.set(id, { q: center.q, r: center.r });
      }
    }
    const assignments = new Map(
      [...population.getLeisureAssignments()].map(([id, { q, r }]) => [
        id,
        { q, r },
      ]),
    );
    expect(assignments).toEqual(expectedAssignments);
    accessTotal += assignments.size;
  }
  expect(enrolledTotal).toBeGreaterThan(0);
  expect(accessTotal).toBeGreaterThan(0);
  expect(population.countResidentObjects()).toBe(created + studentObjects);
  const weeksAtSchool = reference.weeks;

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

test("school places, waitlist and leisure sites come back from a saved population", () => {
  setUpCity();
  for (let week = 1; week <= 3; week++) {
    population.staffSchools(4, week); // few teachers: some children wait
    population.updateLeisureAccess(
      week,
      () => true,
      () => true,
    );
  }
  expect(population.getSchoolGaps().waiting).toBeGreaterThan(0);
  const saved = population.exportPopulation();
  expect(population.getSchoolPlaces().size).toBeGreaterThan(0);
  const places = population.getSchoolPlaces();
  const assignments = population.getLeisureAssignments();
  expect(assignments.size).toBeGreaterThan(0);
  population.startPopulation(5, 0); // another game: every place is gone
  expect(population.getSchoolPlaces().size).toBe(0);
  expect(population.getLeisureAssignments().size).toBe(0);
  population.setPopulation(2000, 0, () => true);
  population.updateHomes(0);
  population.restorePopulation(JSON.parse(JSON.stringify(saved)));
  expect(population.exportPopulation()).toEqual(saved);
  expect(population.getSchoolPlaces()).toEqual(places);
  expect(population.getLeisureAssignments()).toEqual(assignments);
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

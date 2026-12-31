import type { HexCoordinates } from "../engine/board";
import {
  getAccessDistance,
  getReachDistance,
  WALK_REACH,
  type Shape,
} from "./reach";
import type { Qualification } from "./residents";

// Schools (pure, no React and no Babylon): catchment, teachers, places, the
// waitlist, grades and qualifications.

export const TEACHERS_PER_CLASS = 2;
export const CLASS_SIZE = 20; // ideal class size
export const MAX_CLASS_SIZE = 35; // children a class takes at most
export const OVERCROWDED_FROM = 30; // class size above which the score falls
export const OVERCROWDED_SCORE = 20; // school score of a class of MAX_CLASS_SIZE
export const BIKE_SCHOOL_FACTOR = 0.7; // school score factor of a bike school
export const MAX_TEACHERS = 2;
export const SCHOOL_MIN_AGE = 6;
export const SCHOOL_MAX_AGE = 17;
export const WEEKS_PER_GRADE = 40;
export const MAX_GRADE = 12;

export type SchoolStatus = "enrolled" | "waiting" | "noReachableSchool";

// whether a child of the age goes to school
export function isSchoolAge(age: number): boolean {
  return age >= SCHOOL_MIN_AGE && age <= SCHOOL_MAX_AGE;
}

// the classes of a school with the given teachers (two per class)
export function getClasses(teachers: number): number {
  return Math.floor(teachers / TEACHERS_PER_CLASS);
}

// the teachers (in pairs) a school needs for the children that count it as
// their nearest, at most the maximum of its type
export function getTeachersNeeded(
  children: number,
  maxTeachers = MAX_TEACHERS,
): number {
  const maxClasses = getClasses(maxTeachers);
  return (
    TEACHERS_PER_CLASS * Math.min(maxClasses, Math.ceil(children / CLASS_SIZE))
  );
}

// the places of a school with the given classes
export function getPlaces(classes: number): number {
  return classes * MAX_CLASS_SIZE;
}

// the average class size (students spread evenly); 0 without classes
export function getClassSize(students: number, classes: number): number {
  return classes > 0 ? students / classes : 0;
}

// the school score (0-100) of an enrolled child in a class of the given size:
// 100 up to 30, then falling linearly to 20 at 35
export function getSchoolScore(classSize: number): number {
  if (classSize <= OVERCROWDED_FROM) {
    return 100;
  }
  const share = Math.min(
    1,
    (classSize - OVERCROWDED_FROM) / (MAX_CLASS_SIZE - OVERCROWDED_FROM),
  );
  return 100 - share * (100 - OVERCROWDED_SCORE);
}

// the grade (1-12) after the given weeks of school
export function getGrade(schoolWeeks: number): number {
  return Math.min(MAX_GRADE, Math.floor(schoolWeeks / WEEKS_PER_GRADE) + 1);
}

// the qualification of a child who leaves school after the given weeks
export function getQualification(schoolWeeks: number): Qualification {
  if (schoolWeeks >= 480) {
    return "abitur";
  }
  if (schoolWeeks >= 400) {
    return "realschule";
  }
  return schoolWeeks >= 360 ? "hauptschule" : "none";
}

// a finished school; `places` is what its teachers allow
export type SchoolSite<School> = Shape & {
  school: School;
  center: HexCoordinates;
  sequence: number; // placement order
  places: number;
  maxPlaces?: number; // places with the maximum teachers; unlimited if omitted
};

// a child of school age; the center of the home, undefined if unhoused;
// `reach` in steps over the edge network (bike reach), WALK_REACH if omitted
export type SchoolChild = {
  id: number;
  home: HexCoordinates | undefined;
  reach?: number;
};

// the schools within reach of a home (network distance to the footprint),
// nearest first, ties to the older one
export function getReachableSchools<School>(
  home: HexCoordinates | undefined,
  schools: SchoolSite<School>[],
  reach = WALK_REACH,
): SchoolSite<School>[] {
  if (!home) {
    return [];
  }
  return schools
    .map((site) => ({
      site,
      distance: getAccessDistance(home, site.center, site, reach),
    }))
    .filter(({ distance }) => distance <= reach)
    .sort(
      (a, b) => a.distance - b.distance || a.site.sequence - b.site.sequence,
    )
    .map(({ site }) => site);
}

// the reachable schools per child ID, computed once per tick and passed on
export function getReachableByChild<School>(
  children: SchoolChild[],
  schools: SchoolSite<School>[],
): Map<number, SchoolSite<School>[]> {
  // the children of one home share the list (decided once per home and reach)
  const byHome = new Map<HexCoordinates, Map<number, SchoolSite<School>[]>>();
  return new Map(
    children.map(({ id, home, reach = WALK_REACH }) => {
      if (!home) {
        return [id, []];
      }
      let byReach = byHome.get(home);
      if (!byReach) {
        byReach = new Map();
        byHome.set(home, byReach);
      }
      let sites = byReach.get(reach);
      if (!sites) {
        sites = getReachableSchools(home, schools, reach);
        byReach.set(reach, sites);
      }
      return [id, sites];
    }),
  );
}

// the number of children per school that is their nearest reachable one
// (whether it has free places or not), for the teachers
export function countNearestChildren<School>(
  children: SchoolChild[],
  schools: SchoolSite<School>[],
  reachable = getReachableByChild(children, schools),
): Map<School, number> {
  const counts = new Map<School, number>();
  for (const { id } of children) {
    const nearest = reachable.get(id)![0];
    if (nearest) {
      counts.set(nearest.school, (counts.get(nearest.school) ?? 0) + 1);
    }
  }
  return counts;
}

// the children a school has to teach, for its teachers: those enrolled at it
// (and still in reach) plus the school-age children without a place anywhere
// (waiting or new) that count it as their nearest reachable school
export function countTeachingDemand<School>(
  children: SchoolChild[],
  schools: SchoolSite<School>[],
  state: Enrollments<School>,
  reachable = getReachableByChild(children, schools),
): Map<School, number> {
  const counts = new Map<School, number>();
  const add = (school: School) =>
    counts.set(school, (counts.get(school) ?? 0) + 1);
  // children at a school within walking distance count there; the others
  // (unplaced or at a bike school) count at the nearest school whose maximum
  // places are not used up by the demand so far, so a bike school only counts
  // a child whose schools within walking distance are full
  const others: SchoolChild[] = [];
  for (const child of children) {
    const sites = reachable.get(child.id)!;
    const enrolledAt = sites.find(
      (site) => site.school === state.enrolled.get(child.id)?.school,
    );
    if (enrolledAt && !isBikeSchool(child.home!, enrolledAt)) {
      add(enrolledAt.school);
    } else {
      others.push(child);
    }
  }
  for (const { id } of others) {
    const sites = reachable.get(id)!;
    const enrolledAt = state.enrolled.get(id)?.school;
    const site =
      sites.find(
        (candidate) =>
          (counts.get(candidate.school) ?? 0) <
          (candidate.maxPlaces ?? Infinity),
      ) ??
      sites.find((candidate) => candidate.school === enrolledAt) ??
      sites[0];
    if (site) {
      add(site.school);
    }
  }
  return counts;
}

// who goes to which school: enrolled children (in the order of their
// enrollment) and the waitlist (resident ID -> week since they wait)
export type Enrollments<School> = {
  enrolled: Map<number, { school: School; order: number }>;
  waiting: Map<number, number>;
  nextOrder: number;
};

export function createEnrollments<School>(): Enrollments<School> {
  return { enrolled: new Map(), waiting: new Map(), nextOrder: 0 };
}

// Updates the enrollments in place for the week. A child keeps their place
// while they are of school age and the school is within reach and has enough
// places; when the places drop, the most recently enrolled go back to the
// waitlist. Free places go to the children who have waited longest (ties to
// the lower ID), each at the nearest reachable school with a free place.
export function updateEnrollments<School>(
  state: Enrollments<School>,
  children: SchoolChild[],
  schools: SchoolSite<School>[],
  week: number,
  reachable = getReachableByChild(children, schools),
) {
  for (const [id, { school }] of state.enrolled) {
    if (!reachable.get(id)?.some((site) => site.school === school)) {
      state.enrolled.delete(id);
    }
  }
  for (const id of state.waiting.keys()) {
    if (!reachable.get(id)?.length) {
      state.waiting.delete(id);
    }
  }
  for (const [id, sites] of reachable) {
    if (sites.length > 0 && !state.enrolled.has(id) && !state.waiting.has(id)) {
      state.waiting.set(id, week);
    }
  }
  const used = new Map<School, number>();
  const enrolledAt = new Map<School, [number, { order: number }][]>();
  for (const entry of state.enrolled) {
    const [, { school }] = entry;
    const list = enrolledAt.get(school);
    if (list) {
      list.push(entry);
    } else {
      enrolledAt.set(school, [entry]);
    }
  }
  for (const site of schools) {
    const enrolled = (enrolledAt.get(site.school) ?? []).sort(
      ([, a], [, b]) => b.order - a.order,
    ); // newest first
    while (enrolled.length > site.places) {
      const [id] = enrolled.shift()!;
      state.enrolled.delete(id);
      state.waiting.set(id, week);
    }
    used.set(site.school, enrolled.length);
  }
  const queue = [...state.waiting].sort(
    ([idA, sinceA], [idB, sinceB]) => sinceA - sinceB || idA - idB,
  );
  for (const [id] of queue) {
    const site = reachable
      .get(id)!
      .find((candidate) => used.get(candidate.school)! < candidate.places);
    if (site) {
      used.set(site.school, used.get(site.school)! + 1);
      state.waiting.delete(id);
      state.enrolled.set(id, { school: site.school, order: state.nextOrder++ });
    }
  }
  // children at a bike school move to a school within walking distance that
  // has a free place (in the order of their enrollment)
  const homeOf = new Map(children.map(({ id, home }) => [id, home]));
  const bikeStudents = [...state.enrolled]
    .filter(([id]) => isEnrolledByBike(state, id, homeOf.get(id), schools))
    .sort(([, a], [, b]) => a.order - b.order);
  for (const [id, { school }] of bikeStudents) {
    const home = homeOf.get(id)!;
    const site = reachable
      .get(id)!
      .find(
        (candidate) =>
          !isBikeSchool(home, candidate) &&
          used.get(candidate.school)! < candidate.places,
      );
    if (site) {
      used.set(school, used.get(school)! - 1);
      used.set(site.school, used.get(site.school)! + 1);
      state.enrolled.set(id, { school: site.school, order: state.nextOrder++ });
    }
  }
}

// whether the school of a child is reachable only by bike (further than
// WALK_REACH steps from the home)
export function isBikeSchool<School>(
  home: HexCoordinates,
  site: SchoolSite<School>,
): boolean {
  return getReachDistance(home, site.center, site) > WALK_REACH;
}

// whether the enrolled child goes to a school reachable only by bike
export function isEnrolledByBike<School>(
  state: Enrollments<School>,
  id: number,
  home: HexCoordinates | undefined,
  sites: SchoolSite<School>[],
): boolean {
  const school = state.enrolled.get(id)?.school;
  const site = sites.find((candidate) => candidate.school === school);
  return home !== undefined && site !== undefined && isBikeSchool(home, site);
}

// the students of a school as rows of the inspector: the grades that have
// students (ascending) and the student IDs ordered by grade, then ID
export function getGradeRows(students: { id: number; schoolWeeks: number }[]): {
  grades: { grade: number; count: number }[];
  ids: number[];
} {
  const sorted = students
    .map(({ id, schoolWeeks }) => ({ id, grade: getGrade(schoolWeeks) }))
    .sort((a, b) => a.grade - b.grade || a.id - b.id);
  const grades: { grade: number; count: number }[] = [];
  for (const { grade } of sorted) {
    const last = grades[grades.length - 1];
    if (last?.grade === grade) {
      last.count++;
    } else {
      grades.push({ grade, count: 1 });
    }
  }
  return { grades, ids: sorted.map(({ id }) => id) };
}

// the school status of a resident of the given age: undefined outside the
// school ages 6-17
export function getSchoolStatus<School>(
  state: Enrollments<School>,
  id: number,
  age: number,
): SchoolStatus | undefined {
  return getSchoolStatusOf(age, state.enrolled.has(id), () =>
    state.waiting.has(id),
  );
}

// the same when it is known whether the resident has a place; `isWaiting` is
// only asked of a resident of school age without one
export function getSchoolStatusOf(
  age: number,
  isEnrolled: boolean,
  isWaiting: () => boolean,
): SchoolStatus | undefined {
  if (!isSchoolAge(age)) {
    return undefined;
  }
  if (isEnrolled) {
    return "enrolled";
  }
  return isWaiting() ? "waiting" : "noReachableSchool";
}

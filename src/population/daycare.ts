import { getLifeStage } from "./lifeStages";

// Daycare (pure, no React and no Babylon): children aged 1 to 5 get a place in
// a daycare within reach; a family whose small child is not looked after needs
// one parent at home.

export const DAYCARE_MIN_AGE = 1;
export const DAYCARE_MAX_AGE = 5;
// a daycare worker looks after this many children; a daycare has at most
// DAYCARE_CAPACITY of them (its 10 workers)
export const CHILDREN_PER_WORKER = 8;
export const DAYCARE_CAPACITY = 80;
// the parents stay at home from the week after the city first had this many
// residents (the size `Settlement`)
export const PARENTS_AT_HOME_FROM = 100;

// whether a child of this age may have a daycare place
export function isDaycareAge(age: number): boolean {
  return age >= DAYCARE_MIN_AGE && age <= DAYCARE_MAX_AGE;
}

// the workers a daycare with the given children needs, at most `max`
export function getDaycareWorkersNeeded(children: number, max: number): number {
  return Math.min(max, Math.ceil(children / CHILDREN_PER_WORKER));
}

// the children a daycare with the given workers looks after: the first
// (longest-held place) of those assigned
export function getLookedAfter<T>(children: T[], workers: number): T[] {
  return children.slice(0, workers * CHILDREN_PER_WORKER);
}

// A child with a place and the daycares within its reach, the nearest first
// (ties: the older one first).
export type DaycareChild<S> = {
  id: number;
  birthDate: number;
  options: S[];
};
export type DaycarePlace<S> = { site: S; since: number };

// Assigns the places of the week: a child keeps its place while the daycare is
// one of its options and has room (the longest-held places first); the others
// get, oldest child first, a place in the nearest daycare with room. Returns
// the children of every daycare, the longest-held place first, and what each
// child holds now (the week it got the place).
export function assignDaycarePlaces<S>(
  children: DaycareChild<S>[],
  kept: Map<number, DaycarePlace<S>>,
  sites: S[],
  week: number,
  capacityOf: (site: S) => number = () => DAYCARE_CAPACITY,
): { assigned: Map<S, number[]>; places: Map<number, DaycarePlace<S>> } {
  const assigned = new Map<S, number[]>(sites.map((site) => [site, []]));
  const places = new Map<number, DaycarePlace<S>>();
  const hasRoom = (site: S) => assigned.get(site)!.length < capacityOf(site);
  const place = (id: number, site: S, since: number) => {
    assigned.get(site)!.push(id);
    places.set(id, { site, since });
  };
  const holders = children
    .filter(({ id }) => kept.has(id))
    .sort(
      (a, b) => kept.get(a.id)!.since - kept.get(b.id)!.since || a.id - b.id,
    );
  const waiting: DaycareChild<S>[] = [];
  for (const child of holders) {
    const { site, since } = kept.get(child.id)!;
    if (child.options.includes(site) && hasRoom(site)) {
      place(child.id, site, since);
    } else {
      waiting.push(child);
    }
  }
  waiting.push(...children.filter(({ id }) => !kept.has(id)));
  waiting.sort((a, b) => a.birthDate - b.birthDate || a.id - b.id);
  for (const { id, options } of waiting) {
    const site = options.find(hasRoom);
    if (site) {
      place(id, site, week);
    }
  }
  return { assigned, places };
}

// a child for the rule of the parents at home
export type SmallChild = {
  id: number;
  birthDate: number;
  age: number;
  parentIds: number[];
};

// Which parents stay at home with their small children. A family (the parents
// who live in the settlement, `ages` has them) needs one parent at home if a
// child is under 1 or aged 1 to 5 without a place in the previous week
// (`lookedAfter`). Several children count once; the ID of the youngest such
// child decides which parent: even the one with the lower ID, odd the other. A
// single parent stays at home. Nobody stays if a parent is retired or the
// child has no parent in the settlement.
export function getParentsAtHome(
  children: SmallChild[],
  ages: Map<number, number>,
  lookedAfter: Set<number>,
): Set<number> {
  const youngest = new Map<string, { child: SmallChild; parents: number[] }>();
  for (const child of children) {
    const needsParent =
      child.age < DAYCARE_MIN_AGE ||
      (isDaycareAge(child.age) && !lookedAfter.has(child.id));
    const parents = child.parentIds
      .filter((id) => ages.has(id))
      .sort((a, b) => a - b);
    if (needsParent && parents.length > 0) {
      const key = parents.join(",");
      const known = youngest.get(key)?.child;
      if (
        !known ||
        child.birthDate > known.birthDate ||
        (child.birthDate === known.birthDate && child.id < known.id)
      ) {
        youngest.set(key, { child, parents });
      }
    }
  }
  const atHome = new Set<number>();
  for (const { child, parents } of youngest.values()) {
    if (parents.every((id) => getLifeStage(ages.get(id)!) !== "Retired")) {
      atHome.add(parents[child.id % parents.length]);
    }
  }
  return atHome;
}

import { birthTime } from "../engine/calendar";
import type { BuildingType } from "../engine/gameDefinitions";
import {
  check,
  decodeColumn,
  encodeColumn,
  isInteger,
  type Column,
} from "../engine/saveData";

// Residents: stored in typed columns, one slot per person (pure data, no React
// and no Babylon).

// what a resident reached at school
export type Qualification = "abitur" | "realschule" | "hauptschule" | "none";

// muted and bright shades of clothing
export const CLOTHING_COLORS = [
  "#c0392b",
  "#e67e22",
  "#f1c40f",
  "#27ae60",
  "#16a085",
  "#2980b9",
  "#8e44ad",
  "#d35498",
  "#7f8c8d",
  "#a0522d",
  "#556b2f",
  "#708090",
  "#e8d5a3",
  "#4a6fa5",
  "#b5651d",
  "#ffffff",
];

// from light beige to deep brown
export const SKIN_TONES = [
  "#f5deb3",
  "#f1c27d",
  "#e0ac69",
  "#c68642",
  "#8d5524",
  "#5c3a21",
  "#3b2219",
];

export const FIRST_NAMES = [
  "Amara",
  "Bruno",
  "Clara",
  "Dario",
  "Elif",
  "Finn",
  "Greta",
  "Hugo",
  "Ines",
  "Jonas",
  "Kira",
  "Leon",
  "Mila",
  "Nico",
  "Olga",
  "Pavel",
];

export const LAST_NAMES = [
  "Alder",
  "Brook",
  "Cedar",
  "Dale",
  "Elm",
  "Fern",
  "Grove",
  "Heath",
  "Ivy",
  "Juniper",
  "Moss",
  "Reed",
];

export const MIN_AGE = 18;
export const MAX_AGE = 65;

export type Hobby =
  | "Gardening"
  | "Nature watching"
  | "Arcade gaming"
  | "Cinema"
  | "Sports"
  | "Rock music"
  | "Classical music"
  | "Theater"
  | "Dancing"
  | "Making music";

// the age from which the offer of a hobby accepts a resident
export const ARCADE_MIN_AGE = 13;
export const CINEMA_MIN_AGE = 6;
export const SPORTS_MIN_AGE = 6;
export const STAGE_MIN_AGE = 13;
export const CONCERT_HALL_MIN_AGE = 10;
export const THEATER_MIN_AGE = 10;
export const CLUB_MIN_AGE = 18;
export const MUSIC_SCHOOL_MIN_AGE = 6;

// the hobbies a new resident draws from; a hobby with a building type is only
// handed out while a finished building of that type stands in the city (a
// construction site does not count), and only to residents from its minimum
// age on. Residents keep their hobby when the building is demolished. Later
// leisure offers add an entry.
export const HOBBY_POOL: readonly {
  hobby: Hobby;
  weight: number;
  minAge: number;
  building?: BuildingType;
}[] = [
  { hobby: "Gardening", weight: 2, minAge: 0 },
  { hobby: "Nature watching", weight: 2, minAge: 0 },
  {
    hobby: "Arcade gaming",
    weight: 1,
    minAge: ARCADE_MIN_AGE,
    building: "RetroArcade",
  },
  { hobby: "Cinema", weight: 2, minAge: CINEMA_MIN_AGE, building: "Cinema" },
  {
    hobby: "Sports",
    weight: 2,
    minAge: SPORTS_MIN_AGE,
    building: "SportsField",
  },
  { hobby: "Rock music", weight: 1, minAge: STAGE_MIN_AGE, building: "Club" },
  {
    hobby: "Classical music",
    weight: 1,
    minAge: CONCERT_HALL_MIN_AGE,
    building: "ConcertHall",
  },
  {
    hobby: "Theater",
    weight: 1,
    minAge: THEATER_MIN_AGE,
    building: "Theater",
  },
  { hobby: "Dancing", weight: 1, minAge: CLUB_MIN_AGE, building: "Club" },
  {
    hobby: "Making music",
    weight: 2,
    minAge: MUSIC_SCHOOL_MIN_AGE,
    building: "MusicSchool",
  },
];

// the ages at which a resident draws the hobby again
export const HOBBY_THRESHOLDS: readonly number[] = [
  ...new Set(HOBBY_POOL.map(({ minAge }) => minAge).filter((age) => age > 0)),
].sort((a, b) => a - b);

// the hobby for a draw `value` in [0, 1), weighted over the hobbies that need
// no building type or whose type `hasBuilding` (a finished building stands)
// and whose minimum age is at most `age`
export function pickHobby(
  value: number,
  hasBuilding: (type: BuildingType) => boolean,
  age: number = MAX_AGE,
): Hobby {
  const offered = HOBBY_POOL.filter(
    ({ building, minAge }) =>
      minAge <= age && (!building || hasBuilding(building)),
  );
  let rest = value * offered.reduce((sum, { weight }) => sum + weight, 0);
  return offered.find(({ weight }) => (rest -= weight) < 0)!.hobby;
}

export type Resident = {
  id: number; // unique within a game, never reused
  clothing: string; // "#rrggbb"
  skin: string; // "#rrggbb"
  hobby: Hobby; // drawn once when the resident joins
  name: string; // derived from the ID and the seed of the game
  age: number; // age in whole years when the resident arrived
  birthDate: number; // UTC time of the birth, generated once
  parentIds: number[]; // IDs of the parents, empty for newcomers; stay valid after a death
  schoolWeeks: number; // weeks with a school place
  qualification?: Qualification; // school qualification, set in the tick of the 18th birthday
};

// the hobbies and qualifications as numbers in the columns
const HOBBIES: readonly Hobby[] = HOBBY_POOL.map(({ hobby }) => hobby);
const QUALIFICATIONS: readonly (Qualification | undefined)[] = [
  undefined,
  "abitur",
  "realschule",
  "hauptschule",
  "none",
];

const START_CAPACITY = 16;

// the kinds of leisure site a resident keeps from week to week
export const SITE_KINDS = [
  "gardens",
  "playgrounds",
  "arcades",
  "cinemas",
  "sportsFields",
  "stages",
  "halls",
  "theaters",
  "musicSchools",
  "clubs",
  "matches",
  "concerts",
] as const;
export type SiteKind = (typeof SITE_KINDS)[number];

// The places of a resident, one slot per resident like the other columns; a
// site is the number a site table gives to a building (0: none). They are
// cleared when the slot is freed or filled again.
export type PlaceColumns = {
  schoolSites: Int32Array; // school with a place
  schoolOrders: Int32Array; // order of the enrollment
  waitWeeks: Int32Array; // week since the resident waits for a place, plus 1
  leisureTimes: Float64Array; // leisure time received, -1: no access
  sites: Record<SiteKind, Int32Array>; // site kept per kind of leisure
  stamps: Record<SiteKind, Uint32Array>; // when the kept site was taken
};

// the places in columns of the given capacity, the first slots taken from `old`
function createPlaces(capacity: number, old?: PlaceColumns): PlaceColumns {
  const make = <T extends Int32Array | Uint32Array | Float64Array>(
    type: new (length: number) => T,
    column?: T,
  ): T => {
    const created = new type(capacity);
    if (column) {
      created.set(column);
    }
    return created;
  };
  const record = <T extends Int32Array | Uint32Array>(
    type: new (length: number) => T,
    from?: Record<SiteKind, T>,
  ) =>
    Object.fromEntries(
      SITE_KINDS.map((kind) => [kind, make(type, from?.[kind])]),
    ) as Record<SiteKind, T>;
  const leisureTimes = new Float64Array(capacity).fill(-1);
  if (old) {
    leisureTimes.set(old.leisureTimes);
  }
  return {
    schoolSites: make(Int32Array, old?.schoolSites),
    schoolOrders: make(Int32Array, old?.schoolOrders),
    waitWeeks: make(Int32Array, old?.waitWeeks),
    leisureTimes,
    sites: record(Int32Array, old?.sites),
    stamps: record(Uint32Array, old?.stamps),
  };
}

// the resident of the slot has no place
function clearPlaces({ places }: Roster, slot: number) {
  places.schoolSites[slot] = 0;
  places.schoolOrders[slot] = 0;
  places.waitWeeks[slot] = 0;
  places.leisureTimes[slot] = -1;
  for (const kind of SITE_KINDS) {
    places.sites[kind][slot] = 0;
    places.stamps[kind][slot] = 0;
  }
}

// The residents in typed columns, one slot per resident. The slots of
// residents who left are filled again, IDs are never reused. `order` holds the
// slots of the living residents by ID (oldest first). Name, clothing and skin
// are not stored: they come from the ID and the seed of the game.
export type Roster = {
  seed: number; // advances with every draw of the game
  readonly gameSeed: number; // fixed, the look and the name come from it
  nextId: number;
  capacity: number; // slots of the columns
  order: number[];
  free: number[]; // slots that can be filled again
  ids: Int32Array;
  birthDates: Float64Array;
  arrivalAges: Uint8Array;
  hobbies: Uint8Array;
  parentsA: Int32Array; // 0: none
  parentsB: Int32Array;
  schoolWeeks: Uint16Array;
  qualifications: Uint8Array; // 0: none yet
  places: PlaceColumns; // school places and leisure sites, not part of the roster save
  objects: (Resident | undefined)[]; // the residents handed out, per slot
  version: number; // rises with every change
  birthVersion: number; // rises when a slot gets or changes a birth date
  created: number; // Resident objects created so far
  list?: { version: number; residents: Resident[] };
  // the living residents, oldest first (the same list until something changes)
  readonly residents: Resident[];
};

// mulberry32; advances the seed of the owner and returns a number in [0, 1)
export function random(owner: { seed: number }): number {
  owner.seed = (owner.seed + 0x6d2b79f5) | 0;
  let t = owner.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createRoster(seed: number): Roster {
  return {
    seed,
    gameSeed: seed,
    nextId: 1,
    capacity: START_CAPACITY,
    order: [],
    free: [],
    ids: new Int32Array(START_CAPACITY),
    birthDates: new Float64Array(START_CAPACITY),
    arrivalAges: new Uint8Array(START_CAPACITY),
    hobbies: new Uint8Array(START_CAPACITY),
    parentsA: new Int32Array(START_CAPACITY),
    parentsB: new Int32Array(START_CAPACITY),
    schoolWeeks: new Uint16Array(START_CAPACITY),
    qualifications: new Uint8Array(START_CAPACITY),
    places: createPlaces(START_CAPACITY),
    objects: new Array<Resident | undefined>(START_CAPACITY),
    version: 0,
    birthVersion: 0,
    created: 0,
    get residents() {
      if (this.list?.version !== this.version) {
        this.list = {
          version: this.version,
          residents: this.order.map((slot) => getResidentAt(this, slot)),
        };
      }
      return this.list.residents;
    },
  };
}

// the name, the clothing and the skin of a resident: the same during the whole
// game, as they only depend on the ID and the seed of the game
function getLook(roster: Roster, id: number) {
  const own = { seed: roster.gameSeed ^ Math.imul(id, 0x27d4eb2f) };
  const pick = <T>(list: readonly T[]) =>
    list[Math.floor(random(own) * list.length)];
  const first = pick(FIRST_NAMES);
  const last = pick(LAST_NAMES);
  return {
    name: `${first} ${last}`,
    clothing: pick(CLOTHING_COLORS),
    skin: pick(SKIN_TONES),
  };
}

// the resident of a slot, created on demand and kept until the slot changes
function getResidentAt(roster: Roster, slot: number): Resident {
  const known = roster.objects[slot];
  if (known) {
    return known;
  }
  const id = roster.ids[slot];
  const qualification = QUALIFICATIONS[roster.qualifications[slot]];
  const resident: Resident = {
    id,
    ...getLook(roster, id),
    hobby: HOBBIES[roster.hobbies[slot]],
    age: roster.arrivalAges[slot],
    birthDate: roster.birthDates[slot],
    parentIds: [roster.parentsA[slot], roster.parentsB[slot]].filter(Boolean),
    schoolWeeks: roster.schoolWeeks[slot],
  };
  if (qualification) {
    resident.qualification = qualification;
  }
  roster.objects[slot] = resident;
  roster.created++;
  return resident;
}

// the hobby in a slot, read from the column
export function getHobbyAt(roster: Roster, slot: number): Hobby {
  return HOBBIES[roster.hobbies[slot]];
}

// the slot of a living resident, -1 if there is none (binary search by ID)
export function findSlot(roster: Roster, id: number): number {
  let low = 0;
  let high = roster.order.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const found = roster.ids[roster.order[mid]];
    if (found === id) return roster.order[mid];
    if (found < id) low = mid + 1;
    else high = mid - 1;
  }
  return -1;
}

// the living resident with the ID, undefined if there is none
export function getResidentById(
  roster: Roster,
  id: number,
): Resident | undefined {
  const slot = findSlot(roster, id);
  return slot < 0 ? undefined : getResidentAt(roster, slot);
}

// doubles the slots of every column
function growColumns(roster: Roster) {
  const capacity = roster.capacity * 2;
  const grow = <T extends Int32Array | Float64Array | Uint8Array | Uint16Array>(
    column: T,
  ): T => {
    const bigger = new (column.constructor as new (length: number) => T)(
      capacity,
    );
    bigger.set(column);
    return bigger;
  };
  roster.ids = grow(roster.ids);
  roster.birthDates = grow(roster.birthDates);
  roster.arrivalAges = grow(roster.arrivalAges);
  roster.hobbies = grow(roster.hobbies);
  roster.parentsA = grow(roster.parentsA);
  roster.parentsB = grow(roster.parentsB);
  roster.schoolWeeks = grow(roster.schoolWeeks);
  roster.qualifications = grow(roster.qualifications);
  roster.places = createPlaces(capacity, roster.places);
  roster.objects.length = capacity;
  roster.capacity = capacity;
}

function freeSlots(roster: Roster, slots: number[]) {
  for (const slot of slots) {
    clearPlaces(roster, slot);
    roster.objects[slot] = undefined;
    roster.free.push(slot);
  }
  roster.version++;
}

// Adds residents with new IDs and colors, or removes the newest residents,
// until the roster has the population's size. Newcomers join in the given
// week. Returns the residents.
export function syncRoster(
  roster: Roster,
  population: number,
  week = 0,
  isUnlocked: (type: BuildingType) => boolean = () => false,
): Resident[] {
  while (roster.order.length < population) {
    addResident(roster, week, [], isUnlocked);
  }
  freeSlots(roster, roster.order.splice(population));
  return [...roster.residents];
}

// Adds one resident with a new ID and returns them: an adult newcomer, or a
// child of age 0 born in the given week if `parentIds` is given.
export function addResident(
  roster: Roster,
  week: number,
  parentIds: number[] = [],
  isUnlocked: (type: BuildingType) => boolean = () => false,
): Resident {
  const id = roster.nextId++;
  // two draws once made the clothing; they stay, dropped, so that the other
  // numbers of the game do not change
  random(roster);
  random(roster);
  const hobbyValue = random(roster);
  // age and birthday use their own numbers (the first two were the name)
  const own = { seed: roster.seed ^ Math.imul(id, 0x9e3779b1) };
  random(own);
  random(own);
  const drawnAge = MIN_AGE + Math.floor(random(own) * (MAX_AGE - MIN_AGE + 1));
  const dayOffset = Math.floor(random(own) * 365);
  const isChild = parentIds.length > 0;
  const age = isChild ? 0 : drawnAge;
  const drawn = pickHobby(hobbyValue, isUnlocked, age);
  // the first resident always gardens, so every game has a gardener
  const hobby: Hobby = id === 1 ? "Gardening" : drawn;
  if (roster.free.length === 0 && roster.order.length === roster.capacity) {
    growColumns(roster);
  }
  const slot = roster.free.pop() ?? roster.order.length;
  clearPlaces(roster, slot);
  roster.ids[slot] = id;
  roster.hobbies[slot] = HOBBIES.indexOf(hobby);
  roster.arrivalAges[slot] = age;
  roster.birthDates[slot] = birthTime(week, age, isChild ? 0 : dayOffset);
  roster.parentsA[slot] = parentIds[0] ?? 0;
  roster.parentsB[slot] = parentIds[1] ?? 0;
  roster.schoolWeeks[slot] = 0;
  roster.qualifications[slot] = 0;
  roster.order.push(slot);
  roster.version++;
  roster.birthVersion++;
  return getResidentAt(roster, slot);
}

// Changes the birth date, parents, hobby, school weeks or qualification of a
// resident; unknown residents are ignored.
export function updateResident(
  roster: Roster,
  id: number,
  change: Partial<
    Pick<
      Resident,
      "birthDate" | "parentIds" | "hobby" | "schoolWeeks" | "qualification"
    >
  >,
) {
  const slot = findSlot(roster, id);
  if (slot < 0) return;
  if (change.birthDate !== undefined) {
    roster.birthDates[slot] = change.birthDate;
    roster.birthVersion++;
  }
  if (change.parentIds) {
    roster.parentsA[slot] = change.parentIds[0] ?? 0;
    roster.parentsB[slot] = change.parentIds[1] ?? 0;
  }
  if (change.hobby) {
    roster.hobbies[slot] = HOBBIES.indexOf(change.hobby);
  }
  if (change.schoolWeeks !== undefined) {
    roster.schoolWeeks[slot] = change.schoolWeeks;
  }
  if (change.qualification) {
    roster.qualifications[slot] = QUALIFICATIONS.indexOf(change.qualification);
  }
  roster.objects[slot] = undefined;
  roster.version++;
}

// Adds a week of school to the residents with the given IDs (read and written
// in the column, no Resident object is created).
export function addSchoolWeeks(roster: Roster, ids: Iterable<number>) {
  let changed = false;
  for (const id of ids) {
    const slot = findSlot(roster, id);
    roster.schoolWeeks[slot]++;
    roster.objects[slot] = undefined;
    changed = true;
  }
  if (changed) {
    roster.version++;
  }
}

// The roster as plain data: the living residents in their order, one column
// each as base64, the hobbies and qualifications by name (the numbers in the
// columns count the names of the lists). Free slots are not saved.
export type RosterSave = {
  seed: number;
  gameSeed: number;
  nextId: number;
  count: number;
  hobbyNames: string[];
  qualificationNames: string[]; // "" is no qualification yet
  ids: string;
  birthDates: string;
  arrivalAges: string;
  hobbies: string;
  parentsA: string;
  parentsB: string;
  schoolWeeks: string;
  qualifications: string;
};

function pack(column: Column, order: number[]): string {
  const packed = new (column.constructor as new (length: number) => Column)(
    order.length,
  );
  order.forEach((slot, i) => {
    packed[i] = column[slot];
  });
  return encodeColumn(packed);
}

export function exportRoster(roster: Roster): RosterSave {
  const { order } = roster;
  return {
    seed: roster.seed,
    gameSeed: roster.gameSeed,
    nextId: roster.nextId,
    count: order.length,
    hobbyNames: [...HOBBIES],
    qualificationNames: QUALIFICATIONS.map((name) => name ?? ""),
    ids: pack(roster.ids, order),
    birthDates: pack(roster.birthDates, order),
    arrivalAges: pack(roster.arrivalAges, order),
    hobbies: pack(roster.hobbies, order),
    parentsA: pack(roster.parentsA, order),
    parentsB: pack(roster.parentsB, order),
    schoolWeeks: pack(roster.schoolWeeks, order),
    qualifications: pack(roster.qualifications, order),
  };
}

// the number of every name in the list of the game, -1 for an unknown name
function renumber(
  saved: unknown,
  known: readonly (string | undefined)[],
  numbers: Uint8Array,
): Uint8Array {
  check(
    Array.isArray(saved) && saved.every((name) => typeof name === "string"),
    "names",
  );
  const map = saved.map((name: string) => known.indexOf(name || undefined));
  return numbers.map((value) => {
    check(value < map.length && map[value] >= 0, "hobby or qualification");
    return map[value];
  });
}

// the roster from its data; impossible data throws
export function restoreRoster(data: RosterSave): Roster {
  check(
    isInteger(data.seed) &&
      isInteger(data.gameSeed) &&
      isInteger(data.nextId) &&
      isInteger(data.count) &&
      data.count >= 0,
    "roster",
  );
  const { count } = data;
  const ids = decodeColumn(Int32Array, data.ids, count);
  check(
    ids.every(
      (id, i) => id > 0 && id < data.nextId && (i === 0 || id > ids[i - 1]),
    ),
    "resident IDs",
  );
  const hobbies = renumber(
    data.hobbyNames,
    HOBBIES,
    decodeColumn(Uint8Array, data.hobbies, count),
  );
  const qualifications = renumber(
    data.qualificationNames,
    QUALIFICATIONS,
    decodeColumn(Uint8Array, data.qualifications, count),
  );
  const roster = createRoster(data.gameSeed);
  const capacity = Math.max(START_CAPACITY, count);
  const fit = <T extends Column>(column: T): T => {
    const bigger = new (column.constructor as new (length: number) => T)(
      capacity,
    );
    bigger.set(column);
    return bigger;
  };
  roster.seed = data.seed;
  roster.nextId = data.nextId;
  roster.capacity = capacity;
  roster.order = Array.from({ length: count }, (_, i) => i);
  roster.ids = fit(ids);
  roster.birthDates = fit(decodeColumn(Float64Array, data.birthDates, count));
  roster.arrivalAges = fit(decodeColumn(Uint8Array, data.arrivalAges, count));
  roster.hobbies = fit(hobbies);
  roster.parentsA = fit(decodeColumn(Int32Array, data.parentsA, count));
  roster.parentsB = fit(decodeColumn(Int32Array, data.parentsB, count));
  roster.schoolWeeks = fit(decodeColumn(Uint16Array, data.schoolWeeks, count));
  roster.qualifications = fit(qualifications);
  roster.places = createPlaces(capacity);
  roster.objects = new Array<Resident | undefined>(capacity);
  return roster;
}

// Removes the residents with the given IDs; the others keep their IDs.
export function removeResidents(roster: Roster, ids: number[]) {
  const gone = new Set(ids);
  const left: number[] = [];
  const freed: number[] = [];
  for (const slot of roster.order) {
    (gone.has(roster.ids[slot]) ? freed : left).push(slot);
  }
  roster.order = left;
  freeSlots(roster, freed);
}

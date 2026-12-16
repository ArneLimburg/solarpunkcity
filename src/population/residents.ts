import { birthTime } from "../engine/calendar";
import type { BuildingType } from "../engine/gameDefinitions";

// Residents: one record per person (pure data, no React and no Babylon).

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
  name: string; // generated once
  age: number; // age in whole years when the resident arrived
  birthDate: number; // UTC time of the birth, generated once
  parentIds: number[]; // IDs of the parents, empty for newcomers; stay valid after a death
  schoolWeeks: number; // weeks with a school place
  qualification?: Qualification; // school qualification, set in the tick of the 18th birthday
};

export type Roster = {
  residents: Resident[]; // oldest first
  nextId: number;
  seed: number;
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
  return { residents: [], nextId: 1, seed };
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
  while (roster.residents.length < population) {
    addResident(roster, week, [], isUnlocked);
  }
  roster.residents.length = population;
  return [...roster.residents];
}

// Adds one resident with a new ID and colors and returns them: an adult
// newcomer, or a child of age 0 born in the given week if `parentIds` is given.
export function addResident(
  roster: Roster,
  week: number,
  parentIds: number[] = [],
  isUnlocked: (type: BuildingType) => boolean = () => false,
): Resident {
  const id = roster.nextId++;
  const clothing =
    CLOTHING_COLORS[Math.floor(random(roster) * CLOTHING_COLORS.length)];
  const skin = SKIN_TONES[Math.floor(random(roster) * SKIN_TONES.length)];
  const hobbyValue = random(roster);
  // name and age use their own numbers: the colors above do not depend on them
  const own = { seed: roster.seed ^ Math.imul(id, 0x9e3779b1) };
  const first = FIRST_NAMES[Math.floor(random(own) * FIRST_NAMES.length)];
  const last = LAST_NAMES[Math.floor(random(own) * LAST_NAMES.length)];
  const drawnAge = MIN_AGE + Math.floor(random(own) * (MAX_AGE - MIN_AGE + 1));
  const dayOffset = Math.floor(random(own) * 365);
  const isChild = parentIds.length > 0;
  const age = isChild ? 0 : drawnAge;
  const drawn = pickHobby(hobbyValue, isUnlocked, age);
  // the first resident always gardens, so every game has a gardener
  const hobby: Hobby = id === 1 ? "Gardening" : drawn;
  const resident: Resident = {
    id,
    clothing,
    skin,
    hobby,
    name: `${first} ${last}`,
    age,
    birthDate: birthTime(week, age, isChild ? 0 : dayOffset),
    parentIds: [...parentIds],
    schoolWeeks: 0,
  };
  roster.residents.push(resident);
  return resident;
}

// Removes the residents with the given IDs; the others keep their IDs.
export function removeResidents(roster: Roster, ids: number[]) {
  const gone = new Set(ids);
  roster.residents = roster.residents.filter(({ id }) => !gone.has(id));
}

import { afterEach, expect, test } from "vitest";
import {
  getPlacedBuilding,
  getPlacedFootprint,
  placeBuilding,
  setBuilding,
  type HexCoordinates,
} from "../../../src/engine/board";
import { BuildingDefinition } from "../../../src/engine/gameDefinitions";
import { hexToPixel } from "../../../src/engine/hexGeometry";
import { getHighRiseVisitorSpots } from "../../../src/view/3d/highRise";
import {
  FACILITY_VISIT_SPOTS,
  VISIT_SPOTS,
  assignVisits,
  getVisitChance,
  getVisitDraw,
  getVisitSites,
  getVisitSpots,
  type Visit,
  type VisitResident,
  type VisitSite,
} from "../../../src/view/walking/visits";

const site = (q: number, r: number): VisitSite => ({
  key: `${q},${r}`,
  type: "CommunityGarden",
  center: { q, r },
  tiles: [{ q, r }],
});
const near = site(2, 0);
const far = site(-6, 3);

const resident = (
  id: number,
  overrides: Partial<VisitResident> = {},
): VisitResident => ({ id, hasTask: false, ready: true, ...overrides });

const none = new Map<number, Visit>();
const assign = (...pairs: [number, VisitSite][]) =>
  new Map<number, HexCoordinates & { facility?: VisitSite["type"] }>(
    pairs.map(([id, { center, facility, type }]) => [
      id,
      facility ? { ...center, facility: type } : center,
    ]),
  );

test("only the assigned, idle, ready residents get a spot", () => {
  const visits = assignVisits(
    none,
    [
      resident(1),
      resident(2), // no assignment
      resident(3, { hasTask: true }),
      resident(4, { ready: false }), // cooldown
    ],
    [near],
    assign([1, near], [3, near], [4, near]),
  );
  expect([...visits]).toEqual([[1, { site: "2,0", spot: 0 }]]);
});

test("a resident assigned to a farther site never gets a spot at a nearer one", () => {
  const visits = assignVisits(
    none,
    [resident(1)],
    [near, far],
    assign([1, far]),
  );
  expect(visits.get(1)).toEqual({ site: "-6,3", spot: 0 });
  // an assignment to a site without a visit (a playground) gives no spot
  const elsewhere = assignVisits(
    none,
    [resident(1)],
    [near],
    new Map([[1, { q: 5, r: 5 }]]),
  );
  expect(elsewhere.size).toBe(0);
});

test("with three assigned idle residents and two spots the lowest IDs get them", () => {
  const visits = assignVisits(
    none,
    [resident(3), resident(1), resident(2)],
    [near],
    assign([1, near], [2, near], [3, near]),
  );
  expect([...visits]).toEqual([
    [1, { site: "2,0", spot: 0 }],
    [2, { site: "2,0", spot: 1 }],
  ]);
});

test("a visit stays while the assignment stays, even during the cooldown", () => {
  const residents = [resident(1), resident(2), resident(3)];
  const assignments = assign([1, near], [2, far], [3, near]);
  const first = assignVisits(none, residents, [near, far], assignments);
  const second = assignVisits(first, residents, [far, near], assignments);
  expect(second).toEqual(first);
  const third = assignVisits(
    first,
    [resident(1, { ready: false }), resident(2), resident(3)],
    [near, far],
    assignments,
  );
  expect(third).toEqual(first);
});

test("a visit ends when the assignment moves or disappears", () => {
  const residents = [resident(1), resident(2)];
  const first = assignVisits(
    none,
    residents,
    [near, far],
    assign([1, near], [2, near]),
  );
  const moved = assignVisits(
    first,
    residents,
    [near, far],
    assign([1, far], [2, near]),
  );
  expect(moved.get(1)).toEqual({ site: "-6,3", spot: 0 });
  expect(moved.get(2)).toEqual(first.get(2));
  const gone = assignVisits(first, residents, [near, far], assign([2, near]));
  expect(gone.has(1)).toBe(false);
  expect(gone.get(2)).toEqual(first.get(2));
});

test("a task, leaving the population and demolition free the spot", () => {
  const assignments = assign([1, near], [2, near], [3, near]);
  const first = assignVisits(
    none,
    [resident(1), resident(2), resident(3)],
    [near],
    assignments,
  );
  expect(first.size).toBe(2);

  const task = assignVisits(
    first,
    [resident(1, { hasTask: true }), resident(2), resident(3)],
    [near],
    assignments,
  );
  expect([...task]).toEqual([
    [2, { site: "2,0", spot: 1 }],
    [3, { site: "2,0", spot: 0 }],
  ]);

  const left = assignVisits(
    first,
    [resident(2), resident(3)],
    [near],
    assignments,
  );
  expect(left.get(2)).toEqual({ site: "2,0", spot: 1 });
  expect(left.get(3)).toEqual({ site: "2,0", spot: 0 });
  expect(left.has(1)).toBe(false);

  const demolished = assignVisits(
    first,
    [resident(1), resident(2), resident(3)],
    [],
    assignments,
  );
  expect(demolished.size).toBe(0);
});

test("a spot that two visits claim goes to the first", () => {
  const same = new Map<number, Visit>([
    [1, { site: "2,0", spot: 1 }],
    [2, { site: "2,0", spot: 1 }],
  ]);
  const visits = assignVisits(
    same,
    [resident(1), resident(2)],
    [near],
    assign([1, near], [2, near]),
  );
  expect(visits.get(1)).toEqual({ site: "2,0", spot: 1 });
  expect(visits.get(2)).toEqual({ site: "2,0", spot: 0 });
});

test("the community garden has two spots with a heading each", () => {
  const { spots, headings } = VISIT_SPOTS.CommunityGarden!;
  expect(spots).toHaveLength(2);
  expect(headings).toHaveLength(2);
});

const FINISHED = { q: -9, r: 5 };
const SITE = { q: -9, r: 7 };

afterEach(() => {
  setBuilding(FINISHED, BuildingDefinition.Forest);
  setBuilding(SITE, BuildingDefinition.Forest);
});

test("only finished buildings with spots are visited, construction sites are not", () => {
  placeBuilding(FINISHED, BuildingDefinition.CommunityGarden);
  placeBuilding(SITE, BuildingDefinition.CommunityGarden, 12);
  placeBuilding({ q: -9, r: 9 }, BuildingDefinition.WoodStorage);
  expect(getVisitSites()).toEqual([
    {
      key: "-9,5",
      type: "CommunityGarden",
      center: FINISHED,
      tiles: [FINISHED],
    },
  ]);
  setBuilding({ q: -9, r: 9 }, BuildingDefinition.Forest);
});

test("a finished arcade, club or music school in a house is visited at the front of the house", () => {
  for (const facility of ["RetroArcade", "Club", "MusicSchool"] as const) {
    placeBuilding(FINISHED, BuildingDefinition.AppartmentBuilding);
    const house = getPlacedBuilding(FINISHED)!;
    house.facilities = [
      {
        building: BuildingDefinition[facility],
        center: FINISHED,
        sequence: 1,
        facilityOf: house,
      },
    ];
    const sites = getVisitSites();
    expect(sites).toEqual([
      {
        key: `-9,5:${facility}`,
        type: facility,
        center: FINISHED,
        tiles: [FINISHED],
        facility: true,
        host: "AppartmentBuilding",
      },
    ]);
    const { spots, headings } = getVisitSpots(facility, 0, true);
    expect(spots).toBe(FACILITY_VISIT_SPOTS[facility]!.spots);
    expect(spots).not.toBe(VISIT_SPOTS[facility]!.spots);
    expect(headings).toHaveLength(spots.length);
    const guests = Array.from({ length: 3 }, (_, index) => resident(index + 1));
    const visits = assignVisits(
      none,
      guests,
      sites,
      assign(...guests.map(({ id }): [number, VisitSite] => [id, sites[0]])),
    );
    expect([...visits.values()].map(({ spot }) => spot)).toEqual([0, 1, 2]);
    setBuilding(FINISHED, BuildingDefinition.Forest);
  }
});

test("the facilities of a high-rise are visited each on its own wing", () => {
  placeBuilding(FINISHED, BuildingDefinition.HighRise);
  const house = getPlacedBuilding(FINISHED)!;
  const types = ["Club", "Cinema", "MusicSchool"] as const;
  // the wings are the tiles of the facilities, not fixed by their types
  const wings = [3, 0, 5];
  house.facilities = types.map((type, index) => ({
    building: BuildingDefinition[type],
    center: FINISHED,
    sequence: index,
    facilityOf: house,
    tile: wings[index],
  }));
  const sites = getVisitSites();
  expect(sites.map(({ key }) => key)).toEqual(
    types.map((type) => `-9,5:${type}`),
  );
  expect(sites.every(({ host }) => host === "HighRise")).toBe(true);
  // one tile of the high-rise each, all different
  const footprint = getPlacedFootprint(house).map(({ q, r }) => `${q},${r}`);
  const tiles = sites.map(({ tiles: [tile] }) => `${tile.q},${tile.r}`);
  expect(new Set(tiles).size).toBe(3);
  tiles.forEach((tile) => expect(footprint).toContain(tile));
  // the spots differ per wing
  const spots = sites.map(({ spotSet }) => spotSet!.spots[0]);
  wings.forEach((tile, index) =>
    expect(sites[index].spotSet!.spots).toEqual(
      getHighRiseVisitorSpots(tile).spots,
    ),
  );
  expect(new Set(spots.map(({ x, z }) => `${x},${z}`)).size).toBe(3);
  // a resident sent to the cinema stands at the cinema, not at the club
  const [viewer] = [resident(1)];
  const visits = assignVisits(
    none,
    [viewer],
    sites,
    new Map([[1, { ...FINISHED, facility: "Cinema" as const }]]),
  );
  expect(visits.get(1)).toEqual({ site: "-9,5:Cinema", spot: 0 });
  for (const tile of getPlacedFootprint(house)) {
    setBuilding(tile, BuildingDefinition.Forest);
  }
});

test.each(["down", "up"] as const)(
  "the facilities of a residential tower are visited in front of their wing (%s)",
  (orientation) => {
    placeBuilding(
      FINISHED,
      BuildingDefinition.ResidentialTower,
      0,
      0,
      1,
      orientation,
    );
    const tower = getPlacedBuilding(FINISHED)!;
    const types = ["Club", "Cinema", "MusicSchool"] as const;
    tower.facilities = types.map((type, index) => ({
      building: BuildingDefinition[type],
      center: FINISHED,
      sequence: index,
      facilityOf: tower,
      tile: index,
    }));
    const sites = getVisitSites();
    expect(sites.map(({ key }) => key)).toEqual(
      types.map((type) => `-9,5:${type}`),
    );
    const footprint = getPlacedFootprint(tower);
    const wingTiles = sites.map(({ tiles: [tile] }) => tile);
    expect(new Set(wingTiles.map(({ q, r }) => `${q},${r}`)).size).toBe(3);
    const middle = hexToPixel(FINISHED.q, FINISHED.r);
    sites.forEach(({ spotSet, tiles: [tile] }) => {
      expect(footprint).toContainEqual(tile);
      expect(spotSet!.spots).toHaveLength(5);
      const own = hexToPixel(tile.q, tile.r);
      for (const { x, z } of spotSet!.spots) {
        const dx = Math.abs(middle.x + x - own.x);
        const dz = Math.abs(middle.z + z - own.z);
        expect(dx).toBeLessThanOrEqual(Math.sqrt(3) / 2 + 1e-9);
        expect(dx / Math.sqrt(3) + dz).toBeLessThanOrEqual(1 + 1e-9);
      }
    });
    const first = sites.map(({ spotSet }) => spotSet!.spots[0]);
    expect(new Set(first.map(({ x, z }) => `${x},${z}`)).size).toBe(3);
    // a resident sent to the cinema stands at the cinema
    const visits = assignVisits(
      none,
      [resident(1)],
      sites,
      new Map([[1, { ...FINISHED, facility: "Cinema" as const }]]),
    );
    expect(visits.get(1)).toEqual({ site: "-9,5:Cinema", spot: 0 });
    for (const tile of footprint) {
      setBuilding(tile, BuildingDefinition.Forest);
    }
  },
);

test("a supermarket or bike workshop in a house has no visitor spots", () => {
  for (const facility of ["Supermarket", "BikeWorkshop"] as const) {
    placeBuilding(FINISHED, BuildingDefinition.AppartmentBuilding);
    const house = getPlacedBuilding(FINISHED)!;
    house.facilities = [
      {
        building: BuildingDefinition[facility],
        center: FINISHED,
        sequence: 1,
        facilityOf: house,
      },
    ];
    expect(getVisitSites()).toEqual([]);
    setBuilding(FINISHED, BuildingDefinition.Forest);
  }
});

const playground = (q: number, r: number): VisitSite => ({
  ...site(q, r),
  type: "Playground",
});

test("the playground has four spots with a heading each", () => {
  const { spots, headings } = VISIT_SPOTS.Playground!;
  expect(spots).toHaveLength(4);
  expect(headings).toHaveLength(4);
});

test("a playground takes four children, the fifth gets no spot", () => {
  const swings = playground(2, 0);
  const children = [1, 2, 3, 4, 5].map((id) => resident(id));
  const visits = assignVisits(
    none,
    children,
    [swings],
    assign(...children.map(({ id }): [number, VisitSite] => [id, swings])),
  );
  expect([...visits.values()].map(({ spot }) => spot)).toEqual([0, 1, 2, 3]);
  expect(visits.has(5)).toBe(false);
});

test("a spot of a playground is freed when the child goes to school or the playground is removed", () => {
  const swings = playground(2, 0);
  const both = assign([1, swings], [2, swings]);
  const first = assignVisits(none, [resident(1), resident(2)], [swings], both);
  expect(first.size).toBe(2);
  // child 1 goes to school: only its spot is released
  const school = assignVisits(
    first,
    [resident(1, { hasTask: true }), resident(2)],
    [swings],
    both,
  );
  expect([...school]).toEqual([[2, { site: "2,0", spot: 1 }]]);
  // the playground is removed: no visit is left
  expect(assignVisits(first, [resident(1), resident(2)], [], both).size).toBe(
    0,
  );
});

const arcade = (q: number, r: number): VisitSite => ({
  ...site(q, r),
  type: "RetroArcade",
});

test("the arcade has four spots with a heading each and takes at most four visitors", () => {
  const { spots, headings } = VISIT_SPOTS.RetroArcade!;
  expect(spots).toHaveLength(4);
  expect(headings).toHaveLength(4);
  const hall = arcade(2, 0);
  const players = [1, 2, 3, 4, 5].map((id) => resident(id));
  const visits = assignVisits(
    none,
    players,
    [hall],
    assign(...players.map(({ id }): [number, VisitSite] => [id, hall])),
  );
  expect([...visits.values()].map(({ spot }) => spot)).toEqual([0, 1, 2, 3]);
  expect(visits.has(5)).toBe(false);
});

test("an interrupted arcade visit frees its spot", () => {
  const hall = arcade(2, 0);
  const both = assign([1, hall], [2, hall]);
  const first = assignVisits(none, [resident(1), resident(2)], [hall], both);
  const task = assignVisits(
    first,
    [resident(1, { hasTask: true }), resident(2)],
    [hall],
    both,
  );
  expect([...task]).toEqual([[2, { site: "2,0", spot: 1 }]]);
});

test("the sports field has eight spots with a heading each, takes at most eight visitors and frees a spot once", () => {
  const { spots, headings } = VISIT_SPOTS.SportsField!;
  expect(spots).toHaveLength(8);
  expect(headings).toHaveLength(8);
  const field: VisitSite = { ...site(2, 0), type: "SportsField" };
  const players = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((id) => resident(id));
  const everyone = assign(
    ...players.map(({ id }): [number, VisitSite] => [id, field]),
  );
  const visits = assignVisits(none, players, [field], everyone);
  expect([...visits.values()].map(({ spot }) => spot)).toEqual([
    0, 1, 2, 3, 4, 5, 6, 7,
  ]);
  expect(visits.has(9)).toBe(false);
  // player 3 is no longer assigned: the spot goes to the waiting player 9
  // once, nobody else moves
  const without = new Map(everyone);
  without.delete(3);
  const next = assignVisits(visits, players, [field], without);
  expect(next.has(3)).toBe(false);
  expect(next.get(9)).toEqual({ site: "2,0", spot: 2 });
  expect([...next.values()].filter(({ spot }) => spot === 2)).toHaveLength(1);
  expect(next.size).toBe(8);
});

test("the music school has four spots that face the building", () => {
  const { spots, headings } = VISIT_SPOTS.MusicSchool!;
  expect(spots).toHaveLength(4);
  expect(headings).toEqual([Math.PI, Math.PI, Math.PI, Math.PI]);
});

test("the theater has six spots, takes at most six visitors and frees a spot once", () => {
  const { spots, headings } = VISIT_SPOTS.Theater!;
  expect(spots).toHaveLength(6);
  expect(headings).toHaveLength(6);
  const theater: VisitSite = { ...site(2, 0), type: "Theater" };
  const guests = [1, 2, 3, 4, 5, 6, 7].map((id) => resident(id));
  const everyone = assign(
    ...guests.map(({ id }): [number, VisitSite] => [id, theater]),
  );
  const visits = assignVisits(none, guests, [theater], everyone);
  expect([...visits.values()].map(({ spot }) => spot)).toEqual([
    0, 1, 2, 3, 4, 5,
  ]);
  expect(visits.has(7)).toBe(false);
  // guest 2 is no longer assigned: the spot goes to the waiting guest 7 once
  const without = new Map(everyone);
  without.delete(2);
  const next = assignVisits(visits, guests, [theater], without);
  expect(next.has(2)).toBe(false);
  expect(next.get(7)).toEqual({ site: "2,0", spot: 1 });
  expect([...next.values()].filter(({ spot }) => spot === 1)).toHaveLength(1);
  expect(next.size).toBe(6);
});

test.each([
  ["OpenAirStage", 10],
  ["ConcertHall", 6],
  ["Club", 6],
  ["Stadium", 20],
] as const)(
  "the %s has %i spots, takes at most that many visitors and frees a spot once",
  (type, count) => {
    const { spots, headings } = VISIT_SPOTS[type]!;
    expect(spots).toHaveLength(count);
    expect(headings).toHaveLength(count);
    const venue: VisitSite = { ...site(2, 0), type };
    const guests = Array.from({ length: count + 1 }, (_, i) => resident(i + 1));
    const everyone = assign(
      ...guests.map(({ id }): [number, VisitSite] => [id, venue]),
    );
    // week 4: a concert, the audience stands on the field
    const visits = assignVisits(none, guests, [venue], everyone, 4);
    expect([...visits.values()].map(({ spot }) => spot)).toEqual(
      Array.from({ length: count }, (_, i) => i),
    );
    expect(visits.has(count + 1)).toBe(false);
    // guest 2 is no longer assigned: the spot goes to the waiting guest once
    const without = new Map(everyone);
    without.delete(2);
    const next = assignVisits(visits, guests, [venue], without, 4);
    expect(next.has(2)).toBe(false);
    expect(next.get(count + 1)).toEqual({ site: "2,0", spot: 1 });
    expect([...next.values()].filter(({ spot }) => spot === 1)).toHaveLength(1);
    expect(next.size).toBe(count);
  },
);

test("stadium visitors get stand spots in a match week and field spots in a concert week", () => {
  const stadium: VisitSite = { ...site(2, 0), type: "Stadium" };
  const guests = Array.from({ length: 41 }, (_, i) => resident(i + 1));
  const everyone = assign(
    ...guests.map(({ id }): [number, VisitSite] => [id, stadium]),
  );
  const match = assignVisits(none, guests, [stadium], everyone, 0);
  expect(match.size).toBe(40);
  expect([...match.values()].every(({ stands }) => stands)).toBe(true);
  expect(getVisitSpots("Stadium", 0).spots).toHaveLength(40);
  expect(getVisitSpots("Stadium", 0).elevations).toHaveLength(40);
  const concert = assignVisits(none, guests, [stadium], everyone, 4);
  expect(concert.size).toBe(20);
  expect([...concert.values()].some(({ stands }) => stands)).toBe(false);
  expect(getVisitSpots("Stadium", 4)).toBe(VISIT_SPOTS.Stadium);
  // at the change of the event the visits of the old block end and the
  // visitors get spots of the new one
  const next = assignVisits(match, guests, [stadium], everyone, 4);
  expect(next.size).toBe(20);
  expect([...next.values()].some(({ stands }) => stands)).toBe(false);
  const back = assignVisits(concert, guests, [stadium], everyone, 8);
  expect(back.size).toBe(40);
  expect([...back.values()].every(({ stands }) => stands)).toBe(true);
});

test("the cinema has six spots, takes at most six visitors and frees a spot once", () => {
  const { spots, headings } = VISIT_SPOTS.Cinema!;
  expect(spots).toHaveLength(6);
  expect(headings).toHaveLength(6);
  const cinema: VisitSite = { ...site(2, 0), type: "Cinema" };
  const guests = [1, 2, 3, 4, 5, 6, 7].map((id) => resident(id));
  const everyone = assign(
    ...guests.map(({ id }): [number, VisitSite] => [id, cinema]),
  );
  const visits = assignVisits(none, guests, [cinema], everyone);
  expect([...visits.values()].map(({ spot }) => spot)).toEqual([
    0, 1, 2, 3, 4, 5,
  ]);
  expect(visits.has(7)).toBe(false);
  const without = new Map(everyone);
  without.delete(2);
  const next = assignVisits(visits, guests, [cinema], without);
  expect(next.has(2)).toBe(false);
  expect(next.get(7)).toEqual({ site: "2,0", spot: 1 });
  expect([...next.values()].filter(({ spot }) => spot === 1)).toHaveLength(1);
  expect(next.size).toBe(6);
});

test("the arcade visit chance depends on the age band", () => {
  const chance = (age: number) => getVisitChance("RetroArcade", age);
  expect([12, 13, 24, 25, 39, 40, 64, 65, 90].map(chance)).toEqual([
    0, 0.25, 0.25, 0.12, 0.12, 0.05, 0.05, 0.01, 0.01,
  ]);
  expect(getVisitChance("Playground", 8)).toBe(1);
  expect(getVisitChance("CommunityGarden", 80)).toBe(1);
});

test("the visit draw is reproducible and in [0, 1)", () => {
  expect(getVisitDraw(3, 7)).toBe(getVisitDraw(3, 7));
  expect(getVisitDraw(3, 7)).not.toBe(getVisitDraw(3, 8));
  expect(getVisitDraw(3, 7)).not.toBe(getVisitDraw(4, 7));
  const draw = getVisitDraw(1, 1);
  expect(draw).toBeGreaterThanOrEqual(0);
  expect(draw).toBeLessThan(1);
});

import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  BuildMenuCategories,
  BuildingCategories,
  BuildingDefinition,
  BuildingTypes,
  buildingKey,
  categoryKey,
  isInBuildMenu,
  type BuildingType,
} from "../../src/engine/gameDefinitions";
import de from "../../src/view/ui/locales/de.json";
import en from "../../src/view/ui/locales/en.json";
import { emptyResources } from "../../src/engine/resources";

test("steel costs of the stadium, pumped storage and hydrogen power plant", () => {
  expect(BuildingDefinition.Stadium.cost).toEqual({
    ...emptyResources,
    planks: 60,
    concrete: 200,
    steel: 40,
    labor: 200,
  });
  expect(BuildingDefinition.PumpedStorage.cost).toEqual({
    ...emptyResources,
    planks: 100,
    concrete: 400,
    steel: 40,
    labor: 2000,
  });
  expect(BuildingDefinition.HydrogenPowerPlant.cost).toEqual({
    ...emptyResources,
    planks: 40,
    steel: 15,
    labor: 300,
  });
});

test("no building needed to make the first steel costs steel", () => {
  for (const type of [
    "Sawmill",
    "Mine",
    "Well",
    "Waterworks",
    "Electrolyzer",
    "Steelworks",
    "HydroPowerPlant",
    "WindTurbine",
    "SolarField",
  ] as const) {
    expect(BuildingDefinition[type].cost.steel).toBe(0);
  }
});

test("no building needed to make the first concrete costs concrete", () => {
  for (const type of [
    "Woodcutter",
    "WindTurbine",
    "SolarField",
    "Sawmill",
    "Quarry",
    "Well",
    "ConcretePlant",
  ] as const) {
    expect(BuildingDefinition[type].cost.concrete, type).toBe(0);
  }
});

test("construction work and maximum builders of every building", () => {
  const work = (name: keyof typeof BuildingDefinition) => [
    BuildingDefinition[name].cost.labor,
    BuildingDefinition[name].maxBuilders,
  ];
  expect(work("OrganicHomestead")).toEqual([32, 2]);
  expect(work("AppartmentBuilding")).toEqual([240, 6]);
  expect(work("Farm")).toEqual([156, 6]);
  expect(work("AgroIndustrial")).toEqual([520, 10]);
  expect(work("Supermarket")).toEqual([39, 3]);
  expect(work("HydroPowerPlant")).toEqual([120, 4]);
  expect(work("WoodenHouse")).toEqual([100, 4]);
  expect(work("Forest")).toEqual([0, 0]);
  expect(work("WoodStorage")).toEqual([0, 0]);
  expect(work("Sawmill")).toEqual([52, 3]);
  expect(work("WindTurbine")).toEqual([80, 2]);
  expect(work("SolarField")).toEqual([64, 2]);
  expect(work("CommunityGarden")).toEqual([12, 2]);
  expect(work("Playground")).toEqual([4, 2]);
  expect(work("RetroArcade")).toEqual([8, 2]);
  expect(work("Cinema")).toEqual([24, 2]);
  expect(work("OpenAirStage")).toEqual([40, 4]);
  expect(work("ConcertHall")).toEqual([40, 2]);
  expect(work("Club")).toEqual([24, 2]);
  expect(work("Stadium")).toEqual([200, 10]);
  expect(work("SportsField")).toEqual([24, 4]);
  expect(work("Theater")).toEqual([32, 2]);
  expect(work("MusicSchool")).toEqual([24, 2]);
});

test("every leisure building is in exactly one of Culture and Sports & nature", () => {
  const inCategory = (category: string) =>
    Object.entries(BuildingTypes)
      .filter(([, type]) => type.category === category)
      .map(([name]) => name);
  expect(inCategory("CULTURE")).toEqual([
    "RetroArcade",
    "Cinema",
    "OpenAirStage",
    "ConcertHall",
    "Club",
    "Theater",
    "MusicSchool",
  ]);
  expect(inCategory("SPORTS")).toEqual([
    "CommunityGarden",
    "Playground",
    "Stadium",
    "SportsField",
  ]);
});

test("the music school is offered under Culture", () => {
  expect(BuildingTypes.MusicSchool).toMatchObject({
    category: "CULTURE",
    icon: "leisure/music-school.svg",
  });
  expect(BuildingTypes.MusicSchool).not.toHaveProperty("hidden");
  expect(BuildingDefinition.MusicSchool).toMatchObject({
    size: 1,
    cost: { planks: 12, labor: 24 },
    consumes: { labor: 2, energy: 0 },
    recycling: { wood: 6 },
  });
});

test("the theater is offered under Culture", () => {
  expect(BuildingTypes.Theater).toMatchObject({
    category: "CULTURE",
    icon: "leisure/theater.svg",
  });
  expect(BuildingTypes.Theater).not.toHaveProperty("hidden");
});

test("the cinema is offered under Culture", () => {
  expect(BuildingTypes.Cinema).toMatchObject({
    category: "CULTURE",
    icon: "leisure/cinema.svg",
  });
  expect(BuildingTypes.Cinema).not.toHaveProperty("hidden");
});

test("the open-air stage and the concert hall are offered under Culture", () => {
  expect(BuildingTypes.OpenAirStage).toMatchObject({
    category: "CULTURE",
    icon: "leisure/open-air-stage.svg",
  });
  expect(BuildingTypes.OpenAirStage).not.toHaveProperty("hidden");
  expect(BuildingTypes.ConcertHall).toMatchObject({
    category: "CULTURE",
    icon: "leisure/concert-hall.svg",
  });
  expect(BuildingTypes.ConcertHall).not.toHaveProperty("hidden");
});

test("the club is offered under Culture", () => {
  expect(BuildingTypes.Club).toMatchObject({
    category: "CULTURE",
    icon: "leisure/club.svg",
  });
  expect(BuildingTypes.Club).not.toHaveProperty("hidden");
});

test("the stadium is offered under Sports & nature", () => {
  expect(BuildingTypes.Stadium).toMatchObject({
    category: "SPORTS",
    icon: "leisure/stadium.svg",
  });
  expect(BuildingTypes.Stadium).not.toHaveProperty("hidden");
});

test("the stadium consumes 22 labor, one worker per player", () => {
  expect(BuildingDefinition.Stadium.consumes.labor).toBe(22);
});

test("the sports field is a leisure building on seven tiles", () => {
  expect(BuildingTypes.SportsField).toMatchObject({
    category: "SPORTS",
    icon: "leisure/sports-field.svg",
  });
  expect(BuildingTypes.SportsField).not.toHaveProperty("hidden");
  expect(BuildingDefinition.SportsField).toMatchObject({
    size: 7,
    resident: 0,
    ecology: 0.3,
    cost: { ...emptyResources, wood: 12, labor: 24 },
    maxBuilders: 4,
    produces: emptyResources,
    consumes: emptyResources,
  });
});

test("construction takes realistic weeks at full staffing", () => {
  const weeks: Partial<Record<BuildingType, number>> = {
    OrganicHomestead: 16,
    Farm: 26,
    AgroIndustrial: 52,
    VerticalFarm: 75,
    Supermarket: 13,
    Sawmill: 18,
    Well: 20,
    Waterworks: 50,
    Electrolyzer: 50,
    Steelworks: 100,
    HydrogenStorage: 50,
    HydroPowerPlant: 30,
    AppartmentBuilding: 40,
    WindTurbine: 40,
    LargeWindTurbine: 50,
    OffshoreWindTurbine: 40,
    SolarField: 32,
    WoodenHouse: 25,
    HighRise: 75,
    Skyscraper: 60,
    ResidentialTower: 60,
    CommunityGarden: 6,
    Playground: 2,
    RetroArcade: 4,
    Cinema: 12,
    OpenAirStage: 10,
    ConcertHall: 20,
    Club: 12,
    Stadium: 20,
    SportsField: 6,
    Theater: 16,
    MusicSchool: 12,
    Woodcutter: 8,
    Mine: 50,
    Quarry: 50,
    ConcretePlant: 50,
    RecyclingYard: 50,
    BatteryStorage: 50,
    PumpedStorage: 100,
    GeothermalPowerPlant: 100,
    HydrogenPowerPlant: 50,
    School: 24,
    LargeSchool: 20,
    Daycare: 24,
    CareCenter: 24,
    BikeWorkshop: 6,
    CargoBikeDepot: 12,
    Bridge: 8,
    Track: 4,
    RailBridge: 12,
    Pylon: 4,
  };
  for (const [type, expected] of Object.entries(weeks)) {
    const { cost, maxBuilders } = BuildingDefinition[type as BuildingType];
    expect(Math.ceil(cost.labor / maxBuilders)).toBe(expected);
  }
  for (const { cost, maxBuilders, type } of Object.values(BuildingDefinition)) {
    expect(cost.labor > 0, type).toBe(type in weeks);
    expect(maxBuilders > 0, type).toBe(type in weeks);
  }
});

test("the bike workshop is in the build menu under Mobility", () => {
  expect(BuildingTypes.BikeWorkshop).toMatchObject({ category: "MOBILITY" });
  expect(BuildingTypes.BikeWorkshop).not.toHaveProperty("hidden");
  expect(BuildingCategories.MOBILITY).toMatchObject({ buildable: true });
  expect(BuildingCategories.MOBILITY).not.toHaveProperty("hidden");
  expect(isInBuildMenu("BikeWorkshop")).toBe(true);
  expect(BuildingDefinition.BikeWorkshop).toEqual({
    type: "BikeWorkshop",
    size: 1,
    resident: 0,
    ecology: 0.2,
    cost: { ...emptyResources, planks: 6, labor: 12 },
    maxBuilders: 2,
    produces: emptyResources,
    consumes: { ...emptyResources, labor: 1 },
    recycling: { ...emptyResources, wood: 3 },
  });
});

test("the sawmill and its category", () => {
  const sawmill = BuildingDefinition.Sawmill;
  expect(BuildingCategories.MATERIALS).toMatchObject({
    buildable: true,
    icon: "production/production.svg",
  });
  expect(BuildingTypes.Sawmill).toEqual({
    category: "MATERIALS",
    icon: "production/sawmill.svg",
  });
  expect(sawmill).toMatchObject({
    size: 1,
    resident: 0,
    ecology: 0,
  });
  expect(sawmill.cost).toEqual({ ...emptyResources, wood: 15, labor: 52 });
  expect(sawmill.consumes).toEqual({
    ...emptyResources,
    wood: 4,
    labor: 2,
    energy: 2,
  });
  expect(BuildingDefinition.AgroIndustrial.consumes.energy).toBe(4);
  expect(sawmill.produces).toEqual({ ...emptyResources, planks: 2 });
  expect(sawmill.storage).toEqual({ ...emptyResources, planks: 20 });
  expect(sawmill.recycling).toEqual({ ...emptyResources, wood: 7 });
});

test("planks replace wood in the costs of the apartment and the agro-industrial farm", () => {
  expect(BuildingDefinition.AppartmentBuilding.cost.planks).toBe(6);
  expect(BuildingDefinition.AgroIndustrial.cost.planks).toBe(40);
  for (const { cost } of Object.values(BuildingDefinition)) {
    expect(cost.wood > 0 && cost.planks > 0).toBe(false);
  }
  expect(BuildingDefinition.AppartmentBuilding.cost.wood).toBe(0);
  expect(BuildingDefinition.AgroIndustrial.cost.wood).toBe(0);
});

test("the wood storage is a free storage building without recycling", () => {
  const storage = BuildingDefinition.WoodStorage;
  expect(BuildingTypes.WoodStorage.category).toBe("MATERIALS");
  expect(storage.storage?.wood).toBe(100);
  expect(Object.values(storage.cost).every((value) => value === 0)).toBe(true);
  expect(storage.size).toBe(1);
  expect(storage.recycling).toBeUndefined();
});

test("the river is a not buildable water tile that cannot be built over", () => {
  const river = BuildingDefinition.River;
  expect(BuildingCategories.WATER.buildable).toBe(false);
  expect(BuildingTypes.River).toEqual({
    category: "WATER",
    icon: "water/river.svg",
  });
  expect(river.size).toBe(1);
  expect(river.resident).toBe(0);
  expect(river.ecology).toBe(1);
  expect(river.recycling).toBeUndefined();
  for (const resources of [river.cost, river.produces, river.consumes]) {
    expect(Object.values(resources).every((value) => value === 0)).toBe(true);
  }
});

test("translation keys follow the category and the building type", () => {
  expect(categoryKey("SUPPLIES")).toBe("category.SUPPLIES");
  expect(buildingKey("Sawmill", "label")).toBe("building.Sawmill.label");
});

test("the build menu lists the buildable categories", () => {
  expect(BuildMenuCategories.map(({ name }) => name)).toEqual([
    "SUPPLIES",
    "RESIDENTIAL",
    "MATERIALS",
    "ENERGY",
    "CULTURE",
    "SPORTS",
    "EDUCATION",
    "MOBILITY",
  ]);
  expect(BuildingCategories.SPORTS.icon).toBe("leisure/sports-field.svg");
  expect(BuildingCategories.CULTURE.icon).toBe("leisure/theater.svg");
  expect(BuildingCategories.SUPPLIES.icon).toBe("farm/farm.svg");
  expect(BuildingCategories.MATERIALS.icon).toBe("production/production.svg");
  expect("STORAGE" in BuildingCategories).toBe(false);
});

test("the build menu sorts the buildings into supplies, materials and energy", () => {
  const inCategory = (category: string) =>
    (Object.keys(BuildingTypes) as BuildingType[]).filter(
      (type) => BuildingTypes[type].category === category,
    );
  expect(inCategory("SUPPLIES")).toEqual([
    "OrganicHomestead",
    "Farm",
    "AgroIndustrial",
    "VerticalFarm",
    "Supermarket",
    "Well",
    "Waterworks",
  ]);
  expect(inCategory("MATERIALS")).toEqual([
    "WoodStorage",
    "Sawmill",
    "Woodcutter",
    "Mine",
    "Quarry",
    "ConcretePlant",
    "RecyclingYard",
    "Steelworks",
  ]);
  expect(inCategory("ENERGY")).toEqual(
    expect.arrayContaining(["Electrolyzer", "HydrogenStorage"]),
  );
});

const languages = { en, de } as const;

test.each(Object.keys(languages) as (keyof typeof languages)[])(
  "every category and building type has its texts in %s",
  (language) => {
    const texts = languages[language];
    for (const category of Object.values(BuildingCategories)) {
      if (category.buildable) {
        expect(texts.category[category.name], category.name).toBeTruthy();
      }
    }
    for (const type of Object.keys(BuildingTypes) as BuildingType[]) {
      const { name, description } = texts.building[type];
      expect(name, type).toBeTruthy();
      expect(description, type).toBeTruthy();
      expect(texts.building[type].label, type).toBeTruthy();
    }
  },
);

test("the hydro power plant is a buildable energy building on the river", () => {
  const plant = BuildingDefinition.HydroPowerPlant;
  expect(BuildingCategories.ENERGY).toEqual({
    name: "ENERGY",
    buildable: true,
    icon: "energy/energy.svg",
  });
  expect(BuildingTypes.HydroPowerPlant).toEqual({
    category: "ENERGY",
    icon: "energy/hydro-power-plant.svg",
  });
  expect(plant).toMatchObject({
    type: "HydroPowerPlant",
    size: 1,
    resident: 0,
    ecology: -10,
    maxBuilders: 4,
  });
  expect(plant.cost).toEqual({
    ...emptyResources,
    planks: 20,
    concrete: 60,
    labor: 120,
  });
  expect(BuildingDefinition.WindTurbine.cost).toEqual({
    ...emptyResources,
    wood: 10,
    labor: 80,
  });
  expect(BuildingDefinition.SolarField.cost).toEqual({
    ...emptyResources,
    wood: 4,
    labor: 64,
  });
  expect(plant.produces).toEqual({ ...emptyResources, energy: 10 });
  expect(plant.consumes).toEqual(emptyResources);
  expect(plant.recycling).toBeUndefined();
  // only sawmills, quarries, concrete plants, agro-industrial farms, cinemas
  // and open-air stages use energy, all others cover it themselves
  for (const { type, produces, consumes } of Object.values(
    BuildingDefinition,
  )) {
    expect(consumes.energy).toBe(
      type === "Sawmill" ||
        type === "OpenAirStage" ||
        type === "Club" ||
        type === "Mine" ||
        type === "RecyclingYard"
        ? 2
        : type === "ConcretePlant"
          ? 7
          : type === "Stadium" || type === "AgroIndustrial"
            ? 4
            : type === "Cinema" || type === "Quarry"
              ? 1
              : type === "Waterworks"
                ? 0.1
                : type === "Electrolyzer"
                  ? 66
                  : type === "Steelworks"
                    ? 14
                    : type === "VerticalFarm"
                      ? 300
                      : 0,
    );
    expect(produces.energy).toBe(
      type === "HydroPowerPlant"
        ? 10
        : type === "WindTurbine"
          ? 4
          : type === "LargeWindTurbine"
            ? 50
            : type === "OffshoreWindTurbine"
              ? 950
              : type === "GeothermalPowerPlant"
                ? 150
                : type === "SolarField"
                  ? 2
                  : type === "HydrogenPowerPlant"
                    ? 50 // the limit per week in a deficit week
                    : 0,
    );
  }
});

test("the offshore wind turbine stands at sea and is in the build menu after the large one", () => {
  expect(BuildingTypes.OffshoreWindTurbine.category).toBe("ENERGY");
  expect(isInBuildMenu("OffshoreWindTurbine")).toBe(true);
  const energy = (Object.keys(BuildingTypes) as BuildingType[]).filter(
    (type) => BuildingTypes[type].category === "ENERGY" && isInBuildMenu(type),
  );
  expect(energy.indexOf("OffshoreWindTurbine")).toBe(
    energy.indexOf("LargeWindTurbine") + 1,
  );
  expect(BuildingDefinition.OffshoreWindTurbine).toEqual({
    type: "OffshoreWindTurbine",
    size: 1,
    resident: 0,
    ecology: 0,
    cost: { ...emptyResources, concrete: 400, steel: 400, labor: 4000 },
    maxBuilders: 100,
    produces: { ...emptyResources, energy: 950 },
    consumes: emptyResources,
    area: "sea",
  });
  // as much as 19 large turbines
  expect(BuildingDefinition.OffshoreWindTurbine.produces.energy).toBe(
    19 * BuildingDefinition.LargeWindTurbine.produces.energy,
  );
});

test("the energy menu lists the large wind turbine and the geothermal plant in order", () => {
  const energy = (Object.keys(BuildingTypes) as BuildingType[]).filter(
    (type) => BuildingTypes[type].category === "ENERGY" && isInBuildMenu(type),
  );
  expect(energy.indexOf("LargeWindTurbine")).toBe(
    energy.indexOf("WindTurbine") + 1,
  );
  expect(energy.indexOf("GeothermalPowerPlant")).toBe(
    energy.indexOf("SolarField") + 1,
  );
});

test("the large wind turbine has the figures of the ticket and is in the menu", () => {
  expect(BuildingTypes.LargeWindTurbine.category).toBe("ENERGY");
  expect(isInBuildMenu("LargeWindTurbine")).toBe(true);
  expect(isInBuildMenu("GeothermalPowerPlant")).toBe(true);
  expect(BuildingDefinition.LargeWindTurbine).toEqual({
    type: "LargeWindTurbine",
    size: 1,
    resident: 0,
    ecology: -3,
    cost: { ...emptyResources, steel: 40, concrete: 100, labor: 500 },
    maxBuilders: 10,
    produces: { ...emptyResources, energy: 50 },
    consumes: emptyResources,
  });
});

test("the wind turbine is a small automated energy building", () => {
  expect(BuildingTypes.WindTurbine).toEqual({
    category: "ENERGY",
    icon: "energy/wind-turbine.svg",
  });
  expect(BuildingDefinition.WindTurbine).toEqual({
    type: "WindTurbine",
    size: 1,
    resident: 0,
    ecology: -1,
    cost: { ...emptyResources, wood: 10, labor: 80 },
    maxBuilders: 2,
    produces: { ...emptyResources, energy: 4 },
    consumes: emptyResources,
    recycling: { ...emptyResources, wood: 5 },
  });
});

test("the solar field is a small automated energy building", () => {
  expect(BuildingTypes.SolarField).toEqual({
    category: "ENERGY",
    icon: "energy/solar-field.svg",
  });
  expect(BuildingDefinition.SolarField).toEqual({
    type: "SolarField",
    size: 1,
    resident: 0,
    ecology: 0.5,
    cost: { ...emptyResources, wood: 4, labor: 64 },
    maxBuilders: 2,
    produces: { ...emptyResources, energy: 2 },
    consumes: emptyResources,
    recycling: { ...emptyResources, wood: 2 },
  });
});

const exists = (icon: string) => existsSync(join("public", icon));

test("every buildable category icon refers to an existing file", () => {
  for (const category of Object.values(BuildingCategories)) {
    if (category.buildable) {
      expect(exists(category.icon), category.icon).toBe(true);
    }
  }
});

test("every building type icon refers to an existing file", () => {
  for (const [type, { icon }] of Object.entries(BuildingTypes)) {
    // the icon of the hydro power plant follows in a later ticket
    if (type !== "HydroPowerPlant") {
      expect(exists(icon), icon).toBe(true);
    }
  }
});

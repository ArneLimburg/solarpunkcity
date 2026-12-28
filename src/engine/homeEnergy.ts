import type { Building } from "./gameDefinitions";

// electricity demand and rooftop supply of homes; all values are in
// milli-energy (integers), so small loads are not rounded away and sums are
// exact
export const APARTMENT_BASE_DEMAND = 40; // common areas, 0.040 energy
export const WOODEN_HOUSE_BASE_DEMAND = 20; // 0.020 energy
export const RESIDENT_DEMAND = 23; // per resident, 0.023 (about 1,200 kWh a year)
export const APARTMENT_ROOFTOP_SUPPLY = 50; // rooftop turbines, 0.050 × wind
export const WOODEN_HOUSE_SOLAR_SUPPLY = 150; // about 8 kWp, 0.150 × sun
export const WOODEN_HOUSE_WIND_SUPPLY = 20; // small turbine, 0.020 × wind

// what a home needs and gets in a weekly tick, in energy
export type HomeEnergyReport = {
  demand: number; // gross demand
  rooftop: number; // supplied by its own rooftop systems
  exported: number; // rooftop supply above its own demand, fed into the grid
  grid: number; // received from the grid
  unmet: number; // requested from the grid but not received
};

export type HomeEnergy = {
  gross: number; // demand
  rooftop: number; // rooftop supply used for the own demand
  exported: number; // rooftop supply above the demand
  request: number; // what the rooftop does not cover
};

export function milli(energy: number): number {
  return Math.round(energy * 1000);
}

export const HIGH_RISE_BASE_DEMAND = 4000; // common areas, lifts, ventilation
export const HIGH_RISE_SOLAR_SUPPLY = 1500; // rooftop solar, 1.5 × sun

export const RESIDENTIAL_TOWER_BASE_DEMAND = 1200; // common areas, lifts
export const RESIDENTIAL_TOWER_SOLAR_SUPPLY = 600; // rooftop solar, 0.6 × sun

type Weather = { sun: number; wind: number };

// base demand and rooftop supply per home type
const HOME_ENERGY: Partial<
  Record<
    Building["type"],
    { base: number; supply: (weather: Weather) => number }
  >
> = {
  AppartmentBuilding: {
    base: APARTMENT_BASE_DEMAND,
    supply: ({ wind }) => APARTMENT_ROOFTOP_SUPPLY * wind,
  },
  WoodenHouse: {
    base: WOODEN_HOUSE_BASE_DEMAND,
    supply: ({ sun, wind }) =>
      WOODEN_HOUSE_SOLAR_SUPPLY * sun + WOODEN_HOUSE_WIND_SUPPLY * wind,
  },
  HighRise: {
    base: HIGH_RISE_BASE_DEMAND,
    supply: ({ sun }) => HIGH_RISE_SOLAR_SUPPLY * sun,
  },
  Skyscraper: {
    base: HIGH_RISE_BASE_DEMAND,
    supply: ({ sun }) => HIGH_RISE_SOLAR_SUPPLY * sun,
  },
  ResidentialTower: {
    base: RESIDENTIAL_TOWER_BASE_DEMAND,
    supply: ({ sun }) => RESIDENTIAL_TOWER_SOLAR_SUPPLY * sun,
  },
};

export function isApartment(building: Building): boolean {
  return building.type === "AppartmentBuilding";
}

// homes whose electricity report the building panel shows
export function hasEnergyReport(building: Building): boolean {
  return (
    isApartment(building) ||
    building.type === "HighRise" ||
    building.type === "Skyscraper" ||
    building.type === "ResidentialTower"
  );
}

// buildings with their own electricity demand and rooftop systems
export function isHome(building: Building): boolean {
  return building.type in HOME_ENERGY;
}

// the energy balance of a home in milli-energy, by occupants and weather
export function getHomeEnergy(
  building: Building,
  occupants: number,
  weather: Weather,
): HomeEnergy {
  const { base, supply: getSupply } = HOME_ENERGY[building.type]!;
  const gross = base + occupants * RESIDENT_DEMAND;
  const supply = Math.round(getSupply(weather));
  const rooftop = Math.min(gross, supply);
  return {
    gross,
    rooftop,
    exported: supply - rooftop,
    request: gross - rooftop,
  };
}

export function toHomeEnergyReport(
  energy: HomeEnergy,
  powered: boolean,
): HomeEnergyReport {
  return {
    demand: energy.gross / 1000,
    rooftop: energy.rooftop / 1000,
    exported: energy.exported / 1000,
    grid: powered ? energy.request / 1000 : 0,
    unmet: powered ? 0 : energy.request / 1000,
  };
}

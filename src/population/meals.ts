import type { HexCoordinates } from "../engine/board";
import type { BuildingType } from "../engine/gameDefinitions";
import { getStepDistance } from "../engine/stepDistance";
import { getLeavers } from "./families";
import { getAccessDistance, type Shape } from "./reach";
import type { Roster } from "./residents";

// Who eats where (pure, no React and no Babylon, not connected to the weekly
// tick yet): decides from which building every home gets its food, how much
// each supermarket should have in stock and who finds nothing. The work grows
// with the number of homes, not with the number of residents.

// the building types that hold food for others; agro-industrial farms and
// vertical farms are never a source
const SOURCE_TYPES: BuildingType[] = [
  "SettlersCamp",
  "Farm",
  "OrganicHomestead",
  "Supermarket",
];
const PRODUCER_TYPES: BuildingType[] = ["Farm", "OrganicHomestead"];

// the food demand of the residents of a home that share a reach (8 or 16
// steps, plus the rail flag)
export type MealDemand = { reach: number; amount: number };

export type MealHome = Shape & {
  id: number;
  center: HexCoordinates;
  campId?: number; // the settlers' camp the residents live in
  demands: MealDemand[];
};

// a finished building with food in stock; the sources come in placement order
export type MealSource = Shape & {
  id: number;
  type: BuildingType;
  center: HexCoordinates;
  stock: number;
};

export type MealInput = {
  homes: MealHome[]; // oldest first
  sources: MealSource[]; // oldest first
  remainder: number; // food that belongs to no building
  homeless: number; // the food demand of the residents without a home
};

export type MealPlan = {
  taken: Map<number, number>; // food taken per source
  remainderTaken: number;
  supermarketDemand: Map<number, number>; // per supermarket, even if empty
  unfed: Map<number, number>; // per home with unfed demand
  homelessUnfed: number;
  total: number; // food taken in all
};

export function planMeals(input: MealInput): MealPlan {
  const { homes, remainder } = input;
  const sources = input.sources.filter(({ type }) =>
    SOURCE_TYPES.includes(type),
  );
  const position = new Map(sources.map((source, i) => [source.id, i]));
  const left = new Map(sources.map(({ id, stock }) => [id, stock]));
  const supermarkets = sources.filter(({ type }) => type === "Supermarket");
  const plan: MealPlan = {
    taken: new Map(),
    remainderTaken: 0,
    supermarketDemand: new Map(supermarkets.map(({ id }) => [id, 0])),
    unfed: new Map(),
    homelessUnfed: 0,
    total: 0,
  };
  let remainderLeft = remainder;

  const takeFrom = (id: number, need: number): number => {
    const amount = Math.min(need, left.get(id)!);
    if (amount > 0) {
      left.set(id, left.get(id)! - amount);
      plan.taken.set(id, (plan.taken.get(id) ?? 0) + amount);
      plan.total += amount;
    }
    return amount;
  };
  const takeRemainder = (need: number): number => {
    const amount = Math.min(need, remainderLeft);
    remainderLeft -= amount;
    plan.remainderTaken += amount;
    plan.total += amount;
    return amount;
  };
  // the sources of the list within the reach, nearest first, ties to the older
  const inReach = (
    home: MealHome,
    list: MealSource[],
    reach: number,
  ): MealSource[] =>
    list
      .map((source) => ({
        source,
        distance: getAccessDistance(home.center, source.center, source, reach),
      }))
      .filter(({ distance }) => distance <= reach)
      .sort(
        (a, b) =>
          a.distance - b.distance ||
          position.get(a.source.id)! - position.get(b.source.id)!,
      )
      .map(({ source }) => source);

  // distances without limit, only calculated when a home needs them
  const farDistances = new Map<number, Map<number, number>>();
  const farDistance = (home: MealHome, source: MealSource): number => {
    let perHome = farDistances.get(home.id);
    if (!perHome) {
      perHome = new Map();
      farDistances.set(home.id, perHome);
    }
    let distance = perHome.get(source.id);
    if (distance === undefined) {
      distance = getStepDistance(home.center, source.center, source, Infinity);
      perHome.set(source.id, distance);
    }
    return distance;
  };
  const byFarDistance = (home: MealHome, list: MealSource[]): MealSource[] =>
    list
      .map((source) => ({ source, distance: farDistance(home, source) }))
      .filter(({ distance }) => distance < Infinity)
      .sort(
        (a, b) =>
          a.distance - b.distance ||
          position.get(a.source.id)! - position.get(b.source.id)!,
      )
      .map(({ source }) => source);

  // steps 1 and 2 for all homes; what is still needed goes on to step 3
  const open = new Map<number, number>(); // per home
  const producerSources = sources.filter(({ type }) =>
    PRODUCER_TYPES.includes(type),
  );
  for (const home of homes) {
    let unmet = 0;
    const camp = sources.find(
      ({ id, type }) => id === home.campId && type === "SettlersCamp",
    );
    for (const { reach, amount } of home.demands) {
      let need = amount;
      if (camp) {
        need -= takeFrom(camp.id, need);
      }
      for (const { id } of inReach(home, producerSources, reach)) {
        need -= takeFrom(id, need);
      }
      if (need > 0) {
        // what is still needed counts for the nearest supermarket, even if
        // it is empty
        const near = inReach(home, supermarkets, reach);
        const [target] =
          near.length > 0 ? near : byFarDistance(home, supermarkets);
        if (target) {
          plan.supermarketDemand.set(
            target.id,
            plan.supermarketDemand.get(target.id)! + need,
          );
        }
        for (const { id } of near) {
          need -= takeFrom(id, need);
        }
      }
      unmet += need;
    }
    open.set(home.id, unmet);
  }

  // step 3 (the remainder) and step 4 (any source with a route) per home
  for (const home of homes) {
    let need = open.get(home.id)!;
    if (need > 0) {
      need -= takeRemainder(need);
    }
    if (need > 0) {
      const far = byFarDistance(
        home,
        sources.filter(({ id }) => left.get(id)! > 0),
      );
      for (const { id } of far) {
        need -= takeFrom(id, need);
      }
    }
    if (need > 1e-9) {
      plan.unfed.set(home.id, need);
    }
  }

  // the residents without a home come last: any source with food, oldest
  // building first
  let need = input.homeless;
  if (supermarkets.length > 0) {
    const [oldest] = supermarkets;
    plan.supermarketDemand.set(
      oldest.id,
      plan.supermarketDemand.get(oldest.id)! + need,
    );
  }
  for (const { id } of sources) {
    need -= takeFrom(id, need);
  }
  need -= takeRemainder(need);
  plan.homelessUnfed = need > 1e-9 ? need : 0;
  return plan;
}

// The IDs of the residents who leave because their home got too little: the
// order of `getLeavers` is applied to the residents of the homes with unfed
// demand, until the rest of them can live on what these homes got. `homes`
// lists the residents and the demand of every home.
export function getMealLeavers(
  roster: Roster,
  week: number,
  plan: MealPlan,
  homes: { id: number; residents: number[]; demand: number }[],
): number[] {
  const hungry = homes.filter(({ id }) => plan.unfed.has(id));
  const ids = new Set(hungry.flatMap(({ residents }) => residents));
  const food = hungry.reduce(
    (sum, { id, demand }) => sum + demand - plan.unfed.get(id)!,
    0,
  );
  // the city keeps its last unit only if nobody else lives in it
  return getLeavers(roster, week, food, ids, roster.order.length === ids.size);
}

import { getBoardVersion, type HexCoordinates } from "../engine/board";
import { getNetworkVersion } from "../engine/edgeNetwork";
import { tileKey } from "../engine/hexGeometry";
import { getRailNetworks, type RailNetwork } from "../engine/railNetwork";
import { getTrainCount, TRAIN } from "../engine/trains";
import {
  assignSeats,
  canRide,
  getDrivers,
  getPassengerPlaces,
  getRailWay,
  PLACES_PER_TRAIN,
  type RailGroup,
  type RailRequest,
  type StationWalk,
} from "./railReach";
import { getReachDistance, setRailWay, type Shape } from "./reach";

// Rail access (pure, no React and no Babylon): the way over the rails from a
// home to a site (used by `reach.ts` for residents with a seat) and the weekly
// assignment of seats and drivers on top of `railReach.ts`.

// a request of a resident who has a place within walking or bike reach comes
// after all that have none
const LOCAL_PENALTY = 1000;

export type RailSite = Shape & { center: HexCoordinates };

let cacheVersion = "";
let walkCache = new Map<string, StationWalk[]>();
let wayCache = new Map<string, number>();

function sync(): RailNetwork[] {
  const networks = getRailNetworks();
  const version = `${getBoardVersion()}/${getNetworkVersion()}`;
  if (version !== cacheVersion) {
    cacheVersion = version;
    walkCache = new Map();
    wayCache = new Map();
  }
  return networks;
}

// the stations of a network within reach on foot of a tile or footprint
function getWalks(
  index: number,
  network: RailNetwork,
  center: HexCoordinates,
  shape: Shape,
): StationWalk[] {
  const key = `${index}|${tileKey(center)}/${shape.size ?? 1}/${shape.orientation}`;
  let walks = walkCache.get(key);
  if (!walks) {
    walks = network.tiles
      .filter(({ station }) => station)
      .map(({ tile }) => ({
        tile,
        steps: getReachDistance(tile, center, shape),
      }))
      .filter(({ steps }) => steps < Infinity);
    walkCache.set(key, walks);
  }
  return walks;
}

// the way over the rails of one network, Infinity if there is none
function getNetworkWay(
  index: number,
  network: RailNetwork,
  home: HexCoordinates,
  site: RailSite,
): number {
  const key = `${index}|${tileKey(home)}|${tileKey(site.center)}/${site.size ?? 1}/${site.orientation}`;
  let way = wayCache.get(key);
  if (way === undefined) {
    const toStation = getWalks(index, network, home, {});
    way =
      toStation.length === 0
        ? Infinity
        : getRailWay(
            network,
            toStation,
            getWalks(index, network, site.center, site),
          );
    wayCache.set(key, way);
  }
  return way;
}

// the shortest way over the rails of all networks from a home to a site
export function getRailDistance(
  home: HexCoordinates,
  center: HexCoordinates,
  shape: Shape,
): number {
  const networks = sync();
  let best = Infinity;
  networks.forEach((network, index) => {
    best = Math.min(
      best,
      getNetworkWay(index, network, home, { center, ...shape }),
    );
  });
  return best;
}

setRailWay(getRailDistance);

// a resident who may ride: the sites of every group that they could go to
export type RailCandidate = {
  id: number;
  age: number;
  home: HexCoordinates;
  reach: number; // on foot or by bike, steps
  targets: Record<RailGroup, RailSite[]>;
  work?: RailSite; // the workplace of the week, if the resident has one
};

// what one network carried in the week: the tiles (keys) that identify it, the
// places of its trains, the passengers by group of their best request, the
// residents who asked but got no seat and why places are missing
export type PassengerReport = {
  tiles: Set<string>;
  trains: number;
  places: number;
  passengers: Record<RailGroup, number>;
  unseated: number;
  noDriver: boolean;
  noEnergy: boolean;
};

export type RailWeek = {
  seated: Set<number>;
  drivers: number; // staffed this week
  energy: number; // used by the trains
  reports: PassengerReport[];
};

// Assigns the seats of the week network by network (oldest first): every
// resident with a way to a school, leisure site or food source over the rails
// asks for a seat (those with a place in reach on foot or by bike after all
// others), the network asks for one driver and one more per 100 asking, at
// most one per train and as many as `labor` allows, and offers 100 places per
// train with a driver and energy. A resident rides on one network at most.
export function assignRail(
  candidates: RailCandidate[],
  labor: number,
  energy: number,
): RailWeek {
  const week: RailWeek = {
    seated: new Set(),
    drivers: 0,
    energy: 0,
    reports: [],
  };
  getRailNetworks().forEach((network, index, networks) => {
    const trains = getTrainCount(network);
    if (trains === 0) {
      return;
    }
    sync();
    const requests: RailRequest[] = [];
    const askers = new Set<number>();
    const perHome = new Map<string, Record<RailGroup, number>>();
    for (const { id, age, home, reach, targets, work } of candidates) {
      if (!canRide(age) || week.seated.has(id)) {
        continue;
      }
      // the workplace is the one of the resident, so it is no key of the home
      const key = `${tileKey(home)}/${reach}${work ? `/${tileKey(work.center)}` : ""}`;
      let ways = perHome.get(key);
      if (!ways) {
        ways = {
          school: Infinity,
          work: Infinity,
          leisure: Infinity,
          shop: Infinity,
        };
        const groups = { ...targets, work: work ? [work] : [] };
        for (const group of Object.keys(groups) as RailGroup[]) {
          for (const site of groups[group]) {
            const way = getNetworkWay(index, networks[index], home, site);
            if (way < Infinity) {
              const near = getReachDistance(home, site.center, site) <= reach;
              ways[group] = Math.min(
                ways[group],
                way + (near ? LOCAL_PENALTY : 0),
              );
            }
          }
        }
        perHome.set(key, ways);
      }
      for (const group of Object.keys(ways) as RailGroup[]) {
        if (ways[group] < Infinity) {
          requests.push({ residentId: id, group, way: ways[group], age });
          askers.add(id);
        }
      }
    }
    const wanted = getDrivers(trains, askers.size > 0, askers.size);
    const drivers = Math.min(wanted, Math.max(0, labor - week.drivers));
    const places = getPassengerPlaces(trains, drivers, energy - week.energy);
    const seated = assignSeats(requests, places);
    const passengers = { school: 0, work: 0, leisure: 0, shop: 0 };
    for (const id of seated) {
      week.seated.add(id);
      // requests are in the order of the groups per resident
      passengers[requests.find(({ residentId }) => residentId === id)!.group]++;
    }
    week.reports.push({
      tiles: new Set(network.tiles.map(({ tile }) => tileKey(tile))),
      trains,
      places,
      passengers,
      unseated: askers.size - seated.size,
      noDriver: wanted > 0 && drivers === 0,
      noEnergy:
        drivers > 0 && places < PLACES_PER_TRAIN * Math.min(trains, drivers),
    });
    week.drivers += drivers;
    week.energy += Math.ceil(seated.size / PLACES_PER_TRAIN) * TRAIN.energy;
  });
  return week;
}

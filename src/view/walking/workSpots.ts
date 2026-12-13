import type { BuildingType } from "../../engine/gameDefinitions";
import { getStadiumEvent } from "../../population/stadium";
import { VISITOR_SPOTS as STADIUM_SPOTS } from "../3d/stadiumModel";

// where a worker stands at the workplace (tile-relative, hexSize 1) and the
// direction they face (radians around y, 0 looks to +z)
export type WorkSpot = { x: number; z: number; heading: number };

// the number of workers at the stadium that have a spot of their own
export const STADIUM_STAFF = 22;
// the musicians come first among the concert staff, then the stage crew
export const STADIUM_MUSICIANS = STADIUM_SPOTS.musicians.length;

// the players of the left half face the right goal and the other way round
const PLAYER_SPOTS: WorkSpot[] = STADIUM_SPOTS.players.map(({ x, z }) => ({
  x,
  z,
  heading: x < 0 ? Math.PI / 2 : -Math.PI / 2,
}));

const CONCERT_SPOTS: WorkSpot[] = [
  // the musicians face the field
  ...STADIUM_SPOTS.musicians.map(({ x, z }) => ({
    x,
    z,
    heading: Math.PI / 2,
  })),
  // the crew faces the middle of the field
  ...STADIUM_SPOTS.crew.map(({ x, z }) => ({
    x,
    z,
    heading: z < 0 ? 0 : Math.PI,
  })),
];

// The work spots of the building type in the given week, worker `i` of a site
// gets spot `i`; undefined for the buildings whose staff walk to a tile of the
// workplace. Pure.
export function getWorkSpots(
  type: BuildingType,
  week: number,
): readonly WorkSpot[] | undefined {
  if (type === "Stadium") {
    return getStadiumEvent(week) === "match" ? PLAYER_SPOTS : CONCERT_SPOTS;
  }
  return undefined;
}

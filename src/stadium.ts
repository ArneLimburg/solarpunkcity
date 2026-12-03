// Stadium events (pure, no React and no Babylon): a running stadium holds a
// match for four weeks, then a concert for four weeks, and so on.

export type StadiumEvent = "match" | "concert";

export const STADIUM_CAPACITY = 200; // residents per event
export const STADIUM_ACCESS_WEEKS = 2; // access from the last event of a kind

export const STADIUM_BLOCK_WEEKS = 4; // weeks of one kind of event in a row

// the audience that unlocks the stadium: enough rock fans or enough sports fans
export const STADIUM_MIN_ROCK_FANS = 3;
export const STADIUM_MIN_SPORTS_FANS = 36;

export function hasStadiumAudience(
  residents: readonly { hobby: string }[],
): boolean {
  const count = (hobby: string) =>
    residents.filter((resident) => resident.hobby === hobby).length;
  return (
    count("Rock music") >= STADIUM_MIN_ROCK_FANS ||
    count("Sports") >= STADIUM_MIN_SPORTS_FANS
  );
}

export function getStadiumEvent(week: number): StadiumEvent {
  return Math.floor(week / STADIUM_BLOCK_WEEKS) % 2 === 0 ? "match" : "concert";
}

// whether the last event of a kind (undefined if there was none) still gives
// access in the given week: in the week of the event and the following one
export function hasEventAccess(
  lastEvent: number | undefined,
  week: number,
): boolean {
  return (
    lastEvent !== undefined &&
    week >= lastEvent &&
    week - lastEvent < STADIUM_ACCESS_WEEKS
  );
}

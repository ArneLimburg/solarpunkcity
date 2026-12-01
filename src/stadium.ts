// Stadium events (pure, no React and no Babylon): a running stadium holds a
// match in even weeks and a concert in odd weeks.

export type StadiumEvent = "match" | "concert";

export const STADIUM_CAPACITY = 200; // residents per event
export const STADIUM_ACCESS_WEEKS = 2; // access from the last event of a kind

export function getStadiumEvent(week: number): StadiumEvent {
  return week % 2 === 0 ? "match" : "concert";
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

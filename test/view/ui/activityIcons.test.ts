import { expect, test } from "vitest";
import { getActivityIcon } from "../../../src/view/ui/activityIcons";
import type { Activity } from "../../../src/view/walking/walkers";

const EXPECTED: Record<Activity, string> = {
  Walking: "directions_walk",
  "Walking to the community garden": "directions_walk",
  "Tending the community garden": "local_florist",
  "Going to the playground": "directions_walk",
  "Playing at the playground": "toys",
  "Going to the arcade": "directions_walk",
  "Playing arcade games": "stadia_controller",
  "Going to the sports field": "directions_walk",
  "Playing sports": "sports_soccer",
  "Going to the theater": "directions_walk",
  "Watching a play": "theater_comedy",
  "Walking to the theater": "directions_walk",
  Rehearsing: "theater_comedy",
  "Going to the cinema": "directions_walk",
  "Watching a film": "movie",
  "Walking to the cinema": "directions_walk",
  "Showing a film": "movie",
  "Going to the club": "directions_walk",
  "Dancing at the club": "nightlife",
  "Walking to the club": "directions_walk",
  "Playing music": "music_note",
  "Going to a concert": "directions_walk",
  "Listening to a concert": "music_note",
  "Walking to the stage": "directions_walk",
  "Walking to the concert hall": "directions_walk",
  "Playing a concert": "music_note",
  "Going to the stadium": "directions_walk",
  "Watching a match": "stadium",
  "Walking to the stadium": "directions_walk",
  "Playing a match": "sports_soccer",
  "Setting up the stage": "construction",
  "Walking to construction site": "directions_walk",
  Building: "construction",
  "Walking to farm": "directions_walk",
  Farming: "agriculture",
  "Walking to forest": "directions_walk",
  "Working in the forest": "forest",
  "Walking to sawmill": "directions_walk",
  "Sawing planks": "carpenter",
  "Walking to school": "directions_walk",
  "Attending school": "school",
  Teaching: "school",
  Working: "work",
  Gardening: "local_florist",
  "Observing a butterfly": "flutter_dash",
  Hiking: "directions_walk",
  "Going home": "directions_walk",
  "At home": "self_improvement",
  Idle: "self_improvement",
};

test("every activity has its icon", () => {
  for (const [activity, icon] of Object.entries(EXPECTED)) {
    expect(getActivityIcon(activity as Activity)).toBe(icon);
  }
});

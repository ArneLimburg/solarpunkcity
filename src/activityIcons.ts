import type { Activity } from "./settlers";

// Material Symbols icon of an activity, shown in the settler profile
const ACTIVITY_ICONS: Record<Activity, string> = {
  Walking: "directions_walk",
  "Walking to the community garden": "directions_walk",
  "Tending the community garden": "local_florist",
  "Walking to construction site": "directions_walk",
  Building: "construction",
  "Walking to farm": "directions_walk",
  Farming: "agriculture",
  "Walking to forest": "directions_walk",
  "Working in the forest": "forest",
  "Walking to sawmill": "directions_walk",
  "Sawing planks": "carpenter",
  Working: "work",
  Gardening: "local_florist",
  "Observing a butterfly": "flutter_dash",
  Hiking: "directions_walk",
  "Going home": "directions_walk",
  "At home": "self_improvement",
  Idle: "self_improvement",
};

export function getActivityIcon(activity: Activity): string {
  return ACTIVITY_ICONS[activity];
}

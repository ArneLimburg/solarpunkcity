import type { Hobby } from "../../population/residents";

// residents up to and including this age play in the forest instead of
// watching nature
export const FOREST_PLAY_MAX_AGE = 16;

// locale key of the name of a hobby as shown for a single resident
export function getHobbyKey(hobby: Hobby, age: number): string {
  if (hobby === "Nature watching" && age <= FOREST_PLAY_MAX_AGE) {
    return "hobby.forestPlay";
  }
  return `hobby.${hobby}`;
}

import {
  addResident,
  createRoster,
  updateResident,
  type Resident,
  type Roster,
} from "../../src/population/residents";

// a roster with one slot per given resident (ID, birth date and parents are
// kept, in the given order)
export function rosterOf(residents: Resident[], seed = 7): Roster {
  const roster = createRoster(seed);
  for (const { id, birthDate, parentIds } of residents) {
    roster.nextId = id;
    addResident(roster, 0, parentIds);
    updateResident(roster, id, { birthDate, parentIds });
  }
  return roster;
}

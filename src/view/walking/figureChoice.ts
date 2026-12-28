// Which residents get a figure on the map (pure). The same numbers on phones
// and on desktop.

export const MAX_FIGURES = 1000;
export const NEAR_SELECTED = 200;

export type FigureCandidate = {
  id: number;
  // the ground position: of the figure, or the place of the week without one
  x: number;
  z: number;
  // the resident has a figure now
  shown: boolean;
  // the figure is in view of the camera
  inView: boolean;
};

function sortedBy(
  candidates: FigureCandidate[],
  from: { x: number; z: number },
): FigureCandidate[] {
  const distance = (c: FigureCandidate) =>
    Math.hypot(c.x - from.x, c.z - from.z);
  return candidates
    .map((candidate) => ({ candidate, d: distance(candidate) }))
    .sort((a, b) => a.d - b.d || a.candidate.id - b.candidate.id)
    .map(({ candidate }) => candidate);
}

// Up to `max` residents everybody has a figure. Above that the selected
// resident and up to `near` residents nearest to it come first, then the
// figures in view stay (the farthest from the camera go first if the
// selection needs the slots), and the residents nearest to the camera target
// fill the rest. Ties go to the lower ID.
export function chooseFigures(
  candidates: FigureCandidate[],
  selectedId: number | undefined,
  camera: { x: number; z: number },
  max = MAX_FIGURES,
  near = NEAR_SELECTED,
): Set<number> {
  if (candidates.length <= max) {
    return new Set(candidates.map(({ id }) => id));
  }
  const chosen = new Set<number>();
  const selected = candidates.find(({ id }) => id === selectedId);
  if (selected) {
    chosen.add(selected.id);
    sortedBy(
      candidates.filter(({ id }) => id !== selected.id),
      selected,
    )
      .slice(0, near)
      .forEach(({ id }) => chosen.add(id));
  }
  const byCamera = sortedBy(candidates, camera);
  for (const { id, shown, inView } of byCamera) {
    if (chosen.size >= max) {
      break;
    }
    if (shown && inView) {
      chosen.add(id);
    }
  }
  for (const { id } of byCamera) {
    if (chosen.size >= max) {
      break;
    }
    chosen.add(id);
  }
  return chosen;
}

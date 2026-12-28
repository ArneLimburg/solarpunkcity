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

export type FigureArea = { x: number; z: number; radius: number };

// The areas that have figures when not everybody has one: the selected group
// (the selected figure and up to `near` figures nearest to it) reaches as far
// as its farthest figure from the selected one, the camera group (the other
// figures) as far as its farthest figure from the camera point.
export function getFigureAreas(
  figures: { id: number; x: number; z: number }[],
  selectedId: number | undefined,
  camera: { x: number; z: number },
  near = NEAR_SELECTED,
): FigureArea[] {
  const distance = (a: { x: number; z: number }, b: { x: number; z: number }) =>
    Math.hypot(a.x - b.x, a.z - b.z);
  const selected = figures.find(({ id }) => id === selectedId);
  let rest = figures;
  const areas: FigureArea[] = [];
  if (selected) {
    const group = new Set(
      figures
        .filter(({ id }) => id !== selected.id)
        .map((figure) => ({ figure, d: distance(figure, selected) }))
        .sort((a, b) => a.d - b.d || a.figure.id - b.figure.id)
        .slice(0, near)
        .map(({ figure }) => figure),
    );
    group.add(selected);
    areas.push({
      x: selected.x,
      z: selected.z,
      radius: Math.max(...[...group].map((f) => distance(f, selected))),
    });
    rest = figures.filter((figure) => !group.has(figure));
  }
  if (rest.length > 0) {
    areas.push({
      x: camera.x,
      z: camera.z,
      radius: Math.max(...rest.map((f) => distance(f, camera))),
    });
  }
  return areas;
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

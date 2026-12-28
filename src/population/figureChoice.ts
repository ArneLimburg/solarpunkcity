// Which residents get a figure on the map (pure). The same numbers on phones
// and on desktop. The choice starts from the homes, not from the residents: a
// group is a home (or the unhoused) with its position, so a choice touches
// the homes near the camera and near the selected resident only.

export const MAX_FIGURES = 1000;
export const NEAR_SELECTED = 200;

export type Point = { x: number; z: number };

// the residents who live at one place, in arrival order
export type FigureGroup = Point & { ids: readonly number[] };

// a resident who has a figure now
export type ShownFigure = Point & {
  id: number;
  // the figure is in view of the camera
  inView: boolean;
};

// the group indices from the nearest to the farthest (ties: the older group)
function nearestFirst(groups: FigureGroup[], from: Point): Uint32Array {
  const distances = new Float64Array(groups.length);
  groups.forEach((group, i) => {
    distances[i] = Math.hypot(group.x - from.x, group.z - from.z);
  });
  return Uint32Array.from(groups.keys()).sort(
    (a, b) => distances[a] - distances[b] || a - b,
  );
}

// adds the residents of the groups nearest to the point until `limit` are chosen
function fillNearest(
  chosen: Set<number>,
  groups: FigureGroup[],
  from: Point,
  limit: number,
) {
  for (const index of nearestFirst(groups, from)) {
    for (const id of groups[index].ids) {
      if (chosen.size >= limit) {
        return;
      }
      chosen.add(id);
    }
  }
}

// Up to `max` residents everybody has a figure. Above that the selected
// resident (at the given position) and up to `near` residents nearest to it
// come first, then the figures in view stay (the farthest from the camera go
// first if the selection needs the slots), and the residents nearest to the
// camera target fill the rest. Ties go to the older group.
export function chooseFigures(
  groups: FigureGroup[],
  selected: (Point & { id: number }) | undefined,
  shown: ShownFigure[],
  camera: Point,
  max = MAX_FIGURES,
  near = NEAR_SELECTED,
): Set<number> {
  const chosen = new Set<number>();
  if (groups.reduce((sum, group) => sum + group.ids.length, 0) <= max) {
    groups.forEach(({ ids }) => ids.forEach((id) => chosen.add(id)));
    return chosen;
  }
  if (selected) {
    chosen.add(selected.id);
    fillNearest(chosen, groups, selected, Math.min(near + 1, max));
  }
  const inView = shown
    .filter((figure) => figure.inView)
    .map((figure) => ({
      id: figure.id,
      d: Math.hypot(figure.x - camera.x, figure.z - camera.z),
    }))
    .sort((a, b) => a.d - b.d || a.id - b.id);
  for (const { id } of inView) {
    if (chosen.size >= max) {
      break;
    }
    chosen.add(id);
  }
  fillNearest(chosen, groups, camera, max);
  return chosen;
}

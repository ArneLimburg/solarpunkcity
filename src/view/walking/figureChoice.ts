// The areas of the figures on the map (pure). Which residents get a figure is
// chosen by `population/figureChoice.ts`.

import { NEAR_SELECTED } from "../../population/figureChoice";

export { MAX_FIGURES, NEAR_SELECTED } from "../../population/figureChoice";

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

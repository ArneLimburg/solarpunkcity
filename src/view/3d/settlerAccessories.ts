// The hair cap and the bicycle of the settlers share one base mesh (pure, built
// by SettlerRenderer.ts): the geometry holds both shapes, every vertex knows
// its part, and every instance names the part it draws; the material plugin
// (PartSelectPlugin.ts) collapses the vertices of the other part.

export const PART_HAIR = 0;
export const PART_BICYCLE = 1;

export type Shape = {
  positions: ArrayLike<number>;
  normals: ArrayLike<number>;
  indices: ArrayLike<number>;
};

export type AccessoryGeometry = {
  positions: number[];
  normals: number[];
  indices: number[];
  kinds: number[]; // the part of every vertex
};

export function getAccessoryGeometry(hair: Shape, bicycle: Shape) {
  const geometry: AccessoryGeometry = {
    positions: [],
    normals: [],
    indices: [],
    kinds: [],
  };
  [
    { shape: hair, kind: PART_HAIR },
    { shape: bicycle, kind: PART_BICYCLE },
  ].forEach(({ shape, kind }) => {
    const first = geometry.positions.length / 3;
    geometry.positions.push(...Array.from(shape.positions));
    geometry.normals.push(...Array.from(shape.normals));
    geometry.indices.push(...Array.from(shape.indices, (i) => i + first));
    for (let i = 0; i < shape.positions.length / 3; i++) {
      geometry.kinds.push(kind);
    }
  });
  return geometry;
}

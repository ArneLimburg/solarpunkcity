import { buildGeometry } from "./farmGeometry";
import { EMISSIVE_COLORS, type FarmPart } from "./farms";

// share of the triangles of the full model that the far model may use
export const FAR_BUDGET = 0.1;

// the largest dimension of a part
export function getPartSize(part: FarmPart): number {
  return Math.max(part.width, part.height, part.depth);
}

// The parts of a far model: no glow parts, glass becomes opaque in its glass
// color, parts smaller than the minimum size are left out.
export function filterFarParts(parts: FarmPart[], minSize: number): FarmPart[] {
  return parts
    .filter(
      (p) => !EMISSIVE_COLORS.includes(p.color) && getPartSize(p) >= minSize,
    )
    .map((p) => (p.color === "glass" ? { ...p, color: "farGlass" } : p));
}

function countTriangles(parts: FarmPart[]): number {
  return buildGeometry(parts).indices.length / 3;
}

// The far model of a layout, built from its parts: parts of at least a quarter
// hex size; if they exceed the budget, the minimum size rises from one part
// size to the next until the budget holds. Parts of one size that still exceed
// it are taken largest first (by volume) while they fit; the largest part is
// always kept, so even a tiny model has a far model.
export function getFarParts(parts: FarmPart[], hexSize: number): FarmPart[] {
  const budget = countTriangles(parts) * FAR_BUDGET;
  const triangles = new Map(parts.map((p) => [p, countTriangles([p])]));
  const sum = (list: FarmPart[]) =>
    list.reduce((total, p) => total + triangles.get(p)!, 0);
  const candidates = parts.filter((p) => !EMISSIVE_COLORS.includes(p.color));
  const big = candidates.filter((p) => getPartSize(p) >= hexSize / 4);
  let kept = big.length > 0 ? big : candidates;
  while (sum(kept) > budget) {
    const sizes = kept.map(getPartSize);
    const smallest = Math.min(...sizes);
    const larger = sizes.filter((size) => size > smallest);
    if (larger.length === 0) {
      break;
    }
    const minSize = Math.min(...larger);
    kept = kept.filter((p) => getPartSize(p) >= minSize);
  }
  if (sum(kept) > budget) {
    const volume = (p: FarmPart) => p.width * p.height * p.depth;
    const ranked = [...kept].sort((a, b) => volume(b) - volume(a));
    kept = [];
    for (const p of ranked) {
      if (kept.length > 0 && sum([...kept, p]) > budget) {
        break;
      }
      kept.push(p);
    }
  }
  return filterFarParts(kept, 0);
}

export const PAGE_SIZE = 6;

/** Number of pages for `count` items; at least 1, so an empty list has page 1. */
export function pageCount(count: number, pageSize = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(count / pageSize));
}

/** Clamps a 1-based page into 1..pageCount. */
export function clampPage(
  page: number,
  count: number,
  pageSize = PAGE_SIZE,
): number {
  return Math.min(Math.max(1, page), pageCount(count, pageSize));
}

/** The items of the 1-based page (clamped to the last page). */
export function pageSlice<T>(
  items: readonly T[],
  page: number,
  pageSize = PAGE_SIZE,
): T[] {
  const start = (clampPage(page, items.length, pageSize) - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

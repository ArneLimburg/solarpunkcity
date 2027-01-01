// Progress of the loading screen (pure): the steps of the start turn into a
// percentage, and a list of work is processed in slices with pauses between
// them, so that the browser can paint the bar.

export type LoadingStep =
  // the save is restored and the scene is set up
  | { step: "scene" }
  // `placed` of `total` buildings and construction sites stand on the map
  | { step: "buildings"; placed: number; total: number }
  // the look of the week and the residents are set
  | { step: "residents" }
  // the first picture of the complete city is drawn
  | { step: "drawn" };

const SCENE_PERCENT = 20;
const BUILDINGS_END_PERCENT = 90;
const RESIDENTS_PERCENT = 95;

// 0 to 100; never falls from one step to a later one, and the buildings share
// the range from the scene to 90 % in proportion to the number placed
export function getLoadingPercent(loading: LoadingStep): number {
  switch (loading.step) {
    case "scene":
      return SCENE_PERCENT;
    case "buildings": {
      const share =
        loading.total === 0
          ? 1
          : Math.min(Math.max(loading.placed / loading.total, 0), 1);
      return Math.round(
        SCENE_PERCENT + (BUILDINGS_END_PERCENT - SCENE_PERCENT) * share,
      );
    }
    case "residents":
      return RESIDENTS_PERCENT;
    case "drawn":
      return 100;
  }
}

// a slice of work lasts about this long before the browser may paint
export const SLICE_MS = 50;

export type SliceOptions = {
  // time budget of one slice in milliseconds
  budget: number;
  now: () => number;
  // gives the browser the chance to paint
  pause: () => Promise<void>;
  // called after every slice with the number of items done so far
  onSlice: (done: number) => void;
  isCancelled: () => boolean;
};

// works on the items in order; a slice ends when its budget is used up (at
// least one item per slice). Returns true if all items are done, false if it
// was cancelled before
export async function runInSlices<T>(
  items: readonly T[],
  work: (item: T) => void,
  { budget, now, pause, onSlice, isCancelled }: SliceOptions,
): Promise<boolean> {
  let done = 0;
  while (done < items.length) {
    if (isCancelled()) {
      return false;
    }
    const start = now();
    do {
      work(items[done]);
      done += 1;
    } while (done < items.length && now() - start < budget);
    onSlice(done);
    if (done < items.length) {
      await pause();
    }
  }
  return !isCancelled();
}

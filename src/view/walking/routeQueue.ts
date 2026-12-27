// route planning per frame is limited by time, not by count
export const ROUTE_BUDGET_MS = 4;

// Plans the waiting items in queue order until the budget is used up; at
// least one item per call if any waits. The others stay in the queue, in
// their order. `plan` may append to the queue.
export function planWithinBudget<T>(
  queue: T[],
  plan: (item: T) => void,
  now: () => number,
  budgetMs: number = ROUTE_BUDGET_MS,
) {
  const start = now();
  let done = 0;
  while (done < queue.length) {
    plan(queue[done]);
    done++;
    if (now() - start >= budgetMs) {
      break;
    }
  }
  queue.splice(0, done);
}

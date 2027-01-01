// Keeps the game running after an unexpected error (pure): a step runs inside
// a guard, its error is caught and reported once per distinct error.

export type ReportedError = { message: string; stack: string };

export type ErrorGuard = {
  // runs the step; an error is caught, never thrown
  run: (step: () => void) => void;
  // true if the step ran without an error
  attempt: <T>(step: () => T) => { ok: true; value: T } | { ok: false };
};

const describe = (error: unknown): ReportedError => {
  if (error instanceof Error) {
    return { message: error.message, stack: error.stack ?? "" };
  }
  return { message: String(error), stack: "" };
};

export const createErrorGuard = (
  onError: (error: ReportedError, raw: unknown) => void,
): ErrorGuard => {
  const seen = new Set<string>();
  const attempt: ErrorGuard["attempt"] = (step) => {
    try {
      return { ok: true, value: step() };
    } catch (raw) {
      const error = describe(raw);
      // the stack differs by call site, the same failure is one error
      const key = error.message;
      if (!seen.has(key)) {
        seen.add(key);
        onError(error, raw);
      }
      return { ok: false };
    }
  };
  return {
    run: (step) => {
      attempt(step);
    },
    attempt,
  };
};

// the guard of the game: logs every distinct error once and tells the listeners
type Listener = (error: ReportedError) => void;
const listeners = new Set<Listener>();

export const subscribeErrors = (listener: Listener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const gameGuard: ErrorGuard = createErrorGuard((error, raw) => {
  console.error(raw);
  for (const listener of listeners) {
    listener(error);
  }
});

// dev hooks for tests: the named step throws until it is cleared
const failing = new Set<string>();

export const setStepFailing = (name: string, value: boolean): void => {
  if (value) {
    failing.add(name);
  } else {
    failing.delete(name);
  }
};

// dev hook for tests: the next render of the app throws
let renderFailing = false;

export const setRenderFailing = (value: boolean): void => {
  renderFailing = value;
};

export const throwIfRenderFailing = (): void => {
  if (renderFailing) throw new Error("Test error in render");
};

export const guardStep = (name: string, step: () => void): void => {
  gameGuard.run(() => {
    if (failing.has(name)) {
      throw new Error(`Test error in step ${name}`);
    }
    step();
  });
};

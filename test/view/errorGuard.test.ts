import { expect, test, vi } from "vitest";
import {
  createErrorGuard,
  gameGuard,
  guardStep,
  setRenderFailing,
  setStepFailing,
  subscribeErrors,
  throwIfRenderFailing,
} from "../../src/view/errorGuard";

test("a failing render throws until it is cleared", () => {
  expect(() => throwIfRenderFailing()).not.toThrow();
  setRenderFailing(true);
  expect(() => throwIfRenderFailing()).toThrow("Test error in render");
  setRenderFailing(false);
  expect(() => throwIfRenderFailing()).not.toThrow();
});

test("runs a step and returns its value", () => {
  const onError = vi.fn();
  const guard = createErrorGuard(onError);
  const step = vi.fn();
  guard.run(step);
  expect(step).toHaveBeenCalledOnce();
  expect(guard.attempt(() => 5)).toEqual({ ok: true, value: 5 });
  expect(onError).not.toHaveBeenCalled();
});

test("catches an error and reports each distinct error once", () => {
  const onError = vi.fn();
  const guard = createErrorGuard(onError);
  const fail = () => {
    throw new Error("boom");
  };
  expect(guard.attempt(fail)).toEqual({ ok: false });
  guard.run(fail);
  guard.run(fail);
  expect(onError).toHaveBeenCalledOnce();
  expect(onError.mock.calls[0][0].message).toBe("boom");
});

test("reports a different error again", () => {
  const onError = vi.fn();
  const guard = createErrorGuard(onError);
  guard.run(() => {
    throw new Error("one");
  });
  guard.run(() => {
    throw new Error("two");
  });
  expect(onError).toHaveBeenCalledTimes(2);
});

test("describes a thrown value that is no Error", () => {
  const onError = vi.fn();
  const guard = createErrorGuard(onError);
  guard.run(() => {
    throw "text";
  });
  expect(onError).toHaveBeenCalledWith({ message: "text", stack: "" }, "text");
  const noStack = new Error("flat");
  noStack.stack = undefined;
  guard.run(() => {
    throw noStack;
  });
  expect(onError).toHaveBeenLastCalledWith(
    { message: "flat", stack: "" },
    noStack,
  );
});

test("the game guard logs once and tells the listeners", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const listener = vi.fn();
  const unsubscribe = subscribeErrors(listener);
  const fail = () => {
    throw new Error("game guard");
  };
  gameGuard.run(fail);
  gameGuard.run(fail);
  unsubscribe();
  expect(log).toHaveBeenCalledOnce();
  expect(listener).toHaveBeenCalledOnce();
  gameGuard.run(() => {
    throw new Error("after unsubscribe");
  });
  expect(listener).toHaveBeenCalledOnce();
  log.mockRestore();
});

test("a failing step throws until it is cleared", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const step = vi.fn();
  setStepFailing("demo", true);
  guardStep("demo", step);
  expect(step).not.toHaveBeenCalled();
  expect(log).toHaveBeenCalledOnce();
  setStepFailing("demo", false);
  guardStep("demo", step);
  expect(step).toHaveBeenCalledOnce();
  log.mockRestore();
});

import { expect, test } from "vitest";
import { getProducerTypes } from "../../src/engine/producers";

test("the producers of a material follow the definitions", () => {
  expect(getProducerTypes("planks")).toEqual(["Sawmill"]);
  expect(getProducerTypes("steel")).toEqual(["Steelworks"]);
  expect(getProducerTypes("concrete")).toEqual(["ConcretePlant"]);
});

test("the woodcutter is the producer of wood", () => {
  expect(getProducerTypes("wood")).toEqual(["Woodcutter"]);
});

import { expect, test, vi } from "vitest";

const enable = vi.hoisted(() => vi.fn());

vi.mock("@babylonjs/core", () => ({
  MaterialPluginBase: class {
    _enable = enable;
  },
}));

import {
  PART_KIND,
  PART_WANTED,
  PartSelectPlugin,
} from "../../../src/view/3d/PartSelectPlugin";

test("the plugin adds the part attributes and collapses the other parts", () => {
  const material = {};
  const plugin = new PartSelectPlugin(material as never);
  expect(enable).toHaveBeenCalledWith(true);
  expect(plugin.getClassName()).toBe("PartSelectPlugin");

  const attributes: string[] = [];
  plugin.getAttributes(attributes);
  expect(attributes).toEqual([PART_KIND, PART_WANTED]);

  expect(plugin.getCustomCode("fragment")).toBeNull();
  const code = plugin.getCustomCode("vertex")!;
  expect(code.CUSTOM_VERTEX_DEFINITIONS).toContain(
    `attribute float ${PART_KIND}`,
  );
  expect(code.CUSTOM_VERTEX_DEFINITIONS).toContain(
    `attribute float ${PART_WANTED}`,
  );
  expect(code.CUSTOM_VERTEX_MAIN_END).toContain(
    `${PART_KIND} != ${PART_WANTED}`,
  );
});

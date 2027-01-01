import { expect, test, vi } from "vitest";
import type { Scene } from "@babylonjs/core";
import type {
  ConstructionRenderer,
  ConstructionSite,
} from "../../../src/view/3d/ConstructionRenderer";
import type { ExtensionBlueprint } from "../../../src/view/3d/extensionBlueprints";
import { createExtensionSiteRenderer } from "../../../src/view/3d/ExtensionSiteRenderer";

function setup() {
  const created: (ConstructionSite & { dispose: ReturnType<typeof vi.fn> })[] =
    [];
  const createSkin = vi.fn(() => {
    let fill = 0;
    let enabled = true;
    const site = {
      dispose: vi.fn(),
      setProgress: (percent: number) => {
        fill = percent / 100;
      },
      getFill: () => fill,
      setEnabled: (on: boolean) => {
        enabled = on;
      },
      isEnabled: () => enabled,
    };
    created.push(site);
    return site;
  });
  let frame = () => {};
  const scene = {
    onBeforeRenderObservable: {
      add: (callback: () => void) => {
        frame = callback;
      },
    },
  } as unknown as Scene;
  const lod = { level: "full" as "full" | "far" | undefined };
  const renderer = createExtensionSiteRenderer(
    scene,
    { createSkin } as unknown as ConstructionRenderer,
    () => lod.level,
  );
  return { renderer, createSkin, created, lod, frame: () => frame() };
}

const field = (tile: number, percent: number): ExtensionBlueprint => ({
  host: "6,-2",
  extension: "FieldSolar",
  tile,
  type: "Farm",
  skin: "field",
  center: { x: tile, z: 0 },
  percent,
});
const basin: ExtensionBlueprint = {
  host: "1,1",
  extension: "LargeBasin",
  tile: 0,
  type: "PumpedStorage",
  skin: "basin",
  center: { x: 0, z: 0 },
  percent: 10,
};

test("every field has its own blueprint and fill level", () => {
  const { renderer, createSkin } = setup();
  renderer.sync([field(1, 30), field(4, 80)]);
  expect(createSkin).toHaveBeenCalledTimes(2);
  expect(createSkin).toHaveBeenCalledWith("Farm", "field", { x: 1, z: 0 });
  expect(renderer.getSites("6,-2")).toEqual([
    expect.objectContaining({ tile: 1, fill: 0.3, enabled: true }),
    expect.objectContaining({ tile: 4, fill: 0.8, enabled: true }),
  ]);
  expect(renderer.getSites("0,0")).toEqual([]);
});

test("a blueprint moves on with its site and is created once", () => {
  const { renderer, createSkin } = setup();
  renderer.sync([field(1, 30)]);
  renderer.sync([field(1, 50)]);
  expect(createSkin).toHaveBeenCalledTimes(1);
  expect(renderer.getSites("6,-2")[0].fill).toBe(0.5);
});

test("a blueprint goes when its site is completed, cancelled or demolished", () => {
  const { renderer, created } = setup();
  renderer.sync([field(1, 30), field(4, 80), basin]);
  // one field completes
  renderer.sync([field(4, 90), basin]);
  expect(created[0].dispose).toHaveBeenCalledTimes(1);
  expect(renderer.getSites("6,-2")).toHaveLength(1);
  // the rest is cancelled or the building demolished
  renderer.sync([]);
  expect(created[1].dispose).toHaveBeenCalledTimes(1);
  expect(created[2].dispose).toHaveBeenCalledTimes(1);
  expect(renderer.getSites("6,-2")).toEqual([]);
  expect(renderer.getSites("1,1")).toEqual([]);
});

test("the blueprint is hidden while the building shows its far model", () => {
  const { renderer, lod, frame } = setup();
  renderer.sync([basin]);
  expect(renderer.getSites("1,1")[0].enabled).toBe(true);
  lod.level = "far";
  frame();
  expect(renderer.getSites("1,1")[0].enabled).toBe(false);
  // a site that appears while the far model is shown starts hidden
  renderer.sync([basin, field(1, 0)]);
  expect(renderer.getSites("6,-2")[0].enabled).toBe(false);
  lod.level = "full";
  frame();
  expect(renderer.getSites("1,1")[0].enabled).toBe(true);
  // nothing changes without a change of the level
  frame();
  expect(renderer.getSites("1,1")[0].enabled).toBe(true);
});

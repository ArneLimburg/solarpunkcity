import {
  Color3,
  Mesh,
  StandardMaterial,
  VertexData,
  type InstancedMesh,
  type Scene,
} from "@babylonjs/core";
import { HEX_SIZE, TILE_TOP } from "../../engine/hexGeometry";
import { getBarrierLayout, type BarrierPlacement } from "./barriers";
import { buildGeometry } from "./farmGeometry";

export type BarrierRenderer = {
  // makes the boards match the placements: new ones appear, those without a
  // placement are removed
  sync: (placements: readonly BarrierPlacement[]) => void;
  // the boards shown (enabled false while the house is shown with its far model)
  getBarriers: () => (BarrierPlacement & { enabled: boolean })[];
  // the triangles of one set of boards
  triangles: number;
};

// Shows the barrier boards of the ground-floor facilities under construction.
// All sets are instances of one template (shared geometry, one draw call);
// while the host is shown with its far model the boards are hidden. getLod
// gives the level of detail of the model on a host tile.
export function createBarrierRenderer(
  scene: Scene,
  getLod: (host: string) => "full" | "far" | undefined,
): BarrierRenderer {
  const geometry = buildGeometry(getBarrierLayout(HEX_SIZE));
  const template = new Mesh("barriers", scene);
  const data = new VertexData();
  data.positions = geometry.positions;
  data.normals = geometry.normals;
  data.colors = geometry.colors;
  data.indices = geometry.indices;
  data.applyToMesh(template);
  const material = new StandardMaterial("barriersMaterial", scene);
  material.specularColor = Color3.Black();
  material.backFaceCulling = false;
  template.material = material;
  template.isPickable = false;
  // only the instances are shown
  template.isVisible = false;

  const shown = new Map<
    string,
    { placement: BarrierPlacement; instance: InstancedMesh }
  >();
  scene.onBeforeRenderObservable.add(() => {
    for (const { placement, instance } of shown.values()) {
      const near = getLod(placement.host) !== "far";
      if (near !== instance.isEnabled()) {
        instance.setEnabled(near);
      }
    }
  });
  return {
    triangles: geometry.indices.length / 3,
    sync: (placements) => {
      const keys = new Set(placements.map(({ key }) => key));
      for (const [key, { instance }] of [...shown]) {
        if (!keys.has(key)) {
          instance.dispose();
          shown.delete(key);
        }
      }
      for (const placement of placements) {
        if (shown.has(placement.key)) {
          continue;
        }
        const instance = template.createInstance(`barriers_${placement.key}`);
        instance.position.set(placement.x, TILE_TOP, placement.z);
        instance.rotation.y = placement.angle;
        instance.isPickable = false;
        instance.setEnabled(getLod(placement.host) !== "far");
        shown.set(placement.key, { placement, instance });
      }
    },
    getBarriers: () =>
      [...shown.values()].map(({ placement, instance }) => ({
        ...placement,
        enabled: instance.isEnabled(),
      })),
  };
}

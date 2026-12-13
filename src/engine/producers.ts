import { BuildingDefinition, type BuildingType } from "./gameDefinitions";
import type { Resources } from "./resources";

// The building types that produce a resource (pure), in the order of the
// definitions. The woodcutter has no fixed output in its definition (it
// depends on the forest around), but it is the producer of wood.
export function getProducerTypes(material: keyof Resources): BuildingType[] {
  if (material === "wood") {
    return ["Woodcutter"];
  }
  return (Object.keys(BuildingDefinition) as BuildingType[]).filter(
    (type) => BuildingDefinition[type].produces[material] > 0,
  );
}

import { MaterialPluginBase, type Material } from "@babylonjs/core";

export const PART_KIND = "partKind"; // per vertex: the part it belongs to
export const PART_WANTED = "partWanted"; // per instance: the part it draws

// Lets one thin-instanced mesh show a different part of its geometry per
// instance: the vertices of every other part are moved out of the view, so
// their triangles are empty.
export class PartSelectPlugin extends MaterialPluginBase {
  constructor(material: Material) {
    super(material, "PartSelect", 200);
    this._enable(true);
  }

  getClassName() {
    return "PartSelectPlugin";
  }

  getAttributes(attributes: string[]) {
    attributes.push(PART_KIND, PART_WANTED);
  }

  getCustomCode(shaderType: string) {
    if (shaderType !== "vertex") {
      return null;
    }
    return {
      CUSTOM_VERTEX_DEFINITIONS: `attribute float ${PART_KIND};\nattribute float ${PART_WANTED};`,
      CUSTOM_VERTEX_MAIN_END: `if (${PART_KIND} != ${PART_WANTED}) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    };
  }
}

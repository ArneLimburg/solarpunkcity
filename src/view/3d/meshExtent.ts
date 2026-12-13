type WithBounds = {
  getBoundingInfo: () => {
    boundingBox: {
      minimumWorld: { x: number };
      maximumWorld: { x: number };
    };
  };
};

// west and east end of a mesh in the scene
export function getExtentX(mesh: WithBounds) {
  const { minimumWorld, maximumWorld } = mesh.getBoundingInfo().boundingBox;
  return { minX: minimumWorld.x, maxX: maximumWorld.x };
}

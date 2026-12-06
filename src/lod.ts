// Level of detail by distance from the camera (in scene units). The far model
// shows from LOD_FAR on, the full model again below LOD_NEAR; in between the
// level stays as it is, so a camera at the border does not flicker.
export const LOD_FAR = 60;
export const LOD_NEAR = 55;

// whether the far level is shown at the distance, given the current level
export function isFarLevel(currentlyFar: boolean, distance: number): boolean {
  if (distance >= LOD_FAR) {
    return true;
  }
  if (distance < LOD_NEAR) {
    return false;
  }
  return currentlyFar;
}

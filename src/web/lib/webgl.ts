/**
 * Can this browser draw the 3D scene? Adding `?no3d` to the address forces
 * the 2D view, which is handy for testing and for anyone who prefers it.
 */
export function hasWebGL(): boolean {
  if (new URLSearchParams(location.search).has('no3d')) return false;
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

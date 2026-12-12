/**
 * Could this browser draw the 3D scene? Adding `?no3d` to the address forces
 * the 2D view, which is handy for testing and for anyone who prefers it.
 *
 * This deliberately does not create a WebGL context to find out: the first
 * context in a page can hold up the main thread for 50-150 ms, and the scene
 * is about to create one anyway. If that fails, the caller's try/catch shows
 * the 2D view instead.
 */
export function hasWebGL(): boolean {
  if (new URLSearchParams(location.search).has('no3d')) return false;
  return 'WebGL2RenderingContext' in window || 'WebGLRenderingContext' in window;
}

/**
 * Resolves once the browser has painted what is on the page now. Used so the
 * words are on screen before the 3D work starts. (While the tab is hidden
 * this waits, which is what we want: no 3D work for a page nobody is looking at.)
 */
export function afterPaint(): Promise<void> {
  return new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
}

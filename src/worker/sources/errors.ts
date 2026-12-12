/** Upstream answered, but not with the shape or content we rely on. */
export class UpstreamShapeError extends Error {
  override name = 'UpstreamShapeError';
}

/** Share of unreadable rows above which a whole response is rejected. */
export const MAX_BAD_ROW_SHARE = 0.1;

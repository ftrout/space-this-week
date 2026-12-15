// The "Latest photo" view: real EPIC photographs, loaded from our own cache.
// One frame is on screen at a time; the timeline steps through the rest.
import { agoWords, earthPhotoPath } from '../../shared/earth.ts';
import { formatLatLon } from '../../shared/geo.ts';
import type { EarthPhoto } from '../../shared/types.ts';
import { byId } from '../lib/dom.ts';
import { formatDateTime, zoneName } from '../lib/time.ts';

export interface PhotoView {
  /** Show frame `index`. The picture swaps once it has loaded, so there is no flash. */
  show(index: number): void;
  /** Start fetching every frame, so playing through them is smooth. */
  preloadAll(): void;
}

export function createPhotoView(photos: EarthPhoto[], nowMs: number): PhotoView {
  const figure = byId('photo');
  const img = byId<HTMLImageElement>('photo-img');
  const caption = byId('photo-caption');
  const loaders = new Map<number, HTMLImageElement>();
  let wanted = -1;

  const load = (index: number): HTMLImageElement => {
    let loader = loaders.get(index);
    if (!loader) {
      loader = new Image();
      loader.decoding = 'async';
      loader.src = earthPhotoPath(photos[index]!.id);
      loaders.set(index, loader);
    }
    return loader;
  };

  function swap(index: number): void {
    if (index !== wanted) return; // a newer frame was asked for meanwhile
    img.src = load(index).src;
    figure.dataset['state'] = 'ready';
    figure.dataset['frame'] = String(index);
  }

  return {
    show(index) {
      const photo = photos[index];
      if (!photo) return;
      wanted = index;
      img.alt =
        `Earth seen from space: a photograph taken by NASA\u2019s EPIC camera on ${formatDateTime(photo.takenAt)} ${zoneName(photo.takenAt)}, ` +
        `showing the whole sunlit side of the planet, centered near ${formatLatLon({ lat: photo.centerLat, lon: photo.centerLon })}.`;
      caption.textContent = `Real photo · NASA EPIC · taken ${agoWords(photo.takenAt, nowMs)}`;
      const loader = load(index);
      const failed = (): void => {
        // Forget the failed loader, so coming back to this frame tries again.
        if (loaders.get(index) === loader) loaders.delete(index);
        if (index !== wanted) return;
        figure.dataset['state'] = 'error';
        caption.textContent = 'This photo could not be loaded just now. Try another frame.';
      };
      if (loader.complete && loader.naturalWidth > 0) swap(index);
      // A loader that has already failed is complete but empty, and fires no
      // more events: say so now instead of leaving the last frame on screen.
      else if (loader.complete && loader.getAttribute('src')) failed();
      else {
        if (!img.getAttribute('src')) figure.dataset['state'] = 'loading';
        loader.addEventListener('load', () => swap(index), { once: true });
        loader.addEventListener('error', failed, { once: true });
      }
    },
    preloadAll() {
      photos.forEach((_, i) => load(i));
    },
  };
}

// How a picture, a video and NASA's words about them are put on the page.
// Everything is built with DOM calls: the feed's text is never used as markup.
import { apodImageUrl, type ApodImageBox } from '../../shared/apod.ts';
import type { ApodEntry, RichText } from '../../shared/types.ts';
import { h, s } from '../lib/dom.ts';
import { formatCalendarDay } from '../lib/time.ts';

/** Words and links, in order. A link that is not a web address becomes plain text. */
export function richNodes(runs: RichText): (Node | string)[] {
  return runs.map((run) =>
    run.href !== undefined && /^https?:\/\//i.test(run.href)
      ? h('a', { href: run.href, rel: 'noopener noreferrer' }, run.text)
      : run.text,
  );
}

/** NASA's description when it gave one, otherwise the plainest true sentence. */
export const altText = (entry: ApodEntry): string =>
  entry.alt ||
  `\u201c${entry.title}\u201d, NASA\u2019s astronomy picture for ${formatCalendarDay(entry.date)}.`;

/**
 * An <img> that loads from NASA's server without cookies or a referrer.
 * `sizes` is the CSS width it will be shown at.
 */
export function picture(entry: ApodEntry, sizes: string, alt = altText(entry)): HTMLImageElement {
  const url = (box: ApodImageBox): string => apodImageUrl(entry.imageUrl, box);
  return h('img', {
    src: url(1024),
    srcset: `${url(400)} 400w, ${url(1024)} 1024w`,
    sizes,
    alt,
    crossorigin: 'anonymous',
    referrerpolicy: 'no-referrer',
    decoding: 'async',
  });
}

/** Shown in place of a picture that would not load: the words still say what it is. */
function missing(entry: ApodEntry): HTMLElement {
  return h(
    'div',
    { class: 'apod-media__missing', role: 'img', 'aria-label': altText(entry) },
    h('p', null, 'This picture could not be loaded from NASA just now.'),
    entry.alt && h('p', { class: 'muted' }, `What it shows: ${entry.alt}`),
    h('p', null, h('a', { href: entry.pageUrl, rel: 'noopener' }, 'See it on NASA\u2019s site')),
  );
}

export interface MediaOptions {
  /** CSS width the picture is shown at, for choosing a file size. */
  sizes: string;
  /** Called when the picture is pressed; null when there is nothing larger to open. */
  onEnlarge: (() => void) | null;
}

/**
 * The picture, or for a video day its still frame with a play button. The
 * video file is not requested until that button is pressed.
 */
export function mediaBlock(entry: ApodEntry, o: MediaOptions): HTMLElement {
  const figure = h('figure', { class: 'apod-media', 'data-media': entry.media });
  const fail = (): void => {
    figure.dataset['state'] = 'error';
    figure.replaceChildren(missing(entry));
  };

  if (entry.media === 'picture') {
    const img = picture(entry, o.sizes);
    img.addEventListener('error', fail, { once: true });
    figure.append(
      o.onEnlarge
        ? h(
            'button',
            { class: 'apod-media__open', type: 'button', 'aria-label': 'View this picture larger' },
            img,
          )
        : img,
    );
    figure.querySelector('button')?.addEventListener('click', () => o.onEnlarge?.());
    return figure;
  }

  const still = picture(
    entry,
    o.sizes,
    entry.alt ? `Still frame from the video. ${entry.alt}` : altText(entry),
  );
  still.addEventListener('error', fail, { once: true });
  const stage = h('div', { class: 'apod-media__stage' }, still);
  figure.append(stage);

  if (entry.media === 'video' && entry.videoUrl) {
    const videoUrl = entry.videoUrl;
    const play = h(
      'button',
      { class: 'btn btn--primary apod-media__play', type: 'button' },
      s('svg', { viewBox: '0 0 16 16', 'aria-hidden': true }, s('path', { d: 'M4 2.5v11l9-5.5z' })),
      'Play video',
    );
    play.addEventListener('click', () => {
      const video = h('video', {
        controls: true,
        playsinline: true,
        preload: 'metadata',
        poster: apodImageUrl(entry.imageUrl, 1024),
        src: videoUrl,
        'aria-label': `Video: ${entry.title}`,
      });
      video.addEventListener(
        'error',
        () => {
          stage.replaceChildren(
            h(
              'p',
              { class: 'apod-media__missing' },
              'This video could not be loaded from NASA just now. ',
              h('a', { href: entry.pageUrl, rel: 'noopener' }, 'Watch it on NASA\u2019s site'),
            ),
          );
        },
        { once: true },
      );
      stage.replaceChildren(video);
      figure.dataset['state'] = 'playing';
      video.focus();
      // The visitor pressed play, so starting it is what they asked for.
      void video.play().catch(() => undefined);
    });
    stage.append(play);
    figure.append(
      h(
        'figcaption',
        { class: 'apod-media__note' },
        'A still frame. The video loads from NASA only when you press play.',
      ),
    );
  } else {
    figure.append(
      h(
        'figcaption',
        { class: 'apod-media__note' },
        'A still frame. ',
        h('a', { href: entry.pageUrl, rel: 'noopener' }, 'Watch the video on NASA\u2019s site'),
        '.',
      ),
    );
  }
  return figure;
}

/** "Credit: Mikiya Sato (Nippon Meteor Society)", with the feed's links kept. */
export function creditLine(entry: ApodEntry): HTMLElement {
  return h(
    'p',
    { class: 'apod-credit' },
    h('span', { class: 'eyebrow' }, 'Credit '),
    ...richNodes(entry.credit),
  );
}

/** NASA's explanation, with its links, and where it came from. */
export function explanationBlock(entry: ApodEntry, headingId: string): HTMLElement {
  return h(
    'section',
    { class: 'apod-text', 'aria-labelledby': headingId },
    h('h3', { class: 'eyebrow', id: headingId }, 'NASA\u2019s explanation'),
    h('p', { class: 'apod-text__body' }, ...richNodes(entry.explanation)),
  );
}

/** Links out: the day's own page, and the original file. */
export function sourceLinks(entry: ApodEntry): HTMLElement {
  return h(
    'p',
    { class: 'detail__source' },
    h('a', { href: entry.pageUrl, rel: 'noopener' }, 'This day on NASA\u2019s site'),
    ' \u00b7 ',
    h(
      'a',
      { href: entry.imageUrl, rel: 'noopener', referrerpolicy: 'no-referrer' },
      entry.media === 'picture' ? 'Full-size original' : 'Full-size still frame',
    ),
    ' (a large file)',
  );
}

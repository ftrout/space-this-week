// The Kp index over the past week and the next two days, as bars. Measured
// values are solid, forecast ones outlined; storm level is coral. A table of
// the same numbers sits underneath for anyone who would rather read them.
import { geomagneticStorm } from '../../shared/compare.ts';
import { KP_WINDOW_MS, MS_PER_DAY } from '../../shared/constants.ts';
import { formatKp, readingWords } from '../../shared/space-weather.ts';
import type { KpReading } from '../../shared/types.ts';
import { h, s } from '../lib/dom.ts';
import { formatDateTime, formatDay, formatWeekdayShort } from '../lib/time.ts';

export interface ChartContext {
  nowMs: number;
  /** Kp at which aurora becomes possible at the visitor's place; null if never. */
  needKp: number | null;
  placeName: string;
}

const W = 360;
const H = 150;
const LEFT = 20;
const RIGHT = W - 4;
const TOP = 12;
const BOTTOM = H - 22;
const MAX_KP = 9;

const y = (kp: number): number => BOTTOM - (kp / MAX_KP) * (BOTTOM - TOP);

const KIND_LABEL: Record<KpReading['kind'], string> = {
  observed: 'Measured',
  estimated: 'Estimated',
  predicted: 'Forecast',
};

export function renderKpChart(el: HTMLElement, readings: KpReading[], ctx: ChartContext): void {
  const first = Date.parse(readings[0]!.at);
  const last = Date.parse(readings.at(-1)!.at) + KP_WINDOW_MS;
  const x = (ms: number): number => LEFT + ((ms - first) / (last - first)) * (RIGHT - LEFT);
  const barWidth = Math.max(1.5, ((RIGHT - LEFT) / readings.length) * 0.72);

  const measured = readings.filter((r) => r.kind === 'observed');
  const forecast = readings.filter((r) => r.kind !== 'observed');
  const top = (list: KpReading[]): number => Math.max(0, ...list.map((r) => r.kp));
  const svg = s('svg', {
    class: 'kpchart',
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label':
      `Bar chart of the Kp index from ${formatDay(first)} to ${formatDay(last - 1)}: ` +
      `${measured.length} measured values, the highest ${formatKp(top(measured))}` +
      (forecast.length > 0
        ? `, and ${forecast.length} forecast values, the highest ${formatKp(top(forecast))}.`
        : '.') +
      ' The same numbers are in the table below.',
  });

  // Grid: calm, the start of storm level, and the top of the scale.
  for (const [kp, text] of [
    [0, '0'],
    [5, '5'],
    [9, '9'],
  ] as const) {
    svg.append(
      s('line', { class: 'kpchart__grid', x1: LEFT, x2: RIGHT, y1: y(kp), y2: y(kp) }),
      s(
        'text',
        { class: 'kpchart__axis', x: LEFT - 5, y: y(kp) + 3.5, 'text-anchor': 'end' },
        text,
      ),
    );
  }
  svg.append(
    s(
      'text',
      { class: 'kpchart__note', x: RIGHT, y: y(5) - 4, 'text-anchor': 'end' },
      'storm level',
    ),
  );

  // A label under each local midnight.
  const day = new Date(first);
  day.setHours(24, 0, 0, 0);
  for (let ms = day.getTime(); ms < last; ms += MS_PER_DAY) {
    svg.append(
      s('line', { class: 'kpchart__tick', x1: x(ms), x2: x(ms), y1: BOTTOM, y2: BOTTOM + 4 }),
    );
    if (ms + MS_PER_DAY / 2 < last) {
      svg.append(
        s(
          'text',
          { class: 'kpchart__axis', x: x(ms + MS_PER_DAY / 2), y: H - 6, 'text-anchor': 'middle' },
          formatWeekdayShort(ms + MS_PER_DAY / 2),
        ),
      );
    }
  }

  for (const r of readings) {
    const start = Date.parse(r.at);
    const storm = geomagneticStorm(r.kp).level > 0;
    const cls = [
      'kpchart__bar',
      r.kind !== 'observed' && 'kpchart__bar--forecast',
      storm && 'kpchart__bar--storm',
    ]
      .filter(Boolean)
      .join(' ');
    // Even a Kp of zero gets a sliver, so a calm spell does not look like a gap.
    const height = Math.max(1.5, BOTTOM - y(r.kp));
    svg.append(
      s('rect', {
        class: cls,
        x: x(start + KP_WINDOW_MS / 2) - barWidth / 2,
        y: BOTTOM - height,
        width: barWidth,
        height,
      }),
    );
  }

  if (ctx.needKp !== null) {
    svg.append(
      s('line', {
        class: 'kpchart__need',
        x1: LEFT,
        x2: RIGHT,
        y1: y(ctx.needKp),
        y2: y(ctx.needKp),
      }),
      s(
        'text',
        { class: 'kpchart__need-label', x: LEFT + 3, y: y(ctx.needKp) - 4 },
        `aurora possible from Kp ${ctx.needKp}`,
      ),
    );
  }
  if (ctx.nowMs > first && ctx.nowMs < last) {
    svg.append(
      s('line', { class: 'kpchart__now', x1: x(ctx.nowMs), x2: x(ctx.nowMs), y1: TOP, y2: BOTTOM }),
      s(
        'text',
        { class: 'kpchart__axis', x: x(ctx.nowMs), y: TOP - 3, 'text-anchor': 'middle' },
        'now',
      ),
    );
  }
  // Where the timeline is, in the aurora view. Moved by `moveChartCursor`.
  svg.append(
    s('line', {
      class: 'kpchart__cursor',
      'data-first': first,
      'data-last': last,
      x1: 0,
      x2: 0,
      y1: TOP,
      y2: BOTTOM,
      visibility: 'hidden',
    }),
  );

  const key = h(
    'p',
    { class: 'kpchart__key', 'aria-hidden': 'true' },
    h('span', { class: 'kpchart__swatch' }),
    'measured',
    h('span', { class: 'kpchart__swatch kpchart__swatch--forecast' }),
    'forecast',
    h('span', { class: 'kpchart__swatch kpchart__swatch--storm' }),
    'storm level',
  );

  const rows = [...readings]
    .reverse()
    .map((r) =>
      h(
        'tr',
        null,
        h('td', null, formatDateTime(r.at)),
        h('td', null, formatKp(r.kp)),
        h('td', null, KIND_LABEL[r.kind]),
        h('td', null, r.storm ? `G${r.storm}, ${readingWords(r)}` : readingWords(r)),
      ),
    );
  const table = h(
    'details',
    { class: 'explain' },
    h('summary', null, 'Show these numbers as a table'),
    h(
      'div',
      { class: 'explain__body kptable' },
      h(
        'table',
        null,
        h('caption', { class: 'sr-only' }, 'Kp index for each 3-hour period, newest first'),
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            h('th', { scope: 'col' }, '3 hours from'),
            h('th', { scope: 'col' }, 'Kp'),
            h('th', { scope: 'col' }, 'Kind'),
            h('th', { scope: 'col' }, 'In words'),
          ),
        ),
        h('tbody', null, ...rows),
      ),
    ),
  );
  // The chart is redrawn when the place changes; an open table stays open.
  (table as HTMLDetailsElement).open = el.querySelector('details')?.open ?? false;
  el.replaceChildren(svg, key, table);
}

/** Show where the timeline is on the chart, or hide the line for null. */
export function moveChartCursor(el: HTMLElement, ms: number | null): void {
  const line = el.querySelector<SVGLineElement>('.kpchart__cursor');
  if (!line) return;
  const first = Number(line.dataset['first']);
  const last = Number(line.dataset['last']);
  if (ms === null || ms < first || ms > last) {
    line.setAttribute('visibility', 'hidden');
    return;
  }
  const at = (LEFT + ((ms - first) / (last - first)) * (RIGHT - LEFT)).toFixed(1);
  line.setAttribute('x1', at);
  line.setAttribute('x2', at);
  line.setAttribute('visibility', 'visible');
}

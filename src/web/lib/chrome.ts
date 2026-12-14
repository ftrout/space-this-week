// Bits every page shares: the units switch, "data as of", credits, explainers.
import type { GlossaryEntry } from '../../shared/glossary.ts';
import type { Source } from '../../shared/types.ts';
import type { UnitSystem } from '../../shared/units.ts';
import { h } from './dom.ts';
import { REPO_URL } from './site.ts';
import { formatDateTime, relativeTime, zoneName } from './time.ts';

/** Wire up a `.segmented` radio group. Returns a function to set its value. */
export function bindSegmented<T extends string>(
  fieldset: HTMLElement,
  value: T,
  onChange: (value: T) => void,
): void {
  for (const input of fieldset.querySelectorAll<HTMLInputElement>('input[type=radio]')) {
    input.checked = input.value === value;
    input.addEventListener('change', () => {
      if (input.checked) onChange(input.value as T);
    });
  }
}

/**
 * Turns off one option of a `.segmented` group and says why: in a tooltip, and
 * in its name, because a screen reader skips the tooltip of a disabled control.
 */
export function disableOption(fieldset: HTMLElement, value: string, why: string): void {
  const input = fieldset.querySelector<HTMLInputElement>(`input[value="${value}"]`)!;
  input.disabled = true;
  const label = input.parentElement!;
  label.title = why;
  label.append(h('span', { class: 'sr-only' }, ` (${why[0]!.toLowerCase()}${why.slice(1)})`));
}

export const bindUnits = (el: HTMLElement, value: UnitSystem, onChange: (u: UnitSystem) => void) =>
  bindSegmented<UnitSystem>(el, value, onChange);

export interface Freshness {
  fetchedAt: string;
  staleAfter: string;
  /** True when this is the copy saved on the device, not a fresh answer. */
  fromDevice?: boolean;
  /** Who the data comes from, for the stale notice. Defaults to "NASA". */
  provider?: string;
}

/**
 * "Data as of ...". Always shown. When a refresh has been failing (or the
 * visitor is offline) it becomes a visible notice instead of small print,
 * so nobody mistakes old numbers for current ones.
 */
export function renderFreshness(el: HTMLElement, f: Freshness, nowMs: number): void {
  const stale = nowMs > Date.parse(f.staleAfter);
  const when = h('time', { datetime: f.fetchedAt }, `${formatDateTime(f.fetchedAt)} ${zoneName()}`);
  el.classList.toggle('freshness--stale', stale || !!f.fromDevice);
  el.dataset['state'] = f.fromDevice ? 'device' : stale ? 'stale' : 'fresh';
  if (f.fromDevice) {
    el.replaceChildren(
      'We could not reach our server just now, so this is the copy saved on your device. Data as of ',
      when,
      ` (${relativeTime(f.fetchedAt, nowMs)}).`,
    );
  } else if (stale) {
    el.replaceChildren(
      `The latest refresh from ${f.provider ?? 'NASA'} has not come through, so these numbers may be out of date. Data as of `,
      when,
      ` (${relativeTime(f.fetchedAt, nowMs)}).`,
    );
  } else {
    el.replaceChildren('Data as of ', when, '.');
  }
}

/**
 * "Data: JPL Close Approach Data (NASA/JPL-Caltech), ..." with links, then
 * the pictures in the scene, if any.
 */
export function renderCredits(el: HTMLElement, sources: Source[], pictures: Source[] = []): void {
  el.replaceChildren();
  const list = (label: string, items: Source[]): void => {
    el.append(label);
    items.forEach((source, i) => {
      if (i) el.append(' and ');
      el.append(h('a', { href: source.url, rel: 'noopener' }, source.name), ` (${source.credit})`);
    });
    el.append('.');
  };
  list('Data: ', sources);
  if (pictures.length) list(' Pictures: ', pictures);
}

/** A collapsed plain-language explainer. */
export function explainer(entry: GlossaryEntry, summary = entry.term): HTMLDetailsElement {
  return h(
    'details',
    { class: 'explain' },
    h('summary', null, summary),
    h(
      'div',
      { class: 'explain__body' },
      h('p', null, entry.body),
      h('p', { class: 'muted' }, h('a', { href: entry.source, rel: 'noopener' }, 'Source')),
    ),
  );
}

export function linkRepo(): void {
  for (const a of document.querySelectorAll<HTMLAnchorElement>('#repo-link')) a.href = REPO_URL;
}

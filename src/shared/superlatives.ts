// "Closest this week" and friends. Shown as labels in the list, the detail
// panel and the tour, so the logic lives in one place.
import type { Flyby } from './types.ts';

export type Superlative = 'closest' | 'largest' | 'fastest';

export const SUPERLATIVE_LABEL: Record<Superlative, string> = {
  closest: 'Closest this week',
  largest: 'Largest this week',
  fastest: 'Fastest this week',
};

/** A single size for ranking and comparisons: the middle of the range. */
export function typicalDiameterM(f: Flyby): number | null {
  if (f.diameterMinM === null || f.diameterMaxM === null) return null;
  return Math.sqrt(f.diameterMinM * f.diameterMaxM);
}

const best = (flybys: Flyby[], score: (f: Flyby) => number | null): Flyby | null => {
  let winner: Flyby | null = null;
  let top = -Infinity;
  for (const f of flybys) {
    const s = score(f);
    if (s !== null && s > top) {
      top = s;
      winner = f;
    }
  }
  return winner;
};

export interface Superlatives {
  closest: Flyby | null;
  largest: Flyby | null;
  fastest: Flyby | null;
}

export function findSuperlatives(flybys: Flyby[]): Superlatives {
  return {
    closest: best(flybys, (f) => -f.missKm),
    largest: best(flybys, typicalDiameterM),
    fastest: best(flybys, (f) => f.speedKms),
  };
}

/** The superlatives one flyby holds, in display order. */
export function superlativesOf(id: string, s: Superlatives): Superlative[] {
  return (['closest', 'largest', 'fastest'] as const).filter((k) => s[k]?.id === id);
}

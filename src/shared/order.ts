// Sorting plain text that has no language in it: ISO timestamps, dates, ids.
//
// `localeCompare` is wrong for these and slow on first use: it sets up the
// language-aware collator, which cost about 5 ms of a cold cron run's 10 ms
// CPU allowance on the free plan. ISO timestamps in one format sort
// correctly character by character, which is what these do.

/** Oldest first, "A" before "B". For `Array.prototype.sort`. */
export const ascending = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Newest first. For `Array.prototype.sort`. */
export const descending = (a: string, b: string): number => ascending(b, a);

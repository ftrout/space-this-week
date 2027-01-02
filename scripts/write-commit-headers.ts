// Writes dist/_headers so Cloudflare can stamp X-Commit on static pages and
// files without invoking the Worker. The Worker adds the same header on /api/*.
//
// COMMIT_SHA comes from the environment at build time. Unset or blank, the
// value is "dev".
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export const COMMIT_FALLBACK = 'dev';

export function commitHeaderValue(raw: string | undefined): string {
  const value = raw?.trim();
  return value ? value : COMMIT_FALLBACK;
}

export function headersFile(sha: string): string {
  return `/*\n  X-Commit: ${sha}\n`;
}

async function main(): Promise<void> {
  const sha = commitHeaderValue(process.env.COMMIT_SHA);
  const dist = resolve(import.meta.dirname, '..', 'dist');
  await mkdir(dist, { recursive: true });
  await writeFile(resolve(dist, '_headers'), headersFile(sha));
}

const entry = process.argv[1];
if (entry && import.meta.filename === resolve(entry)) {
  await main();
}

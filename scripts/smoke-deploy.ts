// Post-deploy smoke check. GET each path on a base URL until every one is
// healthy, or the time budget runs out.
//
//   node scripts/smoke-deploy.ts --base https://spacethisweek.live --budget 300 / /api/summary
//   node scripts/smoke-deploy.ts --base https://www.spacethisweek.live --budget 300 \
//     --redirect-to https://spacethisweek.live / /api/summary
//
// A 200 is healthy. When --redirect-to is set, a 301/302/303/307/308 is also
// healthy if Location is that origin plus the same path, and that URL returns
// 200. When --commit is set, every 200 must also carry X-Commit equal to that
// value. Any other status, a missing or wrong X-Commit, a redirect somewhere
// else, or a destination that is not 200, is retried until the budget ends.
import { resolve } from 'node:path';

export {};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const REQUEST_TIMEOUT_MS = 20_000;

export type SmokeOptions = {
  base: string;
  budgetSeconds: number;
  paths: string[];
  redirectTo?: string;
  /** When set, a healthy 200 must carry this value in X-Commit. */
  commit?: string;
  retryMs?: number;
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
};

export type ProbeResult = {
  ok: boolean;
  status: string;
  detail: string;
};

function originOf(url: string): string {
  return new URL(url).origin;
}

function joinUrl(base: string, path: string): string {
  return new URL(path, base.endsWith('/') ? base : `${base}/`).href;
}

async function getManual(
  url: string,
  fetchImpl: typeof fetch,
): Promise<{ status: number; location: string | null; commit: string | null } | { error: string }> {
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    await response.body?.cancel();
    return {
      status: response.status,
      location: response.headers.get('location'),
      commit: response.headers.get('x-commit'),
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

function commitProblem(
  url: string,
  commit: string | null,
  expected: string | undefined,
): string | null {
  if (expected === undefined) return null;
  if (commit === expected) return null;
  const got = commit === null ? '(missing)' : commit;
  return `GET ${url} -> 200 X-Commit: ${got} (expected ${expected})`;
}

function expectedDestination(redirectTo: string, path: string): string {
  return joinUrl(redirectTo, path);
}

function resolveLocation(requestUrl: string, location: string): string | null {
  try {
    return new URL(location, requestUrl).href;
  } catch {
    return null;
  }
}

export async function probePath(
  base: string,
  path: string,
  redirectTo: string | undefined,
  fetchImpl: typeof fetch,
  commit?: string,
): Promise<ProbeResult> {
  const url = joinUrl(base, path);
  const first = await getManual(url, fetchImpl);
  if ('error' in first) {
    return { ok: false, status: '000', detail: `GET ${url} -> error: ${first.error}` };
  }

  if (first.status === 200) {
    const mismatch = commitProblem(url, first.commit, commit);
    if (mismatch) return { ok: false, status: '200', detail: mismatch };
    return { ok: true, status: '200', detail: `GET ${url} -> 200` };
  }

  if (!redirectTo || !REDIRECT_STATUSES.has(first.status)) {
    return { ok: false, status: String(first.status), detail: `GET ${url} -> ${first.status}` };
  }

  if (!first.location) {
    return {
      ok: false,
      status: String(first.status),
      detail: `GET ${url} -> ${first.status} (no Location header)`,
    };
  }

  const destination = resolveLocation(url, first.location);
  const expected = expectedDestination(redirectTo, path);
  if (!destination || destination !== expected) {
    return {
      ok: false,
      status: String(first.status),
      detail: `GET ${url} -> ${first.status} Location: ${first.location} (expected ${expected})`,
    };
  }

  const second = await getManual(destination, fetchImpl);
  if ('error' in second) {
    return {
      ok: false,
      status: '000',
      detail: `GET ${url} -> ${first.status} Location: ${destination}; GET ${destination} -> error: ${second.error}`,
    };
  }

  if (second.status === 200) {
    const mismatch = commitProblem(destination, second.commit, commit);
    if (mismatch) {
      return {
        ok: false,
        status: '200',
        detail: `GET ${url} -> ${first.status} Location: ${destination}; ${mismatch}`,
      };
    }
    return {
      ok: true,
      status: '200',
      detail: `GET ${url} -> ${first.status} Location: ${destination}; GET ${destination} -> 200`,
    };
  }

  return {
    ok: false,
    status: String(second.status),
    detail: `GET ${url} -> ${first.status} Location: ${destination}; GET ${destination} -> ${second.status}`,
  };
}

export async function smokeDeploy(options: SmokeOptions): Promise<boolean> {
  const retryMs = options.retryMs ?? 10_000;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
  const log = options.log ?? console.log;
  const start = now();
  let attempt = 1;
  let lastStatus = '000';

  if (options.redirectTo) originOf(options.redirectTo);
  originOf(options.base);

  while (true) {
    let pending = false;
    for (const path of options.paths) {
      const result = await probePath(
        options.base,
        path,
        options.redirectTo,
        fetchImpl,
        options.commit,
      );
      log(`${result.detail} (attempt ${attempt})`);
      lastStatus = result.status;
      if (!result.ok) pending = true;
    }
    if (!pending) return true;

    const elapsed = Math.floor((now() - start) / 1000);
    if (elapsed >= options.budgetSeconds) {
      log(
        `::error::Smoke check failed for ${options.base} after ${elapsed}s (last status ${lastStatus}).`,
      );
      return false;
    }
    attempt += 1;
    await sleep(retryMs);
  }
}

function readFlag(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  return args[index + 1];
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const base = readFlag(args, '--base');
  const budgetRaw = readFlag(args, '--budget');
  const redirectTo = readFlag(args, '--redirect-to');
  const retryRaw = readFlag(args, '--retry-ms');
  const commit = readFlag(args, '--commit');
  const flagValues = new Set(
    ['--base', '--budget', '--redirect-to', '--retry-ms', '--commit']
      .map((flag) => readFlag(args, flag))
      .filter((value): value is string => value !== undefined),
  );
  const paths = args.filter((arg) => !arg.startsWith('--') && !flagValues.has(arg));

  if (!base || !budgetRaw || paths.length === 0) {
    console.error(
      'Usage: node scripts/smoke-deploy.ts --base URL --budget SECONDS [--redirect-to URL] [--retry-ms MS] [--commit SHA] PATH [PATH...]',
    );
    process.exit(1);
  }

  const budgetSeconds = Number(budgetRaw);
  const retryMs = retryRaw === undefined ? 10_000 : Number(retryRaw);
  if (
    !Number.isFinite(budgetSeconds) ||
    budgetSeconds < 0 ||
    !Number.isFinite(retryMs) ||
    retryMs < 0
  ) {
    console.error('Budget and retry interval must be non-negative numbers.');
    process.exit(1);
  }

  const ok = await smokeDeploy({
    base,
    budgetSeconds,
    paths,
    ...(redirectTo ? { redirectTo } : {}),
    ...(commit ? { commit } : {}),
    retryMs,
  });
  process.exit(ok ? 0 : 1);
}

const entry = process.argv[1];
if (entry && import.meta.filename === resolve(entry)) {
  await main();
}

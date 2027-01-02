// Worker responses: /api/* from KV, anything else that reached this code from
// the static assets. X-Commit is added here. Static files that never invoke
// the Worker get the same header from dist/_headers.
import { type Env } from './env.ts';
import { handleApi } from './routes.ts';

/** Local runs, and any deploy that did not pass COMMIT_SHA. */
export const COMMIT_FALLBACK = 'dev';

export function commitSha(env: Env): string {
  const value = env.COMMIT_SHA?.trim();
  return value ? value : COMMIT_FALLBACK;
}

/** Copy the response so the header can be set even when asset headers are immutable. */
export function withCommitHeader(response: Response, sha: string): Response {
  const headers = new Headers(response.headers);
  headers.set('X-Commit', sha);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function handleFetch(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  const response = pathname.startsWith('/api/')
    ? await handleApi(request, env)
    : env.ASSETS
      ? await env.ASSETS.fetch(request)
      : new Response('Not found', { status: 404 });
  return withCommitHeader(response, commitSha(env));
}

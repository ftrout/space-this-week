// One Worker: static assets are served by Cloudflare before this code runs,
// so `fetch` only ever sees /api/* and a few misses (see `run_worker_first`
// in wrangler.jsonc). Every response this code returns carries X-Commit.
// Pages and other static files get the same header from dist/_headers.
// `scheduled` refreshes the cache.
import { realDeps, type Env } from './env.ts';
import { handleFetch } from './fetch.ts';
import { runScheduled } from './jobs.ts';

export default {
  fetch(request, env): Promise<Response> {
    return handleFetch(request, env);
  },

  scheduled(controller, env, ctx): void {
    ctx.waitUntil(runScheduled(env, realDeps, controller.scheduledTime, controller.cron));
  },
} satisfies ExportedHandler<Env>;

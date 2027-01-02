// One Worker: it runs first on every request (see `run_worker_first` in
// wrangler.jsonc), adds X-Commit, then serves /api/* itself and passes every
// other path to the static assets. `scheduled` refreshes the cache.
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

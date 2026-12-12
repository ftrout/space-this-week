// One Worker: static assets are served by Cloudflare before this code runs,
// so `fetch` only ever sees /api/* (see `run_worker_first` in wrangler.jsonc),
// and `scheduled` refreshes the cache.
import { realDeps, type Env } from './env.ts';
import { runScheduled } from './jobs.ts';
import { handleApi } from './routes.ts';

export default {
  fetch(request, env): Promise<Response> {
    return handleApi(request, env);
  },

  scheduled(controller, env, ctx): void {
    ctx.waitUntil(runScheduled(env, realDeps, controller.scheduledTime, controller.cron));
  },
} satisfies ExportedHandler<Env>;

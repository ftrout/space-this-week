// Runs the Worker's scheduled handler on a local `wrangler dev`, the same way
// Cloudflare's cron trigger does in production.
//
//   npm run cron                 run whatever the current 10-minute slot holds
//   npm run cron -- asteroids    run one job by name (see src/worker/schedule.ts)
//   npm run cron -- sentry --port 8787
//
// Uses Wrangler's local endpoint /cdn-cgi/handler/scheduled. A plain
// /__scheduled does not work here because the Worker passes every path
// outside /api/* to static assets.
export {}; // top-level await needs this file to be a module

const args = process.argv.slice(2);
const portFlag = args.indexOf('--port');
const port = portFlag >= 0 ? args[portFlag + 1] : '8787';
// The first argument that is neither a flag nor the value of --port.
const portValueAt = portFlag >= 0 ? portFlag + 1 : -1;
const job = args.find((arg, i) => !arg.startsWith('--') && i !== portValueAt);

const url = new URL(`http://127.0.0.1:${port}/cdn-cgi/handler/scheduled`);
if (job) url.searchParams.set('cron', `job:${job}`);

try {
  const response = await fetch(url);
  const text = (await response.text()).trim();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 200)}`);
  console.log(`Triggered ${job ?? 'the current slot'} on port ${port}: ${text}`);
  console.log('The result is in the `npm run dev` output, on the line starting {"event":"refresh"');
} catch (error) {
  console.error(`Could not reach the local Worker on port ${port}. Is \`npm run dev\` running?`);
  console.error(String(error));
  process.exit(1);
}

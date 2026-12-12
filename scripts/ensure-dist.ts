// `wrangler dev` refuses to start when the assets directory is missing.
// In dev the frontend comes from Vite, so an empty folder is enough.
import { mkdirSync } from 'node:fs';

mkdirSync(new URL('../dist', import.meta.url), { recursive: true });

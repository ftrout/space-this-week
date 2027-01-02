import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { smokeDeploy } from '../../scripts/smoke-deploy.ts';

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

const servers: Array<ReturnType<typeof createServer>> = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        }),
    ),
  );
});

async function listen(handler: Handler): Promise<string> {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('server has no port');
  return `http://127.0.0.1:${address.port}`;
}

function send(res: ServerResponse, status: number, headers: Record<string, string> = {}): void {
  res.writeHead(status, headers);
  res.end();
}

async function runSmoke(
  base: string,
  paths: string[],
  redirectTo?: string,
  commit?: string,
): Promise<{ ok: boolean; lines: string[] }> {
  const lines: string[] = [];
  const ok = await smokeDeploy({
    base,
    budgetSeconds: 0,
    paths,
    retryMs: 0,
    log: (line) => lines.push(line),
    ...(redirectTo ? { redirectTo } : {}),
    ...(commit ? { commit } : {}),
  });
  return { ok, lines };
}

describe('deploy smoke check', () => {
  it('passes when every path returns 200', async () => {
    const base = await listen((req, res) => {
      if (req.url === '/' || req.url === '/api/summary') send(res, 200);
      else send(res, 404);
    });
    const result = await runSmoke(base, ['/', '/api/summary']);
    expect(result.ok).toBe(true);
    expect(result.lines.join('\n')).toContain('-> 200');
  });

  it('accepts a www redirect to the apex when the destination is healthy', async () => {
    const apex = await listen((req, res) => {
      if (req.url === '/' || req.url === '/api/summary') send(res, 200);
      else send(res, 404);
    });
    const www = await listen((req, res) => {
      send(res, 301, { Location: `${apex}${req.url ?? '/'}` });
    });
    const result = await runSmoke(www, ['/', '/api/summary'], apex);
    expect(result.ok).toBe(true);
    expect(result.lines.join('\n')).toContain(`Location: ${apex}/`);
    expect(result.lines.join('\n')).toContain(`GET ${apex}/api/summary -> 200`);
  });

  it('still passes when www itself returns 200', async () => {
    const www = await listen((_req, res) => send(res, 200));
    const result = await runSmoke(www, ['/', '/api/summary'], 'https://spacethisweek.live');
    expect(result.ok).toBe(true);
  });

  it('fails when the site returns an unhealthy status', async () => {
    const base = await listen((_req, res) => send(res, 503));
    const result = await runSmoke(base, ['/', '/api/summary']);
    expect(result.ok).toBe(false);
    expect(result.lines.join('\n')).toContain('-> 503');
    expect(result.lines.join('\n')).toContain('Smoke check failed');
    expect(result.lines.join('\n')).toContain('last status 503');
  });

  it('fails when www redirects somewhere unexpected', async () => {
    const www = await listen((_req, res) => {
      send(res, 301, { Location: 'https://example.com/' });
    });
    const result = await runSmoke(www, ['/'], 'https://spacethisweek.live');
    expect(result.ok).toBe(false);
    expect(result.lines.join('\n')).toContain('Location: https://example.com/');
    expect(result.lines.join('\n')).toContain('expected https://spacethisweek.live/');
  });

  it('fails when www redirects to the apex but the apex is down', async () => {
    const apex = await listen((_req, res) => send(res, 503));
    const www = await listen((req, res) => {
      send(res, 301, { Location: `${apex}${req.url ?? '/'}` });
    });
    const result = await runSmoke(www, ['/'], apex);
    expect(result.ok).toBe(false);
    expect(result.lines.join('\n')).toContain(`GET ${apex}/ -> 503`);
    expect(result.lines.join('\n')).toContain('last status 503');
  });

  it('fails a 301 on a host that is not allowed to redirect', async () => {
    const apex = await listen((_req, res) => {
      send(res, 301, { Location: 'https://www.spacethisweek.live/' });
    });
    const result = await runSmoke(apex, ['/']);
    expect(result.ok).toBe(false);
    expect(result.lines.join('\n')).toContain('-> 301');
  });

  it('passes when every 200 carries the expected X-Commit', async () => {
    const sha = 'e4420a686f0a1a5251ca945da6329c4c7ae2548b';
    const base = await listen((_req, res) => send(res, 200, { 'X-Commit': sha }));
    const result = await runSmoke(base, ['/', '/api/summary'], undefined, sha);
    expect(result.ok).toBe(true);
  });

  it('fails when X-Commit is missing or does not match the deployed commit', async () => {
    const sha = 'e4420a686f0a1a5251ca945da6329c4c7ae2548b';
    const missing = await listen((_req, res) => send(res, 200));
    const missingResult = await runSmoke(missing, ['/'], undefined, sha);
    expect(missingResult.ok).toBe(false);
    expect(missingResult.lines.join('\n')).toContain('X-Commit: (missing)');
    expect(missingResult.lines.join('\n')).toContain(`expected ${sha}`);

    const wrong = await listen((_req, res) => send(res, 200, { 'X-Commit': 'dev' }));
    const wrongResult = await runSmoke(wrong, ['/api/summary'], undefined, sha);
    expect(wrongResult.ok).toBe(false);
    expect(wrongResult.lines.join('\n')).toContain('X-Commit: dev');
  });

  it('checks X-Commit on the apex after a www redirect', async () => {
    const sha = 'e4420a686f0a1a5251ca945da6329c4c7ae2548b';
    const apex = await listen((_req, res) => send(res, 200, { 'X-Commit': sha }));
    const www = await listen((req, res) => {
      send(res, 301, { Location: `${apex}${req.url ?? '/'}` });
    });
    const result = await runSmoke(www, ['/'], apex, sha);
    expect(result.ok).toBe(true);

    const bare = await listen((_req, res) => send(res, 200));
    const bareWww = await listen((req, res) => {
      send(res, 301, { Location: `${bare}${req.url ?? '/'}` });
    });
    const failed = await runSmoke(bareWww, ['/'], bare, sha);
    expect(failed.ok).toBe(false);
    expect(failed.lines.join('\n')).toContain('X-Commit: (missing)');
  });
});

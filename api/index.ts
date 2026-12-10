import type { IncomingMessage, ServerResponse } from 'node:http';
import { app } from '../server/src/app.js';
import { initDatabase } from '../server/src/db/index.js';
import { ensureSeeded } from '../server/src/db/repository.js';

/**
 * Vercel Serverless Function entrypoint handling all `/api/*` requests.
 * Ensures DB initialization and single-flight seeding finish before Express
 * handles the route, and resolves cleanly once the HTTP response finishes.
 */
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  await initDatabase();
  await ensureSeeded();

  await new Promise<void>((resolve) => {
    const done = () => resolve();
    res.once('finish', done);
    res.once('close', done);
    app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
  });
}

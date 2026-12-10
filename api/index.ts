import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/src/app';
import { initDatabase } from '../server/src/db';

const app = createApp();
let readyPromise: Promise<unknown> | null = null;

function ensureInitialized(): Promise<unknown> {
  if (!readyPromise) {
    readyPromise = initDatabase().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

/**
 * Vercel Serverless Function entrypoint handling all `/api/*` requests.
 * Lazily initializes PostgreSQL/Memory storage once per warm serverless instance
 * and resolves only after the Express response finishes.
 */
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  await ensureInitialized();
  await new Promise<void>((resolve) => {
    const done = () => resolve();
    res.once('finish', done);
    res.once('close', done);
    app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
  });
}

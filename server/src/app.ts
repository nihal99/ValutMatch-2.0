import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import multer from 'multer';
import { attachAuthUser } from './middleware/auth.js';
import { adminRouter } from './routes/adminRoutes.js';
import { authRouter } from './routes/authRoutes.js';
import { itemRouter } from './routes/itemRoutes.js';
import { lostRouter } from './routes/lostRoutes.js';
import { telemetryRouter } from './routes/telemetryRoutes.js';

/**
 * Builds and configures the Express application without binding a network port,
 * enabling clean Supertest integration testing and production startup.
 */
export function createApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: [
            "'self'",
            'data:',
            'blob:',
            'https://*.tile.openstreetmap.org',
            'https://*.google.com',
            'https://*.googleapis.com',
            'https://*.gstatic.com',
          ],
          frameSrc: ["'self'", 'https://www.google.com'],
          connectSrc: ["'self'", 'https://*.supabase.co', 'https://maps.googleapis.com'],
          fontSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '8mb' }));
  app.use(express.urlencoded({ extended: true, limit: '8mb' }));
  app.use(attachAuthUser);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'VaultMatch AI API' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/items', itemRouter);
  app.use('/api/telemetry', telemetryRouter);
  app.use('/api', lostRouter);
  app.use('/api', adminRouter);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Serve built Vite static bundle in standalone Node production (Vercel CDN serves dist/client directly)
  const clientDistDir = path.resolve(process.cwd(), 'dist/client');
  const clientIndexFile = path.join(clientDistDir, 'index.html');
  if (
    process.env.NODE_ENV !== 'test' &&
    !process.env.VERCEL &&
    fs.existsSync(clientIndexFile)
  ) {
    app.use(express.static(clientDistDir));
    app.get('*', (_req, res) => {
      res.sendFile(clientIndexFile);
    });
  }

  // Centralized error & Multer validation handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'Image exceeds the 5MB maximum upload limit.' });
        return;
      }
      res.status(400).json({ error: `Upload validation error: ${err.message}` });
      return;
    }

    if (err instanceof Error && err.message.includes('Unsupported file type')) {
      res.status(400).json({ error: err.message });
      return;
    }

    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

export const app = createApp();

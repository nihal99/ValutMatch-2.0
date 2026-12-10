import { Router } from 'express';
import type { EnvironmentId } from '../../../shared/venues.js';
import { APP_CONFIG } from '../config.js';
import { getDbMode, getRepo } from '../db/index.js';
import { computeTelemetrySummary } from '../db/repository.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';

export const telemetryRouter = Router();

telemetryRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const repo = getRepo();
  const envParam = req.query.environmentId as string | undefined;
  const environmentId: EnvironmentId | undefined =
    envParam === 'campus' || envParam === 'transit' || envParam === 'event'
      ? envParam
      : undefined;

  const [summary, ledger] = await Promise.all([
    computeTelemetrySummary(repo, environmentId, req.user?.id),
    repo.listDeliveryLedger(environmentId),
  ]);

  res.json({
    telemetry: summary,
    ledger,
    system: {
      geminiConfigured: APP_CONFIG.isGeminiConfigured,
      engineMode: APP_CONFIG.isGeminiConfigured ? 'gemini-2.5-flash' : 'simulation',
      dbMode: getDbMode(),
    },
  });
});

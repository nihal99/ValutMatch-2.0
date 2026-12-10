import { APP_CONFIG } from './config.js';
import { createApp } from './app.js';
import { initDatabase } from './db/index.js';

async function bootstrap(): Promise<void> {
  const { mode } = await initDatabase();
  const app = createApp();

  app.listen(APP_CONFIG.port, () => {
    console.log(
      `[VaultMatch AI] Server running on http://localhost:${APP_CONFIG.port} | DB=${mode} | Gemini=${
        APP_CONFIG.isGeminiConfigured ? 'LIVE' : 'SIMULATION_FALLBACK'
      }`,
    );
  });
}

bootstrap().catch((err) => {
  console.error('[VaultMatch AI] Failed to start server:', err);
  process.exit(1);
});

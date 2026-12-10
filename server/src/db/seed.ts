import { closeDatabase, initDatabase } from './index.js';
import { seedDatabase } from './seedData.js';

async function runSeed(): Promise<void> {
  const { repo, mode } = await initDatabase();
  const result = await seedDatabase(repo);
  console.log(
    `[VaultMatch Seed] Storage mode="${mode}" | Idempotent run complete (newly inserted rows: ${result.inserted}).`,
  );
  await closeDatabase();
}

runSeed().catch((err) => {
  console.error('[VaultMatch Seed] Failed:', err);
  process.exit(1);
});

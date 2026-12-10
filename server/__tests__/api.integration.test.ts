import http from 'node:http';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import vercelHandler from '../../api/index.js';
import { createApp } from '../src/app.js';
import { initDatabase } from '../src/db/index.js';
import {
  MemoryVaultRepository,
  ensureSeeded,
  resetSeedGuardForTests,
} from '../src/db/repository.js';

describe('VaultMatch AI API Integration Tests', () => {
  const app = createApp();

  beforeEach(async () => {
    await initDatabase({ forceMemory: true });
  });

  it('GET /api/items enforces zero-knowledge DTO isolation (zero leakage of hiddenDetails, recoveryPin, or HIGH rawImageUrl)', async () => {
    const res = await request(app).get('/api/items').expect(200);
    expect(Array.isArray(res.body.items)).toBe(true);
    expect(res.body.items.length).toBeGreaterThan(0);

    for (const item of res.body.items) {
      expect(item.hiddenDetails).toBeUndefined();
      expect(item.recoveryPin).toBeUndefined();
      if (item.sensitivityLevel === 'HIGH') {
        expect(item.imageUrl).toBeNull();
        expect(item.isImageSealed).toBe(true);
      }
    }
  });

  it('POST /api/webhook/bot ingests Telegram/WhatsApp item and validates malformed payloads with 400', async () => {
    await request(app)
      .post('/api/webhook/bot')
      .send({ channel: 'TELEGRAM_BOT', environmentId: 'invalid-env' })
      .expect(400);

    const okRes = await request(app)
      .post('/api/webhook/bot')
      .send({
        channel: 'TELEGRAM_BOT',
        environmentId: 'campus',
        zoneId: 'library',
        senderHandle: 'patrol_unit_1',
        messageText: 'Found silver Sony headphones near Library study tables',
        mockPhotoCategory: 'Electronics',
      })
      .expect(201);

    expect(okRes.body.item.sourceChannel).toBe('TELEGRAM_BOT');
    expect(okRes.body.item.hiddenDetails).toBeUndefined();
    expect(okRes.body.item.recoveryPin).toBeUndefined();
  });

  it('POST /api/lost rejects malformed payloads with 400 and succeeds when authenticated', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/demo').send({ role: 'USER' }).expect(200);

    await agent
      .post('/api/lost')
      .send({
        environmentId: 'campus',
        zoneId: 'library',
        title: 'ab',
        description: 'short',
      })
      .expect(400);

    const created = await agent
      .post('/api/lost')
      .send({
        environmentId: 'campus',
        zoneId: 'library',
        title: 'Apple MacBook Pro Space Gray',
        description: 'Space Gray Apple MacBook Pro 14 with NASA Mars sticker and clear matte case',
        lostTimestamp: new Date(Date.now() - 8 * 3_600_000).toISOString(),
        brandHint: 'Apple',
        colorHint: 'Space Gray',
        uniqueMarkHint: 'NASA Mars sticker',
      })
      .expect(201);

    expect(created.body.report.status).toBe('MATCHED');
    expect(created.body.matches.length).toBeGreaterThan(0);
  });

  it('GET /api/admin/vault enforces 401 unauthenticated and 403 for non-admin users, allowing ADMIN access', async () => {
    await request(app).get('/api/admin/vault').expect(401);

    const studentAgent = request.agent(app);
    await studentAgent.post('/api/auth/demo').send({ role: 'USER' }).expect(200);
    await studentAgent.get('/api/admin/vault').expect(403);

    const adminAgent = request.agent(app);
    await adminAgent.post('/api/auth/demo').send({ role: 'ADMIN' }).expect(200);
    const adminRes = await adminAgent.get('/api/admin/vault').expect(200);
    expect(Array.isArray(adminRes.body.items)).toBe(true);
    expect(adminRes.body.items[0].hiddenDetails).toBeDefined();
  });

  it('Enforces 3-attempt Gatekeeper limit and completes full End-to-End Recovery + Handover PIN + Karma flow', async () => {
    const studentAgent = request.agent(app);
    await studentAgent.post('/api/auth/demo').send({ role: 'USER' }).expect(200);

    // 3 wrong attempts on Bottle item should exhaust attempts, 4th returns 429
    for (let i = 0; i < 3; i += 1) {
      const failRes = await studentAgent
        .post('/api/items/item-campus-bottle-03/verify')
        .send({ answers: ['Wrong Brand', 'Wrong Color', 'Wrong Sticker'] })
        .expect(200);
      expect(failRes.body.attempt.verdict).toBe('REJECTED');
    }

    await studentAgent
      .post('/api/items/item-campus-bottle-03/verify')
      .send({ answers: ['Hydro Flask', 'Teal', 'Robotics sticker'] })
      .expect(429);

    // Approved claim on MacBook unlocks Recovery Pass and completes 6-digit PIN handover
    const verifyRes = await studentAgent
      .post('/api/items/item-campus-macbook-01/verify')
      .send({
        answers: [
          'Apple Space Gray',
          'Clear matte hardshell case',
          'NASA Mars sticker on top corner',
        ],
      })
      .expect(200);
    expect(verifyRes.body.approved).toBe(true);

    const passRes = await studentAgent
      .get('/api/items/item-campus-macbook-01/recovery-pass')
      .expect(200);
    expect(passRes.body.recoveryPin).toMatch(/^\d{6}$/);

    // Invalid PIN rejected
    await studentAgent
      .post('/api/items/item-campus-macbook-01/handover')
      .send({ pin: '000000' })
      .expect(400);

    // Valid PIN completes delivery and awards +50 Karma
    const handoverRes = await studentAgent
      .post('/api/items/item-campus-macbook-01/handover')
      .send({ pin: passRes.body.recoveryPin })
      .expect(200);

    expect(handoverRes.body.item.status).toBe('RECOVERED');
    expect(handoverRes.body.karmaAwarded).toBe(50);
  });

  it('Enforces Multer MIME upload security, Masked Chat isolation, and Admin Manual Review workflow', async () => {
    const studentAgent = request.agent(app);
    await studentAgent.post('/api/auth/demo').send({ role: 'USER' }).expect(200);

    // Reject disallowed MIME type
    await studentAgent
      .post('/api/items')
      .field('environmentId', 'campus')
      .field('zoneId', 'library')
      .field('finderNotes', 'Suspicious non-image file')
      .attach('photo', Buffer.from('hello world'), {
        filename: 'evil.txt',
        contentType: 'text/plain',
      })
      .expect(400);

    // Accept valid PNG upload & strip private fields
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const uploadRes = await studentAgent
      .post('/api/items')
      .field('environmentId', 'campus')
      .field('zoneId', 'library')
      .field('finderNotes', 'Found black Sony headphones near Library quiet wing')
      .attach('photo', pngHeader, { filename: 'headphones.png', contentType: 'image/png' })
      .expect(201);

    expect(uploadRes.body.item.hiddenDetails).toBeUndefined();
    expect(uploadRes.body.item.recoveryPin).toBeUndefined();

    // Masked Chat blocked for non-party on MacBook item
    await studentAgent.get('/api/items/item-campus-macbook-01/messages').expect(403);

    // Masked Chat allowed for Approved Owner on Wallet item
    const chatRes = await studentAgent
      .post('/api/items/item-campus-wallet-02/messages')
      .send({ body: 'On my way to Student Union safety desk!' })
      .expect(201);
    expect(chatRes.body.message.senderAlias).toContain('Verified Owner');

    // Admin approves pending manual-review claim
    const adminAgent = request.agent(app);
    await adminAgent.post('/api/auth/demo').send({ role: 'ADMIN' }).expect(200);
    const reviewRes = await adminAgent
      .post('/api/admin/claims/claim-seed-manual-review-01/review')
      .send({ decision: 'APPROVE', note: 'Verified sticker photo matches' })
      .expect(200);
    expect(reviewRes.body.claim.verdict).toBe('APPROVED');
    expect(reviewRes.body.claim.reviewedByAdmin).toBe(true);
  });

  it('Vercel serverless handler (api/index.ts) serves /api/health and /api/items with X-Forwarded-For trust proxy enabled', async () => {
    const server = http.createServer((req, res) => {
      void vercelHandler(req, res);
    });

    const healthRes = await request(server)
      .get('/api/health')
      .set('X-Forwarded-For', '203.0.113.10')
      .expect(200);
    expect(healthRes.body.status).toBe('ok');

    const itemsRes = await request(server)
      .get('/api/items')
      .set('X-Forwarded-For', '203.0.113.10')
      .expect(200);
    expect(itemsRes.body.items.length).toBeGreaterThan(0);
    expect(itemsRes.body.items[0].hiddenDetails).toBeUndefined();
    expect(itemsRes.body.items[0].recoveryPin).toBeUndefined();
  });

  it('Synchronously pre-populates MemoryVaultRepository on cold start and caches ensureSeeded() single-flight promise', async () => {
    const coldRepo = new MemoryVaultRepository();
    const [items, reports, student] = await Promise.all([
      coldRepo.listFoundItems(),
      coldRepo.listLostReports(),
      coldRepo.findUserById('user-student-1'),
    ]);
    expect(items.length).toBe(8);
    expect(reports.length).toBe(4);
    expect(student?.email).toBe('alex.rivera@university.edu');

    resetSeedGuardForTests();
    const p1 = ensureSeeded();
    const p2 = ensureSeeded();
    expect(p1).toBe(p2);
    await p1;
  });
});

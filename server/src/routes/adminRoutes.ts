import crypto from 'node:crypto';
import { Router } from 'express';
import type { ItemCategory } from '../../../shared/schema.js';
import { buildVaultPlaceholderSvg, toPublicVaultDTO } from '../../../shared/security.js';
import { adminReviewSchema, botWebhookSchema } from '../../../shared/validation.js';
import { getVenueZone } from '../../../shared/venues.js';
import { getRepo } from '../db/index.js';
import {
  requireAdmin,
  verificationRateLimiter,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { analyzeFoundItemWithAI } from '../services/geminiService.js';
import { matchNewFoundItemAgainstLostReports } from '../services/matchingService.js';

export const adminRouter = Router();

/**
 * Security Desk Admin Console: unredacted vault & manual-review claim queue.
 */
adminRouter.get('/admin/vault', requireAdmin, async (_req: AuthenticatedRequest, res) => {
  const repo = getRepo();
  const [items, claims, lostReports] = await Promise.all([
    repo.listFoundItems(),
    repo.listAllClaimAttempts(),
    repo.listLostReports(),
  ]);

  const pendingReviews = claims.filter((c) => c.verdict === 'MANUAL_REVIEW' && !c.reviewedByAdmin);

  res.json({
    items,
    claims,
    pendingReviews,
    lostReportsCount: lostReports.length,
  });
});

adminRouter.post(
  '/admin/claims/:claimId/review',
  requireAdmin,
  async (req: AuthenticatedRequest, res) => {
    const parsed = adminReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid review payload.' });
      return;
    }

    const repo = getRepo();
    const claim = await repo.findClaimAttemptById(String(req.params.claimId));
    if (!claim) {
      res.status(404).json({ error: 'Claim attempt not found.' });
      return;
    }

    const nextVerdict = parsed.data.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    const updatedClaim = await repo.updateClaimAttempt(claim.id, {
      verdict: nextVerdict,
      reviewedByAdmin: true,
      aiReasoning: `${claim.aiReasoning} · Security Desk Decision: ${nextVerdict}${
        parsed.data.note ? ` (${parsed.data.note})` : ''
      }`,
    });

    if (parsed.data.decision === 'APPROVE') {
      await repo.updateFoundItem(claim.foundItemId, {
        status: 'CLAIM_IN_PROGRESS',
        approvedOwnerId: claim.claimantId,
      });
    }

    res.json({ claim: updatedClaim });
  },
);

/**
 * Telegram / WhatsApp Bot Webhook Intake Endpoint.
 * Runs Agent 1 (Intake & Redaction) and Agent 2 (Spatio-Temporal Matching) automatically.
 */
adminRouter.post('/webhook/bot', verificationRateLimiter, async (req, res) => {
  const parsed = botWebhookSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid bot webhook payload.' });
    return;
  }

  const zone = getVenueZone(parsed.data.environmentId, parsed.data.zoneId);
  const analysis = await analyzeFoundItemWithAI({
    finderNotes: parsed.data.messageText,
    zoneName: zone.name,
    preferredCategory: parsed.data.mockPhotoCategory as ItemCategory | undefined,
  });

  const cleanHandle = parsed.data.senderHandle.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  const placeholderSvg = buildVaultPlaceholderSvg(
    analysis.publicSummary,
    `${parsed.data.channel} AUTO-REDACTED & VAULTED`,
    '#0B1220',
    '#34D399',
  );

  const repo = getRepo();
  const createdItem = await repo.createFoundItem({
    id: `item-bot-${crypto.randomUUID().slice(0, 8)}`,
    environmentId: parsed.data.environmentId,
    zoneId: zone.id,
    zoneName: zone.name,
    lat: zone.lat,
    lng: zone.lng,
    category: analysis.category,
    publicSummary: analysis.publicSummary,
    sensitivityLevel: analysis.sensitivityLevel,
    hiddenDetails: analysis.hiddenDetails,
    rawImageUrl: placeholderSvg,
    status: 'VAULTED',
    finderId: `bot-${cleanHandle || 'guest'}`,
    finderName: `${parsed.data.channel === 'TELEGRAM_BOT' ? 'Telegram' : 'WhatsApp'} Bot (${cleanHandle || 'Guest'})`,
    foundTimestamp: new Date(),
    recoveryPin: String(crypto.randomInt(100000, 1000000)),
    approvedOwnerId: null,
    deliveredAt: null,
    receivedBy: null,
    sourceChannel: parsed.data.channel,
    createdAt: new Date(),
  });

  const matches = await matchNewFoundItemAgainstLostReports(repo, createdItem);

  res.status(201).json({
    item: toPublicVaultDTO(createdItem, false),
    matchesTriggered: matches.length,
    channel: parsed.data.channel,
  });
});

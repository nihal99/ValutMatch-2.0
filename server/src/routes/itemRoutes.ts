import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { buildRecoveryCoordinationPlan } from '../../../shared/agents.js';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_CLAIM_ATTEMPTS,
  MAX_UPLOAD_BYTES,
  buildVaultPlaceholderSvg,
  canAttemptClaim,
  toPublicVaultDTO,
  validateHandoverPin,
  validateUploadFile,
} from '../../../shared/security.js';
import {
  claimVerifySchema,
  foundItemCreateSchema,
  handoverConfirmSchema,
  maskedMessageSchema,
} from '../../../shared/validation.js';
import { getVenueZone, type EnvironmentId } from '../../../shared/venues.js';
import { getRepo } from '../db/index.js';
import {
  requireAuth,
  verificationRateLimiter,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import {
  analyzeFoundItemWithAI,
  generateSecurityQuestionsWithAI,
  gradeAnswersWithAI,
} from '../services/geminiService.js';
import { matchNewFoundItemAgainstLostReports } from '../services/matchingService.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    if ((ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Only JPEG, PNG, and WebP images are allowed.'));
    }
  },
});

function generateSixDigitPin(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export const itemRouter = Router();

/**
 * GET /api/items — Zero-Knowledge Public Vault Listing.
 * Strictly passes every record through `toPublicVaultDTO` so `hiddenDetails`, `recoveryPin`,
 * and unapproved `HIGH`-sensitivity `rawImageUrl` are never leaked.
 */
itemRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const repo = getRepo();
  const envParam = req.query.environmentId as string | undefined;
  const environmentId: EnvironmentId | undefined =
    envParam === 'campus' || envParam === 'transit' || envParam === 'event'
      ? envParam
      : undefined;

  const categoryParam = req.query.category as string | undefined;
  const statusParam = req.query.status as string | undefined;
  const searchParam = String(req.query.search ?? '').trim().toLowerCase();

  let items = await repo.listFoundItems(environmentId);

  if (categoryParam && categoryParam !== 'ALL') {
    items = items.filter((item) => item.category === categoryParam);
  }
  if (statusParam && statusParam !== 'ALL') {
    items = items.filter((item) => item.status === statusParam);
  }
  if (searchParam) {
    items = items.filter(
      (item) =>
        item.publicSummary.toLowerCase().includes(searchParam) ||
        item.zoneName.toLowerCase().includes(searchParam) ||
        item.category.toLowerCase().includes(searchParam),
    );
  }

  const currentUserId = req.user?.id;
  const dtos = items.map((item) => {
    const isApprovedOwner =
      Boolean(currentUserId) &&
      (item.approvedOwnerId === currentUserId || req.user?.role === 'ADMIN');
    return toPublicVaultDTO(item, isApprovedOwner);
  });

  res.json({ items: dtos });
});

itemRouter.get('/:id', async (req: AuthenticatedRequest, res) => {
  const repo = getRepo();
  const item = await repo.findFoundItemById(String(req.params.id));
  if (!item) {
    res.status(404).json({ error: 'Vault item not found.' });
    return;
  }

  const isApprovedOwner =
    Boolean(req.user?.id) &&
    (item.approvedOwnerId === req.user?.id || req.user?.role === 'ADMIN');
  res.json({ item: toPublicVaultDTO(item, isApprovedOwner) });
});

itemRouter.post(
  '/',
  requireAuth,
  upload.single('photo'),
  async (req: AuthenticatedRequest, res) => {
    const parsed = foundItemCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid found item data.' });
      return;
    }

    let imageBase64: string | undefined;
    let imageMime: string | undefined;
    let rawImageUrl = '';

    if (req.file) {
      const fileCheck = validateUploadFile({
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        fileName: req.file.originalname,
      });
      if (!fileCheck.valid) {
        res.status(400).json({ error: fileCheck.error });
        return;
      }
      imageBase64 = req.file.buffer.toString('base64');
      imageMime = req.file.mimetype;
      rawImageUrl = `data:${req.file.mimetype};base64,${imageBase64}`;
    } else if (parsed.data.imageDataUrl) {
      const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(
        parsed.data.imageDataUrl,
      );
      if (!match) {
        res.status(400).json({ error: 'Invalid image data URL format. Use JPEG, PNG, or WebP.' });
        return;
      }
      const approxBytes = Math.ceil((match[2].length * 3) / 4);
      const check = validateUploadFile({ mimeType: match[1], sizeBytes: approxBytes });
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      imageMime = match[1];
      imageBase64 = match[2];
      rawImageUrl = parsed.data.imageDataUrl;
    }

    const zone = getVenueZone(parsed.data.environmentId, parsed.data.zoneId);
    const analysis = await analyzeFoundItemWithAI({
      imageBase64,
      mimeType: imageMime,
      finderNotes: parsed.data.finderNotes,
      fileName: req.file?.originalname,
      zoneName: zone.name,
    });

    if (!rawImageUrl) {
      rawImageUrl = buildVaultPlaceholderSvg(analysis.publicSummary);
    }

    const repo = getRepo();
    const newItemId = `item-${parsed.data.environmentId}-${crypto.randomUUID().slice(0, 8)}`;
    const createdItem = await repo.createFoundItem({
      id: newItemId,
      environmentId: parsed.data.environmentId,
      zoneId: zone.id,
      zoneName: zone.name,
      lat: parsed.data.lat ?? zone.lat,
      lng: parsed.data.lng ?? zone.lng,
      category: analysis.category,
      publicSummary: analysis.publicSummary,
      sensitivityLevel: analysis.sensitivityLevel,
      hiddenDetails: analysis.hiddenDetails,
      rawImageUrl,
      status: 'VAULTED',
      finderId: req.user!.id,
      finderName: req.user!.name,
      foundTimestamp: parsed.data.foundTimestamp ? new Date(parsed.data.foundTimestamp) : new Date(),
      recoveryPin: generateSixDigitPin(),
      approvedOwnerId: null,
      deliveredAt: null,
      receivedBy: null,
      sourceChannel: 'WEB',
      createdAt: new Date(),
    });

    const matches = await matchNewFoundItemAgainstLostReports(repo, createdItem);

    res.status(201).json({
      item: toPublicVaultDTO(createdItem, false),
      engineMode: analysis.engineMode,
      matchesTriggered: matches.length,
    });
  },
);

itemRouter.get('/:id/questions', requireAuth, async (req: AuthenticatedRequest, res) => {
  const repo = getRepo();
  const item = await repo.findFoundItemById(String(req.params.id));
  if (!item) {
    res.status(404).json({ error: 'Vault item not found.' });
    return;
  }

  const attempts = await repo.listClaimAttemptsForItemAndUser(item.id, req.user!.id);
  const gate = canAttemptClaim(attempts.length);
  const questions = await generateSecurityQuestionsWithAI(item.category, item.hiddenDetails);

  res.json({
    itemId: item.id,
    questions,
    attemptsUsed: attempts.length,
    attemptsRemaining: gate.remaining,
    maxAttempts: MAX_CLAIM_ATTEMPTS,
    alreadyApproved: item.approvedOwnerId === req.user!.id,
    latestAttempt: attempts[0] ?? null,
  });
});

itemRouter.post(
  '/:id/verify',
  requireAuth,
  verificationRateLimiter,
  async (req: AuthenticatedRequest, res) => {
    const parsed = claimVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid claim answers.' });
      return;
    }

    const repo = getRepo();
    const item = await repo.findFoundItemById(String(req.params.id));
    if (!item) {
      res.status(404).json({ error: 'Vault item not found.' });
      return;
    }
    if (item.status === 'RECOVERED') {
      res.status(409).json({ error: 'This item has already been recovered and delivered.' });
      return;
    }

    const existingAttempts = await repo.listClaimAttemptsForItemAndUser(item.id, req.user!.id);
    const gate = canAttemptClaim(existingAttempts.length);
    if (!gate.allowed) {
      res.status(429).json({
        error: `Maximum of ${MAX_CLAIM_ATTEMPTS} verification attempts reached for this item. Please contact Security Desk.`,
        attemptsRemaining: 0,
      });
      return;
    }

    const questions = await generateSecurityQuestionsWithAI(item.category, item.hiddenDetails);
    const grade = await gradeAnswersWithAI(item.hiddenDetails, questions, parsed.data.answers);

    const attempt = await repo.createClaimAttempt({
      id: `claim-${crypto.randomUUID().slice(0, 8)}`,
      foundItemId: item.id,
      claimantId: req.user!.id,
      claimantName: req.user!.name,
      questions,
      answers: parsed.data.answers,
      attemptNumber: existingAttempts.length + 1,
      score: grade.score,
      verdict: grade.verdict,
      aiReasoning: grade.reasoning,
      reviewedByAdmin: false,
      createdAt: new Date(),
    });

    if (grade.verdict === 'APPROVED') {
      await repo.updateFoundItem(item.id, {
        status: 'CLAIM_IN_PROGRESS',
        approvedOwnerId: req.user!.id,
      });
    }

    res.json({
      attempt,
      attemptsRemaining: Math.max(0, MAX_CLAIM_ATTEMPTS - attempt.attemptNumber),
      approved: grade.verdict === 'APPROVED',
    });
  },
);

itemRouter.get('/:id/recovery-pass', requireAuth, async (req: AuthenticatedRequest, res) => {
  const repo = getRepo();
  const item = await repo.findFoundItemById(String(req.params.id));
  if (!item) {
    res.status(404).json({ error: 'Vault item not found.' });
    return;
  }

  const isAuthorized =
    item.approvedOwnerId === req.user!.id ||
    item.finderId === req.user!.id ||
    req.user!.role === 'ADMIN';

  if (!isAuthorized) {
    res.status(403).json({ error: 'Ownership verification must be APPROVED before unlocking the Recovery Pass.' });
    return;
  }

  const plan = buildRecoveryCoordinationPlan({
    foundItemId: item.id,
    environmentId: item.environmentId,
    zoneId: item.zoneId,
    recoveryPin: item.recoveryPin,
  });

  // Only reveal the actual 6-digit PIN and unsealed image to the Approved Owner or Admin
  const canSeePin = item.approvedOwnerId === req.user!.id || req.user!.role === 'ADMIN';

  res.json({
    itemId: item.id,
    status: item.status,
    publicSummary: item.publicSummary,
    rawImageUrl: canSeePin ? item.rawImageUrl : null,
    recoveryPin: canSeePin ? item.recoveryPin : null,
    ...plan,
  });
});

itemRouter.post('/:id/handover', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = handoverConfirmSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid handover PIN.' });
    return;
  }

  const repo = getRepo();
  const item = await repo.findFoundItemById(String(req.params.id));
  if (!item) {
    res.status(404).json({ error: 'Vault item not found.' });
    return;
  }
  if (item.status === 'RECOVERED') {
    res.status(409).json({ error: 'Item has already been marked as RECOVERED.' });
    return;
  }

  const isPartyOrAdmin =
    item.finderId === req.user!.id ||
    item.approvedOwnerId === req.user!.id ||
    req.user!.role === 'ADMIN';
  if (!isPartyOrAdmin) {
    res.status(403).json({ error: 'Only the finder, verified owner, or security desk can confirm handover.' });
    return;
  }

  if (!validateHandoverPin(item.recoveryPin, parsed.data.pin)) {
    res.status(400).json({ error: 'Invalid 6-digit Handover PIN. Please verify the owner Recovery Pass.' });
    return;
  }

  const deliveredAt = new Date();
  const ownerId = item.approvedOwnerId ?? req.user!.id;
  const ownerRecord = await repo.findUserById(ownerId);
  const receivedByName = ownerRecord?.name ?? 'Verified Owner';

  const updatedItem = await repo.updateFoundItem(item.id, {
    status: 'RECOVERED',
    approvedOwnerId: ownerId,
    deliveredAt,
    receivedBy: receivedByName,
  });

  // Update any linked lost report to RECEIVED
  let linkedLostId: string | null = parsed.data.lostReportId ?? null;
  if (!linkedLostId) {
    const matches = await repo.listMatchesForFoundItem(item.id);
    const ownerMatch = matches.find((m) => m.ownerId === ownerId) ?? matches[0];
    if (ownerMatch) {
      linkedLostId = ownerMatch.lostReportId;
    }
  }
  if (linkedLostId) {
    await repo.updateLostReport(linkedLostId, {
      status: 'RECEIVED',
      matchedFoundItemId: item.id,
      receivedAt: deliveredAt,
    });
  }

  // Award +50 Good Samaritan Karma to the Finder
  const updatedFinder = await repo.incrementUserKarma(item.finderId, 50);

  const zone = getVenueZone(item.environmentId, item.zoneId);
  const ledgerEntry = await repo.createDeliveryLedgerEntry({
    id: `ledger-${crypto.randomUUID().slice(0, 8)}`,
    foundItemId: item.id,
    lostReportId: linkedLostId,
    environmentId: item.environmentId,
    itemSummary: item.publicSummary,
    category: item.category,
    zoneName: item.zoneName,
    finderId: item.finderId,
    finderAlias: `Good Samaritan #${item.finderId.slice(-4).toUpperCase()}`,
    ownerId,
    ownerAlias: `Verified Owner #${ownerId.slice(-4).toUpperCase()}`,
    handedOverBy: zone.securityDesk,
    verifiedMethod: 'QR_PIN_6DIGIT',
    karmaAwarded: 50,
    deliveredAt,
  });

  res.json({
    item: toPublicVaultDTO(updatedItem!, true),
    ledgerEntry,
    finderKarma: updatedFinder?.karma ?? null,
    karmaAwarded: 50,
  });
});

itemRouter.get('/:id/messages', requireAuth, async (req: AuthenticatedRequest, res) => {
  const repo = getRepo();
  const item = await repo.findFoundItemById(String(req.params.id));
  if (!item) {
    res.status(404).json({ error: 'Vault item not found.' });
    return;
  }

  const allowed =
    item.approvedOwnerId === req.user!.id ||
    item.finderId === req.user!.id ||
    req.user!.role === 'ADMIN';
  if (!allowed) {
    res.status(403).json({ error: 'Anonymous Masked Chat unlocks only after ownership approval.' });
    return;
  }

  const messages = await repo.listMessagesForItem(item.id);
  res.json({ messages });
});

itemRouter.post('/:id/messages', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = maskedMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Message cannot be empty.' });
    return;
  }

  const repo = getRepo();
  const item = await repo.findFoundItemById(String(req.params.id));
  if (!item) {
    res.status(404).json({ error: 'Vault item not found.' });
    return;
  }

  const isOwner = item.approvedOwnerId === req.user!.id;
  const isFinder = item.finderId === req.user!.id;
  const isAdmin = req.user!.role === 'ADMIN';
  if (!isOwner && !isFinder && !isAdmin) {
    res.status(403).json({ error: 'Unauthorized to post in this masked handoff thread.' });
    return;
  }

  const senderRole: 'OWNER' | 'FINDER' | 'ADMIN' = isAdmin
    ? 'ADMIN'
    : isOwner
      ? 'OWNER'
      : 'FINDER';

  const senderAlias =
    senderRole === 'ADMIN'
      ? 'Security Desk Officer'
      : senderRole === 'OWNER'
        ? `Verified Owner #${req.user!.id.slice(-4).toUpperCase()}`
        : `Good Samaritan #${req.user!.id.slice(-4).toUpperCase()}`;

  const msg = await repo.createMaskedMessage({
    id: `msg-${crypto.randomUUID().slice(0, 8)}`,
    foundItemId: item.id,
    senderId: req.user!.id,
    senderAlias,
    senderRole,
    body: parsed.data.body,
    createdAt: new Date(),
  });

  res.status(201).json({ message: msg });
});

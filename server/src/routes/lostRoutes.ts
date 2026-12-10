import crypto from 'node:crypto';
import { Router } from 'express';
import { extractLostReportClues } from '../../../shared/agents.js';
import type { ItemCategory } from '../../../shared/schema.js';
import { toPublicVaultDTO } from '../../../shared/security.js';
import { lostReportCreateSchema } from '../../../shared/validation.js';
import { getVenueZone, type EnvironmentId } from '../../../shared/venues.js';
import { getRepo } from '../db/index.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { matchNewLostReportAgainstFoundItems } from '../services/matchingService.js';

export const lostRouter = Router();

lostRouter.get('/lost', async (req: AuthenticatedRequest, res) => {
  const repo = getRepo();
  const envParam = req.query.environmentId as string | undefined;
  const environmentId: EnvironmentId | undefined =
    envParam === 'campus' || envParam === 'transit' || envParam === 'event'
      ? envParam
      : undefined;

  const allReports = await repo.listLostReports(environmentId);
  const reports = allReports.map((r) => {
    const isOwnerOrAdmin =
      Boolean(req.user) && (req.user!.id === r.ownerId || req.user!.role === 'ADMIN');
    return {
      ...r,
      ownerName: isOwnerOrAdmin ? r.ownerName : `Owner #${r.ownerId.slice(-4).toUpperCase()}`,
      referenceImageUrl: isOwnerOrAdmin ? r.referenceImageUrl : null,
    };
  });

  res.json({ reports });
});

lostRouter.post('/lost', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = lostReportCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid lost report payload.' });
    return;
  }

  const zone = getVenueZone(parsed.data.environmentId, parsed.data.zoneId);
  const extracted = extractLostReportClues({
    title: parsed.data.title,
    description: parsed.data.description,
    brandHint: parsed.data.brandHint,
    colorHint: parsed.data.colorHint,
    uniqueMarkHint: parsed.data.uniqueMarkHint,
    category: parsed.data.category as ItemCategory | undefined,
  });

  const repo = getRepo();
  const report = await repo.createLostReport({
    id: `lost-${parsed.data.environmentId}-${crypto.randomUUID().slice(0, 8)}`,
    environmentId: parsed.data.environmentId,
    zoneId: zone.id,
    zoneName: zone.name,
    lat: parsed.data.lat ?? zone.lat,
    lng: parsed.data.lng ?? zone.lng,
    category: extracted.category,
    title: parsed.data.title,
    description: parsed.data.description,
    referenceClues: extracted.clues,
    referenceImageUrl: parsed.data.referenceImageUrl ?? null,
    ownerId: req.user!.id,
    ownerName: req.user!.name,
    lostTimestamp: new Date(parsed.data.lostTimestamp),
    status: 'SEARCHING',
    matchedFoundItemId: null,
    receivedAt: null,
    createdAt: new Date(),
  });

  const matches = await matchNewLostReportAgainstFoundItems(repo, report);
  const updatedReport = await repo.findLostReportById(report.id);

  res.status(201).json({
    report: updatedReport ?? report,
    matches,
  });
});

lostRouter.get('/matches', requireAuth, async (req: AuthenticatedRequest, res) => {
  const repo = getRepo();
  const matches = await repo.listMatchesForUser(req.user!.id);

  const enriched = await Promise.all(
    matches.map(async (match) => {
      const found = await repo.findFoundItemById(match.foundItemId);
      const isApproved =
        Boolean(found) &&
        (found!.approvedOwnerId === req.user!.id || req.user!.role === 'ADMIN');
      return {
        ...match,
        foundItem: found ? toPublicVaultDTO(found, isApproved) : null,
      };
    }),
  );

  res.json({
    matches: enriched,
    unreadCount: matches.filter((m) => !m.notified).length,
  });
});

lostRouter.patch('/matches/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
  const repo = getRepo();
  const updated = await repo.markMatchRead(String(req.params.id), req.user!.id);
  if (!updated) {
    res.status(404).json({ error: 'Match notification not found.' });
    return;
  }
  res.json({ match: updated });
});

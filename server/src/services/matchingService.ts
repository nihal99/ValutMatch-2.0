import crypto from 'node:crypto';
import { scoreSpatioTemporalMatch } from '../../../shared/agents.js';
import type { FoundItemRecord, LostReportRecord, MatchRecord } from '../../../shared/schema.js';
import type { VaultRepository } from '../db/repository.js';

export const MATCH_NOTIFICATION_THRESHOLD = 65;

/**
 * Agent 2 Orchestrator: runs whenever a new found item is vaulted and scores it against
 * all active lost reports in the same environment, notifying owners when score >= 65%.
 */
export async function matchNewFoundItemAgainstLostReports(
  repo: VaultRepository,
  foundItem: FoundItemRecord,
): Promise<MatchRecord[]> {
  const lostReports = await repo.listLostReports(foundItem.environmentId);
  const activeReports = lostReports.filter((r) => r.status !== 'RECEIVED');

  const createdMatches: MatchRecord[] = [];
  for (const report of activeReports) {
    const scored = scoreSpatioTemporalMatch(foundItem, report);
    if (scored.totalScore >= MATCH_NOTIFICATION_THRESHOLD) {
      const match: MatchRecord = {
        id: `match-${crypto.randomUUID().slice(0, 8)}`,
        foundItemId: foundItem.id,
        lostReportId: report.id,
        ownerId: report.ownerId,
        totalScore: scored.totalScore,
        semanticScore: scored.semanticScore,
        spatialScore: scored.spatialScore,
        temporalScore: scored.temporalScore,
        rationale: scored.rationale,
        notified: false,
        createdAt: new Date(),
      };
      await repo.createMatchRecord(match);
      await repo.updateLostReport(report.id, {
        status: 'MATCHED',
        matchedFoundItemId: foundItem.id,
      });
      createdMatches.push(match);
    }
  }

  return createdMatches;
}

/**
 * Agent 2 Orchestrator: runs whenever a new lost report is filed and scores it against
 * all non-recovered vaulted items in the same environment.
 */
export async function matchNewLostReportAgainstFoundItems(
  repo: VaultRepository,
  lostReport: LostReportRecord,
): Promise<MatchRecord[]> {
  const foundItems = await repo.listFoundItems(lostReport.environmentId);
  const candidateItems = foundItems.filter((item) => item.status !== 'RECOVERED');

  const createdMatches: MatchRecord[] = [];
  let topScore = 0;
  let topFoundId: string | null = null;

  for (const item of candidateItems) {
    const scored = scoreSpatioTemporalMatch(item, lostReport);
    if (scored.totalScore >= MATCH_NOTIFICATION_THRESHOLD) {
      const match: MatchRecord = {
        id: `match-${crypto.randomUUID().slice(0, 8)}`,
        foundItemId: item.id,
        lostReportId: lostReport.id,
        ownerId: lostReport.ownerId,
        totalScore: scored.totalScore,
        semanticScore: scored.semanticScore,
        spatialScore: scored.spatialScore,
        temporalScore: scored.temporalScore,
        rationale: scored.rationale,
        notified: false,
        createdAt: new Date(),
      };
      await repo.createMatchRecord(match);
      createdMatches.push(match);

      if (scored.totalScore > topScore) {
        topScore = scored.totalScore;
        topFoundId = item.id;
      }
    }
  }

  if (topFoundId) {
    await repo.updateLostReport(lostReport.id, {
      status: 'MATCHED',
      matchedFoundItemId: topFoundId,
    });
  }

  return createdMatches;
}

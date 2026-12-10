import { describe, expect, it } from 'vitest';
import {
  buildRecoveryCoordinationPlan,
  generateSecurityQuestionsFromHiddenDetails,
  gradeOwnershipAnswers,
  scoreSpatioTemporalMatch,
  simulateFoundItemIntake,
} from '../agents.js';
import type { FoundItemRecord, LostReportRecord } from '../schema.js';
import {
  MAX_CLAIM_ATTEMPTS,
  MAX_UPLOAD_BYTES,
  canAttemptClaim,
  redactPII,
  sanitizeUserInput,
  toPublicVaultDTO,
  validateHandoverPin,
  validateUploadFile,
} from '../security.js';
import { ENVIRONMENT_LIST, VENUE_ENVIRONMENTS, buildGoogleMapsUrl } from '../venues.js';

const baseFoundItem: FoundItemRecord = {
  id: 'test-item-1',
  environmentId: 'campus',
  zoneId: 'library',
  zoneName: 'Library',
  lat: 37.4283,
  lng: -122.1694,
  category: 'Electronics',
  publicSummary: 'Unclaimed Space Gray Laptop found near Library',
  sensitivityLevel: 'HIGH',
  hiddenDetails: {
    brand: 'Apple',
    primaryColor: 'Space Gray',
    ocrText: 'MacBook Pro 14 M3',
    distinguishingMarks: 'NASA Mars sticker on top corner',
    wallpaperOrCase: 'Clear matte hardshell case',
    contents: ['USB-C braided cable'],
    rawVisualNotes: 'Apple MacBook Pro 14 Space Gray with NASA Mars sticker',
  },
  rawImageUrl: 'data:image/png;base64,iVBORw0KGgo=',
  status: 'VAULTED',
  finderId: 'user-finder-1',
  finderName: 'Maya Chen',
  foundTimestamp: new Date('2026-12-10T10:00:00Z'),
  recoveryPin: '482913',
  approvedOwnerId: null,
  deliveredAt: null,
  receivedBy: null,
  sourceChannel: 'WEB',
  createdAt: new Date('2026-12-10T10:00:00Z'),
};

describe('VaultMatch Shared Security & 4-Agent Engine', () => {
  it('1. Blind-Vault DTO strips hiddenDetails, recoveryPin, and rawImageUrl for HIGH sensitivity items', () => {
    const publicDto = toPublicVaultDTO(baseFoundItem, false) as unknown as Record<string, unknown>;
    expect(publicDto.hiddenDetails).toBeUndefined();
    expect(publicDto.recoveryPin).toBeUndefined();
    expect(publicDto.imageUrl).toBeNull();
    expect(publicDto.isImageSealed).toBe(true);
  });

  it('2. Blind-Vault DTO unseals imageUrl only when isApprovedOwner=true while still omitting hiddenDetails/recoveryPin', () => {
    const approvedDto = toPublicVaultDTO(baseFoundItem, true) as unknown as Record<string, unknown>;
    expect(approvedDto.hiddenDetails).toBeUndefined();
    expect(approvedDto.recoveryPin).toBeUndefined();
    expect(approvedDto.imageUrl).toBe(baseFoundItem.rawImageUrl);
    expect(approvedDto.isImageSealed).toBe(false);
  });

  it('3. XSS sanitizer strips <script> tags, event handlers, and HTML markup', () => {
    const dirty = '<script>alert("xss")</script><img src=x onerror="steal()"><b>Blue Wallet</b>';
    const clean = sanitizeUserInput(dirty);
    expect(clean).not.toContain('<script>');
    expect(clean).not.toContain('<');
    expect(clean).not.toContain('>');
    expect(clean).toBe('Blue Wallet');
  });

  it('4. PII redactor masks emails and phone numbers from public summaries', () => {
    const raw = 'Wallet belonging to alex@university.edu phone 415-555-0199';
    const redacted = redactPII(raw);
    expect(redacted).not.toContain('alex@university.edu');
    expect(redacted).not.toContain('415-555-0199');
    expect(redacted).toContain('[REDACTED-EMAIL]');
    expect(redacted).toContain('[REDACTED-PHONE]');
  });

  it('5. Upload validator rejects invalid MIME types and files exceeding 5MB', () => {
    expect(validateUploadFile({ mimeType: 'application/pdf', sizeBytes: 1024 }).valid).toBe(false);
    expect(validateUploadFile({ mimeType: 'image/svg+xml', sizeBytes: 1024 }).valid).toBe(false);
    expect(
      validateUploadFile({ mimeType: 'image/jpeg', sizeBytes: MAX_UPLOAD_BYTES + 1 }).valid,
    ).toBe(false);
    expect(validateUploadFile({ mimeType: 'image/png', sizeBytes: 1024 * 512 }).valid).toBe(true);
    expect(validateUploadFile({ mimeType: 'image/webp', sizeBytes: MAX_UPLOAD_BYTES }).valid).toBe(
      true,
    );
  });

  it('6. Gatekeeper rate limiter enforces strict 3-attempt limit', () => {
    expect(MAX_CLAIM_ATTEMPTS).toBe(3);
    expect(canAttemptClaim(0)).toEqual({ allowed: true, remaining: 3 });
    expect(canAttemptClaim(2)).toEqual({ allowed: true, remaining: 1 });
    expect(canAttemptClaim(3)).toEqual({ allowed: false, remaining: 0 });
    expect(canAttemptClaim(4)).toEqual({ allowed: false, remaining: 0 });
  });

  it('7. Agent 1 Intake Simulation extracts zero-PII public summary and HIGH sensitivity for electronics/wallets', () => {
    const intake = simulateFoundItemIntake({
      finderNotes: 'Found Apple iPhone belonging to john@edu.org 555-123-4567 near Library',
      zoneName: 'Library',
    });
    expect(intake.category).toBe('Electronics');
    expect(intake.sensitivityLevel).toBe('HIGH');
    expect(intake.publicSummary).not.toContain('john@edu.org');
    expect(intake.publicSummary).not.toContain('555-123-4567');
  });

  it('8. Agent 2 Spatio-Temporal Matcher scores aligned category/zone/time >= 85%', () => {
    const alignedLost: LostReportRecord = {
      id: 'lost-1',
      environmentId: 'campus',
      zoneId: 'library',
      zoneName: 'Library',
      lat: 37.4283,
      lng: -122.1694,
      category: 'Electronics',
      title: 'Space Gray Apple MacBook Pro',
      description: 'Space Gray Apple MacBook Pro 14 with NASA Mars sticker and clear matte case',
      referenceClues: {
        brand: 'Apple',
        color: 'Space Gray',
        uniqueMarks: 'NASA Mars sticker',
        keywords: ['apple', 'macbook', 'space', 'gray', 'nasa', 'mars', 'sticker'],
      },
      referenceImageUrl: null,
      ownerId: 'user-student-1',
      ownerName: 'Alex Rivera',
      lostTimestamp: new Date('2026-12-10T07:00:00Z'),
      status: 'SEARCHING',
      matchedFoundItemId: null,
      receivedAt: null,
      createdAt: new Date('2026-12-10T08:00:00Z'),
    };
    const match = scoreSpatioTemporalMatch(baseFoundItem, alignedLost);
    expect(match.totalScore).toBeGreaterThanOrEqual(85);
    expect(match.spatialScore).toBe(100);
    expect(match.temporalScore).toBe(100);
  });

  it('9. Agent 2 Spatio-Temporal Matcher heavily penalizes impossible timelines (found < lost)', () => {
    const impossibleLost: LostReportRecord = {
      id: 'lost-2',
      environmentId: 'campus',
      zoneId: 'library',
      zoneName: 'Library',
      lat: 37.4283,
      lng: -122.1694,
      category: 'Electronics',
      title: 'Space Gray Apple MacBook Pro',
      description: 'Space Gray Apple MacBook Pro 14 with NASA Mars sticker',
      referenceClues: {
        brand: 'Apple',
        color: 'Space Gray',
        uniqueMarks: 'NASA Mars sticker',
        keywords: ['apple', 'macbook', 'nasa', 'mars'],
      },
      referenceImageUrl: null,
      ownerId: 'user-student-1',
      ownerName: 'Alex Rivera',
      lostTimestamp: new Date('2026-12-10T15:00:00Z'),
      status: 'SEARCHING',
      matchedFoundItemId: null,
      receivedAt: null,
      createdAt: new Date('2026-12-10T16:00:00Z'),
    };
    const match = scoreSpatioTemporalMatch(baseFoundItem, impossibleLost);
    expect(match.temporalScore).toBe(0);
    expect(match.totalScore).toBeLessThan(65);
    expect(match.rationale).toContain('timeline conflict');
  });

  it('10. Agent 3 Verifier generates non-leaking questions, approves valid clues (>= 75%), and rejects wrong clues (< 50%)', () => {
    const questions = generateSecurityQuestionsFromHiddenDetails(
      baseFoundItem.category,
      baseFoundItem.hiddenDetails,
    );
    expect(questions).toHaveLength(3);
    expect(questions.join(' ').toLowerCase()).not.toContain('nasa');

    const approved = gradeOwnershipAnswers(baseFoundItem.hiddenDetails, [
      'Apple Space Gray',
      'Clear matte hardshell case',
      'NASA Mars sticker on top corner',
    ]);
    expect(approved.score).toBeGreaterThanOrEqual(75);
    expect(approved.verdict).toBe('APPROVED');

    const rejected = gradeOwnershipAnswers(baseFoundItem.hiddenDetails, [
      'Dell Pink',
      'Leather pouch',
      'Scratch on bottom hinge',
    ]);
    expect(rejected.score).toBeLessThan(50);
    expect(rejected.verdict).toBe('REJECTED');
  });

  it('11. Agent 4 PIN validator enforces exact 6-digit numeric match & builds safe handoff plan', () => {
    expect(validateHandoverPin('482913', '482913')).toBe(true);
    expect(validateHandoverPin('482913', '482914')).toBe(false);
    expect(validateHandoverPin('482913', '48291')).toBe(false);
    expect(validateHandoverPin('482913', 'abcdef')).toBe(false);

    const plan = buildRecoveryCoordinationPlan({
      foundItemId: baseFoundItem.id,
      environmentId: 'campus',
      zoneId: 'library',
      recoveryPin: '482913',
    });
    expect(plan.safeHandoffDesk).toContain('Library');
    expect(plan.qrPayload).toContain('VAULTMATCH_HANDOFF_V1');
  });

  it('12. Multi-venue configuration includes all 3 environments with 6 zones each', () => {
    expect(ENVIRONMENT_LIST).toHaveLength(3);
    expect(Object.keys(VENUE_ENVIRONMENTS)).toEqual(['campus', 'transit', 'event']);
    for (const env of ENVIRONMENT_LIST) {
      expect(env.zones).toHaveLength(6);
    }
    expect(buildGoogleMapsUrl(37.4283, -122.1694, 'view')).toContain(
      'https://www.google.com/maps/search/?api=1',
    );
    expect(buildGoogleMapsUrl(37.4283, -122.1694, 'directions')).toContain(
      'https://www.google.com/maps/dir/?api=1',
    );
  });
});

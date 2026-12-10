import type { FoundItemRecord, ItemCategory, SensitivityLevel, FoundItemStatus, IntakeChannel } from './schema.js';
import type { EnvironmentId } from './venues.js';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_CLAIM_ATTEMPTS = 3;

export interface PublicVaultItemDTO {
  id: string;
  environmentId: EnvironmentId;
  zoneId: string;
  zoneName: string;
  lat: number;
  lng: number;
  category: ItemCategory;
  publicSummary: string;
  sensitivityLevel: SensitivityLevel;
  imageUrl: string | null;
  isImageSealed: boolean;
  status: FoundItemStatus;
  finderAlias: string;
  finderId: string;
  foundTimestamp: string;
  approvedOwnerId: string | null;
  deliveredAt: string | null;
  receivedBy: string | null;
  sourceChannel: IntakeChannel;
  createdAt: string;
}

export interface UploadValidationInput {
  mimeType: string;
  sizeBytes: number;
  fileName?: string;
}

export interface UploadValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Strips `<script>`, `<style>`, event-handler attributes, `javascript:` URIs,
 * and HTML markup from untrusted user text to mitigate XSS injection.
 */
export function sanitizeUserInput(input: string): string {
  if (!input) {
    return '';
  }
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=\s*(['"]).*?\1/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Redacts common PII patterns (emails, phone numbers, long numeric IDs) from
 * public-facing summaries before storing or broadcasting.
 */
export function redactPII(text: string): string {
  const sanitized = sanitizeUserInput(text);
  return sanitized
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED-EMAIL]')
    .replace(/\b(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}\b/g, '[REDACTED-PHONE]')
    .replace(/\b\d{6,16}\b/g, '[REDACTED-ID]');
}

/**
 * Validates an uploaded image against the strict MIME allowlist (JPEG, PNG, WebP)
 * and the 5MB maximum file size cap.
 */
export function validateUploadFile(input: UploadValidationInput): UploadValidationResult {
  const normalizedMime = input.mimeType.trim().toLowerCase();
  if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(normalizedMime)) {
    return {
      valid: false,
      error: `Unsupported file type "${input.mimeType}". Only JPEG, PNG, and WebP images are allowed.`,
    };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return {
      valid: false,
      error: 'Uploaded image file is empty or unreadable.',
    };
  }
  if (input.sizeBytes > MAX_UPLOAD_BYTES) {
    return {
      valid: false,
      error: 'Image exceeds the 5MB maximum upload limit.',
    };
  }
  return { valid: true };
}

/**
 * Zero-Knowledge DTO Mapper enforced on every public `/api/items` endpoint.
 * Strictly strips `hiddenDetails`, `recoveryPin`, and (unless `isApprovedOwner` is true
 * or sensitivity is `STANDARD`) `rawImageUrl`.
 */
export function toPublicVaultDTO(
  item: FoundItemRecord,
  isApprovedOwner = false,
): PublicVaultItemDTO {
  const isHighSensitivity = item.sensitivityLevel === 'HIGH';
  const hideImage = isHighSensitivity && !isApprovedOwner;

  return {
    id: item.id,
    environmentId: item.environmentId,
    zoneId: item.zoneId,
    zoneName: item.zoneName,
    lat: item.lat,
    lng: item.lng,
    category: item.category,
    publicSummary: redactPII(item.publicSummary),
    sensitivityLevel: item.sensitivityLevel,
    imageUrl: hideImage ? null : item.rawImageUrl,
    isImageSealed: hideImage,
    status: item.status,
    finderAlias: `Good Samaritan #${item.finderId.slice(-4).toUpperCase()}`,
    finderId: item.finderId,
    foundTimestamp:
      item.foundTimestamp instanceof Date
        ? item.foundTimestamp.toISOString()
        : String(item.foundTimestamp),
    approvedOwnerId: item.approvedOwnerId ?? null,
    deliveredAt:
      item.deliveredAt instanceof Date
        ? item.deliveredAt.toISOString()
        : item.deliveredAt
          ? String(item.deliveredAt)
          : null,
    receivedBy: item.receivedBy ?? null,
    sourceChannel: item.sourceChannel,
    createdAt:
      item.createdAt instanceof Date
        ? item.createdAt.toISOString()
        : String(item.createdAt),
  };
}

/**
 * Checks whether a claimant is permitted another verification attempt under
 * the strict 3-attempt anti-brute-force Gatekeeper limit.
 */
export function canAttemptClaim(existingAttemptsCount: number): {
  allowed: boolean;
  remaining: number;
} {
  const safeCount = Math.max(0, Math.floor(existingAttemptsCount));
  const remaining = Math.max(0, MAX_CLAIM_ATTEMPTS - safeCount);
  return {
    allowed: safeCount < MAX_CLAIM_ATTEMPTS,
    remaining,
  };
}

/**
 * Generates an inline privacy-safe SVG placeholder data URL for vaulted items
 * when no external image binary is attached, avoiding external CDN requests.
 */
export function buildVaultPlaceholderSvg(
  title: string,
  subtitle = 'PRIVACY-SEALED IN BLIND VAULT',
  bgHex = '#0B1220',
  accentHex = '#22D3EE',
): string {
  const safeTitle = sanitizeUserInput(title).replace(/[<>&"]/g, '').slice(0, 48);
  const safeSubtitle = sanitizeUserInput(subtitle).replace(/[<>&"]/g, '').slice(0, 48);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bgHex}"/><stop offset="100%" stop-color="#0B1220"/></linearGradient></defs><rect width="640" height="420" fill="url(#g)"/><rect x="40" y="50" width="560" height="320" rx="20" fill="#0F172A" fill-opacity="0.82" stroke="${accentHex}" stroke-opacity="0.45" stroke-width="2"/><text x="72" y="135" fill="#94A3B8" font-family="system-ui,sans-serif" font-size="16" font-weight="600" letter-spacing="2">VAULTMATCH EVIDENCE CAPTURE</text><text x="72" y="210" fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="26" font-weight="700">${safeTitle}</text><text x="72" y="255" fill="${accentHex}" font-family="monospace" font-size="15">${safeSubtitle}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Validates that a user-provided Handover PIN is an exact 6-digit numeric string
 * matching the vault item's recovery PIN.
 */
export function validateHandoverPin(expectedPin: string, providedPin: string): boolean {
  const cleanProvided = providedPin.trim();
  const cleanExpected = expectedPin.trim();
  if (!/^\d{6}$/.test(cleanProvided) || !/^\d{6}$/.test(cleanExpected)) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < 6; i += 1) {
    diff |= cleanProvided.charCodeAt(i) ^ cleanExpected.charCodeAt(i);
  }
  return diff === 0;
}

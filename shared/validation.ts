import { z } from 'zod';
import { ITEM_CATEGORIES } from './schema.js';
import { sanitizeUserInput } from './security.js';

const sanitizedString = (min: number, max: number) =>
  z
    .string()
    .transform((val) => sanitizeUserInput(val))
    .pipe(z.string().min(min).max(max));

const optionalCoord = (min: number, max: number) =>
  z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? undefined : val),
    z.coerce.number().min(min).max(max).optional(),
  );

export const environmentIdSchema = z.enum(['campus', 'transit', 'event']);

export const itemCategorySchema = z.enum(ITEM_CATEGORIES as unknown as [string, ...string[]]);

export const registerSchema = z.object({
  email: z.string().trim().email().max(120),
  name: sanitizedString(2, 80),
  password: z.string().min(8).max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(1).max(128),
});

export const demoLoginSchema = z.object({
  role: z.enum(['USER', 'ADMIN']),
});

export const supabaseSessionSchema = z.object({
  accessToken: z.string().min(10),
  email: z.string().email(),
  name: sanitizedString(1, 80),
});

export const foundItemCreateSchema = z.object({
  environmentId: environmentIdSchema,
  zoneId: sanitizedString(1, 64),
  lat: optionalCoord(-90, 90),
  lng: optionalCoord(-180, 180),
  finderNotes: sanitizedString(3, 500).optional(),
  foundTimestamp: z.string().datetime().optional(),
  imageDataUrl: z.string().max(7_500_000).optional(),
});

export const lostReportCreateSchema = z.object({
  environmentId: environmentIdSchema,
  zoneId: sanitizedString(1, 64),
  lat: optionalCoord(-90, 90),
  lng: optionalCoord(-180, 180),
  category: itemCategorySchema.optional(),
  title: sanitizedString(3, 120),
  description: sanitizedString(8, 800),
  lostTimestamp: z.string().datetime(),
  brandHint: sanitizedString(0, 80).optional(),
  colorHint: sanitizedString(0, 40).optional(),
  uniqueMarkHint: sanitizedString(0, 200).optional(),
  referenceImageUrl: z.string().max(7_500_000).optional(),
});

export const claimVerifySchema = z.object({
  answers: z
    .array(sanitizedString(1, 300))
    .length(3, 'All 3 security verification answers are required.'),
});

export const handoverConfirmSchema = z.object({
  pin: z.string().trim().regex(/^\d{6}$/, 'Handover PIN must be an exact 6-digit number.'),
  lostReportId: z.string().min(1).max(80).optional(),
});

export const maskedMessageSchema = z.object({
  body: sanitizedString(1, 600),
});

export const adminReviewSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  note: sanitizedString(0, 300).optional(),
});

export const botWebhookSchema = z.object({
  channel: z.enum(['TELEGRAM_BOT', 'WHATSAPP_BOT']),
  environmentId: environmentIdSchema,
  zoneId: sanitizedString(1, 64),
  senderHandle: sanitizedString(2, 60),
  messageText: sanitizedString(6, 500),
  mockPhotoCategory: itemCategorySchema.optional(),
});

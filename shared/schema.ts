import {
  pgTable,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
} from 'drizzle-orm/pg-core';
import type { EnvironmentId } from './venues.js';

export type ItemCategory =
  | 'Electronics'
  | 'ID Card'
  | 'Wallet'
  | 'Accessories'
  | 'Books'
  | 'Other';

export const ITEM_CATEGORIES: readonly ItemCategory[] = [
  'Electronics',
  'ID Card',
  'Wallet',
  'Accessories',
  'Books',
  'Other',
] as const;

export type SensitivityLevel = 'HIGH' | 'STANDARD';
export type FoundItemStatus = 'VAULTED' | 'CLAIM_IN_PROGRESS' | 'RECOVERED';
export type LostReportStatus = 'SEARCHING' | 'MATCHED' | 'RECEIVED';
export type ClaimVerdict = 'APPROVED' | 'MANUAL_REVIEW' | 'REJECTED';
export type UserRole = 'USER' | 'ADMIN';
export type IntakeChannel = 'WEB' | 'TELEGRAM_BOT' | 'WHATSAPP_BOT';

export interface HiddenItemDetails {
  brand: string;
  primaryColor: string;
  ocrText: string;
  distinguishingMarks: string;
  wallpaperOrCase: string;
  contents: string[];
  rawVisualNotes: string;
}

export interface LostReferenceClues {
  brand?: string;
  color?: string;
  uniqueMarks?: string;
  keywords: string[];
}

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').$type<UserRole>().notNull().default('USER'),
  karma: integer('karma').notNull().default(0),
  authProvider: text('auth_provider').notNull().default('local'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const foundItems = pgTable('found_items', {
  id: text('id').primaryKey(),
  environmentId: text('environment_id').$type<EnvironmentId>().notNull(),
  zoneId: text('zone_id').notNull(),
  zoneName: text('zone_name').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  category: text('category').$type<ItemCategory>().notNull(),
  publicSummary: text('public_summary').notNull(),
  sensitivityLevel: text('sensitivity_level').$type<SensitivityLevel>().notNull(),
  hiddenDetails: jsonb('hidden_details').$type<HiddenItemDetails>().notNull(),
  rawImageUrl: text('raw_image_url').notNull(),
  status: text('status').$type<FoundItemStatus>().notNull().default('VAULTED'),
  finderId: text('finder_id').notNull(),
  finderName: text('finder_name').notNull(),
  foundTimestamp: timestamp('found_timestamp', { withTimezone: true }).notNull(),
  recoveryPin: text('recovery_pin').notNull(),
  approvedOwnerId: text('approved_owner_id'),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  receivedBy: text('received_by'),
  sourceChannel: text('source_channel').$type<IntakeChannel>().notNull().default('WEB'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const lostReports = pgTable('lost_reports', {
  id: text('id').primaryKey(),
  environmentId: text('environment_id').$type<EnvironmentId>().notNull(),
  zoneId: text('zone_id').notNull(),
  zoneName: text('zone_name').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  category: text('category').$type<ItemCategory>().notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  referenceClues: jsonb('reference_clues').$type<LostReferenceClues>().notNull(),
  referenceImageUrl: text('reference_image_url'),
  ownerId: text('owner_id').notNull(),
  ownerName: text('owner_name').notNull(),
  lostTimestamp: timestamp('lost_timestamp', { withTimezone: true }).notNull(),
  status: text('status').$type<LostReportStatus>().notNull().default('SEARCHING'),
  matchedFoundItemId: text('matched_found_item_id'),
  receivedAt: timestamp('received_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const matchRecords = pgTable('match_records', {
  id: text('id').primaryKey(),
  foundItemId: text('found_item_id').notNull(),
  lostReportId: text('lost_report_id').notNull(),
  ownerId: text('owner_id').notNull(),
  totalScore: integer('total_score').notNull(),
  semanticScore: integer('semantic_score').notNull(),
  spatialScore: integer('spatial_score').notNull(),
  temporalScore: integer('temporal_score').notNull(),
  rationale: text('rationale').notNull(),
  notified: boolean('notified').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const claimAttempts = pgTable('claim_attempts', {
  id: text('id').primaryKey(),
  foundItemId: text('found_item_id').notNull(),
  claimantId: text('claimant_id').notNull(),
  claimantName: text('claimant_name').notNull(),
  questions: jsonb('questions').$type<string[]>().notNull(),
  answers: jsonb('answers').$type<string[]>().notNull(),
  attemptNumber: integer('attempt_number').notNull(),
  score: integer('score').notNull(),
  verdict: text('verdict').$type<ClaimVerdict>().notNull(),
  aiReasoning: text('ai_reasoning').notNull(),
  reviewedByAdmin: boolean('reviewed_by_admin').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const maskedMessages = pgTable('masked_messages', {
  id: text('id').primaryKey(),
  foundItemId: text('found_item_id').notNull(),
  senderId: text('sender_id').notNull(),
  senderAlias: text('sender_alias').notNull(),
  senderRole: text('sender_role').$type<'OWNER' | 'FINDER' | 'ADMIN'>().notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const deliveryLedger = pgTable('delivery_ledger', {
  id: text('id').primaryKey(),
  foundItemId: text('found_item_id').notNull(),
  lostReportId: text('lost_report_id'),
  environmentId: text('environment_id').$type<EnvironmentId>().notNull(),
  itemSummary: text('item_summary').notNull(),
  category: text('category').$type<ItemCategory>().notNull(),
  zoneName: text('zone_name').notNull(),
  finderId: text('finder_id').notNull(),
  finderAlias: text('finder_alias').notNull(),
  ownerId: text('owner_id').notNull(),
  ownerAlias: text('owner_alias').notNull(),
  handedOverBy: text('handed_over_by').notNull(),
  verifiedMethod: text('verified_method')
    .$type<'QR_PIN_6DIGIT' | 'ADMIN_DESK_OVERRIDE'>()
    .notNull(),
  karmaAwarded: integer('karma_awarded').notNull().default(50),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }).notNull().defaultNow(),
});

export type UserRecord = typeof users.$inferSelect;
export type FoundItemRecord = typeof foundItems.$inferSelect;
export type LostReportRecord = typeof lostReports.$inferSelect;
export type MatchRecord = typeof matchRecords.$inferSelect;
export type ClaimAttemptRecord = typeof claimAttempts.$inferSelect;
export type MaskedMessageRecord = typeof maskedMessages.$inferSelect;
export type DeliveryLedgerRecord = typeof deliveryLedger.$inferSelect;

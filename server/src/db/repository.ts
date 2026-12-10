import { and, desc, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../../shared/schema.js';
import type {
  ClaimAttemptRecord,
  DeliveryLedgerRecord,
  FoundItemRecord,
  LostReportRecord,
  MaskedMessageRecord,
  MatchRecord,
  UserRecord,
} from '../../../shared/schema.js';
import type { EnvironmentId } from '../../../shared/venues.js';
import {
  SEED_CLAIM_ATTEMPTS,
  SEED_DELIVERY_LEDGER,
  SEED_FOUND_ITEMS,
  SEED_LOST_REPORTS,
  SEED_MASKED_MESSAGES,
  SEED_MATCHES,
  SEED_USERS,
} from './seedData.js';

export interface TelemetrySummary {
  environmentId: EnvironmentId | 'all';
  totalFound: number;
  itemsDelivered: number;
  deliveryRatePercent: number;
  totalLostReports: number;
  lostItemsReceivedBack: number;
  activeVaultedCount: number;
  personal: {
    itemsIFound: number;
    foundAndDelivered: number;
    lostItemsReceived: number;
    karma: number;
  };
}

export interface VaultRepository {
  // Users
  findUserByEmail(email: string): Promise<UserRecord | undefined>;
  findUserById(id: string): Promise<UserRecord | undefined>;
  createUser(user: UserRecord): Promise<UserRecord>;
  incrementUserKarma(userId: string, delta: number): Promise<UserRecord | undefined>;

  // Found Items
  listFoundItems(environmentId?: EnvironmentId): Promise<FoundItemRecord[]>;
  findFoundItemById(id: string): Promise<FoundItemRecord | undefined>;
  createFoundItem(item: FoundItemRecord): Promise<FoundItemRecord>;
  updateFoundItem(
    id: string,
    patch: Partial<FoundItemRecord>,
  ): Promise<FoundItemRecord | undefined>;

  // Lost Reports
  listLostReports(environmentId?: EnvironmentId): Promise<LostReportRecord[]>;
  findLostReportById(id: string): Promise<LostReportRecord | undefined>;
  createLostReport(report: LostReportRecord): Promise<LostReportRecord>;
  updateLostReport(
    id: string,
    patch: Partial<LostReportRecord>,
  ): Promise<LostReportRecord | undefined>;

  // Matches
  listMatchesForUser(userId: string): Promise<MatchRecord[]>;
  listMatchesForFoundItem(foundItemId: string): Promise<MatchRecord[]>;
  createMatchRecord(match: MatchRecord): Promise<MatchRecord>;
  markMatchRead(matchId: string, ownerId: string): Promise<MatchRecord | undefined>;

  // Claim Attempts
  listClaimAttemptsForItemAndUser(
    foundItemId: string,
    claimantId: string,
  ): Promise<ClaimAttemptRecord[]>;
  listAllClaimAttempts(): Promise<ClaimAttemptRecord[]>;
  findClaimAttemptById(id: string): Promise<ClaimAttemptRecord | undefined>;
  createClaimAttempt(attempt: ClaimAttemptRecord): Promise<ClaimAttemptRecord>;
  updateClaimAttempt(
    id: string,
    patch: Partial<ClaimAttemptRecord>,
  ): Promise<ClaimAttemptRecord | undefined>;

  // Masked Messages
  listMessagesForItem(foundItemId: string): Promise<MaskedMessageRecord[]>;
  createMaskedMessage(msg: MaskedMessageRecord): Promise<MaskedMessageRecord>;

  // Delivery Ledger
  listDeliveryLedger(environmentId?: EnvironmentId): Promise<DeliveryLedgerRecord[]>;
  createDeliveryLedgerEntry(entry: DeliveryLedgerRecord): Promise<DeliveryLedgerRecord>;
}

/**
 * Drizzle ORM PostgreSQL repository using 100% parameterized queries.
 */
export class PostgresVaultRepository implements VaultRepository {
  constructor(private readonly db: NodePgDatabase<typeof schema>) {}

  async findUserByEmail(email: string): Promise<UserRecord | undefined> {
    const rows = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email.toLowerCase()))
      .limit(1);
    return rows[0];
  }

  async findUserById(id: string): Promise<UserRecord | undefined> {
    const rows = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, id))
      .limit(1);
    return rows[0];
  }

  async createUser(user: UserRecord): Promise<UserRecord> {
    const [created] = await this.db
      .insert(schema.users)
      .values({ ...user, email: user.email.toLowerCase() })
      .returning();
    return created;
  }

  async incrementUserKarma(userId: string, delta: number): Promise<UserRecord | undefined> {
    const existing = await this.findUserById(userId);
    if (!existing) return undefined;
    const [updated] = await this.db
      .update(schema.users)
      .set({ karma: existing.karma + delta })
      .where(eq(schema.users.id, userId))
      .returning();
    return updated;
  }

  async listFoundItems(environmentId?: EnvironmentId): Promise<FoundItemRecord[]> {
    if (environmentId) {
      return this.db
        .select()
        .from(schema.foundItems)
        .where(eq(schema.foundItems.environmentId, environmentId))
        .orderBy(desc(schema.foundItems.createdAt));
    }
    return this.db
      .select()
      .from(schema.foundItems)
      .orderBy(desc(schema.foundItems.createdAt));
  }

  async findFoundItemById(id: string): Promise<FoundItemRecord | undefined> {
    const rows = await this.db
      .select()
      .from(schema.foundItems)
      .where(eq(schema.foundItems.id, id))
      .limit(1);
    return rows[0];
  }

  async createFoundItem(item: FoundItemRecord): Promise<FoundItemRecord> {
    const [created] = await this.db.insert(schema.foundItems).values(item).returning();
    return created;
  }

  async updateFoundItem(
    id: string,
    patch: Partial<FoundItemRecord>,
  ): Promise<FoundItemRecord | undefined> {
    const [updated] = await this.db
      .update(schema.foundItems)
      .set(patch)
      .where(eq(schema.foundItems.id, id))
      .returning();
    return updated;
  }

  async listLostReports(environmentId?: EnvironmentId): Promise<LostReportRecord[]> {
    if (environmentId) {
      return this.db
        .select()
        .from(schema.lostReports)
        .where(eq(schema.lostReports.environmentId, environmentId))
        .orderBy(desc(schema.lostReports.createdAt));
    }
    return this.db
      .select()
      .from(schema.lostReports)
      .orderBy(desc(schema.lostReports.createdAt));
  }

  async findLostReportById(id: string): Promise<LostReportRecord | undefined> {
    const rows = await this.db
      .select()
      .from(schema.lostReports)
      .where(eq(schema.lostReports.id, id))
      .limit(1);
    return rows[0];
  }

  async createLostReport(report: LostReportRecord): Promise<LostReportRecord> {
    const [created] = await this.db.insert(schema.lostReports).values(report).returning();
    return created;
  }

  async updateLostReport(
    id: string,
    patch: Partial<LostReportRecord>,
  ): Promise<LostReportRecord | undefined> {
    const [updated] = await this.db
      .update(schema.lostReports)
      .set(patch)
      .where(eq(schema.lostReports.id, id))
      .returning();
    return updated;
  }

  async listMatchesForUser(userId: string): Promise<MatchRecord[]> {
    return this.db
      .select()
      .from(schema.matchRecords)
      .where(eq(schema.matchRecords.ownerId, userId))
      .orderBy(desc(schema.matchRecords.totalScore));
  }

  async listMatchesForFoundItem(foundItemId: string): Promise<MatchRecord[]> {
    return this.db
      .select()
      .from(schema.matchRecords)
      .where(eq(schema.matchRecords.foundItemId, foundItemId))
      .orderBy(desc(schema.matchRecords.totalScore));
  }

  async createMatchRecord(match: MatchRecord): Promise<MatchRecord> {
    const [created] = await this.db.insert(schema.matchRecords).values(match).returning();
    return created;
  }

  async markMatchRead(matchId: string, ownerId: string): Promise<MatchRecord | undefined> {
    const [updated] = await this.db
      .update(schema.matchRecords)
      .set({ notified: true })
      .where(and(eq(schema.matchRecords.id, matchId), eq(schema.matchRecords.ownerId, ownerId)))
      .returning();
    return updated;
  }

  async listClaimAttemptsForItemAndUser(
    foundItemId: string,
    claimantId: string,
  ): Promise<ClaimAttemptRecord[]> {
    return this.db
      .select()
      .from(schema.claimAttempts)
      .where(
        and(
          eq(schema.claimAttempts.foundItemId, foundItemId),
          eq(schema.claimAttempts.claimantId, claimantId),
        ),
      )
      .orderBy(desc(schema.claimAttempts.createdAt));
  }

  async listAllClaimAttempts(): Promise<ClaimAttemptRecord[]> {
    return this.db
      .select()
      .from(schema.claimAttempts)
      .orderBy(desc(schema.claimAttempts.createdAt));
  }

  async findClaimAttemptById(id: string): Promise<ClaimAttemptRecord | undefined> {
    const rows = await this.db
      .select()
      .from(schema.claimAttempts)
      .where(eq(schema.claimAttempts.id, id))
      .limit(1);
    return rows[0];
  }

  async createClaimAttempt(attempt: ClaimAttemptRecord): Promise<ClaimAttemptRecord> {
    const [created] = await this.db.insert(schema.claimAttempts).values(attempt).returning();
    return created;
  }

  async updateClaimAttempt(
    id: string,
    patch: Partial<ClaimAttemptRecord>,
  ): Promise<ClaimAttemptRecord | undefined> {
    const [updated] = await this.db
      .update(schema.claimAttempts)
      .set(patch)
      .where(eq(schema.claimAttempts.id, id))
      .returning();
    return updated;
  }

  async listMessagesForItem(foundItemId: string): Promise<MaskedMessageRecord[]> {
    return this.db
      .select()
      .from(schema.maskedMessages)
      .where(eq(schema.maskedMessages.foundItemId, foundItemId))
      .orderBy(schema.maskedMessages.createdAt);
  }

  async createMaskedMessage(msg: MaskedMessageRecord): Promise<MaskedMessageRecord> {
    const [created] = await this.db.insert(schema.maskedMessages).values(msg).returning();
    return created;
  }

  async listDeliveryLedger(environmentId?: EnvironmentId): Promise<DeliveryLedgerRecord[]> {
    if (environmentId) {
      return this.db
        .select()
        .from(schema.deliveryLedger)
        .where(eq(schema.deliveryLedger.environmentId, environmentId))
        .orderBy(desc(schema.deliveryLedger.deliveredAt));
    }
    return this.db
      .select()
      .from(schema.deliveryLedger)
      .orderBy(desc(schema.deliveryLedger.deliveredAt));
  }

  async createDeliveryLedgerEntry(entry: DeliveryLedgerRecord): Promise<DeliveryLedgerRecord> {
    const [created] = await this.db.insert(schema.deliveryLedger).values(entry).returning();
    return created;
  }
}

/**
 * Deterministic in-memory repository synchronously pre-populated from `seedData.ts`
 * so cold starts are never empty even before async lifecycle hooks finish.
 */
export class MemoryVaultRepository implements VaultRepository {
  private readonly usersMap = new Map<string, UserRecord>();
  private readonly foundItemsMap = new Map<string, FoundItemRecord>();
  private readonly lostReportsMap = new Map<string, LostReportRecord>();
  private readonly matchesMap = new Map<string, MatchRecord>();
  private readonly claimsMap = new Map<string, ClaimAttemptRecord>();
  private readonly messagesMap = new Map<string, MaskedMessageRecord>();
  private readonly ledgerMap = new Map<string, DeliveryLedgerRecord>();

  constructor() {
    const memoryStore = {
      users: structuredClone(SEED_USERS),
      foundItems: structuredClone(SEED_FOUND_ITEMS),
      lostReports: structuredClone(SEED_LOST_REPORTS),
      matches: structuredClone(SEED_MATCHES),
      claims: structuredClone(SEED_CLAIM_ATTEMPTS),
      messages: structuredClone(SEED_MASKED_MESSAGES),
      ledger: structuredClone(SEED_DELIVERY_LEDGER),
    };

    for (const user of memoryStore.users) this.usersMap.set(user.id, user);
    for (const item of memoryStore.foundItems) this.foundItemsMap.set(item.id, item);
    for (const report of memoryStore.lostReports) this.lostReportsMap.set(report.id, report);
    for (const match of memoryStore.matches) this.matchesMap.set(match.id, match);
    for (const claim of memoryStore.claims) this.claimsMap.set(claim.id, claim);
    for (const msg of memoryStore.messages) this.messagesMap.set(msg.id, msg);
    for (const entry of memoryStore.ledger) this.ledgerMap.set(entry.id, entry);
  }

  async findUserByEmail(email: string): Promise<UserRecord | undefined> {
    const target = email.toLowerCase();
    for (const user of this.usersMap.values()) {
      if (user.email.toLowerCase() === target) {
        return user;
      }
    }
    return undefined;
  }

  async findUserById(id: string): Promise<UserRecord | undefined> {
    return this.usersMap.get(id);
  }

  async createUser(user: UserRecord): Promise<UserRecord> {
    const normalized = { ...user, email: user.email.toLowerCase() };
    this.usersMap.set(normalized.id, normalized);
    return normalized;
  }

  async incrementUserKarma(userId: string, delta: number): Promise<UserRecord | undefined> {
    const existing = this.usersMap.get(userId);
    if (!existing) return undefined;
    const updated: UserRecord = { ...existing, karma: existing.karma + delta };
    this.usersMap.set(userId, updated);
    return updated;
  }

  async listFoundItems(environmentId?: EnvironmentId): Promise<FoundItemRecord[]> {
    const all = Array.from(this.foundItemsMap.values());
    const filtered = environmentId
      ? all.filter((item) => item.environmentId === environmentId)
      : all;
    return filtered.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async findFoundItemById(id: string): Promise<FoundItemRecord | undefined> {
    return this.foundItemsMap.get(id);
  }

  async createFoundItem(item: FoundItemRecord): Promise<FoundItemRecord> {
    this.foundItemsMap.set(item.id, item);
    return item;
  }

  async updateFoundItem(
    id: string,
    patch: Partial<FoundItemRecord>,
  ): Promise<FoundItemRecord | undefined> {
    const existing = this.foundItemsMap.get(id);
    if (!existing) return undefined;
    const updated = { ...existing, ...patch };
    this.foundItemsMap.set(id, updated);
    return updated;
  }

  async listLostReports(environmentId?: EnvironmentId): Promise<LostReportRecord[]> {
    const all = Array.from(this.lostReportsMap.values());
    const filtered = environmentId
      ? all.filter((r) => r.environmentId === environmentId)
      : all;
    return filtered.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async findLostReportById(id: string): Promise<LostReportRecord | undefined> {
    return this.lostReportsMap.get(id);
  }

  async createLostReport(report: LostReportRecord): Promise<LostReportRecord> {
    this.lostReportsMap.set(report.id, report);
    return report;
  }

  async updateLostReport(
    id: string,
    patch: Partial<LostReportRecord>,
  ): Promise<LostReportRecord | undefined> {
    const existing = this.lostReportsMap.get(id);
    if (!existing) return undefined;
    const updated = { ...existing, ...patch };
    this.lostReportsMap.set(id, updated);
    return updated;
  }

  async listMatchesForUser(userId: string): Promise<MatchRecord[]> {
    return Array.from(this.matchesMap.values())
      .filter((m) => m.ownerId === userId)
      .sort((a, b) => b.totalScore - a.totalScore);
  }

  async listMatchesForFoundItem(foundItemId: string): Promise<MatchRecord[]> {
    return Array.from(this.matchesMap.values())
      .filter((m) => m.foundItemId === foundItemId)
      .sort((a, b) => b.totalScore - a.totalScore);
  }

  async createMatchRecord(match: MatchRecord): Promise<MatchRecord> {
    this.matchesMap.set(match.id, match);
    return match;
  }

  async markMatchRead(matchId: string, ownerId: string): Promise<MatchRecord | undefined> {
    const existing = this.matchesMap.get(matchId);
    if (!existing || existing.ownerId !== ownerId) return undefined;
    const updated = { ...existing, notified: true };
    this.matchesMap.set(matchId, updated);
    return updated;
  }

  async listClaimAttemptsForItemAndUser(
    foundItemId: string,
    claimantId: string,
  ): Promise<ClaimAttemptRecord[]> {
    return Array.from(this.claimsMap.values())
      .filter((c) => c.foundItemId === foundItemId && c.claimantId === claimantId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async listAllClaimAttempts(): Promise<ClaimAttemptRecord[]> {
    return Array.from(this.claimsMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async findClaimAttemptById(id: string): Promise<ClaimAttemptRecord | undefined> {
    return this.claimsMap.get(id);
  }

  async createClaimAttempt(attempt: ClaimAttemptRecord): Promise<ClaimAttemptRecord> {
    this.claimsMap.set(attempt.id, attempt);
    return attempt;
  }

  async updateClaimAttempt(
    id: string,
    patch: Partial<ClaimAttemptRecord>,
  ): Promise<ClaimAttemptRecord | undefined> {
    const existing = this.claimsMap.get(id);
    if (!existing) return undefined;
    const updated = { ...existing, ...patch };
    this.claimsMap.set(id, updated);
    return updated;
  }

  async listMessagesForItem(foundItemId: string): Promise<MaskedMessageRecord[]> {
    return Array.from(this.messagesMap.values())
      .filter((m) => m.foundItemId === foundItemId)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }

  async createMaskedMessage(msg: MaskedMessageRecord): Promise<MaskedMessageRecord> {
    this.messagesMap.set(msg.id, msg);
    return msg;
  }

  async listDeliveryLedger(environmentId?: EnvironmentId): Promise<DeliveryLedgerRecord[]> {
    const all = Array.from(this.ledgerMap.values());
    const filtered = environmentId
      ? all.filter((entry) => entry.environmentId === environmentId)
      : all;
    return filtered.sort(
      (a, b) => new Date(b.deliveredAt).getTime() - new Date(a.deliveredAt).getTime(),
    );
  }

  async createDeliveryLedgerEntry(entry: DeliveryLedgerRecord): Promise<DeliveryLedgerRecord> {
    this.ledgerMap.set(entry.id, entry);
    return entry;
  }
}

/**
 * Computes global and personal delivery/receipt telemetry counters from repository records.
 */
export async function computeTelemetrySummary(
  repo: VaultRepository,
  environmentId?: EnvironmentId,
  currentUserId?: string,
): Promise<TelemetrySummary> {
  const [foundItemsResult, lostReportsResult, currentUserResult] = await Promise.allSettled([
    repo.listFoundItems(environmentId),
    repo.listLostReports(environmentId),
    currentUserId ? repo.findUserById(currentUserId) : Promise.resolve(undefined),
  ]);

  const foundList = foundItemsResult.status === 'fulfilled' ? foundItemsResult.value : [];
  const lostList = lostReportsResult.status === 'fulfilled' ? lostReportsResult.value : [];
  const currentUser = currentUserResult.status === 'fulfilled' ? currentUserResult.value : undefined;

  const totalFound = foundList.length;
  const itemsDelivered = foundList.filter((i) => i.status === 'RECOVERED').length;
  const deliveryRatePercent =
    totalFound > 0 ? Math.round((itemsDelivered / totalFound) * 100) : 0;
  const totalLostReports = lostList.length;
  const lostItemsReceivedBack = lostList.filter((r) => r.status === 'RECEIVED').length;
  const activeVaultedCount = foundList.filter((i) => i.status !== 'RECOVERED').length;

  const itemsIFound = currentUserId
    ? foundList.filter((i) => i.finderId === currentUserId).length
    : 0;
  const foundAndDelivered = currentUserId
    ? foundList.filter((i) => i.finderId === currentUserId && i.status === 'RECOVERED').length
    : 0;
  const lostItemsReceived = currentUserId
    ? lostList.filter((r) => r.ownerId === currentUserId && r.status === 'RECEIVED').length
    : 0;

  return {
    environmentId: environmentId ?? 'all',
    totalFound,
    itemsDelivered,
    deliveryRatePercent,
    totalLostReports,
    lostItemsReceivedBack,
    activeVaultedCount,
    personal: {
      itemsIFound,
      foundAndDelivered,
      lostItemsReceived,
      karma: currentUser?.karma ?? 0,
    },
  };
}

let seedPromise: Promise<void> | null = null;

/**
 * Idempotently inserts seed records into PostgreSQL using Drizzle `onConflictDoNothing()`.
 */
export async function seedPostgresIfEmpty(
  db: NodePgDatabase<typeof schema>,
): Promise<void> {
  await Promise.all([
    db.insert(schema.users).values(structuredClone(SEED_USERS)).onConflictDoNothing(),
    db.insert(schema.foundItems).values(structuredClone(SEED_FOUND_ITEMS)).onConflictDoNothing(),
    db.insert(schema.lostReports).values(structuredClone(SEED_LOST_REPORTS)).onConflictDoNothing(),
    db.insert(schema.matchRecords).values(structuredClone(SEED_MATCHES)).onConflictDoNothing(),
    db.insert(schema.claimAttempts).values(structuredClone(SEED_CLAIM_ATTEMPTS)).onConflictDoNothing(),
    db.insert(schema.maskedMessages).values(structuredClone(SEED_MASKED_MESSAGES)).onConflictDoNothing(),
    db.insert(schema.deliveryLedger).values(structuredClone(SEED_DELIVERY_LEDGER)).onConflictDoNothing(),
  ]);
}

/**
 * Single-flight, idempotent database seeding guard so seeding executes at most once
 * per warm serverless instance, resetting only if a transient error occurs.
 */
export function ensureSeeded(pgDb?: NodePgDatabase<typeof schema>): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      if (pgDb) {
        await seedPostgresIfEmpty(pgDb);
      }
    })().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

/**
 * Resets the cached single-flight seed guard for isolated automated tests.
 */
export function resetSeedGuardForTests(): void {
  seedPromise = null;
}

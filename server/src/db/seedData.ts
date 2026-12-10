import bcrypt from 'bcryptjs';
import type {
  ClaimAttemptRecord,
  DeliveryLedgerRecord,
  FoundItemRecord,
  LostReportRecord,
  MaskedMessageRecord,
  MatchRecord,
  UserRecord,
} from '../../../shared/schema.js';
import { buildVaultPlaceholderSvg } from '../../../shared/security.js';
import { getVenueZone } from '../../../shared/venues.js';
import type { VaultRepository } from './repository.js';

const BASE_TIME_MS = Date.now();
const hoursAgo = (h: number): Date => new Date(BASE_TIME_MS - h * 3_600_000);
const SEED_PASSWORD_HASH = bcrypt.hashSync('VaultMatch2026!', 10);

const campusLib = getVenueZone('campus', 'library');
const campusUnion = getVenueZone('campus', 'student-union');
const campusSci = getVenueZone('campus', 'science-block');
const campusAudit = getVenueZone('campus', 'main-auditorium');
const transitConc = getVenueZone('transit', 'terminal-concourse');
const transitFood = getVenueZone('transit', 'food-court');
const eventKeynote = getVenueZone('event', 'keynote-hall');
const eventDemo = getVenueZone('event', 'tech-demo-floor');

export const SEED_USERS: UserRecord[] = [
  {
    id: 'user-student-1',
    email: 'alex.rivera@university.edu',
    name: 'Alex Rivera',
    passwordHash: SEED_PASSWORD_HASH,
    role: 'USER',
    karma: 150,
    authProvider: 'demo',
    createdAt: hoursAgo(96),
  },
  {
    id: 'user-finder-1',
    email: 'maya.chen@university.edu',
    name: 'Maya Chen',
    passwordHash: SEED_PASSWORD_HASH,
    role: 'USER',
    karma: 250,
    authProvider: 'local',
    createdAt: hoursAgo(96),
  },
  {
    id: 'user-admin-1',
    email: 'security@vaultmatch.ai',
    name: 'Officer Jordan Hayes',
    passwordHash: SEED_PASSWORD_HASH,
    role: 'ADMIN',
    karma: 600,
    authProvider: 'demo',
    createdAt: hoursAgo(120),
  },
];

export const SEED_FOUND_ITEMS: FoundItemRecord[] = [
  {
    id: 'item-campus-macbook-01',
    environmentId: 'campus',
    zoneId: campusLib.id,
    zoneName: campusLib.name,
    lat: campusLib.lat + 0.00012,
    lng: campusLib.lng - 0.0001,
    category: 'Electronics',
    publicSummary: 'Unclaimed Space Gray Laptop found near Library',
    sensitivityLevel: 'HIGH',
    hiddenDetails: {
      brand: 'Apple',
      primaryColor: 'Space Gray',
      ocrText: 'MacBook Pro 14 M3',
      distinguishingMarks: 'NASA Mars sticker on top corner and small scratch near USB-C port',
      wallpaperOrCase: 'Clear matte hardshell case with mountain sunrise lockscreen',
      contents: ['USB-C braided cable in sleeve'],
      rawVisualNotes: 'Apple MacBook Pro 14-inch Space Gray with NASA Mars sticker and clear case',
    },
    rawImageUrl: buildVaultPlaceholderSvg('Apple MacBook Pro 14"', 'AI REDACTED & HASH-SEALED', '#0E7490', '#22D3EE'),
    status: 'VAULTED',
    finderId: 'user-finder-1',
    finderName: 'Maya Chen',
    foundTimestamp: hoursAgo(3),
    recoveryPin: '482913',
    approvedOwnerId: null,
    deliveredAt: null,
    receivedBy: null,
    sourceChannel: 'WEB',
    createdAt: hoursAgo(3),
  },
  {
    id: 'item-campus-wallet-02',
    environmentId: 'campus',
    zoneId: campusUnion.id,
    zoneName: campusUnion.name,
    lat: campusUnion.lat,
    lng: campusUnion.lng + 0.0001,
    category: 'Wallet',
    publicSummary: 'Unclaimed Brown Pocket Wallet secured near Student Union',
    sensitivityLevel: 'HIGH',
    hiddenDetails: {
      brand: 'Herschel',
      primaryColor: 'Brown',
      ocrText: 'Embossed initials A.R. inside fold',
      distinguishingMarks: 'Small coffee stain on lower stitching, brass snap tab',
      wallpaperOrCase: 'Bi-fold distressed leather finish',
      contents: ['Clipper transit card', 'Campus dining card', 'Gym pass'],
      rawVisualNotes: 'Brown Herschel leather bi-fold wallet with Clipper transit card inside',
    },
    rawImageUrl: buildVaultPlaceholderSvg('Brown Herschel Leather Wallet', 'AI REDACTED & HASH-SEALED', '#78350F', '#F59E0B'),
    status: 'CLAIM_IN_PROGRESS',
    finderId: 'user-finder-1',
    finderName: 'Maya Chen',
    foundTimestamp: hoursAgo(8),
    recoveryPin: '739204',
    approvedOwnerId: 'user-student-1',
    deliveredAt: null,
    receivedBy: null,
    sourceChannel: 'WEB',
    createdAt: hoursAgo(8),
  },
  {
    id: 'item-campus-bottle-03',
    environmentId: 'campus',
    zoneId: campusSci.id,
    zoneName: campusSci.name,
    lat: campusSci.lat - 0.0001,
    lng: campusSci.lng,
    category: 'Accessories',
    publicSummary: 'Teal Insulated Bottle found near Science Block',
    sensitivityLevel: 'STANDARD',
    hiddenDetails: {
      brand: 'Hydro Flask',
      primaryColor: 'Teal',
      ocrText: '32oz Wide Mouth',
      distinguishingMarks: 'Dent on bottom rim and Robotics Club hexagonal sticker',
      wallpaperOrCase: 'Matte teal powder coat with black straw lid',
      contents: ['Empty stainless interior'],
      rawVisualNotes: 'Teal Hydro Flask 32oz with Robotics sticker',
    },
    rawImageUrl: buildVaultPlaceholderSvg('Teal Hydro Flask 32oz', 'TELEGRAM BOT INTAKE', '#115E59', '#2DD4BF'),
    status: 'VAULTED',
    finderId: 'user-student-1',
    finderName: 'Alex Rivera',
    foundTimestamp: hoursAgo(12),
    recoveryPin: '614905',
    approvedOwnerId: null,
    deliveredAt: null,
    receivedBy: null,
    sourceChannel: 'TELEGRAM_BOT',
    createdAt: hoursAgo(12),
  },
  {
    id: 'item-campus-airpods-04',
    environmentId: 'campus',
    zoneId: campusAudit.id,
    zoneName: campusAudit.name,
    lat: campusAudit.lat,
    lng: campusAudit.lng,
    category: 'Electronics',
    publicSummary: 'Unclaimed White Wireless Earbuds recovered near Main Auditorium',
    sensitivityLevel: 'HIGH',
    hiddenDetails: {
      brand: 'Apple',
      primaryColor: 'White',
      ocrText: 'Engraved "Study Beats" inside lid',
      distinguishingMarks: 'Navy silicone carabiner case with brass clip',
      wallpaperOrCase: 'Navy silicone wrap',
      contents: ['Left and right AirPods Pro'],
      rawVisualNotes: 'Apple AirPods Pro in navy silicone case',
    },
    rawImageUrl: buildVaultPlaceholderSvg('AirPods Pro (Recovered)', 'VERIFIED RECOVERY', '#1E3A8A', '#34D399'),
    status: 'RECOVERED',
    finderId: 'user-finder-1',
    finderName: 'Maya Chen',
    foundTimestamp: hoursAgo(30),
    recoveryPin: '905112',
    approvedOwnerId: 'user-student-1',
    deliveredAt: hoursAgo(20),
    receivedBy: 'Alex Rivera',
    sourceChannel: 'WEB',
    createdAt: hoursAgo(30),
  },
  {
    id: 'item-transit-id-05',
    environmentId: 'transit',
    zoneId: transitConc.id,
    zoneName: transitConc.name,
    lat: transitConc.lat,
    lng: transitConc.lng,
    category: 'ID Card',
    publicSummary: 'Sealed Transit Smartcard & ID Credential recovered near Terminal Concourse',
    sensitivityLevel: 'HIGH',
    hiddenDetails: {
      brand: 'MetroPass',
      primaryColor: 'Blue',
      ocrText: 'Employee Badge #4491 - Bay Area Transit',
      distinguishingMarks: 'Retractable yellow badge reel with barcode decal on back',
      wallpaperOrCase: 'Clear rigid vertical badge holder',
      contents: ['Primary badge', 'Locker access fob'],
      rawVisualNotes: 'Blue transit employee ID badge with yellow retractable reel',
    },
    rawImageUrl: buildVaultPlaceholderSvg('Sealed Transit Credential', 'WHATSAPP BOT INTAKE', '#1E293B', '#38BDF8'),
    status: 'VAULTED',
    finderId: 'user-finder-1',
    finderName: 'Maya Chen',
    foundTimestamp: hoursAgo(5),
    recoveryPin: '318744',
    approvedOwnerId: null,
    deliveredAt: null,
    receivedBy: null,
    sourceChannel: 'WHATSAPP_BOT',
    createdAt: hoursAgo(5),
  },
  {
    id: 'item-transit-glasses-06',
    environmentId: 'transit',
    zoneId: transitFood.id,
    zoneName: transitFood.name,
    lat: transitFood.lat,
    lng: transitFood.lng,
    category: 'Accessories',
    publicSummary: 'Black Frame Eyeglasses in Hard Case found near Food Court',
    sensitivityLevel: 'STANDARD',
    hiddenDetails: {
      brand: 'Ray-Ban',
      primaryColor: 'Black',
      ocrText: 'Clubmaster RB3016',
      distinguishingMarks: 'Microfiber cloth with blue skyline print inside case',
      wallpaperOrCase: 'Black pebbled hard clamshell case',
      contents: ['Blue skyline cleaning cloth'],
      rawVisualNotes: 'Ray-Ban Clubmaster glasses in black hard case',
    },
    rawImageUrl: buildVaultPlaceholderSvg('Ray-Ban Eyeglasses Case', 'VERIFIED RECOVERY', '#312E81', '#A78BFA'),
    status: 'RECOVERED',
    finderId: 'user-student-1',
    finderName: 'Alex Rivera',
    foundTimestamp: hoursAgo(42),
    recoveryPin: '552819',
    approvedOwnerId: 'user-finder-1',
    deliveredAt: hoursAgo(34),
    receivedBy: 'Maya Chen',
    sourceChannel: 'WEB',
    createdAt: hoursAgo(42),
  },
  {
    id: 'item-event-badge-07',
    environmentId: 'event',
    zoneId: eventKeynote.id,
    zoneName: eventKeynote.name,
    lat: eventKeynote.lat,
    lng: eventKeynote.lng,
    category: 'ID Card',
    publicSummary: 'Summit Speaker Credential & Lanyard secured near Keynote Hall',
    sensitivityLevel: 'HIGH',
    hiddenDetails: {
      brand: 'SummitPass',
      primaryColor: 'Purple',
      ocrText: 'AI Systems Track - Speaker #S-108',
      distinguishingMarks: 'Gold VIP ribbon pinned to bottom edge of lanyard',
      wallpaperOrCase: 'Woven purple event lanyard with dual-clip badge',
      contents: ['Speaker QR pass', 'Backstage meal voucher'],
      rawVisualNotes: 'Purple Summit Speaker lanyard with gold VIP ribbon',
    },
    rawImageUrl: buildVaultPlaceholderSvg('Summit Speaker Credential', 'AI REDACTED & HASH-SEALED', '#4C1D95', '#C084FC'),
    status: 'VAULTED',
    finderId: 'user-finder-1',
    finderName: 'Maya Chen',
    foundTimestamp: hoursAgo(2),
    recoveryPin: '882341',
    approvedOwnerId: null,
    deliveredAt: null,
    receivedBy: null,
    sourceChannel: 'WEB',
    createdAt: hoursAgo(2),
  },
  {
    id: 'item-event-notebook-08',
    environmentId: 'event',
    zoneId: eventDemo.id,
    zoneName: eventDemo.name,
    lat: eventDemo.lat,
    lng: eventDemo.lng,
    category: 'Books',
    publicSummary: 'Hardcover Field Notebook recovered near Tech Demo Floor',
    sensitivityLevel: 'STANDARD',
    hiddenDetails: {
      brand: 'Moleskine',
      primaryColor: 'Black',
      ocrText: 'Architecture Diagrams 2026 on title page',
      distinguishingMarks: 'Elastic band frayed with silver Pilot G2 pen clipped',
      wallpaperOrCase: 'Black dotted hardcover A5',
      contents: ['3 sticky tabs on page 42'],
      rawVisualNotes: 'Black Moleskine notebook with silver Pilot pen',
    },
    rawImageUrl: buildVaultPlaceholderSvg('Moleskine Field Notebook', 'VERIFIED RECOVERY', '#0F172A', '#10B981'),
    status: 'RECOVERED',
    finderId: 'user-finder-1',
    finderName: 'Maya Chen',
    foundTimestamp: hoursAgo(18),
    recoveryPin: '209471',
    approvedOwnerId: 'user-student-1',
    deliveredAt: hoursAgo(10),
    receivedBy: 'Alex Rivera',
    sourceChannel: 'WEB',
    createdAt: hoursAgo(18),
  },
];

export const SEED_LOST_REPORTS: LostReportRecord[] = [
  {
    id: 'lost-campus-macbook-01',
    environmentId: 'campus',
    zoneId: campusLib.id,
    zoneName: campusLib.name,
    lat: campusLib.lat,
    lng: campusLib.lng,
    category: 'Electronics',
    title: 'Space Gray Apple MacBook Pro 14-inch',
    description:
      'Left my Space Gray Apple MacBook Pro 14 in the Library quiet wing. Has a NASA Mars sticker on the corner and clear matte case.',
    referenceClues: {
      brand: 'Apple',
      color: 'Space Gray',
      uniqueMarks: 'NASA Mars sticker on top corner, clear matte case',
      keywords: ['apple', 'macbook', 'pro', 'space', 'gray', 'nasa', 'mars', 'sticker', 'library'],
    },
    referenceImageUrl: null,
    ownerId: 'user-student-1',
    ownerName: 'Alex Rivera',
    lostTimestamp: hoursAgo(6),
    status: 'MATCHED',
    matchedFoundItemId: 'item-campus-macbook-01',
    receivedAt: null,
    createdAt: hoursAgo(5),
  },
  {
    id: 'lost-campus-airpods-02',
    environmentId: 'campus',
    zoneId: campusAudit.id,
    zoneName: campusAudit.name,
    lat: campusAudit.lat,
    lng: campusAudit.lng,
    category: 'Electronics',
    title: 'Apple AirPods Pro in Navy Silicone Case',
    description: 'Lost near Main Auditorium row G after afternoon seminar.',
    referenceClues: {
      brand: 'Apple',
      color: 'White',
      uniqueMarks: 'Navy silicone carabiner case',
      keywords: ['apple', 'airpods', 'pro', 'navy', 'silicone'],
    },
    referenceImageUrl: null,
    ownerId: 'user-student-1',
    ownerName: 'Alex Rivera',
    lostTimestamp: hoursAgo(34),
    status: 'RECEIVED',
    matchedFoundItemId: 'item-campus-airpods-04',
    receivedAt: hoursAgo(20),
    createdAt: hoursAgo(33),
  },
  {
    id: 'lost-transit-glasses-03',
    environmentId: 'transit',
    zoneId: transitFood.id,
    zoneName: transitFood.name,
    lat: transitFood.lat,
    lng: transitFood.lng,
    category: 'Accessories',
    title: 'Ray-Ban Clubmaster Glasses in Hard Case',
    description: 'Dropped near Food Court seating area.',
    referenceClues: {
      brand: 'Ray-Ban',
      color: 'Black',
      uniqueMarks: 'Skyline microfiber cloth inside',
      keywords: ['ray-ban', 'clubmaster', 'glasses', 'black', 'case'],
    },
    referenceImageUrl: null,
    ownerId: 'user-finder-1',
    ownerName: 'Maya Chen',
    lostTimestamp: hoursAgo(45),
    status: 'RECEIVED',
    matchedFoundItemId: 'item-transit-glasses-06',
    receivedAt: hoursAgo(34),
    createdAt: hoursAgo(44),
  },
  {
    id: 'lost-event-notebook-04',
    environmentId: 'event',
    zoneId: eventDemo.id,
    zoneName: eventDemo.name,
    lat: eventDemo.lat,
    lng: eventDemo.lng,
    category: 'Books',
    title: 'Black Moleskine Notebook with Pilot Pen',
    description: 'Left on Demo Floor booth table.',
    referenceClues: {
      brand: 'Moleskine',
      color: 'Black',
      uniqueMarks: 'Silver Pilot G2 pen clipped',
      keywords: ['moleskine', 'notebook', 'pilot', 'pen', 'black'],
    },
    referenceImageUrl: null,
    ownerId: 'user-student-1',
    ownerName: 'Alex Rivera',
    lostTimestamp: hoursAgo(20),
    status: 'RECEIVED',
    matchedFoundItemId: 'item-event-notebook-08',
    receivedAt: hoursAgo(10),
    createdAt: hoursAgo(19),
  },
];

export const SEED_MATCHES: MatchRecord[] = [
  {
    id: 'match-seed-macbook-01',
    foundItemId: 'item-campus-macbook-01',
    lostReportId: 'lost-campus-macbook-01',
    ownerId: 'user-student-1',
    totalScore: 95,
    semanticScore: 93,
    spatialScore: 100,
    temporalScore: 100,
    rationale: 'Category aligned (Electronics) · same zone (Library) · plausible 3h recovery window',
    notified: false,
    createdAt: hoursAgo(3),
  },
];

export const SEED_CLAIM_ATTEMPTS: ClaimAttemptRecord[] = [
  {
    id: 'claim-seed-manual-review-01',
    foundItemId: 'item-campus-bottle-03',
    claimantId: 'user-finder-1',
    claimantName: 'Maya Chen',
    questions: [
      'What is the brand/make and exact primary color of the item?',
      'Describe any unique marks, stickers, engravings, or custom accessories attached to it.',
      'What specific contents, text labels, or inner details can confirm ownership?',
    ],
    answers: [
      'Hydro Flask teal bottle',
      'Has a robotics sticker near the bottom',
      'Standard wide mouth lid',
    ],
    attemptNumber: 1,
    score: 64,
    verdict: 'MANUAL_REVIEW',
    aiReasoning:
      'Partial attribute alignment detected; escalated to Security Desk for human visual confirmation.',
    reviewedByAdmin: false,
    createdAt: hoursAgo(4),
  },
];

export const SEED_MASKED_MESSAGES: MaskedMessageRecord[] = [
  {
    id: 'msg-seed-01',
    foundItemId: 'item-campus-wallet-02',
    senderId: 'user-finder-1',
    senderAlias: 'Good Samaritan #ER-1',
    senderRole: 'FINDER',
    body: 'I turned this wallet in to the Student Union Level 1 Safety Post. Present your recovery PIN whenever ready!',
    createdAt: hoursAgo(6),
  },
  {
    id: 'msg-seed-02',
    foundItemId: 'item-campus-wallet-02',
    senderId: 'user-student-1',
    senderAlias: 'Verified Owner',
    senderRole: 'OWNER',
    body: 'Thank you so much! Heading to the Student Union desk this afternoon with my QR pass.',
    createdAt: hoursAgo(5),
  },
];

export const SEED_DELIVERY_LEDGER: DeliveryLedgerRecord[] = [
  {
    id: 'ledger-seed-01',
    foundItemId: 'item-campus-airpods-04',
    lostReportId: 'lost-campus-airpods-02',
    environmentId: 'campus',
    itemSummary: 'Unclaimed White Wireless Earbuds recovered near Main Auditorium',
    category: 'Electronics',
    zoneName: 'Main Auditorium',
    finderId: 'user-finder-1',
    finderAlias: 'Good Samaritan #ER-1',
    ownerId: 'user-student-1',
    ownerAlias: 'Verified Owner #NT-1',
    handedOverBy: 'Auditorium Box Office Security Station',
    verifiedMethod: 'QR_PIN_6DIGIT',
    karmaAwarded: 50,
    deliveredAt: hoursAgo(20),
  },
  {
    id: 'ledger-seed-02',
    foundItemId: 'item-transit-glasses-06',
    lostReportId: 'lost-transit-glasses-03',
    environmentId: 'transit',
    itemSummary: 'Black Frame Eyeglasses in Hard Case found near Food Court',
    category: 'Accessories',
    zoneName: 'Food Court',
    finderId: 'user-student-1',
    finderAlias: 'Good Samaritan #NT-1',
    ownerId: 'user-finder-1',
    ownerAlias: 'Verified Owner #ER-1',
    handedOverBy: 'Level 2 Concierge & Security Desk',
    verifiedMethod: 'QR_PIN_6DIGIT',
    karmaAwarded: 50,
    deliveredAt: hoursAgo(34),
  },
  {
    id: 'ledger-seed-03',
    foundItemId: 'item-event-notebook-08',
    lostReportId: 'lost-event-notebook-04',
    environmentId: 'event',
    itemSummary: 'Hardcover Field Notebook recovered near Tech Demo Floor',
    category: 'Books',
    zoneName: 'Tech Demo Floor',
    finderId: 'user-finder-1',
    finderAlias: 'Good Samaritan #ER-1',
    ownerId: 'user-student-1',
    ownerAlias: 'Verified Owner #NT-1',
    handedOverBy: 'Expo Floor Exhibitor Help & Security Desk',
    verifiedMethod: 'QR_PIN_6DIGIT',
    karmaAwarded: 50,
    deliveredAt: hoursAgo(10),
  },
];

/**
 * Idempotently seeds any VaultRepository implementation from synchronous `SEED_*` datasets.
 */
export async function seedDatabase(repo: VaultRepository): Promise<{ inserted: number }> {
  let inserted = 0;

  await Promise.allSettled(
    SEED_USERS.map(async (u) => {
      if (!(await repo.findUserById(u.id))) {
        await repo.createUser(structuredClone(u));
        inserted += 1;
      }
    }),
  );

  await Promise.allSettled(
    SEED_FOUND_ITEMS.map(async (item) => {
      if (!(await repo.findFoundItemById(item.id))) {
        await repo.createFoundItem(structuredClone(item));
        inserted += 1;
      }
    }),
  );

  await Promise.allSettled(
    SEED_LOST_REPORTS.map(async (report) => {
      if (!(await repo.findLostReportById(report.id))) {
        await repo.createLostReport(structuredClone(report));
        inserted += 1;
      }
    }),
  );

  const existingMatches = await repo.listMatchesForUser('user-student-1');
  if (existingMatches.length === 0) {
    for (const m of SEED_MATCHES) {
      await repo.createMatchRecord(structuredClone(m));
      inserted += 1;
    }
  }

  const existingClaims = await repo.listAllClaimAttempts();
  if (existingClaims.length === 0) {
    for (const c of SEED_CLAIM_ATTEMPTS) {
      await repo.createClaimAttempt(structuredClone(c));
      inserted += 1;
    }
  }

  const existingMsgs = await repo.listMessagesForItem('item-campus-wallet-02');
  if (existingMsgs.length === 0) {
    for (const msg of SEED_MASKED_MESSAGES) {
      await repo.createMaskedMessage(structuredClone(msg));
      inserted += 1;
    }
  }

  const existingLedger = await repo.listDeliveryLedger();
  if (existingLedger.length === 0) {
    for (const entry of SEED_DELIVERY_LEDGER) {
      await repo.createDeliveryLedgerEntry(structuredClone(entry));
      inserted += 1;
    }
  }

  return { inserted };
}

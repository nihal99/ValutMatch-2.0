import type {
  ClaimVerdict,
  FoundItemRecord,
  HiddenItemDetails,
  ItemCategory,
  LostReferenceClues,
  LostReportRecord,
  SensitivityLevel,
} from './schema.js';
import { redactPII, sanitizeUserInput } from './security.js';
import { calculateGeoDistanceMeters, getVenueZone, type EnvironmentId } from './venues.js';

export interface IntakeAnalysisResult {
  category: ItemCategory;
  publicSummary: string;
  sensitivityLevel: SensitivityLevel;
  hiddenDetails: HiddenItemDetails;
  engineMode: 'gemini' | 'simulation';
}

export interface SpatioTemporalMatchScore {
  totalScore: number;
  semanticScore: number;
  spatialScore: number;
  temporalScore: number;
  rationale: string;
}

export interface VerificationGradeResult {
  score: number;
  verdict: ClaimVerdict;
  reasoning: string;
  perQuestionScores: number[];
}

export interface RecoveryCoordinationPlan {
  safeHandoffDesk: string;
  deskHours: string;
  zoneName: string;
  lat: number;
  lng: number;
  qrPayload: string;
  instructions: string;
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'near',
  'have',
  'lost',
  'found',
  'item',
  'its',
  'was',
  'are',
  'into',
  'inside',
  'around',
  'please',
  'black',
  'case',
]);

/**
 * Tokenizes freeform text into normalized alphanumeric keywords while discarding short stop-words.
 */
export function tokenizeText(input: string): string[] {
  return sanitizeUserInput(input)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

function detectCategoryFromHints(text: string, fallback?: ItemCategory): ItemCategory {
  const lower = text.toLowerCase();
  if (/(macbook|laptop|iphone|phone|ipad|tablet|airpods|earbuds|headphone|charger|watch|camera|pixel|galaxy|dell|lenovo)/.test(lower)) {
    return 'Electronics';
  }
  if (/(id card|student id|badge|passport|license|driver|smartcard|access card)/.test(lower)) {
    return 'ID Card';
  }
  if (/(wallet|purse|cardholder|leather|cash|credit card|billfold)/.test(lower)) {
    return 'Wallet';
  }
  if (/(keys|keychain|glasses|sunglasses|umbrella|bottle|flask|ring|backpack|bag|jacket|hoodie)/.test(lower)) {
    return 'Accessories';
  }
  if (/(book|textbook|notebook|journal|binder|kindle|novel)/.test(lower)) {
    return 'Books';
  }
  return fallback ?? 'Other';
}

function detectColorFromHints(text: string): string {
  const colors = [
    'midnight blue',
    'space gray',
    'rose gold',
    'silver',
    'black',
    'white',
    'navy',
    'blue',
    'red',
    'brown',
    'tan',
    'green',
    'gold',
    'purple',
    'yellow',
    'gray',
  ];
  const lower = text.toLowerCase();
  return colors.find((c) => lower.includes(c)) ?? 'Dark / Neutral';
}

function detectBrandFromHints(text: string, category: ItemCategory): string {
  const brands = [
    'Apple',
    'Samsung',
    'Sony',
    'Dell',
    'HP',
    'Lenovo',
    'Bose',
    'Anker',
    'Herschel',
    'Fossil',
    'Coach',
    'Hydro Flask',
    'Yeti',
    'Ray-Ban',
    'Nike',
    'Logitech',
  ];
  const lower = text.toLowerCase();
  const matched = brands.find((b) => lower.includes(b.toLowerCase()));
  if (matched) {
    return matched;
  }
  if (category === 'ID Card') return 'Institutional Badge';
  if (category === 'Wallet') return 'Classic Leather';
  return 'Unbranded / Standard';
}

/**
 * Agent 1 deterministic simulation engine: extracts zero-PII public summary,
 * structured private vault attributes, and sensitivity classification from notes/filenames.
 */
export function simulateFoundItemIntake(params: {
  finderNotes?: string;
  fileName?: string;
  zoneName: string;
  preferredCategory?: ItemCategory;
}): IntakeAnalysisResult {
  const combined = `${params.finderNotes ?? ''} ${params.fileName ?? ''}`.trim();
  const category = detectCategoryFromHints(combined, params.preferredCategory);
  const color = detectColorFromHints(combined);
  const brand = detectBrandFromHints(combined, category);
  const sensitivityLevel: SensitivityLevel =
    category === 'ID Card' || category === 'Wallet' || category === 'Electronics'
      ? 'HIGH'
      : 'STANDARD';

  const cleanNotes = redactPII(params.finderNotes ?? '');
  const genericLabelByCategory: Record<ItemCategory, string> = {
    Electronics: `Unclaimed ${color} Electronic Device found near ${params.zoneName}`,
    'ID Card': `Sealed Identification Credential recovered near ${params.zoneName}`,
    Wallet: `Unclaimed ${color} Pocket Wallet secured near ${params.zoneName}`,
    Accessories: `${color} Personal Accessory found near ${params.zoneName}`,
    Books: `Book or Study Material recovered near ${params.zoneName}`,
    Other: `Personal Item secured near ${params.zoneName}`,
  };

  const tokenList = tokenizeText(cleanNotes);
  const hiddenDetails: HiddenItemDetails = {
    brand,
    primaryColor: color,
    ocrText:
      category === 'ID Card'
        ? 'Institutional Holder ID & Department Stamp Sealed'
        : tokenList.slice(0, 4).join(' ') || 'Standard manufacturer label',
    distinguishingMarks:
      cleanNotes.length > 6
        ? cleanNotes
        : `Minor surface wear observed at ${params.zoneName}`,
    wallpaperOrCase:
      category === 'Electronics'
        ? cleanNotes.toLowerCase().includes('sticker')
          ? 'Custom decal / sticker on outer shell'
          : 'Protective sleeve / lockscreen pattern present'
        : `${color} exterior finish`,
    contents:
      category === 'Wallet'
        ? ['Transit card', 'Membership card']
        : category === 'Books'
          ? ['Handwritten margin notes']
          : ['No loose attachments'],
    rawVisualNotes: cleanNotes || `Logged via intake near ${params.zoneName}`,
  };

  return {
    category,
    publicSummary: genericLabelByCategory[category],
    sensitivityLevel,
    hiddenDetails,
    engineMode: 'simulation',
  };
}

/**
 * Agent 1 Lost-Item extractor: parses a user's natural language lost report into
 * structured search clues for Agent 2 matching.
 */
export function extractLostReportClues(params: {
  title: string;
  description: string;
  brandHint?: string;
  colorHint?: string;
  uniqueMarkHint?: string;
  category?: ItemCategory;
}): { category: ItemCategory; clues: LostReferenceClues } {
  const combined = `${params.title} ${params.description} ${params.brandHint ?? ''} ${params.colorHint ?? ''} ${params.uniqueMarkHint ?? ''}`;
  const category = params.category ?? detectCategoryFromHints(combined);
  const keywords = Array.from(new Set(tokenizeText(combined))).slice(0, 18);

  return {
    category,
    clues: {
      brand: params.brandHint?.trim() || detectBrandFromHints(combined, category),
      color: params.colorHint?.trim() || detectColorFromHints(combined),
      uniqueMarks: params.uniqueMarkHint?.trim() || sanitizeUserInput(params.description),
      keywords,
    },
  };
}

/**
 * Agent 2: Spatio-Temporal & Multimodal Matching Engine.
 * Evaluates Semantic Similarity (50%), Spatial Proximity (30%), and Temporal Plausibility (20%),
 * heavily penalizing impossible timelines where `foundTimestamp < lostTimestamp`.
 */
export function scoreSpatioTemporalMatch(
  foundItem: Pick<
    FoundItemRecord,
    | 'environmentId'
    | 'zoneId'
    | 'zoneName'
    | 'lat'
    | 'lng'
    | 'category'
    | 'publicSummary'
    | 'hiddenDetails'
    | 'foundTimestamp'
  >,
  lostReport: Pick<
    LostReportRecord,
    | 'environmentId'
    | 'zoneId'
    | 'zoneName'
    | 'lat'
    | 'lng'
    | 'category'
    | 'title'
    | 'description'
    | 'referenceClues'
    | 'lostTimestamp'
  >,
): SpatioTemporalMatchScore {
  if (foundItem.environmentId !== lostReport.environmentId) {
    return {
      totalScore: 0,
      semanticScore: 0,
      spatialScore: 0,
      temporalScore: 0,
      rationale: 'Different deployment venues; cross-venue match excluded.',
    };
  }

  // 1. Semantic & Visual Similarity (0..100)
  const foundText = [
    foundItem.category,
    foundItem.publicSummary,
    foundItem.hiddenDetails.brand,
    foundItem.hiddenDetails.primaryColor,
    foundItem.hiddenDetails.ocrText,
    foundItem.hiddenDetails.distinguishingMarks,
    foundItem.hiddenDetails.wallpaperOrCase,
    foundItem.hiddenDetails.contents.join(' '),
    foundItem.hiddenDetails.rawVisualNotes,
  ].join(' ');

  const lostText = [
    lostReport.category,
    lostReport.title,
    lostReport.description,
    lostReport.referenceClues.brand ?? '',
    lostReport.referenceClues.color ?? '',
    lostReport.referenceClues.uniqueMarks ?? '',
    lostReport.referenceClues.keywords.join(' '),
  ].join(' ');

  const foundTokens = new Set(tokenizeText(foundText));
  const lostTokens = new Set(tokenizeText(lostText));
  let overlapCount = 0;
  for (const token of lostTokens) {
    if (foundTokens.has(token)) {
      overlapCount += 1;
    } else {
      for (const ft of foundTokens) {
        if (ft.length >= 4 && token.length >= 4 && (ft.includes(token) || token.includes(ft))) {
          overlapCount += 0.7;
          break;
        }
      }
    }
  }

  const categoryMatches = foundItem.category === lostReport.category;
  const unionSize = Math.max(1, Math.min(foundTokens.size, lostTokens.size));
  const tokenRatio = Math.min(1, overlapCount / Math.max(2, unionSize * 0.6));
  const brandBoost =
    foundItem.hiddenDetails.brand &&
    lostReport.referenceClues.brand &&
    foundItem.hiddenDetails.brand.toLowerCase() === lostReport.referenceClues.brand.toLowerCase()
      ? 15
      : 0;

  let semanticScore = Math.round(
    (categoryMatches ? 35 : 5) + tokenRatio * 55 + brandBoost,
  );
  semanticScore = Math.max(0, Math.min(100, semanticScore));
  if (!categoryMatches) {
    semanticScore = Math.min(semanticScore, 35);
  }

  // 2. Spatial Proximity (0..100)
  const exactZoneMatch =
    foundItem.zoneId.toLowerCase() === lostReport.zoneId.toLowerCase() ||
    foundItem.zoneName.toLowerCase() === lostReport.zoneName.toLowerCase();
  const distanceMeters = calculateGeoDistanceMeters(
    foundItem.lat,
    foundItem.lng,
    lostReport.lat,
    lostReport.lng,
  );
  let spatialScore = 25;
  if (exactZoneMatch || distanceMeters <= 60) {
    spatialScore = 100;
  } else if (distanceMeters <= 180) {
    spatialScore = 82;
  } else if (distanceMeters <= 350) {
    spatialScore = 62;
  } else if (distanceMeters <= 650) {
    spatialScore = 40;
  }

  // 3. Temporal Plausibility (0..100)
  const foundMs = new Date(foundItem.foundTimestamp).getTime();
  const lostMs = new Date(lostReport.lostTimestamp).getTime();
  const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);

  let temporalScore = 0;
  let timelinePenalty = 0;
  if (diffHours < 0) {
    // Impossible timeline: found BEFORE owner says they lost it
    temporalScore = 0;
    timelinePenalty = 35;
  } else if (diffHours <= 24) {
    temporalScore = 100;
  } else if (diffHours <= 72) {
    temporalScore = 90;
  } else if (diffHours <= 168) {
    temporalScore = 78;
  } else {
    temporalScore = 55;
  }

  const weighted = Math.round(
    semanticScore * 0.5 + spatialScore * 0.3 + temporalScore * 0.2 - timelinePenalty,
  );
  const totalScore = Math.max(0, Math.min(100, weighted));

  const rationaleParts = [
    categoryMatches
      ? `Category aligned (${foundItem.category})`
      : `Category mismatch (${foundItem.category} vs ${lostReport.category})`,
    exactZoneMatch
      ? `same zone (${foundItem.zoneName})`
      : `${distanceMeters}m spatial separation`,
    diffHours < 0
      ? `timeline conflict (found ${Math.abs(Math.round(diffHours))}h before reported loss)`
      : `plausible ${Math.max(0, Math.round(diffHours))}h recovery window`,
  ];

  return {
    totalScore,
    semanticScore,
    spatialScore,
    temporalScore,
    rationale: rationaleParts.join(' · '),
  };
}

/**
 * Agent 3: Dynamically generates 3 targeted security questions from an item's
 * sealed `hiddenDetails` without ever leaking ground-truth answers in the prompts.
 */
export function generateSecurityQuestionsFromHiddenDetails(
  category: ItemCategory,
  _hiddenDetails: HiddenItemDetails,
): string[] {
  if (category === 'Electronics') {
    return [
      'What is the exact brand and primary color/finish of this device?',
      'Describe the protective case, stickers, decals, or lockscreen wallpaper on the item.',
      'Mention any distinguishing scratches, engravings, or visible text/serial clue.',
    ];
  }
  if (category === 'ID Card') {
    return [
      'What full name or department/affiliation appears on the credential?',
      'What is the primary color/lanyard or sleeve style holding the card?',
      'Share the last 3-4 characters of the ID number or any visible sticker/hole-punch mark.',
    ];
  }
  if (category === 'Wallet') {
    return [
      'What is the brand, material, and primary color of the wallet?',
      'Name at least two specific cards, passes, or items tucked inside.',
      'Describe any unique wear marks, stitching, initials, or zipper/clasp detail.',
    ];
  }
  return [
    'What is the brand/make and exact primary color of the item?',
    'Describe any unique marks, stickers, engravings, or custom accessories attached to it.',
    'What specific contents, text labels, or inner details can confirm ownership?',
  ];
}

function scoreSingleAnswer(expectedCorpus: string, answer: string): number {
  const cleanAnswer = sanitizeUserInput(answer).toLowerCase();
  if (!cleanAnswer || cleanAnswer.length < 2) {
    return 0;
  }
  const expectedTokens = tokenizeText(expectedCorpus);
  const answerTokens = tokenizeText(cleanAnswer);
  if (expectedTokens.length === 0 || answerTokens.length === 0) {
    return 0;
  }

  let matched = 0;
  for (const ansToken of answerTokens) {
    if (expectedTokens.includes(ansToken)) {
      matched += 1;
      continue;
    }
    const partialMatch = expectedTokens.some(
      (exp) =>
        exp.length >= 3 &&
        ansToken.length >= 3 &&
        (exp.includes(ansToken) || ansToken.includes(exp)),
    );
    if (partialMatch) {
      matched += 0.75;
    }
  }

  // Reward concise accurate answers relative to the answer's own specificity and ground-truth coverage
  const precision = matched / answerTokens.length;
  const recall = matched / Math.min(4, expectedTokens.length);
  const combined = Math.round((precision * 0.55 + Math.min(1, recall) * 0.45) * 100);
  return Math.max(0, Math.min(100, combined));
}

/**
 * Agent 3 Gatekeeper Grader: semantically grades a claimant's 3 answers against
 * the sealed `hiddenDetails` ground truth.
 * Verdicts: `APPROVED` (>= 75), `MANUAL_REVIEW` (50-74), `REJECTED` (< 50).
 */
export function gradeOwnershipAnswers(
  hiddenDetails: HiddenItemDetails,
  answers: string[],
): VerificationGradeResult {
  const q1Corpus = `${hiddenDetails.brand} ${hiddenDetails.primaryColor}`;
  const q2Corpus = `${hiddenDetails.wallpaperOrCase} ${hiddenDetails.contents.join(' ')} ${hiddenDetails.primaryColor}`;
  const q3Corpus = `${hiddenDetails.distinguishingMarks} ${hiddenDetails.ocrText} ${hiddenDetails.rawVisualNotes} ${hiddenDetails.contents.join(' ')}`;

  const s1 = scoreSingleAnswer(q1Corpus, answers[0] ?? '');
  const s2 = scoreSingleAnswer(q2Corpus, answers[1] ?? '');
  const s3 = scoreSingleAnswer(q3Corpus, answers[2] ?? '');

  const perQuestionScores = [s1, s2, s3];
  const score = Math.round(s1 * 0.35 + s2 * 0.35 + s3 * 0.3);

  let verdict: ClaimVerdict = 'REJECTED';
  let reasoning =
    'Provided clues do not match the sealed visual vault evidence with sufficient confidence.';

  if (score >= 75) {
    verdict = 'APPROVED';
    reasoning =
      'High-confidence ownership match across brand/finish, unique attributes, and sealed vault evidence.';
  } else if (score >= 50) {
    verdict = 'MANUAL_REVIEW';
    reasoning =
      'Partial attribute alignment detected; escalated to Security Desk for human visual confirmation.';
  }

  return {
    score,
    verdict,
    reasoning,
    perQuestionScores,
  };
}

/**
 * Agent 4: Generates safe handoff recommendation and one-time recovery pass payload
 * for an approved owner claim.
 */
export function buildRecoveryCoordinationPlan(params: {
  foundItemId: string;
  environmentId: EnvironmentId;
  zoneId: string;
  recoveryPin: string;
}): RecoveryCoordinationPlan {
  const zone = getVenueZone(params.environmentId, params.zoneId);
  const qrPayload = JSON.stringify({
    protocol: 'VAULTMATCH_HANDOFF_V1',
    itemId: params.foundItemId,
    zone: zone.name,
    desk: zone.securityDesk,
    pinHint: `****${params.recoveryPin.slice(-2)}`,
  });

  return {
    safeHandoffDesk: zone.securityDesk,
    deskHours: zone.deskHours,
    zoneName: zone.name,
    lat: zone.lat,
    lng: zone.lng,
    qrPayload,
    instructions: `Present this Recovery QR Pass and share the 6-digit Handover PIN only at ${zone.securityDesk} (${zone.deskHours}).`,
  };
}

import { GoogleGenAI } from '@google/genai';
import {
  generateSecurityQuestionsFromHiddenDetails,
  gradeOwnershipAnswers,
  simulateFoundItemIntake,
  type IntakeAnalysisResult,
  type VerificationGradeResult,
} from '../../../shared/agents.js';
import {
  ITEM_CATEGORIES,
  type ClaimVerdict,
  type HiddenItemDetails,
  type ItemCategory,
  type SensitivityLevel,
} from '../../../shared/schema.js';
import { redactPII, sanitizeUserInput } from '../../../shared/security.js';
import { APP_CONFIG } from '../config.js';

const MODEL_NAME = 'gemini-2.5-flash';

async function withExponentialBackoff<T>(
  operation: () => Promise<T>,
  maxRetries = 3,
): Promise<T> {
  let attempt = 0;
  let lastError: unknown;
  while (attempt < maxRetries) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      attempt += 1;
      if (attempt >= maxRetries) {
        break;
      }
      const delayMs = 400 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function parseJsonObject(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Agent 1 AI Vision & Redaction Service.
 * Uses `@google/genai` (`gemini-2.5-flash`) with exponential backoff when `GEMINI_API_KEY`
 * is configured, and falls back deterministically to `simulateFoundItemIntake` otherwise.
 */
export async function analyzeFoundItemWithAI(params: {
  imageBase64?: string;
  mimeType?: string;
  finderNotes?: string;
  fileName?: string;
  zoneName: string;
  preferredCategory?: ItemCategory;
}): Promise<IntakeAnalysisResult> {
  if (!APP_CONFIG.isGeminiConfigured) {
    return simulateFoundItemIntake({
      finderNotes: params.finderNotes,
      fileName: params.fileName,
      zoneName: params.zoneName,
      preferredCategory: params.preferredCategory,
    });
  }

  try {
    const ai = new GoogleGenAI({ apiKey: APP_CONFIG.geminiApiKey });
    const prompt = [
      'You are Agent 1 (Intake & Privacy Redaction) for VaultMatch AI Lost & Found.',
      `Location zone: ${params.zoneName}. Finder notes: ${sanitizeUserInput(params.finderNotes ?? 'None')}.`,
      'Return STRICT JSON ONLY with keys:',
      '- category: one of "Electronics" | "ID Card" | "Wallet" | "Accessories" | "Books" | "Other"',
      '- publicSummary: generic safe description with ZERO PII (no names, emails, phones, ID numbers)',
      '- sensitivityLevel: "HIGH" (IDs, wallets, electronics) or "STANDARD"',
      '- hiddenDetails: { brand, primaryColor, ocrText, distinguishingMarks, wallpaperOrCase, contents: string[], rawVisualNotes }',
    ].join('\n');

    const contents: Array<string | { inlineData: { mimeType: string; data: string } }> = [prompt];
    if (params.imageBase64 && params.mimeType) {
      contents.push({
        inlineData: {
          mimeType: params.mimeType,
          data: params.imageBase64,
        },
      });
    }

    const response = await withExponentialBackoff(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents,
      }),
    );

    const parsed = parseJsonObject(response.text ?? '');
    if (!parsed) {
      throw new Error('Unparseable Gemini JSON');
    }

    const rawCategory = String(parsed.category ?? '');
    const category: ItemCategory = (ITEM_CATEGORIES as readonly string[]).includes(rawCategory)
      ? (rawCategory as ItemCategory)
      : params.preferredCategory ?? 'Other';

    const sensitivityLevel: SensitivityLevel =
      parsed.sensitivityLevel === 'HIGH' || parsed.sensitivityLevel === 'STANDARD'
        ? parsed.sensitivityLevel
        : category === 'ID Card' || category === 'Wallet' || category === 'Electronics'
          ? 'HIGH'
          : 'STANDARD';

    const rawHidden = (parsed.hiddenDetails ?? {}) as Record<string, unknown>;
    const hiddenDetails: HiddenItemDetails = {
      brand: sanitizeUserInput(String(rawHidden.brand ?? 'Standard')),
      primaryColor: sanitizeUserInput(String(rawHidden.primaryColor ?? 'Dark / Neutral')),
      ocrText: sanitizeUserInput(String(rawHidden.ocrText ?? 'None detected')),
      distinguishingMarks: sanitizeUserInput(
        String(rawHidden.distinguishingMarks ?? 'None specified'),
      ),
      wallpaperOrCase: sanitizeUserInput(String(rawHidden.wallpaperOrCase ?? 'Standard finish')),
      contents: Array.isArray(rawHidden.contents)
        ? rawHidden.contents.map((c) => sanitizeUserInput(String(c))).slice(0, 6)
        : [],
      rawVisualNotes: sanitizeUserInput(
        String(rawHidden.rawVisualNotes ?? params.finderNotes ?? ''),
      ),
    };

    return {
      category,
      publicSummary: redactPII(
        String(parsed.publicSummary ?? `Unclaimed ${category} recovered near ${params.zoneName}`),
      ),
      sensitivityLevel,
      hiddenDetails,
      engineMode: 'gemini',
    };
  } catch {
    return simulateFoundItemIntake({
      finderNotes: params.finderNotes,
      fileName: params.fileName,
      zoneName: params.zoneName,
      preferredCategory: params.preferredCategory,
    });
  }
}

/**
 * Agent 3 Security Question Generator (Gemini 2.5 Flash with deterministic fallback).
 */
export async function generateSecurityQuestionsWithAI(
  category: ItemCategory,
  hiddenDetails: HiddenItemDetails,
): Promise<string[]> {
  if (!APP_CONFIG.isGeminiConfigured) {
    return generateSecurityQuestionsFromHiddenDetails(category, hiddenDetails);
  }

  try {
    const ai = new GoogleGenAI({ apiKey: APP_CONFIG.geminiApiKey });
    const prompt = [
      'Generate exactly 3 ownership verification questions for a lost item based on its private attributes.',
      'CRITICAL: NEVER reveal or hint at the answers inside the questions.',
      `Category: ${category}`,
      `Private Attributes: ${JSON.stringify(hiddenDetails)}`,
      'Return STRICT JSON ONLY: { "questions": ["q1", "q2", "q3"] }',
    ].join('\n');

    const response = await withExponentialBackoff(() =>
      ai.models.generateContent({ model: MODEL_NAME, contents: prompt }),
    );
    const parsed = parseJsonObject(response.text ?? '');
    if (parsed && Array.isArray(parsed.questions) && parsed.questions.length === 3) {
      const candidateQuestions = parsed.questions.map((q) => sanitizeUserInput(String(q)));
      const joined = candidateQuestions.join(' ').toLowerCase();
      const brandLeak =
        hiddenDetails.brand.length >= 3 && joined.includes(hiddenDetails.brand.toLowerCase());
      const ocrLeak =
        hiddenDetails.ocrText.length >= 4 && joined.includes(hiddenDetails.ocrText.toLowerCase());
      if (!brandLeak && !ocrLeak) {
        return candidateQuestions;
      }
    }
  } catch {
    // Fallback below
  }

  return generateSecurityQuestionsFromHiddenDetails(category, hiddenDetails);
}

/**
 * Agent 3 Semantic Grader (Gemini 2.5 Flash with deterministic fallback).
 */
export async function gradeAnswersWithAI(
  hiddenDetails: HiddenItemDetails,
  questions: string[],
  answers: string[],
): Promise<VerificationGradeResult> {
  if (!APP_CONFIG.isGeminiConfigured) {
    return gradeOwnershipAnswers(hiddenDetails, answers);
  }

  try {
    const ai = new GoogleGenAI({ apiKey: APP_CONFIG.geminiApiKey });
    const prompt = [
      'You are Agent 3 (Ownership Verification Gatekeeper). Grade the claimant answers against ground truth.',
      `Ground truth hidden details: ${JSON.stringify(hiddenDetails)}`,
      `Questions: ${JSON.stringify(questions)}`,
      `Claimant answers: ${JSON.stringify(answers)}`,
      'Return STRICT JSON ONLY: { "score": 0-100, "reasoning": "concise explanation", "perQuestionScores": [n1, n2, n3] }',
    ].join('\n');

    const response = await withExponentialBackoff(() =>
      ai.models.generateContent({ model: MODEL_NAME, contents: prompt }),
    );
    const parsed = parseJsonObject(response.text ?? '');
    if (parsed && typeof parsed.score === 'number') {
      const score = Math.max(0, Math.min(100, Math.round(parsed.score)));
      const verdict: ClaimVerdict =
        score >= 75 ? 'APPROVED' : score >= 50 ? 'MANUAL_REVIEW' : 'REJECTED';
      return {
        score,
        verdict,
        reasoning: sanitizeUserInput(
          String(parsed.reasoning ?? 'Evaluated against sealed vault evidence.'),
        ),
        perQuestionScores: Array.isArray(parsed.perQuestionScores)
          ? parsed.perQuestionScores.map((n) => Number(n) || 0).slice(0, 3)
          : [score, score, score],
      };
    }
  } catch {
    // Fallback below
  }

  return gradeOwnershipAnswers(hiddenDetails, answers);
}

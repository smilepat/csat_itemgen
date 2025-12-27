import { GeneratedItem, Blueprint, TDPPreset, ItemRequest, ERROR_CODES, IDensLevel } from '../../sheets/schema';
import { llmClient } from '../../utils/llmClient';
import { TDPMetrics } from './ruleCheck';

export interface DifficultyAuditResult {
  success: boolean;
  tdp_pass: boolean;
  cb_pass: boolean;
  tdp_metrics: TDPMetrics & {
    ar?: number;       // Abstractness ratio
    ldr_high?: number; // High-level word ratio
    ldr_mid?: number;  // Mid-level word ratio
    ldr_low?: number;  // Low-level word ratio
    idens_level?: IDensLevel;
  };
  ds_re_scored: number;
  mismatch_reasons: string[];
  tokens_used?: { input: number; output: number };
}

interface DifficultyLLMOutput {
  id: number;   // Inference Depth
  cp: number;   // Clue Prominence
  idp: number;  // Inter-option Discrimination Power
  ex: number;   // Explicitness
  dp: number;   // Distractor Plausibility
  osd: number;  // Option Semantic Distance
  nl: number;   // Negation Load
  itl: number;  // Inference Type Load
  ds_total: number;
  reasoning: string;
  matches_target: boolean;
}

/**
 * Difficulty Audit: Verify both TDP (code) and CB/DS (LLM)
 */
export async function auditDifficulty(
  item: GeneratedItem,
  request: ItemRequest,
  blueprint: Blueprint,
  tdp: TDPPreset,
  tdpMetrics: TDPMetrics
): Promise<DifficultyAuditResult> {
  const mismatchReasons: string[] = [];

  // ============================================================
  // Part 1: TDP Validation (Code-based)
  // ============================================================

  // Word count check
  const wcPass = tdpMetrics.wc >= tdp.wc_min && tdpMetrics.wc <= tdp.wc_max;
  if (!wcPass) {
    mismatchReasons.push(`WC ${tdpMetrics.wc} outside range [${tdp.wc_min}, ${tdp.wc_max}]`);
  }

  // WPS check
  const wpsPass = tdpMetrics.wps_avg >= tdp.wps_min && tdpMetrics.wps_avg <= tdp.wps_max;
  if (!wpsPass) {
    mismatchReasons.push(`WPS ${tdpMetrics.wps_avg.toFixed(1)} outside range [${tdp.wps_min}, ${tdp.wps_max}]`);
  }

  // CPS check (approximate)
  const cpsPass = tdpMetrics.cps_avg >= tdp.cps_min && tdpMetrics.cps_avg <= tdp.cps_max;
  if (!cpsPass) {
    mismatchReasons.push(`CPS ${tdpMetrics.cps_avg.toFixed(1)} outside range [${tdp.cps_min}, ${tdp.cps_max}]`);
  }

  // Calculate additional TDP metrics
  const extendedMetrics = calculateExtendedMetrics(item.passage);

  const tdp_pass = wcPass && wpsPass; // CPS is approximate, don't fail on it

  // ============================================================
  // Part 2: CB/DS Re-scoring (LLM-based)
  // ============================================================

  const systemPrompt = `You are an expert in CSAT item difficulty assessment.
Re-evaluate the cognitive difficulty of this completed item.

SCORING DIMENSIONS (each 1-5 unless noted):
- ID (Inference Depth): 1=explicit, 5=multi-step inference required
- CP (Clue Prominence): 1=obvious clues, 5=subtle/hidden clues
- IDP (Inter-option Discrimination Power): 1=easy to distinguish, 5=options very similar
- EX (Explicitness): 1=very explicit, 5=highly implicit
- DP (Distractor Plausibility): 1=obvious distractors, 5=very plausible distractors
- OSD (Option Semantic Distance): 1=options far apart, 5=options very close
- NL (Negation Load): 0-3, 0=no negation, 3=complex negation
- ITL (Inference Type Load): 1=simple recall, 5=complex reasoning

Calculate DS_TOTAL as the weighted sum (provide the actual total).

TARGET DS RANGE: ${request.target_ds_min} ~ ${request.target_ds_max}

OUTPUT (JSON):
{
  "id": number,
  "cp": number,
  "idp": number,
  "ex": number,
  "dp": number,
  "osd": number,
  "nl": number,
  "itl": number,
  "ds_total": number,
  "reasoning": "brief explanation of your scoring",
  "matches_target": true/false
}`;

  const optionsFormatted = item.options.map((opt, i) => `${i + 1}. ${opt}`).join('\n');

  const userPrompt = `ITEM TYPE: ${item.p_no}

PASSAGE:
${item.passage}

QUESTION:
${item.question}

OPTIONS:
${optionsFormatted}

CORRECT ANSWER: Option ${item.correct_answer}

Re-score this item's cognitive difficulty:`;

  const { data, response } = await llmClient.callForJson<DifficultyLLMOutput>(
    systemPrompt,
    userPrompt,
    { temperature: 0.2, maxTokens: 1000 }
  );

  if (!response.success || !data) {
    // LLM failed, but we can still report TDP results
    return {
      success: false,
      tdp_pass,
      cb_pass: false,
      tdp_metrics: { ...tdpMetrics, ...extendedMetrics },
      ds_re_scored: 0,
      mismatch_reasons: [...mismatchReasons, 'DS re-scoring failed: ' + (response.error || 'Unknown error')],
      tokens_used: response.tokens_used,
    };
  }

  // Check if re-scored DS matches target range
  const dsInRange = data.ds_total >= request.target_ds_min && data.ds_total <= request.target_ds_max;
  if (!dsInRange) {
    mismatchReasons.push(
      `Re-scored DS ${data.ds_total} outside target [${request.target_ds_min}, ${request.target_ds_max}]`
    );
  }

  // Check if re-scored DS matches original blueprint
  const dsDelta = Math.abs(data.ds_total - blueprint.ds_total);
  if (dsDelta > 2) {
    mismatchReasons.push(
      `Re-scored DS ${data.ds_total} differs from blueprint DS ${blueprint.ds_total} by ${dsDelta}`
    );
  }

  const cb_pass = dsInRange && dsDelta <= 2;

  return {
    success: tdp_pass && cb_pass,
    tdp_pass,
    cb_pass,
    tdp_metrics: { ...tdpMetrics, ...extendedMetrics },
    ds_re_scored: data.ds_total,
    mismatch_reasons: mismatchReasons,
    tokens_used: response.tokens_used,
  };
}

/**
 * Calculate extended TDP metrics (approximate)
 */
function calculateExtendedMetrics(passage: string): {
  ar?: number;
  ldr_high?: number;
  ldr_mid?: number;
  ldr_low?: number;
  idens_level?: IDensLevel;
} {
  const words = passage.toLowerCase().split(/\s+/).filter(w => w.length > 0);
  const totalWords = words.length;

  if (totalWords === 0) {
    return {};
  }

  // Simple heuristics for vocabulary level
  // In a real implementation, you'd use a word frequency list

  // Abstract words heuristic (words ending in -tion, -ity, -ness, -ment, etc.)
  const abstractSuffixes = /(tion|sion|ity|ness|ment|ance|ence|ism|ology)$/;
  const abstractWords = words.filter(w => abstractSuffixes.test(w));
  const ar = abstractWords.length / totalWords;

  // Word length as proxy for vocabulary level
  const longWords = words.filter(w => w.length > 8);
  const medWords = words.filter(w => w.length >= 5 && w.length <= 8);
  const shortWords = words.filter(w => w.length < 5);

  const ldr_high = longWords.length / totalWords;
  const ldr_mid = medWords.length / totalWords;
  const ldr_low = shortWords.length / totalWords;

  // Idea density approximation
  // Count unique content words / total sentences
  const sentences = passage.split(/[.!?]+/).filter(s => s.trim().length > 0);
  const stopWords = new Set(['the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might',
    'must', 'shall', 'can', 'need', 'dare', 'ought', 'used', 'to', 'of', 'in', 'for', 'on', 'with',
    'at', 'by', 'from', 'as', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
    'between', 'under', 'again', 'further', 'then', 'once', 'here', 'there', 'when', 'where', 'why',
    'how', 'all', 'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only',
    'own', 'same', 'so', 'than', 'too', 'very', 'just', 'and', 'but', 'if', 'or', 'because', 'until',
    'while', 'this', 'that', 'these', 'those', 'it', 'its']);

  const contentWords = words.filter(w => !stopWords.has(w) && w.length > 2);
  const uniqueContentWords = new Set(contentWords);
  const ideaDensity = sentences.length > 0 ? uniqueContentWords.size / sentences.length : 0;

  let idens_level: IDensLevel;
  if (ideaDensity < 5) {
    idens_level = 'LOW';
  } else if (ideaDensity < 10) {
    idens_level = 'MID';
  } else {
    idens_level = 'HIGH';
  }

  return {
    ar: Math.round(ar * 100) / 100,
    ldr_high: Math.round(ldr_high * 100) / 100,
    ldr_mid: Math.round(ldr_mid * 100) / 100,
    ldr_low: Math.round(ldr_low * 100) / 100,
    idens_level,
  };
}

/**
 * Determine error code based on audit result
 */
export function getErrorCodeFromAudit(result: DifficultyAuditResult): string {
  if (!result.tdp_pass) {
    // TDP failures
    if (result.mismatch_reasons.some(r => r.includes('WC'))) {
      return ERROR_CODES.FAIL_TDP_WC;
    }
    if (result.mismatch_reasons.some(r => r.includes('WPS'))) {
      return ERROR_CODES.FAIL_TDP_WPS;
    }
    if (result.mismatch_reasons.some(r => r.includes('CPS'))) {
      return ERROR_CODES.FAIL_TDP_CPS;
    }
    return ERROR_CODES.FAIL_TDP_WC;
  }

  if (!result.cb_pass) {
    // DS mismatch
    if (result.ds_re_scored < result.tdp_metrics.wc) {
      return ERROR_CODES.FAIL_DS_TOO_LOW;
    }
    return ERROR_CODES.FAIL_DS_MISMATCH;
  }

  return ERROR_CODES.FAIL_DS_MISMATCH;
}

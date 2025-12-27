import { GeneratedItem, Blueprint, ERROR_CODES } from '../../sheets/schema';
import { llmClient } from '../../utils/llmClient';

export interface VerifyResult {
  success: boolean;
  answer_unique: boolean;
  distractors_plausible: boolean;
  logic_sound: boolean;
  issues: VerifyIssue[];
  tokens_used?: { input: number; output: number };
}

export interface VerifyIssue {
  type: 'answer_not_unique' | 'weak_distractor' | 'logic_flaw' | 'ambiguous';
  description: string;
  option_index?: number;
  severity: 'critical' | 'major' | 'minor';
}

interface VerifyLLMOutput {
  answer_unique: boolean;
  answer_uniqueness_explanation: string;
  distractors_assessment: {
    option: number;
    plausible: boolean;
    issue?: string;
  }[];
  logic_assessment: {
    sound: boolean;
    issues?: string[];
  };
  overall_pass: boolean;
}

/**
 * LLM Verifier: Check logic, answer uniqueness, and distractor quality
 */
export async function verifyItem(
  item: GeneratedItem,
  blueprint: Blueprint
): Promise<VerifyResult> {
  const systemPrompt = `You are an expert CSAT English test item reviewer.
Your task is to verify the logical validity and quality of a test item.

VERIFICATION CRITERIA:

1. ANSWER UNIQUENESS (Critical)
   - Is there exactly ONE correct answer among the 5 options?
   - Could any other option also be considered correct?
   - Is the correct answer clearly supported by the passage?

2. DISTRACTOR PLAUSIBILITY
   - Each distractor should be plausible enough to attract test-takers who don't understand
   - But each distractor must be clearly wrong upon careful analysis
   - Distractors should NOT be correct or equally valid as the answer

3. LOGIC SOUNDNESS
   - Does the question test what it's supposed to test?
   - Is the reasoning required to get the answer fair and clear?
   - Are there any logical flaws or unfair tricks?

OUTPUT (JSON):
{
  "answer_unique": true/false,
  "answer_uniqueness_explanation": "string explaining why the answer is/isn't unique",
  "distractors_assessment": [
    {"option": 1, "plausible": true/false, "issue": "optional issue description"},
    {"option": 2, "plausible": true/false, "issue": "..."},
    {"option": 3, "plausible": true/false, "issue": "..."},
    {"option": 4, "plausible": true/false, "issue": "..."},
    {"option": 5, "plausible": true/false, "issue": "..."}
  ],
  "logic_assessment": {
    "sound": true/false,
    "issues": ["list of issues if any"]
  },
  "overall_pass": true/false
}`;

  const optionsFormatted = item.options.map((opt, i) => `${i + 1}. ${opt}`).join('\n');

  const userPrompt = `ITEM TYPE: ${item.p_no} (${item.section})
EXPECTED REASONING PATTERN: ${blueprint.reasoning_pattern}
TARGET DIFFICULTY: DS = ${blueprint.ds_total}

PASSAGE:
${item.passage}

QUESTION:
${item.question}

OPTIONS:
${optionsFormatted}

MARKED CORRECT ANSWER: Option ${item.correct_answer}

Verify this item and provide your assessment:`;

  const { data, response } = await llmClient.callForJson<VerifyLLMOutput>(
    systemPrompt,
    userPrompt,
    { temperature: 0.2, maxTokens: 2000 }
  );

  if (!response.success || !data) {
    return {
      success: false,
      answer_unique: false,
      distractors_plausible: false,
      logic_sound: false,
      issues: [{
        type: 'logic_flaw',
        description: response.error || 'Verification failed',
        severity: 'critical',
      }],
      tokens_used: response.tokens_used,
    };
  }

  const issues: VerifyIssue[] = [];

  // Process answer uniqueness
  if (!data.answer_unique) {
    issues.push({
      type: 'answer_not_unique',
      description: data.answer_uniqueness_explanation || 'Multiple correct answers possible',
      severity: 'critical',
    });
  }

  // Process distractor assessment
  let allDistractorsPlausible = true;
  if (Array.isArray(data.distractors_assessment)) {
    for (const assessment of data.distractors_assessment) {
      const optIdx = assessment.option;
      // Skip the correct answer
      if (String(optIdx) === item.correct_answer) continue;

      if (!assessment.plausible) {
        allDistractorsPlausible = false;
        issues.push({
          type: 'weak_distractor',
          description: assessment.issue || `Option ${optIdx} is not a plausible distractor`,
          option_index: optIdx,
          severity: 'major',
        });
      }
    }
  }

  // Process logic assessment
  let logicSound = data.logic_assessment?.sound ?? true;
  if (!logicSound && data.logic_assessment?.issues) {
    for (const issue of data.logic_assessment.issues) {
      issues.push({
        type: 'logic_flaw',
        description: issue,
        severity: 'major',
      });
    }
  }

  // Determine overall success
  const success = data.answer_unique &&
    !issues.some(i => i.severity === 'critical') &&
    !issues.filter(i => i.severity === 'major').length; // Allow minor issues

  return {
    success,
    answer_unique: data.answer_unique,
    distractors_plausible: allDistractorsPlausible,
    logic_sound: logicSound,
    issues,
    tokens_used: response.tokens_used,
  };
}

/**
 * Map verification issues to error codes for retry routing
 */
export function getErrorCodeFromVerifyResult(result: VerifyResult): string {
  if (!result.answer_unique) {
    return ERROR_CODES.FAIL_ANSWER_NOT_UNIQUE;
  }

  if (!result.distractors_plausible) {
    return ERROR_CODES.FAIL_WEAK_DISTRACTOR;
  }

  if (!result.logic_sound) {
    return ERROR_CODES.FAIL_LOGIC_MISMATCH;
  }

  return ERROR_CODES.FAIL_LOGIC_MISMATCH;
}

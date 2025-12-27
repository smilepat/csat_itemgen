import { Blueprint, ERROR_CODES } from '../../sheets/schema';
import { llmClient } from '../../utils/llmClient';

export interface ExplanationResult {
  success: boolean;
  explanation?: string;
  distractor_analyses?: Record<string, string>;
  error_code?: string;
  error_msg?: string;
  tokens_used?: { input: number; output: number };
}

interface ExplanationLLMOutput {
  explanation: string;
  distractor_analyses: Record<string, string>;
}

/**
 * Generator E: Generate explanation for correct answer and distractor analyses
 */
export async function generateExplanation(
  passage: string,
  question: string,
  options: string[],
  correct_answer: string,
  blueprint: Blueprint
): Promise<ExplanationResult> {
  const systemPrompt = `You are an expert CSAT English test preparation teacher.
Generate a clear explanation for why the correct answer is correct,
and analyze why each distractor is wrong.

REQUIREMENTS:
1. Explanation should reference specific parts of the passage
2. Explain the reasoning process required (based on reasoning pattern: ${blueprint.reasoning_pattern})
3. For each distractor, explain WHY it is wrong, not just THAT it is wrong
4. Keep explanations educational but concise

OUTPUT (JSON):
{
  "explanation": "Full explanation of the correct answer with passage references",
  "distractor_analyses": {
    "1": "Why option 1 is wrong (skip if correct answer)",
    "2": "Why option 2 is wrong (skip if correct answer)",
    "3": "Why option 3 is wrong (skip if correct answer)",
    "4": "Why option 4 is wrong (skip if correct answer)",
    "5": "Why option 5 is wrong (skip if correct answer)"
  }
}`;

  const optionsFormatted = options.map((opt, i) => `${i + 1}. ${opt}`).join('\n');

  const userPrompt = `PASSAGE:
${passage}

QUESTION:
${question}

OPTIONS:
${optionsFormatted}

CORRECT ANSWER: Option ${correct_answer}

Generate the explanation and distractor analyses:`;

  const { data, response } = await llmClient.callForJson<ExplanationLLMOutput>(
    systemPrompt,
    userPrompt,
    { temperature: 0.5, maxTokens: 2000 }
  );

  if (!response.success || !data) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_JSON_PARSE,
      error_msg: response.error || 'Failed to generate explanation',
      tokens_used: response.tokens_used,
    };
  }

  // Validate explanation
  if (!data.explanation || typeof data.explanation !== 'string' || data.explanation.length < 50) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_JSON_SCHEMA,
      error_msg: 'Explanation is missing or too short',
      tokens_used: response.tokens_used,
    };
  }

  // Validate distractor analyses exist for non-correct options
  if (!data.distractor_analyses || typeof data.distractor_analyses !== 'object') {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_JSON_SCHEMA,
      error_msg: 'Missing distractor_analyses object',
      tokens_used: response.tokens_used,
    };
  }

  // Check that we have analyses for at least 3 distractors
  const analysisCount = Object.keys(data.distractor_analyses).filter(
    k => k !== correct_answer && data.distractor_analyses[k]?.length > 10
  ).length;

  if (analysisCount < 3) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_WEAK_DISTRACTOR,
      error_msg: `Only ${analysisCount} distractor analyses provided, need at least 3`,
      tokens_used: response.tokens_used,
    };
  }

  return {
    success: true,
    explanation: data.explanation,
    distractor_analyses: data.distractor_analyses,
    tokens_used: response.tokens_used,
  };
}

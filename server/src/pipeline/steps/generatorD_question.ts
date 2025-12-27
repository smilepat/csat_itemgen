import { Blueprint, ItemRequest, TDPPreset, ERROR_CODES } from '../../sheets/schema';
import { promptLoader, PromptContext } from '../../utils/promptLoader';
import { llmClient } from '../../utils/llmClient';

export interface QuestionResult {
  success: boolean;
  question?: string;
  options?: string[];
  correct_answer?: '1' | '2' | '3' | '4' | '5';
  error_code?: string;
  error_msg?: string;
  tokens_used?: { input: number; output: number };
}

interface QuestionLLMOutput {
  question: string;
  options: string[];
  correct_answer: string;
}

/**
 * Generator D: Generate question stem and options
 */
export async function generateQuestion(
  request: ItemRequest,
  tdp: TDPPreset,
  blueprint: Blueprint,
  passage: string
): Promise<QuestionResult> {
  const context: PromptContext = {
    p_no: request.p_no,
    section: request.section,
    tdp: tdp as any,
    blueprint: blueprint as any,
    passage,
  };

  const systemPrompt = `You are an expert CSAT English item designer.
Generate the question stem and 5 options based on the passage and blueprint.

CRITICAL REQUIREMENTS:
1. Exactly 5 options (no more, no less)
2. Exactly ONE correct answer
3. All options must be distinct (no duplicates)
4. Distractors must be plausible but clearly wrong upon analysis
5. Option Semantic Distance (OSD) should match blueprint value: ${blueprint.osd}
6. Distractor Plausibility (DP) should match blueprint value: ${blueprint.dp}

For OSD (Option Semantic Distance):
- Low OSD (1-2): Options are semantically close, requiring fine distinction
- High OSD (4-5): Options are semantically distant, easier to eliminate

For DP (Distractor Plausibility):
- Low DP (1-2): Distractors are easily identified as wrong
- High DP (4-5): Distractors appear very plausible at first glance

OUTPUT (JSON):
{
  "question": "the question stem",
  "options": ["option 1", "option 2", "option 3", "option 4", "option 5"],
  "correct_answer": "1" | "2" | "3" | "4" | "5"
}`;

  const userPrompt = promptLoader.buildGeneratorPrompt('D', context);

  const { data, response } = await llmClient.callForJson<QuestionLLMOutput>(
    systemPrompt,
    userPrompt,
    { temperature: 0.7, maxTokens: 1500 }
  );

  if (!response.success || !data) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_JSON_PARSE,
      error_msg: response.error || 'Failed to generate question',
      tokens_used: response.tokens_used,
    };
  }

  // Validate question
  if (!data.question || typeof data.question !== 'string' || data.question.length < 10) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_JSON_SCHEMA,
      error_msg: 'Invalid or missing question stem',
      tokens_used: response.tokens_used,
    };
  }

  // Validate options count
  if (!Array.isArray(data.options) || data.options.length !== 5) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_OPTION_COUNT,
      error_msg: `Expected 5 options, got ${data.options?.length || 0}`,
      tokens_used: response.tokens_used,
    };
  }

  // Validate all options are non-empty strings
  for (let i = 0; i < data.options.length; i++) {
    if (!data.options[i] || typeof data.options[i] !== 'string' || data.options[i].trim() === '') {
      return {
        success: false,
        error_code: ERROR_CODES.FAIL_JSON_SCHEMA,
        error_msg: `Option ${i + 1} is empty or invalid`,
        tokens_used: response.tokens_used,
      };
    }
  }

  // Check for duplicate options
  const uniqueOptions = new Set(data.options.map(o => o.toLowerCase().trim()));
  if (uniqueOptions.size !== 5) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_DUPLICATE_ANSWER,
      error_msg: 'Duplicate options detected',
      tokens_used: response.tokens_used,
    };
  }

  // Validate correct_answer
  const validAnswers = ['1', '2', '3', '4', '5'];
  const correctAnswer = String(data.correct_answer).trim();
  if (!validAnswers.includes(correctAnswer)) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_JSON_SCHEMA,
      error_msg: `Invalid correct_answer: ${data.correct_answer}. Must be 1-5.`,
      tokens_used: response.tokens_used,
    };
  }

  return {
    success: true,
    question: data.question,
    options: data.options,
    correct_answer: correctAnswer as '1' | '2' | '3' | '4' | '5',
    tokens_used: response.tokens_used,
  };
}

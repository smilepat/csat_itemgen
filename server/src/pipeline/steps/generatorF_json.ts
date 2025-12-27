import { Blueprint, GeneratedItem, ItemRequest, ERROR_CODES } from '../../sheets/schema';

export interface JsonMergeResult {
  success: boolean;
  item?: GeneratedItem;
  error_code?: string;
  error_msg?: string;
}

/**
 * Generator F: Merge all components into final JSON
 * This is a code-based step (no LLM call needed)
 */
export function mergeToJson(
  request: ItemRequest,
  blueprint: Blueprint,
  passage: string,
  question: string,
  options: string[],
  correct_answer: '1' | '2' | '3' | '4' | '5',
  explanation: string,
  markers?: Record<string, string>
): JsonMergeResult {
  // Final validation before merge
  if (!passage || passage.length < 50) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_JSON_SCHEMA,
      error_msg: 'Invalid passage',
    };
  }

  if (!question || question.length < 10) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_JSON_SCHEMA,
      error_msg: 'Invalid question',
    };
  }

  if (!Array.isArray(options) || options.length !== 5) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_OPTION_COUNT,
      error_msg: 'Options array must have exactly 5 items',
    };
  }

  if (!['1', '2', '3', '4', '5'].includes(correct_answer)) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_JSON_SCHEMA,
      error_msg: 'correct_answer must be 1-5',
    };
  }

  const item: GeneratedItem = {
    p_no: request.p_no,
    section: request.section,
    passage: passage.trim(),
    question: question.trim(),
    options: options.map(o => o.trim()),
    correct_answer,
    explanation: explanation?.trim() || '',
    markers: markers || {},
    metadata: {
      topic: request.topic || undefined,
      ds_score: blueprint.ds_total,
      reasoning_pattern: blueprint.reasoning_pattern || undefined,
    },
  };

  return {
    success: true,
    item,
  };
}

/**
 * Serialize GeneratedItem to JSON string
 */
export function itemToJsonString(item: GeneratedItem): string {
  return JSON.stringify(item, null, 2);
}

/**
 * Parse JSON string to GeneratedItem
 */
export function jsonStringToItem(jsonStr: string): { item?: GeneratedItem; error?: string } {
  try {
    const parsed = JSON.parse(jsonStr);

    // Validate required fields
    const requiredFields = ['p_no', 'section', 'passage', 'question', 'options', 'correct_answer'];
    for (const field of requiredFields) {
      if (!(field in parsed)) {
        return { error: `Missing required field: ${field}` };
      }
    }

    // Validate options
    if (!Array.isArray(parsed.options) || parsed.options.length !== 5) {
      return { error: 'Options must be an array of 5 items' };
    }

    // Validate correct_answer
    if (!['1', '2', '3', '4', '5'].includes(String(parsed.correct_answer))) {
      return { error: 'correct_answer must be 1-5' };
    }

    return { item: parsed as GeneratedItem };
  } catch (e: any) {
    return { error: `JSON parse error: ${e.message}` };
  }
}

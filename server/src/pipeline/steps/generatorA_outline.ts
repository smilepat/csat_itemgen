import { Blueprint, ItemRequest, TDPPreset, ERROR_CODES } from '../../sheets/schema';
import { promptLoader, PromptContext } from '../../utils/promptLoader';
import { llmClient } from '../../utils/llmClient';

export interface OutlineResult {
  success: boolean;
  outline?: ItemOutline;
  error_code?: string;
  error_msg?: string;
  tokens_used?: { input: number; output: number };
}

export interface ItemOutline {
  main_idea: string;
  supporting_points: string[];
  logical_flow: string;
  key_vocabulary_targets: string[];
  distractor_seeds: string[];
}

/**
 * Generator A: Create structural outline based on Blueprint
 */
export async function generateOutline(
  request: ItemRequest,
  tdp: TDPPreset,
  blueprint: Blueprint
): Promise<OutlineResult> {
  const context: PromptContext = {
    p_no: request.p_no,
    section: request.section,
    topic: request.topic || undefined,
    constraints: request.constraints_json ? JSON.parse(request.constraints_json) : undefined,
    tdp: tdp as any,
    blueprint: blueprint as any,
  };

  const systemPrompt = `You are an expert CSAT English item designer.
Generate a structural outline for the item based on the Cognitive Blueprint.

The outline should:
1. Define the main idea that will be the core of the passage
2. List 3-5 supporting points
3. Describe the logical flow (cause-effect, comparison, problem-solution, etc.)
4. Identify key vocabulary targets matching the TDP's LDR requirements
5. Plant seeds for plausible distractors

Output ONLY valid JSON matching the required schema.`;

  const userPrompt = promptLoader.buildGeneratorPrompt('A', context);

  const { data, response } = await llmClient.callForJson<ItemOutline>(
    systemPrompt,
    userPrompt,
    { temperature: 0.7 }
  );

  if (!response.success || !data) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_JSON_PARSE,
      error_msg: response.error || 'Failed to generate outline',
      tokens_used: response.tokens_used,
    };
  }

  // Validate outline structure
  if (!data.main_idea || typeof data.main_idea !== 'string') {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_JSON_SCHEMA,
      error_msg: 'Missing or invalid main_idea',
      tokens_used: response.tokens_used,
    };
  }

  if (!Array.isArray(data.supporting_points) || data.supporting_points.length < 2) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_JSON_SCHEMA,
      error_msg: 'supporting_points must be an array with at least 2 items',
      tokens_used: response.tokens_used,
    };
  }

  if (!Array.isArray(data.distractor_seeds) || data.distractor_seeds.length < 3) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_JSON_SCHEMA,
      error_msg: 'distractor_seeds must be an array with at least 3 items',
      tokens_used: response.tokens_used,
    };
  }

  return {
    success: true,
    outline: data,
    tokens_used: response.tokens_used,
  };
}

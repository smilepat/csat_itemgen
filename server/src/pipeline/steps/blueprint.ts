import { Blueprint, ItemRequest, TDPPreset, ERROR_CODES } from '../../sheets/schema';
import { promptLoader, PromptContext } from '../../utils/promptLoader';
import { llmClient } from '../../utils/llmClient';

export interface BlueprintResult {
  success: boolean;
  blueprint?: Blueprint;
  error_code?: string;
  error_msg?: string;
  tokens_used?: { input: number; output: number };
}

interface BlueprintLLMOutput {
  id: number;   // Inference Depth (1-5)
  cp: number;   // Clue Prominence (1-5)
  idp: number;  // Inter-option Discrimination Power (1-5)
  ex: number;   // Explicitness (1-5)
  dp: number;   // Distractor Plausibility (1-5)
  osd: number;  // Option Semantic Distance (1-5)
  nl: number;   // Negation Load (0-3)
  itl: number;  // Inference Type Load (1-5)
  ds_total: number;
  reasoning_pattern: string;
  forbidden_patterns: string[];
}

/**
 * Generate Cognitive Blueprint (Step 2)
 * This step creates the cognitive difficulty profile for the item
 */
export async function generateBlueprint(
  request: ItemRequest,
  tdp: TDPPreset
): Promise<BlueprintResult> {
  const context: PromptContext = {
    p_no: request.p_no,
    section: request.section,
    topic: request.topic || undefined,
    constraints: request.constraints_json ? JSON.parse(request.constraints_json) : undefined,
    tdp: tdp as any,
  };

  const systemPrompt = `You are an expert in CSAT (Korean College Scholastic Ability Test) English item design.
Your task is to generate a Cognitive Blueprint that specifies the difficulty parameters for an item.

IMPORTANT:
- DO NOT generate any actual text content (passage, questions, options)
- ONLY output the cognitive difficulty parameters as JSON
- The DS (Difficulty Score) must be within the target range: ${request.target_ds_min} ~ ${request.target_ds_max}`;

  const userPrompt = promptLoader.buildBlueprintPrompt(context);

  const { data, response } = await llmClient.callForJson<BlueprintLLMOutput>(
    systemPrompt,
    userPrompt,
    { temperature: 0.5 }
  );

  if (!response.success || !data) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_BLUEPRINT_INVALID,
      error_msg: response.error || 'Failed to generate blueprint',
      tokens_used: response.tokens_used,
    };
  }

  // Validate DS is within range
  if (data.ds_total < request.target_ds_min || data.ds_total > request.target_ds_max) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_DS_MISMATCH,
      error_msg: `DS ${data.ds_total} is outside target range [${request.target_ds_min}, ${request.target_ds_max}]`,
      tokens_used: response.tokens_used,
    };
  }

  // Validate all parameters are within expected ranges
  const paramRanges: Record<string, [number, number]> = {
    id: [1, 5],
    cp: [1, 5],
    idp: [1, 5],
    ex: [1, 5],
    dp: [1, 5],
    osd: [1, 5],
    nl: [0, 3],
    itl: [1, 5],
  };

  for (const [param, [min, max]] of Object.entries(paramRanges)) {
    const value = (data as any)[param];
    if (typeof value !== 'number' || value < min || value > max) {
      return {
        success: false,
        error_code: ERROR_CODES.FAIL_BLUEPRINT_INVALID,
        error_msg: `Invalid ${param} value: ${value} (expected ${min}-${max})`,
        tokens_used: response.tokens_used,
      };
    }
  }

  const blueprint: Blueprint = {
    request_id: request.request_id,
    id: data.id,
    cp: data.cp,
    idp: data.idp,
    ex: data.ex,
    dp: data.dp,
    osd: data.osd,
    nl: data.nl,
    itl: data.itl,
    ds_total: data.ds_total,
    reasoning_pattern: data.reasoning_pattern || '',
    forbidden_patterns: Array.isArray(data.forbidden_patterns)
      ? data.forbidden_patterns.join(', ')
      : '',
    created_at: new Date().toISOString(),
  };

  return {
    success: true,
    blueprint,
    tokens_used: response.tokens_used,
  };
}

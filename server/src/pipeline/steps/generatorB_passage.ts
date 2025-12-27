import { Blueprint, ItemRequest, TDPPreset, ERROR_CODES } from '../../sheets/schema';
import { promptLoader, PromptContext } from '../../utils/promptLoader';
import { llmClient } from '../../utils/llmClient';
import { ItemOutline } from './generatorA_outline';

export interface PassageResult {
  success: boolean;
  passage?: string;
  error_code?: string;
  error_msg?: string;
  tokens_used?: { input: number; output: number };
}

/**
 * Generator B: Generate passage text based on outline
 */
export async function generatePassage(
  request: ItemRequest,
  tdp: TDPPreset,
  blueprint: Blueprint,
  outline: ItemOutline
): Promise<PassageResult> {
  const context: PromptContext = {
    p_no: request.p_no,
    section: request.section,
    topic: request.topic || undefined,
    constraints: request.constraints_json ? JSON.parse(request.constraints_json) : undefined,
    tdp: tdp as any,
    blueprint: blueprint as any,
    outline: JSON.stringify(outline, null, 2),
  };

  const systemPrompt = `You are an expert CSAT English passage writer.
Generate a passage based on the provided outline and constraints.

CRITICAL CONSTRAINTS:
- Word count: ${tdp.wc_min} ~ ${tdp.wc_max} words
- Average words per sentence: ${tdp.wps_min} ~ ${tdp.wps_max}
- Clauses per sentence: ${tdp.cps_min} ~ ${tdp.cps_max}
- Idea density level: ${tdp.idens_level}

The passage should:
1. Follow the logical flow specified in the outline
2. Incorporate the key vocabulary naturally
3. Build toward a clear main idea
4. Plant subtle hooks for the distractor seeds

OUTPUT: Return ONLY the passage text, no JSON wrapper or explanation.`;

  const userPrompt = promptLoader.buildGeneratorPrompt('B', context);

  const response = await llmClient.call(
    systemPrompt,
    userPrompt,
    { temperature: 0.8, maxTokens: 2048 }
  );

  if (!response.success) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_LLM_ERROR,
      error_msg: response.error || 'Failed to generate passage',
      tokens_used: response.tokens_used,
    };
  }

  // Clean up the passage (remove markdown code blocks if present)
  let passage = response.content.trim();
  passage = passage.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/i, '');
  passage = passage.trim();

  if (!passage || passage.length < 50) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_TDP_WC,
      error_msg: 'Generated passage is too short',
      tokens_used: response.tokens_used,
    };
  }

  // Quick word count check (detailed check in Rule Checker)
  const wordCount = passage.split(/\s+/).length;
  if (wordCount < tdp.wc_min) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_TDP_WC,
      error_msg: `Word count ${wordCount} is below minimum ${tdp.wc_min}`,
      tokens_used: response.tokens_used,
    };
  }

  if (wordCount > tdp.wc_max * 1.1) {  // Allow 10% overflow, Rule Checker will be strict
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_TDP_WC,
      error_msg: `Word count ${wordCount} exceeds maximum ${tdp.wc_max}`,
      tokens_used: response.tokens_used,
    };
  }

  return {
    success: true,
    passage,
    tokens_used: response.tokens_used,
  };
}

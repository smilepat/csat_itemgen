import { v4 as uuidv4 } from 'uuid';
import {
  ItemRequest,
  TDPPreset,
  Blueprint,
  GeneratedItem,
  Metrics,
  ItemOutput,
  PIPELINE_STEPS,
  PipelineStep,
  ERROR_CODES,
  P_NUMBER_DEFAULTS,
  blueprintToRow,
  metricsToRow,
  logEntryToRow,
  itemOutputToRow,
  createLogEntry,
  IDensLevel,
  RequestObject,
  OutlinePlan,
  CognitiveBlueprint,
} from '../sheets/schema';
import { sheetsClient, SHEETS } from '../sheets/client';
import { generateBlueprint } from './steps/blueprint';
import { generateOutline, ItemOutline } from './steps/generatorA_outline';
import { generatePassage } from './steps/generatorB_passage';
import { insertMarkers } from './steps/generatorC_markers';
import { generateQuestion } from './steps/generatorD_question';
import { generateExplanation } from './steps/generatorE_explain';
import { mergeToJson, itemToJsonString } from './steps/generatorF_json';
import { checkRules, TDPMetrics } from './steps/ruleCheck';
import { verifyItem, getErrorCodeFromVerifyResult } from './steps/llmVerify';
import { auditDifficulty, getErrorCodeFromAudit } from './steps/difficultyAudit';
import {
  RetryState,
  createRetryState,
  shouldRetry,
  recordRetry,
  getSmartRetryStep,
  markSecondaryUsed,
  calculateBackoff,
  sleep,
  DEFAULT_RETRY_CONFIG,
  getRetryStats,
} from './retryPolicy';

// ============================================================
// Pipeline Result
// ============================================================
export interface PipelineResult {
  success: boolean;
  request_id: string;
  item?: GeneratedItem;
  metrics?: Partial<Metrics>;
  error_code?: string;
  error_msg?: string;
  total_attempts: number;
  total_tokens: number;
  retry_stats?: {
    uniqueErrors: string[];
    mostFailedStep: PipelineStep | null;
    escalationCount: number;
  };
}

// ============================================================
// Pipeline Context (Internal State)
// ============================================================
interface PipelineContext {
  request: ItemRequest;
  requestObject?: RequestObject;
  tdp?: TDPPreset;
  blueprint?: Blueprint;
  cognitiveBlueprint?: CognitiveBlueprint;
  outline?: ItemOutline;
  outlinePlan?: OutlinePlan;
  passage?: string;
  passage_with_markers?: string;
  markers?: Record<string, string>;
  question?: string;
  options?: string[];
  correct_answer?: '1' | '2' | '3' | '4' | '5';
  explanation?: string;
  item?: GeneratedItem;
  tdpMetrics?: TDPMetrics;
}

// ============================================================
// Step Execution Result
// ============================================================
interface StepResult {
  success: boolean;
  errorCode?: string;
  errorMsg?: string;
  tokens?: number;
  artifactRef?: string;  // For logging (per spec F)
}

// ============================================================
// Main Pipeline Runner
// ============================================================
export async function runPipeline(request: ItemRequest): Promise<PipelineResult> {
  let totalTokens = 0;
  let retryState = createRetryState();
  let llmCallCount = 0;

  // S00: Request Normalization
  const requestObject = normalizeToRequestObject(request);

  // S10: Load TDP preset
  const tdp = await loadTDPPreset(request.tdp_profile_id);
  if (!tdp) {
    await logStep(request.request_id, PIPELINE_STEPS.S10_TDP_LOAD, 0, 'FAIL',
      ERROR_CODES.FAIL_TDP_PROFILE_NOT_FOUND, `TDP preset '${request.tdp_profile_id}' not found`);
    return {
      success: false,
      request_id: request.request_id,
      error_code: ERROR_CODES.FAIL_TDP_PROFILE_NOT_FOUND,
      error_msg: `TDP preset '${request.tdp_profile_id}' not found`,
      total_attempts: 0,
      total_tokens: 0,
    };
  }

  await logStep(request.request_id, PIPELINE_STEPS.S10_TDP_LOAD, 0, 'PASS');

  const context: PipelineContext = { request, requestObject, tdp };
  let currentStep: PipelineStep = PIPELINE_STEPS.S20_BLUEPRINT;

  // Main pipeline loop with retry logic
  while (shouldRetry(retryState, DEFAULT_RETRY_CONFIG)) {
    try {
      const stepResult = await executeStep(currentStep, context);
      llmCallCount++;

      if (stepResult.tokens) {
        totalTokens += stepResult.tokens;
      }

      if (stepResult.success) {
        // Log success
        await logStep(request.request_id, currentStep, retryState.totalAttempts, 'PASS',
          undefined, undefined, stepResult.artifactRef);

        // Move to next step
        const nextStep = getNextStep(currentStep);
        if (!nextStep) {
          // Pipeline complete!
          return await finalizePipeline(context, retryState, totalTokens, llmCallCount);
        }
        currentStep = nextStep;
      } else {
        // Handle failure with 2-level routing
        const errorCode = stepResult.errorCode || ERROR_CODES.FAIL_LLM_TIMEOUT;

        retryState = recordRetry(
          retryState,
          currentStep,
          errorCode,
          stepResult.errorMsg || 'Unknown error',
          stepResult.artifactRef
        );

        await logStep(
          request.request_id,
          currentStep,
          retryState.totalAttempts,
          'FAIL',
          errorCode,
          stepResult.errorMsg,
          stepResult.artifactRef
        );

        // Get next step using smart 2-level routing
        const nextRetryStep = getSmartRetryStep(retryState, errorCode, currentStep);

        // Check if we escalated to secondary
        if (nextRetryStep !== currentStep) {
          retryState = markSecondaryUsed(retryState, errorCode);
        }

        currentStep = nextRetryStep;

        // Clear context data that needs to be regenerated
        clearContextFromStep(context, currentStep);

        // Backoff before retry
        await sleep(calculateBackoff(retryState.totalAttempts));
      }
    } catch (error: any) {
      llmCallCount++;
      retryState = recordRetry(
        retryState,
        currentStep,
        ERROR_CODES.FAIL_LLM_TIMEOUT,
        error.message || 'Unexpected error'
      );

      await logStep(
        request.request_id,
        currentStep,
        retryState.totalAttempts,
        'FAIL',
        ERROR_CODES.FAIL_LLM_TIMEOUT,
        error.message
      );

      await sleep(calculateBackoff(retryState.totalAttempts));
    }
  }

  // Max retries exceeded
  const stats = getRetryStats(retryState);
  return {
    success: false,
    request_id: request.request_id,
    error_code: ERROR_CODES.FAIL_MAX_RETRIES_EXCEEDED,
    error_msg: `Max retries exceeded. Last error: ${retryState.lastError?.message}`,
    total_attempts: retryState.totalAttempts,
    total_tokens: totalTokens,
    retry_stats: {
      uniqueErrors: stats.uniqueErrors,
      mostFailedStep: stats.mostFailedStep,
      escalationCount: stats.escalationCount,
    },
  };
}

// ============================================================
// Step Executor
// ============================================================
async function executeStep(step: PipelineStep, context: PipelineContext): Promise<StepResult> {
  switch (step) {
    case PIPELINE_STEPS.S20_BLUEPRINT: {
      if (!context.tdp) {
        return { success: false, errorCode: ERROR_CODES.FAIL_TDP_PROFILE_NOT_FOUND, errorMsg: 'No TDP loaded' };
      }
      const result = await generateBlueprint(context.request, context.tdp);
      if (result.success && result.blueprint) {
        context.blueprint = result.blueprint;
        context.cognitiveBlueprint = {
          id: result.blueprint.id,
          cp: result.blueprint.cp,
          idp: result.blueprint.idp,
          ex: result.blueprint.ex,
          dp: result.blueprint.dp,
          osd: result.blueprint.osd,
          nl: result.blueprint.nl,
          itl: result.blueprint.itl,
          ds_total: result.blueprint.ds_total,
          reasoning_pattern: result.blueprint.reasoning_pattern,
          forbidden_patterns: result.blueprint.forbidden_patterns.split(', ').filter(Boolean),
        };
        await saveBlueprint(result.blueprint);
      }
      return {
        success: result.success,
        errorCode: result.error_code,
        errorMsg: result.error_msg,
        tokens: result.tokens_used ? result.tokens_used.input + result.tokens_used.output : 0,
        artifactRef: result.blueprint ? `DS=${result.blueprint.ds_total}` : undefined,
      };
    }

    case PIPELINE_STEPS.S30A_OUTLINE: {
      if (!context.blueprint || !context.tdp) {
        return { success: false, errorCode: ERROR_CODES.FAIL_CB_SCHEMA, errorMsg: 'No blueprint' };
      }
      const result = await generateOutline(context.request, context.tdp, context.blueprint);
      if (result.success && result.outline) {
        context.outline = result.outline;
        context.outlinePlan = {
          paragraphs: result.outline.supporting_points?.length || 3,
          flow: result.outline.supporting_points || [],
          clue_plan: { position: 'mid', dispersion: 'multi-sentence' },
          marker_plan: null,
          notes: result.outline.logical_flow || '',
        };
      }
      return {
        success: result.success,
        errorCode: result.error_code,
        errorMsg: result.error_msg,
        tokens: result.tokens_used ? result.tokens_used.input + result.tokens_used.output : 0,
        artifactRef: result.outline?.main_idea?.substring(0, 100),
      };
    }

    case PIPELINE_STEPS.S30B_PASSAGE: {
      if (!context.blueprint || !context.outline || !context.tdp) {
        return { success: false, errorCode: ERROR_CODES.FAIL_JSON_SCHEMA, errorMsg: 'Missing blueprint or outline' };
      }
      const result = await generatePassage(context.request, context.tdp, context.blueprint, context.outline);
      if (result.success && result.passage) {
        context.passage = result.passage;
      }
      return {
        success: result.success,
        errorCode: result.error_code,
        errorMsg: result.error_msg,
        tokens: result.tokens_used ? result.tokens_used.input + result.tokens_used.output : 0,
        artifactRef: result.passage?.substring(0, 100),
      };
    }

    case PIPELINE_STEPS.S30C_MARKERS: {
      if (!context.passage) {
        return { success: false, errorCode: ERROR_CODES.FAIL_JSON_SCHEMA, errorMsg: 'No passage' };
      }
      const result = await insertMarkers(context.request, context.passage);
      if (result.success) {
        context.passage_with_markers = result.passage_with_markers;
        context.markers = result.markers;
      }
      return {
        success: result.success,
        errorCode: result.error_code,
        errorMsg: result.error_msg,
        tokens: result.tokens_used ? result.tokens_used.input + result.tokens_used.output : 0,
        artifactRef: Object.keys(result.markers || {}).join(', '),
      };
    }

    case PIPELINE_STEPS.S30D_QUESTION: {
      if (!context.blueprint || !context.passage_with_markers || !context.tdp) {
        return { success: false, errorCode: ERROR_CODES.FAIL_JSON_SCHEMA, errorMsg: 'Missing blueprint or passage' };
      }
      const result = await generateQuestion(
        context.request,
        context.tdp,
        context.blueprint,
        context.passage_with_markers
      );
      if (result.success) {
        context.question = result.question;
        context.options = result.options;
        context.correct_answer = result.correct_answer;
      }
      return {
        success: result.success,
        errorCode: result.error_code,
        errorMsg: result.error_msg,
        tokens: result.tokens_used ? result.tokens_used.input + result.tokens_used.output : 0,
        artifactRef: `Q: ${result.question?.substring(0, 50)}... Ans: ${result.correct_answer}`,
      };
    }

    case PIPELINE_STEPS.S30E_EXPLAIN: {
      if (!context.passage_with_markers || !context.question || !context.options ||
          !context.correct_answer || !context.blueprint) {
        return { success: false, errorCode: ERROR_CODES.FAIL_JSON_SCHEMA, errorMsg: 'Missing question data' };
      }
      const result = await generateExplanation(
        context.passage_with_markers,
        context.question,
        context.options,
        context.correct_answer,
        context.blueprint
      );
      if (result.success) {
        context.explanation = result.explanation;
      }
      return {
        success: result.success,
        errorCode: result.error_code,
        errorMsg: result.error_msg,
        tokens: result.tokens_used ? result.tokens_used.input + result.tokens_used.output : 0,
        artifactRef: result.explanation?.substring(0, 100),
      };
    }

    case PIPELINE_STEPS.S30F_JSON: {
      if (!context.blueprint || !context.passage_with_markers || !context.question ||
          !context.options || !context.correct_answer || !context.explanation) {
        return { success: false, errorCode: ERROR_CODES.FAIL_JSON_SCHEMA, errorMsg: 'Missing components' };
      }
      const result = mergeToJson(
        context.request,
        context.blueprint,
        context.passage_with_markers,
        context.question,
        context.options,
        context.correct_answer,
        context.explanation,
        context.markers
      );
      if (result.success && result.item) {
        context.item = result.item;
      }
      return {
        success: result.success,
        errorCode: result.error_code,
        errorMsg: result.error_msg,
        tokens: 0,
        artifactRef: 'JSON merged',
      };
    }

    case PIPELINE_STEPS.S40_RULE_CHECK: {
      if (!context.item || !context.tdp) {
        return { success: false, errorCode: ERROR_CODES.FAIL_JSON_SCHEMA, errorMsg: 'No item' };
      }
      const result = checkRules(context.item, context.tdp);
      if (result.success) {
        context.tdpMetrics = result.tdp_metrics;
      }
      const firstError = result.errors.find(e => e.severity === 'error');
      return {
        success: result.success,
        errorCode: firstError?.code,
        errorMsg: firstError?.message,
        tokens: 0,
        artifactRef: result.tdp_metrics ? `WC=${result.tdp_metrics.wc}, WPS=${result.tdp_metrics.wps_avg}` : undefined,
      };
    }

    case PIPELINE_STEPS.S50_LLM_VERIFY: {
      if (!context.item || !context.blueprint) {
        return { success: false, errorCode: ERROR_CODES.FAIL_JSON_SCHEMA, errorMsg: 'No item or blueprint' };
      }
      const result = await verifyItem(context.item, context.blueprint);
      return {
        success: result.success,
        errorCode: result.success ? undefined : getErrorCodeFromVerifyResult(result),
        errorMsg: result.issues.length > 0 ? result.issues.map(i => i.description).join('; ') : undefined,
        tokens: result.tokens_used ? result.tokens_used.input + result.tokens_used.output : 0,
        artifactRef: `UniqueAns=${result.answer_unique}, Logic=${result.logic_sound}`,
      };
    }

    case PIPELINE_STEPS.S60_DIFFICULTY_AUDIT: {
      if (!context.item || !context.blueprint || !context.tdpMetrics || !context.tdp) {
        return { success: false, errorCode: ERROR_CODES.FAIL_JSON_SCHEMA, errorMsg: 'Missing audit prerequisites' };
      }
      const result = await auditDifficulty(
        context.item,
        context.request,
        context.blueprint,
        context.tdp,
        context.tdpMetrics
      );
      return {
        success: result.success,
        errorCode: result.success ? undefined : getErrorCodeFromAudit(result),
        errorMsg: result.mismatch_reasons.join('; '),
        tokens: result.tokens_used ? result.tokens_used.input + result.tokens_used.output : 0,
        artifactRef: `TDP=${result.tdp_pass}, CB=${result.cb_pass}, DS_re=${result.ds_re_scored}`,
      };
    }

    default:
      return { success: false, errorCode: ERROR_CODES.FAIL_LLM_TIMEOUT, errorMsg: `Unknown step: ${step}` };
  }
}

// ============================================================
// Step Ordering
// ============================================================
function getNextStep(currentStep: PipelineStep): PipelineStep | null {
  const stepOrder: PipelineStep[] = [
    PIPELINE_STEPS.S20_BLUEPRINT,
    PIPELINE_STEPS.S30A_OUTLINE,
    PIPELINE_STEPS.S30B_PASSAGE,
    PIPELINE_STEPS.S30C_MARKERS,
    PIPELINE_STEPS.S30D_QUESTION,
    PIPELINE_STEPS.S30E_EXPLAIN,
    PIPELINE_STEPS.S30F_JSON,
    PIPELINE_STEPS.S40_RULE_CHECK,
    PIPELINE_STEPS.S50_LLM_VERIFY,
    PIPELINE_STEPS.S60_DIFFICULTY_AUDIT,
  ];

  const currentIdx = stepOrder.indexOf(currentStep);
  if (currentIdx === -1 || currentIdx === stepOrder.length - 1) {
    return null;
  }
  return stepOrder[currentIdx + 1];
}

// ============================================================
// Context Clearing
// ============================================================
function clearContextFromStep(context: PipelineContext, fromStep: PipelineStep): void {
  const stepsToClear: Record<PipelineStep, (keyof PipelineContext)[]> = {
    [PIPELINE_STEPS.S00_REQUEST_NORMALIZE]: [],
    [PIPELINE_STEPS.S10_TDP_LOAD]: [],
    [PIPELINE_STEPS.S20_BLUEPRINT]: ['blueprint', 'cognitiveBlueprint', 'outline', 'outlinePlan', 'passage', 'passage_with_markers', 'markers', 'question', 'options', 'correct_answer', 'explanation', 'item', 'tdpMetrics'],
    [PIPELINE_STEPS.S30A_OUTLINE]: ['outline', 'outlinePlan', 'passage', 'passage_with_markers', 'markers', 'question', 'options', 'correct_answer', 'explanation', 'item', 'tdpMetrics'],
    [PIPELINE_STEPS.S30B_PASSAGE]: ['passage', 'passage_with_markers', 'markers', 'question', 'options', 'correct_answer', 'explanation', 'item', 'tdpMetrics'],
    [PIPELINE_STEPS.S30C_MARKERS]: ['passage_with_markers', 'markers', 'question', 'options', 'correct_answer', 'explanation', 'item', 'tdpMetrics'],
    [PIPELINE_STEPS.S30D_QUESTION]: ['question', 'options', 'correct_answer', 'explanation', 'item', 'tdpMetrics'],
    [PIPELINE_STEPS.S30E_EXPLAIN]: ['explanation', 'item', 'tdpMetrics'],
    [PIPELINE_STEPS.S30F_JSON]: ['item', 'tdpMetrics'],
    [PIPELINE_STEPS.S40_RULE_CHECK]: ['tdpMetrics'],
    [PIPELINE_STEPS.S50_LLM_VERIFY]: [],
    [PIPELINE_STEPS.S60_DIFFICULTY_AUDIT]: [],
    [PIPELINE_STEPS.S70_PERSIST]: [],
  };

  const keysToClear = stepsToClear[fromStep] || [];
  for (const key of keysToClear) {
    (context as any)[key] = undefined;
  }
}

// ============================================================
// TDP Loading
// ============================================================
async function loadTDPPreset(profileId: string): Promise<TDPPreset | null> {
  try {
    const presets = await sheetsClient.getRowsAsObjects<TDPPreset>(SHEETS.TDP_PRESETS);
    const preset = presets.find(p => p.profile_id === profileId);
    if (preset) {
      return {
        profile_id: preset.profile_id,
        wc_min: Number(preset.wc_min),
        wc_max: Number(preset.wc_max),
        wps_min: Number(preset.wps_min),
        wps_max: Number(preset.wps_max),
        cps_min: Number(preset.cps_min),
        cps_max: Number(preset.cps_max),
        ar_min: Number(preset.ar_min),
        ar_max: Number(preset.ar_max),
        ldr_high_min: Number(preset.ldr_high_min),
        ldr_high_max: Number(preset.ldr_high_max),
        ldr_mid_min: Number(preset.ldr_mid_min),
        ldr_mid_max: Number(preset.ldr_mid_max),
        ldr_low_min: Number(preset.ldr_low_min),
        ldr_low_max: Number(preset.ldr_low_max),
        idens_level: preset.idens_level as IDensLevel,
      };
    }
    return null;
  } catch (error) {
    console.error('Failed to load TDP preset:', error);
    return null;
  }
}

// ============================================================
// Logging (Enhanced per spec F)
// ============================================================
async function logStep(
  requestId: string,
  step: PipelineStep,
  attemptNo: number,
  result: 'PASS' | 'FAIL',
  errorCode?: string,
  errorMsg?: string,
  artifactRef?: string
): Promise<void> {
  try {
    const logEntry = createLogEntry(requestId, step, attemptNo, result, errorCode, errorMsg, artifactRef);
    await sheetsClient.appendRow(SHEETS.LOGS, logEntryToRow(logEntry));
  } catch (error) {
    console.error('Failed to log step:', error);
  }
}

async function saveBlueprint(blueprint: Blueprint): Promise<void> {
  try {
    await sheetsClient.appendRow(SHEETS.BLUEPRINT, blueprintToRow(blueprint));
  } catch (error) {
    console.error('Failed to save blueprint:', error);
  }
}

// ============================================================
// Finalization (S70: Persist)
// ============================================================
async function finalizePipeline(
  context: PipelineContext,
  retryState: RetryState,
  totalTokens: number,
  llmCallCount: number
): Promise<PipelineResult> {
  if (!context.item || !context.tdpMetrics) {
    return {
      success: false,
      request_id: context.request.request_id,
      error_code: ERROR_CODES.FAIL_JSON_SCHEMA,
      error_msg: 'Pipeline completed but missing final item',
      total_attempts: retryState.totalAttempts,
      total_tokens: totalTokens,
    };
  }

  // S70: Persist - Save to ITEM_OUTPUT
  const itemOutput: ItemOutput = {
    request_id: context.request.request_id,
    item_json: itemToJsonString(context.item),
    passage_text: context.item.passage,
    status: 'PASS',
    created_at: new Date().toISOString(),
  };

  try {
    await sheetsClient.appendRow(SHEETS.ITEM_OUTPUT, itemOutputToRow(itemOutput));
  } catch (error) {
    console.error('Failed to save item output:', error);
  }

  // Save to METRICS (per spec F)
  const metrics: Metrics = {
    request_id: context.request.request_id,
    wc: context.tdpMetrics.wc,
    wps_avg: context.tdpMetrics.wps_avg,
    cps_avg: context.tdpMetrics.cps_avg,
    ar: 0,
    ldr_high: 0,
    ldr_mid: 0,
    ldr_low: 0,
    idens_level: 'MID',
    ds_re_scored: context.blueprint?.ds_total || 0,
    tdp_pass: true,
    cb_pass: true,
    total_llm_calls: llmCallCount,
    total_tokens: totalTokens,
    final_result: 'PASS',
  };

  try {
    await sheetsClient.appendRow(SHEETS.METRICS, metricsToRow(metrics));
  } catch (error) {
    console.error('Failed to save metrics:', error);
  }

  await logStep(context.request.request_id, PIPELINE_STEPS.S70_PERSIST, retryState.totalAttempts, 'PASS');

  const stats = getRetryStats(retryState);

  return {
    success: true,
    request_id: context.request.request_id,
    item: context.item,
    metrics,
    total_attempts: retryState.totalAttempts,
    total_tokens: totalTokens,
    retry_stats: {
      uniqueErrors: stats.uniqueErrors,
      mostFailedStep: stats.mostFailedStep,
      escalationCount: stats.escalationCount,
    },
  };
}

// ============================================================
// Request Normalization (S00)
// ============================================================
function normalizeToRequestObject(request: ItemRequest): RequestObject {
  let constraints = { forbidden_words: [] as string[], required_markers: null as string[] | null, word_count_override: null as { min: number; max: number } | null };
  try {
    if (request.constraints_json) {
      constraints = { ...constraints, ...JSON.parse(request.constraints_json) };
    }
  } catch {}

  return {
    request_id: request.request_id,
    p_no: request.p_no,
    section: request.section,
    set_id: request.set_id,
    target_ds: { min: request.target_ds_min, max: request.target_ds_max },
    tdp_profile_id: request.tdp_profile_id,
    topic: request.topic,
    constraints,
  };
}

export function normalizeRequest(partialRequest: Partial<ItemRequest>): ItemRequest {
  const pNo = partialRequest.p_no || 'P1';
  const defaults = P_NUMBER_DEFAULTS[pNo] || P_NUMBER_DEFAULTS.P1;

  const request: ItemRequest = {
    request_id: partialRequest.request_id || uuidv4(),
    p_no: pNo,
    section: partialRequest.section || (parseInt(pNo.slice(1)) <= 17 ? 'LC' : 'RC'),
    set_id: partialRequest.set_id || '',
    target_ds_min: partialRequest.target_ds_min || defaults.ds_min,
    target_ds_max: partialRequest.target_ds_max || defaults.ds_max,
    tdp_profile_id: partialRequest.tdp_profile_id || defaults.tdp_profile,
    topic: partialRequest.topic || '',
    constraints_json: partialRequest.constraints_json || '{}',
    status: 'QUEUED',
    attempt_count: 0,
    last_error_code: '',
    last_error_msg: '',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  return request;
}

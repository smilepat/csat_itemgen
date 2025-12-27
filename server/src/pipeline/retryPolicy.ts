import { ErrorCode, ERROR_CODES, PIPELINE_STEPS, PipelineStep } from '../sheets/schema';

// ============================================================
// D2) Routing Table (핵심) - 2-Level Fallback
// ============================================================

interface RetryRoute {
  primary: PipelineStep;      // 1차 재호출
  secondary: PipelineStep | null;  // 2차 재호출 (1차 실패 시)
  note?: string;
}

/**
 * 2-Level Retry Routing Table per spec D2
 * Maps error codes to primary and secondary retry steps
 */
export const RETRY_ROUTING_TABLE: Record<string, RetryRoute> = {
  // C1) Request/Config 계열 - 즉시 FAIL 처리 권장
  [ERROR_CODES.FAIL_REQUEST_MISSING_FIELD]: {
    primary: PIPELINE_STEPS.S00_REQUEST_NORMALIZE,
    secondary: null,
    note: '즉시 FAIL 처리 권장',
  },
  [ERROR_CODES.FAIL_REQUEST_INVALID_PNO]: {
    primary: PIPELINE_STEPS.S00_REQUEST_NORMALIZE,
    secondary: null,
  },
  [ERROR_CODES.FAIL_REQUEST_DS_RANGE]: {
    primary: PIPELINE_STEPS.S00_REQUEST_NORMALIZE,
    secondary: null,
  },
  [ERROR_CODES.FAIL_TDP_PROFILE_NOT_FOUND]: {
    primary: PIPELINE_STEPS.S10_TDP_LOAD,
    secondary: null,
    note: '프리셋 누락',
  },

  // C2) Blueprint 계열
  [ERROR_CODES.FAIL_CB_SCHEMA]: {
    primary: PIPELINE_STEPS.S20_BLUEPRINT,
    secondary: null,
    note: 'Blueprint 재생성',
  },
  [ERROR_CODES.FAIL_CB_DS_OUT_OF_RANGE]: {
    primary: PIPELINE_STEPS.S20_BLUEPRINT,
    secondary: null,
    note: '목표 DS 충족까지',
  },
  [ERROR_CODES.FAIL_CB_FORBIDDEN_MISSING]: {
    primary: PIPELINE_STEPS.S20_BLUEPRINT,
    secondary: null,
  },

  // C3) Generator 계열
  [ERROR_CODES.FAIL_PASSAGE_TOO_SHORT]: {
    primary: PIPELINE_STEPS.S30B_PASSAGE,
    secondary: PIPELINE_STEPS.S30A_OUTLINE,
    note: 'Outline 수정 필요시',
  },
  [ERROR_CODES.FAIL_PASSAGE_TOO_LONG]: {
    primary: PIPELINE_STEPS.S30B_PASSAGE,
    secondary: PIPELINE_STEPS.S30A_OUTLINE,
  },
  [ERROR_CODES.FAIL_MARKER_RULE]: {
    primary: PIPELINE_STEPS.S30C_MARKERS,
    secondary: PIPELINE_STEPS.S30B_PASSAGE,
    note: '마커는 C 우선',
  },
  [ERROR_CODES.FAIL_OPTIONS_NOT_5]: {
    primary: PIPELINE_STEPS.S30D_QUESTION,
    secondary: null,
    note: 'D 재생성',
  },
  [ERROR_CODES.FAIL_CORRECT_OUT_OF_RANGE]: {
    primary: PIPELINE_STEPS.S30D_QUESTION,
    secondary: null,
  },
  [ERROR_CODES.FAIL_EXPLANATION_MISSING]: {
    primary: PIPELINE_STEPS.S30E_EXPLAIN,
    secondary: PIPELINE_STEPS.S30D_QUESTION,
    note: 'E 먼저, 반복되면 D',
  },

  // C4) Rule Checker 계열
  [ERROR_CODES.FAIL_JSON_PARSE]: {
    primary: PIPELINE_STEPS.S30F_JSON,
    secondary: PIPELINE_STEPS.S30D_QUESTION,
    note: '코드 merge 권장',
  },
  [ERROR_CODES.FAIL_JSON_SCHEMA]: {
    primary: PIPELINE_STEPS.S30F_JSON,
    secondary: PIPELINE_STEPS.S30D_QUESTION,
  },
  [ERROR_CODES.FAIL_WORDCOUNT_OUT_OF_RANGE]: {
    primary: PIPELINE_STEPS.S30B_PASSAGE,
    secondary: PIPELINE_STEPS.S30A_OUTLINE,
    note: 'TDP 위반',
  },
  [ERROR_CODES.FAIL_MARKER_REGEX]: {
    primary: PIPELINE_STEPS.S30C_MARKERS,
    secondary: PIPELINE_STEPS.S30B_PASSAGE,
  },
  [ERROR_CODES.FAIL_PARAGRAPH_COUNT]: {
    primary: PIPELINE_STEPS.S30B_PASSAGE,
    secondary: PIPELINE_STEPS.S30A_OUTLINE,
  },

  // C5) Logic Verifier 계열
  [ERROR_CODES.FAIL_DUPLICATE_ANSWER]: {
    primary: PIPELINE_STEPS.S30D_QUESTION,
    secondary: PIPELINE_STEPS.S30B_PASSAGE,
    note: 'D 1~2회 후 B까지',
  },
  [ERROR_CODES.FAIL_NO_TEXT_EVIDENCE]: {
    primary: PIPELINE_STEPS.S30D_QUESTION,
    secondary: PIPELINE_STEPS.S30B_PASSAGE,
    note: '근거 부족',
  },
  [ERROR_CODES.FAIL_WEAK_DISTRACTOR]: {
    primary: PIPELINE_STEPS.S30D_QUESTION,
    secondary: PIPELINE_STEPS.S20_BLUEPRINT,
    note: 'D 반복 실패 시 CB 강화(DP↑/OSD↑)',
  },
  [ERROR_CODES.FAIL_ITEM_TYPE_MISMATCH]: {
    primary: PIPELINE_STEPS.S30D_QUESTION,
    secondary: PIPELINE_STEPS.S30A_OUTLINE,
    note: '유형/발문/구조 불일치',
  },
  [ERROR_CODES.FAIL_LOGIC_MISMATCH]: {
    primary: PIPELINE_STEPS.S30D_QUESTION,
    secondary: PIPELINE_STEPS.S20_BLUEPRINT,
    note: '논리 검증 실패',
  },

  // C6) Difficulty Audit 계열
  [ERROR_CODES.FAIL_TDP_WC]: {
    primary: PIPELINE_STEPS.S30B_PASSAGE,
    secondary: PIPELINE_STEPS.S30A_OUTLINE,
    note: '텍스트 프로파일 문제',
  },
  [ERROR_CODES.FAIL_TDP_WPS]: {
    primary: PIPELINE_STEPS.S30B_PASSAGE,
    secondary: PIPELINE_STEPS.S30A_OUTLINE,
  },
  [ERROR_CODES.FAIL_TDP_CPS]: {
    primary: PIPELINE_STEPS.S30B_PASSAGE,
    secondary: PIPELINE_STEPS.S30A_OUTLINE,
  },
  [ERROR_CODES.FAIL_TDP_LDR]: {
    primary: PIPELINE_STEPS.S30B_PASSAGE,
    secondary: PIPELINE_STEPS.S30A_OUTLINE,
  },
  [ERROR_CODES.FAIL_TDP_AR]: {
    primary: PIPELINE_STEPS.S30B_PASSAGE,
    secondary: PIPELINE_STEPS.S30A_OUTLINE,
  },
  [ERROR_CODES.FAIL_DS_MISMATCH]: {
    primary: PIPELINE_STEPS.S30D_QUESTION,
    secondary: PIPELINE_STEPS.S20_BLUEPRINT,
    note: 'D로 해결 안 되면 CB 재설계',
  },
  [ERROR_CODES.FAIL_DS_TOO_LOW]: {
    primary: PIPELINE_STEPS.S30D_QUESTION,
    secondary: PIPELINE_STEPS.S20_BLUEPRINT,
    note: 'DS 너무 낮음 - 난이도 상향',
  },
  [ERROR_CODES.FAIL_DS_TOO_HIGH]: {
    primary: PIPELINE_STEPS.S30D_QUESTION,
    secondary: PIPELINE_STEPS.S20_BLUEPRINT,
    note: 'DS 너무 높음 - 난이도 하향',
  },

  // C7) 시스템 계열
  [ERROR_CODES.FAIL_LLM_TIMEOUT]: {
    primary: PIPELINE_STEPS.S20_BLUEPRINT,  // Will be replaced with same step
    secondary: null,
    note: '호출 재시도 (same step)',
  },
  [ERROR_CODES.FAIL_LLM_REFUSAL]: {
    primary: PIPELINE_STEPS.S20_BLUEPRINT,
    secondary: null,
  },
  [ERROR_CODES.FAIL_MAX_RETRIES_EXCEEDED]: {
    primary: PIPELINE_STEPS.S70_PERSIST,  // Final fail
    secondary: null,
    note: '최종 FAIL 저장',
  },
};

/**
 * Get primary retry step for an error code
 */
export function getPrimaryRetryStep(errorCode: string): PipelineStep {
  const route = RETRY_ROUTING_TABLE[errorCode];
  return route?.primary || PIPELINE_STEPS.S20_BLUEPRINT;
}

/**
 * Get secondary retry step for an error code
 */
export function getSecondaryRetryStep(errorCode: string): PipelineStep | null {
  const route = RETRY_ROUTING_TABLE[errorCode];
  return route?.secondary || null;
}

/**
 * Legacy function for backward compatibility
 */
export function getRetryStep(errorCode: ErrorCode): PipelineStep {
  return getPrimaryRetryStep(errorCode);
}

// ============================================================
// E) Retry Policy (재시도 횟수 정책)
// ============================================================

export interface RetryConfig {
  maxTotalRetries: number;       // 전체 요청: 최대 7회(총합)
  maxBlueprintRetries: number;   // Blueprint(S20): 최대 3회
  maxStepRetries: number;        // A~F 각 단계: 최대 2회
  maxVerifierRetries: number;    // Verifier(S50/S60): 각 1회
  backoffMs: number;
  maxBackoffMs: number;
}

export const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxTotalRetries: 7,
  maxBlueprintRetries: 3,
  maxStepRetries: 2,
  maxVerifierRetries: 1,
  backoffMs: 1000,
  maxBackoffMs: 10000,
};

/**
 * Get max retries for a specific step
 */
export function getMaxRetriesForStep(step: PipelineStep, config: RetryConfig = DEFAULT_RETRY_CONFIG): number {
  switch (step) {
    case PIPELINE_STEPS.S20_BLUEPRINT:
      return config.maxBlueprintRetries;
    case PIPELINE_STEPS.S50_LLM_VERIFY:
    case PIPELINE_STEPS.S60_DIFFICULTY_AUDIT:
      return config.maxVerifierRetries;
    default:
      return config.maxStepRetries;
  }
}

// ============================================================
// Retry State Tracking
// ============================================================

export interface RetryState {
  totalAttempts: number;
  stepAttempts: Record<PipelineStep, number>;
  lastError?: {
    code: string;
    message: string;
    step: PipelineStep;
  };
  history: RetryHistoryEntry[];
  usedSecondary: Set<string>;  // Track which errors escalated to secondary
}

export interface RetryHistoryEntry {
  attempt: number;
  step: PipelineStep;
  errorCode: string;
  errorMessage: string;
  artifactRef?: string;  // 짧은 스니펫 (passage 일부/옵션 일부 등)
  timestamp: string;
}

export function createRetryState(): RetryState {
  return {
    totalAttempts: 0,
    stepAttempts: {} as Record<PipelineStep, number>,
    history: [],
    usedSecondary: new Set(),
  };
}

/**
 * Check if we should retry based on current state
 */
export function shouldRetry(state: RetryState, config: RetryConfig = DEFAULT_RETRY_CONFIG): boolean {
  return state.totalAttempts < config.maxTotalRetries;
}

/**
 * Check if a specific step has exceeded its retry limit
 */
export function stepExceededRetries(
  state: RetryState,
  step: PipelineStep,
  config: RetryConfig = DEFAULT_RETRY_CONFIG
): boolean {
  const maxRetries = getMaxRetriesForStep(step, config);
  return (state.stepAttempts[step] || 0) >= maxRetries;
}

/**
 * Record a retry attempt with artifact reference
 */
export function recordRetry(
  state: RetryState,
  step: PipelineStep,
  errorCode: string,
  errorMessage: string,
  artifactRef?: string
): RetryState {
  const newState = {
    ...state,
    totalAttempts: state.totalAttempts + 1,
    stepAttempts: {
      ...state.stepAttempts,
      [step]: (state.stepAttempts[step] || 0) + 1,
    },
    lastError: { code: errorCode, message: errorMessage, step },
    history: [
      ...state.history,
      {
        attempt: state.totalAttempts + 1,
        step,
        errorCode,
        errorMessage,
        artifactRef: artifactRef?.substring(0, 200),  // Truncate
        timestamp: new Date().toISOString(),
      },
    ],
    usedSecondary: new Set(state.usedSecondary),
  };

  return newState;
}

/**
 * Calculate backoff delay with exponential backoff
 */
export function calculateBackoff(
  attemptNumber: number,
  config: RetryConfig = DEFAULT_RETRY_CONFIG
): number {
  const delay = config.backoffMs * Math.pow(2, attemptNumber - 1);
  return Math.min(delay, config.maxBackoffMs);
}

/**
 * Sleep for backoff duration
 */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Smart retry decision with 2-level fallback per spec D2
 * Returns the best step to retry, considering failure history
 */
export function getSmartRetryStep(
  state: RetryState,
  currentError: string,
  currentStep?: PipelineStep
): PipelineStep {
  const route = RETRY_ROUTING_TABLE[currentError];

  if (!route) {
    return PIPELINE_STEPS.S20_BLUEPRINT;
  }

  // For timeout errors, retry the same step
  if (currentError === ERROR_CODES.FAIL_LLM_TIMEOUT && currentStep) {
    return currentStep;
  }

  const primaryStep = route.primary;

  // Check if primary step has exceeded retries
  if (stepExceededRetries(state, primaryStep)) {
    // Try secondary step if available
    if (route.secondary && !state.usedSecondary.has(currentError)) {
      return route.secondary;
    }

    // Escalate to earlier step in pipeline
    return escalateToEarlierStep(state, primaryStep);
  }

  return primaryStep;
}

/**
 * Mark that we've escalated to secondary for this error
 */
export function markSecondaryUsed(state: RetryState, errorCode: string): RetryState {
  const newUsedSecondary = new Set(state.usedSecondary);
  newUsedSecondary.add(errorCode);
  return { ...state, usedSecondary: newUsedSecondary };
}

/**
 * Find an earlier step that hasn't exceeded retries
 */
function escalateToEarlierStep(state: RetryState, fromStep: PipelineStep): PipelineStep {
  const stepOrder: PipelineStep[] = [
    PIPELINE_STEPS.S20_BLUEPRINT,
    PIPELINE_STEPS.S30A_OUTLINE,
    PIPELINE_STEPS.S30B_PASSAGE,
    PIPELINE_STEPS.S30C_MARKERS,
    PIPELINE_STEPS.S30D_QUESTION,
    PIPELINE_STEPS.S30E_EXPLAIN,
    PIPELINE_STEPS.S30F_JSON,
  ];

  const currentIdx = stepOrder.indexOf(fromStep);
  if (currentIdx > 0) {
    for (let i = currentIdx - 1; i >= 0; i--) {
      if (!stepExceededRetries(state, stepOrder[i])) {
        return stepOrder[i];
      }
    }
  }

  // Last resort: Blueprint
  return PIPELINE_STEPS.S20_BLUEPRINT;
}

/**
 * Format retry state for logging
 */
export function formatRetryState(state: RetryState): string {
  const lines = [
    `Total attempts: ${state.totalAttempts}`,
    `Step attempts: ${JSON.stringify(state.stepAttempts)}`,
  ];

  if (state.lastError) {
    lines.push(`Last error: [${state.lastError.code}] ${state.lastError.message} at ${state.lastError.step}`);
  }

  if (state.usedSecondary.size > 0) {
    lines.push(`Escalated to secondary for: ${Array.from(state.usedSecondary).join(', ')}`);
  }

  return lines.join('\n');
}

/**
 * Get summary statistics from retry state
 */
export function getRetryStats(state: RetryState): {
  totalAttempts: number;
  uniqueErrors: string[];
  mostFailedStep: PipelineStep | null;
  escalationCount: number;
} {
  const errorCounts = new Map<string, number>();
  for (const entry of state.history) {
    errorCounts.set(entry.errorCode, (errorCounts.get(entry.errorCode) || 0) + 1);
  }

  let mostFailedStep: PipelineStep | null = null;
  let maxFails = 0;
  for (const [step, count] of Object.entries(state.stepAttempts)) {
    if (count > maxFails) {
      maxFails = count;
      mostFailedStep = step as PipelineStep;
    }
  }

  return {
    totalAttempts: state.totalAttempts,
    uniqueErrors: Array.from(errorCounts.keys()),
    mostFailedStep,
    escalationCount: state.usedSecondary.size,
  };
}

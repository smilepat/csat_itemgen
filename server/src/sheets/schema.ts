// ============================================================
// ITEM_REQUEST Schema
// ============================================================
export type RequestStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'FAIL';
export type Section = 'LC' | 'RC';

export interface ItemRequest {
  request_id: string;
  p_no: string; // P1~P45
  section: Section;
  set_id: string;
  target_ds_min: number;
  target_ds_max: number;
  tdp_profile_id: string;
  topic: string;
  constraints_json: string;
  status: RequestStatus;
  attempt_count: number;
  last_error_code: string;
  last_error_msg: string;
  created_at: string;
  updated_at: string;
}

export const ITEM_REQUEST_COLUMNS = [
  'request_id',
  'p_no',
  'section',
  'set_id',
  'target_ds_min',
  'target_ds_max',
  'tdp_profile_id',
  'topic',
  'constraints_json',
  'status',
  'attempt_count',
  'last_error_code',
  'last_error_msg',
  'created_at',
  'updated_at',
];

// ============================================================
// TDP_PRESETS Schema (Text Difficulty Profile)
// ============================================================
export type IDensLevel = 'LOW' | 'MID' | 'HIGH';

export interface TDPPreset {
  profile_id: string;
  wc_min: number;
  wc_max: number;
  wps_min: number;
  wps_max: number;
  cps_min: number;
  cps_max: number;
  ar_min: number;
  ar_max: number;
  ldr_high_min: number;
  ldr_high_max: number;
  ldr_mid_min: number;
  ldr_mid_max: number;
  ldr_low_min: number;
  ldr_low_max: number;
  idens_level: IDensLevel;
}

export const TDP_PRESETS_COLUMNS = [
  'profile_id',
  'wc_min',
  'wc_max',
  'wps_min',
  'wps_max',
  'cps_min',
  'cps_max',
  'ar_min',
  'ar_max',
  'ldr_high_min',
  'ldr_high_max',
  'ldr_mid_min',
  'ldr_mid_max',
  'ldr_low_min',
  'ldr_low_max',
  'idens_level',
];

// ============================================================
// BLUEPRINT Schema (Cognitive Blueprint)
// ============================================================
export interface Blueprint {
  request_id: string;
  id: number;   // Inference Depth
  cp: number;   // Clue Prominence
  idp: number;  // Inter-option Discrimination Power
  ex: number;   // Explicitness
  dp: number;   // Distractor Plausibility
  osd: number;  // Option Semantic Distance
  nl: number;   // Negation Load
  itl: number;  // Inference Type Load
  ds_total: number;
  reasoning_pattern: string;
  forbidden_patterns: string;
  created_at: string;
}

export const BLUEPRINT_COLUMNS = [
  'request_id',
  'id',
  'cp',
  'idp',
  'ex',
  'dp',
  'osd',
  'nl',
  'itl',
  'ds_total',
  'reasoning_pattern',
  'forbidden_patterns',
  'created_at',
];

// ============================================================
// ITEM_OUTPUT Schema
// ============================================================
export type ItemOutputStatus = 'PASS' | 'FAIL';

export interface ItemOutput {
  request_id: string;
  item_json: string;
  passage_text: string;
  status: ItemOutputStatus;
  created_at: string;
}

export const ITEM_OUTPUT_COLUMNS = [
  'request_id',
  'item_json',
  'passage_text',
  'status',
  'created_at',
];

// ============================================================
// LOGS Schema (Enhanced per spec F)
// ============================================================
export interface LogEntry {
  request_id: string;
  step_id: string;          // S00, S10, S20, S30A, etc.
  attempt_no: number;
  result: 'PASS' | 'FAIL';
  error_code: string;       // FAIL이면
  error_msg: string;        // 짧게
  artifact_ref: string;     // passage 일부/옵션 일부 등 짧은 스니펫
  ts: string;
}

export const LOGS_COLUMNS = [
  'request_id',
  'step_id',
  'attempt_no',
  'result',
  'error_code',
  'error_msg',
  'artifact_ref',
  'ts',
];

// ============================================================
// METRICS Schema
// ============================================================
export interface Metrics {
  request_id: string;
  wc: number;
  wps_avg: number;
  cps_avg: number;
  ar: number;
  ldr_high: number;
  ldr_mid: number;
  ldr_low: number;
  idens_level: IDensLevel;
  ds_re_scored: number;
  tdp_pass: boolean;
  cb_pass: boolean;
  total_llm_calls: number;
  total_tokens: number;
  final_result: 'PASS' | 'FAIL';
}

export const METRICS_COLUMNS = [
  'request_id',
  'wc',
  'wps_avg',
  'cps_avg',
  'ar',
  'ldr_high',
  'ldr_mid',
  'ldr_low',
  'idens_level',
  'ds_re_scored',
  'tdp_pass',
  'cb_pass',
  'total_llm_calls',
  'total_tokens',
  'final_result',
];

// ============================================================
// Pipeline I/O Schemas (per spec B1~B8)
// ============================================================

// B1) RequestObject (S00 출력)
export interface RequestObject {
  request_id: string;
  p_no: string;
  section: Section;
  set_id: string;
  target_ds: { min: number; max: number };
  tdp_profile_id: string;
  topic: string;
  constraints: {
    forbidden_words: string[];
    required_markers: string[] | null;
    word_count_override: { min: number; max: number } | null;
  };
}

// B2) TDP (S10 출력) - uses TDPPreset interface above

// B3) CB (Blueprint) (S20 출력)
export interface CognitiveBlueprint {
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

// B4) OutlinePlan (S30A 출력)
export interface OutlinePlan {
  paragraphs: number;
  flow: string[];  // e.g., ["context", "contrast", "resolution"]
  clue_plan: {
    position: 'early' | 'mid' | 'late';
    dispersion: 'single-sentence' | 'multi-sentence';
  };
  marker_plan: string[] | null;
  notes: string;
}

// B5) Passage (S30B/S30C 출력)
export interface PassageOutput {
  draft_passage: string;
  edited_passage?: string;
  markers?: Record<string, number>;  // marker -> position
}

// B6) QuestionBlock (S30D 출력)
export interface QuestionBlock {
  question_kr: string;
  options: [string, string, string, string, string];
  correct_answer: '1' | '2' | '3' | '4' | '5';
}

// B7) ExplanationKR (S30E 출력)
export interface ExplanationKR {
  explanation_kr: {
    correct: string;
    wrong: Record<string, string>;  // option index -> reason
  };
}

// B8) ItemJSON (S30F 출력, 최종)
export interface ItemJSON {
  set_instruction: string;
  passage: string;
  questions: Array<{
    question_number: number;
    question: string;
    options: string[];
    correct_answer: '1' | '2' | '3' | '4' | '5';
    explanation: string;
  }>;
}

// ============================================================
// Generated Item JSON Schema (Legacy/simplified)
// ============================================================
export interface GeneratedItem {
  p_no: string;
  section: Section;
  passage: string;
  question: string;
  options: string[];
  correct_answer: '1' | '2' | '3' | '4' | '5';
  explanation: string;
  markers?: Record<string, string>;
  metadata?: {
    topic?: string;
    ds_score?: number;
    reasoning_pattern?: string;
  };
}

// ============================================================
// Error Codes (Standard) - Updated per spec
// ============================================================
export const ERROR_CODES = {
  // C1) Request/Config 계열
  FAIL_REQUEST_MISSING_FIELD: 'FAIL_REQUEST_MISSING_FIELD',
  FAIL_REQUEST_INVALID_PNO: 'FAIL_REQUEST_INVALID_PNO',
  FAIL_REQUEST_DS_RANGE: 'FAIL_REQUEST_DS_RANGE',
  FAIL_TDP_PROFILE_NOT_FOUND: 'FAIL_TDP_PROFILE_NOT_FOUND',

  // C2) Blueprint 계열
  FAIL_CB_SCHEMA: 'FAIL_CB_SCHEMA',
  FAIL_CB_DS_OUT_OF_RANGE: 'FAIL_CB_DS_OUT_OF_RANGE',
  FAIL_CB_FORBIDDEN_MISSING: 'FAIL_CB_FORBIDDEN_MISSING',

  // C3) Generator(콘텐츠) 계열
  FAIL_PASSAGE_TOO_SHORT: 'FAIL_PASSAGE_TOO_SHORT',
  FAIL_PASSAGE_TOO_LONG: 'FAIL_PASSAGE_TOO_LONG',
  FAIL_MARKER_RULE: 'FAIL_MARKER_RULE',
  FAIL_OPTIONS_NOT_5: 'FAIL_OPTIONS_NOT_5',
  FAIL_CORRECT_OUT_OF_RANGE: 'FAIL_CORRECT_OUT_OF_RANGE',
  FAIL_EXPLANATION_MISSING: 'FAIL_EXPLANATION_MISSING',

  // C4) Rule Checker 계열
  FAIL_JSON_PARSE: 'FAIL_JSON_PARSE',
  FAIL_JSON_SCHEMA: 'FAIL_JSON_SCHEMA',
  FAIL_WORDCOUNT_OUT_OF_RANGE: 'FAIL_WORDCOUNT_OUT_OF_RANGE',
  FAIL_MARKER_REGEX: 'FAIL_MARKER_REGEX',
  FAIL_PARAGRAPH_COUNT: 'FAIL_PARAGRAPH_COUNT',

  // C5) Logic Verifier 계열
  FAIL_DUPLICATE_ANSWER: 'FAIL_DUPLICATE_ANSWER',
  FAIL_NO_TEXT_EVIDENCE: 'FAIL_NO_TEXT_EVIDENCE',
  FAIL_WEAK_DISTRACTOR: 'FAIL_WEAK_DISTRACTOR',
  FAIL_ITEM_TYPE_MISMATCH: 'FAIL_ITEM_TYPE_MISMATCH',
  FAIL_LOGIC_MISMATCH: 'FAIL_LOGIC_MISMATCH',

  // C6) Difficulty Audit 계열
  FAIL_TDP_WC: 'FAIL_TDP_WC',
  FAIL_TDP_WPS: 'FAIL_TDP_WPS',
  FAIL_TDP_CPS: 'FAIL_TDP_CPS',
  FAIL_TDP_LDR: 'FAIL_TDP_LDR',
  FAIL_TDP_AR: 'FAIL_TDP_AR',
  FAIL_DS_MISMATCH: 'FAIL_DS_MISMATCH',
  FAIL_DS_TOO_LOW: 'FAIL_DS_TOO_LOW',
  FAIL_DS_TOO_HIGH: 'FAIL_DS_TOO_HIGH',

  // C7) 시스템 계열
  FAIL_LLM_TIMEOUT: 'FAIL_LLM_TIMEOUT',
  FAIL_LLM_REFUSAL: 'FAIL_LLM_REFUSAL',
  FAIL_MAX_RETRIES_EXCEEDED: 'FAIL_MAX_RETRIES_EXCEEDED',

  // Legacy aliases (for backward compatibility)
  FAIL_OPTION_COUNT: 'FAIL_OPTIONS_NOT_5',
  FAIL_ANSWER_NOT_UNIQUE: 'FAIL_DUPLICATE_ANSWER',
  FAIL_BLUEPRINT_INVALID: 'FAIL_CB_SCHEMA',
  FAIL_LLM_ERROR: 'FAIL_LLM_TIMEOUT',
  FAIL_TIMEOUT: 'FAIL_LLM_TIMEOUT',
  FAIL_MAX_RETRIES: 'FAIL_MAX_RETRIES_EXCEEDED',
} as const;

export type ErrorCode = typeof ERROR_CODES[keyof typeof ERROR_CODES];

// ============================================================
// Pipeline Steps (Step IDs per spec)
// ============================================================
export const PIPELINE_STEPS = {
  S00_REQUEST_NORMALIZE: 'S00',    // Request 표준화 (Code)
  S10_TDP_LOAD: 'S10',             // TDP 로드 (Code)
  S20_BLUEPRINT: 'S20',            // CB 생성 (LLM)
  S30A_OUTLINE: 'S30A',            // Generator A: Outline (LLM)
  S30B_PASSAGE: 'S30B',            // Generator B: Passage Draft (LLM)
  S30C_MARKERS: 'S30C',            // Generator C: Markers/Edit (LLM)
  S30D_QUESTION: 'S30D',           // Generator D: Q/Options (LLM)
  S30E_EXPLAIN: 'S30E',            // Generator E: Explanation (LLM)
  S30F_JSON: 'S30F',               // Generator F: JSON Merge (Code권장)
  S40_RULE_CHECK: 'S40',           // Rule Checker (Code)
  S50_LLM_VERIFY: 'S50',           // LLM Verifier - Logic (LLM)
  S60_DIFFICULTY_AUDIT: 'S60',     // Difficulty Audit - TDP+CB (Code+LLM)
  S70_PERSIST: 'S70',              // Persist/Save (Code)
} as const;

export type PipelineStep = typeof PIPELINE_STEPS[keyof typeof PIPELINE_STEPS];

// Legacy aliases for backward compatibility
export const LEGACY_STEP_MAP: Record<string, PipelineStep> = {
  'REQUEST_NORMALIZE': PIPELINE_STEPS.S00_REQUEST_NORMALIZE,
  'TDP_LOAD': PIPELINE_STEPS.S10_TDP_LOAD,
  'BLUEPRINT_GENERATE': PIPELINE_STEPS.S20_BLUEPRINT,
  'GENERATOR_A_OUTLINE': PIPELINE_STEPS.S30A_OUTLINE,
  'GENERATOR_B_PASSAGE': PIPELINE_STEPS.S30B_PASSAGE,
  'GENERATOR_C_MARKERS': PIPELINE_STEPS.S30C_MARKERS,
  'GENERATOR_D_QUESTION': PIPELINE_STEPS.S30D_QUESTION,
  'GENERATOR_E_EXPLAIN': PIPELINE_STEPS.S30E_EXPLAIN,
  'GENERATOR_F_JSON': PIPELINE_STEPS.S30F_JSON,
  'RULE_CHECK': PIPELINE_STEPS.S40_RULE_CHECK,
  'LLM_VERIFY': PIPELINE_STEPS.S50_LLM_VERIFY,
  'DIFFICULTY_AUDIT': PIPELINE_STEPS.S60_DIFFICULTY_AUDIT,
  'SAVE_OUTPUT': PIPELINE_STEPS.S70_PERSIST,
};

// ============================================================
// Default P-number configurations
// ============================================================
export const P_NUMBER_DEFAULTS: Record<string, { ds_min: number; ds_max: number; tdp_profile: string }> = {
  P1: { ds_min: 5, ds_max: 7, tdp_profile: 'TDP_SHORT_EASY' },
  P2: { ds_min: 6, ds_max: 8, tdp_profile: 'TDP_SHORT_EASY' },
  P3: { ds_min: 6, ds_max: 8, tdp_profile: 'TDP_SHORT_EASY' },
  P4: { ds_min: 7, ds_max: 9, tdp_profile: 'TDP_SHORT_MID' },
  P5: { ds_min: 7, ds_max: 9, tdp_profile: 'TDP_SHORT_MID' },
  // LC items (P1-P17)
  P6: { ds_min: 7, ds_max: 9, tdp_profile: 'TDP_SHORT_MID' },
  P7: { ds_min: 7, ds_max: 9, tdp_profile: 'TDP_SHORT_MID' },
  P8: { ds_min: 8, ds_max: 10, tdp_profile: 'TDP_SHORT_MID' },
  P9: { ds_min: 8, ds_max: 10, tdp_profile: 'TDP_SHORT_MID' },
  P10: { ds_min: 8, ds_max: 10, tdp_profile: 'TDP_MID_MID' },
  P11: { ds_min: 8, ds_max: 10, tdp_profile: 'TDP_MID_MID' },
  P12: { ds_min: 9, ds_max: 11, tdp_profile: 'TDP_MID_MID' },
  P13: { ds_min: 9, ds_max: 11, tdp_profile: 'TDP_MID_MID' },
  P14: { ds_min: 9, ds_max: 11, tdp_profile: 'TDP_MID_MID' },
  P15: { ds_min: 9, ds_max: 11, tdp_profile: 'TDP_MID_MID' },
  P16: { ds_min: 10, ds_max: 12, tdp_profile: 'TDP_MID_HIGH' },
  P17: { ds_min: 10, ds_max: 12, tdp_profile: 'TDP_MID_HIGH' },
  // RC items (P18-P45)
  P18: { ds_min: 8, ds_max: 10, tdp_profile: 'TDP_MID_MID' },
  P19: { ds_min: 8, ds_max: 10, tdp_profile: 'TDP_MID_MID' },
  P20: { ds_min: 9, ds_max: 11, tdp_profile: 'TDP_MID_MID' },
  P21: { ds_min: 9, ds_max: 11, tdp_profile: 'TDP_MID_HIGH' },
  P22: { ds_min: 9, ds_max: 11, tdp_profile: 'TDP_MID_HIGH' },
  P23: { ds_min: 9, ds_max: 11, tdp_profile: 'TDP_MID_HIGH' },
  P24: { ds_min: 9, ds_max: 11, tdp_profile: 'TDP_MID_HIGH' },
  P25: { ds_min: 9, ds_max: 11, tdp_profile: 'TDP_MID_HIGH' },
  P26: { ds_min: 9, ds_max: 11, tdp_profile: 'TDP_MID_HIGH' },
  P27: { ds_min: 9, ds_max: 11, tdp_profile: 'TDP_MID_HIGH' },
  P28: { ds_min: 9, ds_max: 11, tdp_profile: 'TDP_MID_HIGH' },
  P29: { ds_min: 10, ds_max: 12, tdp_profile: 'TDP_MID_HIGH' },
  P30: { ds_min: 10, ds_max: 12, tdp_profile: 'TDP_MID_HIGH' },
  P31: { ds_min: 10, ds_max: 12, tdp_profile: 'TDP_LONG_MID' },
  P32: { ds_min: 10, ds_max: 12, tdp_profile: 'TDP_LONG_MID' },
  P33: { ds_min: 10, ds_max: 12, tdp_profile: 'TDP_LONG_MID' },
  P34: { ds_min: 10, ds_max: 12, tdp_profile: 'TDP_LONG_MID' },
  P35: { ds_min: 11, ds_max: 13, tdp_profile: 'TDP_LONG_HIGH' },
  P36: { ds_min: 11, ds_max: 13, tdp_profile: 'TDP_LONG_HIGH' },
  P37: { ds_min: 11, ds_max: 14, tdp_profile: 'TDP_LONG_HIGH' },
  P38: { ds_min: 11, ds_max: 14, tdp_profile: 'TDP_LONG_HIGH' },
  P39: { ds_min: 11, ds_max: 14, tdp_profile: 'TDP_LONG_HIGH' },
  P40: { ds_min: 11, ds_max: 14, tdp_profile: 'TDP_LONG_HIGH' },
  // High-difficulty items (P41-P45)
  P41: { ds_min: 12, ds_max: 15, tdp_profile: 'TDP_LONG_HARD' },
  P42: { ds_min: 12, ds_max: 15, tdp_profile: 'TDP_LONG_HARD' },
  P43: { ds_min: 13, ds_max: 16, tdp_profile: 'TDP_LONG_HARD' },
  P44: { ds_min: 13, ds_max: 16, tdp_profile: 'TDP_LONG_HARD' },
  P45: { ds_min: 13, ds_max: 16, tdp_profile: 'TDP_LONG_HARD' },
};

// ============================================================
// Helper functions
// ============================================================
export function itemRequestToRow(item: ItemRequest): any[] {
  return ITEM_REQUEST_COLUMNS.map((col) => (item as any)[col] ?? '');
}

export function rowToItemRequest(row: any[], headers: string[]): ItemRequest {
  const obj: Record<string, any> = {};
  headers.forEach((header, index) => {
    obj[header] = row[index] ?? '';
  });
  return {
    ...obj,
    target_ds_min: Number(obj.target_ds_min) || 0,
    target_ds_max: Number(obj.target_ds_max) || 0,
    attempt_count: Number(obj.attempt_count) || 0,
  } as ItemRequest;
}

export function blueprintToRow(bp: Blueprint): any[] {
  return BLUEPRINT_COLUMNS.map((col) => (bp as any)[col] ?? '');
}

export function metricsToRow(m: Metrics): any[] {
  return METRICS_COLUMNS.map((col) => {
    const val = (m as any)[col];
    if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
    return val ?? '';
  });
}

export function logEntryToRow(log: LogEntry): any[] {
  return LOGS_COLUMNS.map((col) => {
    const val = (log as any)[col];
    // Truncate artifact_ref if too long
    if (col === 'artifact_ref' && typeof val === 'string') {
      return val.substring(0, 500);
    }
    return val ?? '';
  });
}

/**
 * Create a log entry helper
 */
export function createLogEntry(
  requestId: string,
  stepId: PipelineStep,
  attemptNo: number,
  result: 'PASS' | 'FAIL',
  errorCode?: string,
  errorMsg?: string,
  artifactRef?: string
): LogEntry {
  return {
    request_id: requestId,
    step_id: stepId,
    attempt_no: attemptNo,
    result,
    error_code: errorCode || '',
    error_msg: (errorMsg || '').substring(0, 500),
    artifact_ref: (artifactRef || '').substring(0, 200),
    ts: new Date().toISOString(),
  };
}

export function itemOutputToRow(output: ItemOutput): any[] {
  return ITEM_OUTPUT_COLUMNS.map((col) => (output as any)[col] ?? '');
}

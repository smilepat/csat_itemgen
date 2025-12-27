import { GeneratedItem, TDPPreset, ERROR_CODES, ErrorCode } from '../../sheets/schema';

export interface RuleCheckResult {
  success: boolean;
  errors: RuleError[];
  tdp_metrics?: TDPMetrics;
}

export interface RuleError {
  code: ErrorCode;
  message: string;
  severity: 'error' | 'warning';
}

export interface TDPMetrics {
  wc: number;        // Word count
  wps_avg: number;   // Average words per sentence
  cps_avg: number;   // Average clauses per sentence (approximate)
  sentence_count: number;
}

/**
 * Rule Checker: Validate generated item against rules and TDP constraints
 * This is a code-based check (no LLM calls)
 */
export function checkRules(item: GeneratedItem, tdp: TDPPreset): RuleCheckResult {
  const errors: RuleError[] = [];

  // 1. JSON Schema validation
  const schemaErrors = validateSchema(item);
  errors.push(...schemaErrors);

  // 2. Options validation
  const optionErrors = validateOptions(item);
  errors.push(...optionErrors);

  // 3. Marker validation (for applicable item types)
  const markerErrors = validateMarkers(item);
  errors.push(...markerErrors);

  // 4. TDP validation
  const { metrics, tdpErrors } = validateTDP(item.passage, tdp);
  errors.push(...tdpErrors);

  // Determine success (no errors, warnings are OK)
  const hasErrors = errors.some(e => e.severity === 'error');

  return {
    success: !hasErrors,
    errors,
    tdp_metrics: metrics,
  };
}

function validateSchema(item: GeneratedItem): RuleError[] {
  const errors: RuleError[] = [];

  // Passage validation
  if (!item.passage || item.passage.length < 50) {
    errors.push({
      code: ERROR_CODES.FAIL_JSON_SCHEMA,
      message: 'Passage is missing or too short (min 50 characters)',
      severity: 'error',
    });
  }

  // Question validation
  if (!item.question || item.question.length < 10) {
    errors.push({
      code: ERROR_CODES.FAIL_JSON_SCHEMA,
      message: 'Question is missing or too short',
      severity: 'error',
    });
  }

  // P_no validation
  if (!item.p_no || !/^P\d{1,2}$/.test(item.p_no)) {
    errors.push({
      code: ERROR_CODES.FAIL_JSON_SCHEMA,
      message: 'Invalid p_no format (expected P1-P45)',
      severity: 'error',
    });
  }

  // Section validation
  if (!['LC', 'RC'].includes(item.section)) {
    errors.push({
      code: ERROR_CODES.FAIL_JSON_SCHEMA,
      message: 'Section must be LC or RC',
      severity: 'error',
    });
  }

  return errors;
}

function validateOptions(item: GeneratedItem): RuleError[] {
  const errors: RuleError[] = [];

  // Options count
  if (!Array.isArray(item.options)) {
    errors.push({
      code: ERROR_CODES.FAIL_OPTION_COUNT,
      message: 'Options must be an array',
      severity: 'error',
    });
    return errors;
  }

  if (item.options.length !== 5) {
    errors.push({
      code: ERROR_CODES.FAIL_OPTION_COUNT,
      message: `Expected 5 options, got ${item.options.length}`,
      severity: 'error',
    });
  }

  // Check for empty options
  const emptyOptions = item.options.filter(o => !o || o.trim() === '');
  if (emptyOptions.length > 0) {
    errors.push({
      code: ERROR_CODES.FAIL_JSON_SCHEMA,
      message: `${emptyOptions.length} empty option(s) found`,
      severity: 'error',
    });
  }

  // Check for duplicate options
  const normalizedOptions = item.options.map(o => o.toLowerCase().trim());
  const uniqueOptions = new Set(normalizedOptions);
  if (uniqueOptions.size !== item.options.length) {
    errors.push({
      code: ERROR_CODES.FAIL_DUPLICATE_ANSWER,
      message: 'Duplicate options detected',
      severity: 'error',
    });
  }

  // Correct answer validation
  if (!['1', '2', '3', '4', '5'].includes(item.correct_answer)) {
    errors.push({
      code: ERROR_CODES.FAIL_JSON_SCHEMA,
      message: `Invalid correct_answer: ${item.correct_answer}. Must be 1-5.`,
      severity: 'error',
    });
  }

  // Check option lengths (too short or too long)
  for (let i = 0; i < item.options.length; i++) {
    const opt = item.options[i];
    if (opt && opt.length < 2) {
      errors.push({
        code: ERROR_CODES.FAIL_JSON_SCHEMA,
        message: `Option ${i + 1} is too short`,
        severity: 'warning',
      });
    }
    if (opt && opt.length > 200) {
      errors.push({
        code: ERROR_CODES.FAIL_JSON_SCHEMA,
        message: `Option ${i + 1} is unusually long (${opt.length} chars)`,
        severity: 'warning',
      });
    }
  }

  return errors;
}

function validateMarkers(item: GeneratedItem): RuleError[] {
  const errors: RuleError[] = [];
  const pNo = item.p_no;

  // Define marker requirements by item type
  const markerRequirements: Record<string, { pattern: RegExp; count: number; description: string }> = {
    'P41': { pattern: /\([a-e]\)/g, count: 5, description: '(a)~(e) markers' },
    'P42': { pattern: /\([a-e]\)/g, count: 5, description: '(a)~(e) markers' },
    'P43': { pattern: /\([a-e]\)/g, count: 5, description: '(a)~(e) markers' },
    'P44': { pattern: /\([a-e]\)/g, count: 5, description: '(a)~(e) markers' },
    'P45': { pattern: /\([a-e]\)/g, count: 5, description: '(a)~(e) markers' },
    'P38': { pattern: /①|②|③|④|⑤|_{3,}/g, count: 1, description: 'insertion markers' },
    'P39': { pattern: /①|②|③|④|⑤|_{3,}/g, count: 1, description: 'insertion markers' },
  };

  const requirement = markerRequirements[pNo];
  if (!requirement) {
    return errors; // No markers required for this item type
  }

  const matches = item.passage.match(requirement.pattern) || [];
  const uniqueMatches = new Set(matches);

  if (uniqueMatches.size < requirement.count) {
    errors.push({
      code: ERROR_CODES.FAIL_MARKER_REGEX,
      message: `Expected at least ${requirement.count} ${requirement.description}, found ${uniqueMatches.size}`,
      severity: 'error',
    });
  }

  return errors;
}

function validateTDP(passage: string, tdp: TDPPreset): { metrics: TDPMetrics; tdpErrors: RuleError[] } {
  const errors: RuleError[] = [];

  // Calculate metrics
  const words = passage.split(/\s+/).filter(w => w.length > 0);
  const wc = words.length;

  // Sentence splitting (simple heuristic)
  const sentences = passage.split(/[.!?]+/).filter(s => s.trim().length > 0);
  const sentence_count = sentences.length;

  const wps_avg = sentence_count > 0 ? wc / sentence_count : 0;

  // Clause approximation (count commas, semicolons, conjunctions)
  const clauseIndicators = passage.match(/,|;|\band\b|\bor\b|\bbut\b|\bwhich\b|\bthat\b|\bwho\b/gi) || [];
  const clauseCount = sentence_count + clauseIndicators.length;
  const cps_avg = sentence_count > 0 ? clauseCount / sentence_count : 0;

  const metrics: TDPMetrics = {
    wc,
    wps_avg: Math.round(wps_avg * 100) / 100,
    cps_avg: Math.round(cps_avg * 100) / 100,
    sentence_count,
  };

  // Validate against TDP constraints

  // Word count
  if (wc < tdp.wc_min) {
    errors.push({
      code: ERROR_CODES.FAIL_TDP_WC,
      message: `Word count ${wc} is below minimum ${tdp.wc_min}`,
      severity: 'error',
    });
  } else if (wc > tdp.wc_max) {
    errors.push({
      code: ERROR_CODES.FAIL_TDP_WC,
      message: `Word count ${wc} exceeds maximum ${tdp.wc_max}`,
      severity: 'error',
    });
  }

  // Words per sentence
  if (wps_avg < tdp.wps_min) {
    errors.push({
      code: ERROR_CODES.FAIL_TDP_WPS,
      message: `Average WPS ${wps_avg.toFixed(1)} is below minimum ${tdp.wps_min}`,
      severity: 'error',
    });
  } else if (wps_avg > tdp.wps_max) {
    errors.push({
      code: ERROR_CODES.FAIL_TDP_WPS,
      message: `Average WPS ${wps_avg.toFixed(1)} exceeds maximum ${tdp.wps_max}`,
      severity: 'error',
    });
  }

  // Clauses per sentence
  if (cps_avg < tdp.cps_min) {
    errors.push({
      code: ERROR_CODES.FAIL_TDP_CPS,
      message: `Average CPS ${cps_avg.toFixed(1)} is below minimum ${tdp.cps_min}`,
      severity: 'warning', // Warning because CPS is approximate
    });
  } else if (cps_avg > tdp.cps_max) {
    errors.push({
      code: ERROR_CODES.FAIL_TDP_CPS,
      message: `Average CPS ${cps_avg.toFixed(1)} exceeds maximum ${tdp.cps_max}`,
      severity: 'warning',
    });
  }

  return { metrics, tdpErrors: errors };
}

/**
 * Quick pre-check before full validation
 * Returns early if critical errors are found
 */
export function quickCheck(item: Partial<GeneratedItem>): { valid: boolean; error?: string } {
  if (!item.passage || item.passage.length < 50) {
    return { valid: false, error: 'Passage too short' };
  }

  if (!item.options || item.options.length !== 5) {
    return { valid: false, error: 'Invalid options count' };
  }

  if (!item.correct_answer || !['1', '2', '3', '4', '5'].includes(item.correct_answer)) {
    return { valid: false, error: 'Invalid correct_answer' };
  }

  return { valid: true };
}

import { ItemRequest, ERROR_CODES } from '../../sheets/schema';
import { llmClient } from '../../utils/llmClient';

export interface MarkersResult {
  success: boolean;
  passage_with_markers?: string;
  markers?: Record<string, string>;
  error_code?: string;
  error_msg?: string;
  tokens_used?: { input: number; output: number };
}

// Define marker patterns for different item types
const MARKER_PATTERNS: Record<string, { regex: RegExp; description: string }> = {
  // RC41-45: Sentence ordering with (a)~(e) markers
  'P41': { regex: /\([a-e]\)/g, description: '(a) through (e) markers' },
  'P42': { regex: /\([a-e]\)/g, description: '(a) through (e) markers' },
  'P43': { regex: /\([a-e]\)/g, description: '(a) through (e) markers' },
  'P44': { regex: /\([a-e]\)/g, description: '(a) through (e) markers' },
  'P45': { regex: /\([a-e]\)/g, description: '(a) through (e) markers' },

  // Sentence insertion items
  'P38': { regex: /_{3,}|①|②|③|④|⑤/g, description: 'insertion markers (_____ or ①②③④⑤)' },
  'P39': { regex: /_{3,}|①|②|③|④|⑤/g, description: 'insertion markers' },

  // Blank fill items
  'P31': { regex: /_{3,}|\([A-C]\)/g, description: 'blanks or (A)(B)(C) markers' },
  'P32': { regex: /_{3,}|\([A-C]\)/g, description: 'blanks or (A)(B)(C) markers' },
  'P33': { regex: /_{3,}|\([A-C]\)/g, description: 'blanks or (A)(B)(C) markers' },
  'P34': { regex: /_{3,}|\([A-C]\)/g, description: 'blanks or (A)(B)(C) markers' },
};

// Item types that require markers
const ITEMS_REQUIRING_MARKERS = new Set([
  'P31', 'P32', 'P33', 'P34',
  'P38', 'P39',
  'P41', 'P42', 'P43', 'P44', 'P45',
]);

/**
 * Generator C: Insert markers into passage based on item type
 */
export async function insertMarkers(
  request: ItemRequest,
  passage: string
): Promise<MarkersResult> {
  const pNo = request.p_no;

  // If item type doesn't require markers, pass through
  if (!ITEMS_REQUIRING_MARKERS.has(pNo)) {
    return {
      success: true,
      passage_with_markers: passage,
      markers: {},
      tokens_used: { input: 0, output: 0 },
    };
  }

  const markerPattern = MARKER_PATTERNS[pNo];
  if (!markerPattern) {
    // Unknown pattern, pass through
    return {
      success: true,
      passage_with_markers: passage,
      markers: {},
      tokens_used: { input: 0, output: 0 },
    };
  }

  // Use LLM to insert markers at appropriate positions
  const systemPrompt = `You are an expert CSAT English item editor.
Your task is to insert markers into the passage for item type ${pNo}.

MARKER REQUIREMENTS:
${getMarkerInstructions(pNo)}

RULES:
1. Insert markers at grammatically appropriate positions
2. Markers should be placed where they make logical sense for the item type
3. Do not change any other words in the passage
4. Return the modified passage with markers inserted

OUTPUT: Return ONLY the passage with markers inserted, no JSON or explanation.`;

  const userPrompt = `Insert ${markerPattern.description} into this passage:\n\n${passage}`;

  const response = await llmClient.call(
    systemPrompt,
    userPrompt,
    { temperature: 0.3, maxTokens: 2048 }
  );

  if (!response.success) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_LLM_ERROR,
      error_msg: response.error || 'Failed to insert markers',
      tokens_used: response.tokens_used,
    };
  }

  let markedPassage = response.content.trim();
  markedPassage = markedPassage.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/i, '');
  markedPassage = markedPassage.trim();

  // Validate markers are present
  const foundMarkers = markedPassage.match(markerPattern.regex);

  if (!foundMarkers || foundMarkers.length === 0) {
    return {
      success: false,
      error_code: ERROR_CODES.FAIL_MARKER_REGEX,
      error_msg: `No ${markerPattern.description} found in output`,
      tokens_used: response.tokens_used,
    };
  }

  // Validate marker count for specific types
  if (['P41', 'P42', 'P43', 'P44', 'P45'].includes(pNo)) {
    const uniqueMarkers = new Set(foundMarkers);
    if (uniqueMarkers.size < 5) {
      return {
        success: false,
        error_code: ERROR_CODES.FAIL_MARKER_REGEX,
        error_msg: `Expected 5 unique markers (a)~(e), found ${uniqueMarkers.size}`,
        tokens_used: response.tokens_used,
      };
    }
  }

  // Extract markers and their positions
  const markers: Record<string, string> = {};
  let match;
  const regex = new RegExp(markerPattern.regex.source, 'g');
  while ((match = regex.exec(markedPassage)) !== null) {
    markers[match[0]] = match.index.toString();
  }

  return {
    success: true,
    passage_with_markers: markedPassage,
    markers,
    tokens_used: response.tokens_used,
  };
}

function getMarkerInstructions(pNo: string): string {
  switch (pNo) {
    case 'P41':
    case 'P42':
    case 'P43':
    case 'P44':
    case 'P45':
      return `For sentence ordering items:
- Insert markers (a), (b), (c), (d), (e) at the START of 5 consecutive sentences
- These sentences should form a logical sequence that the test-taker must order
- Leave any introductory/concluding sentences unmarked`;

    case 'P38':
    case 'P39':
      return `For sentence insertion items:
- Insert numbered markers ①, ②, ③, ④, ⑤ at 5 positions between sentences
- These mark possible insertion points for a given sentence
- Alternatively, use _____ to mark the single insertion point`;

    case 'P31':
    case 'P32':
    case 'P33':
    case 'P34':
      return `For blank-fill items:
- Insert _____ or (A), (B), (C) markers at positions where blanks should appear
- Blanks should require understanding of context to fill correctly`;

    default:
      return 'Insert appropriate markers based on the item type requirements.';
  }
}

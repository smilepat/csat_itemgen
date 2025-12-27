import * as fs from 'fs';
import * as path from 'path';

const PROMPTS_DIR = path.join(__dirname, '..', 'prompts');

export interface PromptContext {
  p_no: string;
  section: string;
  topic?: string;
  constraints?: Record<string, any>;
  tdp?: Record<string, any>;
  blueprint?: Record<string, any>;
  passage?: string;
  outline?: string;
  question?: string;
  options?: string[];
}

class PromptLoader {
  private cache: Map<string, string> = new Map();

  private loadFile(filePath: string): string {
    const fullPath = path.join(PROMPTS_DIR, filePath);

    if (this.cache.has(fullPath)) {
      return this.cache.get(fullPath)!;
    }

    try {
      const content = fs.readFileSync(fullPath, 'utf-8');
      this.cache.set(fullPath, content);
      return content;
    } catch (error) {
      console.warn(`Prompt file not found: ${fullPath}`);
      return '';
    }
  }

  getMasterPrompt(): string {
    return this.loadFile('master.txt');
  }

  getItemPrompt(pNo: string): string {
    return this.loadFile(`items/${pNo}.txt`);
  }

  getBlueprintPrompt(): string {
    return this.loadFile('pipelines/PROMPT_A_blueprint.txt');
  }

  getRealizePrompt(): string {
    return this.loadFile('pipelines/PROMPT_B_realize.txt');
  }

  getVerifierLogicPrompt(): string {
    return this.loadFile('pipelines/VERIFIER_logic.txt');
  }

  getVerifierDifficultyPrompt(): string {
    return this.loadFile('pipelines/VERIFIER_difficulty.txt');
  }

  /**
   * Combine prompts with context interpolation
   */
  buildPrompt(template: string, context: PromptContext): string {
    let result = template;

    // Replace placeholders
    result = result.replace(/\{\{p_no\}\}/g, context.p_no);
    result = result.replace(/\{\{section\}\}/g, context.section);
    result = result.replace(/\{\{topic\}\}/g, context.topic || '');

    if (context.constraints) {
      result = result.replace(/\{\{constraints\}\}/g, JSON.stringify(context.constraints, null, 2));
    }

    if (context.tdp) {
      result = result.replace(/\{\{tdp\}\}/g, JSON.stringify(context.tdp, null, 2));
    }

    if (context.blueprint) {
      result = result.replace(/\{\{blueprint\}\}/g, JSON.stringify(context.blueprint, null, 2));
    }

    if (context.passage) {
      result = result.replace(/\{\{passage\}\}/g, context.passage);
    }

    if (context.outline) {
      result = result.replace(/\{\{outline\}\}/g, context.outline);
    }

    if (context.question) {
      result = result.replace(/\{\{question\}\}/g, context.question);
    }

    if (context.options) {
      result = result.replace(/\{\{options\}\}/g, context.options.join('\n'));
    }

    return result;
  }

  /**
   * Build full prompt for Blueprint generation (Step 2)
   */
  buildBlueprintPrompt(context: PromptContext): string {
    const master = this.getMasterPrompt();
    const itemSpecific = this.getItemPrompt(context.p_no);
    const blueprint = this.getBlueprintPrompt();

    const combined = `${master}\n\n---\n\n${itemSpecific}\n\n---\n\n${blueprint}`;
    return this.buildPrompt(combined, context);
  }

  /**
   * Build full prompt for Generator steps
   */
  buildGeneratorPrompt(step: 'A' | 'B' | 'C' | 'D' | 'E' | 'F', context: PromptContext): string {
    const master = this.getMasterPrompt();
    const itemSpecific = this.getItemPrompt(context.p_no);

    // Each generator step has its own template embedded
    const stepTemplates: Record<string, string> = {
      A: this.getOutlineTemplate(),
      B: this.getPassageTemplate(),
      C: this.getMarkersTemplate(),
      D: this.getQuestionTemplate(),
      E: this.getExplanationTemplate(),
      F: this.getJsonMergeTemplate(),
    };

    const combined = `${master}\n\n---\n\n${itemSpecific}\n\n---\n\n${stepTemplates[step]}`;
    return this.buildPrompt(combined, context);
  }

  /**
   * Build verifier prompt
   */
  buildVerifierPrompt(type: 'logic' | 'difficulty', context: PromptContext & { item_json?: string }): string {
    const verifier = type === 'logic'
      ? this.getVerifierLogicPrompt()
      : this.getVerifierDifficultyPrompt();

    let result = verifier;
    if (context.item_json) {
      result = result.replace(/\{\{item_json\}\}/g, context.item_json);
    }
    return this.buildPrompt(result, context);
  }

  // Generator step templates (inline for simplicity)
  private getOutlineTemplate(): string {
    return `
## GENERATOR A: Outline Generation

Based on the Cognitive Blueprint provided, create a structural outline for the item.

INPUT:
- Blueprint: {{blueprint}}
- TDP Constraints: {{tdp}}
- Topic (if any): {{topic}}

OUTPUT (JSON):
{
  "main_idea": "string",
  "supporting_points": ["string"],
  "logical_flow": "string",
  "key_vocabulary_targets": ["string"],
  "distractor_seeds": ["string"]
}

Generate the outline now:
`;
  }

  private getPassageTemplate(): string {
    return `
## GENERATOR B: Passage Generation

Based on the outline, generate the passage text.

INPUT:
- Outline: {{outline}}
- TDP Constraints: {{tdp}}
- Blueprint: {{blueprint}}

CONSTRAINTS:
- Word count must be within TDP range
- Sentence complexity (WPS, CPS) must match TDP profile
- Vocabulary level must match LDR targets

OUTPUT: The passage text only (no JSON wrapper).

Generate the passage now:
`;
  }

  private getMarkersTemplate(): string {
    return `
## GENERATOR C: Marker Insertion

Insert the appropriate markers into the passage based on item type ({{p_no}}).

INPUT:
- Passage: {{passage}}
- Item type: {{p_no}}

For RC41-45: Insert (a)~(e) markers at appropriate sentence positions
For insertion items: Insert _____ at the target position
For other items: No modification needed

OUTPUT: The passage with markers inserted.

Process the passage now:
`;
  }

  private getQuestionTemplate(): string {
    return `
## GENERATOR D: Question and Options Generation

Generate the question stem and 5 options.

INPUT:
- Passage (with markers): {{passage}}
- Blueprint: {{blueprint}}
- TDP: {{tdp}}

REQUIREMENTS:
- Exactly 5 options
- Only ONE correct answer
- Distractors must be plausible but clearly wrong
- Option Semantic Distance (OSD) should match blueprint

OUTPUT (JSON):
{
  "question": "string",
  "options": ["option1", "option2", "option3", "option4", "option5"],
  "correct_answer": "1" | "2" | "3" | "4" | "5"
}

Generate the question and options now:
`;
  }

  private getExplanationTemplate(): string {
    return `
## GENERATOR E: Explanation Generation

Generate the explanation for why the correct answer is correct and why distractors are wrong.

INPUT:
- Passage: {{passage}}
- Question: {{question}}
- Options: {{options}}
- Correct answer: position {{correct_answer}}

OUTPUT (JSON):
{
  "explanation": "string",
  "distractor_analyses": {
    "1": "why wrong (if not correct)",
    "2": "why wrong (if not correct)",
    ...
  }
}

Generate the explanation now:
`;
  }

  private getJsonMergeTemplate(): string {
    return `
## GENERATOR F: JSON Merge

Merge all components into the final item JSON format.

This step should be done by code, not LLM, when possible.
If using LLM, ensure the output matches the exact schema.

OUTPUT SCHEMA:
{
  "p_no": "{{p_no}}",
  "section": "{{section}}",
  "passage": "string",
  "question": "string",
  "options": ["string x 5"],
  "correct_answer": "1" | "2" | "3" | "4" | "5",
  "explanation": "string",
  "markers": {},
  "metadata": {
    "topic": "string",
    "ds_score": number,
    "reasoning_pattern": "string"
  }
}
`;
  }

  clearCache(): void {
    this.cache.clear();
  }
}

export const promptLoader = new PromptLoader();
export default promptLoader;

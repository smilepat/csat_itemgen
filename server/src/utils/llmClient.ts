import Anthropic from '@anthropic-ai/sdk';

export interface LLMResponse {
  content: string;
  tokens_used: {
    input: number;
    output: number;
  };
  success: boolean;
  error?: string;
}

class LLMClient {
  private client: Anthropic | null = null;
  private model: string = 'claude-sonnet-4-20250514';

  initialize(): void {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error('ANTHROPIC_API_KEY is not set');
    }
    this.client = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
    });
  }

  private ensureInitialized(): Anthropic {
    if (!this.client) {
      throw new Error('LLMClient not initialized. Call initialize() first.');
    }
    return this.client;
  }

  async call(
    systemPrompt: string,
    userPrompt: string,
    options?: {
      maxTokens?: number;
      temperature?: number;
    }
  ): Promise<LLMResponse> {
    const client = this.ensureInitialized();

    try {
      const response = await client.messages.create({
        model: this.model,
        max_tokens: options?.maxTokens || 4096,
        temperature: options?.temperature ?? 0.7,
        system: systemPrompt,
        messages: [
          {
            role: 'user',
            content: userPrompt,
          },
        ],
      });

      const textContent = response.content.find((c) => c.type === 'text');
      const content = textContent?.type === 'text' ? textContent.text : '';

      return {
        content,
        tokens_used: {
          input: response.usage.input_tokens,
          output: response.usage.output_tokens,
        },
        success: true,
      };
    } catch (error: any) {
      return {
        content: '',
        tokens_used: { input: 0, output: 0 },
        success: false,
        error: error.message || 'Unknown LLM error',
      };
    }
  }

  /**
   * Call with JSON output expected - will try to extract JSON from response
   */
  async callForJson<T>(
    systemPrompt: string,
    userPrompt: string,
    options?: {
      maxTokens?: number;
      temperature?: number;
    }
  ): Promise<{ data: T | null; response: LLMResponse }> {
    const response = await this.call(systemPrompt, userPrompt, options);

    if (!response.success) {
      return { data: null, response };
    }

    try {
      // Try to extract JSON from the response
      const jsonMatch = response.content.match(/```json\s*([\s\S]*?)\s*```/) ||
        response.content.match(/\{[\s\S]*\}/);

      if (!jsonMatch) {
        return {
          data: null,
          response: {
            ...response,
            success: false,
            error: 'No JSON found in response',
          },
        };
      }

      const jsonStr = jsonMatch[1] || jsonMatch[0];
      const data = JSON.parse(jsonStr) as T;

      return { data, response };
    } catch (parseError: any) {
      return {
        data: null,
        response: {
          ...response,
          success: false,
          error: `JSON parse error: ${parseError.message}`,
        },
      };
    }
  }

  setModel(model: string): void {
    this.model = model;
  }

  getModel(): string {
    return this.model;
  }
}

export const llmClient = new LLMClient();
export default llmClient;

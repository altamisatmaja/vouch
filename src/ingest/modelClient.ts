/**
 * The ONLY place the LLM SDK (@google/genai, Gemini) is touched.
 *
 * Everything else depends on the small {@link ModelClient} interface, which is
 * injected into extractProse (dependency injection). That keeps the model touch point
 * single, the provider swappable, and — crucially — lets tests inject a fake client
 * so no real API calls run in tests/CI.
 */
import { GoogleGenAI, type Schema } from '@google/genai';
import { config } from '../config.js';

/** A model call constrained to return JSON matching `schema`. */
export interface ExtractionRequest {
  /** System instruction: the model's role and hard rules (grounding, no-obey). */
  systemInstruction: string;
  /** The user-content prompt (carries the untrusted source text as DATA). */
  prompt: string;
  /** JSON response schema the model must conform to (OpenAPI subset). */
  schema: unknown;
}

/** Minimal interface the pipeline depends on. Implemented for real by Gemini, faked in tests. */
export interface ModelClient {
  /** Run a constrained extraction call and return the raw JSON text the model produced. */
  generateJson(request: ExtractionRequest): Promise<string>;
}

/** Real Gemini-backed client. Constructed only when an API key is configured. */
export class GeminiModelClient implements ModelClient {
  private readonly ai: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.ai = new GoogleGenAI({ apiKey });
  }

  async generateJson(request: ExtractionRequest): Promise<string> {
    const response = await this.ai.models.generateContent({
      model: this.model,
      contents: request.prompt,
      config: {
        systemInstruction: request.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: request.schema as Schema,
        // Deterministic extraction: we want faithful copying, not creativity.
        temperature: 0,
      },
    });
    return response.text ?? '';
  }
}

/**
 * Build the real model client from configuration, or return null when no API key is
 * set (the pipeline then fails safe on prose instead of crashing). This is the only
 * place a concrete client is constructed.
 */
export function createModelClient(): ModelClient | null {
  if (!config.gemini.apiKey) return null;
  return new GeminiModelClient(config.gemini.apiKey, config.gemini.model);
}

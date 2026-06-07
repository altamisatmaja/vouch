/**
 * The ONLY place an LLM provider is touched.
 *
 * Everything else depends on the small {@link ModelClient} interface, which is injected
 * into extractProse (dependency injection). That keeps the model touch point single,
 * the provider swappable, and — crucially — lets tests inject a fake client so no real
 * API calls run in tests/CI.
 *
 * Default provider: an open-source model on Hugging Face (Qwen2.5-7B-Instruct) via the
 * OpenAI-compatible Inference Providers router. Gemini is kept as an alternative,
 * selectable with MODEL_PROVIDER=gemini. Switching providers touches only this file.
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

/** Minimal interface the pipeline depends on. Implemented by HF/Gemini, faked in tests. */
export interface ModelClient {
  /** Run a constrained extraction call and return the raw JSON text the model produced. */
  generateJson(request: ExtractionRequest): Promise<string>;
}

/**
 * Open-source model on Hugging Face via the OpenAI-compatible Inference Providers
 * router (https://router.huggingface.co/v1/chat/completions). Uses global fetch — no
 * SDK dependency. The same client works against any OpenAI-compatible endpoint (e.g. a
 * self-hosted TGI server) by setting HF_BASE_URL.
 */
export class HuggingFaceModelClient implements ModelClient {
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly baseUrl: string,
  ) {}

  async generateJson(request: ExtractionRequest): Promise<string> {
    // The router has no schema-enforcement field, so the schema is described in the
    // system message and we ask for a JSON object; the downstream sourceQuote check
    // and defensive parse handle any deviation.
    const system = `${request.systemInstruction}

Return ONLY a JSON object conforming to this schema (no markdown, no prose):
${JSON.stringify(request.schema)}`;

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: request.prompt },
        ],
        // Deterministic extraction: faithful copying, not creativity.
        temperature: 0,
        response_format: { type: 'json_object' },
      }),
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`HF inference failed: ${response.status} ${detail.slice(0, 300)}`);
    }

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return data.choices?.[0]?.message?.content ?? '';
  }
}

/** Alternative provider: Google Gemini via @google/genai (native responseSchema). */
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
 * Build the configured model client, or return null when no credential is set (the
 * pipeline then fails safe on prose instead of crashing). The only place a concrete
 * client is constructed.
 */
export function createModelClient(): ModelClient | null {
  if (config.provider === 'gemini') {
    return config.gemini.apiKey
      ? new GeminiModelClient(config.gemini.apiKey, config.gemini.model)
      : null;
  }
  return config.hf.apiKey
    ? new HuggingFaceModelClient(config.hf.apiKey, config.hf.model, config.hf.baseUrl)
    : null;
}

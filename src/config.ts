/**
 * Central configuration, read from the environment once at startup.
 *
 * A tiny `.env` loader is included so `npm run dev` works after copying
 * `.env.example` → `.env`, without pulling in a dependency (dotenv). Real secrets
 * (GEMINI_API_KEY) only ever come from the environment, never from committed code.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Load KEY=VALUE pairs from a .env file into process.env (without overriding existing). */
function loadDotEnv(path = resolve(process.cwd(), '.env')): void {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return; // no .env file — rely on the real environment (e.g. in Docker/CI)
  }
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadDotEnv();

/** Which provider backs the single extraction step. */
export type ModelProvider = 'huggingface' | 'gemini';

export interface Config {
  port: number;
  logLevel: string;
  provider: ModelProvider;
  /** Open-source model on Hugging Face (default provider). */
  hf: {
    apiKey: string | undefined;
    model: string;
    baseUrl: string;
  };
  /** Alternative provider: Google Gemini. */
  gemini: {
    apiKey: string | undefined;
    model: string;
  };
}

const provider: ModelProvider = process.env.MODEL_PROVIDER === 'gemini' ? 'gemini' : 'huggingface';

export const config: Config = {
  port: Number(process.env.PORT ?? 3000),
  logLevel: process.env.LOG_LEVEL ?? 'info',
  provider,
  hf: {
    // HF token (https://huggingface.co/settings/tokens). Accept a few common var names.
    apiKey: process.env.HF_TOKEN ?? process.env.HUGGINGFACE_API_KEY ?? process.env.HF_API_KEY,
    model: process.env.HF_MODEL ?? 'Qwen/Qwen2.5-7B-Instruct',
    baseUrl: process.env.HF_BASE_URL ?? 'https://router.huggingface.co/v1',
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL ?? 'gemini-flash-latest',
  },
};

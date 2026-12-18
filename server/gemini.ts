import { GoogleGenAI } from '@google/genai';
import type { ApiErrorCode } from '../src/shared/types.ts';
import { resolveProviderCredentials } from './vault.ts';

function getGeminiKey(preferVeoKey = false): string {
  if (preferVeoKey) {
    const veoCreds = resolveProviderCredentials('google-veo');
    if (veoCreds.fields.apiKey?.trim()) {
      return veoCreds.fields.apiKey.trim();
    }
  }
  const geminiCreds = resolveProviderCredentials('gemini');
  if (geminiCreds.fields.apiKey?.trim()) {
    return geminiCreds.fields.apiKey.trim();
  }
  const envKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (envKey) return envKey;

  throw Object.assign(new Error('Gemini API key is not configured.'), {
    apiErrorCode: 'API_KEY_MISSING' as ApiErrorCode,
    statusCode: 503,
  });
}

let lastStandardKey = '';
let cachedStandardClient: GoogleGenAI | null = null;
let lastBetaKey = '';
let cachedMediaBetaClient: GoogleGenAI | null = null;
let lastAudioKey = '';
let cachedAudioClient: GoogleGenAI | null = null;

export function getStandardAiClient(): GoogleGenAI {
  const apiKey = getGeminiKey(false);
  if (!cachedStandardClient || lastStandardKey !== apiKey) {
    lastStandardKey = apiKey;
    cachedStandardClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return cachedStandardClient;
}

export function getMediaBetaAiClient(preferVeoKey = false): GoogleGenAI {
  const apiKey = getGeminiKey(preferVeoKey);
  if (!cachedMediaBetaClient || lastBetaKey !== apiKey) {
    lastBetaKey = apiKey;
    cachedMediaBetaClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        timeout: 300_000,
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return cachedMediaBetaClient;
}

export function getAudioAiClient(): GoogleGenAI {
  const apiKey = getGeminiKey(false);
  if (!cachedAudioClient || lastAudioKey !== apiKey) {
    lastAudioKey = apiKey;
    cachedAudioClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        timeout: 120_000,
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return cachedAudioClient;
}

export function getActiveGeminiApiKey(preferVeoKey = false): string {
  return getGeminiKey(preferVeoKey);
}

export interface ClassifiedApiError {
  code: ApiErrorCode;
  statusCode: number;
  message: string;
  hint: string;
}

export function classifyGeminiError(err: unknown): ClassifiedApiError {
  const rawMessage =
    err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unknown upstream error';
  const lower = rawMessage.toLowerCase();
  const explicitCode =
    typeof err === 'object' && err !== null && 'apiErrorCode' in err
      ? (err as { apiErrorCode?: ApiErrorCode }).apiErrorCode
      : undefined;

  if (explicitCode === 'API_KEY_MISSING' || lower.includes('not configured')) {
    return {
      code: 'API_KEY_MISSING',
      statusCode: 503,
      message: 'Gemini API key is not configured.',
      hint: 'Configure your Gemini API key in Settings > Secrets or via the admin API Configuration panel.',
    };
  }

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('access key not found') ||
    lower.includes('expected to have 3 parts') ||
    lower.includes('permission_denied') ||
    lower.includes('403')
  ) {
    return {
      code: 'API_KEY_INVALID',
      statusCode: 403,
      message: 'The configured API key (or Kling Access Key / Secret Key) was rejected by the provider.',
      hint: 'Open API Configuration to re-enter valid credentials (ensure Kling Access Key and Secret Key are not swapped), or select another configured provider.',
    };
  }

  if (
    lower.includes('billing') ||
    lower.includes('paid') ||
    lower.includes('failed_precondition') ||
    (lower.includes('resource_exhausted') && lower.includes('free'))
  ) {
    return {
      code: 'BILLING_REQUIRED',
      statusCode: 402,
      message: 'This model requires a billing-enabled (paid tier) Gemini API key.',
      hint: 'Attach a paid-tier Gemini API key in Settings > Secrets or API Configuration.',
    };
  }

  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      code: 'QUOTA_EXCEEDED',
      statusCode: 429,
      message: 'API quota or rate limit reached for this API key.',
      hint: 'Wait briefly before retrying, or switch to another configured provider.',
    };
  }

  if (
    lower.includes('prohibited') ||
    lower.includes('safety') ||
    lower.includes('blocked') ||
    lower.includes('policy')
  ) {
    return {
      code: 'SAFETY_BLOCKED',
      statusCode: 422,
      message: 'The prompt or reference media could not be processed due to safety policies.',
      hint: 'Adjust the prompt wording or choose a different reference image.',
    };
  }

  if (lower.includes('invalid_argument') || lower.includes('unsupported') || lower.includes('400')) {
    return {
      code: 'UNSUPPORTED_PARAMETER',
      statusCode: 400,
      message: `Unsupported request parameter: ${rawMessage}`,
      hint: 'Check that the selected aspect ratio, resolution, duration, and format are supported.',
    };
  }

  return {
    code: 'GENERATION_FAILED',
    statusCode: 500,
    message: rawMessage || 'Upstream AI generation failed unexpectedly.',
    hint: 'Review your prompt and provider configuration, or try another configured provider.',
  };
}

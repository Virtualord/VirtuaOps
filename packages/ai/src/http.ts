import { ProviderError } from './types';

const RETRYABLE_STATUS = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

export interface RetryOptions {
  maxRetries: number;
  timeoutMs: number;
  providerLabel: string;
  signal?: AbortSignal;
}

function backoffDelay(attempt: number, retryAfterHeader: string | null): number {
  if (retryAfterHeader) {
    const seconds = Number.parseInt(retryAfterHeader, 10);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1_000, 20_000);
    }
  }
  const exponential = Math.min(500 * 2 ** attempt, 8_000);
  return exponential + Math.floor(Math.random() * 250);
}

/**
 * Calls an inference endpoint with bounded exponential retries, jitter,
 * Retry-After support and a hard per-attempt timeout. The API key is never
 * included in errors or logs.
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  options: RetryOptions,
): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= options.maxRetries; attempt += 1) {
    const timeoutSignal = AbortSignal.timeout(options.timeoutMs);
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeoutSignal])
      : timeoutSignal;

    try {
      const response = await fetch(url, { ...init, signal });

      if (response.ok) return response;

      const retryable = RETRYABLE_STATUS.has(response.status);
      if (!retryable || attempt === options.maxRetries) {
        const body = await response.text().catch(() => '');
        throw new ProviderError(
          response.status === 429 ? 'PROVIDER_RATE_LIMITED' : 'PROVIDER_REJECTED',
          `${options.providerLabel} responded with ${response.status}${
            body ? `: ${body.slice(0, 240)}` : ''
          }`,
          { status: response.status, retryable },
        );
      }

      lastError = new ProviderError(
        response.status === 429 ? 'PROVIDER_RATE_LIMITED' : 'PROVIDER_UNAVAILABLE',
        `${options.providerLabel} responded with ${response.status}`,
        { status: response.status, retryable: true },
      );
      await sleep(backoffDelay(attempt, response.headers.get('retry-after')));
    } catch (error) {
      // ProviderErrors thrown above (final retryable or non-retryable HTTP
      // failures) already carry the right code/status; never rewrite them.
      if (error instanceof ProviderError) throw error;

      const isTimeout =
        error instanceof DOMException &&
        (error.name === 'TimeoutError' || error.name === 'AbortError');

      lastError = new ProviderError(
        isTimeout ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNAVAILABLE',
        isTimeout
          ? `${options.providerLabel} did not respond within ${options.timeoutMs}ms`
          : `${options.providerLabel} request failed`,
        { retryable: true, cause: error },
      );

      if (attempt === options.maxRetries) throw lastError;
      await sleep(backoffDelay(attempt, null));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new ProviderError('PROVIDER_UNAVAILABLE', `${options.providerLabel} is unavailable`);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function stripJsonFences(content: string): string {
  const trimmed = content.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced?.[1]?.trim() ?? trimmed;
}

export function extractJsonObject(content: string): unknown {
  const text = stripJsonFences(content);
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(text.slice(start, end + 1));
    }
    throw new Error('Response did not contain a JSON object');
  }
}

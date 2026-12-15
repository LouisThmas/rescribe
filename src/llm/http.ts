import { buildChatRequest, buildVisionChatRequest, extractChatContent } from './openai-compat.js';

export interface ChatClientConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  providerName?: string | undefined;
  /** Word used to describe this client in error messages, e.g. "Report". */
  label?: string | undefined;
  /** Hint appended when a local endpoint refuses the connection. */
  localHint?: string | undefined;
}

export interface ChatInput {
  system: string;
  user: string;
  imageDataUrl?: string | undefined;
  maxTokens?: number | undefined;
  temperature?: number | undefined;
  signal?: AbortSignal | undefined;
}

const DEFAULT_LOCAL_HINT =
  ' Start the LM Studio local server, check its port, and make sure a model is loaded.';

export function endpointForDisplay(baseUrl: string): string {
  try {
    const url = new URL(baseUrl);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return baseUrl;
  }
}

export function fetchErrorDetails(error: unknown): string {
  const messages: string[] = [];
  const seen = new Set<unknown>();
  let current: unknown = error;

  while (current !== undefined && !seen.has(current) && messages.length < 5) {
    seen.add(current);
    if (current instanceof Error) {
      if (current.message && !messages.includes(current.message)) messages.push(current.message);
      const cause = current.cause;
      if (cause !== undefined) {
        current = cause;
        continue;
      }
    } else if (typeof current === 'string') {
      messages.push(current);
    }
    break;
  }

  return messages.join(': ') || 'unknown network error';
}

function connectionHint(baseUrl: string, error: unknown, localHint: string): string {
  const details = fetchErrorDetails(error);
  let isLocal = false;
  try {
    const hostname = new URL(baseUrl).hostname;
    isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  } catch {
    return ' Check the configured provider URL and network connection.';
  }

  if (isLocal && details.includes('ECONNREFUSED')) {
    return localHint;
  }
  return ' Check that the provider is running and that this machine can reach it.';
}

/**
 * Chat completion against any OpenAI-compatible endpoint. Sends one optional
 * image and returns the assistant text. Shared by the report and VLM clients.
 */
export async function completeChat(
  config: ChatClientConfig,
  input: ChatInput,
  doFetch: typeof globalThis.fetch,
): Promise<string> {
  const label = config.label ?? 'Report';
  const body = input.imageDataUrl
    ? buildVisionChatRequest({
        model: config.model,
        system: input.system,
        user: input.user,
        imageDataUrl: input.imageDataUrl,
        ...(input.maxTokens !== undefined ? { maxTokens: input.maxTokens } : {}),
        ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
      })
    : buildChatRequest({
        model: config.model,
        system: input.system,
        user: input.user,
        ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
      });

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers['Authorization'] = `Bearer ${config.apiKey}`;

  const endpoint = `${config.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const provider = config.providerName ?? endpointForDisplay(config.baseUrl);

  let res: Response;
  try {
    res = await doFetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      ...(input.signal ? { signal: input.signal } : {}),
    });
  } catch (error) {
    if (input.signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw error;
    }
    const baseUrl = endpointForDisplay(config.baseUrl);
    throw new Error(
      `${label} request failed: could not reach ${provider} at ${baseUrl} for model "${config.model}". ${fetchErrorDetails(error)}.${connectionHint(config.baseUrl, error, config.localHint ?? DEFAULT_LOCAL_HINT)}`,
      { cause: error },
    );
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(
      `${label} request failed: ${provider} returned HTTP ${res.status} for model "${config.model}" at ${endpointForDisplay(config.baseUrl)}.${detail ? ` ${detail.slice(0, 300)}` : ''}`,
    );
  }

  return extractChatContent(await res.json());
}

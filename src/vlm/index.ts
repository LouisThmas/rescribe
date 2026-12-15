import { completeChat, endpointForDisplay } from '../llm/http.js';

export interface VlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  maxTokens?: number | undefined;
  providerName?: string | undefined;
}

export interface DescribeFrameInput {
  system: string;
  user: string;
  imageDataUrl: string;
  signal?: AbortSignal | undefined;
}

export interface VlmProvider {
  readonly name: string;
  /** Returns a single-line description of one frame. */
  describeFrame(input: DescribeFrameInput): Promise<string>;
}

export interface VlmDeps {
  fetch?: typeof globalThis.fetch;
}

const LOCAL_HINT =
  ' Start the omlx server on port 8000 and run `interview-rescribe setup vlm`.';

/**
 * Output cap for one frame. Thinking VLMs spend most of the budget on
 * reasoning before writing the answer, so this must be generous.
 */
export const DEFAULT_VLM_MAX_TOKENS = 4096;

/**
 * Drops a thinking model's reasoning so only the final answer reaches the
 * transcript. Handles both `<think>` and attribute-carrying variants.
 */
export function stripThinkTags(text: string): string {
  return text.replace(/<think[^>]*>[\s\S]*?<\/think>/gi, '').trim();
}

/** Local VLM client used to describe screen frames. */
export function createVlmProvider(config: VlmConfig, deps: VlmDeps = {}): VlmProvider {
  const doFetch = deps.fetch ?? globalThis.fetch;

  return {
    name: config.baseUrl,

    async describeFrame(input: DescribeFrameInput): Promise<string> {
      const raw = await completeChat(
        {
          baseUrl: config.baseUrl,
          apiKey: config.apiKey,
          model: config.model,
          providerName: config.providerName ?? 'VLM',
          label: 'VLM',
          localHint: LOCAL_HINT,
        },
        {
          system: input.system,
          user: input.user,
          imageDataUrl: input.imageDataUrl,
          maxTokens: config.maxTokens ?? DEFAULT_VLM_MAX_TOKENS,
          ...(input.signal ? { signal: input.signal } : {}),
        },
        doFetch,
      );
      return stripThinkTags(raw);
    },
  };
}

/** True when the VLM endpoint answers `GET /models` within the timeout. */
export async function checkVlm(
  config: VlmConfig,
  deps: VlmDeps & { timeoutMs?: number | undefined } = {},
): Promise<boolean> {
  const doFetch = deps.fetch ?? globalThis.fetch;
  const timeoutMs = deps.timeoutMs ?? 2000;
  const endpoint = `${endpointForDisplay(config.baseUrl)}/models`;
  try {
    const res = await doFetch(endpoint, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok;
  } catch {
    return false;
  }
}

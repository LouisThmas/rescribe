import { completeChat } from './http.js';

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  providerName?: string | undefined;
}

export interface CompleteInput {
  system: string;
  user: string;
  temperature?: number | undefined;
  signal?: AbortSignal | undefined;
}

export interface LlmProvider {
  readonly name: string;
  complete(input: CompleteInput): Promise<string>;
}

export interface LlmDeps {
  fetch?: typeof globalThis.fetch;
}

/** Chat completion against any OpenAI-compatible endpoint. */
export function createLlmProvider(config: LlmConfig, deps: LlmDeps = {}): LlmProvider {
  const doFetch = deps.fetch ?? globalThis.fetch;

  return {
    name: config.baseUrl,

    complete(input: CompleteInput): Promise<string> {
      return completeChat(
        {
          baseUrl: config.baseUrl,
          apiKey: config.apiKey,
          model: config.model,
          ...(config.providerName ? { providerName: config.providerName } : {}),
        },
        {
          system: input.system,
          user: input.user,
          ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
          ...(input.signal ? { signal: input.signal } : {}),
        },
        doFetch,
      );
    },
  };
}

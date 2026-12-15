export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface ChatMessage {
  role: 'system' | 'user';
  content: string | ChatContentPart[];
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  temperature: number;
  stream: boolean;
  max_tokens?: number | undefined;
}

export interface ChatRequestInput {
  model: string;
  system: string;
  user: string;
  temperature?: number | undefined;
}

/**
 * Builds an OpenAI-compatible chat completion body. Both OpenRouter and LM
 * Studio speak this dialect, so one builder serves both.
 */
export function buildChatRequest(input: ChatRequestInput): ChatRequest {
  const messages: ChatMessage[] = [];
  if (input.system.trim() !== '') {
    messages.push({ role: 'system', content: input.system });
  }
  messages.push({ role: 'user', content: input.user });

  return {
    model: input.model,
    messages,
    temperature: input.temperature ?? 0.2,
    stream: false,
  };
}

export interface VisionChatRequestInput extends ChatRequestInput {
  /** Base64 data URL of the frame to describe. */
  imageDataUrl: string;
  /**
   * Output token cap. Thinking models spend most of the budget on reasoning
   * before writing the answer, so this must be generous.
   */
  maxTokens?: number | undefined;
}

/** Chat body carrying one image, in the OpenAI vision content-parts dialect. */
export function buildVisionChatRequest(input: VisionChatRequestInput): ChatRequest {
  const messages: ChatMessage[] = [];
  if (input.system.trim() !== '') {
    messages.push({ role: 'system', content: input.system });
  }
  messages.push({
    role: 'user',
    content: [
      { type: 'text', text: input.user },
      { type: 'image_url', image_url: { url: input.imageDataUrl } },
    ],
  });

  return {
    model: input.model,
    messages,
    temperature: input.temperature ?? 0.2,
    stream: false,
    ...(input.maxTokens !== undefined ? { max_tokens: input.maxTokens } : {}),
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Pulls the assistant text out of a chat completion response. */
export function extractChatContent(raw: unknown): string {
  if (!isRecord(raw)) {
    throw new Error('Invalid chat response: expected an object');
  }
  const error = raw['error'];
  if (isRecord(error)) {
    const message = typeof error['message'] === 'string' ? error['message'] : 'unknown error';
    throw new Error(`Provider error: ${message}`);
  }
  const choices = raw['choices'];
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new Error('Invalid chat response: no choices returned');
  }
  const first = choices[0];
  if (!isRecord(first) || !isRecord(first['message'])) {
    throw new Error('Invalid chat response: choice has no message');
  }
  const content = first['message']['content'];
  if (typeof content !== 'string') {
    const reasoning = first['message']['reasoning_content'];
    if (typeof reasoning === 'string' && reasoning.trim() !== '') {
      throw new Error(
        'The model returned only reasoning and no answer. Raise vision.maxTokens, or use a non-thinking VLM.',
      );
    }
    throw new Error('Invalid chat response: message has no content');
  }
  return content;
}

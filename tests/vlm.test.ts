import { describe, expect, it } from 'vitest';
import { createVlmProvider, stripThinkTags } from '../src/vlm/index.js';

describe('stripThinkTags', () => {
  it('removes a thinking block and keeps the answer', () => {
    expect(stripThinkTags('<think>hmm let me look</think>The dashboard shows 3 alerts')).toBe(
      'The dashboard shows 3 alerts',
    );
  });

  it('removes a block with attributes', () => {
    expect(stripThinkTags('<think type="reasoning">x</think>Answer')).toBe('Answer');
  });

  it('leaves plain text untouched', () => {
    expect(stripThinkTags('plain description')).toBe('plain description');
  });
});

describe('createVlmProvider', () => {
  it('sends the frame as a data URL, caps tokens, and strips thinking', async () => {
    let body: any;
    const fetch = async (_url: string, init: any) => {
      body = JSON.parse(init.body);
      return new Response(
        JSON.stringify({ choices: [{ message: { content: '<think>r</think>Dashboard with 3 alerts' } }] }),
        { status: 200 },
      );
    };
    const vlm = createVlmProvider(
      { baseUrl: 'http://localhost:8000/v1', apiKey: '', model: 'vlm', providerName: 'omlx' },
      { fetch },
    );

    const out = await vlm.describeFrame({
      system: 's',
      user: 'u',
      imageDataUrl: 'data:image/png;base64,AAA',
    });

    expect(out).toBe('Dashboard with 3 alerts');
    expect(body.messages[1].content[1]).toEqual({
      type: 'image_url',
      image_url: { url: 'data:image/png;base64,AAA' },
    });
    expect(body.max_tokens).toBe(4096);
  });

  it('honours a configured token cap', async () => {
    let body: any;
    const fetch = async (_url: string, init: any) => {
      body = JSON.parse(init.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
        status: 200,
      });
    };
    const vlm = createVlmProvider(
      { baseUrl: 'http://x/v1', apiKey: '', model: 'vlm', maxTokens: 512 },
      { fetch },
    );
    await vlm.describeFrame({ system: 's', user: 'u', imageDataUrl: 'd' });
    expect(body.max_tokens).toBe(512);
  });

  it('explains a reasoning-only reply from a thinking model', async () => {
    const fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: null, reasoning_content: 'thinking...' } }],
        }),
        { status: 200 },
      );
    const vlm = createVlmProvider({ baseUrl: 'http://x/v1', apiKey: '', model: 'vlm' }, { fetch });
    await expect(
      vlm.describeFrame({ system: 's', user: 'u', imageDataUrl: 'd' }),
    ).rejects.toThrow(/vision.maxTokens/);
  });

  it('names the endpoint and model on an HTTP error', async () => {
    const fetch = async () => new Response('model not found', { status: 500 });
    const vlm = createVlmProvider(
      { baseUrl: 'http://localhost:8000/v1', apiKey: '', model: 'vlm', providerName: 'omlx' },
      { fetch },
    );

    await expect(
      vlm.describeFrame({ system: 's', user: 'u', imageDataUrl: 'd' }),
    ).rejects.toThrow(/omlx returned HTTP 500 for model "vlm"/);
  });

  it('hints at omlx and setup vlm on a refused connection', async () => {
    const cause = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:8000'), {
      code: 'ECONNREFUSED',
    });
    const fetch = async () => {
      throw new TypeError('fetch failed', { cause });
    };
    const vlm = createVlmProvider(
      { baseUrl: 'http://localhost:8000/v1', apiKey: '', model: 'vlm', providerName: 'omlx' },
      { fetch },
    );

    await expect(
      vlm.describeFrame({ system: 's', user: 'u', imageDataUrl: 'd' }),
    ).rejects.toThrow(/setup vlm/);
  });
});

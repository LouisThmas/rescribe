import { defaultRunner, type Runner } from '../bootstrap/install.js';

export interface OcrDeps {
  run?: Runner | undefined;
}

/** Runs tesseract on one image and returns the recognised text. */
export async function ocrImage(path: string, deps: OcrDeps = {}): Promise<string> {
  const run = deps.run ?? defaultRunner;
  const result = await run(['tesseract', path, 'stdout']);
  if (result.code !== 0) {
    const detail = result.stderr.trim().split('\n').slice(-3).join('\n');
    throw new Error(`tesseract failed: ${detail}`);
  }
  return result.stdout.trim();
}

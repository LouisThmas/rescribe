import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { Runner } from '../bootstrap/install.js';
import type { VlmProvider } from '../vlm/index.js';
import { extractFrames } from './ffmpeg.js';
import { ocrImage } from './ocr.js';
import { FRAME_SYSTEM_PROMPT, buildFrameUserPrompt } from './prompt.js';
import type { ScreenSource } from './types.js';

const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

function toDataUrl(path: string): string {
  const mime = IMAGE_MIME[extname(path).toLowerCase()] ?? 'image/png';
  return `data:${mime};base64,${readFileSync(path).toString('base64')}`;
}

/** Collapses a multi-line model reply to a single transcript line. */
function singleLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export interface ScreenSourceOptions {
  video: string;
  outputDir: string;
  stem: string;
  vlm: VlmProvider;
  ocrEnabled: boolean;
  run?: Runner | undefined;
  onWarn?: ((message: string) => void) | undefined;
  onProgress?: ((done: number, total: number) => void) | undefined;
}

/** Builds the real screen source: ffmpeg frames, tesseract OCR, VLM descriptions. */
export function createScreenSource(options: ScreenSourceOptions): ScreenSource {
  const framesDir = join(options.outputDir, `${options.stem}.frames`);
  const outputPath = join(options.outputDir, `${options.stem}.screen.json`);
  const videoDeps = options.run ? { run: options.run } : {};

  return {
    outputPath,
    ...(options.onWarn ? { onWarn: options.onWarn } : {}),
    ...(options.onProgress ? { onProgress: options.onProgress } : {}),

    frames: () => extractFrames({ video: options.video, framesDir }, videoDeps),

    ocr(frame): Promise<string> {
      return options.ocrEnabled ? ocrImage(frame.path, videoDeps) : Promise.resolve('');
    },

    async describe(frame, ocr): Promise<string> {
      const description = await options.vlm.describeFrame({
        system: FRAME_SYSTEM_PROMPT,
        user: buildFrameUserPrompt(ocr),
        imageDataUrl: toDataUrl(frame.path),
      });
      return singleLine(description);
    },
  };
}

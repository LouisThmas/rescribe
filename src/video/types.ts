export type { ScreenEvent } from '../core/screen.js';

/** One extracted frame on disk, aligned to a time in the recording. */
export interface ScreenFrame {
  time: number;
  path: string;
}

/**
 * Everything the pipeline needs to turn a video into screen events. The real
 * implementation shells out to ffmpeg, tesseract and the VLM; tests inject a
 * fake so the pipeline can be checked without those tools.
 */
export interface ScreenSource {
  /** Where the collected events are written as JSON. */
  outputPath: string;
  frames(): Promise<ScreenFrame[]>;
  ocr(frame: ScreenFrame): Promise<string>;
  describe(frame: ScreenFrame, ocr: string): Promise<string>;
  onWarn?: ((message: string) => void) | undefined;
  onProgress?: ((done: number, total: number) => void) | undefined;
}

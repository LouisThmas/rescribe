/** A screen frame description aligned to a point in time in the recording. */
export interface ScreenEvent {
  /** Offset into the recording, in seconds. */
  time: number;
  /** Frame file name, for going back to the raw image. */
  frame: string;
  /** Text detected by OCR, or an empty string when OCR was not run. */
  ocr: string;
  /** VLM description of the frame. */
  description: string;
}

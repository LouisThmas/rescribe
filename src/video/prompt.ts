export const FRAME_SYSTEM_PROMPT = [
  'You describe a single frame from a screen recording of a customer interview.',
  'You see the interviewee screen, not their words.',
  'Be concrete and factual. Never invent text or numbers that are not visible.',
].join(' ');

const FRAME_TASK = [
  'Describe this screen frame. Extract:',
  '(1) what system or tool this appears to be;',
  '(2) every metric, label, and number visible;',
  '(3) any alerts, error codes, or warnings;',
  '(4) what workflow or task the user seems to be doing;',
  '(5) anything that looks manual, clunky, or fragmented (spreadsheets, multiple tabs, copy-paste).',
  'Answer in 1-4 plain sentences. Do not include reasoning or tags.',
].join(' ');

/** User prompt for one frame, folding in OCR text when it is available. */
export function buildFrameUserPrompt(ocr: string): string {
  const text = ocr.trim();
  return text === '' ? FRAME_TASK : `${FRAME_TASK}\n\nOCR text detected in the frame:\n${text}`;
}

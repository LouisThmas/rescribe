import { mkdirSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { defaultRunner, type Runner } from '../bootstrap/install.js';
import type { ScreenFrame } from './types.js';

const VIDEO_EXTENSIONS = new Set(['.mov', '.mp4', '.m4v', '.mkv', '.webm', '.avi']);

/** Scene-change score above which a frame is kept. Higher means fewer frames. */
export const SCENE_THRESHOLD = 0.1;

/** True when the path has a video extension. */
export function isVideoFile(path: string): boolean {
  return VIDEO_EXTENSIONS.has(extname(path).toLowerCase());
}

export interface FrameArgsInput {
  video: string;
  framesDir: string;
  threshold?: number | undefined;
}

/**
 * Keeps frame 0 and every frame whose scene score passes the threshold. The
 * expression is quoted so the filtergraph parser keeps the inner commas.
 */
export function buildFrameArgs(input: FrameArgsInput): string[] {
  const threshold = input.threshold ?? SCENE_THRESHOLD;
  const filter = `select='eq(n,0)+gt(scene,${threshold})',showinfo`;
  return [
    'ffmpeg',
    '-y',
    '-i',
    input.video,
    '-vf',
    filter,
    '-fps_mode',
    'vfr',
    join(input.framesDir, '%04d.png'),
  ];
}

/** Extracts a mono 16 kHz wav, which is what the ASR tool expects. */
export function buildAudioArgs(input: { video: string; out: string }): string[] {
  return [
    'ffmpeg',
    '-y',
    '-i',
    input.video,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-c:a',
    'pcm_s16le',
    input.out,
  ];
}

const PTS_TIME = /pts_time:([0-9]*\.?[0-9]+)/g;

/** Reads the `pts_time` values that ffmpeg's `showinfo` filter logs, in order. */
export function parseShowinfo(stderr: string): number[] {
  const times: number[] = [];
  for (const match of stderr.matchAll(PTS_TIME)) {
    const value = match[1];
    if (value !== undefined) times.push(Number.parseFloat(value));
  }
  return times;
}

export interface VideoDeps {
  run?: Runner | undefined;
  list?: ((dir: string) => string[]) | undefined;
}

const defaultList = (dir: string): string[] => readdirSync(dir);

function lastLines(stderr: string): string {
  return stderr.trim().split('\n').slice(-3).join('\n');
}

/** Writes a mono 16 kHz wav of the video's audio track. */
export async function extractAudio(
  input: { video: string; out: string },
  deps: VideoDeps = {},
): Promise<void> {
  const run = deps.run ?? defaultRunner;
  const result = await run(buildAudioArgs(input));
  if (result.code !== 0) {
    throw new Error(`ffmpeg audio extraction failed: ${lastLines(result.stderr)}`);
  }
}

/** Extracts scene-change frames and pairs each with its timestamp. */
export async function extractFrames(
  input: { video: string; framesDir: string; threshold?: number | undefined },
  deps: VideoDeps = {},
): Promise<ScreenFrame[]> {
  const run = deps.run ?? defaultRunner;
  const list = deps.list ?? defaultList;
  mkdirSync(input.framesDir, { recursive: true });

  const result = await run(buildFrameArgs(input));
  if (result.code !== 0) {
    throw new Error(`ffmpeg frame extraction failed: ${lastLines(result.stderr)}`);
  }

  const times = parseShowinfo(result.stderr);
  return list(input.framesDir)
    .filter((name) => name.endsWith('.png'))
    .sort()
    .map((name, index) => ({ time: times[index] ?? 0, path: join(input.framesDir, name) }));
}

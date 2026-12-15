import { describe, expect, it } from 'vitest';
import { buildAudioArgs, buildFrameArgs, isVideoFile, parseShowinfo } from '../src/video/ffmpeg.js';

describe('isVideoFile', () => {
  it('detects video extensions', () => {
    expect(isVideoFile('interview.mov')).toBe(true);
    expect(isVideoFile('interview.MP4')).toBe(true);
    expect(isVideoFile('a/b/interview.webm')).toBe(true);
  });

  it('rejects audio and unknown extensions', () => {
    expect(isVideoFile('interview.m4a')).toBe(false);
    expect(isVideoFile('interview.wav')).toBe(false);
    expect(isVideoFile('interview.txt')).toBe(false);
  });
});

describe('buildFrameArgs', () => {
  it('runs ffmpeg with scene detection and keeps the first frame', () => {
    const args = buildFrameArgs({ video: 'v.mov', framesDir: '/tmp/f', threshold: 0.1 });
    expect(args[0]).toBe('ffmpeg');
    const vf = args[args.indexOf('-vf') + 1]!;
    expect(vf).toContain('showinfo');
    expect(vf).toContain('gt(scene,0.1)');
    expect(vf).toContain('eq(n,0)');
    expect(args.join(' ')).toContain('/tmp/f/%04d.png');
  });
});

describe('buildAudioArgs', () => {
  it('extracts mono 16 kHz wav', () => {
    const args = buildAudioArgs({ video: 'v.mov', out: '/tmp/v.wav' });
    expect(args[0]).toBe('ffmpeg');
    expect(args.join(' ')).toContain('-vn');
    expect(args[args.indexOf('-ar') + 1]).toBe('16000');
    expect(args[args.indexOf('-ac') + 1]).toBe('1');
    expect(args.at(-1)).toBe('/tmp/v.wav');
  });
});

describe('parseShowinfo', () => {
  it('reads pts_time values in order', () => {
    const stderr = [
      '[Parsed_showinfo_1 @ 0x1] n:0 pts:0 pts_time:0 duration:1',
      '[Parsed_showinfo_1 @ 0x1] n:1 pts:55 pts_time:5.5 duration:1',
    ].join('\n');
    expect(parseShowinfo(stderr)).toEqual([0, 5.5]);
  });

  it('returns an empty list for empty stderr', () => {
    expect(parseShowinfo('')).toEqual([]);
  });
});

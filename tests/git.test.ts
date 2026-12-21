import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { inspectGitRepo, syncGitChanges } from '../src/core/git.js';

const execFileAsync = promisify(execFile);

interface TestEnv {
  base: string;
  remote: string;
  cloneA: string;
  cloneB: string;
}

let env: TestEnv;

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd });
  return stdout;
}

async function setup(): Promise<TestEnv> {
  const base = mkdtempSync(join(tmpdir(), 'rescribe-git-'));
  const remote = join(base, 'remote.git');
  mkdirSync(remote);
  await git(base, 'init', '--bare', '-b', 'main', remote);

  const cloneA = join(base, 'cloneA');
  await git(base, 'clone', '-q', remote, cloneA);
  await git(cloneA, 'config', 'user.email', 'a@example.com');
  await git(cloneA, 'config', 'user.name', 'A');
  mkdirSync(join(cloneA, 'Interviews', 'Javad'), { recursive: true });
  writeFileSync(join(cloneA, 'Interviews', 'Javad', 'previous.txt'), 'old\n');
  await git(cloneA, 'add', '-A');
  await git(cloneA, 'commit', '-qm', 'init');
  await git(cloneA, 'push', '-q', '-u', 'origin', 'main');

  const cloneB = join(base, 'cloneB');
  await git(base, 'clone', '-q', remote, cloneB);
  await git(cloneB, 'config', 'user.email', 'b@example.com');
  await git(cloneB, 'config', 'user.name', 'B');

  return { base, remote, cloneA, cloneB };
}

function write(file: string, content: string): void {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, content, 'utf8');
}

beforeEach(async () => {
  env = await setup();
});

afterEach(() => {
  rmSync(env.base, { recursive: true, force: true });
});

describe('inspectGitRepo', () => {
  it('detects a repository from a nested subfolder and reports branch, remote, and files', async () => {
    write(join(env.cloneA, 'Interviews', 'Javad', 'notes.md'), 'new\n');

    const info = await inspectGitRepo(join(env.cloneA, 'Interviews', 'Javad'));

    expect(info).not.toBeNull();
    expect(info!.branch).toBe('main');
    expect(info!.remote).toBe('origin');
    expect(info!.targetDir).toBe(join(env.cloneA, 'Interviews', 'Javad'));
    expect(info!.repoRoot).toBe(realpathSync(env.cloneA));
    expect(info!.files).toContain('Interviews/Javad/notes.md');
    expect(info!.files).not.toContain('Interviews/Javad/previous.txt');
  });

  it('lists only non-ignored files in that subfolder and excludes sibling folders', async () => {
    write(join(env.cloneA, 'Interviews', 'Javad', '.gitignore'), '*.log\n');
    write(join(env.cloneA, 'Interviews', 'Javad', 'ignore.log'), 'ignored\n');
    write(join(env.cloneA, 'Interviews', 'Javad', 'notes.md'), 'kept\n');
    write(join(env.cloneA, 'Interviews', 'Other', 'notes.md'), 'sibling\n');

    const info = await inspectGitRepo(join(env.cloneA, 'Interviews', 'Javad'));

    expect(info).not.toBeNull();
    expect(info!.files).toContain('Interviews/Javad/notes.md');
    expect(info!.files).not.toContain('Interviews/Javad/ignore.log');
    expect(info!.files.some((f) => f.startsWith('Interviews/Other/'))).toBe(false);
  });

  it('handles spaces and accented characters in filenames', async () => {
    write(join(env.cloneA, 'Interviews', 'Javad', 'with space.md'), 'space\n');
    write(join(env.cloneA, 'Interviews', 'Javad', 'café-interview.txt'), 'accent\n');

    const info = await inspectGitRepo(join(env.cloneA, 'Interviews', 'Javad'));

    expect(info).not.toBeNull();
    expect(info!.files).toContain('Interviews/Javad/with space.md');
    expect(info!.files).toContain('Interviews/Javad/café-interview.txt');
  });

  it('returns null outside a git repository', async () => {
    const plain = mkdtempSync(join(tmpdir(), 'rescribe-nogit-'));
    try {
      const info = await inspectGitRepo(plain);
      expect(info).toBeNull();
    } finally {
      rmSync(plain, { recursive: true, force: true });
    }
  });

  it('returns null on a detached HEAD', async () => {
    await git(env.cloneA, 'checkout', '-q', '--detach');
    const info = await inspectGitRepo(join(env.cloneA, 'Interviews', 'Javad'));
    expect(info).toBeNull();
  });

  it('returns null when no remote is configured', async () => {
    const local = mkdtempSync(join(tmpdir(), 'rescribe-noremote-'));
    try {
      await git(local, 'init', '-q', '-b', 'main');
      await git(local, 'config', 'user.email', 'l@example.com');
      await git(local, 'config', 'user.name', 'L');
      write(join(local, 'Interviews', 'Javad', 'notes.md'), 'new\n');
      await git(local, 'add', '-A');
      await git(local, 'commit', '-qm', 'init');

      const info = await inspectGitRepo(join(local, 'Interviews', 'Javad'));
      expect(info).toBeNull();
    } finally {
      rmSync(local, { recursive: true, force: true });
    }
  });
});

describe('syncGitChanges', () => {
  it('stages and commits only the target subfolder with the automatic message', async () => {
    write(join(env.cloneA, 'Interviews', 'Javad', 'notes.md'), 'javad\n');
    write(join(env.cloneA, 'Interviews', 'Other', 'notes.md'), 'other\n');

    const info = await inspectGitRepo(join(env.cloneA, 'Interviews', 'Javad'));
    expect(info).not.toBeNull();
    await syncGitChanges(info!);

    const message = await git(env.cloneA, 'log', '-1', '--format=%s');
    expect(message.trim()).toBe('Add interview: Javad');

    const committed = await git(env.cloneA, 'show', '--name-only', '--format=', 'HEAD');
    expect(committed).toContain('Interviews/Javad/notes.md');
    expect(committed).not.toContain('Interviews/Other/notes.md');

    const status = await git(env.cloneA, 'status', '--porcelain=v1', '-uall');
    expect(status).toContain('Interviews/Other/notes.md');
  });

  it('leaves sibling folder changes uncommitted after syncing', async () => {
    write(join(env.cloneA, 'Interviews', 'Javad', 'notes.md'), 'javad\n');
    write(join(env.cloneA, 'Interviews', 'Other', 'notes.md'), 'other\n');

    const info = await inspectGitRepo(join(env.cloneA, 'Interviews', 'Javad'));
    await syncGitChanges(info!);

    const status = await git(env.cloneA, 'status', '--porcelain=v1', '-uall');
    expect(status).toContain('?? Interviews/Other/notes.md');

    const head = await git(env.cloneA, 'log', '-1', '--format=%s');
    expect(head.trim()).toBe('Add interview: Javad');
  });

  it('fetches, rebases on a new remote commit from another clone, and pushes', async () => {
    write(join(env.cloneB, 'Interviews', 'Other', 'remote-note.md'), 'remote\n');
    await git(env.cloneB, 'add', '-A');
    await git(env.cloneB, 'commit', '-qm', 'remote change');
    await git(env.cloneB, 'push', '-q', 'origin', 'main');

    write(join(env.cloneA, 'Interviews', 'Javad', 'notes.md'), 'local\n');
    const info = await inspectGitRepo(join(env.cloneA, 'Interviews', 'Javad'));
    await syncGitChanges(info!);

    const log = await git(env.cloneA, 'log', '--format=%s');
    const lines = log.trim().split('\n');
    expect(lines[0]).toBe('Add interview: Javad');
    expect(lines[1]).toBe('remote change');

    const remoteHead = await git(env.remote, 'rev-parse', 'refs/heads/main');
    const localHead = await git(env.cloneA, 'rev-parse', 'HEAD');
    expect(remoteHead.trim()).toBe(localHead.trim());
  });

  it('skips the pull when the remote branch does not exist yet', async () => {
    const base = mkdtempSync(join(tmpdir(), 'rescribe-firstrun-'));
    try {
      const remote = join(base, 'remote.git');
      mkdirSync(remote);
      await git(base, 'init', '--bare', '-b', 'main', remote);

      const local = join(base, 'local');
      await git(base, 'init', '-q', '-b', 'main', local);
      await git(local, 'config', 'user.email', 'l@example.com');
      await git(local, 'config', 'user.name', 'L');
      await git(local, 'remote', 'add', 'origin', remote);
      write(join(local, 'Interviews', 'Javad', 'notes.md'), 'first\n');

      const info = await inspectGitRepo(join(local, 'Interviews', 'Javad'));
      expect(info).not.toBeNull();
      expect(info!.hasUpstream).toBe(false);
      await syncGitChanges(info!);

      const remoteHead = await git(remote, 'rev-parse', 'refs/heads/main');
      const localHead = await git(local, 'rev-parse', 'HEAD');
      expect(remoteHead.trim()).toBe(localHead.trim());

      const message = await git(local, 'log', '-1', '--format=%s');
      expect(message.trim()).toBe('Add interview: Javad');
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('aborts a failed rebase and throws a descriptive error on conflict', async () => {
    write(join(env.cloneB, 'Interviews', 'Javad', 'previous.txt'), 'remote\n');
    await git(env.cloneB, 'add', '-A');
    await git(env.cloneB, 'commit', '-qm', 'remote change');
    await git(env.cloneB, 'push', '-q', 'origin', 'main');

    write(join(env.cloneA, 'Interviews', 'Javad', 'previous.txt'), 'local\n');
    const info = await inspectGitRepo(join(env.cloneA, 'Interviews', 'Javad'));
    expect(info).not.toBeNull();

    await expect(syncGitChanges(info!)).rejects.toThrow();

    expect(existsSync(join(env.cloneA, '.git', 'rebase-merge'))).toBe(false);
    const head = await git(env.cloneA, 'log', '-1', '--format=%s');
    expect(head.trim()).toBe('Add interview: Javad');
    const content = readFileSync(join(env.cloneA, 'Interviews', 'Javad', 'previous.txt'), 'utf8');
    expect(content).toBe('local\n');
  });

  it('does not commit when the remote is unreachable', async () => {
    write(join(env.cloneA, 'Interviews', 'Javad', 'notes.md'), 'local\n');
    await git(env.cloneA, 'remote', 'set-url', 'origin', '/nonexistent/repo.git');

    const info = await inspectGitRepo(join(env.cloneA, 'Interviews', 'Javad'));
    expect(info).not.toBeNull();

    await expect(syncGitChanges(info!)).rejects.toThrow(/fetch|repository|remote/i);

    const head = await git(env.cloneA, 'log', '-1', '--format=%s');
    expect(head.trim()).toBe('init');
    const status = await git(env.cloneA, 'status', '--porcelain=v1', '-uall');
    expect(status).toContain('?? Interviews/Javad/notes.md');
  });
});
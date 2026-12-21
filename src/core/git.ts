import { execFile } from 'node:child_process';
import { basename, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface GitRepoInfo {
  repoRoot: string;
  targetDir: string;
  branch: string;
  remote: string;
  hasUpstream: boolean;
  files: string[];
}

function stderrText(error: unknown): string {
  const stderr = (error as { stderr?: unknown }).stderr;
  if (typeof stderr === 'string' && stderr.trim() !== '') return stderr.trim();
  return error instanceof Error ? error.message : String(error);
}

/** Runs a git command and returns its stdout, throwing a readable error on failure. */
async function git(cwd: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync('git', args, { cwd });
    return stdout;
  } catch (error) {
    throw new Error(`git ${args.join(' ')} failed: ${stderrText(error)}`);
  }
}

/** Runs a git command, returning null when it fails (unset key, not a repo, etc.). */
async function gitOptional(cwd: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('git', args, { cwd });
    return stdout;
  } catch {
    return null;
  }
}

/** Parses NUL-separated `git status --porcelain -z` output into a list of changed paths.
 * Each record is "XY<space>path"; rename and copy records carry a second, bare
 * source-path field, which is skipped. */
function parseStatusZ(output: string): string[] {
  const files: string[] = [];
  let skipNext = false;
  for (const field of output.split('\0')) {
    if (!field) continue;
    if (skipNext) {
      skipNext = false;
      continue;
    }
    files.push(field.slice(3));
    const indexStatus = field[0]!;
    if (indexStatus === 'R' || indexStatus === 'C') skipNext = true;
  }
  return files;
}

async function resolveRemote(repoRoot: string, branch: string): Promise<string | null> {
  const configured = await gitOptional(repoRoot, ['config', '--get', `branch.${branch}.remote`]);
  if (configured !== null && configured.trim() !== '') return configured.trim();
  const remotes = await gitOptional(repoRoot, ['remote']);
  const names = (remotes ?? '').split('\n').map((name) => name.trim());
  return names.includes('origin') ? 'origin' : null;
}

async function remoteBranchExists(repoRoot: string, remote: string, branch: string): Promise<boolean> {
  const out = await gitOptional(repoRoot, ['rev-parse', '--verify', `refs/remotes/${remote}/${branch}`]);
  return out !== null;
}

/** Reads the git state of a folder, or null when it is not a pushable git folder. */
export async function inspectGitRepo(targetDir: string): Promise<GitRepoInfo | null> {
  const dir = resolve(targetDir);
  const toplevel = await gitOptional(dir, ['rev-parse', '--show-toplevel']);
  if (toplevel === null) return null;
  const repoRoot = toplevel.trim();

  const branch = (await gitOptional(dir, ['branch', '--show-current']))?.trim() ?? '';
  if (branch === '') return null;

  const remote = await resolveRemote(repoRoot, branch);
  if (remote === null) return null;

  const merge = await gitOptional(repoRoot, ['config', '--get', `branch.${branch}.merge`]);
  const files = await changedFiles(repoRoot, dir);
  return {
    repoRoot,
    targetDir: dir,
    branch,
    remote,
    hasUpstream: merge !== null && merge.trim() !== '',
    files,
  };
}

async function changedFiles(repoRoot: string, targetDir: string): Promise<string[]> {
  const out = await gitOptional(repoRoot, ['status', '--porcelain=v1', '-uall', '-z', '--', targetDir]);
  return parseStatusZ(out ?? '');
}

/**
 * Stages, commits, fetches, rebases, and pushes the changes in a folder. Only the
 * target folder is staged and committed, so sibling folders stay untouched.
 */
export async function syncGitChanges(info: GitRepoInfo): Promise<void> {
  const message = `Add interview: ${basename(info.targetDir)}`;
  await git(info.repoRoot, ['fetch', info.remote]);
  await git(info.repoRoot, ['add', '-A', '--', info.targetDir]);
  await git(info.repoRoot, ['commit', '-m', message, '--', info.targetDir]);
  if (await remoteBranchExists(info.repoRoot, info.remote, info.branch)) {
    try {
      await git(info.repoRoot, ['pull', '--rebase', '--autostash', info.remote, info.branch]);
    } catch (error) {
      await gitOptional(info.repoRoot, ['rebase', '--abort']);
      throw error;
    }
  }
  const pushArgs = info.hasUpstream
    ? ['push', info.remote, info.branch]
    : ['push', '-u', info.remote, info.branch];
  await git(info.repoRoot, pushArgs);
}
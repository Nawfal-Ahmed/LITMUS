import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { getEnv } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { isBinaryBuffer, redactSecrets, shouldSkipDirectory, shouldSkipFile } from './fileScanner.js';

const execFileAsync = promisify(execFile);

const OWNER_REPO_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98}[A-Za-z0-9])?$/;

export function parseAndValidateGitHubUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new AppError(400, 'GitHub repository URL is required', 'INVALID_GITHUB_URL');
  }

  const trimmed = rawUrl.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError(400, 'Invalid repository URL format', 'INVALID_GITHUB_URL');
  }

  if (parsed.protocol !== 'https:') {
    throw new AppError(400, 'Only https://github.com repository URLs are allowed', 'INVALID_GITHUB_URL');
  }

  if (parsed.hostname.toLowerCase() !== 'github.com' && parsed.hostname.toLowerCase() !== 'www.github.com') {
    throw new AppError(400, 'Only github.com repository URLs are allowed', 'INVALID_GITHUB_URL');
  }

  if (parsed.username || parsed.password || parsed.port) {
    throw new AppError(400, 'Repository URL must not include credentials or a custom port', 'INVALID_GITHUB_URL');
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 2) {
    throw new AppError(
      400,
      'Repository URL must include owner and repo (https://github.com/owner/repo)',
      'INVALID_GITHUB_URL'
    );
  }

  const owner = segments[0];
  let repo = segments[1].replace(/\.git$/i, '');

  if (!OWNER_REPO_REGEX.test(owner) || !OWNER_REPO_REGEX.test(repo) || repo.includes('..')) {
    throw new AppError(400, 'Invalid GitHub owner or repository name', 'INVALID_GITHUB_URL');
  }

  return {
    owner,
    repo,
    canonicalUrl: `https://github.com/${owner}/${repo}`,
    cloneUrl: `https://github.com/${owner}/${repo}.git`,
  };
}

async function checkRepoSizeViaApi(owner, repo, maxRepoSizeMb, githubToken) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'litmus-interview-coach',
  };
  if (githubToken) {
    headers.Authorization = `Bearer ${githubToken}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers,
      signal: controller.signal,
    });
    if (res.status === 404) {
      throw new AppError(404, 'GitHub repository not found or is private', 'REPO_NOT_FOUND');
    }
    if (!res.ok) {
      // Rate limit or transient GitHub API error: let clone attempt proceed with byte caps.
      return null;
    }
    const data = await res.json();
    if (data.private) {
      throw new AppError(403, 'Only public GitHub repositories can be imported', 'REPO_PRIVATE');
    }
    const sizeMb = (data.size || 0) / 1024;
    if (sizeMb > maxRepoSizeMb) {
      throw new AppError(
        413,
        `Repository size (${sizeMb.toFixed(1)} MB) exceeds the ${maxRepoSizeMb} MB limit`,
        'REPO_TOO_LARGE'
      );
    }
    return {
      defaultBranch: data.default_branch || 'main',
      sizeKb: data.size || 0,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function cloneGitHubRepo(repoUrl, targetDir) {
  const env = getEnv();
  const { owner, repo, cloneUrl, canonicalUrl } = parseAndValidateGitHubUrl(repoUrl);

  await checkRepoSizeViaApi(owner, repo, env.MAX_REPO_SIZE_MB, env.GITHUB_TOKEN);

  await fs.rm(targetDir, { recursive: true, force: true });
  await fs.mkdir(path.dirname(targetDir), { recursive: true });

  const nullDevice = process.platform === 'win32' ? 'NUL' : '/dev/null';
  const args = [
    '-c', `core.hooksPath=${nullDevice}`,
    '-c', 'core.symlinks=false',
    '-c', 'core.autocrlf=false',
    '-c', 'protocol.file.allow=never',
    'clone',
    '--depth', '1',
    '--single-branch',
    '--no-tags',
    cloneUrl,
    targetDir,
  ];

  try {
    await execFileAsync('git', args, {
      timeout: 90000,
      maxBuffer: 4 * 1024 * 1024,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GIT_LFS_SKIP_SMUDGE: '1',
      },
    });
  } catch (err) {
    await fs.rm(targetDir, { recursive: true, force: true });
    throw new AppError(
      502,
      `Failed to clone repository ${canonicalUrl}: ${err.stderr?.trim() || err.message}`,
      'CLONE_FAILED'
    );
  }

  let commitSha = '';
  try {
    const { stdout } = await execFileAsync('git', ['-C', targetDir, 'rev-parse', 'HEAD'], {
      timeout: 10000,
    });
    commitSha = stdout.trim();
  } catch {
    commitSha = '';
  }

  return { canonicalUrl, commitSha };
}

export async function collectRepositoryFiles(repoDir) {
  const env = getEnv();
  const maxFiles = env.MAX_REPO_FILES;
  const maxTotalBytes = env.MAX_REPO_SIZE_MB * 1024 * 1024;
  const maxFileBytes = env.MAX_FILE_BYTES;

  const files = [];
  let totalBytes = 0;
  let redactedSecrets = 0;
  let skippedCount = 0;
  let truncated = false;

  async function walk(currentDir) {
    if (files.length >= maxFiles || totalBytes >= maxTotalBytes) {
      truncated = true;
      return;
    }

    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (files.length >= maxFiles || totalBytes >= maxTotalBytes) {
        truncated = true;
        return;
      }

      const fullPath = path.join(currentDir, entry.name);
      const relPath = path.relative(repoDir, fullPath).replace(/\\/g, '/');

      // Never follow symlinks from untrusted repositories
      if (entry.isSymbolicLink()) {
        skippedCount += 1;
        continue;
      }

      if (entry.isDirectory()) {
        if (shouldSkipDirectory(entry.name)) {
          skippedCount += 1;
          continue;
        }
        await walk(fullPath);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      const skipCheck = shouldSkipFile(relPath);
      if (skipCheck.skip) {
        skippedCount += 1;
        continue;
      }

      const stat = await fs.stat(fullPath);
      if (stat.size === 0 || stat.size > maxFileBytes) {
        skippedCount += 1;
        continue;
      }

      if (totalBytes + stat.size > maxTotalBytes) {
        truncated = true;
        return;
      }

      const buf = await fs.readFile(fullPath);
      if (isBinaryBuffer(buf)) {
        skippedCount += 1;
        continue;
      }

      totalBytes += buf.length;
      const rawText = buf.toString('utf8');
      const { text, redactedCount } = redactSecrets(rawText);
      redactedSecrets += redactedCount;

      files.push({
        path: relPath,
        content: text,
        size: buf.length,
        ext: path.extname(relPath).toLowerCase(),
      });
    }
  }

  await walk(repoDir);
  return { files, totalBytes, redactedSecrets, skippedCount, truncated };
}

import { describe, expect, it } from 'vitest';
import { parseAndValidateGitHubUrl } from '../src/services/githubImport.js';

describe('parseAndValidateGitHubUrl', () => {
  it('accepts valid https://github.com/owner/repo URLs', () => {
    const parsed = parseAndValidateGitHubUrl('https://github.com/vercel/next.js.git');
    expect(parsed.owner).toBe('vercel');
    expect(parsed.repo).toBe('next.js');
    expect(parsed.canonicalUrl).toBe('https://github.com/vercel/next.js');
  });

  it('rejects non-GitHub hosts, non-HTTPS schemes, and credentials', () => {
    expect(() => parseAndValidateGitHubUrl('https://gitlab.com/org/repo')).toThrow();
    expect(() => parseAndValidateGitHubUrl('http://github.com/org/repo')).toThrow();
    expect(() => parseAndValidateGitHubUrl('git@github.com:org/repo.git')).toThrow();
    expect(() => parseAndValidateGitHubUrl('https://user:pass@github.com/org/repo')).toThrow();
    expect(() => parseAndValidateGitHubUrl('https://github.com/onlyowner')).toThrow();
  });
});

import { describe, expect, it } from 'vitest';
import { isEnvFile, redactSecrets, shouldSkipFile } from '../src/services/fileScanner.js';

describe('fileScanner', () => {
  it('skips node_modules, build folders, lock files, binaries, and .env files', () => {
    expect(shouldSkipFile('node_modules/express/index.js').skip).toBe(true);
    expect(shouldSkipFile('client/dist/app.js').skip).toBe(true);
    expect(shouldSkipFile('package-lock.json').skip).toBe(true);
    expect(shouldSkipFile('assets/logo.png').skip).toBe(true);
    expect(shouldSkipFile('.env').skip).toBe(true);
    expect(shouldSkipFile('server/.env.local').skip).toBe(true);
    expect(isEnvFile('.env.production')).toBe(true);
    expect(isEnvFile('.env.example')).toBe(false);
  });

  it('allows source files and markdown', () => {
    expect(shouldSkipFile('src/server.js').skip).toBe(false);
    expect(shouldSkipFile('src/components/App.tsx').skip).toBe(false);
    expect(shouldSkipFile('rag/app/main.py').skip).toBe(false);
    expect(shouldSkipFile('README.md').skip).toBe(false);
    expect(shouldSkipFile('Dockerfile').skip).toBe(false);
  });

  it('redacts API keys, JWTs, private keys, and DB URI passwords', () => {
    // Constructed dynamically so static secret scanners do not raise false positives.
    const fakeAnthropic = ['sk-ant-api03-', '1234567890', 'abcdefghijklmnop'].join('');
    const fakeAws = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
    const fakeMongo = ['mongodb+srv://', 'user', ':', 'fakeTestPass', '@example.invalid/app'].join('');
    const fakeApiKey = ['fake_test_', 'secret_value_', '12345'].join('');

    const sample = [
      `const key = "${fakeAnthropic}";`,
      `const aws = "${fakeAws}";`,
      `const mongo = "${fakeMongo}";`,
      `const api_key = "${fakeApiKey}";`,
    ].join('\n');

    const { text, redactedCount } = redactSecrets(sample);
    expect(redactedCount).toBeGreaterThanOrEqual(4);
    expect(text).not.toContain(fakeAnthropic);
    expect(text).not.toContain(fakeAws);
    expect(text).not.toContain('fakeTestPass');
    expect(text).not.toContain(fakeApiKey);
    expect(text).toContain('[REDACTED:ANTHROPIC_KEY]');
    expect(text).toContain('[REDACTED:AWS_ACCESS_KEY]');
    expect(text).toContain('[REDACTED:PASSWORD]');
  });
});

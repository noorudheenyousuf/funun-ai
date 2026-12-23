import test from 'node:test';
import assert from 'node:assert/strict';
import { envKey, getGeminiApiKey, isBetaScope, runWithBetaKey } from '../keys.ts';

const set = (env) => {
  for (const k of ['GEMINI_API_KEY', 'GEMINI_ADMIN_API_KEY', 'GEMINI_BETA_API_KEY']) delete process.env[k];
  Object.assign(process.env, env);
};

test('a beta question sees only the beta key, also after waiting and as admin', async () => {
  set({ GEMINI_API_KEY: 'readers', GEMINI_ADMIN_API_KEY: 'admin', GEMINI_BETA_API_KEY: 'beta' });
  await runWithBetaKey(async () => {
    await new Promise((r) => setTimeout(r, 1));
    assert.equal(getGeminiApiKey(), 'beta');
    assert.equal(getGeminiApiKey(true), 'beta');
  });
  assert.equal(isBetaScope(), false);
});

test('without a beta key a beta question gets no key at all', () => {
  set({ GEMINI_API_KEY: 'readers', GEMINI_ADMIN_API_KEY: 'admin' });
  assert.equal(runWithBetaKey(() => getGeminiApiKey(true)), '');
});

test('beta and other questions at the same time keep their own keys', async () => {
  set({ GEMINI_API_KEY: 'readers', GEMINI_BETA_API_KEY: 'beta' });
  const later = async () => {
    await new Promise((r) => setTimeout(r, 2));
    return getGeminiApiKey();
  };
  assert.deepEqual(await Promise.all([later(), runWithBetaKey(later), later()]), ['readers', 'beta', 'readers']);
});

test('admins use their own key, then the readers\' key; template text is no key', () => {
  set({ GEMINI_API_KEY: '"readers"', GEMINI_ADMIN_API_KEY: 'admin' });
  assert.equal(getGeminiApiKey(true), 'admin');
  assert.equal(getGeminiApiKey(), 'readers');
  set({ GEMINI_API_KEY: 'readers', GEMINI_ADMIN_API_KEY: 'your-admin-key' });
  assert.equal(getGeminiApiKey(true), 'readers');
  assert.equal(envKey('GEMINI_ADMIN_API_KEY'), '');
});

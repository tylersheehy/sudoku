import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { compare, observe } from './check.mjs';

const client = 'test-client';
async function sample(fields = {}, token = randomUUID()) {
  let removed = false;
  const identity = {
    async getAuthToken(options) {
      assert.deepEqual(options, { interactive: true, scopes: ['openid'] });
      return { token };
    },
    async removeCachedAuthToken(input) {
      assert.equal(input.token, token);
      removed = true;
    },
  };
  const result = await observe(identity, client, async (url, options) => {
    assert.equal(url, 'https://oauth2.googleapis.com/tokeninfo');
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    return Response.json({ aud: client, sub: 'sample', scope: 'openid', expires_in: '3600', ...fields });
  });
  assert.ok(removed);
  return result;
}

test('requires different tokens, the same subject and expected audience', async () => {
  const first = await sample();
  assert.match(compare(first, await sample()), /^Passed/);
  assert.match(compare(first, first), /^Inconclusive/);
  assert.match(compare(first, await sample({ sub: 'other' })), /differed/);
  for (const fields of [{ aud: 'other' }, { azp: 'other' }, { sub: '' }, { expires_in: 0 }, { scope: 'openid email' }]) {
    assert.ok((await sample(fields)).error);
  }
});

test('also clears the cached token on a network error', async () => {
  let removed = false;
  await assert.rejects(observe({
    async getAuthToken() { return { token: randomUUID() }; },
    async removeCachedAuthToken() { removed = true; },
  }, client, async () => { throw new Error('offline'); }), /offline/);
  assert.ok(removed);
});

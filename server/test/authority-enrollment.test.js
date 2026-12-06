import test from 'node:test';
import assert from 'node:assert/strict';
import { hasValidAuthorityEnrollmentSecret } from '../src/authority-enrollment.js';

const secret = 'a-secure-enrollment-secret-with-more-than-32-bytes';

test('accepts a matching authority enrollment secret', () => {
  assert.equal(hasValidAuthorityEnrollmentSecret(secret, secret), true);
});

test('rejects missing, short, and incorrect authority enrollment secrets', () => {
  assert.equal(hasValidAuthorityEnrollmentSecret(undefined, secret), false);
  assert.equal(hasValidAuthorityEnrollmentSecret(secret, 'too-short'), false);
  assert.equal(hasValidAuthorityEnrollmentSecret(`${secret}!`, secret), false);
});

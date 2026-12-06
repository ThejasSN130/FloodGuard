import test from 'node:test';
import assert from 'node:assert/strict';
import { User } from '../src/models.js';

test('rejected privileged accounts can be saved with a rejected verification status', () => {
  const user = new User({
    name: 'Test Responder',
    email: 'responder@example.test',
    password: 'hashed-password',
    role: 'responder',
    accountStatus: 'Rejected',
    verificationStatus: 'Rejected'
  });
  assert.equal(user.validateSync(), undefined);
});

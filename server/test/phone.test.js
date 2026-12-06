import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeIndianPhone } from '../src/phone.js';

test('normalizes valid Indian mobile numbers for MSG91', () => {
  assert.equal(normalizeIndianPhone('98765 43210'), '919876543210');
  assert.equal(normalizeIndianPhone('+91 98765-43210'), '919876543210');
});

test('rejects invalid Indian mobile numbers', () => {
  assert.equal(normalizeIndianPhone('1234567890'), '');
  assert.equal(normalizeIndianPhone('987654321'), '');
  assert.equal(normalizeIndianPhone('09876543210'), '');
});

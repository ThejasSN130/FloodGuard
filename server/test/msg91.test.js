import test from 'node:test';
import assert from 'node:assert/strict';
import { sendPhoneOtp, verifyPhoneOtp } from '../src/services.js';

test('OTP delivery fails explicitly when MSG91 is not configured', async () => {
  const previousKey = process.env.MSG91_AUTH_KEY;
  const previousTemplate = process.env.MSG91_OTP_TEMPLATE_ID;
  delete process.env.MSG91_AUTH_KEY;
  delete process.env.MSG91_OTP_TEMPLATE_ID;
  try {
    await assert.rejects(sendPhoneOtp('919876543210'), error => error.status === 503);
  } finally {
    if (previousKey === undefined) delete process.env.MSG91_AUTH_KEY;
    else process.env.MSG91_AUTH_KEY = previousKey;
    if (previousTemplate === undefined) delete process.env.MSG91_OTP_TEMPLATE_ID;
    else process.env.MSG91_OTP_TEMPLATE_ID = previousTemplate;
  }
});

test('sends and verifies OTP through MSG91 using server-side credentials', async t => {
  const previousKey = process.env.MSG91_AUTH_KEY;
  const previousTemplate = process.env.MSG91_OTP_TEMPLATE_ID;
  const previousFetch = globalThis.fetch;
  process.env.MSG91_AUTH_KEY = 'test-auth-key';
  process.env.MSG91_OTP_TEMPLATE_ID = 'test-template-id';
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), options });
    return new Response(JSON.stringify({ type: 'success' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.MSG91_AUTH_KEY;
    else process.env.MSG91_AUTH_KEY = previousKey;
    if (previousTemplate === undefined) delete process.env.MSG91_OTP_TEMPLATE_ID;
    else process.env.MSG91_OTP_TEMPLATE_ID = previousTemplate;
  });

  assert.equal(await sendPhoneOtp('919876543210'), true);
  assert.equal(await verifyPhoneOtp('919876543210', '123456'), true);
  assert.equal(requests.length, 2);
  assert.equal(new URL(requests[0].url).pathname, '/api/v5/otp');
  assert.equal(requests[0].options.headers.authkey, 'test-auth-key');
  assert.equal(JSON.parse(requests[0].options.body).template_id, 'test-template-id');
  assert.equal(new URL(requests[1].url).searchParams.get('mobile'), '919876543210');
  assert.equal(new URL(requests[1].url).searchParams.get('otp'), '123456');
});

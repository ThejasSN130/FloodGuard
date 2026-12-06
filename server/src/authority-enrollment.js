import crypto from 'node:crypto';

export function hasValidAuthorityEnrollmentSecret(supplied, configured) {
  if (typeof supplied !== 'string' || typeof configured !== 'string') return false;
  const suppliedBuffer = Buffer.from(supplied, 'utf8');
  const configuredBuffer = Buffer.from(configured, 'utf8');
  if (configuredBuffer.length < 32 || suppliedBuffer.length !== configuredBuffer.length) return false;
  return crypto.timingSafeEqual(suppliedBuffer, configuredBuffer);
}

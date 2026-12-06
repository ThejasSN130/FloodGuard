import test from 'node:test';
import assert from 'node:assert/strict';
import { IncidentReport, FloodZone, User, WeatherTelemetry, WhatsAppAlertLog } from '../src/models.js';
import { normalizeRole } from '../src/middleware/rbac.js';
import { assessRouteCandidates } from '../src/services/routeSafety.js';
import { verifyWhatsAppSignature } from '../src/routes/whatsapp.js';
import { createHmac } from 'node:crypto';

const floodPolygon = {
  type: 'Polygon',
  coordinates: [[
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
    [-1, -1]
  ]]
};

test('flood intelligence models validate GeoJSON and telemetry fields', () => {
  const zone = new FloodZone({
    regionName: 'Test basin',
    severity: 'watch',
    geometry: floodPolygon
  });
  assert.equal(zone.validateSync(), undefined);

  const telemetry = new WeatherTelemetry({
    locationId: 'test-basin',
    locationName: 'Test basin',
    location: { type: 'Point', coordinates: [0, 0] },
    forecastDate: new Date('2026-01-01T00:00:00.000Z')
  });
  assert.equal(telemetry.validateSync(), undefined);

  const incident = new IncidentReport({
    reporter: '507f1f77bcf86cd799439011',
    description: 'Water entering the street',
    location: { type: 'Point', coordinates: [0, 0] }
  });
  assert.equal(incident.validateSync(), undefined);
});

test('legacy citizen accounts use the user-only evacuation role alias', () => {
  assert.equal(normalizeRole('citizen'), 'user');
  assert.equal(normalizeRole('authority'), 'authority');
  assert.equal(normalizeRole('responder'), 'responder');
});

test('route candidates intersecting flood polygons are marked blocked', () => {
  const result = assessRouteCandidates([
    { geometry: { type: 'LineString', coordinates: [[-2, 0], [2, 0]] } },
    { geometry: { type: 'LineString', coordinates: [[2, 2], [3, 3]] } }
  ], [{ _id: 'zone-1', geometry: floodPolygon }]);

  assert.deepEqual(result.map(candidate => candidate.blocked), [true, false]);
  assert.deepEqual(result[0].blockedBy, ['zone-1']);
});

test('WhatsApp webhook signatures require the exact signed raw body', () => {
  const secret = 'test-meta-app-secret';
  const body = Buffer.from('{"object":"whatsapp_business_account"}');
  const signature = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

  assert.equal(verifyWhatsAppSignature(body, signature, secret), true);
  assert.equal(verifyWhatsAppSignature(Buffer.from('{}'), signature, secret), false);
  assert.equal(verifyWhatsAppSignature(body, signature, ''), false);
});

test('WhatsApp alert logs accept one-time welcome events', () => {
  const log = new WhatsAppAlertLog({
    eventKey: 'welcome:test-user',
    eventType: 'welcome',
    user: '507f1f77bcf86cd799439011',
    status: 'processing'
  });
  assert.equal(log.validateSync(), undefined);
});

test('user location additions preserve the existing citizen schema', () => {
  const user = new User({
    name: 'Test Resident',
    email: 'resident@example.test',
    password: 'hashed-password',
    role: 'citizen',
    registeredLocation: {
      name: 'Test district',
      coordinates: [77.2, 28.6],
      location: { type: 'Point', coordinates: [77.2, 28.6] }
    }
  });
  assert.equal(user.validateSync(), undefined);
});

import express from 'express';
import { booleanValid } from '@turf/turf';
import { FloodZone, WeatherTelemetry } from '../models.js';
import { allowRoles, authenticate } from '../middleware/rbac.js';

const router = express.Router();

router.get('/zones', authenticate, async (req, res, next) => {
  try {
    const hasLatitude = req.query.latitude !== undefined;
    const hasLongitude = req.query.longitude !== undefined;
    if (hasLatitude !== hasLongitude) return res.status(400).json({ error: 'Provide both latitude and longitude' });

    if (!hasLatitude) {
      const zones = await FloodZone.find({ isActive: true }).sort({ updatedAt: -1 }).limit(500);
      return res.json({ zones });
    }

    if (String(req.query.latitude).trim() === '' || String(req.query.longitude).trim() === '') {
      return res.status(400).json({ error: 'Latitude and longitude are required' });
    }
    const latitude = Number(req.query.latitude);
    const longitude = Number(req.query.longitude);
    const radiusKm = req.query.radiusKm === undefined ? 50 : Number(req.query.radiusKm);
    if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
      return res.status(400).json({ error: 'Latitude or longitude is out of range' });
    }
    if (!Number.isFinite(radiusKm) || radiusKm < 1 || radiusKm > 250) {
      return res.status(400).json({ error: 'radiusKm must be between 1 and 250' });
    }
    const zones = await FloodZone.aggregate([
      {
        $geoNear: {
          near: { type: 'Point', coordinates: [longitude, latitude] },
          distanceField: 'distanceMeters',
          maxDistance: radiusKm * 1000,
          spherical: true,
          key: 'geometry',
          query: { isActive: true }
        }
      },
      { $limit: 250 }
    ]);
    return res.json({ zones });
  } catch (error) {
    return next(error);
  }
});

router.get('/telemetry', authenticate, async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.locationId !== undefined) {
      if (typeof req.query.locationId !== 'string' || req.query.locationId.length > 120) {
        return res.status(400).json({ error: 'Invalid locationId' });
      }
      filter.locationId = req.query.locationId;
    }
    const telemetry = await WeatherTelemetry.find(filter).sort({ forecastDate: 1, locationId: 1 }).limit(500);
    return res.json({ telemetry });
  } catch (error) {
    return next(error);
  }
});

router.post('/zones', authenticate, allowRoles('authority'), async (req, res, next) => {
  try {
    const { regionName, district, state, severity, waterLevelMeters, riverDischargeM3s, rainfallMm, predictedFloodDate, geometry } = req.body || {};
    if (typeof regionName !== 'string' || regionName.trim().length < 2 || regionName.length > 120) {
      return res.status(400).json({ error: 'regionName must be 2–120 characters' });
    }
    if (!['safe', 'watch', 'critical'].includes(severity)) {
      return res.status(400).json({ error: 'severity must be safe, watch, or critical' });
    }
    if (!geometry || geometry.type !== 'Polygon' || !Array.isArray(geometry.coordinates)) {
      return res.status(400).json({ error: 'geometry must be a valid GeoJSON Polygon' });
    }
    try {
      if (geometry.coordinates.flat(2).length > 10000) {
        return res.status(400).json({ error: 'geometry exceeds the maximum coordinate count' });
      }
      if (!booleanValid({ type: 'Feature', properties: {}, geometry })) {
        return res.status(400).json({ error: 'geometry must be a valid GeoJSON Polygon' });
      }
    } catch {
      return res.status(400).json({ error: 'geometry must be a valid GeoJSON Polygon' });
    }
    for (const [field, value] of [['waterLevelMeters', waterLevelMeters], ['riverDischargeM3s', riverDischargeM3s], ['rainfallMm', rainfallMm]]) {
      if (value !== undefined && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
        return res.status(400).json({ error: `${field} must be a non-negative number` });
      }
    }
    if (predictedFloodDate !== undefined && predictedFloodDate !== null &&
        (typeof predictedFloodDate !== 'string' || !Number.isFinite(new Date(predictedFloodDate).getTime()))) {
      return res.status(400).json({ error: 'predictedFloodDate must be a valid date string' });
    }
    const zone = await FloodZone.create({
      regionName: regionName.trim(),
      district: typeof district === 'string' ? district.trim().slice(0, 80) : '',
      state: typeof state === 'string' ? state.trim().slice(0, 80) : '',
      severity,
      waterLevelMeters: waterLevelMeters === undefined ? undefined : Number(waterLevelMeters),
      riverDischargeM3s: riverDischargeM3s === undefined ? undefined : Number(riverDischargeM3s),
      rainfallMm: rainfallMm === undefined ? undefined : Number(rainfallMm),
      predictedFloodDate: predictedFloodDate ? new Date(predictedFloodDate) : null,
      geometry,
      sourceApi: 'authority',
      isDemo: false,
      updatedAt: new Date()
    });
    return res.status(201).json({ zone });
  } catch (error) {
    return next(error);
  }
});

export default router;

import express from 'express';
import rateLimit from 'express-rate-limit';
import { EvacuationRoute, FloodZone } from '../models.js';
import { allowRoles, authenticate } from '../middleware/rbac.js';
import { assessRouteCandidates } from '../services/routeSafety.js';

const router = express.Router();
const routeLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: 'Too many route requests. Please try again in a minute.' })
});

function coordinatesFrom(input) {
  if (input?.latitude === undefined || input?.latitude === null || String(input.latitude).trim() === '' ||
      input?.longitude === undefined || input?.longitude === null || String(input.longitude).trim() === '') return null;
  const latitude = Number(input?.latitude);
  const longitude = Number(input?.longitude);
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    return null;
  }
  return { type: 'Point', coordinates: [longitude, latitude] };
}

function getDirections(route) {
  return (route.legs || []).flatMap(leg => (leg.steps || []).map(step => ({
    instruction: [step.maneuver?.type, step.maneuver?.modifier, step.name].filter(Boolean).join(' '),
    distanceMeters: step.distance,
    durationSeconds: step.duration
  }))).slice(0, 100);
}

router.post('/route', authenticate, allowRoles('user'), routeLimit, async (req, res, next) => {
  try {
    const origin = coordinatesFrom(req.body?.origin);
    const destination = coordinatesFrom(req.body?.destination);
    if (!origin || !destination) {
      return res.status(400).json({ error: 'Provide valid origin and destination latitude/longitude coordinates' });
    }

    const includeDemo = process.env.NODE_ENV !== 'production' && req.query.includeDemo === 'true';
    const floodZones = await FloodZone.find({
      isActive: true,
      ...(includeDemo ? {} : { isDemo: { $ne: true } }),
      severity: { $in: ['watch', 'critical'] }
    }).select('_id regionName severity geometry');

    const routeUrl = new URL(
      `/route/v1/driving/${origin.coordinates[0]},${origin.coordinates[1]};${destination.coordinates[0]},${destination.coordinates[1]}`,
      'https://router.project-osrm.org'
    );
    routeUrl.search = new URLSearchParams({
      alternatives: '3',
      overview: 'full',
      geometries: 'geojson',
      steps: 'true',
      continue_straight: 'false'
    }).toString();
    let result;
    try {
      const response = await fetch(routeUrl, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(`Routing service returned status ${response.status}`);
      result = await response.json();
    } catch (error) {
      if (error.name === 'TimeoutError' || error.name === 'AbortError') {
        return res.status(504).json({ error: 'The routing service timed out. Please try again.' });
      }
      console.error('Evacuation routing provider request failed:', error.message);
      return res.status(502).json({ error: 'The routing service is temporarily unavailable' });
    }
    if (result.code !== 'Ok' || !Array.isArray(result.routes)) {
      return res.status(502).json({ error: 'The routing service could not calculate a route' });
    }

    const candidates = assessRouteCandidates(
      result.routes.slice(0, 3).filter(route => route.geometry?.type === 'LineString' && route.geometry.coordinates.length >= 2),
      floodZones
    );
    const persistedCandidates = candidates.map(({ route, blockedBy, blocked }) => ({
      geometry: route.geometry,
      distanceMeters: route.distance,
      durationSeconds: route.duration,
      blocked,
      blockedBy
    }));
    const safeCandidate = candidates.find(candidate => !candidate.blocked);
    const status = safeCandidate ? 'safe-route-found' : candidates.length ? 'all-routes-blocked' : 'no-route';
    await EvacuationRoute.create({
      user: req.user._id,
      origin: { type: 'Point', coordinates: origin.coordinates },
      destination: { type: 'Point', coordinates: destination.coordinates },
      status,
      candidates: persistedCandidates
    });

    return res.json({
      status,
      simulationData: includeDemo,
      safeRoute: safeCandidate ? {
        geometry: safeCandidate.route.geometry,
        distanceMeters: safeCandidate.route.distance,
        durationSeconds: safeCandidate.route.duration,
        directions: getDirections(safeCandidate.route)
      } : null,
      blockedRoutes: candidates.filter(candidate => candidate.blocked).map(({ route, blockedBy }) => ({
        geometry: route.geometry,
        distanceMeters: route.distance,
        durationSeconds: route.duration,
        blockedBy: floodZones.filter(zone => blockedBy.some(id => String(id) === String(zone._id))).map(zone => ({
          id: zone.id,
          regionName: zone.regionName,
          severity: zone.severity
        }))
      })),
      message: includeDemo
        ? 'Simulation data is included for development testing only. Do not use this route for real-world travel.'
        : safeCandidate
        ? 'A route that avoids the flood-zone data currently available has been found. Check local authority updates before travel.'
        : candidates.length
          ? 'All routes returned by the routing service intersect mapped flood zones. Do not travel through floodwater.'
          : 'No route was returned. Follow instructions from local emergency authorities.'
    });
  } catch (error) {
    return next(error);
  }
});

export default router;

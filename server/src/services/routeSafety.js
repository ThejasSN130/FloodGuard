import { booleanIntersects, lineString } from '@turf/turf';

export function assessRouteCandidates(routes, floodZones) {
  return routes.map(route => {
    const line = lineString(route.geometry.coordinates);
    const blockedBy = floodZones
      .filter(zone => booleanIntersects(line, { type: 'Feature', properties: {}, geometry: zone.geometry }))
      .map(zone => zone._id);
    return { route, blockedBy, blocked: blockedBy.length > 0 };
  });
}

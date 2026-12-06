import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleMarker, GeoJSON, MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import { AlertTriangle, ArrowRight, Clock3, LocateFixed, MapPin, Navigation, Search, ShieldAlert } from 'lucide-react';
import { api } from '../../api.js';
import { LivePulseBadge } from '../motion/MotionPrimitives.jsx';
import './UnifiedFloodMap.css';

const INDIA_CENTER = [20.5937, 78.9629];
const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search';

function coordinatesToLatLng(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length !== 2) return null;
  const [longitude, latitude] = coordinates.map(Number);
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null;
  return [latitude, longitude];
}

function userCoordinates(user) {
  const registered = user?.registeredLocation;
  return coordinatesToLatLng(registered?.location?.coordinates)
    || coordinatesToLatLng(registered?.coordinates)
    || coordinatesToLatLng(user?.currentLocation?.coordinates);
}

function zoneColor(severity) {
  if (severity === 'critical') return '#ef4444';
  if (severity === 'watch') return '#f59e0b';
  return '#10b981';
}

function zoneStyle(feature) {
  const { severity, isDemo } = feature.properties;
  const color = isDemo ? '#a5b4fc' : zoneColor(severity);
  return {
    color,
    weight: isDemo ? 2 : 2.5,
    opacity: isDemo ? 0.78 : 0.95,
    dashArray: isDemo ? '7 6' : null,
    fillColor: color,
    fillOpacity: isDemo ? 0.07 : 0.16
  };
}

function createSosIcon() {
  return L.divIcon({
    className: 'hydro-marker-shell',
    html: '<span class="hydro-map-marker sos-marker">SOS</span>',
    iconSize: [42, 42],
    iconAnchor: [21, 21]
  });
}

function FlyToLocation({ target }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo(target, 10, { animate: true, duration: 1.1 });
  }, [map, target]);
  return null;
}

function MapResize() {
  const map = useMap();
  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 120);
    return () => window.clearTimeout(timer);
  }, [map]);
  return null;
}

function FitRoute({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points.length > 1) map.fitBounds(points, { padding: [44, 44], maxZoom: 12, animate: true });
  }, [map, points]);
  return null;
}

function zoneFeature(zone) {
  if (!zone.geometry || zone.geometry.type !== 'Polygon' || !Array.isArray(zone.geometry.coordinates)) return null;
  return {
    type: 'Feature',
    properties: {
      regionName: zone.regionName || 'Flood zone',
      district: zone.district || '',
      state: zone.state || '',
      severity: zone.severity,
      waterLevelMeters: zone.waterLevelMeters,
      rainfallMm: zone.rainfallMm,
      riverDischargeM3s: zone.riverDischargeM3s,
      predictedFloodDate: zone.predictedFloodDate,
      updatedAt: zone.updatedAt,
      isDemo: Boolean(zone.isDemo)
    },
    geometry: zone.geometry
  };
}

function zonePopup(feature, layer) {
  const data = feature.properties;
  const popup = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = data.isDemo ? `SIMULATION ONLY · ${data.regionName}` : data.regionName;
  const details = document.createElement('p');
  details.textContent = [
    `Severity: ${data.severity || 'not reported'}`,
    Number.isFinite(data.waterLevelMeters) ? `Water level: ${data.waterLevelMeters} m` : '',
    Number.isFinite(data.rainfallMm) ? `Rainfall: ${data.rainfallMm} mm` : '',
    Number.isFinite(data.riverDischargeM3s) ? `River discharge: ${data.riverDischargeM3s} m³/s` : '',
    data.predictedFloodDate ? `Forecast: ${new Date(data.predictedFloodDate).toLocaleDateString()}` : '',
    data.updatedAt ? `Updated: ${new Date(data.updatedAt).toLocaleString()}` : ''
  ].filter(Boolean).join(' · ');
  popup.append(title, details);
  layer.bindPopup(popup);
}

function formatDistance(meters) {
  return Number.isFinite(meters) ? `${(meters / 1000).toFixed(1)} km` : '—';
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes >= 60 ? `${Math.floor(minutes / 60)} hr ${minutes % 60} min` : `${minutes} min`;
}

export default function UnifiedFloodMap({
  user,
  reports = [],
  assistanceRequests = [],
  shelters = []
}) {
  const registeredCoordinates = useMemo(() => userCoordinates(user), [user?.id]);
  const isCitizen = user?.role === 'citizen';
  const [zones, setZones] = useState([]);
  const [zoneError, setZoneError] = useState('');
  const [zoneLoading, setZoneLoading] = useState(false);
  const [zoneCenter, setZoneCenter] = useState(registeredCoordinates);
  const [flyTarget, setFlyTarget] = useState(null);
  const [locationQuery, setLocationQuery] = useState('');
  const [destinationQuery, setDestinationQuery] = useState('');
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [origin, setOrigin] = useState(registeredCoordinates);
  const [destination, setDestination] = useState(null);
  const [routeResult, setRouteResult] = useState(null);
  const [routeError, setRouteError] = useState('');
  const [routeBusy, setRouteBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [zoneRefresh, setZoneRefresh] = useState(0);
  const lastGeocodeAt = useRef(0);
  const geocodeController = useRef(null);
  const zoneController = useRef(null);

  const loadZones = useCallback(async (coordinates) => {
    zoneController.current?.abort();
    const controller = new AbortController();
    zoneController.current = controller;
    setZoneLoading(true);
    setZoneError('');
    try {
      const query = coordinates
        ? `?${new URLSearchParams({
          latitude: String(coordinates[0]),
          longitude: String(coordinates[1]),
          radiusKm: '50'
        })}`
        : '';
      const result = await api(`/flood/zones${query}`, { signal: controller.signal });
      if (!controller.signal.aborted) setZones(Array.isArray(result.zones) ? result.zones : []);
    } catch (error) {
      if (error.name !== 'AbortError') setZoneError(error.message);
    } finally {
      if (zoneController.current === controller) setZoneLoading(false);
    }
  }, []);

  useEffect(() => {
    loadZones(zoneCenter);
    const timer = window.setInterval(() => loadZones(zoneCenter), 60_000);
    return () => {
      window.clearInterval(timer);
      zoneController.current?.abort();
    };
  }, [loadZones, zoneCenter, zoneRefresh]);

  useEffect(() => () => {
    geocodeController.current?.abort();
    zoneController.current?.abort();
  }, []);

  const refreshZoneArea = coordinates => {
    setZoneCenter(coordinates);
    setZoneRefresh(value => value + 1);
  };

  const searchPlace = useCallback(async (query) => {
    const text = query.trim();
    if (text.length < 3) throw new Error('Enter at least three characters to search for a place.');

    const wait = Math.max(0, 1100 - (Date.now() - lastGeocodeAt.current));
    if (wait) await new Promise(resolve => window.setTimeout(resolve, wait));
    geocodeController.current?.abort();
    const controller = new AbortController();
    geocodeController.current = controller;
    lastGeocodeAt.current = Date.now();

    const url = new URL(NOMINATIM_ENDPOINT);
    url.search = new URLSearchParams({ q: text, format: 'jsonv2', limit: '1' }).toString();
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'Accept-Language': navigator.language || 'en' }
    });
    if (!response.ok) throw new Error(`Location search is unavailable (HTTP ${response.status}).`);
    const results = await response.json();
    const first = Array.isArray(results) ? results[0] : null;
    const latitude = Number(first?.lat);
    const longitude = Number(first?.lon);
    if (!first || !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      throw new Error('No matching location was found. Try a more specific place name.');
    }
    return {
      name: first.display_name || text,
      coordinates: [latitude, longitude]
    };
  }, []);

  const submitLocationSearch = async (event) => {
    event.preventDefault();
    setSearchBusy(true);
    setSearchError('');
    try {
      const place = await searchPlace(locationQuery);
      setFlyTarget(place.coordinates);
      refreshZoneArea(place.coordinates);
      if (isCitizen && !origin) setOrigin(place.coordinates);
      setDestination(null);
      setRouteResult(null);
      setRouteError('');
    } catch (error) {
      if (error.name !== 'AbortError') setSearchError(error.message);
    } finally {
      setSearchBusy(false);
    }
  };

  const locateUser = () => {
    if (!navigator.geolocation) {
      setSearchError('Location access is unavailable in this browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const point = [coords.latitude, coords.longitude];
        setOrigin(point);
        setFlyTarget(point);
        refreshZoneArea(point);
        setDestination(null);
        setRouteResult(null);
        setRouteError('');
        setSearchError('');
        setLocating(false);
      },
      () => {
        setSearchError('Could not read your location. Check browser permission or search for a place.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 }
    );
  };

  const submitDestination = async (event) => {
    event.preventDefault();
    setRouteError('');
    setRouteResult(null);
    setDestination(null);
    if (!origin) {
      setRouteError('Set an origin with your registered coordinates or the current-location button first.');
      return;
    }
    setRouteBusy(true);
    try {
      const place = await searchPlace(destinationQuery);
      setDestination(place);
      setFlyTarget(place.coordinates);
      refreshZoneArea(place.coordinates);
      const result = await api('/evacuation/route', {
        method: 'POST',
        body: JSON.stringify({
          origin: { latitude: origin[0], longitude: origin[1] },
          destination: { latitude: place.coordinates[0], longitude: place.coordinates[1] }
        })
      });
      setRouteResult(result);
    } catch (error) {
      if (error.name !== 'AbortError') setRouteError(error.message);
    } finally {
      setRouteBusy(false);
    }
  };

  const activeZones = zones.filter(zone => zone.isActive !== false);
  const zoneFeatures = activeZones.map(zoneFeature).filter(Boolean);
  const visibleReports = reports.filter(report => !report.isDemo && report.location?.coordinates?.length === 2);
  const visibleShelters = shelters.filter(shelter => !shelter.isDemo && shelter.location?.coordinates?.length === 2);
  const responderRequests = isCitizen ? [] : assistanceRequests.filter(request =>
    !request.isDemo && !['Completed', 'Cancelled', 'Rejected'].includes(request.status) &&
    request.location?.coordinates?.length === 2
  );
  const safeCoordinates = routeResult?.safeRoute?.geometry?.coordinates
    ?.map(coordinatesToLatLng).filter(Boolean) || [];
  const routePoints = useMemo(() => {
    if (!routeResult) return [];
    const geometries = [
      routeResult.safeRoute?.geometry,
      ...(routeResult.blockedRoutes || []).map(route => route.geometry)
    ].filter(geometry => geometry?.type === 'LineString' && Array.isArray(geometry.coordinates));
    return geometries.flatMap(geometry => geometry.coordinates.map(coordinatesToLatLng).filter(Boolean));
  }, [routeResult]);

  return <section className="unified-map-shell" aria-label="Flood intelligence map">
    <div className="unified-map-toolbar">
      <form className="unified-map-search" onSubmit={submitLocationSearch}>
        <label htmlFor="flood-map-location"><Search size={17} /><span className="sr-only">Search city, district, or address</span></label>
        <input
          id="flood-map-location"
          value={locationQuery}
          onChange={event => setLocationQuery(event.target.value)}
          placeholder="Search any city, district, or address"
          maxLength={160}
        />
        <button className="button button-primary" disabled={searchBusy || locationQuery.trim().length < 3}>
          {searchBusy ? 'Searching…' : 'Find location'}
        </button>
      </form>
      <button className="button button-outline" type="button" onClick={locateUser} disabled={locating}>
        <LocateFixed size={16} />{locating ? 'Locating…' : 'My location'}
      </button>
    </div>
    {(searchError || zoneError) && <div className="map-inline-error" role="alert"><AlertTriangle size={15} />{searchError || zoneError}</div>}

    {isCitizen && <div className="evacuation-planner" aria-label="Citizen evacuation planner">
      <div className="evacuation-planner-heading">
        <span><Navigation size={18} /><strong>Evacuate to Safe Destination</strong></span>
        <small>Citizen route planning · mapped flood zones only</small>
      </div>
      <form className="evacuation-search" onSubmit={submitDestination}>
        <label htmlFor="safe-destination"><MapPin size={16} /><span className="sr-only">Desired safe destination</span></label>
        <input
          id="safe-destination"
          value={destinationQuery}
          onChange={event => setDestinationQuery(event.target.value)}
          placeholder="Enter a destination"
          maxLength={160}
          required
        />
        <button className="button button-primary" disabled={routeBusy || destinationQuery.trim().length < 3}>
          {routeBusy ? 'Checking routes…' : 'Find safer route'}<ArrowRight size={15} />
        </button>
      </form>
      <div className="route-origin-status">
        <span>{origin ? `Origin: ${origin[0].toFixed(4)}, ${origin[1].toFixed(4)}` : 'Origin not set'}</span>
        {!origin && <button className="text-button" type="button" onClick={locateUser}>Use my current location</button>}
      </div>
      {routeError && <div className="map-inline-error" role="alert"><AlertTriangle size={15} />{routeError}</div>}
      {destination && routeResult && <div className={`route-result ${routeResult.safeRoute ? 'route-result-safe' : 'route-result-caution'}`}>
        <div className="route-result-heading">
          <strong>{routeResult.safeRoute ? 'Route avoids mapped flood zones' : routeResult.status === 'all-routes-blocked' ? 'All available routes intersect mapped flood zones' : 'No route found'}</strong>
          <span>{destination.name}</span>
        </div>
        {routeResult.safeRoute && <div className="route-metrics">
          <span><Navigation size={15} />{formatDistance(routeResult.safeRoute.distanceMeters)}</span>
          <span><Clock3 size={15} />{formatDuration(routeResult.safeRoute.durationSeconds)}</span>
        </div>}
        {routeResult.safeRoute?.directions?.length > 0 && <ol className="route-directions">
          {routeResult.safeRoute.directions.map((direction, index) => <li key={`${direction.instruction}-${index}`}>
            <span>{index + 1}</span><div><strong>{direction.instruction || 'Continue along route'}</strong><small>{formatDistance(direction.distanceMeters)} · {formatDuration(direction.durationSeconds)}</small></div>
          </li>)}
        </ol>}
        {routeResult.blockedRoutes?.length > 0 && <details className="blocked-routes">
          <summary>{routeResult.blockedRoutes.length} blocked route{routeResult.blockedRoutes.length === 1 ? '' : 's'} identified</summary>
          {routeResult.blockedRoutes.map((route, index) => <p key={index}>
            {formatDistance(route.distanceMeters)} · {route.blockedBy.map(zone => zone.regionName).join(', ') || 'Mapped flood zone'}
          </p>)}
        </details>}
        <p className="route-caution"><ShieldAlert size={15} />{routeResult.message} FloodGuard cannot verify road closures or guarantee safety. Follow local emergency guidance.</p>
      </div>}
    </div>}

    <div className="unified-map-meta">
      <span><LivePulseBadge>{zoneLoading ? 'SYNCING' : 'FLOOD ZONES'}</LivePulseBadge>{activeZones.length} active zone{activeZones.length === 1 ? '' : 's'}</span>
      <span>{zoneFeatures.filter(feature => feature.properties.isDemo).length > 0 && <i className="map-demo-key" />}Dashed indigo boundaries are simulation-only.</span>
    </div>
    <div className="unified-map-frame">
      <MapContainer center={registeredCoordinates || INDIA_CENTER} zoom={registeredCoordinates ? 9 : 5} scrollWheelZoom={false} className="unified-leaflet-map">
        <MapResize />
        <FlyToLocation target={flyTarget} />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {activeZones.map((zone, index) => {
          const feature = zoneFeature(zone);
          if (!feature) return null;
          return <GeoJSON
            key={`${zone._id || index}-${zone.updatedAt || ''}`}
            data={feature}
            style={zoneStyle}
            onEachFeature={zonePopup}
          />;
        })}
        {visibleReports.map(report => {
          const point = coordinatesToLatLng(report.location.coordinates);
          if (!point) return null;
          const color = ['High', 'Severe'].includes(report.severity) ? '#ef4444'
            : report.severity === 'Moderate' ? '#f59e0b' : '#10b981';
          return <CircleMarker key={`report-${report._id}`} center={point} radius={7} pathOptions={{
            color, fillColor: color, fillOpacity: 0.82, weight: 2
          }}>
            <Popup><strong>{report.locationName || 'Community report'}</strong><br />{report.severity} · {report.status}<br />{report.description}</Popup>
          </CircleMarker>;
        })}
        {visibleShelters.map(shelter => {
          const point = coordinatesToLatLng(shelter.location.coordinates);
          if (!point) return null;
          return <CircleMarker key={`shelter-${shelter._id}`} center={point} radius={6} pathOptions={{
            color: '#22d3ee', fillColor: '#10b981', fillOpacity: 0.9, weight: 2
          }}>
            <Popup><strong>{shelter.name}</strong><br />{shelter.status} · {shelter.occupancy || 0}/{shelter.capacity} places</Popup>
          </CircleMarker>;
        })}
        {responderRequests.map(request => {
          const point = coordinatesToLatLng(request.location.coordinates);
          if (!point) return null;
          return <Marker key={`sos-${request._id}`} position={point} icon={createSosIcon()}>
            <Popup><strong>SOS · {request.locationName || 'Assistance request'}</strong><br />{request.priority} · {request.status}<br />{request.description}</Popup>
          </Marker>;
        })}
        {isCitizen && origin && <CircleMarker center={origin} radius={7} pathOptions={{
          color: '#22d3ee', fillColor: '#06b6d4', fillOpacity: 0.95, weight: 2
        }}><Popup>Route origin</Popup></CircleMarker>}
        {isCitizen && destination && <CircleMarker center={destination.coordinates} radius={7} pathOptions={{
          color: '#d1fae5', fillColor: '#10b981', fillOpacity: 0.95, weight: 2
        }}><Popup>{destination.name}</Popup></CircleMarker>}
        <FitRoute points={routePoints} />
        {safeCoordinates.length > 1 && <GeoJSON
          key={`safe-route-${destination?.name}`}
          data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: routeResult.safeRoute.geometry.coordinates } }}
          style={{ color: '#10b981', weight: 6, opacity: 0.95, className: 'safe-route-line' }}
        />}
        {(routeResult?.blockedRoutes || []).map((route, index) => route.geometry?.coordinates?.length > 1 && <GeoJSON
          key={`blocked-route-${index}-${destination?.name}`}
          data={{ type: 'Feature', properties: {}, geometry: route.geometry }}
          style={{ color: '#ef4444', weight: 4, opacity: 0.9, dashArray: '9 10', className: 'blocked-route-line' }}
        />)}
      </MapContainer>
      <div className="unified-map-legend" aria-label="Map legend">
        <strong>Map layers</strong>
        <span><i className="risk-key critical" />Critical flood zone</span>
        <span><i className="risk-key watch" />Watch zone</span>
        <span><i className="risk-key safe" />Safe / normal</span>
        <span><i className="risk-key sos" />Citizen assistance SOS</span>
        {isCitizen && <><span><i className="risk-key route-safe" />Route avoiding mapped zones</span><span><i className="risk-key route-blocked" />Blocked route</span></>}
        {isCitizen && <><span><i className="risk-key route-origin" />Route origin</span><span><i className="risk-key route-destination" />Destination</span></>}
      </div>
    </div>
    <p className="unified-map-caution"><ShieldAlert size={16} />Map data may be incomplete or delayed. Simulation-only polygons are illustrative, not verified boundaries. Do not enter floodwater; follow official local instructions.</p>
    <span className="map-geocoder-attribution">Place search by OpenStreetMap Nominatim.</span>
  </section>;
}

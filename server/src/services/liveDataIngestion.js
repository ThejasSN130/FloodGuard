import cron from 'node-cron';
import { WeatherTelemetry } from '../models.js';

const defaultLocations = [
  { name: 'Ganga - Varanasi', latitude: 25.3176, longitude: 83.0050 },
  { name: 'Brahmaputra - Guwahati', latitude: 26.1445, longitude: 91.7362 },
  { name: 'Yamuna - Delhi', latitude: 28.6139, longitude: 77.2090 },
  { name: 'Godavari - Rajahmundry', latitude: 17.0005, longitude: 81.8040 }
];

let syncInProgress = false;
let geocodeLastRequestedAt = 0;

function readMonitorLocations() {
  const configured = process.env.FLOODGUARD_MONITOR_LOCATIONS;
  if (!configured) return defaultLocations;
  const parsed = JSON.parse(configured);
  if (!Array.isArray(parsed) || parsed.length > 50) {
    throw new Error('FLOODGUARD_MONITOR_LOCATIONS must be a JSON array with at most 50 locations');
  }
  return parsed;
}

function slugify(value) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120);
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Request to ${new URL(url).hostname} failed with status ${response.status}`);
  return response.json();
}

async function resolveLocation(configured) {
  if (!configured || typeof configured.name !== 'string' || configured.name.trim().length < 2) {
    throw new Error('Each monitor location must have a name');
  }
  const latitude = Number(configured.latitude);
  const longitude = Number(configured.longitude);
  if (Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
    return { name: configured.name.trim().slice(0, 160), latitude, longitude };
  }
  if (typeof configured.query !== 'string' || !configured.query.trim()) {
    throw new Error(`Monitor location "${configured.name}" needs valid coordinates or a geocoding query`);
  }

  const wait = Math.max(0, 1000 - (Date.now() - geocodeLastRequestedAt));
  if (wait) await new Promise(resolve => setTimeout(resolve, wait));
  geocodeLastRequestedAt = Date.now();
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '1');
  url.searchParams.set('q', configured.query.trim().slice(0, 200));
  const result = await fetchJson(url, {
    headers: { 'User-Agent': process.env.NOMINATIM_USER_AGENT || 'FloodGuard/1.0' }
  });
  if (!result[0]) throw new Error(`Nominatim could not locate "${configured.query}"`);
  const resolvedLatitude = Number(result[0].lat);
  const resolvedLongitude = Number(result[0].lon);
  if (!Number.isFinite(resolvedLatitude) || !Number.isFinite(resolvedLongitude)) {
    throw new Error(`Nominatim returned invalid coordinates for "${configured.query}"`);
  }
  return { name: configured.name.trim().slice(0, 160), latitude: resolvedLatitude, longitude: resolvedLongitude };
}

async function ingestLocation(configured) {
  const location = await resolveLocation(configured);
  const weatherUrl = new URL('https://api.open-meteo.com/v1/forecast');
  weatherUrl.search = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    daily: 'precipitation_sum',
    forecast_days: '10',
    timezone: 'UTC'
  }).toString();
  const floodUrl = new URL('https://flood-api.open-meteo.com/v1/flood');
  floodUrl.search = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    daily: 'river_discharge,river_discharge_mean',
    forecast_days: '10',
    timezone: 'UTC'
  }).toString();

  const [weather, flood] = await Promise.all([fetchJson(weatherUrl), fetchJson(floodUrl)]);
  const dates = new Set([...(weather.daily?.time || []), ...(flood.daily?.time || [])]);
  const locationId = slugify(location.name);
  const point = { type: 'Point', coordinates: [location.longitude, location.latitude] };
  const operations = [...dates].map(date => {
    const weatherIndex = weather.daily?.time?.indexOf(date) ?? -1;
    const floodIndex = flood.daily?.time?.indexOf(date) ?? -1;
    const rainfall = weatherIndex >= 0 ? weather.daily.precipitation_sum?.[weatherIndex] : null;
    const discharge = floodIndex >= 0 ? flood.daily.river_discharge?.[floodIndex] : null;
    const dischargeMean = floodIndex >= 0 ? flood.daily.river_discharge_mean?.[floodIndex] : null;
    const values = {
      locationId,
      locationName: location.name,
      location: point,
      forecastDate: new Date(`${date}T00:00:00.000Z`),
      source: 'open-meteo',
      updatedAt: new Date()
    };
    if (Number.isFinite(rainfall) && rainfall >= 0) values.rainfallMm = rainfall;
    if (Number.isFinite(discharge) && discharge >= 0) values.riverDischargeM3s = discharge;
    if (Number.isFinite(dischargeMean) && dischargeMean >= 0) values.riverDischargeMeanM3s = dischargeMean;
    const unset = {};
    if (values.rainfallMm === undefined) unset.rainfallMm = 1;
    if (values.riverDischargeM3s === undefined) unset.riverDischargeM3s = 1;
    if (values.riverDischargeMeanM3s === undefined) unset.riverDischargeMeanM3s = 1;
    const update = { $set: values };
    if (Object.keys(unset).length) update.$unset = unset;
    return {
      updateOne: {
        filter: { locationId, forecastDate: values.forecastDate, source: 'open-meteo' },
        update,
        upsert: true
      }
    };
  });
  if (!operations.length) throw new Error(`Open-Meteo returned no daily forecast for "${location.name}"`);
  await WeatherTelemetry.bulkWrite(operations, { ordered: false });
  return { location: location.name, records: operations.length };
}

export async function runLiveDataIngestion() {
  if (syncInProgress) return { skipped: true, reason: 'A sync is already running' };
  syncInProgress = true;
  try {
    const locations = readMonitorLocations();
    const results = [];
    for (const configured of locations) {
      try {
        results.push(await ingestLocation(configured));
      } catch (error) {
        console.error(`Live-data sync failed for "${configured?.name || 'unnamed location'}":`, error.message);
      }
    }
    return { locations: results };
  } finally {
    syncInProgress = false;
  }
}

export function startLiveDataIngestion() {
  void runLiveDataIngestion().catch(error => console.error('Initial live-data sync failed:', error.message));
  return cron.schedule('*/15 * * * *', () => {
    void runLiveDataIngestion().catch(error => console.error('Scheduled live-data sync failed:', error.message));
  });
}

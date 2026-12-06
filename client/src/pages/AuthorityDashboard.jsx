import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BellRing, Droplets, Radio, ShieldAlert, Waves } from 'lucide-react';
import { api } from '../api.js';
import { LivePulseBadge, TacticalCard } from '../components/motion/MotionPrimitives.jsx';
import {
  DashboardError,
  DashboardHeading,
  DashboardMetrics,
  RoleDashboardMap,
  TelemetryChart,
  useFloodZones
} from './RoleDashboardShared.jsx';
import './RoleDashboards.css';

const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;

export default function AuthorityDashboard({
  user,
  reports = [],
  assistanceRequests = [],
  shelters = [],
  onBroadcast
}) {
  const { zones, error: zoneError } = useFloodZones();
  const [telemetry, setTelemetry] = useState([]);
  const [telemetryError, setTelemetryError] = useState('');
  const [telemetryLoading, setTelemetryLoading] = useState(true);
  const [locationId, setLocationId] = useState('');
  const [broadcast, setBroadcast] = useState({ title: '', message: '', locationName: '', severity: 'High' });
  const [broadcastError, setBroadcastError] = useState('');
  const [broadcastSuccess, setBroadcastSuccess] = useState('');
  const [broadcastBusy, setBroadcastBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const loadTelemetry = async () => {
      try {
        const result = await api('/flood/telemetry', { signal: controller.signal });
        setTelemetry(Array.isArray(result.telemetry) ? result.telemetry : []);
        setTelemetryError('');
      } catch (reason) {
        if (reason.name !== 'AbortError') setTelemetryError(reason.message);
      } finally {
        if (!controller.signal.aborted) setTelemetryLoading(false);
      }
    };
    loadTelemetry();
    const timer = window.setInterval(loadTelemetry, 60_000);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, []);

  const locations = useMemo(() => [...new Map(telemetry.map(item => [
    item.locationId,
    { id: item.locationId, name: item.locationName || item.locationId }
  ])).values()], [telemetry]);
  useEffect(() => {
    if (!locationId && locations.length) setLocationId(locations[0].id);
  }, [locationId, locations]);

  const now = Date.now();
  const forecast = telemetry.filter(item => {
    const time = new Date(item.forecastDate).getTime();
    return Number.isFinite(time) && time >= now && time <= now + TEN_DAYS_MS &&
      (!locationId || item.locationId === locationId);
  }).sort((left, right) => new Date(left.forecastDate) - new Date(right.forecastDate));
  const operationalZones = zones.filter(zone => !zone.isDemo && zone.isActive !== false);
  const watchZones = operationalZones.filter(zone => zone.severity === 'watch').length;
  const criticalZones = operationalZones.filter(zone => zone.severity === 'critical').length;

  const submitBroadcast = async event => {
    event.preventDefault();
    setBroadcastBusy(true);
    setBroadcastError('');
    setBroadcastSuccess('');
    try {
      await api('/alerts', { method: 'POST', body: JSON.stringify(broadcast) });
      setBroadcast({ title: '', message: '', locationName: '', severity: 'High' });
      setBroadcastSuccess('Advisory published to the FloodGuard alert feed.');
      await onBroadcast?.();
    } catch (reason) {
      setBroadcastError(reason.message);
    } finally {
      setBroadcastBusy(false);
    }
  };

  return <div className="role-dashboard">
    <DashboardHeading
      eyebrow="AUTHORITY · REGIONAL OVERSIGHT"
      title="Flood command overview"
      description="Inspect active risk zones, 10-day river and rainfall telemetry, and publish local advisories."
    />
    <DashboardError>{zoneError || telemetryError}</DashboardError>
    <DashboardMetrics items={[
      { icon: Waves, label: 'Active mapped zones', value: operationalZones.length, note: 'Simulation-only polygons excluded', tone: 'cyan' },
      { icon: AlertTriangle, label: 'Watch zones', value: watchZones, note: 'Moderate forecast risk', tone: 'amber' },
      { icon: ShieldAlert, label: 'Critical zones', value: criticalZones, note: 'Review local response readiness', tone: 'red' },
      { icon: Droplets, label: '10-day telemetry points', value: forecast.length, note: telemetryLoading ? 'Synchronizing forecast records' : 'Open-Meteo records in selected basin', tone: 'indigo' }
    ]} />

    <div className="authority-telemetry">
      <div className="telemetry-section-heading">
        <div><span className="eyebrow">BASIN TELEMETRY</span><h2>Rainfall & river discharge forecast</h2><p>Forecast records are informational, not guaranteed live sensor readings.</p></div>
        <label className="telemetry-location-select">Basin
          <select aria-label="Select telemetry basin" value={locationId} onChange={event => setLocationId(event.target.value)} disabled={!locations.length}>
            {locations.length ? locations.map(location => <option value={location.id} key={location.id}>{location.name}</option>) : <option value="">No telemetry locations</option>}
          </select>
        </label>
      </div>
      <div className="telemetry-chart-grid">
        <TelemetryChart title="Rainfall" records={forecast} field="rainfallMm" color="#22d3ee" unit="mm" />
        <TelemetryChart title="River discharge" records={forecast} field="riverDischargeM3s" color="#818cf8" unit="m³/s" />
      </div>
      {!telemetryLoading && !forecast.length && <p className="role-muted">No 10-day forecast records are available for this basin.</p>}
    </div>

    <TacticalCard as="section" className="panel role-map-card">
      <div className="role-card-heading"><div><span className="eyebrow">REGIONAL RISK INSPECTION</span><h2>Flood zones & location search</h2></div><LivePulseBadge>FLOOD-RELATED UPDATES</LivePulseBadge></div>
      <RoleDashboardMap user={user} reports={reports} assistanceRequests={assistanceRequests} shelters={shelters} />
    </TacticalCard>

    <TacticalCard as="section" className="panel authority-broadcast-card">
      <div className="role-card-heading"><div><span className="eyebrow">PUBLIC INFORMATION</span><h2>Broadcast a regional advisory</h2></div><BellRing size={19} /></div>
      <p className="role-muted">Publish factual, time- and location-specific guidance. Emergency instructions should follow your agency’s official procedures.</p>
      <form className="authority-broadcast-form" onSubmit={submitBroadcast}>
        <label>Advisory title<input required minLength="2" maxLength="120" value={broadcast.title} onChange={event => setBroadcast(current => ({ ...current, title: event.target.value }))} /></label>
        <label>Area<input maxLength="120" value={broadcast.locationName} onChange={event => setBroadcast(current => ({ ...current, locationName: event.target.value }))} placeholder="District or local area" /></label>
        <label>Severity<select value={broadcast.severity} onChange={event => setBroadcast(current => ({ ...current, severity: event.target.value }))}><option>Low</option><option>Moderate</option><option>High</option><option>Severe</option></select></label>
        <label className="broadcast-message">Message<textarea required minLength="5" maxLength="500" rows="3" value={broadcast.message} onChange={event => setBroadcast(current => ({ ...current, message: event.target.value }))} /></label>
        {(broadcastError || broadcastSuccess) && <p className={broadcastError ? 'broadcast-feedback error' : 'broadcast-feedback success'} role={broadcastError ? 'alert' : 'status'}>{broadcastError || broadcastSuccess}</p>}
        <div className="broadcast-submit-row"><span><Radio size={15} />Published notices appear in the shared alert feed.</span><button className="button button-primary" disabled={broadcastBusy}>{broadcastBusy ? 'Publishing…' : 'Publish advisory'}</button></div>
      </form>
    </TacticalCard>
  </div>;
}

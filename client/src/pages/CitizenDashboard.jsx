import { useMemo } from 'react';
import { AlertTriangle, Bell, HeartHandshake, MapPin, Waves } from 'lucide-react';
import { TacticalCard } from '../components/motion/MotionPrimitives.jsx';
import {
  DashboardError,
  DashboardHeading,
  DashboardMetrics,
  LiveStatus,
  RoleDashboardMap,
  useFloodZones
} from './RoleDashboardShared.jsx';
import './RoleDashboards.css';

function asLatLng(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length !== 2) return null;
  const [longitude, latitude] = coordinates.map(Number);
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null;
  return [latitude, longitude];
}

function getRegisteredCoordinates(user) {
  const registered = user?.registeredLocation;
  return asLatLng(registered?.location?.coordinates)
    || asLatLng(registered?.coordinates)
    || asLatLng(user?.currentLocation?.coordinates);
}

export default function CitizenDashboard({
  user,
  reports = [],
  assistanceRequests = [],
  shelters = [],
  onRequestAssistance
}) {
  const coordinates = useMemo(() => getRegisteredCoordinates(user), [user?.id]);
  const { zones, error } = useFloodZones(coordinates);
  const forecastZones = coordinates ? zones.filter(zone => {
    if (zone.isDemo || !['watch', 'critical'].includes(zone.severity) || !zone.predictedFloodDate) return false;
    const timeUntil = new Date(zone.predictedFloodDate).getTime() - Date.now();
    return Number.isFinite(timeUntil) && timeUntil > 0 && timeUntil <= 10 * 24 * 60 * 60 * 1000;
  }).sort((left, right) => new Date(left.predictedFloodDate) - new Date(right.predictedFloodDate)) : [];
  const activeReports = reports.filter(report => !report.isDemo);
  const whatsappEnabled = Boolean(user?.phone && user.whatsappConsent && user.whatsappNotificationsEnabled);
  const locationName = user?.registeredLocation?.name
    || [user?.address?.area, user?.address?.city, user?.address?.district, user?.address?.state].filter(Boolean).join(', ')
    || 'Registered location unavailable';

  return <div className="role-dashboard">
    <DashboardHeading
      eyebrow="CITIZEN FLOOD INTELLIGENCE"
      title="Your local picture"
      description="Review nearby flood-zone data, community observations, and early-warning status."
      action={onRequestAssistance && <button className="button button-outline" onClick={onRequestAssistance}><HeartHandshake size={16} />Request assistance</button>}
    />
    <DashboardError>{error}</DashboardError>
    <DashboardMetrics items={[
      { icon: MapPin, label: 'Registered area', value: locationName, note: coordinates ? `${coordinates[0].toFixed(3)}, ${coordinates[1].toFixed(3)}` : 'Add coordinates for local matching', tone: 'cyan' },
      { icon: AlertTriangle, label: '10-day watch / critical zones', value: forecastZones.length, note: forecastZones.length ? 'Forecast records in the next 10 days' : 'No matching forecast in available data', tone: forecastZones.length ? 'amber' : 'green' },
      { icon: Waves, label: 'Community observations', value: activeReports.length, note: 'Reports currently available to your account', tone: 'indigo' },
      { icon: Bell, label: 'WhatsApp alert preference', value: whatsappEnabled ? 'Enabled' : 'Not enabled', note: whatsappEnabled ? 'Opt-in is active; delivery is not confirmed here' : 'Requires a verified phone and consent', tone: whatsappEnabled ? 'green' : 'amber' }
    ]} />

    <div className="citizen-alert-grid">
      <TacticalCard as="section" className="panel early-warning-card">
        <div className="role-card-heading"><div><span className="eyebrow">EARLY WARNING · NEXT 10 DAYS</span><h2>{coordinates ? `Forecast near ${locationName}` : 'Set a registered location'}</h2></div><LiveStatus tone={forecastZones.length ? 'watch' : 'safe'}>{forecastZones.length ? 'WATCH' : 'MONITORING'}</LiveStatus></div>
        {!coordinates && <p className="role-muted">There are no registered coordinates to match nearby zones. Location search on the map works for any area.</p>}
        {coordinates && !forecastZones.length && <p className="role-muted">No active watch or critical forecast is recorded near your registered location in the available 10-day data. This does not confirm that an area is safe.</p>}
        {forecastZones.length > 0 && <ul className="forecast-zone-list">
          {forecastZones.slice(0, 4).map(zone => <li key={zone._id}>
            <span className={`forecast-severity ${zone.severity}`}>{zone.severity}</span>
            <div><strong>{zone.regionName}</strong><small>{zone.district}{zone.state ? `, ${zone.state}` : ''} · {new Date(zone.predictedFloodDate).toLocaleDateString()}</small></div>
            <span className="forecast-zone-value">{Number.isFinite(zone.rainfallMm) ? `${zone.rainfallMm} mm` : '—'}</span>
          </li>)}
        </ul>}
        <p className="role-disclaimer">Forecasts can be incomplete or delayed. Follow official local advisories; this card is not an evacuation order.</p>
      </TacticalCard>
      <TacticalCard as="section" className="panel whatsapp-status-card">
        <div className="role-card-heading"><div><span className="eyebrow">MESSAGE CHANNEL</span><h2>WhatsApp alerts</h2></div><Bell size={18} /></div>
        <div className={`whatsapp-status-indicator ${whatsappEnabled ? 'enabled' : 'disabled'}`}>
          <span className="whatsapp-status-dot" />
          <strong>{whatsappEnabled ? 'Opted in' : 'Not opted in'}</strong>
        </div>
        <p>{whatsappEnabled ? `Advance alerts may be sent to ${user.phone}. The current API does not expose per-message delivery receipts here.` : 'Enable WhatsApp notifications in your account preferences after adding and verifying a phone number.'}</p>
      </TacticalCard>
    </div>

    <TacticalCard as="section" className="panel role-map-card">
      <div className="role-card-heading"><div><span className="eyebrow">LIVE FLOOD-ZONE INSPECTION</span><h2>Search your area</h2></div><LiveStatus>UPDATING</LiveStatus></div>
      <RoleDashboardMap user={user} reports={reports} assistanceRequests={assistanceRequests} shelters={shelters} />
    </TacticalCard>
  </div>;
}

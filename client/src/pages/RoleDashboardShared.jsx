import { lazy, Suspense, useEffect, useState } from 'react';
import { AlertTriangle, Radio } from 'lucide-react';
import { api } from '../api.js';
import { LivePulseBadge, StaggerContainer, StaggerItem, TacticalCard } from '../components/motion/MotionPrimitives.jsx';

const UnifiedFloodMap = lazy(() => import('../components/map/UnifiedFloodMap.jsx'));

export function RoleDashboardMap(props) {
  return <Suspense fallback={<div className="role-map-loading" role="status">Loading flood map…</div>}>
    <UnifiedFloodMap {...props} />
  </Suspense>;
}

export function useFloodZones(coordinates) {
  const [zones, setZones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const coordinateKey = coordinates ? coordinates.join(',') : '';

  useEffect(() => {
    const controller = new AbortController();
    const point = coordinateKey ? coordinateKey.split(',') : null;
    const query = point
      ? `?${new URLSearchParams({ latitude: point[0], longitude: point[1], radiusKm: '50' })}`
      : '';
    const refresh = async () => {
      try {
        const result = await api(`/flood/zones${query}`, { signal: controller.signal });
        setZones(Array.isArray(result.zones) ? result.zones : []);
        setError('');
      } catch (reason) {
        if (reason.name !== 'AbortError') setError(reason.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    setLoading(true);
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [coordinateKey]);

  return { zones, loading, error };
}

export function DashboardHeading({ eyebrow, title, description, action }) {
  return <header className="role-dashboard-heading">
    <div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>
    <div className="role-dashboard-heading-action">{action}</div>
  </header>;
}

export function DashboardMetrics({ items }) {
  return <StaggerContainer className="role-dashboard-metrics" as="section">
    {items.map(({ icon: Icon, label, value, note, tone }) => <StaggerItem key={label}>
      <TacticalCard as="article" className={`role-metric-card ${tone || ''}`}>
        <span className="role-metric-icon"><Icon size={18} /></span>
        <div><span>{label}</span><strong data-telemetry>{value}</strong><small>{note}</small></div>
      </TacticalCard>
    </StaggerItem>)}
  </StaggerContainer>;
}

export function DashboardError({ children }) {
  if (!children) return null;
  return <div className="role-dashboard-error" role="alert"><AlertTriangle size={16} />{children}</div>;
}

export function TelemetryChart({ title, records, field, color, unit }) {
  const values = records.map(record => ({
    value: Number(record[field]),
    date: record.forecastDate
  })).filter(item => Number.isFinite(item.value));
  if (!values.length) {
    return <section className="telemetry-chart panel">
      <div className="role-card-heading"><div><span className="eyebrow">10-DAY FORECAST</span><h2>{title}</h2></div><Radio size={18} /></div>
      <p className="telemetry-empty">No forecast readings are available for this basin.</p>
    </section>;
  }

  const width = 640;
  const height = 190;
  const padX = 20;
  const padY = 18;
  const minimum = Math.min(0, ...values.map(item => item.value));
  const maximum = Math.max(1, ...values.map(item => item.value));
  const range = Math.max(1, maximum - minimum);
  const points = values.map((item, index) => {
    const x = padX + (values.length === 1 ? 0 : index * (width - padX * 2) / (values.length - 1));
    const y = height - padY - ((item.value - minimum) / range) * (height - padY * 2);
    return { x, y, ...item };
  });
  const polyline = points.map(point => `${point.x},${point.y}`).join(' ');
  const baseline = height - padY;
  const fill = `${padX},${baseline} ${polyline} ${points[points.length - 1].x},${baseline}`;
  const firstDate = new Date(points[0].date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const lastDate = new Date(points[points.length - 1].date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  return <section className="telemetry-chart panel">
    <div className="role-card-heading"><div><span className="eyebrow">10-DAY FORECAST</span><h2>{title}</h2></div><strong className="telemetry-unit">{unit}</strong></div>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title} forecast chart`}>
      <line x1={padX} y1={baseline} x2={width - padX} y2={baseline} stroke="rgba(148,163,184,.24)" />
      <line x1={padX} y1={height / 2} x2={width - padX} y2={height / 2} stroke="rgba(148,163,184,.12)" strokeDasharray="4 6" />
      <polygon points={fill} fill={`${color}1c`} />
      <polyline points={polyline} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((point, index) => <circle key={`${point.date}-${index}`} cx={point.x} cy={point.y} r="3.5" fill={color} />)}
    </svg>
    <div className="telemetry-chart-axis"><span>{firstDate}</span><span>{lastDate}</span></div>
    <div className="telemetry-chart-reading"><strong>{values[values.length - 1].value.toFixed(1)} {unit}</strong><small>latest forecast reading · not a real-time sensor guarantee</small></div>
  </section>;
}

export function LiveStatus({ children, tone = 'safe' }) {
  return <span className={`role-live-status ${tone}`}><LivePulseBadge tone={tone}>{children}</LivePulseBadge></span>;
}

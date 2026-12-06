import { useMemo } from 'react';
import { CheckCircle2, HeartHandshake, MapPin, Siren, Waves } from 'lucide-react';
import { TacticalCard } from '../components/motion/MotionPrimitives.jsx';
import {
  DashboardHeading,
  DashboardMetrics,
  LiveStatus,
  RoleDashboardMap
} from './RoleDashboardShared.jsx';
import './RoleDashboards.css';

function dispatchStage(status) {
  if (status === 'Accepted') return 'En Route';
  if (status === 'In Progress') return 'On Scene';
  if (status === 'Completed') return 'Rescued';
  if (status === 'Assigned') return 'Assigned';
  return 'Awaiting response';
}

function nextDispatchAction(request) {
  if (['Pending', 'Assigned'].includes(request.status)) return { label: 'En Route', status: 'Accepted' };
  if (request.status === 'Accepted') return { label: 'On Scene', status: 'In Progress' };
  if (request.status === 'In Progress') return { label: 'Rescued', status: 'Completed' };
  return null;
}

export default function ResponderDashboard({
  user,
  reports = [],
  assistanceRequests = [],
  shelters = [],
  onUpdateAssistance
}) {
  const activeRequests = useMemo(() => assistanceRequests.filter(request =>
    !request.isDemo && !['Completed', 'Cancelled', 'Rejected'].includes(request.status)
  ), [assistanceRequests]);
  const highWaterReports = reports.filter(report => !report.isDemo && ['High', 'Severe'].includes(report.severity));
  const rescuedCount = assistanceRequests.filter(request => !request.isDemo && request.status === 'Completed').length;

  return <div className="role-dashboard">
    <DashboardHeading
      eyebrow="RESPONDER · TACTICAL OPERATIONS"
      title="Rescue coordination"
      description="Review local hazard zones, citizen assistance requests, and your active response assignments."
    />
    <DashboardMetrics items={[
      { icon: HeartHandshake, label: 'Active SOS requests', value: activeRequests.length, note: 'Simulation-only requests excluded', tone: activeRequests.length ? 'red' : 'green' },
      { icon: Waves, label: 'High-water reports', value: highWaterReports.length, note: 'Community observations, not verified sensor data', tone: 'amber' },
      { icon: Siren, label: 'Currently on scene', value: activeRequests.filter(request => request.status === 'In Progress').length, note: 'Assignments marked in progress', tone: 'cyan' },
      { icon: CheckCircle2, label: 'Rescued / completed', value: rescuedCount, note: 'Assistance requests completed', tone: 'green' }
    ]} />

    <TacticalCard as="section" className="panel role-map-card">
      <div className="role-card-heading"><div><span className="eyebrow">HAZARD & SOS MAP</span><h2>Search an area and inspect active calls</h2></div><LiveStatus tone={activeRequests.length ? 'watch' : 'safe'}>{activeRequests.length ? 'ACTIVE CALLS' : 'MONITORING'}</LiveStatus></div>
      <RoleDashboardMap user={user} reports={reports} assistanceRequests={assistanceRequests} shelters={shelters} />
    </TacticalCard>

    <TacticalCard as="section" className="panel rescue-board">
      <div className="role-card-heading"><div><span className="eyebrow">RESCUE DISPATCH BOARD</span><h2>Citizen assistance requests</h2></div><span className="dispatch-board-count">{activeRequests.length} active</span></div>
      <p className="role-muted">Dispatch stages use the existing assistance workflow: En Route (Accepted), On Scene (In Progress), and Rescued (Completed).</p>
      {activeRequests.length ? <div className="rescue-task-list">{activeRequests.map(request => {
        const action = nextDispatchAction(request);
        const coordinates = request.location?.coordinates;
        const location = Array.isArray(coordinates) && coordinates.length === 2
          ? `${Number(coordinates[1]).toFixed(4)}, ${Number(coordinates[0]).toFixed(4)}`
          : 'Location unavailable';
        return <article className="rescue-task" key={request._id}>
          <div className={`rescue-priority ${request.priority === 'Urgent' ? 'urgent' : ''}`}><Siren size={19} /></div>
          <div className="rescue-task-main">
            <div className="rescue-task-title"><strong>{request.locationName || 'Citizen assistance request'}</strong><LiveStatus tone={request.priority === 'Urgent' ? 'watch' : 'safe'}>{dispatchStage(request.status)}</LiveStatus></div>
            <p>{request.description}</p>
            <div className="rescue-task-meta">
              <span><MapPin size={13} />{location}</span>
              <span>{request.peopleCount} {request.peopleCount === 1 ? 'person' : 'people'}</span>
              {request.requester?.name && <span>Requested by {request.requester.name}</span>}
            </div>
            {request.needs?.length > 0 && <div className="rescue-needs">{request.needs.map(need => <span key={need}>{need}</span>)}</div>}
          </div>
          {action && <button className={`button ${action.status === 'Completed' ? 'button-soft' : 'button-primary'}`} onClick={() => onUpdateAssistance(request._id, action.status)}>
            Mark {action.label}
          </button>}
        </article>;
      })}</div> : <div className="rescue-empty"><CheckCircle2 size={20} /><strong>No active assistance requests</strong><span>New citizen requests will appear when they are shared with your responder account.</span></div>}
    </TacticalCard>
    <p className="role-disclaimer">FloodGuard supports local coordination and is not an emergency dispatch service. Follow agency procedures and contact emergency services for immediate danger.</p>
  </div>;
}

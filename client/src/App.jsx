import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Bell, Check, CheckCircle2,
  ChevronDown, ChevronRight, CircleHelp, Clock3, CloudRain, Droplets,
  FileCheck2, Filter, HeartHandshake, Home, Info, Languages, LocateFixed, LogOut, Map as MapIcon,
  MapPin, Menu, MessageCircle, Navigation, Plus, Radio, RefreshCw, Search, Send, Shield,
  ShieldAlert, Siren, Sparkles, Users, Waves, X, Mic, MicOff
} from 'lucide-react';
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { AnimatePresence, motion, useSpring, useTransform } from 'framer-motion';
import L from 'leaflet';
import { API_URL, api, mediaUrl } from './api.js';
import AppLayout from './components/AppLayout.jsx';
import { PageTransitionWrapper, StaggerContainer, StaggerItem, TacticalCard } from './components/motion/MotionPrimitives.jsx';
import AuthPage from './pages/AuthPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import { RoleDashboardMap } from './pages/RoleDashboardShared.jsx';
import SimulationPage from './pages/SimulationPage.jsx';

const CitizenDashboard = lazy(() => import('./pages/CitizenDashboard.jsx'));
const AuthorityDashboard = lazy(() => import('./pages/AuthorityDashboard.jsx'));
const ResponderDashboard = lazy(() => import('./pages/ResponderDashboard.jsx'));

const roles = {
  citizen: 'Resident',
  authority: 'Disaster management authority',
  responder: 'Emergency responder',
  volunteer: 'Community volunteer'
};
const publicAuthRoles = Object.fromEntries(Object.entries(roles).filter(([id]) => id !== 'volunteer'));
const publicContentPages = ['life', 'world', 'india', 'year2025'];
const roleDetails = {
  citizen: { icon: Users, name: 'Resident', description: 'Share local conditions, find nearby alerts, and request help.' },
  authority: { icon: Shield, name: 'Disaster management authority', description: 'Review reports, coordinate teams, and publish official alerts.' },
  responder: { icon: Siren, name: 'Emergency responder', description: 'Track hazards and coordinate urgent assistance.' },
  volunteer: { icon: MapPin, name: 'Community volunteer', description: 'Gather local information and support response teams.' }
};
const navItems = [
  { id: 'overview', label: 'Overview', icon: Home, roles: Object.keys(roles) },
  { id: 'simulation', label: 'Scenario lab', icon: Sparkles, roles: Object.keys(roles) },
  { id: 'reports', label: 'Flood reports', icon: Waves, roles: ['authority'] },
  { id: 'map', label: 'Live flood map', icon: MapIcon, roles: Object.keys(roles) },
  { id: 'assistance', label: 'Get assistance', icon: HeartHandshake, roles: ['citizen'] },
  { id: 'assistance', label: 'Provide assistance', icon: HeartHandshake, roles: ['responder', 'volunteer'] },
  { id: 'shelters', label: 'Safe shelters', icon: Shield, roles: Object.keys(roles) },
  { id: 'alerts', label: 'Alerts', icon: Bell, roles: Object.keys(roles) },
  { id: 'history', label: 'My activity', icon: Clock3, roles: ['citizen'] },
  { id: 'approvals', label: 'Account approvals', icon: FileCheck2, roles: ['authority'] },
  { id: 'assignments', label: 'Rescue assignments', icon: Siren, roles: ['responder'] },
  { id: 'tasks', label: 'Volunteer tasks', icon: CheckCircle2, roles: ['volunteer'] },
  { id: 'operations', label: 'Response desk', icon: Activity, roles: ['authority'] }
];
const severityClass = { Low: 'low', Moderate: 'moderate', High: 'high', Severe: 'severe' };
const roleCopy = {
  citizen: { welcome: 'Community view', title: 'Know what’s happening around you.', subtitle: 'Local reports, clearer decisions, safer next steps.' },
  authority: { welcome: 'Authority workspace', title: 'See the whole picture. Coordinate the response.', subtitle: 'Review incoming evidence and keep local teams aligned.' },
  responder: { welcome: 'Responder workspace', title: 'The information you need, where it matters.', subtitle: 'Track hazards, assistance requests and verified updates.' },
  volunteer: { welcome: 'Community network', title: 'Local knowledge makes a difference.', subtitle: 'Share observations and help your neighbours get support.' }
};

function iconMarker(level, shelter = false) {
  const tint = shelter ? '#06b6d4' : ({ Low: '#10b981', Moderate: '#f59e0b', High: '#ef4444', Severe: '#ef4444' }[level] || '#06b6d4');
  return L.divIcon({
    className: 'map-pin-wrap',
    html: `<span class="map-pin" style="--pin-color:${tint}">${shelter ? '✚' : '●'}</span>`,
    iconSize: [32, 38], iconAnchor: [16, 34], popupAnchor: [0, -32]
  });
}

function MapResize({ version }) {
  const map = useMap();
  useEffect(() => { const timer = setTimeout(() => map.invalidateSize(), 100); return () => clearTimeout(timer); }, [map, version]);
  return null;
}

function readPublicRoute() {
  const [page, role] = window.location.hash.replace(/^#\/?/, '').split('/');
  if (page === 'about' || publicContentPages.includes(page)) return { page, role: null };
  if (page === 'dashboard') return { page, role: role || null };
  if (page === 'login' || page === 'register') {
    return { page, role: Object.prototype.hasOwnProperty.call(publicAuthRoles, role) ? role : null };
  }
  return { page: 'home', role: null };
}

function PublicHeader({ active }) {
  const links = [
    ['home', 'Home'],
    ['life', 'Why lives matter'],
    ['world', 'World data'],
    ['india', 'India data'],
    ['year2025', '2025'],
    ['about', 'About']
  ];
  return <header className="public-header">
    <a className="brand" href="#/home"><span className="brand-mark"><Droplets size={22} /></span><span>flood<span>guard</span></span></a>
    <nav className="public-nav-links" aria-label="Main navigation">
      {links.map(([page, label]) => <a className={active === page ? 'selected' : ''} href={`#/${page}`} key={page}>{label}</a>)}
    </nav>
    <div className="public-nav-actions"><a className="public-signin" href="#/login">Sign in</a><a className="button button-primary" href="#/register">Create account</a></div>
  </header>;
}

function PublicHome() {
  const features = [
    { icon: MapPin, title: 'See what is happening nearby', text: 'Time-stamped local observations add context to changing conditions.' },
    { icon: Radio, title: 'Connect people and response teams', text: 'Bring community reports, authority updates, and responder coordination into one shared view.' },
    { icon: HeartHandshake, title: 'Find the next safe step', text: 'See listed support locations and ways to contact local response teams.' }
  ];
  return <div className="public-site">
    <PublicHeader active="home" />
    <main>
      <section className="public-hero">
        <div className="public-hero-copy">
          <span className="public-kicker"><span className="live-dot" /> COMMUNITY FLOOD INFORMATION</span>
          <h1>Better information.<br /><em>Safer communities.</em></h1>
          <p>FloodGuard brings neighbourhood reports, emergency updates, and local response teams together in one place.</p>
          <div className="public-hero-actions"><a className="button button-primary" href="#/login">Choose your sign-in <ArrowRight size={16} /></a><a className="button button-outline" href="#/about">Learn about FloodGuard</a></div>
          <small className="public-caution"><Info size={14} /> Community information supports—but does not replace—official emergency guidance.</small>
        </div>
        <div className="public-hero-visual" aria-label="FloodGuard community safety overview">
          <div className="hero-visual-orbit orbit-one" /><div className="hero-visual-orbit orbit-two" />
          <div className="hero-map-card">
            <div className="hero-map-top"><span><MapPin size={15} /> COMMUNITY WATCH</span><span className="hero-map-live"><i /> Local updates</span></div>
            <div className="hero-map-art"><span className="map-street street-one" /><span className="map-street street-two" /><span className="map-street street-three" /><span className="map-water" /><span className="hero-map-pin pin-one"><Waves size={15} /></span><span className="hero-map-pin pin-two"><AlertTriangle size={15} /></span><span className="hero-map-pin pin-three"><Shield size={15} /></span></div>
            <div className="hero-map-footer"><span><i className="legend-low" /> Community reports</span><span><i className="legend-safe" /> Support locations</span></div>
          </div>
          <div className="hero-float-card"><span><HeartHandshake size={17} /></span><div><strong>People working together</strong><small>Residents · responders · volunteers</small></div></div>
        </div>
      </section>
      <section className="public-features">
        <div className="public-section-heading"><span className="eyebrow">HOW FLOODGUARD HELPS</span><h2>Every person matters. Every clear update can help.</h2><p>FloodGuard helps bring residents, authorities, and responders into one connected local picture.</p></div>
        <div className="public-feature-grid">{features.map(feature => <article className="public-feature-card" key={feature.title}><span><feature.icon size={20} /></span><h3>{feature.title}</h3><p>{feature.text}</p></article>)}</div>
      </section>
      <section className="public-impact-teaser"><div><span className="eyebrow">WHY CONNECTIVITY MATTERS</span><h2>People before numbers. Information before uncertainty.</h2><p>A timely, clearly labelled observation can help people understand what is known, what still needs checking, and where to find official guidance.</p><a className="button button-outline" href="#/life">Explore our people-first approach <ArrowRight size={15} /></a></div><div className="impact-teaser-stat"><strong>75%</strong><span>of deaths in flood disasters are from drowning, according to WHO.</span><a href="https://www.who.int/health-topics/floods" target="_blank" rel="noreferrer">WHO source</a></div></section>
      <section className="public-cta"><div><span className="eyebrow eyebrow-light">BE READY TO TAKE PART</span><h2>Find the right FloodGuard space for you.</h2><p>Choose your role to sign in, or create an account to join your community.</p></div><div><a className="button button-white" href="#/login">Continue to sign in <ArrowRight size={15} /></a><a className="public-cta-link" href="#/register">Create an account</a></div></section>
    </main>
    <PublicFooter />
  </div>;
}

function PublicAbout() {
  return <div className="public-site">
    <PublicHeader active="about" />
    <main className="public-about">
      <section className="about-intro"><span className="public-kicker">ABOUT FLOODGUARD</span><h1>Local knowledge. Connected response. Lives in focus.</h1><p>FloodGuard is a community coordination platform that gives residents, authorities, and response teams a clearer shared view of local flood observations and support needs.</p><a className="button button-primary" href="#/login">Choose your sign-in <ArrowRight size={16} /></a></section>
      <section className="about-purpose"><div className="about-symbol"><Droplets size={27} /></div><div><span className="eyebrow">OUR PURPOSE</span><h2>Make useful local information easier to share and act on.</h2><p>Residents can report what they see and ask for community follow-up. Authorities can review evidence and publish official local alerts. Responders can coordinate assistance. Each update is time- and location-based so people can judge its freshness. FloodGuard is not an emergency dispatch service or a substitute for official forecasts; in immediate danger, contact local emergency services.</p></div></section>
      <section className="about-steps"><div className="public-section-heading"><span className="eyebrow">A SHARED WORKFLOW</span><h2>From observation to response.</h2></div><div className="about-step-grid"><article><span>01</span><h3>Report</h3><p>Residents and volunteers share time- and location-based flood observations.</p></article><article><span>02</span><h3>Review</h3><p>Community confirmations and authority reviews help add context to reports.</p></article><article><span>03</span><h3>Coordinate</h3><p>Response teams can organize assistance and share local updates.</p></article></div></section>
      <section className="about-roles"><div><span className="eyebrow">BUILT FOR THE COMMUNITY</span><h2>One platform, connected local roles.</h2></div><div className="about-role-list">{Object.entries(publicAuthRoles).map(([id]) => { const role = roleDetails[id]; return <div key={id}><role.icon size={17} /><span><strong>{role.name}</strong><small>{role.description}</small></span></div>; })}</div></section>
      <p className="about-disclaimer"><Info size={15} /> FloodGuard is a coordination aid, not an emergency dispatch service. Contact local emergency services in immediate danger.</p>
    </main>
    <PublicFooter />
  </div>;
}

function PublicImpactPage({ page }) {
  if (page === 'life') return <div className="public-site">
    <PublicHeader active="life" />
    <main className="public-data-page">
      <section className="data-hero"><span className="public-kicker">PEOPLE FIRST</span><h1>Every life matters. Every connection can make a difference.</h1><p>Floods can cut off roads, homes, health services, and access to trusted information. FloodGuard is designed to make it easier to share local observations, see their timestamps, and connect support teams around a common picture.</p><a className="button button-primary" href="#/login">Connect with your local network <ArrowRight size={16} /></a></section>
      <section className="impact-grid"><article className="impact-card"><span className="impact-number">01</span><h2>Notice</h2><p>Residents share where conditions are changing, with a time and location to help others understand the context.</p></article><article className="impact-card"><span className="impact-number">02</span><h2>Connect</h2><p>Authorities and response teams can see shared updates and coordinate follow-up in one place.</p></article><article className="impact-card"><span className="impact-number">03</span><h2>Act with care</h2><p>People can find listed support locations and official updates while continuing to follow emergency services.</p></article></section>
      <section className="people-safety-callout"><ShieldAlert size={25} /><div><h2>Safety comes before platform use.</h2><p>FloodGuard does not provide authoritative forecasts, evacuation instructions, or dispatch. Follow local government advisories and call emergency services if someone is in immediate danger.</p></div></section>
      <section className="source-note"><strong>Why timely warnings matter</strong><p>The World Health Organization reports that drowning accounts for 75% of deaths in flood disasters. The figure is a global statement from WHO, not a local risk estimate.</p><a href="https://www.who.int/health-topics/floods" target="_blank" rel="noreferrer">Read WHO flood health information</a></section>
    </main>
    <PublicFooter />
  </div>;

  if (page === 'india') return <div className="public-site">
    <PublicHeader active="india" />
    <main className="public-data-page">
      <section className="data-hero"><span className="public-kicker">INDIA · HISTORICAL FLOOD IMPACT</span><h1>Remembering lives lost to floods in India.</h1><p>India’s Central Water Commission publishes a national series of deaths reported due to floods and heavy rains. The cited report covers 1953–2019; below is its five-year segment for 2015–2019.</p></section>
      <section className="india-total"><span>Reported deaths, 2015–2019</span><strong>9,912</strong><small>Calculated from CWC’s annual figures for floods/heavy rains</small></section>
      <section className="annual-table-wrap"><h2>Year-by-year record</h2><table className="annual-table"><thead><tr><th>Year</th><th>Reported lives lost</th></tr></thead><tbody><tr><td>2015</td><td>2,876</td></tr><tr><td>2016</td><td>1,513</td></tr><tr><td>2017</td><td>1,582</td></tr><tr><td>2018</td><td>1,761</td></tr><tr><td>2019</td><td>2,180</td></tr></tbody></table></section>
      <section className="source-note"><strong>Scope and limitations</strong><p>This is not an all-time or current-through-2026 total. The CWC report cited here ends in 2019, groups floods with heavy rains, and records figures reported by authorities. The five-year total above is the sum of those published annual counts; it should not be compared directly with EM-DAT global figures.</p><a href="https://cwc.gov.in/sites/default/files/final-flood-damage-file-2019.pdf" target="_blank" rel="noreferrer">Central Water Commission: Flood Damage Statistics (1953–2019)</a></section>
    </main>
    <PublicFooter />
  </div>;

  if (page === 'year2025') return <div className="public-site">
    <PublicHeader active="year2025" />
    <main className="public-data-page">
      <section className="data-hero"><span className="public-kicker">LATEST COMPLETE ANNUAL REPORT · 2025</span><h1>2025: flood impacts recorded worldwide.</h1><p>EM-DAT’s 2025 annual report documents human impacts from reported natural-hazard disasters. These are recorded counts, not a complete count of every flood or every indirect loss.</p></section>
      <section className="impact-stat-grid"><article><span>Flood-related deaths recorded</span><strong>5,235</strong><small>Global · EM-DAT 2025</small></article><article><span>Deaths across all included disasters</span><strong>16,607</strong><small>Global · EM-DAT 2025</small></article></section>
      <section className="source-note"><strong>How to read these numbers</strong><p>EM-DAT includes reported deaths and people reported missing and presumed dead. Its 2025 report says the impact figures may evolve as data are revised, and underreporting is possible. The all-disaster total is not a flood-only count. A comparable India-only figure is not provided on this page.</p><a href="https://files.emdat.be/reports/2025_EMDAT_report.pdf" target="_blank" rel="noreferrer">CRED / EM-DAT: 2025 Disasters in Numbers</a></section>
    </main>
    <PublicFooter />
  </div>;

  return <div className="public-site">
    <PublicHeader active="world" />
    <main className="public-data-page">
      <section className="data-hero"><span className="public-kicker">GLOBAL FLOOD RECORDS</span><h1>Behind every flood statistic is a person and a community.</h1><p>International disaster databases help show the scale of impact, but reporting systems use different definitions and do not capture every loss. We label each figure with its source and period.</p></section>
      <section className="impact-stat-grid"><article><span>Average flood deaths per year</span><strong>5,544</strong><small>2005–2024 annual average · EM-DAT</small></article><article><span>Flood deaths recorded</span><strong>5,883</strong><small>2024 · EM-DAT</small></article><article><span>Flood deaths recorded</span><strong>5,235</strong><small>2025 · EM-DAT</small></article></section>
      <section className="impact-history"><span className="eyebrow">A LONGER VIEW</span><h2>Major recorded floods more than doubled between these periods.</h2><div><article><strong>1,389</strong><span>major floods recorded globally, 1980–1999</span></article><ArrowRight size={20} /><article><strong>3,254</strong><span>major floods recorded globally, 2000–2019</span></article></div><p>UNDRR reports these EM-DAT counts and notes that its database records qualifying disasters, not every flood event.</p></section>
      <section className="source-note"><strong>Sources and definitions</strong><p>The 5,544 average and 2025 figure are from CRED/EM-DAT’s 2025 annual report; 2024 is from its 2024 annual report. The 1980–2019 comparison is from the UNDRR/CRED report on disaster impacts over 2000–2019. Reporting thresholds and definitions differ by dataset.</p><div className="source-links"><a href="https://files.emdat.be/reports/2025_EMDAT_report.pdf" target="_blank" rel="noreferrer">EM-DAT 2025 report</a><a href="https://files.emdat.be/reports/2024_EMDAT_report.pdf" target="_blank" rel="noreferrer">EM-DAT 2024 report</a><a href="https://www.undrr.org/publication/documents-and-publications/human-cost-disasters-overview-last-20-years-2000-2019" target="_blank" rel="noreferrer">UNDRR / CRED 2000–2019 report</a></div></section>
    </main>
    <PublicFooter />
  </div>;
}

function LoginRolePage() {
  return <div className="public-site">
    <PublicHeader />
    <main className="role-login-page">
      <div className="public-section-heading"><span className="public-kicker">WELCOME TO FLOODGUARD</span><h1>Choose your sign-in</h1><p>Select the account type you use to access your workspace.</p></div>
      <div className="role-login-grid">{Object.entries(publicAuthRoles).map(([id]) => {
        const role = roleDetails[id];
        return <a className="role-login-card" href={`#/login/${id}`} key={id}><span className="role-login-icon"><role.icon size={21} /></span><span className="role-login-copy"><strong>{role.name}</strong><small>{role.description}</small></span><ArrowRight size={17} /></a>;
      })}</div>
      <p className="role-signup">New to FloodGuard? <a href="#/register">Create an account</a></p>
    </main>
    <PublicFooter />
  </div>;
}

function PublicFooter() {
  return <footer className="public-footer"><a className="brand" href="#/home"><span className="brand-mark"><Droplets size={18} /></span><span>flood<span>guard</span></span></a><span>Community information supports—but does not replace—official emergency guidance.</span><a href="#/about">About FloodGuard</a></footer>;
}

function CitizenHistoryPage({ history }) {
  const reports = history?.reports || [];
  const confirmations = history?.confirmations || [];
  const assistance = history?.assistance || [];
  return <div className="content-wrap">
    <PageHeading eyebrow="YOUR FLOODGUARD ACTIVITY" title="My activity" description="Review your reports, community confirmations, and assistance requests." />
    <section className="panel history-section"><div className="section-title"><h2>My flood reports</h2><span>{reports.length}</span></div>{reports.length ? reports.map(report => <div className="history-item" key={report._id}><span className={`severity-dot ${severityClass[report.severity]}`} /><div><strong>{report.locationName}</strong><small>{report.severity} · {new Date(report.createdAt).toLocaleString()}</small></div><StatusTag>{report.status}</StatusTag></div>) : <p className="history-empty">You have not submitted any reports yet.</p>}</section>
    <section className="panel history-section"><div className="section-title"><h2>My community confirmations</h2><span>{confirmations.length}</span></div>{confirmations.length ? confirmations.map(item => <div className="history-item" key={item._id}><span className="history-icon"><Check size={15} /></span><div><strong>{item.report?.locationName || 'Flood report'}</strong><small>{item.direction} · {new Date(item.createdAt).toLocaleString()}</small></div></div>) : <p className="history-empty">Your confirmations will appear here.</p>}</section>
    <section className="panel history-section"><div className="section-title"><h2>My assistance requests</h2><span>{assistance.length}</span></div>{assistance.length ? assistance.map(item => <div className="history-item" key={item._id}><span className="history-icon"><HeartHandshake size={15} /></span><div><strong>{item.locationName}</strong><small>{item.priority} · {new Date(item.createdAt).toLocaleString()}</small></div><StatusTag>{item.status}</StatusTag></div>) : <p className="history-empty">Your assistance requests will appear here.</p>}</section>
  </div>;
}

function AccountApprovalsPage({ accounts, onDecision, busy }) {
  return <div className="content-wrap">
    <PageHeading eyebrow="ACCESS CONTROL" title="Account approvals" description="Review invited authority, responder, and volunteer registrations before granting workspace access." />
    <div className="panel approvals-list">{accounts.length ? accounts.map(account => {
      const RoleIcon = roleDetails[account.role]?.icon || Users;
      return <article className="approval-card" key={account.id}>
      <div className="approval-heading"><span className="role-login-icon"><RoleIcon size={20} /></span><div><strong>{account.name}</strong><small>{roles[account.role]} · {account.email}</small></div><StatusTag>{account.verificationStatus}</StatusTag></div>
      <div className="approval-details"><span>{account.phone || 'No mobile number'} · {account.address?.district || 'District not provided'}</span><span>{account.profile?.departmentName || account.profile?.organizationName || account.role}</span>{account.profile?.jurisdiction && <span>Jurisdiction: {account.profile.jurisdiction}</span>}{account.hasVerificationDocument && <a href={`${API_URL}/authority/accounts/${account.id}/document`} target="_blank" rel="noreferrer">View private verification document</a>}</div>
      <div className="approval-actions"><button className="button button-outline" disabled={busy} onClick={() => onDecision(account.id, 'Rejected')}>Reject</button><button className="button button-primary" disabled={busy} onClick={() => onDecision(account.id, 'Active')}>Approve account</button></div>
    </article>;
    }) : <EmptyState icon={CheckCircle2} title="No accounts awaiting review" text="New invited responder and volunteer registrations will appear here." />}</div>
  </div>;
}

function RoleWorkList({ title, description, items, itemLabel, onUpdate }) {
  return <div className="content-wrap"><PageHeading eyebrow="FIELD OPERATIONS" title={title} description={description} />
    <div className="panel request-list">{items.length ? items.map(item => <AssistanceRow key={item._id} request={item} role={itemLabel === 'assignment' ? 'responder' : 'volunteer'} onUpdate={onUpdate} />) : <EmptyState icon={HeartHandshake} title={`No ${itemLabel}s available`} text="New requests and assignments will appear here as they are shared." />}</div>
  </div>;
}

function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const handleKey = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', handleKey); document.body.style.overflow = ''; };
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section className={`modal-card ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}><div className="modal-heading"><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></div>{children}</section></div>;
}

function LocationFields({ coords, setCoords, locationName, setLocationName }) {
  const [geoError, setGeoError] = useState('');
  const locate = () => {
    if (!navigator.geolocation) { setGeoError('Location is not supported by this browser. Enter coordinates below.'); return; }
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      pos => setCoords({ latitude: pos.coords.latitude.toFixed(5), longitude: pos.coords.longitude.toFixed(5) }),
      () => setGeoError('We couldn’t access your location. Check browser permission or enter coordinates manually.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };
  return <div className="location-fields">
    <label>Location name<input required maxLength="120" placeholder="Street, neighbourhood or landmark" value={locationName} onChange={event => setLocationName(event.target.value)} /></label>
    <button className="button button-soft location-button" type="button" onClick={locate}><LocateFixed size={16} /> Use my current location</button>
    <div className="coordinate-grid"><label>Latitude<input required type="number" step="any" min="-90" max="90" value={coords.latitude} onChange={event => setCoords({ ...coords, latitude: event.target.value })} placeholder="12.9716" /></label><label>Longitude<input required type="number" step="any" min="-180" max="180" value={coords.longitude} onChange={event => setCoords({ ...coords, longitude: event.target.value })} placeholder="77.5946" /></label></div>
    {geoError && <p className="inline-hint warning-copy"><Info size={14} />{geoError}</p>}
  </div>;
}

function ReportModal({ onClose, onCreated, notify }) {
  const [coords, setCoords] = useState({ latitude: '', longitude: '' });
  const [name, setName] = useState('');
  const [severity, setSeverity] = useState('Moderate');
  const [description, setDescription] = useState('');
  const [media, setMedia] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async event => {
    event.preventDefault(); setError(''); setBusy(true);
    const payload = new FormData();
    Object.entries({ latitude: coords.latitude, longitude: coords.longitude, locationName: name, severity, description }).forEach(([key, value]) => payload.append(key, value));
    if (media) payload.append('media', media);
    try {
      await api('/reports', { method: 'POST', body: payload });
      await onCreated(); notify('Your flood report was shared with the community.'); onClose();
    } catch (reason) { setError(reason.message); }
    finally { setBusy(false); }
  };
  return <Modal title="Share a flood report" onClose={onClose}>
    <form className="modal-form" onSubmit={submit}>
      <p className="form-intro">A clear, recent observation helps neighbours and responders make better-informed decisions.</p>
      <fieldset className="choice-field"><legend>Water level</legend>
        <div className="severity-select">{Object.keys(severityClass).map(level => <button type="button" key={level} className={`severity-choice ${severity === level ? 'selected' : ''} ${severityClass[level]}`} onClick={() => setSeverity(level)}><i />{level}</button>)}</div>
      </fieldset>
      <label>What can you see?<textarea required minLength="5" maxLength="500" rows="3" placeholder="Describe the water level, road conditions or nearby landmarks…" value={description} onChange={event => setDescription(event.target.value)} /></label>
      <LocationFields coords={coords} setCoords={setCoords} locationName={name} setLocationName={setName} />
      <label className="upload-box"><span className="upload-icon"><Plus size={19} /></span><span><strong>{media ? media.name : 'Add a photo or short video'}</strong><small>Optional · JPG, PNG, WebP, MP4 or WebM · Up to 20 MB</small></span><input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" onChange={event => setMedia(event.target.files?.[0] || null)} /></label>
      {error && <div className="error-banner"><AlertTriangle size={16} />{error}</div>}
      <div className="form-footer"><span><Clock3 size={15} /> Time recorded automatically</span><button className="button button-primary" disabled={busy}>{busy ? <span className="spinner" /> : <><Send size={16} /> Share report</>}</button></div>
    </form>
  </Modal>;
}

function AssistanceModal({ onClose, onCreated, notify }) {
  const [coords, setCoords] = useState({ latitude: '', longitude: '' });
  const [locationName, setLocationName] = useState('');
  const [description, setDescription] = useState('');
  const [peopleCount, setPeopleCount] = useState('1');
  const [priority, setPriority] = useState('Standard');
  const [needs, setNeeds] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async event => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await api('/assistance', { method: 'POST', body: JSON.stringify({ latitude: coords.latitude, longitude: coords.longitude, locationName, description, peopleCount, priority, needs }) });
      await onCreated(); notify('Your assistance request was sent to local response teams.'); onClose();
    } catch (reason) { setError(reason.message); }
    finally { setBusy(false); }
  };
  const toggleNeed = item => setNeeds(current => current.includes(item) ? current.filter(need => need !== item) : [...current, item]);
  return <Modal title="Request community assistance" onClose={onClose}>
    <form className="modal-form" onSubmit={submit}>
      <p className="form-intro">If you or someone nearby needs support, share a location and response teams can follow up.</p>
      <fieldset className="choice-field"><legend>What kind of support is needed?</legend>
        <div className="need-chips">{['Evacuation', 'Medical', 'Elderly', 'Mobility support', 'Children'].map(item => <button type="button" key={item} className={`need-chip ${needs.includes(item) ? 'active' : ''}`} onClick={() => toggleNeed(item)}>{item}</button>)}</div>
      </fieldset>
      <div className="coordinate-grid"><label>People needing help<input required type="number" min="1" max="1000" value={peopleCount} onChange={event => setPeopleCount(event.target.value)} /></label><label>Priority<select value={priority} onChange={event => setPriority(event.target.value)}><option>Standard</option><option>Urgent</option></select></label></div>
      <label>What should responders know?<textarea required minLength="5" maxLength="500" rows="3" placeholder="Share important details that can help people reach you…" value={description} onChange={event => setDescription(event.target.value)} /></label>
      <LocationFields coords={coords} setCoords={setCoords} locationName={locationName} setLocationName={setLocationName} />
      {error && <div className="error-banner"><AlertTriangle size={16} />{error}</div>}
      <div className="form-footer"><span><Shield size={15} /> Shared with response teams</span><button className="button button-primary" disabled={busy}>{busy ? <span className="spinner" /> : <><HeartHandshake size={16} /> Send request</>}</button></div>
    </form>
  </Modal>;
}

function ProfileModal({ user, onClose, onSaved, notify }) {
  const [name, setName] = useState(user.name);
  const [address, setAddress] = useState({ state: '', district: '', city: '', area: '', pincode: '', ...(user.address || {}) });
  const [language, setLanguage] = useState(user.language || 'en');
  const [notificationsEnabled, setNotificationsEnabled] = useState(user.notificationsEnabled !== false);
  const [smsNotificationsEnabled, setSmsNotificationsEnabled] = useState(user.smsNotificationsEnabled !== false);
  const [whatsappConsent, setWhatsappConsent] = useState(user.whatsappConsent === true);
  const [whatsappNotificationsEnabled, setWhatsappNotificationsEnabled] = useState(user.whatsappNotificationsEnabled === true);
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locate = () => {
    if (!navigator.geolocation) { setError('Location access is not available in this browser.'); return; }
    setLocating(true); setError('');
    navigator.geolocation.getCurrentPosition(position => {
      const currentLocation = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      api('/auth/me', { method: 'PATCH', body: JSON.stringify({ currentLocation }) })
        .then(result => { onSaved(result.user); notify('Current location updated.'); })
        .catch(reason => setError(reason.message))
        .finally(() => setLocating(false));
    }, reason => {
      setError(reason.code === 1 ? 'Location permission was denied.' : 'Could not determine your current location.');
      setLocating(false);
    }, { enableHighAccuracy: true, timeout: 10000 });
  };
  const submit = async event => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = await api('/auth/me', { method: 'PATCH', body: JSON.stringify({
        name, language, notificationsEnabled, smsNotificationsEnabled,
        whatsappConsent, whatsappNotificationsEnabled: whatsappConsent && whatsappNotificationsEnabled, address
      }) });
      onSaved(result.user); notify('Your profile preferences were saved.'); onClose();
    } catch (reason) { setError(reason.message); }
    finally { setBusy(false); }
  };
  return <Modal title="Your profile & preferences" onClose={onClose}>
    <form className="modal-form" onSubmit={submit}>
      <label>Your name<input required minLength="2" maxLength="80" autoComplete="name" value={name} onChange={event => setName(event.target.value)} /></label>
      <label>Email address<input disabled value={user.email} /></label>
      <label>Mobile number<input disabled value={user.phone || 'Not verified'} /><small>To change your verified number, contact support.</small></label>
      <div className="coordinate-grid"><label>State<input maxLength="80" value={address.state} onChange={event => setAddress({ ...address, state: event.target.value })} /></label><label>District<input maxLength="80" value={address.district} onChange={event => setAddress({ ...address, district: event.target.value })} /></label></div>
      <div className="coordinate-grid"><label>City / town<input maxLength="80" value={address.city} onChange={event => setAddress({ ...address, city: event.target.value })} /></label><label>PIN code<input inputMode="numeric" pattern="[0-9]{6}" maxLength="6" value={address.pincode} onChange={event => setAddress({ ...address, pincode: event.target.value.replace(/\D/g, '') })} /></label></div>
      <label>Area / locality<input maxLength="120" value={address.area} onChange={event => setAddress({ ...address, area: event.target.value })} /></label>
      <div className="profile-location-control"><span>{user.currentLocation?.coordinates ? `Location saved: ${user.currentLocation.coordinates[1].toFixed(4)}, ${user.currentLocation.coordinates[0].toFixed(4)}` : 'Current location not set'}</span><button type="button" className="button button-outline" onClick={locate} disabled={locating}><LocateFixed size={14} />{locating ? 'Locating…' : 'Use GPS'}</button></div>
      <label>Preferred language<select value={language} onChange={event => setLanguage(event.target.value)}><option value="en">English</option><option value="hi">हिन्दी · Hindi</option><option value="kn">ಕನ್ನಡ · Kannada</option></select></label>
      <label className="notification-preference"><span><strong>Community notifications</strong><small>Receive nearby hazard and response updates in FloodGuard.</small></span><input type="checkbox" checked={notificationsEnabled} onChange={event => setNotificationsEnabled(event.target.checked)} /></label>
      <label className="notification-preference"><span><strong>SMS notifications</strong><small>Receive messages on your verified mobile when delivery is configured.</small></span><input type="checkbox" checked={smsNotificationsEnabled} onChange={event => setSmsNotificationsEnabled(event.target.checked)} /></label>
      <label className="notification-preference"><span><strong>WhatsApp consent</strong><small>Choose whether FloodGuard may send a one-time welcome message and flood alerts when the service is configured.</small></span><input type="checkbox" checked={whatsappConsent} onChange={event => { setWhatsappConsent(event.target.checked); if (!event.target.checked) setWhatsappNotificationsEnabled(false); }} /></label>
      {whatsappConsent && <label className="notification-preference"><span><strong>WhatsApp alerts</strong><small>Opt in to WhatsApp emergency notifications.</small></span><input type="checkbox" checked={whatsappNotificationsEnabled} onChange={event => setWhatsappNotificationsEnabled(event.target.checked)} /></label>}
      {error && <div className="error-banner"><AlertTriangle size={16} />{error}</div>}
      <div className="form-footer"><span><Shield size={15} />{roles[user.role]}</span><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save preferences'}</button></div>
    </form>
  </Modal>;
}

function Ganga({ open, onClose, language = 'en' }) {
  const [messages, setMessages] = useState([{ role: 'assistant', text: 'Hi, I’m Ganga. I can help you understand FloodGuard and share general flood-safety guidance. For an immediate emergency, contact your local emergency services.' }]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const recordingTimeoutRef = useRef(null);
  const [recording, setRecording] = useState(false);
  const [startingRecording, setStartingRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  useEffect(() => () => {
    clearTimeout(recordingTimeoutRef.current);
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      recorder.stop();
    }
    streamRef.current?.getTracks().forEach(track => track.stop());
  }, []);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, open]);
  const toggleRecording = async () => {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError('Voice recording is not supported in this browser. Use a current browser over HTTPS or type your question.');
      return;
    }
    setStartingRecording(true);
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const supportedType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(type => window.MediaRecorder.isTypeSupported(type));
      const recorder = new window.MediaRecorder(stream, supportedType ? { mimeType: supportedType } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = event => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onerror = () => setError('The microphone recording failed. Please try again or type your question.');
      recorder.onstop = async () => {
        clearTimeout(recordingTimeoutRef.current);
        setRecording(false);
        stream.getTracks().forEach(track => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        const audio = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (!audio.size) {
          setError('No audio was recorded. Try again or type your question.');
          return;
        }
        const formData = new FormData();
        const extension = audio.type.includes('mp4') ? 'mp4' : audio.type.includes('ogg') ? 'ogg' : 'webm';
        formData.append('audio', audio, `ganga-voice.${extension}`);
        formData.append('language', language);
        setTranscribing(true);
        try {
          const result = await api('/ganga/transcribe', { method: 'POST', body: formData });
          setInput(value => [value.trim(), result.transcript].filter(Boolean).join(' '));
          setError('');
        } catch (reason) { setError(reason.message); }
        finally { setTranscribing(false); }
      };
      recorder.start();
      setRecording(true);
      recordingTimeoutRef.current = setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, 30000);
    } catch (reason) {
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      setError(reason.name === 'NotAllowedError'
        ? 'Microphone access was denied. Allow microphone access in your browser settings.'
        : reason.name === 'NotFoundError'
          ? 'No microphone was found. Connect a microphone or type your question.'
          : 'Could not start microphone recording. Check browser permissions and try again.');
    } finally {
      setStartingRecording(false);
    }
  };
  const send = async text => {
    const message = (text || input).trim();
    if (!message || busy) return;
    const previous = messages;
    const updated = [...previous, { role: 'user', text: message }];
    setMessages(updated); setInput(''); setError(''); setBusy(true);
    try {
      const history = previous.slice(-8).filter(item => item.role !== 'assistant' || !item.text.startsWith('Hi, I’m Ganga')).map(item => ({ role: item.role === 'assistant' ? 'model' : 'user', text: item.text }));
      const result = await api('/ganga', { method: 'POST', body: JSON.stringify({ message, history }) });
      setMessages(items => [...items, { role: 'assistant', text: result.answer }]);
    } catch (reason) { setError(reason.message); }
    finally { setBusy(false); }
  };
  return <><button className="ganga-launcher" onClick={onClose} aria-label={open ? 'Close Ganga assistant' : 'Open Ganga assistant'}><span className="ganga-bubble"><Sparkles size={20} /></span><span>Ask Ganga</span></button>
    {open && <section className="ganga-panel" aria-label="Ganga AI assistant">
      <div className="ganga-header"><span className="ganga-avatar"><Waves size={19} /></span><span><strong>Ganga</strong><small>Your flood information assistant</small></span><button className="icon-button" aria-label="Close Ganga" onClick={onClose}><X size={18} /></button></div>
      <div className="ganga-disclaimer"><Info size={14} />General guidance only. Follow official local advisories.</div>
      <div className="ganga-messages">{messages.map((item, index) => <div key={index} className={`ganga-message ${item.role}`}>{item.text}</div>)}{busy && <div className="ganga-message assistant"><span className="typing"><i /><i /><i /></span></div>}<div ref={bottomRef} /></div>
      {messages.length === 1 && <div className="ganga-prompts">{['How do I report a flood?', 'What should I pack to evacuate?'].map(item => <button key={item} onClick={() => send(item)}>{item}<ArrowRight size={13} /></button>)}</div>}
      {error && <p className="ganga-error">{error}</p>}
      <small className="ganga-voice-note">Voice audio is sent to Ganga for transcription. Review it before sending.</small>
      <form className="ganga-compose" onSubmit={event => { event.preventDefault(); send(); }}><input aria-label="Message Ganga" placeholder={recording ? 'Recording… tap mic to stop' : transcribing ? 'Transcribing…' : startingRecording ? 'Starting microphone…' : 'Ask Ganga a question…'} value={input} onChange={event => setInput(event.target.value)} /><button type="button" className={`icon-button voice-button${recording ? ' listening' : ''}`} aria-label={recording ? 'Stop voice recording' : 'Start voice recording'} aria-pressed={recording} onClick={toggleRecording} disabled={busy || transcribing || startingRecording}>{recording ? <MicOff size={17} /> : <Mic size={17} />}</button><button className="icon-button send-button" aria-label="Send message" disabled={busy || transcribing || !input.trim()}><Send size={17} /></button></form>
    </section>}
  </>;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [publicRoute, setPublicRoute] = useState(readPublicRoute);
  const [page, setPage] = useState('overview');
  const [reports, setReports] = useState([]);
  const [requests, setRequests] = useState([]);
  const [team, setTeam] = useState([]);
  const [shelters, setShelters] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [summary, setSummary] = useState(null);
  const [citizenHistory, setCitizenHistory] = useState(null);
  const [pendingAccounts, setPendingAccounts] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportModal, setReportModal] = useState(false);
  const [aidModal, setAidModal] = useState(false);
  const [profileModal, setProfileModal] = useState(false);
  const [gangaOpen, setGangaOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [query, setQuery] = useState('');
  const [filterSeverity, setFilterSeverity] = useState('All levels');

  useEffect(() => {
    api('/auth/me').then(result => setUser(result.user)).catch(() => setUser(null)).finally(() => setAuthLoading(false));
  }, []);
  useEffect(() => {
    if (authLoading) return;
    const [route, requestedRole] = window.location.hash.replace(/^#\/?/, '').split('/');
    if (user) {
      if (route !== 'dashboard' || requestedRole !== user.role) {
        setPage('overview');
        window.location.hash = `#/dashboard/${user.role}`;
      }
      return;
    }
    if (route === 'dashboard') {
      const loginRole = ['authority', 'responder'].includes(requestedRole) ? requestedRole : 'citizen';
      window.location.hash = `#/login/${loginRole}`;
    }
  }, [authLoading, publicRoute.page, publicRoute.role, user]);
  useEffect(() => {
    const syncRoute = () => setPublicRoute(readPublicRoute());
    window.addEventListener('hashchange', syncRoute);
    return () => window.removeEventListener('hashchange', syncRoute);
  }, []);
  useEffect(() => { setMenuOpen(false); setGangaOpen(false); }, [user?.id]);
  useEffect(() => {
    document.body.classList.add('scroll-reveal-ready');
    return () => document.body.classList.remove('scroll-reveal-ready');
  }, []);
  useEffect(() => {
    const targets = document.querySelectorAll([
      '.public-site main > *',
      '.public-site main > section',
      '.public-site main > div > section',
      '.public-site main > div > article',
      '.public-site main > div > div',
      '.role-login-page > *',
      '.role-dashboard > *',
      '.auth-story-content',
      '.auth-card',
      '.content-wrap > section',
      '.content-wrap > .stats-grid',
      '.content-wrap > .overview-grid > section',
      '.content-wrap > .panel',
      '.content-wrap > .impact-grid > article',
      '.content-wrap > .impact-stat-grid > article'
    ].join(','));
    targets.forEach(target => target.classList.add('scroll-reveal-target'));
    if (!('IntersectionObserver' in window)) {
      targets.forEach(target => target.classList.add('is-visible'));
      return () => targets.forEach(target => target.classList.remove('scroll-reveal-target', 'is-visible'));
    }
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => entry.target.classList.toggle('is-visible', entry.isIntersecting));
    }, { threshold: 0.12 });
    targets.forEach(target => observer.observe(target));
    return () => {
      observer.disconnect();
      targets.forEach(target => target.classList.remove('scroll-reveal-target', 'is-visible'));
    };
  }, [publicRoute.page, user?.id, page]);

  const navigatePublic = useCallback((nextPage, role) => {
    const nextHash = `#/${nextPage}${role ? `/${role}` : ''}`;
    if (window.location.hash === nextHash) setPublicRoute(readPublicRoute());
    else window.location.hash = nextHash;
  }, []);
  const notify = useCallback(message => { setToast(message); window.setTimeout(() => setToast(''), 3500); }, []);
  const refresh = useCallback(async (quiet = false) => {
    if (!user) return;
    if (!quiet) setBusy(true);
    try {
      const [reportData, aidData, shelterData, alertData, dashboard, teamData] = await Promise.all([
        api('/reports'), api('/assistance'), api('/shelters'), api('/alerts'), api('/dashboard'),
        user.role === 'authority' ? api('/team') : Promise.resolve({ members: [] })
      ]);
      setReports(reportData.reports); setRequests(aidData.requests); setShelters(shelterData.shelters); setAlerts(alertData.alerts); setSummary(dashboard); setTeam(teamData.members); setLoadError('');
    } catch (reason) { setLoadError(reason.message); }
    finally { if (!quiet) setBusy(false); }
  }, [user]);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (!user) return;
    const timer = window.setInterval(() => refresh(true), 20000);
    return () => window.clearInterval(timer);
  }, [refresh, user]);
  useEffect(() => {
    if (user?.role !== 'citizen' || page !== 'history') return;
    api('/citizen/history').then(setCitizenHistory).catch(reason => setLoadError(reason.message));
  }, [user, page, reports, requests]);
  const refreshPendingAccounts = useCallback(async () => {
    if (user?.role !== 'authority') return;
    try { const result = await api('/authority/accounts/pending'); setPendingAccounts(result.accounts); }
    catch (reason) { setLoadError(reason.message); }
  }, [user]);
  useEffect(() => {
    if (user?.role === 'authority' && page === 'approvals') refreshPendingAccounts();
  }, [user, page, refreshPendingAccounts]);

  const logout = async () => {
    try { await api('/auth/logout', { method: 'POST' }); setUser(null); setReports([]); setRequests([]); setShelters([]); setAlerts([]); setSummary(null); navigatePublic('home'); }
    catch (reason) { notify(`Could not sign out: ${reason.message}`); }
  };
  const changeReview = async (id, status) => {
    try { await api(`/reports/${id}/review`, { method: 'PATCH', body: JSON.stringify({ status }) }); await refresh(true); notify(`Report marked ${status.toLowerCase()}.`); }
    catch (reason) { notify(reason.message); }
  };
  const confirmReport = async (id, direction) => {
    try { await api(`/reports/${id}/confirm`, { method: 'POST', body: JSON.stringify({ direction }) }); await refresh(true); notify('Thanks for confirming a local observation.'); }
    catch (reason) { notify(reason.message); }
  };
  const updateAssistance = async (id, status) => {
    try { await api(`/assistance/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); await refresh(true); notify(`Assistance request ${status.toLowerCase()}.`); }
    catch (reason) { notify(reason.message); }
  };
  const assignAssistance = async (id, assigneeId) => {
    try { await api(`/assistance/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'Assigned', assigneeId }) }); await refresh(true); notify('Assistance request assigned to the selected responder.'); }
    catch (reason) { notify(reason.message); }
  };
  const decideAccount = async (id, status) => {
    try {
      await api(`/authority/accounts/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      await refreshPendingAccounts();
      await refresh(true);
      notify(status === 'Active' ? 'Account approved.' : 'Account rejected.');
    } catch (reason) { notify(reason.message); }
  };
  const visibleNav = navItems.filter(item => item.roles.includes(user?.role));
  const activePage = visibleNav.some(item => item.id === page) ? page : 'overview';
  const filteredReports = useMemo(() => reports.filter(report => {
    const matchesText = !query || `${report.locationName} ${report.description} ${report.severity}`.toLowerCase().includes(query.toLowerCase());
    const matchesSeverity = filterSeverity === 'All levels' || report.severity === filterSeverity;
    return matchesText && matchesSeverity;
  }), [reports, query, filterSeverity]);

  if (authLoading) return <div className="loading-screen"><span className="loading-mark"><Droplets /></span><p>Getting your local picture…</p></div>;
  if (!user) {
    let publicPage = <PublicHome />;
    if (publicRoute.page === 'about') publicPage = <PublicAbout />;
    else if (publicContentPages.includes(publicRoute.page)) publicPage = <PublicImpactPage page={publicRoute.page} />;
    else if (publicRoute.page === 'dashboard') publicPage = <AuthPage key={`dashboard-login-${publicRoute.role || 'citizen'}`} onAuth={setUser} initialMode="login" initialRole={publicRoute.role || 'citizen'} />;
    else if (publicRoute.page === 'login' && publicRoute.role) publicPage = <AuthPage key={`login-${publicRoute.role}`} onAuth={setUser} initialMode="login" initialRole={publicRoute.role} />;
    else if (publicRoute.page === 'login') publicPage = <LoginRolePage />;
    else if (publicRoute.page === 'register') publicPage = <AuthPage key={`register-${publicRoute.role || 'citizen'}`} onAuth={setUser} initialMode="register" initialRole={publicRoute.role || 'citizen'} />;
    return <PageTransitionWrapper routeKey={`${publicRoute.page}-${publicRoute.role || ''}`}>{publicPage}</PageTransitionWrapper>;
  }

  const copy = roleCopy[user.role] || roleCopy.citizen;
  const highReports = reports.filter(item => !item.isDemo && ['High', 'Severe'].includes(item.severity) && item.status !== 'Resolved').length;
  const pendingReports = reports.filter(item => !item.isDemo && item.status === 'Pending').length;
  const freshReports = reports.filter(item => !item.isDemo && (Date.now() - new Date(item.createdAt).getTime()) < 6 * 3600000);
  const pageNames = Object.fromEntries(navItems.filter(item => item.roles.includes(user.role)).map(item => [item.id, item.label]));

  return <>
    <AppLayout
      user={user}
      roles={roles}
      visibleNav={visibleNav}
      activePage={activePage}
      pageName={pageNames[activePage]}
      alertCount={alerts.filter(alert => !alert.isDemo).length}
      menuOpen={menuOpen}
      onMenuToggle={setMenuOpen}
      onNavigate={setPage}
      onOpenProfile={() => setProfileModal(true)}
      onLogout={logout}
    >
      {loadError && <div className="load-banner"><AlertTriangle size={17} /><span>{loadError}. Check the API and MongoDB connection.</span><button onClick={() => refresh()}>Retry</button></div>}
      <PageTransitionWrapper routeKey={`${user.id}-${activePage}`}>
        <div>
          {activePage === 'overview' && user.role === 'citizen' && <Suspense fallback={<div className="role-map-loading" role="status">Loading citizen dashboard…</div>}><CitizenDashboard user={user} reports={reports} assistanceRequests={requests} shelters={shelters} onRequestAssistance={() => setAidModal(true)} /></Suspense>}
          {activePage === 'overview' && user.role === 'authority' && <Suspense fallback={<div className="role-map-loading" role="status">Loading authority dashboard…</div>}><AuthorityDashboard user={user} reports={reports} assistanceRequests={requests} shelters={shelters} onBroadcast={() => refresh(true)} /></Suspense>}
          {activePage === 'overview' && user.role === 'responder' && <Suspense fallback={<div className="role-map-loading" role="status">Loading responder dashboard…</div>}><ResponderDashboard user={user} reports={reports} assistanceRequests={requests} shelters={shelters} onUpdateAssistance={updateAssistance} /></Suspense>}
          {activePage === 'overview' && user.role === 'volunteer' && <DashboardPage><Overview user={user} copy={copy} summary={summary} reports={reports} requests={requests} alerts={alerts} shelters={shelters} highReports={highReports} pendingReports={pendingReports} freshReports={freshReports} busy={busy} onNavigate={setPage} onReport={() => setReportModal(true)} onAssistance={() => setPage('assistance')} onReview={changeReview} onConfirm={confirmReport} /></DashboardPage>}
          {activePage === 'simulation' && <SimulationPage />}
          {activePage === 'reports' && <ReportsPage user={user} reports={filteredReports} allCount={reports.length} query={query} setQuery={setQuery} filterSeverity={filterSeverity} setFilterSeverity={setFilterSeverity} onReport={() => setReportModal(true)} onConfirm={confirmReport} onReview={changeReview} />}
          {activePage === 'map' && <div className="role-dashboard"><RoleDashboardMap user={user} reports={reports} assistanceRequests={requests} shelters={shelters} /></div>}
          {activePage === 'assistance' && <AssistancePage user={user} requests={requests} team={team} onRequest={() => setAidModal(true)} onUpdate={updateAssistance} onAssign={assignAssistance} />}
          {activePage === 'shelters' && <SheltersPage shelters={shelters} user={user} onCreated={() => refresh(true)} notify={notify} />}
          {activePage === 'alerts' && <AlertsPage alerts={alerts} user={user} onCreated={() => refresh(true)} notify={notify} onSOS={() => setReportModal(true)} onAssistance={() => setAidModal(true)} />}
          {activePage === 'history' && <CitizenHistoryPage history={citizenHistory} />}
          {activePage === 'approvals' && <AccountApprovalsPage accounts={pendingAccounts} onDecision={decideAccount} busy={busy} />}
          {activePage === 'assignments' && <RoleWorkList title="Rescue assignments" description="Review assistance requests assigned to your responder account and update their operation status." items={requests.filter(item => String(item.assignee?._id || item.assignee || '') === user.id)} itemLabel="assignment" onUpdate={updateAssistance} />}
          {activePage === 'tasks' && <RoleWorkList title="Volunteer tasks" description="Review open local assistance tasks, accept work you can safely perform, and update progress." items={requests.filter(item => !item.isDemo && (item.status === 'Pending' || String(item.assignee?._id || item.assignee || '') === user.id))} itemLabel="task" onUpdate={updateAssistance} />}
          {activePage === 'operations' && <OperationsPage user={user} reports={reports} requests={requests} team={team} shelters={shelters} alerts={alerts} onReview={changeReview} onUpdate={updateAssistance} onAssign={assignAssistance} onNavigate={setPage} />}
        </div>
      </PageTransitionWrapper>
    </AppLayout>
    <Ganga open={gangaOpen} onClose={() => setGangaOpen(!gangaOpen)} language={user?.language} />
    {reportModal && <ReportModal onClose={() => setReportModal(false)} onCreated={() => refresh(true)} notify={notify} />}
    {aidModal && <AssistanceModal onClose={() => setAidModal(false)} onCreated={() => refresh(true)} notify={notify} />}
    {profileModal && <ProfileModal user={user} onClose={() => setProfileModal(false)} onSaved={setUser} notify={notify} />}
    {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
  </>;
}

function PageHeading({ eyebrow, title, description, action }) {
  return <div className="page-heading"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>;
}

function AnimatedMetric({ value }) {
  const numericValue = Number(value);
  const hasNumericValue = value !== null && value !== undefined && String(value).trim() !== '' && Number.isFinite(numericValue);
  const counter = useSpring(0, { stiffness: 260, damping: 24 });
  const display = useTransform(counter, current => Math.round(current).toLocaleString());
  useEffect(() => {
    if (hasNumericValue) counter.set(numericValue);
  }, [counter, hasNumericValue, numericValue]);
  return <motion.strong data-metric>{hasNumericValue ? display : String(value ?? '—')}</motion.strong>;
}

function StatCard({ icon: Icon, label, value, note, tone = 'blue', trend }) {
  return <StaggerItem><TacticalCard as="article" className="stat-card"><div className={`stat-icon ${tone}`}><Icon size={19} /></div><div className="stat-copy"><span>{label}</span><AnimatedMetric value={value} /><small>{trend && <span className={`trend ${trend === 'up' ? 'trend-up' : 'trend-down'}`}>{trend === 'up' ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}</span>}{note}</small></div></TacticalCard></StaggerItem>;
}

function Overview({ user, copy, summary, reports, requests, alerts, shelters, highReports, pendingReports, freshReports, busy, onNavigate, onReport, onAssistance, onReview, onConfirm }) {
  const pendingReview = reports.filter(report => !report.isDemo && report.status === 'Pending').slice(0, 4);
  const isAuthority = user.role === 'authority';
  const isResident = user.role === 'citizen';
  const canProvideAssistance = ['responder', 'volunteer'].includes(user.role);
  return <div className="content-wrap">
    <section className="welcome-strip"><div><span className="eyebrow"><span className="live-dot" /> {copy.welcome}</span><h1>{copy.title}</h1><p>{copy.subtitle}</p></div>{isResident && <button className="button button-white" onClick={onReport}><Plus size={17} /> Report flooding</button>}<div className="welcome-deco"><span /><span /><Waves size={115} /></div></section>
    <StaggerContainer className="stats-grid">
      {isAuthority ? <>
        <StatCard icon={Waves} label="Community reports" value={summary?.reports ?? '—'} note={`${freshReports.length} recent observations`} tone="blue" />
        <StatCard icon={FileCheck2} label="Awaiting review" value={pendingReports} note="Reports need authority review" tone="orange" />
        <StatCard icon={ShieldAlert} label="Elevated risk reports" value={highReports} note="High or severe, not resolved" tone="mint" />
        <StatCard icon={Shield} label="Open safe shelters" value={summary?.openShelters ?? '—'} note="Availability may change" tone="purple" />
      </> : <>
        <StatCard icon={HeartHandshake} label={canProvideAssistance ? 'Open assistance tasks' : 'People needing support'} value={requests.filter(item => !item.isDemo && !['Completed', 'Cancelled'].includes(item.status)).length} note={canProvideAssistance ? 'Review and support local requests' : 'Open assistance requests'} tone="mint" />
        <StatCard icon={Shield} label="Open safe shelters" value={summary?.openShelters ?? '—'} note="Availability may change" tone="purple" />
        <StatCard icon={Bell} label="Local alerts" value={alerts.filter(item => !item.isDemo).length} note="Check official guidance" tone="blue" />
      </>}
    </StaggerContainer>
    <div className="overview-grid">
      <TacticalCard as="section" className="panel map-preview-panel"><div className="panel-heading"><div><span className="eyebrow">YOUR AREA</span><h2>Flood activity map</h2></div><button className="text-button" onClick={() => onNavigate('map')}>Open map <ArrowRight size={15} /></button></div><MapCanvas reports={reports} shelters={shelters} version={0} /><div className="map-preview-footer"><span><i className="map-legend-dot severe" /> Higher risk</span><span><i className="map-legend-dot moderate" /> Moderate</span><span><i className="map-legend-dot low" /> Lower risk</span><small>{reports.filter(item => !item.isDemo).length} live observations</small></div></TacticalCard>
      <TacticalCard as="section" className="panel quick-actions-panel"><div className="panel-heading"><div><span className="eyebrow">HERE FOR EACH OTHER</span><h2>Quick actions</h2></div><span className="panel-heading-mark"><HeartHandshake size={18} /></span></div>
        {isResident && <button className="quick-action" onClick={onReport}><span className="action-icon blue"><Waves size={18} /></span><span><strong>Share a flood observation</strong><small>Send a local water-level update</small></span><ArrowRight size={16} /></button>}
        {isResident && <button className="quick-action" onClick={onAssistance}><span className="action-icon coral"><Siren size={18} /></span><span><strong>Request assistance</strong><small>Connect with local response teams</small></span><ArrowRight size={16} /></button>}
        {canProvideAssistance && <button className="quick-action" onClick={onAssistance}><span className="action-icon coral"><HeartHandshake size={18} /></span><span><strong>Provide assistance</strong><small>Review open requests and response tasks</small></span><ArrowRight size={16} /></button>}
        {isAuthority && <button className="quick-action" onClick={() => onNavigate('operations')}><span className="action-icon blue"><Activity size={18} /></span><span><strong>Review response desk</strong><small>View reports awaiting review and active requests</small></span><ArrowRight size={16} /></button>}
        {user.role !== 'authority' && <button className="quick-action" onClick={() => onNavigate('shelters')}><span className="action-icon green"><Shield size={18} /></span><span><strong>Find a safe shelter</strong><small>Check nearby relief centres</small></span><ArrowRight size={16} /></button>}
        <div className="safety-note"><Info size={16} /><span><strong>In immediate danger?</strong> Contact your local emergency services now.</span></div>
      </TacticalCard>
      {isAuthority && <TacticalCard as="section" className="panel recent-panel"><div className="panel-heading"><div><span className="eyebrow">AUTHORITY REVIEW</span><h2>Flood reports awaiting review</h2></div><button className="text-button" onClick={() => onNavigate('reports')}>Open reports <ArrowRight size={15} /></button></div>
        {pendingReview.length ? <div className="report-list compact">{pendingReview.map(item => <ReportRow key={item._id} report={item} user={user} onConfirm={onConfirm} onReview={onReview} compact />)}</div> : <EmptyState icon={CheckCircle2} title="Review queue is clear" text="New reports awaiting review will appear here." />}
      </TacticalCard>}
      <TacticalCard as="section" className="panel community-panel"><div className="panel-heading"><div><span className="eyebrow">STAY IN THE LOOP</span><h2>Local updates</h2></div><button className="icon-button" aria-label="Refresh updates" onClick={() => window.location.reload()}><RefreshCw size={16} /></button></div>
        {alerts.length ? alerts.slice(0, 2).map(alert => <AlertRow key={alert._id} alert={alert} />) : <div className="quiet-state"><span className="quiet-icon"><Radio size={18} /></span><span><strong>All quiet right now</strong><small>New local alerts will show up here.</small></span></div>}
        {isAuthority && <div className="community-foot"><Users size={17} /><span><strong>{reports.reduce((sum, item) => sum + (item.confirmationCount || 0), 0)}</strong> community confirmations</span></div>}
      </TacticalCard>
    </div>
    {busy && <span className="background-sync">Syncing latest updates…</span>}
  </div>;
}

function EmptyState({ icon: Icon, title, text, action }) {
  return <div className="empty-state"><span className="empty-icon"><Icon size={22} /></span><strong>{title}</strong><p>{text}</p>{action}</div>;
}

function StatusTag({ children, tone }) { return <span className={`status-tag ${tone || String(children).toLowerCase().replaceAll(' ', '-')}`}>{children}</span>; }

function ReportRow({ report, user, onConfirm, onReview, compact = false }) {
  const [busy, setBusy] = useState(false);
  const ageMinutes = Math.max(0, Math.floor((Date.now() - new Date(report.createdAt).getTime()) / 60000));
  const time = ageMinutes < 60 ? `${Math.max(1, ageMinutes)} min ago` : ageMinutes < 1440 ? `${Math.floor(ageMinutes / 60)} hr ago` : new Date(report.createdAt).toLocaleDateString();
  const confirm = async direction => { setBusy(true); await onConfirm(report._id, direction); setBusy(false); };
  const coords = report.location?.coordinates || [];
  return <article className={`report-row ${compact ? 'compact-row' : ''}`}>
    {report.mediaUrl ? <div className="report-thumb">{report.mediaType === 'image' ? <img src={mediaUrl(report.mediaUrl)} alt="Evidence attached to flood report" loading="lazy" /> : <span><Waves size={20} /></span>}</div> : <div className={`report-level-icon ${severityClass[report.severity]}`}><Waves size={19} /></div>}
    <div className="report-main"><div className="report-row-title"><strong>{report.locationName || 'Reported location'}</strong>{report.isDemo && <StatusTag tone="moderate">DEMO DATA</StatusTag>}<StatusTag tone={severityClass[report.severity]}>{report.severity}</StatusTag></div><p>{report.description}</p><div className="report-meta"><span><Clock3 size={13} />{time}</span>{coords.length === 2 && <span><MapPin size={13} />{coords[1].toFixed(3)}, {coords[0].toFixed(3)}</span>}{report.reporter?.name && <span><Users size={13} />{report.reporter.name}</span>}</div>
      {!compact && <div className="report-insight"><span className="credibility-dot" /><span><strong>{report.credibility ?? 0}% credibility</strong><small>{report.aiAssessment || 'AI screening not run'} · {report.confirmationCount || 0} community confirmations</small></span><span className="fresh-label"><i /> {ageMinutes > 720 ? 'May be outdated' : 'Recent'}</span></div>}
      {report.duplicateOf && <div className="duplicate-warning"><AlertTriangle size={13} />Exact image match found on another report; authority review recommended.</div>}
      {!report.isDemo && user.role === 'authority' && report.status === 'Pending' && <div className="review-actions"><button className="button button-soft" disabled={busy} onClick={() => onReview(report._id, 'Verified')}><Check size={14} /> Verify</button><button className="button button-danger-soft" disabled={busy} onClick={() => onReview(report._id, 'Rejected')}>Flag for review</button></div>}
      {!compact && !report.isDemo && user.role !== 'authority' && report.reporter?._id !== user.id && report.status !== 'Rejected' && <div className="confirm-actions"><span>What are you seeing?</span><button disabled={busy} onClick={() => confirm('rising')}><ArrowUpRight size={14} /> Rising</button><button disabled={busy} onClick={() => confirm('falling')}><ArrowDownRight size={14} /> Falling</button><button disabled={busy} onClick={() => confirm('unchanged')}><Check size={14} /> Unchanged</button></div>}
    </div>
    <div className="report-row-side"><StatusTag>{report.status || 'Pending'}</StatusTag><span className="report-code">FG-{String(report._id).slice(-6).toUpperCase()}</span></div>
  </article>;
}

function ReportsPage({ user, reports, allCount, query, setQuery, filterSeverity, setFilterSeverity, onReport, onConfirm, onReview }) {
  return <div className="content-wrap"><PageHeading eyebrow="COMMUNITY EVIDENCE" title="Flood reports" description="Time-stamped local observations. Community reports can be helpful, but may be incomplete or outdated." action={<button className="button button-primary" onClick={onReport}><Plus size={17} /> Share a report</button>} />
    <div className="report-tools"><label className="search-field"><Search size={17} /><input placeholder="Search reports or locations" value={query} onChange={event => setQuery(event.target.value)} /><kbd>⌘ K</kbd></label><label className="filter-field"><Filter size={16} /><select value={filterSeverity} onChange={event => setFilterSeverity(event.target.value)}><option>All levels</option>{Object.keys(severityClass).map(level => <option key={level}>{level}</option>)}</select><ChevronDown size={15} /></label><span className="result-count">Showing {reports.length} of {allCount}</span></div>
    {reports.length ? <div className="panel report-feed"><div className="feed-header"><span><Radio size={15} /> Community feed</span><span><span className="live-dot" /> Reports update automatically</span></div>{reports.map(report => <ReportRow key={report._id} report={report} user={user} onConfirm={onConfirm} onReview={onReview} />)}</div> : <div className="panel"><EmptyState icon={Waves} title="No matching reports" text="Try changing the search or severity filter, or share a fresh observation." action={<button className="button button-outline" onClick={onReport}><Plus size={15} /> Share a report</button>} /></div>}
  </div>;
}

function MapCanvas({ reports, shelters, version, currentLocation, onLocation }) {
  const validReports = reports.filter(item => !item.isDemo && item.location?.coordinates?.length === 2 && item.location.coordinates.every(Number.isFinite));
  const validShelters = shelters.filter(item => !item.isDemo && item.location?.coordinates?.length === 2 && item.location.coordinates.every(Number.isFinite));
  const allCoords = [...validReports.map(item => item.location.coordinates), ...validShelters.map(item => item.location.coordinates)];
  const center = currentLocation || (allCoords.length ? [allCoords[0][1], allCoords[0][0]] : [12.9716, 77.5946]);
  return <MapContainer center={center} zoom={12} scrollWheelZoom={false} className="leaflet-map" key={`flood-map-${version}`}><MapResize version={version} /><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />{validReports.map(report => <Marker key={report._id} position={[report.location.coordinates[1], report.location.coordinates[0]]} icon={iconMarker(report.severity)}><Popup><strong>{report.locationName}</strong><br />{report.severity} water level · {report.status}<br />{report.description}</Popup></Marker>)}{validShelters.map(shelter => <Marker key={shelter._id} position={[shelter.location.coordinates[1], shelter.location.coordinates[0]]} icon={iconMarker('Low', true)}><Popup><strong>{shelter.name}</strong><br />{shelter.status} · {shelter.occupancy || 0}/{shelter.capacity} places</Popup></Marker>)}{currentLocation && <><Circle center={currentLocation} radius={350} pathOptions={{ color: '#3386d6', fillColor: '#3386d6', fillOpacity: 0.13 }} /><Marker position={currentLocation} icon={L.divIcon({ className: 'map-pin-wrap', html: '<span class="user-map-pin"></span>', iconSize: [20, 20], iconAnchor: [10, 10] })}><Popup>Your current location</Popup></Marker></>}{onLocation && null}</MapContainer>;
}

function AssistancePage({ user, requests, team, onRequest, onUpdate, onAssign }) {
  const isResident = user.role === 'citizen';
  const visible = isResident
    ? requests.filter(item => item.requester?._id === user.id || item.requester === user.id)
    : requests.filter(item => item.status === 'Pending' && !item.assignee || String(item.assignee?._id || item.assignee || '') === user.id);
  const title = isResident ? 'Get assistance' : 'Provide assistance';
  const description = isResident
    ? 'Review your local assistance requests and follow their response status.'
    : 'Review open assistance requests, accept work you can safely perform, and update progress.';
  return <div className="content-wrap"><PageHeading eyebrow="LOCAL RESPONSE NETWORK" title={title} description={description} action={isResident && <button className="button button-primary" onClick={onRequest}><Plus size={17} /> Request assistance</button>} />
    <div className="assistance-note"><HeartHandshake size={18} /><span><strong>Is someone in immediate danger?</strong> Call your local emergency service first. FloodGuard can help coordinate community follow-up, but it is not an emergency dispatch service.</span></div>
    <div className="panel request-list">{visible.length ? visible.map(request => <AssistanceRow key={request._id} request={request} role={user.role} team={team} onUpdate={onUpdate} onAssign={onAssign} />) : <EmptyState icon={HeartHandshake} title={isResident ? 'No assistance requests yet' : 'No open assistance tasks'} text={isResident ? 'Your requests will appear here after you contact local response teams.' : 'New open requests will appear here when the community needs support.'} action={isResident && <button className="button button-outline" onClick={onRequest}><Plus size={15} /> Create a request</button>} />}</div>
  </div>;
}

function AssistanceRow({ request, role, team = [], onUpdate, onAssign }) {
  const coords = request.location?.coordinates || [];
  const canRespond = ['responder', 'volunteer'].includes(role);
  return <article className="assistance-row">
    <div className={`assistance-priority ${request.priority === 'Urgent' ? 'urgent' : ''}`}><HeartHandshake size={20} /></div>
    <div className="assistance-body">
      <div className="request-title"><strong>{request.locationName || 'Assistance requested'}</strong>{request.isDemo && <StatusTag tone="moderate">DEMO DATA</StatusTag>}<StatusTag tone={request.priority === 'Urgent' ? 'severe' : 'moderate'}>{request.priority}</StatusTag><StatusTag>{request.status}</StatusTag></div>
      <p>{request.description}</p>
      <div className="request-tags">{(request.needs || []).map(need => <span key={need}>{need}</span>)}{coords.length === 2 && <span><MapPin size={13} />{coords[1].toFixed(3)}, {coords[0].toFixed(3)}</span>}<span><Users size={13} />{request.peopleCount} {request.peopleCount === 1 ? 'person' : 'people'}</span>{request.requester?.name && <span>Requested by {request.requester.name}</span>}</div>
      {request.assignee?.name && <div className="assignment-note"><CheckCircle2 size={14} /> Assigned to {request.assignee.name}</div>}
    </div>
    <div className="assistance-actions">
      {!request.isDemo && role === 'authority' && request.status === 'Pending' && <select aria-label="Assign request to responder" defaultValue="" onChange={event => event.target.value && onAssign(request._id, event.target.value)}><option value="" disabled>Assign to…</option>{team.map(member => <option value={member.id} key={member.id}>{member.name} · {roles[member.role]}</option>)}</select>}
      {!request.isDemo && canRespond && ['Pending', 'Assigned'].includes(request.status) && <><button className="button button-primary" onClick={() => onUpdate(request._id, 'Accepted')}>Accept assignment</button><button className="button button-outline" onClick={() => onUpdate(request._id, 'Rejected')}>Decline</button></>}
      {!request.isDemo && ['authority', 'responder', 'volunteer'].includes(role) && request.status === 'Accepted' && <button className="button button-outline" onClick={() => onUpdate(request._id, 'In Progress')}>Start response</button>}
      {!request.isDemo && ['authority', 'responder', 'volunteer'].includes(role) && request.status === 'In Progress' && <button className="button button-outline" onClick={() => onUpdate(request._id, 'Completed')}>Mark completed</button>}
      {!request.isDemo && role === 'authority' && !['Completed', 'Cancelled'].includes(request.status) && <button className="button button-danger-soft" onClick={() => onUpdate(request._id, 'Cancelled')}>Cancel</button>}
    </div>
  </article>;
}

function SheltersPage({ shelters, user, onCreated, notify }) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', address: '', latitude: '', longitude: '', capacity: '', contact: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const addShelter = async event => {
    event.preventDefault(); setError(''); setBusy(true);
    try { await api('/shelters', { method: 'POST', body: JSON.stringify(form) }); await onCreated(); setShowForm(false); setForm({ name: '', address: '', latitude: '', longitude: '', capacity: '', contact: '' }); notify('New relief centre added.'); }
    catch (reason) { setError(reason.message); } finally { setBusy(false); }
  };
  return <div className="content-wrap"><PageHeading eyebrow="SHELTER & RELIEF CENTRES" title="A safer place to go." description="Check the latest listed capacity and contact details. Availability can change; confirm with the centre before travelling." action={user.role === 'authority' && <button className="button button-primary" onClick={() => setShowForm(true)}><Plus size={17} /> Add a shelter</button>} />
    <div className="shelter-info"><Shield size={17} /><span><strong>{shelters.filter(item => !item.isDemo && item.status !== 'Full').length} listed centres</strong> · Sample records are labelled and not real shelters. Confirm availability directly with real centres before travelling.</span></div>
    <div className="shelter-grid">{shelters.length ? shelters.map(shelter => <article className="panel shelter-card" key={shelter._id}><div className="shelter-card-top"><span className="shelter-symbol"><Shield size={19} /></span>{shelter.isDemo && <StatusTag tone="moderate">DEMO DATA</StatusTag>}<StatusTag tone={shelter.status === 'Full' ? 'severe' : shelter.status === 'Limited' ? 'moderate' : 'verified'}>{shelter.status}</StatusTag></div><h2>{shelter.name}</h2><p className="shelter-address"><MapPin size={15} />{shelter.address}</p><div className="capacity-label"><span>Reported occupancy</span><strong>{shelter.occupancy ?? 0}<small> / {shelter.capacity}</small></strong></div><div className="capacity-track"><span style={{ width: `${Math.min(100, shelter.capacity ? (shelter.occupancy / shelter.capacity) * 100 : 0)}%` }} /></div><div className="shelter-footer"><span><Clock3 size={14} />Updated {new Date(shelter.updatedAt || shelter.createdAt || Date.now()).toLocaleDateString()}</span>{shelter.contact && <a href={`tel:${shelter.contact}`}><Navigation size={14} />Contact centre</a>}</div>{user.role === 'authority' && !shelter.isDemo && <button className="text-button shelter-edit" onClick={() => setEditing(shelter)}>Update centre details <ArrowRight size={14} /></button>}</article>) : <div className="panel empty-shelters"><EmptyState icon={Shield} title="No shelters listed yet" text="Relief centre information will appear when it is added by a local authority." /></div>}</div>
    {showForm && <Modal title="Add a relief centre" onClose={() => setShowForm(false)}><form className="modal-form" onSubmit={addShelter}><label>Centre name<input required minLength="2" maxLength="120" value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label><label>Address<input required minLength="2" maxLength="200" value={form.address} onChange={event => setForm({ ...form, address: event.target.value })} /></label><div className="coordinate-grid"><label>Latitude<input required type="number" step="any" min="-90" max="90" value={form.latitude} onChange={event => setForm({ ...form, latitude: event.target.value })} /></label><label>Longitude<input required type="number" step="any" min="-180" max="180" value={form.longitude} onChange={event => setForm({ ...form, longitude: event.target.value })} /></label></div><div className="coordinate-grid"><label>Capacity<input required type="number" min="1" value={form.capacity} onChange={event => setForm({ ...form, capacity: event.target.value })} /></label><label>Contact phone<input value={form.contact} maxLength="40" onChange={event => setForm({ ...form, contact: event.target.value })} /></label></div>{error && <div className="error-banner"><AlertTriangle size={16} />{error}</div>}<div className="form-footer"><span>Authority accounts only</span><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Add centre'}</button></div></form></Modal>}
    {editing && <ShelterEditModal shelter={editing} onClose={() => setEditing(null)} onUpdated={onCreated} notify={notify} />}
  </div>;
}

function ShelterEditModal({ shelter, onClose, onUpdated, notify }) {
  const [form, setForm] = useState({ name: shelter.name, address: shelter.address, contact: shelter.contact || '', capacity: shelter.capacity, occupancy: shelter.occupancy || 0, status: shelter.status });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async event => {
    event.preventDefault(); setBusy(true); setError('');
    try { await api(`/shelters/${shelter._id}`, { method: 'PATCH', body: JSON.stringify(form) }); await onUpdated(); notify('Shelter information updated.'); onClose(); }
    catch (reason) { setError(reason.message); } finally { setBusy(false); }
  };
  return <Modal title="Update shelter details" onClose={onClose}><form className="modal-form" onSubmit={submit}><label>Centre name<input required minLength="2" maxLength="120" value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label><label>Address<input required minLength="2" maxLength="200" value={form.address} onChange={event => setForm({ ...form, address: event.target.value })} /></label><div className="coordinate-grid"><label>Capacity<input required type="number" min="0" max="100000" value={form.capacity} onChange={event => setForm({ ...form, capacity: event.target.value })} /></label><label>Occupancy<input required type="number" min="0" max="100000" value={form.occupancy} onChange={event => setForm({ ...form, occupancy: event.target.value })} /></label></div><div className="coordinate-grid"><label>Availability<select value={form.status} onChange={event => setForm({ ...form, status: event.target.value })}><option>Open</option><option>Limited</option><option>Full</option></select></label><label>Contact phone<input maxLength="40" value={form.contact} onChange={event => setForm({ ...form, contact: event.target.value })} /></label></div>{error && <div className="error-banner"><AlertTriangle size={16} />{error}</div>}<div className="form-footer"><span>Authority accounts only</span><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save updates'}</button></div></form></Modal>;
}

function AlertRow({ alert }) {
  return <article className="alert-row"><span className={`alert-symbol ${severityClass[alert.severity]}`}><AlertTriangle size={17} /></span><div><div className="alert-title"><strong>{alert.title}</strong>{alert.isDemo && <StatusTag tone="moderate">DEMO DATA</StatusTag>}<StatusTag tone={severityClass[alert.severity]}>{alert.severity}</StatusTag>{alert.official ? <StatusTag tone="official">Official</StatusTag> : <StatusTag tone="community">Community</StatusTag>}</div><p>{alert.message}</p><div className="report-meta"><span><MapPin size={13} />{alert.locationName || 'Local area'}</span><span><Clock3 size={13} />{new Date(alert.createdAt).toLocaleString()}</span></div></div></article>;
}

function AlertsPage({ alerts, user, onCreated, notify, onSOS, onAssistance }) {
  const [showForm, setShowForm] = useState(false);
  const [instructionLanguage, setInstructionLanguage] = useState('en');
  const [severityFilter, setSeverityFilter] = useState('All');
  const [form, setForm] = useState({ title: '', message: '', locationName: '', severity: 'Moderate' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const visibleAlerts = alerts.filter(alert => {
    if (severityFilter === 'Critical') return ['High', 'Severe'].includes(alert.severity);
    if (severityFilter === 'Watch') return alert.severity === 'Moderate';
    if (severityFilter === 'Safe') return alert.severity === 'Low';
    return true;
  });
  const severityFilters = [
    { id: 'All', label: 'All', count: alerts.length },
    { id: 'Critical', label: 'Critical', count: alerts.filter(alert => ['High', 'Severe'].includes(alert.severity)).length },
    { id: 'Watch', label: 'Watch', count: alerts.filter(alert => alert.severity === 'Moderate').length },
    { id: 'Safe', label: 'Safe', count: alerts.filter(alert => alert.severity === 'Low').length }
  ];
  const submit = async event => {
    event.preventDefault(); setBusy(true); setError('');
    try { await api('/alerts', { method: 'POST', body: JSON.stringify(form) }); await onCreated(); setShowForm(false); setForm({ title: '', message: '', locationName: '', severity: 'Moderate' }); notify('Local alert shared.'); }
    catch (reason) { setError(reason.message); } finally { setBusy(false); }
  };
  return <div className="content-wrap"><PageHeading eyebrow="LOCAL EMERGENCY UPDATES" title="Alerts & advisories" description="See recent authority notices alongside clearly labelled community updates." action={<div className="heading-actions">{['authority', 'responder'].includes(user.role) && <button className="button button-primary" onClick={() => setShowForm(true)}><Plus size={17} /> Publish an alert</button>}{user.role === 'citizen' && <><button className="button button-primary" onClick={onSOS}><Plus size={17} /> Share photo report</button><button className="button button-outline" onClick={onAssistance}><HeartHandshake size={16} /> Request assistance</button></>}</div>} />
    <SafetyCards language={instructionLanguage} setLanguage={setInstructionLanguage} />
    <div className="alert-legend"><span><i className="official-dot" /> Official authority notice</span><span><i className="community-dot" /> Community update</span><span><Info size={14} /> Check local emergency channels for life-safety instructions.</span></div>
    <div className="alert-severity-tabs" role="tablist" aria-label="Filter alerts by severity">
      {severityFilters.map(filter => <button key={filter.id} type="button" role="tab" aria-selected={severityFilter === filter.id} className={`alert-severity-tab ${severityFilter === filter.id ? 'active' : ''}`} onClick={() => setSeverityFilter(filter.id)}>
        {severityFilter === filter.id && <motion.span layoutId="severity-tab-highlight" className="alert-tab-highlight" transition={{ type: 'spring', stiffness: 260, damping: 24 }} />}
        <span>{filter.label} · {filter.count}</span>
      </button>)}
    </div>
    <TacticalCard className="panel alert-feed">
      {visibleAlerts.length ? <AnimatePresence mode="popLayout" initial={false}>{visibleAlerts.map(alert => <motion.div key={alert._id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ type: 'spring', stiffness: 260, damping: 24 }}><AlertRow alert={alert} /></motion.div>)}</AnimatePresence> : <EmptyState icon={Bell} title="No alerts in this category" text="New emergency advisories will be listed here as they are shared." />}
    </TacticalCard>
    <div className="dispatch-status-grid" aria-label="Alert delivery channel status">
      <TacticalCard className="panel dispatch-status-card"><span><MessageCircle size={19} /></span><div><strong>WhatsApp delivery</strong><small>Not connected — alerts are visible in FloodGuard only.</small></div></TacticalCard>
      <TacticalCard className="panel dispatch-status-card"><span><Send size={18} /></span><div><strong>SMS delivery</strong><small>Not connected — no text messages have been sent.</small></div></TacticalCard>
    </div>
    {showForm && <Modal title="Publish local alert" onClose={() => setShowForm(false)}><form className="modal-form" onSubmit={submit}><p className="form-intro">Please only publish actionable, verified information that is useful to people in your area.</p><label>Alert title<input required minLength="2" maxLength="120" value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} /></label><label>Message<textarea required minLength="5" maxLength="500" rows="3" value={form.message} onChange={event => setForm({ ...form, message: event.target.value })} /></label><div className="coordinate-grid"><label>Affected location<input required maxLength="120" value={form.locationName} onChange={event => setForm({ ...form, locationName: event.target.value })} /></label><label>Severity<select value={form.severity} onChange={event => setForm({ ...form, severity: event.target.value })}>{Object.keys(severityClass).map(level => <option key={level}>{level}</option>)}</select></label></div>{error && <div className="error-banner"><AlertTriangle size={16} />{error}</div>}<div className="form-footer"><span>{user.role === 'authority' ? 'Published as official authority notice' : 'Published as community update'}</span><button className="button button-primary" disabled={busy}>{busy ? 'Publishing…' : 'Publish alert'}</button></div></form></Modal>}
  </div>;
}

function SafetyCards({ language, setLanguage }) {
  const instructions = language === 'kn'
    ? [
      ['ನೀರಿನಿಂದ ದೂರವಿರಿ', 'ಪ್ರವಾಹದ ನೀರಿನಲ್ಲಿ ನಡೆಯಬೇಡಿ ಅಥವಾ ವಾಹನ ಚಲಾಯಿಸಬೇಡಿ.'],
      ['ಸುರಕ್ಷಿತ ಸ್ಥಳಕ್ಕೆ ತೆರಳಿ', 'ಸುರಕ್ಷಿತವಾಗಿದ್ದರೆ ಎತ್ತರದ ಸ್ಥಳಕ್ಕೆ ಹೋಗಿ.'],
      ['ಅಧಿಕೃತ ಸೂಚನೆಗಳನ್ನು ಅನುಸರಿಸಿ', 'ಸ್ಥಳೀಯ ಅಧಿಕಾರಿಗಳ ನವೀಕರಣಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.'],
      ['ತುರ್ತು ಸಹಾಯ ಪಡೆಯಿರಿ', 'ತಕ್ಷಣದ ಅಪಾಯವಿದ್ದರೆ ಸ್ಥಳೀಯ ತುರ್ತು ಸೇವೆಗಳಿಗೆ ಕರೆ ಮಾಡಿ.']
    ]
    : language === 'hi'
      ? [
        ['बाढ़ के पानी से दूर रहें', 'बाढ़ के पानी में पैदल न चलें और वाहन न चलाएँ।'],
        ['सुरक्षित ऊँची जगह पर जाएँ', 'यदि सुरक्षित हो, तो ऊँचे स्थान पर चले जाएँ।'],
        ['आधिकारिक निर्देशों का पालन करें', 'स्थानीय अधिकारियों के अपडेट देखते रहें।'],
        ['आपातकालीन सहायता लें', 'तत्काल खतरे में भारत में 112 पर कॉल करें।']
      ]
    : [
      ['Stay out of floodwater', 'Never walk or drive through floodwater.'],
      ['Move to safer ground', 'If it is safe to do so, move to higher ground.'],
      ['Follow official guidance', 'Check updates from your local authorities.'],
      ['Call for emergency help', 'Contact local emergency services if in immediate danger.']
    ];
  return <section className="safety-cards" aria-label="Emergency safety instructions">
    <div className="safety-cards-heading"><span><span className="eyebrow">KEEP THESE STEPS IN MIND</span><strong>Flood safety basics</strong></span><label><Languages size={15} /><select aria-label="Safety card language" value={language} onChange={event => setLanguage(event.target.value)}><option value="en">English</option><option value="hi">हिन्दी · Hindi</option><option value="kn">ಕನ್ನಡ</option></select><ChevronDown size={13} /></label></div>
    <div className="safety-cards-grid">{instructions.map(([title, detail], index) => <article key={title}><span className={`safety-step safety-step-${index + 1}`}>{index + 1}</span><span><strong>{title}</strong><small>{detail}</small></span></article>)}</div>
    <small className="safety-cards-note">General preparedness information only. Follow official local emergency instructions.</small>
  </section>;
}

function OperationsPage({ user, reports, requests, team, shelters, alerts, onReview, onUpdate, onAssign, onNavigate }) {
  const highReports = reports.filter(report => !report.isDemo && ['High', 'Severe'].includes(report.severity) && report.status !== 'Resolved');
  const pendingReports = reports.filter(report => !report.isDemo && report.status === 'Pending');
  const openRequests = requests.filter(request => !request.isDemo && !['Completed', 'Cancelled'].includes(request.status));
  const [tab, setTab] = useState('verifications');
  return <div className="content-wrap"><PageHeading eyebrow="COORDINATED RESPONSE" title="Response desk" description={`${roles[user.role]} · Operational updates are shared with your local network.`} />
    <StaggerContainer className="ops-stats"><StatCard icon={FileCheck2} label="Awaiting review" value={pendingReports.length} note="Reports need authority review" tone="blue" /><StatCard icon={ShieldAlert} label="Elevated risk reports" value={highReports.length} note="High or severe, not resolved" tone="orange" /><StatCard icon={HeartHandshake} label="Open assistance" value={openRequests.length} note="Unresolved community requests" tone="mint" /><StatCard icon={Shield} label="Listed shelters" value={shelters.filter(item => !item.isDemo).length} note={`${shelters.filter(item => !item.isDemo && item.status === 'Open').length} reporting open status`} tone="purple" /></StaggerContainer>
    <div className="ops-quick"><button onClick={() => onNavigate('map')}><MapIcon size={16} /> Review flood map <ArrowRight size={14} /></button><button onClick={() => onNavigate('alerts')}><Bell size={16} /> Manage local alerts <ArrowRight size={14} /></button><button onClick={() => onNavigate('shelters')}><Shield size={16} /> Shelter information <ArrowRight size={14} /></button></div>
    <div className="ops-tabs">{[['verifications', `Report review · ${pendingReports.length}`], ['requests', `Assistance · ${openRequests.length}`]].map(([id, label]) => <button key={id} className={tab === id ? 'selected' : ''} onClick={() => setTab(id)}>{label}</button>)}</div>
    {tab === 'verifications' ? <div className="panel report-feed ops-feed">{pendingReports.length ? pendingReports.map(report => <ReportRow key={report._id} report={report} user={user} onConfirm={() => {}} onReview={onReview} />) : <EmptyState icon={CheckCircle2} title="Review queue is clear" text="New reports awaiting review will appear here." />}</div> : <div className="panel request-list ops-feed">{openRequests.length ? openRequests.map(request => <AssistanceRow key={request._id} request={request} role={user.role} team={team} onUpdate={onUpdate} onAssign={onAssign} />) : <EmptyState icon={HeartHandshake} title="No open requests" text="New community assistance requests will appear here." />}</div>}
    <div className="ops-footnote"><Info size={15} />FloodGuard is a coordination aid, not an official incident-management or emergency-dispatch system.</div>
  </div>;
}

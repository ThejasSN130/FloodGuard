import { motion } from 'framer-motion';
import {
  ArrowUpRight, ChevronDown, ChevronRight, CloudRain, Droplets, LogOut, MapPin, Menu, X, Bell
} from 'lucide-react';
import { LivePulseBadge } from './motion/MotionPrimitives.jsx';

export default function AppLayout({
  user,
  roles,
  visibleNav,
  activePage,
  pageName,
  alertCount,
  menuOpen,
  onMenuToggle,
  onNavigate,
  onOpenProfile,
  onLogout,
  children
}) {
  const initials = user.name.split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase();

  return <div className="app-shell">
    <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
      <a className="brand" href="#/dashboard" onClick={event => { event.preventDefault(); onNavigate('overview'); }}>
        <span className="brand-mark"><Droplets size={22} /></span>
        <span>flood<span>guard</span></span>
      </a>
      <div className="workspace-switch">
        <span className="workspace-icon"><MapPin size={16} /></span>
        <span><strong>My community</strong><small>Local response network</small></span>
        <ChevronDown size={15} />
      </div>
      <span className="nav-caption">WORKSPACE</span>
      <nav className="main-nav" aria-label="Workspace navigation">
        {visibleNav.map(item => <button
          key={`${item.id}-${item.label}`}
          className={`nav-link ${activePage === item.id ? 'active' : ''}`}
          aria-current={activePage === item.id ? 'page' : undefined}
          onClick={() => { onNavigate(item.id); onMenuToggle(false); }}
        >
          {activePage === item.id && <motion.span className="nav-active-pill" layoutId="activeNav" transition={{ type: 'spring', stiffness: 260, damping: 24 }} />}
          <item.icon size={18} strokeWidth={activePage === item.id ? 2.2 : 1.8} />
          <span>{item.label}</span>
          {item.id === 'alerts' && alertCount > 0 && <span className="nav-count">{alertCount}</span>}
        </button>)}
      </nav>
      <div className="sidebar-bottom">
        <div className="rain-card">
          <span className="rain-icon"><CloudRain size={18} /></span>
          <div><strong>Stay weather-aware</strong><p>Conditions can change quickly.</p></div>
          <ArrowUpRight size={15} />
        </div>
        <div className="sidebar-user">
          <span className="avatar">{initials}</span>
          <span className="user-copy"><strong>{user.name}</strong><small>{roles[user.role]}</small></span>
          <button className="icon-button logout-button" title="Sign out" aria-label="Sign out" onClick={onLogout}><LogOut size={17} /></button>
        </div>
      </div>
    </aside>
    <main className="main-area">
      <header className="app-header">
        <div className="telemetry-ticker" aria-label="Flood-related telemetry information">
          <LivePulseBadge>LIVE SYSTEM</LivePulseBadge>
          <div className="ticker-window" aria-hidden="true">
            <div className="ticker-track">
              <span>River basin status · Verify local authority updates</span>
              <span>Rainfall monitoring · Community observations may be delayed</span>
              <span>Shelter availability · Confirm before travelling</span>
              <span>River basin status · Verify local authority updates</span>
              <span>Rainfall monitoring · Community observations may be delayed</span>
              <span>Shelter availability · Confirm before travelling</span>
            </div>
          </div>
        </div>
        <div className="topbar">
          <button className="mobile-menu icon-button" aria-label={menuOpen ? 'Close menu' : 'Open menu'} onClick={() => onMenuToggle(!menuOpen)}>{menuOpen ? <X size={20} /> : <Menu size={20} />}</button>
          <div className="breadcrumb"><span>My community</span><ChevronRight size={14} /><strong>{pageName}</strong></div>
          <div className="topbar-actions">
            <span className="sync-status"><LivePulseBadge>Flood-related updates</LivePulseBadge></span>
            <button className="icon-button topbar-bell" title="Notifications" aria-label="View alerts" onClick={() => onNavigate('alerts')}><Bell size={18} />{alertCount > 0 && <i />}</button>
            <button className="topbar-avatar" onClick={onOpenProfile} aria-label="Account profile">{initials}</button>
          </div>
        </div>
      </header>
      <div className="page-scroll">{children}</div>
    </main>
    {menuOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => onMenuToggle(false)} />}
  </div>;
}


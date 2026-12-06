import { lazy, Suspense, useState } from 'react';
import axios from 'axios';
import {
  AlertTriangle, ArrowRight, CheckCircle2, ChevronLeft, Droplets, Eye, EyeOff,
  LocateFixed, MapPin, Shield, Siren, Users
} from 'lucide-react';
import { API_URL } from '../api.js';
import AuthMotionCard from '../AuthMotionCard.jsx';

const FloodAlertScene = lazy(() => import('../components/3d/FloodAlertScene.jsx'));

const roleOptions = [
  { id: 'user', label: 'Resident', icon: Users },
  { id: 'authority', label: 'Disaster management authority', icon: Shield },
  { id: 'responder', label: 'Emergency responder', icon: Siren }
];
const backendRole = role => role === 'user' ? 'citizen' : role;
const initialForm = {
  name: '', email: '', password: '', confirmPassword: '', authoritySecret: '', phone: '',
  state: '', district: '', city: '', area: '', pincode: '', latitude: '', longitude: '',
  departmentName: '', designation: '', officialId: '', jurisdiction: '',
  organizationName: '', responderId: '', trainingDetails: '', emergencyContact: '',
  operatingState: '', operatingDistrict: '', teamSize: '1', rescueServices: [],
  whatsappConsent: false, whatsappNotificationsEnabled: false
};

function normalizeRole(role) {
  if (role === 'citizen') return 'user';
  return roleOptions.some(option => option.id === role) ? role : 'user';
}

function AuthField({ label, children, className = '', floating = false }) {
  return <label className={className}>{floating ? null : label}{children}</label>;
}

export default function AuthPage({ onAuth, initialMode = 'login', initialRole = 'user' }) {
  const [mode, setMode] = useState(initialMode === 'register' ? 'register' : 'login');
  const [role, setRole] = useState(() => normalizeRole(initialRole));
  const [form, setForm] = useState(initialForm);
  const [language, setLanguage] = useState('en');
  const [document, setDocument] = useState(null);
  const [authState, setAuthState] = useState('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [shake, setShake] = useState(false);
  const [locationError, setLocationError] = useState('');

  const updateForm = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const rejectForm = message => {
    setError(message);
    setAuthState('error');
    setShake(true);
    window.setTimeout(() => setShake(false), 450);
  };
  const switchMode = () => {
    if (busy) return;
    setMode(current => current === 'login' ? 'register' : 'login');
    setError('');
    setSuccess('');
    setAuthState('idle');
  };
  const useCurrentLocation = () => {
    setLocationError('');
    if (!navigator.geolocation) {
      setLocationError('Location access is not available in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setForm(current => ({
          ...current,
          latitude: coords.latitude.toFixed(6),
          longitude: coords.longitude.toFixed(6)
        }));
      },
      reason => setLocationError(reason.code === reason.PERMISSION_DENIED
        ? 'Location permission was denied. You can enter coordinates manually.'
        : 'Could not read your location. You can enter coordinates manually.'),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const submit = async event => {
    event.preventDefault();
    setError('');
    setSuccess('');
    if (mode === 'register' && form.password !== form.confirmPassword) {
      rejectForm('Passwords do not match.');
      return;
    }
    if (mode === 'register' && ['authority', 'responder'].includes(role) && !document) {
      rejectForm('Upload the required verification document.');
      return;
    }
    if (mode === 'register' && form.whatsappNotificationsEnabled) {
      const latitude = Number(form.latitude);
      const longitude = Number(form.longitude);
      if (!form.latitude.trim() || !form.longitude.trim() ||
          !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
          !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
        rejectForm('Add valid location coordinates to receive local WhatsApp flood alerts.');
        return;
      }
    }

    setBusy(true);
    setAuthState('loading');
    try {
      let body;
      if (mode === 'register') {
        body = new FormData();
        Object.entries(form).forEach(([key, value]) => {
          if (key === 'confirmPassword' || (key === 'authoritySecret' && role !== 'authority')) return;
          body.append(key, Array.isArray(value) ? JSON.stringify(value) : String(value));
        });
        body.append('role', backendRole(role));
        body.append('language', language);
        if (document) body.append('verificationDocument', document);
      } else {
        body = { email: form.email.trim(), password: form.password, role: backendRole(role) };
      }
      const response = await axios.post(
        `${API_URL}/auth/${mode === 'login' ? 'login' : 'register'}`,
        body,
        { withCredentials: true }
      );
      const result = response.data;
      if (result.pendingApproval) {
        setSuccess(`${result.message || 'Your account is awaiting authority approval.'} You can sign in after it is approved.`);
        setMode('login');
        setAuthState('success');
        return;
      }
      setAuthState('success');
      onAuth?.(result.user);
    } catch (reason) {
      rejectForm(reason.response?.data?.error || reason.message || 'Authentication failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const chooseRole = event => {
    setRole(normalizeRole(event.target.value));
    setDocument(null);
    setError('');
  };

  return <main className="auth-page auth-webgl">
    <Suspense fallback={<div className="auth-globe-fallback auth-globe-lazy-fallback" aria-hidden="true" />}>
      <FloodAlertScene authState={authState} />
    </Suspense>
    <section className="auth-story">
      <a className="brand brand-light" href="#/home">
        <span className="brand-mark"><Droplets size={23} /></span>
        <span>flood<span>guard</span></span>
      </a>
      <div className="auth-story-content">
        <span className="eyebrow eyebrow-light"><span className="live-dot" /> LOCAL KNOWLEDGE. SAFER DECISIONS.</span>
        <h1>When it’s rising,<br /><em>we rise together.</em></h1>
        <p>One trusted place for neighbourhood flood reports, emergency updates and community response.</p>
        <div className="story-points">
          <span><MapPin size={16} /> See what’s happening nearby</span>
          <span><Users size={16} /> Connect people who can help</span>
          <span><Shield size={16} /> Make informed, safer decisions</span>
        </div>
      </div>
      <p className="auth-footnote">FloodGuard · Local information supports — but never replaces — official emergency guidance.</p>
      <div className="auth-orb auth-orb-one" /><div className="auth-orb auth-orb-two" />
    </section>
    <section className="auth-panel">
      <AuthMotionCard mode={mode} shake={shake}>
        <span className="eyebrow">WELCOME TO FLOODGUARD</span>
        <a className="auth-back-link" href={mode === 'login' ? '#/login' : '#/home'}>
          <ChevronLeft size={14} />{mode === 'login' ? 'All sign-in types' : 'Back to FloodGuard home'}
        </a>
        <h2>{mode === 'login' ? `Sign in as ${roleOptions.find(option => option.id === role)?.label}` : 'Join your community.'}</h2>
        <p className="muted">{mode === 'login' ? 'Use the email and password for this account type.' : 'Create an account to see what’s happening around you.'}</p>
        <div className="auth-feedback" aria-live="polite">
          {error && <div className="error-banner"><AlertTriangle size={17} />{error}</div>}
          {success && <div className="registration-success"><CheckCircle2 size={17} />{success}</div>}
        </div>
        <form
          className="auth-form"
          onSubmit={submit}
          onChange={() => { if (!busy) setAuthState('typing'); }}
          onFocus={() => { if (!busy) setAuthState('typing'); }}
          onBlur={event => {
            if (event.currentTarget.contains(event.relatedTarget)) return;
            window.setTimeout(() => setAuthState(current => current === 'typing' ? 'idle' : current), 120);
          }}
        >
          {mode === 'register' && <>
            <AuthField label="Your name"><input autoComplete="name" required minLength="2" maxLength="80" placeholder="How should we call you?" value={form.name} onChange={event => updateForm('name', event.target.value)} /></AuthField>
            <AuthField label="Preferred language">
              <select value={language} onChange={event => setLanguage(event.target.value)}>
                <option value="en">English</option><option value="hi">हिन्दी · Hindi</option><option value="kn">ಕನ್ನಡ · Kannada</option>
              </select>
            </AuthField>
          </>}
          <AuthField label="Account type">
            <select value={role} onChange={chooseRole}>
              {roleOptions.map(option => <option value={option.id} key={option.id}>{option.label}</option>)}
            </select>
          </AuthField>
          {mode === 'register' && role === 'authority' && <>
            <AuthField label="Authority enrollment secret">
              <input required autoComplete="new-password" type="password" maxLength="200" value={form.authoritySecret} onChange={event => updateForm('authoritySecret', event.target.value)} />
              <small>Provided by your FloodGuard administrator. Sign in later with your own email and password.</small>
            </AuthField>
            <p className="registration-approval-note">Authority accounts can sign in after registration with a valid enrollment secret and document.</p>
          </>}
          {mode === 'register' && role === 'responder' &&
            <p className="registration-approval-note">Responder accounts require authority approval before sign-in.</p>}
          <AuthField label="Email address" className="auth-floating-field" floating>
            <span>Email address</span>
            <input required autoComplete="email" type="email" placeholder=" " value={form.email} onChange={event => updateForm('email', event.target.value)} />
          </AuthField>
          {mode === 'register' && <>
            <div className="registration-section-label">CONTACT & REGISTERED LOCATION</div>
            <AuthField label="Mobile number">
              <input required autoComplete="tel" inputMode="tel" maxLength="16" placeholder="+91 98765 43210" value={form.phone} onChange={event => updateForm('phone', event.target.value)} />
              <small>Use an Indian mobile number including the country code if needed.</small>
            </AuthField>
            <div className="coordinate-grid">
              <AuthField label="State"><input required maxLength="80" value={form.state} onChange={event => updateForm('state', event.target.value)} /></AuthField>
              <AuthField label="District"><input required maxLength="80" value={form.district} onChange={event => updateForm('district', event.target.value)} /></AuthField>
            </div>
            <div className="coordinate-grid">
              <AuthField label="City / town"><input required maxLength="80" value={form.city} onChange={event => updateForm('city', event.target.value)} /></AuthField>
              <AuthField label="PIN code"><input required inputMode="numeric" pattern="[0-9]{6}" maxLength="6" value={form.pincode} onChange={event => updateForm('pincode', event.target.value.replace(/\D/g, ''))} /></AuthField>
            </div>
            <AuthField label="Area / locality"><input required maxLength="120" value={form.area} onChange={event => updateForm('area', event.target.value)} /></AuthField>
            <details className="registration-location">
              <summary>Location coordinates for nearby flood alerts</summary>
              <p>Coordinates help match your registered location to mapped flood zones. You can enter them or use your device location.</p>
              <button className="button button-outline" type="button" onClick={useCurrentLocation}><LocateFixed size={15} /> Use my current location</button>
              {locationError && <small className="location-error">{locationError}</small>}
              <div className="coordinate-grid">
                <AuthField label="Latitude"><input type="number" step="any" min="-90" max="90" value={form.latitude} onChange={event => updateForm('latitude', event.target.value)} /></AuthField>
                <AuthField label="Longitude"><input type="number" step="any" min="-180" max="180" value={form.longitude} onChange={event => updateForm('longitude', event.target.value)} /></AuthField>
              </div>
            </details>
            {role === 'authority' && <>
              <div className="registration-section-label">AUTHORITY DETAILS</div>
              <AuthField label="Department name"><input required maxLength="120" value={form.departmentName} onChange={event => updateForm('departmentName', event.target.value)} /></AuthField>
              <div className="coordinate-grid">
                <AuthField label="Designation"><input required maxLength="100" value={form.designation} onChange={event => updateForm('designation', event.target.value)} /></AuthField>
                <AuthField label="Employee / official ID"><input required maxLength="80" value={form.officialId} onChange={event => updateForm('officialId', event.target.value)} /></AuthField>
              </div>
              <AuthField label="Assigned jurisdiction"><input required maxLength="160" placeholder="District / region" value={form.jurisdiction} onChange={event => updateForm('jurisdiction', event.target.value)} /></AuthField>
              <AuthField label="Department identification document">
                <input required type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={event => setDocument(event.target.files?.[0] || null)} />
                <small>Private; only reviewing authorities can access it. PDF, JPG or PNG, up to 5 MB.</small>
              </AuthField>
            </>}
            {role === 'responder' && <>
              <div className="registration-section-label">RESPONDER DETAILS</div>
              <AuthField label="Organization name"><input required maxLength="120" value={form.organizationName} onChange={event => updateForm('organizationName', event.target.value)} /></AuthField>
              <div className="coordinate-grid">
                <AuthField label="Designation"><input required maxLength="100" value={form.designation} onChange={event => updateForm('designation', event.target.value)} /></AuthField>
                <AuthField label="Responder / employee ID"><input required maxLength="80" value={form.responderId} onChange={event => updateForm('responderId', event.target.value)} /></AuthField>
              </div>
              <AuthField label="Training and certification details"><textarea maxLength="1000" rows="2" value={form.trainingDetails} onChange={event => updateForm('trainingDetails', event.target.value)} /></AuthField>
              <AuthField label="Certificate proof">
                <input required type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={event => setDocument(event.target.files?.[0] || null)} />
                <small>Private; only reviewing authorities can access it. PDF, JPG or PNG, up to 5 MB.</small>
              </AuthField>
              <div className="coordinate-grid">
                <AuthField label="Emergency contact"><input required type="tel" maxLength="16" value={form.emergencyContact} onChange={event => updateForm('emergencyContact', event.target.value)} /></AuthField>
                <AuthField label="Team size"><input required type="number" min="1" max="1000" value={form.teamSize} onChange={event => updateForm('teamSize', event.target.value)} /></AuthField>
              </div>
              <AuthField label="Operating state"><input required maxLength="80" value={form.operatingState} onChange={event => updateForm('operatingState', event.target.value)} /></AuthField>
              <AuthField label="Operating district"><input required maxLength="80" value={form.operatingDistrict} onChange={event => updateForm('operatingDistrict', event.target.value)} /></AuthField>
              <fieldset className="registration-options">
                <legend>Available rescue services</legend>
                {['Water rescue', 'Medical first aid', 'Evacuation support', 'Search and rescue', 'Transportation assistance', 'Relief material distribution'].map(item =>
                  <label key={item}><input type="checkbox" checked={form.rescueServices.includes(item)} onChange={event => updateForm('rescueServices', event.target.checked ? [...form.rescueServices, item] : form.rescueServices.filter(value => value !== item))} />{item}</label>
                )}
              </fieldset>
            </>}
            {role === 'user' && <label className="notification-preference">
              <span><strong>FloodGuard WhatsApp messages</strong><small>Optional. This includes a one-time welcome and flood alerts. You can withdraw consent later.</small></span>
              <input type="checkbox" checked={form.whatsappConsent} onChange={event => setForm(current => ({
                ...current,
                whatsappConsent: event.target.checked,
                whatsappNotificationsEnabled: event.target.checked
              }))} />
            </label>}
          </>}
          <AuthField label="Password" className="auth-floating-field" floating>
            <span>Password</span>
            <span className="auth-floating-control">
              <input required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'login' ? undefined : 8} maxLength="100" type={showPassword ? 'text' : 'password'} placeholder=" " value={form.password} onChange={event => updateForm('password', event.target.value)} />
              <button className="auth-visibility-toggle" type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
            </span>
          </AuthField>
          {mode === 'register' && <AuthField label="Confirm password" className="auth-floating-field" floating>
            <span>Confirm password</span>
            <span className="auth-floating-control">
              <input required autoComplete="new-password" minLength="8" maxLength="100" type={showPassword ? 'text' : 'password'} placeholder=" " value={form.confirmPassword} onChange={event => updateForm('confirmPassword', event.target.value)} />
              <button className="auth-visibility-toggle" type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
            </span>
          </AuthField>}
          <button className="button button-primary auth-submit" disabled={busy}>
            {busy ? <span className="spinner" /> : mode === 'login' ? 'Sign in' : 'Create account'}<ArrowRight size={17} />
          </button>
        </form>
        <p className="auth-switch">{mode === 'login' ? 'New to your community?' : 'Already have an account?'} <button type="button" disabled={busy} onClick={switchMode}>{mode === 'login' ? 'Create account' : 'Sign in'}</button></p>
        <div className="auth-security"><Shield size={15} /> Your session uses a secure, HttpOnly cookie. Passwords are never stored in browser storage.</div>
      </AuthMotionCard>
    </section>
  </main>;
}

import { lazy, Suspense, useMemo, useState } from 'react';
import { Activity, AlertTriangle, Droplets, Gauge, RadioTower, Waves } from 'lucide-react';
import { LivePulseBadge, StaggerContainer, StaggerItem, TacticalCard } from '../components/motion/MotionPrimitives.jsx';

const SimulationScene = lazy(() => import('./SimulationScene.jsx'));
const initialScenario = { rainfall: 42, damRelease: 180, drainage: 55 };

function getScenarioPressure({ rainfall, damRelease, drainage }) {
  return Math.max(0, Math.min(100, Math.round(rainfall * 0.42 + damRelease * 0.075 - drainage * 0.28)));
}

export default function SimulationPage() {
  const [scenario, setScenario] = useState(initialScenario);
  const pressure = useMemo(() => getScenarioPressure(scenario), [scenario]);
  const risk = pressure >= 68
    ? { label: 'Elevated scenario pressure', tone: 'critical' }
    : pressure >= 38
      ? { label: 'Watch scenario pressure', tone: 'watch' }
      : { label: 'Lower scenario pressure', tone: 'safe' };
  const waterHeight = 17 + pressure * 0.54;
  const update = (key, value) => setScenario(current => ({ ...current, [key]: Number(value) }));
  const sliders = [
    { key: 'rainfall', label: 'Rainfall intensity', unit: 'mm/hr', min: 0, max: 200, step: 1, icon: Droplets },
    { key: 'damRelease', label: 'Dam release rate', unit: 'm³/s', min: 0, max: 500, step: 5, icon: Waves },
    { key: 'drainage', label: 'Drainage capacity', unit: '%', min: 0, max: 100, step: 1, icon: Gauge }
  ];

  return <div className="content-wrap simulation-page">
    <div className="page-heading">
      <div><span className="eyebrow">SCENARIO PLANNING</span><h1>Flood simulation lab</h1><p>Adjust illustrative basin inputs to explore how changing conditions affect a relative scenario-stress index.</p></div>
      <LivePulseBadge tone="intel">SIMULATION ONLY</LivePulseBadge>
    </div>
    <div className="simulation-caveat"><AlertTriangle size={17} /><span>This demonstration is not a hydrological forecast, evacuation timer, or emergency instruction. It uses no live sensor, rainfall, or dam data. Follow official local guidance.</span></div>

    <StaggerContainer className="simulation-grid">
      <StaggerItem>
        <TacticalCard className="panel simulation-controls">
          <div className="panel-heading"><div><span className="eyebrow">INPUT PARAMETERS</span><h2>Adjust the scenario</h2></div><RadioTower size={20} /></div>
          {sliders.map(({ key, label, unit, min, max, step, icon: Icon }) => <label className="scenario-slider" key={key}>
            <span className="scenario-slider-heading"><span><Icon size={16} />{label}</span><strong className="telemetry-value">{scenario[key]} <small>{unit}</small></strong></span>
            <input type="range" min={min} max={max} step={step} value={scenario[key]} onChange={event => update(key, event.target.value)} />
            <span className="scenario-range"><span>{min} {unit}</span><span>{max} {unit}</span></span>
          </label>)}
        </TacticalCard>
      </StaggerItem>
      <StaggerItem>
        <TacticalCard className="panel scenario-visual">
          <div className="panel-heading"><div><span className="eyebrow">RELATIVE CROSS-SECTION</span><h2>Illustrative basin profile</h2></div><Waves size={20} /></div>
          <div className="basin-visual" role="img" aria-label={`Illustrative cross-section with relative fill ${Math.round(waterHeight)} percent, not a measured water level`}>
            <Suspense fallback={<div className="simulation-webgl-fallback" aria-label="Loading simulation preview" />}>
              <SimulationScene level={-0.7 + pressure / 100 * 0.92} stress={pressure / 100} />
            </Suspense>
            <span className="basin-label">RELATIVE FILL · NOT METRES</span>
          </div>
          <div className={`scenario-pressure ${risk.tone}`}><span className="scenario-pressure-icon"><Activity size={18} /></span><span><small>Illustrative scenario-stress index</small><strong>{pressure} / 100 · {risk.label}</strong></span></div>
        </TacticalCard>
      </StaggerItem>
    </StaggerContainer>

    <TacticalCard className="panel simulation-timeline">
      <div className="panel-heading"><div><span className="eyebrow">READINESS CHECKLIST</span><h2>Suggested verification steps</h2></div><span className="simulation-index telemetry-value">Scenario index {pressure}/100</span></div>
      <div className="readiness-steps">
        {[
          ['01', 'Verify observations', 'Compare community reports with official gauge and weather sources.'],
          ['02', 'Review local plans', 'Confirm shelter details and response contacts with local authorities.'],
          ['03', 'Follow official direction', 'Use official evacuation instructions; this simulation does not estimate time to impact.']
        ].map(([number, title, detail]) => <div className="readiness-step" key={number}><span>{number}</span><div><strong>{title}</strong><small>{detail}</small></div></div>)}
      </div>
    </TacticalCard>
  </div>;
}


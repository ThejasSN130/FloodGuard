import { TacticalCard } from '../components/motion/MotionPrimitives.jsx';

const demoForecast = [
  { time: '06:00', rainfallMmHr: 8, surgeM: 0.4 },
  { time: '09:00', rainfallMmHr: 16, surgeM: 0.7 },
  { time: '12:00', rainfallMmHr: 27, surgeM: 1.1 },
  { time: '15:00', rainfallMmHr: 21, surgeM: 1.6 },
  { time: '18:00', rainfallMmHr: 13, surgeM: 1.4 },
  { time: '21:00', rainfallMmHr: 6, surgeM: 0.9 }
];

const chart = { width: 700, height: 236, left: 44, right: 18, top: 16, bottom: 34 };
const maxRainfall = 40;
const maxSurge = 2.5;

function getPoint(index, value, max) {
  const x = chart.left + index * ((chart.width - chart.left - chart.right) / (demoForecast.length - 1));
  const y = chart.height - chart.bottom - (value / max) * (chart.height - chart.top - chart.bottom);
  return [x, y];
}

function getPath(key, max) {
  return demoForecast.map((item, index) => {
    const [x, y] = getPoint(index, item[key], max);
    return `${index === 0 ? 'M' : 'L'} ${x} ${y}`;
  }).join(' ');
}

function getAreaPath(key, max) {
  const first = getPoint(0, demoForecast[0][key], max);
  const last = getPoint(demoForecast.length - 1, demoForecast[demoForecast.length - 1][key], max);
  return `${getPath(key, max)} L ${last[0]} ${chart.height - chart.bottom} L ${first[0]} ${chart.height - chart.bottom} Z`;
}

export default function DashboardForecast() {
  const rainfallPath = getPath('rainfallMmHr', maxRainfall);
  const surgePath = getPath('surgeM', maxSurge);

  return <TacticalCard as="section" className="panel dashboard-forecast">
    <div className="panel-heading">
      <div><span className="eyebrow">FORECAST INTEGRATION PREVIEW</span><h2>Rainfall &amp; relative surge</h2></div>
      <span className="forecast-demo-tag">DEMO SERIES</span>
    </div>
    <div className="forecast-chart-legend">
      <span><i className="forecast-legend-rain" /> Rainfall · mm/hr</span>
      <span><i className="forecast-legend-surge" /> Relative surge · m</span>
      <span>Illustrative values only</span>
    </div>
    <svg className="forecast-chart" viewBox={`0 0 ${chart.width} ${chart.height}`} role="img" aria-labelledby="forecast-chart-title forecast-chart-description">
      <title id="forecast-chart-title">Illustrative rainfall and relative surge sample</title>
      <desc id="forecast-chart-description">Mock data for interface demonstration only. No live forecast or sensor provider is connected.</desc>
      <defs>
        <linearGradient id="rainfall-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#22d3ee" stopOpacity=".34" /><stop offset="100%" stopColor="#06b6d4" stopOpacity=".015" /></linearGradient>
        <linearGradient id="surge-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#6366f1" stopOpacity=".18" /><stop offset="100%" stopColor="#6366f1" stopOpacity="0" /></linearGradient>
      </defs>
      {[0, 1, 2, 3].map(step => {
        const y = chart.top + step * ((chart.height - chart.top - chart.bottom) / 3);
        return <line key={step} x1={chart.left} x2={chart.width - chart.right} y1={y} y2={y} className="forecast-gridline" />;
      })}
      <path d={getAreaPath('rainfallMmHr', maxRainfall)} fill="url(#rainfall-fill)" />
      <path d={getAreaPath('surgeM', maxSurge)} fill="url(#surge-fill)" />
      <path d={rainfallPath} className="forecast-line-rain" />
      <path d={surgePath} className="forecast-line-surge" />
      {demoForecast.map((item, index) => {
        const rain = getPoint(index, item.rainfallMmHr, maxRainfall);
        const surge = getPoint(index, item.surgeM, maxSurge);
        return <g key={item.time}>
          <circle cx={rain[0]} cy={rain[1]} r="4" className="forecast-point-rain"><title>{item.time} · {item.rainfallMmHr} mm/hr · mock sample</title></circle>
          <circle cx={surge[0]} cy={surge[1]} r="4" className="forecast-point-surge"><title>{item.time} · {item.surgeM.toFixed(1)} m relative surge · mock sample</title></circle>
          <text x={rain[0]} y={chart.height - 10} textAnchor="middle" className="forecast-axis-label">{item.time}</text>
        </g>;
      })}
    </svg>
    <p className="forecast-disclaimer">Demo data for the UI scaffold. Connect a validated forecasting service before using rainfall or surge estimates operationally.</p>
  </TacticalCard>;
}

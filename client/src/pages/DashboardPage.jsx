import DashboardForecast from './DashboardForecast.jsx';

export default function DashboardPage({ children }) {
  return <div className="dashboard-route">
    {children}
    <DashboardForecast />
  </div>;
}

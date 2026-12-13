import { Link } from 'react-router-dom';
import {
  AlertCircle,
  BarChart3,
  Calendar,
  Pill,
  Receipt,
  RefreshCw,
  Stethoscope,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import KpiCard from '../../components/KpiCard';
import PageHeader from '../../components/PageHeader';
import StatusBadge from '../../components/StatusBadge';
import useFetch from '../../hooks/useFetch';
import { formatCurrency, formatDate, formatNumber } from '../../utils/format';
import './AdminPages.css';

const STATUS_CHART_CONFIG = [
  { key: 'completed', label: 'Completed', color: '#086C60' },
  { key: 'confirmed', label: 'Confirmed', color: '#415953' },
  { key: 'requested', label: 'Requested', color: '#D9822B' },
  { key: 'cancelled', label: 'Cancelled', color: '#A5291E' },
];

export default function AdminDashboardPage() {
  const { data, loading, error, refetch } = useFetch('/analytics/dashboard');

  const kpis = data?.kpis || {};
  const appointments = data?.appointments || {};
  const billing = data?.billing || {};
  const pharmacy = data?.pharmacy || {};
  const byStatus = appointments.byStatus || {};
  const today = appointments.today || {};
  const last7Days = appointments.last7Days || [];
  const topDoctors = appointments.topDoctors || [];

  const totalAppointments = STATUS_CHART_CONFIG.reduce(
    (sum, item) => sum + (Number(byStatus[item.key]) || 0),
    0
  );

  const donutData = STATUS_CHART_CONFIG.map((item) => ({
    ...item,
    value: Number(byStatus[item.key]) || 0,
  })).filter((item) => item.value > 0);

  const barData = last7Days.map((item) => ({
    ...item,
    shortDate: formatDate(item.date, { month: 'short', day: 'numeric', year: undefined }),
  }));

  const collectionRate =
    billing.totalRevenue + billing.outstandingAmount > 0
      ? Math.round(
          (billing.totalRevenue / (billing.totalRevenue + billing.outstandingAmount)) * 100
        )
      : 0;

  return (
    <div className="admin-page">
      <PageHeader
        title="Admin Dashboard"
        subtitle={
          data?.generatedAt
            ? `Hospital overview · Updated ${formatDate(data.generatedAt, { timeZone: undefined })}`
            : 'Hospital-wide operational overview across appointments, billing, and pharmacy.'
        }
        actions={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={refetch}
              disabled={loading}
            >
              <RefreshCw size={15} />
              <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
            </button>
            <Link to="/admin/analytics" className="btn btn-primary">
              <BarChart3 size={15} />
              <span>Open Analytics</span>
            </Link>
          </>
        }
      />

      {error && (
        <div className="error-banner" role="alert" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 0 }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <section className="kpi-grid-6" aria-label="Hospital key performance indicators">
        <KpiCard
          label="Active Doctors"
          value={formatNumber(kpis.activeDoctors)}
          subtext="Currently active roster"
          icon={Stethoscope}
          loading={loading}
        />
        <KpiCard
          label="Active Patients"
          value={formatNumber(kpis.activePatients)}
          subtext="Registered patient accounts"
          icon={Users}
          loading={loading}
        />
        <KpiCard
          label="Appointments Today"
          value={formatNumber(kpis.appointmentsToday)}
          subtext={`${formatNumber(today.confirmed)} confirmed · ${formatNumber(today.requested)} requested`}
          icon={Calendar}
          loading={loading}
        />
        <KpiCard
          label="Total Revenue"
          value={formatCurrency(kpis.totalRevenue)}
          subtext={`${formatNumber(billing.paidCount)} paid invoices`}
          subtextTone="success"
          icon={Wallet}
          loading={loading}
        />
        <KpiCard
          label="Outstanding Amount"
          value={formatCurrency(kpis.outstandingAmount)}
          subtext={`${formatNumber(kpis.unpaidOrPartialInvoices)} unpaid or partial`}
          subtextTone={kpis.outstandingAmount > 0 ? 'warning' : 'default'}
          icon={Receipt}
          loading={loading}
        />
        <KpiCard
          label="Low-Stock Medicines"
          value={formatNumber(kpis.lowStockMedicines)}
          subtext={`${formatNumber(kpis.expiringMedicines)} expiring within ${pharmacy.expiringWindowDays || 30}d`}
          subtextTone={kpis.lowStockMedicines > 0 ? 'danger' : 'success'}
          icon={Pill}
          loading={loading}
        />
      </section>

      {/* Charts Row: Status Donut + Last 7 Days Bar */}
      <section className="admin-charts-grid">
        <div className="panel-card col-span-5">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Appointment Status</h2>
              <p className="panel-subtitle">All-time distribution across lifecycle states</p>
            </div>
          </div>

          {loading ? (
            <div className="chart-empty">Loading appointment distribution...</div>
          ) : totalAppointments === 0 ? (
            <div className="chart-empty">No appointments recorded yet.</div>
          ) : (
            <div className="donut-layout">
              <div className="donut-wrap">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={84}
                      paddingAngle={2}
                      strokeWidth={0}
                    >
                      {donutData.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val, name) => [`${formatNumber(val)} appointments`, name]}
                      contentStyle={{
                        borderRadius: 10,
                        border: '1px solid #DDE2E0',
                        fontSize: 12.5,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="donut-center">
                  <span className="donut-center-value">{formatNumber(totalAppointments)}</span>
                  <span className="donut-center-label">Total</span>
                </div>
              </div>

              <div className="status-legend-list">
                {STATUS_CHART_CONFIG.map((item) => {
                  const count = Number(byStatus[item.key]) || 0;
                  const pct = totalAppointments > 0 ? Math.round((count / totalAppointments) * 100) : 0;
                  return (
                    <div key={item.key} className="status-legend-row">
                      <StatusBadge status={item.key} />
                      <div className="status-legend-meta">
                        <span>{formatNumber(count)}</span>
                        <span className="status-legend-pct">({pct}%)</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="panel-card col-span-7">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Appointments — Last 7 Days</h2>
              <p className="panel-subtitle">Daily scheduled volume vs. completed consultations (UTC)</p>
            </div>
          </div>

          {loading ? (
            <div className="chart-empty">Loading 7-day trend...</div>
          ) : barData.length === 0 ? (
            <div className="chart-empty">No appointments in the past 7 days.</div>
          ) : (
            <div className="chart-container">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E9F0EE" vertical={false} />
                  <XAxis
                    dataKey="shortDate"
                    tick={{ fill: '#415953', fontSize: 12 }}
                    axisLine={{ stroke: '#DDE2E0' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#676F6C', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid #DDE2E0',
                      fontSize: 12.5,
                    }}
                  />
                  <Bar
                    dataKey="count"
                    name="Total Appointments"
                    fill="#086C60"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="completed"
                    name="Completed"
                    fill="#8CE4D0"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Bottom Row: Top 3 Doctors + Billing Summary + Pharmacy Alerts */}
      <section className="admin-charts-grid">
        <div className="panel-card col-span-4">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Top 3 Doctors</h2>
              <p className="panel-subtitle">Highest appointment volume</p>
            </div>
          </div>

          {loading ? (
            <div className="chart-empty" style={{ height: 180 }}>
              Loading doctor rankings...
            </div>
          ) : topDoctors.length === 0 ? (
            <div className="chart-empty" style={{ height: 180 }}>
              No doctor appointment data yet.
            </div>
          ) : (
            <div className="ranked-list">
              {topDoctors.map((doc, idx) => (
                <div key={doc.doctorId || idx} className="ranked-item">
                  <div className="ranked-item-left">
                    <span className={`rank-pill ${idx === 0 ? 'top-one' : ''}`}>#{idx + 1}</span>
                    <div style={{ minWidth: 0 }}>
                      <div className="ranked-name">{doc.doctorName}</div>
                      <div className="ranked-meta">
                        {doc.departmentName} ({doc.departmentCode}) · {doc.specialization}
                      </div>
                    </div>
                  </div>
                  <div className="ranked-metric">
                    <div className="ranked-metric-value">{formatNumber(doc.appointmentCount)}</div>
                    <div className="ranked-metric-sub">
                      {formatNumber(doc.completedCount)} done
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel-card col-span-4">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Billing Summary</h2>
              <p className="panel-subtitle">Invoice collection and receivables</p>
            </div>
          </div>

          <div className="summary-stat-grid">
            <div className="summary-stat-box">
              <div className="summary-stat-label">Collected Revenue</div>
              <div className="summary-stat-value">{formatCurrency(billing.totalRevenue)}</div>
            </div>
            <div className="summary-stat-box">
              <div className="summary-stat-label">Outstanding</div>
              <div className="summary-stat-value">{formatCurrency(billing.outstandingAmount)}</div>
            </div>
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                color: 'var(--color-text-secondary)',
                marginBottom: 6,
              }}
            >
              <span>Collection progress</span>
              <span className="tabular-nums" style={{ fontWeight: 600 }}>
                {collectionRate}%
              </span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${collectionRate}%` }} />
            </div>
          </div>

          <div className="summary-breakdown-rows">
            <div className="summary-breakdown-row">
              <span>Total invoices</span>
              <strong className="tabular-nums">{formatNumber(billing.totalInvoices)}</strong>
            </div>
            <div className="summary-breakdown-row">
              <StatusBadge status="paid" />
              <strong className="tabular-nums">{formatNumber(billing.paidCount)}</strong>
            </div>
            <div className="summary-breakdown-row">
              <StatusBadge status="partial" />
              <strong className="tabular-nums">{formatNumber(billing.partialCount)}</strong>
            </div>
            <div className="summary-breakdown-row">
              <StatusBadge status="unpaid" />
              <strong className="tabular-nums">{formatNumber(billing.unpaidCount)}</strong>
            </div>
          </div>
        </div>

        <div className="panel-card col-span-4">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Pharmacy Alerts</h2>
              <p className="panel-subtitle">
                Stock threshold &amp; {pharmacy.expiringWindowDays || 30}-day expiry watch
              </p>
            </div>
          </div>

          <div className="summary-stat-grid">
            <div className="summary-stat-box">
              <div className="summary-stat-label">Low Stock Items</div>
              <div className="summary-stat-value">{formatNumber(pharmacy.lowStockCount)}</div>
            </div>
            <div className="summary-stat-box">
              <div className="summary-stat-label">Expiring Soon</div>
              <div className="summary-stat-value">
                {formatNumber(pharmacy.expiringWithin30Days)}
              </div>
            </div>
          </div>

          <div className="summary-breakdown-rows">
            <div className="summary-breakdown-row">
              <span>Reorder attention</span>
              <StatusBadge
                status={pharmacy.lowStockCount > 0 ? 'low-stock' : 'in-stock'}
                label={
                  pharmacy.lowStockCount > 0
                    ? `${formatNumber(pharmacy.lowStockCount)} at/below reorder`
                    : 'All stocked'
                }
              />
            </div>
            <div className="summary-breakdown-row">
              <span>Next {pharmacy.expiringWindowDays || 30} days expiry</span>
              <StatusBadge
                status={pharmacy.expiringWithin30Days > 0 ? 'expired' : 'in-stock'}
                label={
                  pharmacy.expiringWithin30Days > 0
                    ? `${formatNumber(pharmacy.expiringWithin30Days)} expiring`
                    : 'No upcoming expiry'
                }
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

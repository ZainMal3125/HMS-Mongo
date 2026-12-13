import { useMemo, useState } from 'react';
import { AlertCircle, CalendarRange, RefreshCw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import DataTable from '../../components/DataTable';
import PageHeader from '../../components/PageHeader';
import StatusBadge from '../../components/StatusBadge';
import useFetch from '../../hooks/useFetch';
import { formatCurrency, formatNumber } from '../../utils/format';
import './AdminPages.css';

function toIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

function getPresetDates(presetKey) {
  const today = new Date();
  const to = toIsoDate(today);

  if (presetKey === '30d') {
    const from = new Date(today.getTime() - 29 * 24 * 60 * 60 * 1000);
    return { from: toIsoDate(from), to };
  }
  if (presetKey === '90d') {
    const from = new Date(today.getTime() - 89 * 24 * 60 * 60 * 1000);
    return { from: toIsoDate(from), to };
  }
  if (presetKey === 'ytd') {
    const from = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
    return { from: toIsoDate(from), to };
  }
  return { from: '', to: '' };
}

export default function AdminAnalyticsPage() {
  const [draftRange, setDraftRange] = useState({ from: '', to: '' });
  const [appliedRange, setAppliedRange] = useState({ from: '', to: '' });
  const [activePreset, setActivePreset] = useState('all');
  const [validationError, setValidationError] = useState('');

  const queryParams = useMemo(() => {
    const params = {};
    if (appliedRange.from) params.from = appliedRange.from;
    if (appliedRange.to) params.to = appliedRange.to;
    return params;
  }, [appliedRange]);

  const revenueQuery = useFetch('/analytics/revenue-by-department', { params: queryParams });
  const doctorsQuery = useFetch('/analytics/busiest-doctors', {
    params: { ...queryParams, limit: 8 },
  });
  const diagnosesQuery = useFetch('/analytics/top-diagnoses', {
    params: { ...queryParams, limit: 10 },
  });
  const growthQuery = useFetch('/analytics/monthly-patient-growth', { params: queryParams });
  const statusQuery = useFetch('/analytics/appointment-status-breakdown', { params: queryParams });

  const revenueRows = revenueQuery.data?.data || [];
  const doctorRows = doctorsQuery.data?.data || [];
  const diagnosisRows = diagnosesQuery.data?.data || [];
  const growthRows = growthQuery.data?.data || [];
  const statusRows = statusQuery.data?.data || [];

  const anyLoading =
    revenueQuery.loading ||
    doctorsQuery.loading ||
    diagnosesQuery.loading ||
    growthQuery.loading ||
    statusQuery.loading;

  const firstError =
    revenueQuery.error ||
    doctorsQuery.error ||
    diagnosesQuery.error ||
    growthQuery.error ||
    statusQuery.error;

  const maxDiagnosisCount = diagnosisRows.reduce(
    (max, item) => Math.max(max, Number(item.count) || 0),
    0
  );

  const handleApplyRange = (e) => {
    e.preventDefault();
    if (draftRange.from && draftRange.to && draftRange.from > draftRange.to) {
      setValidationError('"From" date cannot be after "To" date.');
      return;
    }
    setValidationError('');
    setActivePreset('custom');
    setAppliedRange({ ...draftRange });
  };

  const handlePreset = (presetKey) => {
    const next = getPresetDates(presetKey);
    setValidationError('');
    setActivePreset(presetKey);
    setDraftRange(next);
    setAppliedRange(next);
  };

  const handleRefreshAll = () => {
    revenueQuery.refetch();
    doctorsQuery.refetch();
    diagnosesQuery.refetch();
    growthQuery.refetch();
    statusQuery.refetch();
  };

  const doctorColumns = [
    {
      key: 'doctorName',
      header: 'Doctor',
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600 }}>{row.doctorName}</div>
          <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
            {row.specialization}
          </div>
        </div>
      ),
    },
    {
      key: 'departmentName',
      header: 'Department',
      render: (row) => `${row.departmentName} (${row.departmentCode})`,
    },
    {
      key: 'totalAppointments',
      header: 'Total',
      align: 'right',
      render: (row) => <span className="tabular-nums">{formatNumber(row.totalAppointments)}</span>,
    },
    {
      key: 'completedAppointments',
      header: 'Completed',
      align: 'right',
      render: (row) => (
        <span className="tabular-nums">{formatNumber(row.completedAppointments)}</span>
      ),
    },
    {
      key: 'completionRatePct',
      header: 'Completion',
      align: 'right',
      render: (row) => <span className="tabular-nums">{row.completionRatePct ?? 0}%</span>,
    },
  ];

  const diagnosisColumns = [
    {
      key: 'diagnosis',
      header: 'Diagnosis',
      render: (row) => <span style={{ fontWeight: 600 }}>{row.diagnosis}</span>,
    },
    {
      key: 'diagnosisCode',
      header: 'ICD Code',
      render: (row) => (
        <span className="badge badge-neutral tabular-nums">{row.diagnosisCode || '—'}</span>
      ),
    },
    {
      key: 'share',
      header: 'Relative Volume',
      render: (row) => {
        const pct = maxDiagnosisCount > 0 ? Math.round((row.count / maxDiagnosisCount) * 100) : 0;
        return (
          <div className="diagnosis-bar-wrap">
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      },
    },
    {
      key: 'count',
      header: 'Cases',
      align: 'right',
      render: (row) => (
        <strong className="tabular-nums">{formatNumber(row.count)}</strong>
      ),
    },
  ];

  return (
    <div className="admin-page">
      <PageHeader
        title="Analytics"
        subtitle="Aggregation pipelines across revenue, physician workload, diagnoses, and patient growth."
        actions={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleRefreshAll}
            disabled={anyLoading}
          >
            <RefreshCw size={15} />
            <span>{anyLoading ? 'Loading...' : 'Refresh'}</span>
          </button>
        }
      />

      {/* Date Range Filter Bar */}
      <form className="filter-toolbar" onSubmit={handleApplyRange} aria-label="Analytics date filter">
        <div className="filter-toolbar-row">
          <div className="filter-presets" role="group" aria-label="Quick date presets">
            {[
              { key: 'all', label: 'All time' },
              { key: '30d', label: 'Last 30 days' },
              { key: '90d', label: 'Last 90 days' },
              { key: 'ytd', label: 'This year' },
            ].map((preset) => (
              <button
                key={preset.key}
                type="button"
                className={`filter-pill ${activePreset === preset.key ? 'active' : ''}`}
                onClick={() => handlePreset(preset.key)}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="filter-date-inputs">
            <div className="filter-date-group">
              <label htmlFor="analytics-from">From</label>
              <input
                id="analytics-from"
                type="date"
                className="input"
                value={draftRange.from}
                onChange={(e) => {
                  setDraftRange((prev) => ({ ...prev, from: e.target.value }));
                  if (validationError) setValidationError('');
                }}
              />
            </div>

            <div className="filter-date-group">
              <label htmlFor="analytics-to">To</label>
              <input
                id="analytics-to"
                type="date"
                className="input"
                value={draftRange.to}
                onChange={(e) => {
                  setDraftRange((prev) => ({ ...prev, to: e.target.value }));
                  if (validationError) setValidationError('');
                }}
              />
            </div>

            <button type="submit" className="btn btn-primary" style={{ height: 36 }}>
              <CalendarRange size={15} />
              <span>Apply</span>
            </button>

            {(appliedRange.from || appliedRange.to || draftRange.from || draftRange.to) && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 36 }}
                onClick={() => handlePreset('all')}
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {validationError && (
          <div className="form-field-error" role="alert">
            {validationError}
          </div>
        )}
      </form>

      {firstError && (
        <div
          className="error-banner"
          role="alert"
          style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 0 }}
        >
          <AlertCircle size={16} />
          <span>{firstError}</span>
        </div>
      )}

      {/* Row 1: Revenue by Department + Appointment Status Breakdown */}
      <section className="admin-charts-grid">
        <div className="panel-card col-span-7">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Revenue by Department</h2>
              <p className="panel-subtitle">Collected amounts across paid and partial invoices</p>
            </div>
          </div>

          {revenueQuery.loading ? (
            <div className="chart-empty">Loading revenue by department...</div>
          ) : revenueRows.length === 0 ? (
            <div className="chart-empty">No revenue records for the selected date range.</div>
          ) : (
            <div className="chart-container-tall">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={revenueRows}
                  margin={{ top: 10, right: 16, left: 10, bottom: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E9F0EE" vertical={false} />
                  <XAxis
                    dataKey="departmentCode"
                    tick={{ fill: '#415953', fontSize: 12 }}
                    axisLine={{ stroke: '#DDE2E0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#676F6C', fontSize: 11.5 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(val) =>
                      val >= 1000 ? `${Math.round(val / 1000)}k` : String(val)
                    }
                  />
                  <Tooltip
                    formatter={(val) => [formatCurrency(val), 'Collected Revenue']}
                    labelFormatter={(_, payload) => {
                      const row = payload?.[0]?.payload;
                      return row
                        ? `${row.departmentName} (${row.invoiceCount} invoices)`
                        : '';
                    }}
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid #DDE2E0',
                      fontSize: 12.5,
                    }}
                  />
                  <Bar
                    dataKey="totalRevenue"
                    name="Revenue"
                    fill="#086C60"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={38}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="panel-card col-span-5">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Appointment Status Breakdown</h2>
              <p className="panel-subtitle">Share of visits by current lifecycle status</p>
            </div>
          </div>

          {statusQuery.loading ? (
            <div className="chart-empty">Loading status breakdown...</div>
          ) : statusRows.length === 0 ? (
            <div className="chart-empty">No appointments in the selected date range.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="summary-stat-box">
                <div className="summary-stat-label">Total Appointments in Range</div>
                <div className="summary-stat-value">
                  {formatNumber(statusRows[0]?.totalAppointments)}
                </div>
              </div>

              {statusRows.map((row) => (
                <div key={row.status} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <StatusBadge status={row.status} />
                    <span className="tabular-nums" style={{ fontSize: 13, fontWeight: 600 }}>
                      {formatNumber(row.count)}{' '}
                      <span style={{ color: 'var(--color-text-muted)', fontWeight: 500 }}>
                        ({row.percentage}%)
                      </span>
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${row.percentage}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Row 2: Monthly Patient Growth Line Chart */}
      <section className="admin-charts-grid">
        <div className="panel-card col-span-12">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Monthly Patient Growth</h2>
              <p className="panel-subtitle">
                Monthly new patient registrations alongside running cumulative total
              </p>
            </div>
          </div>

          {growthQuery.loading ? (
            <div className="chart-empty">Loading patient growth series...</div>
          ) : growthRows.length === 0 ? (
            <div className="chart-empty">No patient registrations for the selected date range.</div>
          ) : (
            <div className="chart-container-tall">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={growthRows}
                  margin={{ top: 10, right: 20, left: 0, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E9F0EE" vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: '#415953', fontSize: 12 }}
                    axisLine={{ stroke: '#DDE2E0' }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="left"
                    allowDecimals={false}
                    tick={{ fill: '#086C60', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    allowDecimals={false}
                    tick={{ fill: '#415953', fontSize: 12 }}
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
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="newPatients"
                    name="New Patients"
                    stroke="#086C60"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#086C60' }}
                    activeDot={{ r: 5 }}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="cumulativePatients"
                    name="Cumulative Patients"
                    stroke="#415953"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={{ r: 3, fill: '#415953' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Row 3: Busiest Doctors + Top Diagnoses Tables */}
      <section className="admin-charts-grid">
        <div className="col-span-6" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="panel-header" style={{ paddingInline: 2 }}>
            <div>
              <h2 className="panel-title">Busiest Doctors</h2>
              <p className="panel-subtitle">Top physicians ranked by total and completed visits</p>
            </div>
          </div>
          <DataTable
            columns={doctorColumns}
            rows={doctorRows}
            loading={doctorsQuery.loading}
            rowKey="doctorId"
            emptyTitle="No doctor activity"
            emptyMessage="No appointments found for doctors in this date range."
          />
        </div>

        <div className="col-span-6" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="panel-header" style={{ paddingInline: 2 }}>
            <div>
              <h2 className="panel-title">Top Diagnoses</h2>
              <p className="panel-subtitle">Most frequent recorded diagnoses in medical records</p>
            </div>
          </div>
          <DataTable
            columns={diagnosisColumns}
            rows={diagnosisRows}
            loading={diagnosesQuery.loading}
            rowKey={(row) => `${row.diagnosis}-${row.diagnosisCode || 'na'}`}
            emptyTitle="No diagnoses recorded"
            emptyMessage="No medical record diagnoses match the selected date range."
          />
        </div>
      </section>
    </div>
  );
}

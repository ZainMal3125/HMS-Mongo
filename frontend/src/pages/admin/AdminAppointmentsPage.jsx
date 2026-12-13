import { useState } from 'react';
import { Calendar } from 'lucide-react';
import client from '../../api/client';
import {
  AppointmentDetailModal,
  DataTable,
  PageHeader,
  Pagination,
  StatusBadge,
} from '../../components';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatDate, formatTime } from '../../utils/format';
import './AdminPages.css';

const STATUS_OPTIONS = [
  { label: 'All Statuses', value: '' },
  { label: 'Requested', value: 'requested' },
  { label: 'Confirmed', value: 'confirmed' },
  { label: 'Completed', value: 'completed' },
  { label: 'Cancelled', value: 'cancelled' },
];

export default function AdminAppointmentsPage() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [doctorFilter, setDoctorFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Detail modal state (GET /api/appointments/:id)
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const { data: doctorsRes } = useFetch('/doctors', {
    params: { limit: 100 },
  });
  const doctors = doctorsRes?.data || [];

  const isInvalidDateRange = Boolean(startDate && endDate && startDate > endDate);

  const {
    data: appointmentsRes,
    loading,
    error,
  } = useFetch('/appointments', {
    enabled: !isInvalidDateRange,
    params: {
      page,
      limit: 10,
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(doctorFilter ? { doctorId: doctorFilter } : {}),
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
    },
  });

  const appointments = isInvalidDateRange ? [] : appointmentsRes?.data || [];
  const pagination = isInvalidDateRange ? null : appointmentsRes?.pagination;

  const openDetailModal = async (appointmentRow) => {
    setSelectedAppointment(appointmentRow);
    setDetailError('');
    setDetailLoading(true);
    setDetailModalOpen(true);

    try {
      const response = await client.get(`/appointments/${appointmentRow._id}`);
      if (response.data?.data) {
        setSelectedAppointment(response.data.data);
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load appointment details.');
      setDetailError(parsed.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetailModal = () => {
    setDetailModalOpen(false);
    setSelectedAppointment(null);
    setDetailError('');
  };

  const hasActiveFilters = Boolean(statusFilter || doctorFilter || startDate || endDate);

  const clearFilters = () => {
    setStatusFilter('');
    setDoctorFilter('');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  const columns = [
    {
      key: 'schedule',
      header: 'Date & Time',
      render: (row) => (
        <div>
          <div className="table-cell-primary tabular-nums">{formatDate(row.date)}</div>
          <div className="table-cell-secondary tabular-nums">{formatTime(row.timeSlot)}</div>
        </div>
      ),
    },
    {
      key: 'patient',
      header: 'Patient',
      render: (row) => (
        <div>
          <div className="table-cell-primary">
            {row.patientId
              ? `${row.patientId.firstName} ${row.patientId.lastName}`
              : '—'}
          </div>
          <div className="table-cell-secondary tabular-nums">
            {row.patientId?.mrn || '—'}
            {row.patientId?.phone ? ` · ${row.patientId.phone}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'doctor',
      header: 'Doctor',
      render: (row) => (
        <div>
          <div className="table-cell-primary">
            {row.doctorId
              ? `Dr. ${row.doctorId.firstName} ${row.doctorId.lastName}`
              : '—'}
          </div>
          <div className="table-cell-secondary">
            {row.doctorId?.departmentId?.name || row.doctorId?.specialization || '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (row) => (
        <span className="truncate-cell" title={row.reason || ''}>
          {row.reason || '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <div className="admin-page">
      <PageHeader
        title="Appointments"
        subtitle="Read-only schedule across all doctors. Click any appointment row to inspect details."
      />

      <div className="directory-toolbar">
        <div className="directory-toolbar-main">
          <div className="filter-presets" role="group" aria-label="Appointment status filter">
            {STATUS_OPTIONS.map((item) => (
              <button
                key={item.label}
                type="button"
                className={`filter-pill ${statusFilter === item.value ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter(item.value);
                  setPage(1);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="filter-date-inputs">
            <div className="filter-date-group">
              <label htmlFor="appt-doctor-filter">Doctor</label>
              <select
                id="appt-doctor-filter"
                className="input directory-select"
                style={{ minWidth: 220, borderRadius: 8 }}
                value={doctorFilter}
                onChange={(e) => {
                  setDoctorFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Doctors</option>
                {doctors.map((doc) => (
                  <option key={doc._id} value={doc._id}>
                    Dr. {doc.firstName} {doc.lastName}
                    {doc.departmentId?.name ? ` (${doc.departmentId.name})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-date-group">
              <label htmlFor="appt-start-date">From</label>
              <input
                id="appt-start-date"
                type="date"
                className="input"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="filter-date-group">
              <label htmlFor="appt-end-date">To</label>
              <input
                id="appt-end-date"
                type="date"
                className="input"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ height: 36 }}
                onClick={clearFilters}
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {isInvalidDateRange && (
        <div className="error-banner">
          &ldquo;From&rdquo; date cannot be after &ldquo;To&rdquo; date. Please adjust the date range.
        </div>
      )}
      {!isInvalidDateRange && error && <div className="error-banner">{error}</div>}

      <DataTable
        columns={columns}
        rows={appointments}
        loading={loading && !isInvalidDateRange}
        onRowClick={openDetailModal}
        emptyIcon={Calendar}
        emptyTitle="No appointments found"
        emptyMessage={
          hasActiveFilters
            ? 'No appointments match the selected status, doctor, or date range.'
            : 'No appointments have been recorded yet.'
        }
        footer={
          <Pagination
            pagination={pagination}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        }
      />

      <AppointmentDetailModal
        isOpen={detailModalOpen}
        onClose={closeDetailModal}
        appointment={selectedAppointment}
        loading={detailLoading}
        error={detailError}
      />
    </div>
  );
}

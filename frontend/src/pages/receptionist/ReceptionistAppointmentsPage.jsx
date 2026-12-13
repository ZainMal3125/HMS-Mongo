import { useState } from 'react';
import { Calendar, CalendarClock, Check, XCircle } from 'lucide-react';
import client from '../../api/client';
import {
  AppointmentDetailModal,
  ConfirmDialog,
  DataTable,
  FormField,
  Modal,
  PageHeader,
  Pagination,
  StatusBadge,
  useToast,
} from '../../components';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatDate, formatTime } from '../../utils/format';
import '../admin/AdminPages.css';
import './ReceptionistPages.css';

const STATUS_TABS = [
  { label: 'All', value: '' },
  { label: 'Requested', value: 'requested' },
  { label: 'Confirmed', value: 'confirmed' },
  { label: 'Completed', value: 'completed' },
  { label: 'Cancelled', value: 'cancelled' },
];

function toDateInputValue(isoDate) {
  if (!isoDate) return '';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
}

export default function ReceptionistAppointmentsPage() {
  const toast = useToast();

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [doctorFilter, setDoctorFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Detail modal state (GET /api/appointments/:id)
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Confirm row loading state
  const [confirmingId, setConfirmingId] = useState('');

  // Cancel ConfirmDialog state
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  // Reschedule modal state
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleSlot, setRescheduleSlot] = useState('');
  const [rescheduleError, setRescheduleError] = useState('');
  const [rescheduling, setRescheduling] = useState(false);

  const { data: doctorsRes } = useFetch('/doctors', { params: { limit: 100 } });
  const doctors = doctorsRes?.data || [];

  const isInvalidDateRange = Boolean(startDate && endDate && startDate > endDate);

  const {
    data: appointmentsRes,
    loading,
    error,
    refetch,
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

  const rescheduleDoctorId =
    rescheduleTarget?.doctorId?._id || rescheduleTarget?.doctorId || '';

  const {
    data: slotsRes,
    loading: slotsLoading,
    error: slotsError,
    refetch: refetchSlots,
  } = useFetch('/appointments/available-slots', {
    enabled: Boolean(rescheduleTarget && rescheduleDoctorId && rescheduleDate),
    params: {
      doctorId: rescheduleDoctorId,
      date: rescheduleDate,
    },
  });

  const slotsData = slotsRes?.data || null;
  const availableSlots = slotsData?.availableSlots || [];

  const appointments = isInvalidDateRange ? [] : appointmentsRes?.data || [];
  const pagination = isInvalidDateRange ? null : appointmentsRes?.pagination;

  const openDetailModal = async (row) => {
    setSelectedAppointment(row);
    setDetailError('');
    setDetailLoading(true);
    setDetailOpen(true);

    try {
      const response = await client.get(`/appointments/${row._id}`);
      if (response.data?.data) {
        setSelectedAppointment(response.data.data);
      }
    } catch (err) {
      setDetailError(parseApiError(err, 'Unable to load appointment details.').message);
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetailModal = () => {
    setDetailOpen(false);
    setSelectedAppointment(null);
    setDetailError('');
  };

  const handleConfirmAppointment = async (row) => {
    setConfirmingId(row._id);
    try {
      await client.patch(`/appointments/${row._id}/confirm`, {});
      toast.success('Appointment confirmed.');
      refetch();
    } catch (err) {
      toast.error(parseApiError(err, 'Unable to confirm appointment.').message);
    } finally {
      setConfirmingId('');
    }
  };

  const openRescheduleModal = (row) => {
    setRescheduleTarget(row);
    setRescheduleDate(toDateInputValue(row.date));
    setRescheduleSlot('');
    setRescheduleError('');
  };

  const closeRescheduleModal = () => {
    if (rescheduling) return;
    setRescheduleTarget(null);
    setRescheduleDate('');
    setRescheduleSlot('');
    setRescheduleError('');
  };

  const handleRescheduleSubmit = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget) return;

    if (!rescheduleDate) {
      setRescheduleError('Please select a date.');
      return;
    }
    if (!rescheduleSlot) {
      setRescheduleError('Please choose an available time slot.');
      return;
    }

    setRescheduling(true);
    setRescheduleError('');

    try {
      await client.patch(`/appointments/${rescheduleTarget._id}/reschedule`, {
        date: rescheduleDate,
        timeSlot: rescheduleSlot,
      });
      toast.success('Appointment rescheduled.');
      setRescheduleTarget(null);
      setRescheduleDate('');
      setRescheduleSlot('');
      refetch();
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to reschedule appointment.');
      setRescheduleError(parsed.message);
      if (err?.response?.status === 409) {
        refetchSlots();
      }
    } finally {
      setRescheduling(false);
    }
  };

  const handleCancelConfirm = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await client.patch(`/appointments/${cancelTarget._id}/cancel`, {});
      toast.success('Appointment cancelled.');
      setCancelTarget(null);
      refetch();
    } catch (err) {
      toast.error(parseApiError(err, 'Unable to cancel appointment.').message);
    } finally {
      setCancelling(false);
    }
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
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => {
        const canConfirm = row.status === 'requested';
        const canRescheduleOrCancel =
          row.status === 'requested' || row.status === 'confirmed';

        if (!canConfirm && !canRescheduleOrCancel) {
          return <span className="table-cell-secondary">—</span>;
        }

        const isRowConfirming = confirmingId === row._id;

        return (
          <div className="table-actions" onClick={(e) => e.stopPropagation()}>
            {canConfirm && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={isRowConfirming}
                onClick={() => handleConfirmAppointment(row)}
              >
                <Check size={13} />
                <span>{isRowConfirming ? 'Confirming...' : 'Confirm'}</span>
              </button>
            )}
            {canRescheduleOrCancel && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isRowConfirming}
                  onClick={() => openRescheduleModal(row)}
                >
                  <CalendarClock size={13} />
                  <span>Reschedule</span>
                </button>
                <button
                  type="button"
                  className="btn btn-soft-danger btn-sm"
                  disabled={isRowConfirming}
                  onClick={() => setCancelTarget(row)}
                >
                  <XCircle size={13} />
                  <span>Cancel</span>
                </button>
              </>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="admin-page">
      <PageHeader
        title="Appointments"
        subtitle="Confirm requested visits, reschedule active slots, or cancel appointments. Click a row to view details."
      />

      <div className="directory-toolbar">
        <div className="directory-toolbar-main">
          <div className="filter-presets" role="group" aria-label="Appointment status tabs">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.label}
                type="button"
                className={`filter-pill ${statusFilter === tab.value ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter(tab.value);
                  setPage(1);
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="filter-date-inputs">
            <div className="filter-date-group">
              <label htmlFor="rec-appt-doctor">Doctor</label>
              <select
                id="rec-appt-doctor"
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
              <label htmlFor="rec-appt-from">From</label>
              <input
                id="rec-appt-from"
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
              <label htmlFor="rec-appt-to">To</label>
              <input
                id="rec-appt-to"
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
            : 'No appointments have been scheduled yet.'
        }
        footer={
          <Pagination
            pagination={pagination}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        }
      />

      {/* Detail Modal (GET /api/appointments/:id) */}
      <AppointmentDetailModal
        isOpen={detailOpen}
        onClose={closeDetailModal}
        appointment={selectedAppointment}
        loading={detailLoading}
        error={detailError}
      />

      {/* Reschedule Modal (GET /api/appointments/available-slots + PATCH /:id/reschedule) */}
      <Modal
        isOpen={Boolean(rescheduleTarget)}
        onClose={closeRescheduleModal}
        title="Reschedule Appointment"
        subtitle={
          rescheduleTarget?.doctorId
            ? `Dr. ${rescheduleTarget.doctorId.firstName} ${rescheduleTarget.doctorId.lastName}`
            : 'Choose a new date and free time slot'
        }
        size="md"
        closeOnBackdrop={!rescheduling}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={closeRescheduleModal}
              disabled={rescheduling}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="reschedule-appointment-form"
              className="btn btn-primary"
              disabled={rescheduling || slotsLoading || !rescheduleDate || !rescheduleSlot}
            >
              {rescheduling ? 'Saving...' : 'Confirm Reschedule'}
            </button>
          </>
        }
      >
        {rescheduleTarget && (
          <form id="reschedule-appointment-form" onSubmit={handleRescheduleSubmit}>
            <div className="reschedule-summary">
              <div className="reschedule-summary-title">
                {rescheduleTarget.patientId
                  ? `${rescheduleTarget.patientId.firstName} ${rescheduleTarget.patientId.lastName}`
                  : 'Patient'}
                {rescheduleTarget.patientId?.mrn ? ` (${rescheduleTarget.patientId.mrn})` : ''}
              </div>
              <div className="reschedule-summary-meta tabular-nums">
                Current slot: {formatDate(rescheduleTarget.date)} ·{' '}
                {formatTime(rescheduleTarget.timeSlot)}
              </div>
            </div>

            {rescheduleError && (
              <div className="error-banner" style={{ marginBottom: 14 }} role="alert">
                {rescheduleError}
              </div>
            )}

            <FormField label="New Date" htmlFor="reschedule-date" required>
              <input
                id="reschedule-date"
                type="date"
                className="input"
                value={rescheduleDate}
                onChange={(e) => {
                  setRescheduleDate(e.target.value);
                  setRescheduleSlot('');
                  setRescheduleError('');
                }}
                required
              />
            </FormField>

            <FormField
              label={`Available Time Slots${slotsData?.day ? ` (${slotsData.day})` : ''}`}
              required
              hint="Only open slots from the doctor's weekly schedule are shown."
            >
              {!rescheduleDate ? (
                <div className="slot-empty-box">Pick a date to load available slots.</div>
              ) : slotsLoading ? (
                <div className="slot-empty-box">Loading free slots...</div>
              ) : slotsError ? (
                <div className="error-banner">{slotsError}</div>
              ) : slotsData && !slotsData.isAvailable ? (
                <div className="slot-empty-box">
                  This doctor is currently marked unavailable for appointments.
                </div>
              ) : slotsData && slotsData.scheduledSlots?.length === 0 ? (
                <div className="slot-empty-box">
                  Doctor has no scheduled shifts on {slotsData.day}.
                </div>
              ) : availableSlots.length === 0 ? (
                <div className="slot-empty-box">
                  No free slots available on {formatDate(rescheduleDate)}.
                </div>
              ) : (
                <div className="slot-grid" role="radiogroup" aria-label="Available time slots">
                  {availableSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      className={`slot-pill ${rescheduleSlot === slot ? 'selected' : ''}`}
                      onClick={() => {
                        setRescheduleSlot(slot);
                        setRescheduleError('');
                      }}
                      aria-pressed={rescheduleSlot === slot}
                    >
                      {formatTime(slot)}
                    </button>
                  ))}
                </div>
              )}
            </FormField>
          </form>
        )}
      </Modal>

      {/* Cancel Confirmation Dialog (PATCH /api/appointments/:id/cancel) */}
      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        onClose={() => !cancelling && setCancelTarget(null)}
        onConfirm={handleCancelConfirm}
        title="Cancel Appointment"
        message={
          cancelTarget
            ? `Cancel appointment for ${
                cancelTarget.patientId
                  ? `${cancelTarget.patientId.firstName} ${cancelTarget.patientId.lastName}`
                  : 'this patient'
              } with ${
                cancelTarget.doctorId
                  ? `Dr. ${cancelTarget.doctorId.firstName} ${cancelTarget.doctorId.lastName}`
                  : 'the doctor'
              } on ${formatDate(cancelTarget.date)} at ${formatTime(cancelTarget.timeSlot)}? This will free the time slot.`
            : ''
        }
        confirmLabel="Cancel Appointment"
        cancelLabel="Keep Appointment"
        variant="danger"
        loading={cancelling}
      />
    </div>
  );
}

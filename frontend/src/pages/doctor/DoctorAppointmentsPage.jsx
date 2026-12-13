import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Check, FilePlus2, XCircle } from 'lucide-react';
import client from '../../api/client';
import {
  AppointmentDetailModal,
  ConfirmDialog,
  DataTable,
  PageHeader,
  Pagination,
  StatusBadge,
  useToast,
} from '../../components';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatDate, formatTime } from '../../utils/format';
import '../admin/AdminPages.css';

const STATUS_TABS = [
  { label: 'All', value: '' },
  { label: 'Requested', value: 'requested' },
  { label: 'Confirmed', value: 'confirmed' },
  { label: 'Completed', value: 'completed' },
  { label: 'Cancelled', value: 'cancelled' },
];

function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function DoctorAppointmentsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const todayIso = getLocalTodayIso();

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  // Detail modal state (GET /api/appointments/:id)
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Complete row loading state
  const [completingId, setCompletingId] = useState('');

  // Cancel ConfirmDialog state
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const {
    data: appointmentsRes,
    loading,
    error,
    refetch,
  } = useFetch('/appointments', {
    params: {
      page,
      limit: 10,
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(dateFilter ? { date: dateFilter } : {}),
    },
  });

  const appointments = appointmentsRes?.data || [];
  const pagination = appointmentsRes?.pagination;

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

  const handleCompleteAppointment = async (row) => {
    setCompletingId(row._id);
    try {
      await client.patch(`/appointments/${row._id}/complete`, {});
      toast.success('Appointment marked as completed.');
      refetch();
    } catch (err) {
      toast.error(parseApiError(err, 'Unable to complete appointment.').message);
    } finally {
      setCompletingId('');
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

  const hasActiveFilters = Boolean(statusFilter || dateFilter);

  const clearFilters = () => {
    setStatusFilter('');
    setDateFilter('');
    setPage(1);
  };

  const columns = [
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
      key: 'date',
      header: 'Date',
      render: (row) => <span className="tabular-nums">{formatDate(row.date)}</span>,
    },
    {
      key: 'timeSlot',
      header: 'Time Slot',
      render: (row) => <span className="tabular-nums">{formatTime(row.timeSlot)}</span>,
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
        const canComplete = row.status === 'confirmed';
        const canCancel = row.status === 'requested' || row.status === 'confirmed';
        const canWriteRecord = row.status === 'confirmed' || row.status === 'completed';

        if (!canComplete && !canCancel && !canWriteRecord) {
          return <span className="table-cell-secondary">—</span>;
        }

        const isRowCompleting = completingId === row._id;

        return (
          <div className="table-actions" onClick={(e) => e.stopPropagation()}>
            {canComplete && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={isRowCompleting}
                onClick={() => handleCompleteAppointment(row)}
              >
                <Check size={13} />
                <span>{isRowCompleting ? 'Completing...' : 'Complete'}</span>
              </button>
            )}
            {canWriteRecord && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isRowCompleting}
                onClick={() => navigate(`/doctor/records/new?appointmentId=${row._id}`)}
              >
                <FilePlus2 size={13} />
                <span>Write record</span>
              </button>
            )}
            {canCancel && (
              <button
                type="button"
                className="btn btn-soft-danger btn-sm"
                disabled={isRowCompleting}
                onClick={() => setCancelTarget(row)}
              >
                <XCircle size={13} />
                <span>Cancel</span>
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const canWriteSelectedRecord =
    selectedAppointment &&
    (selectedAppointment.status === 'confirmed' || selectedAppointment.status === 'completed');

  return (
    <div className="admin-page">
      <PageHeader
        title="My Appointments"
        subtitle="View your scheduled visits, mark confirmed consultations complete, or open a clinical record. Click a row for details."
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
              <label htmlFor="doc-appt-date">Date</label>
              <input
                id="doc-appt-date"
                type="date"
                className="input"
                value={dateFilter}
                onChange={(e) => {
                  setDateFilter(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <button
              type="button"
              className={`filter-pill ${dateFilter === todayIso ? 'active' : ''}`}
              style={{ height: 36 }}
              onClick={() => {
                setDateFilter(dateFilter === todayIso ? '' : todayIso);
                setPage(1);
              }}
            >
              Today
            </button>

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

      {error && <div className="error-banner">{error}</div>}

      <DataTable
        columns={columns}
        rows={appointments}
        loading={loading}
        onRowClick={openDetailModal}
        emptyIcon={Calendar}
        emptyTitle="No appointments found"
        emptyMessage={
          hasActiveFilters
            ? 'No appointments match the selected status or date filter.'
            : 'You do not have any appointments scheduled yet.'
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
        footerActions={
          canWriteSelectedRecord ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const apptId = selectedAppointment._id;
                closeDetailModal();
                navigate(`/doctor/records/new?appointmentId=${apptId}`);
              }}
            >
              <FilePlus2 size={14} />
              <span>Write record</span>
            </button>
          ) : null
        }
      />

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

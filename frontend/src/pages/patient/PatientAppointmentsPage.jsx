import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, CalendarPlus, XCircle } from 'lucide-react';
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

export default function PatientAppointmentsPage() {
  const toast = useToast();

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');

  // Detail modal state (GET /api/appointments/:id)
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Cancel ConfirmDialog state (PATCH /api/appointments/:id/cancel)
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

  const handleCancelConfirm = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await client.patch(`/appointments/${cancelTarget._id}/cancel`, {});
      toast.success('Appointment cancelled.');
      if (selectedAppointment?._id === cancelTarget._id) {
        closeDetailModal();
      }
      setCancelTarget(null);
      refetch();
    } catch (err) {
      toast.error(parseApiError(err, 'Unable to cancel appointment.').message);
    } finally {
      setCancelling(false);
    }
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
            {[row.doctorId?.departmentId?.name, row.doctorId?.specialization]
              .filter(Boolean)
              .join(' · ') || '—'}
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
        const canCancel = row.status === 'requested' || row.status === 'confirmed';
        if (!canCancel) {
          return <span className="table-cell-secondary">—</span>;
        }
        return (
          <div className="table-actions" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="btn btn-soft-danger btn-sm"
              onClick={() => setCancelTarget(row)}
            >
              <XCircle size={13} />
              <span>Cancel</span>
            </button>
          </div>
        );
      },
    },
  ];

  const canCancelSelected =
    selectedAppointment &&
    (selectedAppointment.status === 'requested' ||
      selectedAppointment.status === 'confirmed');

  return (
    <div className="admin-page">
      <PageHeader
        title="My Appointments"
        subtitle="Track your requested, confirmed, completed, and cancelled visits. Click a row for details."
        actions={
          <Link to="/patient/book" className="btn btn-primary">
            <CalendarPlus size={15} />
            <span>Book Appointment</span>
          </Link>
        }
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
          statusFilter
            ? `You do not have any ${statusFilter} appointments.`
            : 'You have not booked any appointments yet.'
        }
        footer={
          <Pagination
            pagination={pagination}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        }
      />

      <AppointmentDetailModal
        isOpen={detailOpen}
        onClose={closeDetailModal}
        appointment={selectedAppointment}
        loading={detailLoading}
        error={detailError}
        footerActions={
          canCancelSelected ? (
            <button
              type="button"
              className="btn btn-soft-danger"
              onClick={() => setCancelTarget(selectedAppointment)}
            >
              <XCircle size={14} />
              <span>Cancel Appointment</span>
            </button>
          ) : null
        }
      />

      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        onClose={() => !cancelling && setCancelTarget(null)}
        onConfirm={handleCancelConfirm}
        title="Cancel Appointment"
        message={
          cancelTarget
            ? `Cancel your appointment with ${
                cancelTarget.doctorId
                  ? `Dr. ${cancelTarget.doctorId.firstName} ${cancelTarget.doctorId.lastName}`
                  : 'this doctor'
              } on ${formatDate(cancelTarget.date)} at ${formatTime(cancelTarget.timeSlot)}?`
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

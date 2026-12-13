import Modal from './Modal';
import StatusBadge from './StatusBadge';
import { formatCurrency, formatDate, formatTime } from '../utils/format';
import '../pages/admin/AdminPages.css';

export default function AppointmentDetailModal({
  isOpen,
  onClose,
  appointment,
  loading = false,
  error = '',
  footerActions = null,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Appointment Details"
      subtitle={
        appointment
          ? `${formatDate(appointment.date)} · ${formatTime(appointment.timeSlot)}`
          : 'Appointment record'
      }
      size="md"
      footer={
        <>
          {footerActions}
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      {error && <div className="error-banner">{error}</div>}

      {loading && !appointment ? (
        <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-muted)' }}>
          Loading appointment details...
        </div>
      ) : appointment ? (
        <div className="detail-sections">
          {loading && (
            <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
              Refreshing latest details...
            </div>
          )}

          <section className="detail-section">
            <div className="detail-section-header">
              <h3 className="detail-section-title">Visit Summary</h3>
              <StatusBadge status={appointment.status} />
            </div>

            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">Date</span>
                <span className="detail-value tabular-nums">
                  {formatDate(appointment.date)}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Time Slot</span>
                <span className="detail-value tabular-nums">
                  {formatTime(appointment.timeSlot)}
                </span>
              </div>
              <div className="detail-item detail-item-full">
                <span className="detail-label">Reason for Visit</span>
                <span className="detail-value">{appointment.reason || '—'}</span>
              </div>
              {appointment.notes && (
                <div className="detail-item detail-item-full">
                  <span className="detail-label">Notes</span>
                  <span className="detail-value">{appointment.notes}</span>
                </div>
              )}
            </div>
          </section>

          <section className="detail-section">
            <div className="detail-section-header">
              <h3 className="detail-section-title">Patient</h3>
            </div>

            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">Name</span>
                <span className="detail-value">
                  {appointment.patientId
                    ? `${appointment.patientId.firstName} ${appointment.patientId.lastName}`
                    : '—'}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">MRN</span>
                <span className="detail-value">
                  {appointment.patientId?.mrn ? (
                    <span className="mono-code tabular-nums">{appointment.patientId.mrn}</span>
                  ) : (
                    '—'
                  )}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Phone</span>
                <span className="detail-value tabular-nums">
                  {appointment.patientId?.phone || '—'}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Gender / Blood Group</span>
                <span className="detail-value">
                  {[appointment.patientId?.gender, appointment.patientId?.bloodGroup]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </span>
              </div>
            </div>
          </section>

          <section className="detail-section">
            <div className="detail-section-header">
              <h3 className="detail-section-title">Doctor & Department</h3>
            </div>

            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">Doctor</span>
                <span className="detail-value">
                  {appointment.doctorId
                    ? `Dr. ${appointment.doctorId.firstName} ${appointment.doctorId.lastName}`
                    : '—'}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Specialization</span>
                <span className="detail-value">
                  {appointment.doctorId?.specialization || '—'}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Department</span>
                <span className="detail-value">
                  {appointment.doctorId?.departmentId?.name
                    ? `${appointment.doctorId.departmentId.name}${
                        appointment.doctorId.departmentId.floor
                          ? ` · ${appointment.doctorId.departmentId.floor}`
                          : ''
                      }`
                    : '—'}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Consultation Fee</span>
                <span className="detail-value tabular-nums">
                  {appointment.doctorId?.fee !== undefined
                    ? formatCurrency(appointment.doctorId.fee)
                    : '—'}
                </span>
              </div>
            </div>
          </section>

          {(appointment.status === 'cancelled' ||
            appointment.cancelledBy ||
            appointment.cancelReason) && (
            <section className="detail-section">
              <div className="detail-section-header">
                <h3 className="detail-section-title">Cancellation Details</h3>
              </div>

              <div className="detail-grid">
                <div className="detail-item">
                  <span className="detail-label">Cancelled By</span>
                  <span className="detail-value">
                    {appointment.cancelledBy
                      ? `${appointment.cancelledBy.fullName || appointment.cancelledBy.email} (${appointment.cancelledBy.role})`
                      : '—'}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Cancel Reason</span>
                  <span className="detail-value">
                    {appointment.cancelReason || 'No reason provided'}
                  </span>
                </div>
              </div>
            </section>
          )}
        </div>
      ) : null}
    </Modal>
  );
}

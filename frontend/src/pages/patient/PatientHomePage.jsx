import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  FileText,
  Receipt,
  XCircle,
} from 'lucide-react';
import client from '../../api/client';
import {
  AppointmentDetailModal,
  KpiCard,
  PageHeader,
  StatusBadge,
} from '../../components';
import { useAuth } from '../../context/AuthContext';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatDate, formatTime } from '../../utils/format';
import { getDisplayName } from '../../utils/roles';
import '../admin/AdminPages.css';
import './PatientPages.css';

function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function PatientHomePage() {
  const { user } = useAuth();
  const displayName = getDisplayName(user);
  const mrn = user?.profile?.mrn;
  const todayIso = getLocalTodayIso();

  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const {
    data: appointmentsRes,
    loading,
    error,
  } = useFetch('/appointments', {
    params: { limit: 100 },
  });

  const appointments = appointmentsRes?.data || [];

  const counts = appointments.reduce(
    (acc, appt) => {
      if (appt.status && acc[appt.status] !== undefined) {
        acc[appt.status] += 1;
      }
      return acc;
    },
    { requested: 0, confirmed: 0, completed: 0, cancelled: 0 }
  );

  const nextAppointment =
    appointments
      .filter((appt) => {
        if (appt.status !== 'confirmed' && appt.status !== 'requested') return false;
        const apptDate = String(appt.date || '').slice(0, 10);
        return apptDate >= todayIso;
      })
      .sort((a, b) => {
        const dateDiff = String(a.date || '').localeCompare(String(b.date || ''));
        if (dateDiff !== 0) return dateDiff;
        return String(a.timeSlot || '').localeCompare(String(b.timeSlot || ''));
      })[0] || null;

  const openDetailModal = async (appt) => {
    setSelectedAppointment(appt);
    setDetailError('');
    setDetailLoading(true);
    setDetailOpen(true);

    try {
      const response = await client.get(`/appointments/${appt._id}`);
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

  return (
    <div className="admin-page">
      <PageHeader
        title={`Welcome, ${displayName}`}
        subtitle={
          mrn
            ? `Patient Portal · MRN ${mrn} · Overview of your appointments and quick actions.`
            : 'Patient Portal · Overview of your appointments and quick actions.'
        }
        actions={
          <Link to="/patient/book" className="btn btn-primary">
            <CalendarPlus size={15} />
            <span>Book Appointment</span>
          </Link>
        }
      />

      {error && <div className="error-banner">{error}</div>}

      {/* Counts by status from GET /api/appointments */}
      <div className="kpi-grid-6">
        <KpiCard
          label="Requested"
          value={counts.requested}
          subtext="Pending receptionist confirmation"
          subtextTone={counts.requested > 0 ? 'warning' : 'default'}
          icon={Clock}
          loading={loading}
        />
        <KpiCard
          label="Confirmed"
          value={counts.confirmed}
          subtext="Approved upcoming visits"
          icon={Calendar}
          loading={loading}
        />
        <KpiCard
          label="Completed"
          value={counts.completed}
          subtext="Past completed visits"
          subtextTone={counts.completed > 0 ? 'success' : 'default'}
          icon={CheckCircle2}
          loading={loading}
        />
        <KpiCard
          label="Cancelled"
          value={counts.cancelled}
          subtext="Cancelled appointments"
          icon={XCircle}
          loading={loading}
        />
      </div>

      {/* Next upcoming confirmed/requested appointment */}
      <section className="panel-card">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Next Upcoming Appointment</h2>
            <p className="panel-subtitle">
              Your earliest upcoming confirmed or requested visit
            </p>
          </div>
          <Link to="/patient/appointments" className="btn btn-secondary btn-sm">
            <span>All appointments</span>
            <ArrowRight size={13} />
          </Link>
        </div>

        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="skeleton-block" style={{ width: '55%', height: 20 }} />
            <span className="skeleton-block" style={{ width: '80%', height: 16 }} />
          </div>
        ) : nextAppointment ? (
          <div className="patient-next-visit">
            <div className="patient-next-highlight">
              <div className="patient-next-meta">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span className="patient-next-date">
                    {formatDate(nextAppointment.date)} · {formatTime(nextAppointment.timeSlot)}
                  </span>
                  <StatusBadge status={nextAppointment.status} />
                </div>
                <div className="patient-next-doctor">
                  {nextAppointment.doctorId
                    ? `Dr. ${nextAppointment.doctorId.firstName} ${nextAppointment.doctorId.lastName}`
                    : 'Doctor'}
                  {nextAppointment.doctorId?.departmentId?.name
                    ? ` · ${nextAppointment.doctorId.departmentId.name}`
                    : ''}
                  {nextAppointment.doctorId?.specialization
                    ? ` (${nextAppointment.doctorId.specialization})`
                    : ''}
                </div>
                <div className="patient-next-reason">
                  Reason: {nextAppointment.reason || 'Consultation'}
                </div>
              </div>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => openDetailModal(nextAppointment)}
              >
                View Details
              </button>
            </div>
          </div>
        ) : (
          <div className="slot-empty-box" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
            <span>You have no upcoming confirmed or requested appointments.</span>
            <Link to="/patient/book" className="btn btn-primary btn-sm">
              <CalendarPlus size={14} />
              <span>Book Appointment</span>
            </Link>
          </div>
        )}
      </section>

      {/* Quick links */}
      <section className="patient-quick-links" aria-label="Quick links">
        <Link to="/patient/book" className="patient-quick-card">
          <div className="patient-quick-left">
            <span className="patient-quick-icon">
              <CalendarPlus size={18} />
            </span>
            <div>
              <div className="patient-quick-title">Book Appointment</div>
              <div className="patient-quick-sub">Pick a department, doctor &amp; slot</div>
            </div>
          </div>
          <ArrowRight size={16} color="var(--color-text-muted)" />
        </Link>

        <Link to="/patient/invoices" className="patient-quick-card">
          <div className="patient-quick-left">
            <span className="patient-quick-icon">
              <Receipt size={18} />
            </span>
            <div>
              <div className="patient-quick-title">My Invoices</div>
              <div className="patient-quick-sub">View bills and payment status</div>
            </div>
          </div>
          <ArrowRight size={16} color="var(--color-text-muted)" />
        </Link>

        <Link to="/patient/records" className="patient-quick-card">
          <div className="patient-quick-left">
            <span className="patient-quick-icon">
              <FileText size={18} />
            </span>
            <div>
              <div className="patient-quick-title">My Records</div>
              <div className="patient-quick-sub">Diagnoses, prescriptions &amp; labs</div>
            </div>
          </div>
          <ArrowRight size={16} color="var(--color-text-muted)" />
        </Link>
      </section>

      <AppointmentDetailModal
        isOpen={detailOpen}
        onClose={closeDetailModal}
        appointment={selectedAppointment}
        loading={detailLoading}
        error={detailError}
      />
    </div>
  );
}

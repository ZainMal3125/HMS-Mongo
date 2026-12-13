import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Stethoscope,
} from 'lucide-react';
import client from '../../api/client';
import {
  AppointmentDetailModal,
  KpiCard,
  PageHeader,
  StatusBadge,
} from '../../components';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatCurrency, formatDate, formatTime } from '../../utils/format';
import '../admin/AdminPages.css';
import '../receptionist/ReceptionistPages.css';

const DAY_ORDER = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sortWeeklySchedule(schedule) {
  if (!Array.isArray(schedule)) return [];
  return [...schedule].sort((a, b) => {
    const dayDiff = (DAY_ORDER[a.day] || 99) - (DAY_ORDER[b.day] || 99);
    if (dayDiff !== 0) return dayDiff;
    return String(a.start || '').localeCompare(String(b.start || ''));
  });
}

export default function DoctorProfilePage() {
  const todayIso = getLocalTodayIso();

  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const {
    data: profileRes,
    loading: profileLoading,
    error: profileError,
  } = useFetch('/doctors/me');

  const {
    data: todayRes,
    loading: todayLoading,
    error: todayError,
  } = useFetch('/appointments', {
    params: { date: todayIso, limit: 50 },
  });

  const doctor = profileRes?.data || null;
  const sortedSchedule = sortWeeklySchedule(doctor?.weeklySchedule);
  const todayAppointments = todayRes?.data || [];
  const todayTotal = todayRes?.pagination?.total ?? todayAppointments.length;

  const confirmedCount = todayAppointments.filter((a) => a.status === 'confirmed').length;
  const requestedCount = todayAppointments.filter((a) => a.status === 'requested').length;
  const completedCount = todayAppointments.filter((a) => a.status === 'completed').length;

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

  return (
    <div className="admin-page">
      <PageHeader
        title={doctor ? `Dr. ${doctor.firstName} ${doctor.lastName}` : 'My Profile'}
        subtitle={
          doctor?.specialization
            ? `${doctor.specialization}${
                doctor.departmentId?.name ? ` · ${doctor.departmentId.name}` : ''
              }`
            : 'Your clinician profile, weekly schedule, and today’s appointments summary.'
        }
        actions={
          <Link to="/doctor/appointments" className="btn btn-primary">
            <Calendar size={15} />
            <span>My Appointments</span>
          </Link>
        }
      />

      {profileError && <div className="error-banner">{profileError}</div>}
      {todayError && <div className="error-banner">{todayError}</div>}

      {/* Today's own appointments summary */}
      <div className="kpi-grid-6">
        <KpiCard
          label={`Today (${formatDate(todayIso)})`}
          value={todayTotal}
          subtext={todayTotal === 1 ? '1 appointment scheduled' : `${todayTotal} appointments scheduled`}
          icon={Calendar}
          loading={todayLoading}
        />
        <KpiCard
          label="Confirmed Today"
          value={confirmedCount}
          subtext="Ready for consultation"
          icon={Stethoscope}
          loading={todayLoading}
        />
        <KpiCard
          label="Requested Today"
          value={requestedCount}
          subtext="Awaiting receptionist confirmation"
          subtextTone={requestedCount > 0 ? 'warning' : 'default'}
          icon={Clock}
          loading={todayLoading}
        />
        <KpiCard
          label="Completed Today"
          value={completedCount}
          subtext="Finished consultations"
          subtextTone={completedCount > 0 ? 'success' : 'default'}
          icon={CheckCircle2}
          loading={todayLoading}
        />
      </div>

      <div className="admin-charts-grid">
        {/* Profile details */}
        <section className="panel-card col-span-6">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Doctor Profile</h2>
              <p className="panel-subtitle">Account and department details</p>
            </div>
            {doctor && (
              <StatusBadge
                status={doctor.isAvailable !== false ? 'active' : 'inactive'}
                label={doctor.isAvailable !== false ? 'Available' : 'Unavailable'}
              />
            )}
          </div>

          {profileLoading && !doctor ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span className="skeleton-block" style={{ width: '65%', height: 18 }} />
              <span className="skeleton-block" style={{ width: '85%', height: 18 }} />
              <span className="skeleton-block" style={{ width: '50%', height: 18 }} />
            </div>
          ) : doctor ? (
            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">Full Name</span>
                <span className="detail-value">
                  Dr. {doctor.firstName} {doctor.lastName}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Specialization</span>
                <span className="detail-value">{doctor.specialization || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Department</span>
                <span className="detail-value">
                  {doctor.departmentId?.name || '—'}
                  {doctor.departmentId?.code ? ` (${doctor.departmentId.code})` : ''}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Floor / Location</span>
                <span className="detail-value">{doctor.departmentId?.floor || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">License Number</span>
                <span className="detail-value">
                  <span className="mono-code">{doctor.licenseNumber || '—'}</span>
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Phone</span>
                <span className="detail-value tabular-nums">{doctor.phone || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Consultation Fee</span>
                <span className="detail-value tabular-nums">{formatCurrency(doctor.fee)}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Login Email</span>
                <span className="detail-value">{doctor.userId?.email || '—'}</span>
              </div>
            </div>
          ) : null}
        </section>

        {/* Weekly schedule */}
        <section className="panel-card col-span-6">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Weekly Schedule</h2>
              <p className="panel-subtitle">
                {sortedSchedule.length} configured shift{sortedSchedule.length === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          {profileLoading && !doctor ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span className="skeleton-block" style={{ width: '100%', height: 42 }} />
              <span className="skeleton-block" style={{ width: '100%', height: 42 }} />
              <span className="skeleton-block" style={{ width: '100%', height: 42 }} />
            </div>
          ) : sortedSchedule.length === 0 ? (
            <div className="detail-empty-note">
              No weekly consultation shifts are configured for your profile.
            </div>
          ) : (
            <div className="doctor-schedule-list">
              {sortedSchedule.map((slot, idx) => (
                <div
                  key={`${slot.day}-${slot.start}-${slot.end}-${idx}`}
                  className="doctor-schedule-row"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span className="doctor-schedule-day">{slot.day}</span>
                    <div>
                      <div className="doctor-schedule-hours">
                        {formatTime(slot.start)} – {formatTime(slot.end)}
                      </div>
                      <div className="table-cell-secondary tabular-nums">
                        {slot.start} – {slot.end} (24h)
                      </div>
                    </div>
                  </div>
                  <span className="doctor-schedule-slot">
                    {slot.slotMinutes ?? 30} min / slot
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Today's appointments preview */}
        <section className="panel-card col-span-12">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Today&apos;s Appointments</h2>
              <p className="panel-subtitle">{formatDate(todayIso)} · Click an item to view details</p>
            </div>
            <Link to="/doctor/appointments" className="btn btn-secondary btn-sm">
              <span>View all</span>
              <ArrowRight size={13} />
            </Link>
          </div>

          {todayLoading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span className="skeleton-block" style={{ width: '100%', height: 44 }} />
              <span className="skeleton-block" style={{ width: '100%', height: 44 }} />
            </div>
          ) : todayAppointments.length === 0 ? (
            <div className="detail-empty-note">
              You have no appointments scheduled for today ({formatDate(todayIso)}).
            </div>
          ) : (
            <div className="ranked-list">
              {todayAppointments.slice(0, 6).map((appt) => (
                <button
                  key={appt._id}
                  type="button"
                  className="ranked-item"
                  style={{ width: '100%', textAlign: 'left' }}
                  onClick={() => openDetailModal(appt)}
                >
                  <div className="ranked-item-left">
                    <span className="doctor-schedule-day tabular-nums">
                      {formatTime(appt.timeSlot)}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div className="ranked-name">
                        {appt.patientId
                          ? `${appt.patientId.firstName} ${appt.patientId.lastName}`
                          : 'Patient'}
                      </div>
                      <div className="ranked-meta">
                        {appt.patientId?.mrn ? `${appt.patientId.mrn} · ` : ''}
                        {appt.reason || 'Consultation'}
                      </div>
                    </div>
                  </div>
                  <StatusBadge status={appt.status} />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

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

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarCheck2, CheckCircle2 } from 'lucide-react';
import client from '../../api/client';
import {
  FormField,
  PageHeader,
  StatusBadge,
  useToast,
} from '../../components';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatCurrency, formatDate, formatTime } from '../../utils/format';
import '../admin/AdminPages.css';
import '../receptionist/ReceptionistPages.css';
import './PatientPages.css';

function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function PatientBookPage() {
  const toast = useToast();
  const todayIso = getLocalTodayIso();

  const [departmentId, setDepartmentId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState('');
  const [timeSlot, setTimeSlot] = useState('');
  const [reason, setReason] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [bookedAppointment, setBookedAppointment] = useState(null);

  const {
    data: departmentsRes,
    loading: departmentsLoading,
    error: departmentsError,
  } = useFetch('/departments');

  const departments = departmentsRes?.data || [];

  const {
    data: doctorsRes,
    loading: doctorsLoading,
    error: doctorsError,
  } = useFetch('/doctors', {
    enabled: Boolean(departmentId),
    params: {
      departmentId,
      limit: 100,
    },
  });

  const doctors = doctorsRes?.data || [];
  const selectedDoctor = doctors.find((d) => d._id === doctorId) || null;
  const isPastDate = Boolean(date && date < todayIso);

  const {
    data: slotsRes,
    loading: slotsLoading,
    error: slotsError,
    refetch: refetchSlots,
  } = useFetch('/appointments/available-slots', {
    enabled: Boolean(doctorId && date && !isPastDate),
    params: {
      doctorId,
      date,
    },
  });

  const slotsData = slotsRes?.data || null;
  const availableSlots = slotsData?.availableSlots || [];

  const handleDepartmentChange = (nextDeptId) => {
    setDepartmentId(nextDeptId);
    setDoctorId('');
    setTimeSlot('');
    setSubmitError('');
    setFieldErrors({});
  };

  const handleDoctorSelect = (doc) => {
    if (doc.isAvailable === false) return;
    setDoctorId(doc._id);
    setTimeSlot('');
    setSubmitError('');
    setFieldErrors((prev) => ({ ...prev, doctorId: undefined, timeSlot: undefined }));
  };

  const handleDateChange = (nextDate) => {
    setDate(nextDate);
    setTimeSlot('');
    setSubmitError('');
    setFieldErrors((prev) => ({
      ...prev,
      date: nextDate && nextDate < todayIso ? 'Please choose today or a future date.' : undefined,
      timeSlot: undefined,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    const nextErrors = {};
    if (!departmentId) nextErrors.departmentId = 'Please select a department.';
    if (!doctorId) nextErrors.doctorId = 'Please select a doctor.';
    if (!date) {
      nextErrors.date = 'Please pick an appointment date.';
    } else if (date < todayIso) {
      nextErrors.date = 'Past dates are not allowed.';
    }
    if (!timeSlot) nextErrors.timeSlot = 'Please select an available time slot.';
    if (!reason.trim()) {
      nextErrors.reason = 'Please enter a reason for your visit.';
    } else if (reason.trim().length > 500) {
      nextErrors.reason = 'Reason cannot exceed 500 characters.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setFieldErrors({});

    try {
      const response = await client.post('/appointments', {
        doctorId,
        date,
        timeSlot,
        reason: reason.trim(),
      });

      const created = response.data?.data || null;
      setBookedAppointment(created);
      toast.success('Appointment request submitted.');
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to submit appointment request.');
      setSubmitError(parsed.message);
      setFieldErrors(parsed.fieldErrors);

      if (err?.response?.status === 409) {
        setTimeSlot('');
        refetchSlots();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetBooking = () => {
    setBookedAppointment(null);
    setDepartmentId('');
    setDoctorId('');
    setDate('');
    setTimeSlot('');
    setReason('');
    setSubmitError('');
    setFieldErrors({});
  };

  return (
    <div className="admin-page">
      <PageHeader
        title="Book Appointment"
        subtitle="Select a department, choose a doctor, pick an open time slot, and submit your visit request."
        actions={
          <Link to="/patient/appointments" className="btn btn-secondary">
            <span>My Appointments</span>
          </Link>
        }
      />

      {bookedAppointment ? (
        <section className="booking-success-card" role="status">
          <div className="booking-success-header">
            <CheckCircle2 size={22} style={{ marginTop: 2, flexShrink: 0 }} />
            <div>
              <h2 className="booking-success-title">Appointment Request Submitted</h2>
              <p className="booking-success-text">
                Your appointment request is <strong>pending confirmation by the receptionist</strong>.
                You can track its status on your appointments page.
              </p>
            </div>
          </div>

          <div className="detail-section" style={{ backgroundColor: 'var(--color-bg-surface)' }}>
            <div className="detail-section-header">
              <h3 className="detail-section-title">Request Summary</h3>
              <StatusBadge status={bookedAppointment.status || 'requested'} />
            </div>
            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">Doctor</span>
                <span className="detail-value">
                  {bookedAppointment.doctorId
                    ? `Dr. ${bookedAppointment.doctorId.firstName} ${bookedAppointment.doctorId.lastName}`
                    : '—'}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Department</span>
                <span className="detail-value">
                  {bookedAppointment.doctorId?.departmentId?.name || '—'}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Date &amp; Time</span>
                <span className="detail-value tabular-nums">
                  {formatDate(bookedAppointment.date)} · {formatTime(bookedAppointment.timeSlot)}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Consultation Fee</span>
                <span className="detail-value tabular-nums">
                  {bookedAppointment.doctorId?.fee !== undefined
                    ? formatCurrency(bookedAppointment.doctorId.fee)
                    : '—'}
                </span>
              </div>
              <div className="detail-item detail-item-full">
                <span className="detail-label">Reason</span>
                <span className="detail-value">{bookedAppointment.reason}</span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link to="/patient/appointments" className="btn btn-primary">
              <span>Go to My Appointments</span>
              <ArrowRight size={15} />
            </Link>
            <button type="button" className="btn btn-secondary" onClick={handleResetBooking}>
              Book Another Appointment
            </button>
          </div>
        </section>
      ) : (
        <div className="booking-layout">
          <form className="panel-card" onSubmit={handleSubmit} noValidate>
            {submitError && (
              <div className="error-banner" role="alert" style={{ marginBottom: 0 }}>
                {submitError}
              </div>
            )}

            {/* Step 1: Department */}
            <div className="booking-step">
              <div className="booking-step-header">
                <span className="booking-step-num">1</span>
                <h2 className="booking-step-title">Choose Department</h2>
              </div>

              {departmentsError && <div className="error-banner">{departmentsError}</div>}

              <FormField
                label="Department"
                htmlFor="book-department"
                required
                error={fieldErrors.departmentId}
              >
                <select
                  id="book-department"
                  className="input"
                  value={departmentId}
                  onChange={(e) => handleDepartmentChange(e.target.value)}
                  disabled={departmentsLoading || submitting}
                >
                  <option value="">
                    {departmentsLoading ? 'Loading departments...' : 'Select a department'}
                  </option>
                  {departments.map((dept) => (
                    <option key={dept._id} value={dept._id}>
                      {dept.name}
                      {dept.floor ? ` (${dept.floor})` : ''}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            {/* Step 2: Doctor */}
            <div className="booking-step">
              <div className="booking-step-header">
                <span className="booking-step-num">2</span>
                <h2 className="booking-step-title">Choose Doctor</h2>
              </div>

              {doctorsError && <div className="error-banner">{doctorsError}</div>}

              {!departmentId ? (
                <div className="slot-empty-box">Select a department first to view its doctors.</div>
              ) : doctorsLoading ? (
                <div className="slot-empty-box">Loading doctors...</div>
              ) : doctors.length === 0 ? (
                <div className="slot-empty-box">
                  No active doctors found in this department.
                </div>
              ) : (
                <div className="doctor-pick-grid" role="radiogroup" aria-label="Doctors">
                  {doctors.map((doc) => {
                    const isSelected = doctorId === doc._id;
                    const unavailable = doc.isAvailable === false;
                    return (
                      <button
                        key={doc._id}
                        type="button"
                        className={`doctor-pick-card ${isSelected ? 'selected' : ''}`}
                        disabled={unavailable || submitting}
                        onClick={() => handleDoctorSelect(doc)}
                        aria-pressed={isSelected}
                      >
                        <div className="doctor-pick-top">
                          <span className="doctor-pick-name">
                            Dr. {doc.firstName} {doc.lastName}
                          </span>
                          {unavailable && (
                            <StatusBadge status="inactive" label="Unavailable" showDot={false} />
                          )}
                        </div>
                        <span className="doctor-pick-spec">{doc.specialization || 'General'}</span>
                        <span className="doctor-pick-fee">
                          Fee: {formatCurrency(doc.fee)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {fieldErrors.doctorId && (
                <span className="form-field-error">{fieldErrors.doctorId}</span>
              )}
            </div>

            {/* Step 3: Date & Available Slots */}
            <div className="booking-step">
              <div className="booking-step-header">
                <span className="booking-step-num">3</span>
                <h2 className="booking-step-title">Pick Date &amp; Available Slot</h2>
              </div>

              <FormField
                label="Appointment Date"
                htmlFor="book-date"
                required
                error={fieldErrors.date}
                hint="Past dates are disabled."
              >
                <input
                  id="book-date"
                  type="date"
                  className="input"
                  min={todayIso}
                  value={date}
                  onChange={(e) => handleDateChange(e.target.value)}
                  disabled={!doctorId || submitting}
                />
              </FormField>

              <FormField
                label={`Free Time Slots${slotsData?.day ? ` (${slotsData.day})` : ''}`}
                required
                error={fieldErrors.timeSlot}
              >
                {!doctorId ? (
                  <div className="slot-empty-box">Select a doctor first.</div>
                ) : !date ? (
                  <div className="slot-empty-box">Pick a date to load available slots.</div>
                ) : isPastDate ? (
                  <div className="slot-empty-box">Please select today or a future date.</div>
                ) : slotsLoading ? (
                  <div className="slot-empty-box">Loading free slots...</div>
                ) : slotsError ? (
                  <div className="error-banner" style={{ marginBottom: 0 }}>
                    {slotsError}
                  </div>
                ) : slotsData && !slotsData.isAvailable ? (
                  <div className="slot-empty-box">
                    This doctor is currently unavailable for appointments.
                  </div>
                ) : slotsData && slotsData.scheduledSlots?.length === 0 ? (
                  <div className="slot-empty-box">
                    Doctor has no scheduled shifts on {slotsData.day}.
                  </div>
                ) : availableSlots.length === 0 ? (
                  <div className="slot-empty-box">
                    No free slots available on {formatDate(date)}. Please try another date.
                  </div>
                ) : (
                  <div className="slot-grid" role="radiogroup" aria-label="Available time slots">
                    {availableSlots.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        className={`slot-pill ${timeSlot === slot ? 'selected' : ''}`}
                        onClick={() => {
                          setTimeSlot(slot);
                          setSubmitError('');
                          setFieldErrors((prev) => ({ ...prev, timeSlot: undefined }));
                        }}
                        disabled={submitting}
                        aria-pressed={timeSlot === slot}
                      >
                        {formatTime(slot)}
                      </button>
                    ))}
                  </div>
                )}
              </FormField>
            </div>

            {/* Step 4: Reason & Submit */}
            <div className="booking-step">
              <div className="booking-step-header">
                <span className="booking-step-num">4</span>
                <h2 className="booking-step-title">Reason for Visit</h2>
              </div>

              <FormField
                label="Reason"
                htmlFor="book-reason"
                required
                error={fieldErrors.reason}
                hint={`${reason.length}/500 characters`}
              >
                <textarea
                  id="book-reason"
                  className="input booking-textarea"
                  maxLength={500}
                  placeholder="Briefly describe your symptoms or purpose of visit..."
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, reason: undefined }));
                  }}
                  disabled={submitting}
                />
              </FormField>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting || slotsLoading}
                >
                  <CalendarCheck2 size={15} />
                  <span>{submitting ? 'Submitting Request...' : 'Request Appointment'}</span>
                </button>
              </div>
            </div>
          </form>

          {/* Selection summary sidebar */}
          <aside className="panel-card">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Booking Summary</h2>
                <p className="panel-subtitle">Review before submitting</p>
              </div>
            </div>

            <div className="summary-breakdown-rows">
              <div className="summary-breakdown-row">
                <span className="detail-label">Department</span>
                <span className="detail-value">
                  {departments.find((d) => d._id === departmentId)?.name || '—'}
                </span>
              </div>
              <div className="summary-breakdown-row">
                <span className="detail-label">Doctor</span>
                <span className="detail-value">
                  {selectedDoctor
                    ? `Dr. ${selectedDoctor.firstName} ${selectedDoctor.lastName}`
                    : '—'}
                </span>
              </div>
              <div className="summary-breakdown-row">
                <span className="detail-label">Specialization</span>
                <span className="detail-value">{selectedDoctor?.specialization || '—'}</span>
              </div>
              <div className="summary-breakdown-row">
                <span className="detail-label">Consultation Fee</span>
                <span className="detail-value tabular-nums">
                  {selectedDoctor ? formatCurrency(selectedDoctor.fee) : '—'}
                </span>
              </div>
              <div className="summary-breakdown-row">
                <span className="detail-label">Date</span>
                <span className="detail-value tabular-nums">
                  {date && !isPastDate ? formatDate(date) : '—'}
                </span>
              </div>
              <div className="summary-breakdown-row">
                <span className="detail-label">Time Slot</span>
                <span className="detail-value tabular-nums">
                  {timeSlot ? formatTime(timeSlot) : '—'}
                </span>
              </div>
            </div>

            <div className="form-note-box" style={{ marginBottom: 0 }}>
              Submitted requests start as <strong>Requested</strong> until confirmed by a
              receptionist.
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

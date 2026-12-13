import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import client from '../../api/client';
import { PageHeader, useToast } from '../../components';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatDate, formatTime } from '../../utils/format';
import MedicalRecordForm from './MedicalRecordForm';
import PatientHistoryModal from './PatientHistoryModal';
import '../admin/AdminPages.css';

export default function DoctorNewRecordPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const appointmentId = searchParams.get('appointmentId') || '';
  const navigate = useNavigate();
  const toast = useToast();

  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');
  const [serverFieldErrors, setServerFieldErrors] = useState({});
  const [conflictRecordId, setConflictRecordId] = useState('');
  const [historyPatientId, setHistoryPatientId] = useState('');

  // Fetch appointment details when appointmentId is supplied
  const {
    data: apptRes,
    loading: apptLoading,
    error: apptError,
  } = useFetch(`/appointments/${appointmentId}`, {
    enabled: Boolean(appointmentId),
  });

  // When no appointmentId is supplied, load doctor's appointments so he can choose an eligible one
  const { data: apptsListRes, loading: apptsListLoading } = useFetch('/appointments', {
    enabled: !appointmentId,
    params: { limit: 100 },
  });

  const eligibleAppointments = useMemo(
    () =>
      (apptsListRes?.data || []).filter(
        (a) => a.status === 'confirmed' || a.status === 'completed'
      ),
    [apptsListRes]
  );

  const appointment = apptRes?.data || null;
  const patient = appointment?.patientId || null;

  // Check if a record already exists for this appointment so we can link to edit it
  useEffect(() => {
    let active = true;
    setConflictRecordId('');
    setServerError('');
    setServerFieldErrors({});

    const patientId = patient?._id;
    if (!appointmentId || !patientId) return undefined;

    client
      .get('/records', { params: { patientId, limit: 100 } })
      .then((res) => {
        if (!active) return;
        const match = (res.data?.data || []).find(
          (r) => (r.appointmentId?._id || r.appointmentId) === appointmentId
        );
        if (match?._id) {
          setConflictRecordId(match._id);
        }
      })
      .catch(() => {
        // Ignore lookup failures; POST 409 handler also resolves conflicts
      });

    return () => {
      active = false;
    };
  }, [appointmentId, patient?._id]);

  const resolveExistingRecordId = async () => {
    if (conflictRecordId) return conflictRecordId;
    if (!patient?._id) return '';
    try {
      const res = await client.get('/records', {
        params: { patientId: patient._id, limit: 100 },
      });
      const match = (res.data?.data || []).find(
        (r) => (r.appointmentId?._id || r.appointmentId) === appointmentId
      );
      return match?._id || '';
    } catch {
      return '';
    }
  };

  const handleSubmit = async (payload) => {
    setSubmitting(true);
    setServerError('');
    setServerFieldErrors({});

    try {
      await client.post('/records', {
        appointmentId,
        ...payload,
      });
      toast.success('Medical record created.');
      navigate('/doctor/records');
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to create medical record.');
      setServerError(parsed.message);
      setServerFieldErrors(parsed.fieldErrors);

      if (err?.response?.status === 409) {
        const existingId = await resolveExistingRecordId();
        if (existingId) {
          setConflictRecordId(existingId);
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="admin-page">
      <PageHeader
        title="Write Medical Record"
        subtitle="Create a clinical encounter record for a confirmed or completed appointment."
        actions={
          <Link to="/doctor/records" className="btn btn-secondary">
            <ArrowLeft size={15} />
            <span>Back to Records</span>
          </Link>
        }
      />

      {!appointmentId ? (
        <section className="panel-card">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Select Appointment</h2>
              <p className="panel-subtitle">
                Choose one of your confirmed or completed appointments to write a medical record.
              </p>
            </div>
            <Link to="/doctor/appointments" className="btn btn-secondary btn-sm">
              Go to My Appointments
            </Link>
          </div>

          {apptsListLoading ? (
            <div style={{ padding: '16px 0', color: 'var(--color-text-muted)' }}>
              Loading appointments...
            </div>
          ) : eligibleAppointments.length === 0 ? (
            <div className="detail-empty-note">
              No confirmed or completed appointments found.
            </div>
          ) : (
            <div className="ranked-list">
              {eligibleAppointments.map((appt) => (
                <button
                  key={appt._id}
                  type="button"
                  className="ranked-item"
                  style={{ width: '100%', textAlign: 'left' }}
                  onClick={() => setSearchParams({ appointmentId: appt._id })}
                >
                  <div>
                    <div className="ranked-name">
                      {appt.patientId
                        ? `${appt.patientId.firstName} ${appt.patientId.lastName} (${appt.patientId.mrn})`
                        : 'Patient'}
                    </div>
                    <div className="ranked-meta tabular-nums">
                      {formatDate(appt.date)} · {formatTime(appt.timeSlot)} · {appt.status}
                      {appt.reason ? ` · ${appt.reason}` : ''}
                    </div>
                  </div>
                  <span className="btn btn-primary btn-sm">Select</span>
                </button>
              ))}
            </div>
          )}
        </section>
      ) : apptLoading && !appointment ? (
        <section className="panel-card">
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-muted)' }}>
            Loading appointment details...
          </div>
        </section>
      ) : apptError ? (
        <div className="error-banner">{apptError}</div>
      ) : appointment ? (
        <>
          {conflictRecordId && !serverError && (
            <div
              className="error-banner"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <span>A medical record already exists for this appointment.</span>
              <Link to={`/doctor/records/${conflictRecordId}/edit`} className="btn btn-primary btn-sm">
                Edit Existing Record
              </Link>
            </div>
          )}

          <MedicalRecordForm
            mode="create"
            patient={patient}
            appointment={appointment}
            onSubmit={handleSubmit}
            submitting={submitting}
            serverError={serverError}
            serverFieldErrors={serverFieldErrors}
            conflictRecordId={conflictRecordId}
            onCancel={() => navigate(-1)}
            onOpenHistory={(pid) => setHistoryPatientId(pid)}
          />
        </>
      ) : null}

      <PatientHistoryModal
        isOpen={Boolean(historyPatientId)}
        onClose={() => setHistoryPatientId('')}
        patientId={historyPatientId}
      />
    </div>
  );
}

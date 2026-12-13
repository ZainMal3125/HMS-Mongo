import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import client from '../../api/client';
import { PageHeader, useToast } from '../../components';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import MedicalRecordForm from './MedicalRecordForm';
import PatientHistoryModal from './PatientHistoryModal';
import '../admin/AdminPages.css';

export default function DoctorEditRecordPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');
  const [serverFieldErrors, setServerFieldErrors] = useState({});
  const [historyPatientId, setHistoryPatientId] = useState('');

  const {
    data: recordRes,
    loading,
    error,
  } = useFetch(`/records/${id}`, {
    enabled: Boolean(id),
  });

  const record = recordRes?.data || null;

  const handleSubmit = async (payload) => {
    setSubmitting(true);
    setServerError('');
    setServerFieldErrors({});

    try {
      await client.put(`/records/${id}`, payload);
      toast.success('Medical record updated.');
      navigate('/doctor/records');
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to update medical record.');
      setServerError(parsed.message);
      setServerFieldErrors(parsed.fieldErrors);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="admin-page">
      <PageHeader
        title="Edit Medical Record"
        subtitle="Update diagnosis, vitals, clinical notes, and replace or append prescriptions and lab orders."
        actions={
          <Link to="/doctor/records" className="btn btn-secondary">
            <ArrowLeft size={15} />
            <span>Back to Records</span>
          </Link>
        }
      />

      {error && <div className="error-banner">{error}</div>}

      {loading && !record ? (
        <section className="panel-card">
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-muted)' }}>
            Loading medical record...
          </div>
        </section>
      ) : record ? (
        <MedicalRecordForm
          mode="edit"
          patient={record.patientId}
          appointment={record.appointmentId}
          initialRecord={record}
          onSubmit={handleSubmit}
          submitting={submitting}
          serverError={serverError}
          serverFieldErrors={serverFieldErrors}
          onCancel={() => navigate('/doctor/records')}
          onOpenHistory={(pid) => setHistoryPatientId(pid)}
        />
      ) : null}

      <PatientHistoryModal
        isOpen={Boolean(historyPatientId)}
        onClose={() => setHistoryPatientId('')}
        patientId={historyPatientId}
      />
    </div>
  );
}

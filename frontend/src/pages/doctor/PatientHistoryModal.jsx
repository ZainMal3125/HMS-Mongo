import { Link } from 'react-router-dom';
import { Calendar, Edit3 } from 'lucide-react';
import { Modal } from '../../components';
import { useAuth } from '../../context/AuthContext';
import useFetch from '../../hooks/useFetch';
import { formatDate, formatTime } from '../../utils/format';
import '../admin/AdminPages.css';
import './DoctorPages.css';

export function RecordClinicalDetails({ record }) {
  if (!record) return null;

  const vitals = record.vitals || {};
  const hasVitals =
    vitals.bloodPressure ||
    vitals.heartRate !== undefined && vitals.heartRate !== null ||
    vitals.temperatureC !== undefined && vitals.temperatureC !== null ||
    vitals.weightKg !== undefined && vitals.weightKg !== null;

  const prescriptions = Array.isArray(record.prescriptions) ? record.prescriptions : [];
  const labOrders = Array.isArray(record.labOrders) ? record.labOrders : [];

  return (
    <div className="detail-sections">
      <div className="detail-grid">
        <div className="detail-item">
          <span className="detail-label">Diagnosis</span>
          <span className="detail-value">
            {record.diagnosis}
            {record.diagnosisCode && (
              <span className="mono-code" style={{ marginLeft: 8 }}>
                {record.diagnosisCode}
              </span>
            )}
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">Visit / Follow-up Date</span>
          <span className="detail-value tabular-nums">
            {formatDate(record.visitDate)}
            {record.followUpDate ? ` · Follow-up: ${formatDate(record.followUpDate)}` : ''}
          </span>
        </div>
        {record.chiefComplaint && (
          <div className="detail-item detail-item-full">
            <span className="detail-label">Chief Complaint</span>
            <span className="detail-value">{record.chiefComplaint}</span>
          </div>
        )}
        {record.notes && (
          <div className="detail-item detail-item-full">
            <span className="detail-label">Clinical Notes</span>
            <span className="detail-value" style={{ whiteSpace: 'pre-wrap' }}>
              {record.notes}
            </span>
          </div>
        )}
      </div>

      <div>
        <div className="detail-label" style={{ marginBottom: 6 }}>
          Vitals
        </div>
        {hasVitals ? (
          <div className="clinical-vitals-cards">
            <div className="clinical-vital-box">
              <span className="detail-label">Blood Pressure</span>
              <span className="detail-value tabular-nums">{vitals.bloodPressure || '—'}</span>
            </div>
            <div className="clinical-vital-box">
              <span className="detail-label">Heart Rate</span>
              <span className="detail-value tabular-nums">
                {vitals.heartRate !== undefined && vitals.heartRate !== null
                  ? `${vitals.heartRate} bpm`
                  : '—'}
              </span>
            </div>
            <div className="clinical-vital-box">
              <span className="detail-label">Temperature</span>
              <span className="detail-value tabular-nums">
                {vitals.temperatureC !== undefined && vitals.temperatureC !== null
                  ? `${vitals.temperatureC} °C`
                  : '—'}
              </span>
            </div>
            <div className="clinical-vital-box">
              <span className="detail-label">Weight</span>
              <span className="detail-value tabular-nums">
                {vitals.weightKg !== undefined && vitals.weightKg !== null
                  ? `${vitals.weightKg} kg`
                  : '—'}
              </span>
            </div>
          </div>
        ) : (
          <div className="detail-empty-note">No vitals recorded.</div>
        )}
      </div>

      <div>
        <div className="detail-label" style={{ marginBottom: 6 }}>
          Prescriptions ({prescriptions.length})
        </div>
        {prescriptions.length === 0 ? (
          <div className="detail-empty-note">No prescriptions added.</div>
        ) : (
          <div className="detail-table-wrap">
            <table className="detail-line-table">
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>Dosage</th>
                  <th>Frequency</th>
                  <th>Duration</th>
                  <th>Instructions</th>
                </tr>
              </thead>
              <tbody>
                {prescriptions.map((rx, idx) => (
                  <tr key={`${rx.medicineName}-${idx}`}>
                    <td style={{ fontWeight: 600 }}>{rx.medicineName}</td>
                    <td>{rx.dosage}</td>
                    <td>{rx.frequency}</td>
                    <td className="tabular-nums">{rx.durationDays}d</td>
                    <td>{rx.instructions || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <div className="detail-label" style={{ marginBottom: 6 }}>
          Lab Orders ({labOrders.length})
        </div>
        {labOrders.length === 0 ? (
          <div className="detail-empty-note">No lab orders requested.</div>
        ) : (
          <div className="detail-table-wrap">
            <table className="detail-line-table">
              <thead>
                <tr>
                  <th>Test</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Result Summary</th>
                </tr>
              </thead>
              <tbody>
                {labOrders.map((lab, idx) => (
                  <tr key={`${lab.testName}-${idx}`}>
                    <td style={{ fontWeight: 600 }}>{lab.testName}</td>
                    <td>
                      <span className={`clinical-badge-chip ${lab.priority || 'routine'}`}>
                        {lab.priority || 'routine'}
                      </span>
                    </td>
                    <td>
                      <span className={`clinical-badge-chip ${lab.status || 'ordered'}`}>
                        {lab.status || 'ordered'}
                      </span>
                    </td>
                    <td>{lab.resultSummary || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PatientHistoryModal({ isOpen, onClose, patientId }) {
  const { user } = useAuth();
  const {
    data: historyRes,
    loading,
    error,
  } = useFetch(`/records/patient/${patientId}/history`, {
    enabled: Boolean(isOpen && patientId),
  });

  const patient = historyRes?.patient;
  const records = historyRes?.data || [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Patient Medical History"
      subtitle={
        patient
          ? `${patient.firstName} ${patient.lastName} · ${patient.mrn}`
          : 'Chronological encounter timeline'
      }
      size="lg"
      footer={
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      }
    >
      {error && <div className="error-banner">{error}</div>}

      {loading && !historyRes ? (
        <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-muted)' }}>
          Loading chronological medical history...
        </div>
      ) : (
        <div className="detail-sections">
          {patient && (
            <section className="detail-section">
              <div className="detail-section-header">
                <h3 className="detail-section-title">Patient Summary</h3>
                <span className="mono-code tabular-nums">{patient.mrn}</span>
              </div>
              <div className="detail-grid">
                <div className="detail-item">
                  <span className="detail-label">Patient</span>
                  <span className="detail-value">
                    {patient.firstName} {patient.lastName}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Demographics</span>
                  <span className="detail-value">
                    {[patient.gender, patient.bloodGroup, patient.dob ? `DOB ${formatDate(patient.dob)}` : null]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </span>
                </div>
                <div className="detail-item detail-item-full">
                  <span className="detail-label">Allergies</span>
                  {Array.isArray(patient.allergies) && patient.allergies.length > 0 ? (
                    <div className="allergy-tags" style={{ marginTop: 2 }}>
                      {patient.allergies.map((allergy) => (
                        <span key={allergy} className="allergy-tag">
                          {allergy}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="detail-value">No known allergies recorded</span>
                  )}
                </div>
              </div>
            </section>
          )}

          {records.length === 0 ? (
            <div className="detail-empty-note" style={{ textAlign: 'center', padding: '20px 0' }}>
              No medical records found for this patient yet.
            </div>
          ) : (
            <div className="history-timeline">
              {records.map((rec) => {
                const doctorName = rec.doctorId
                  ? `Dr. ${rec.doctorId.firstName} ${rec.doctorId.lastName}`
                  : 'Doctor';
                const deptName = rec.doctorId?.departmentId?.name;

                const doctorId = rec.doctorId?._id || rec.doctorId;
                const isOwnRecord = Boolean(user?.refId && doctorId === user.refId);

                return (
                  <div key={rec._id} className="history-item">
                    <span className="history-dot" aria-hidden="true" />
                    <article className="history-card">
                      <div className="history-card-header">
                        <div>
                          <div className="table-cell-primary" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <Calendar size={14} />
                            <span className="tabular-nums">{formatDate(rec.visitDate)}</span>
                            {rec.appointmentId?.timeSlot && (
                              <span className="table-cell-secondary tabular-nums" style={{ marginTop: 0 }}>
                                · {formatTime(rec.appointmentId.timeSlot)}
                              </span>
                            )}
                          </div>
                          <div className="table-cell-secondary">
                            {doctorName}
                            {rec.doctorId?.specialization ? ` · ${rec.doctorId.specialization}` : ''}
                            {deptName ? ` (${deptName})` : ''}
                          </div>
                        </div>

                        {isOwnRecord && (
                          <Link
                            to={`/doctor/records/${rec._id}/edit`}
                            className="btn btn-secondary btn-sm"
                            onClick={onClose}
                          >
                            <Edit3 size={13} />
                            <span>Edit</span>
                          </Link>
                        )}
                      </div>

                      <RecordClinicalDetails record={rec} />
                    </article>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

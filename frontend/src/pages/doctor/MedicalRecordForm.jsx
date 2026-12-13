import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { History, Plus, Trash2 } from 'lucide-react';
import { FormField, StatusBadge } from '../../components';
import useFetch from '../../hooks/useFetch';
import { formatDate, formatTime } from '../../utils/format';
import '../admin/AdminPages.css';
import './DoctorPages.css';

const LAB_PRIORITIES = ['routine', 'urgent', 'stat'];
const LAB_STATUSES = ['ordered', 'completed', 'cancelled'];
const BP_REGEX = /^\d{2,3}\/\d{2,3}$/;
const DIAGNOSIS_CODE_REGEX = /^[A-Z0-9.-]{1,20}$/i;
const MAX_PRESCRIPTIONS = 30;
const MAX_LAB_ORDERS = 25;

const EMPTY_RX = () => ({
  medicineId: '',
  medicineName: '',
  dosage: '',
  frequency: '',
  durationDays: '5',
  instructions: '',
});

const EMPTY_LAB = () => ({
  testName: '',
  priority: 'routine',
  status: 'ordered',
  resultSummary: '',
});

function toDateInput(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function mapRxFromRecord(rx) {
  return {
    medicineId: rx.medicineId?._id || rx.medicineId || '',
    medicineName: rx.medicineName || '',
    dosage: rx.dosage || '',
    frequency: rx.frequency || '',
    durationDays: rx.durationDays !== undefined ? String(rx.durationDays) : '5',
    instructions: rx.instructions || '',
  };
}

function mapLabFromRecord(lab) {
  return {
    testName: lab.testName || '',
    priority: lab.priority || 'routine',
    status: lab.status || 'ordered',
    resultSummary: lab.resultSummary || '',
    orderedAt: lab.orderedAt || undefined,
  };
}

export default function MedicalRecordForm({
  mode = 'create',
  patient,
  appointment,
  initialRecord = null,
  onSubmit,
  submitting = false,
  serverError = '',
  serverFieldErrors = {},
  conflictRecordId = '',
  onCancel,
  onOpenHistory,
}) {
  const isEdit = mode === 'edit';

  const { data: medicinesRes } = useFetch('/medicines', {
    params: { isActive: 'true', limit: 100 },
  });
  const medicines = useMemo(() => medicinesRes?.data || [], [medicinesRes]);
  const medicineById = useMemo(
    () => new Map(medicines.map((m) => [m._id, m])),
    [medicines]
  );

  const [visitDate, setVisitDate] = useState(getTodayIso());
  const [diagnosis, setDiagnosis] = useState('');
  const [diagnosisCode, setDiagnosisCode] = useState('');
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [notes, setNotes] = useState('');

  const [bloodPressure, setBloodPressure] = useState('');
  const [heartRate, setHeartRate] = useState('');
  const [temperatureC, setTemperatureC] = useState('');
  const [weightKg, setWeightKg] = useState('');

  const [prescriptionsMode, setPrescriptionsMode] = useState('replace');
  const [replaceRx, setReplaceRx] = useState([]);
  const [pushRx, setPushRx] = useState([EMPTY_RX()]);

  const [labOrdersMode, setLabOrdersMode] = useState('replace');
  const [replaceLabs, setReplaceLabs] = useState([]);
  const [pushLabs, setPushLabs] = useState([EMPTY_LAB()]);

  const [localErrors, setLocalErrors] = useState({});

  useEffect(() => {
    if (isEdit && initialRecord) {
      setVisitDate(toDateInput(initialRecord.visitDate) || getTodayIso());
      setDiagnosis(initialRecord.diagnosis || '');
      setDiagnosisCode(initialRecord.diagnosisCode || '');
      setChiefComplaint(initialRecord.chiefComplaint || '');
      setFollowUpDate(toDateInput(initialRecord.followUpDate));
      setNotes(initialRecord.notes || '');

      const v = initialRecord.vitals || {};
      setBloodPressure(v.bloodPressure || '');
      setHeartRate(v.heartRate !== undefined && v.heartRate !== null ? String(v.heartRate) : '');
      setTemperatureC(
        v.temperatureC !== undefined && v.temperatureC !== null ? String(v.temperatureC) : ''
      );
      setWeightKg(v.weightKg !== undefined && v.weightKg !== null ? String(v.weightKg) : '');

      setReplaceRx((initialRecord.prescriptions || []).map(mapRxFromRecord));
      setReplaceLabs((initialRecord.labOrders || []).map(mapLabFromRecord));
      setPushRx([EMPTY_RX()]);
      setPushLabs([EMPTY_LAB()]);
      setPrescriptionsMode('replace');
      setLabOrdersMode('replace');
    } else if (!isEdit) {
      setVisitDate(toDateInput(appointment?.date) || getTodayIso());
    }
  }, [isEdit, initialRecord, appointment?.date]);

  const errors = { ...localErrors, ...serverFieldErrors };

  const activeRxRows = isEdit && prescriptionsMode === 'push' ? pushRx : replaceRx;
  const setActiveRxRows = isEdit && prescriptionsMode === 'push' ? setPushRx : setReplaceRx;
  const existingRxCount = initialRecord?.prescriptions?.length || 0;
  const maxAllowedRx =
    isEdit && prescriptionsMode === 'push'
      ? Math.max(0, MAX_PRESCRIPTIONS - existingRxCount)
      : MAX_PRESCRIPTIONS;

  const activeLabRows = isEdit && labOrdersMode === 'push' ? pushLabs : replaceLabs;
  const setActiveLabRows = isEdit && labOrdersMode === 'push' ? setPushLabs : setReplaceLabs;
  const existingLabCount = initialRecord?.labOrders?.length || 0;
  const maxAllowedLabs =
    isEdit && labOrdersMode === 'push'
      ? Math.max(0, MAX_LAB_ORDERS - existingLabCount)
      : MAX_LAB_ORDERS;

  const updateRxRow = (idx, patch) => {
    setActiveRxRows((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const updateLabRow = (idx, patch) => {
    setActiveLabRows((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const validateAndSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};

    if (!diagnosis.trim()) {
      nextErrors.diagnosis = 'Diagnosis is required.';
    } else if (diagnosis.trim().length > 500) {
      nextErrors.diagnosis = 'Diagnosis cannot exceed 500 characters.';
    }

    if (diagnosisCode.trim() && !DIAGNOSIS_CODE_REGEX.test(diagnosisCode.trim())) {
      nextErrors.diagnosisCode = 'Code must be 1–20 alphanumeric, dot, or hyphen characters.';
    }

    if (bloodPressure.trim() && !BP_REGEX.test(bloodPressure.trim())) {
      nextErrors['vitals.bloodPressure'] = 'Use systolic/diastolic format (e.g. 120/80).';
    }

    if (heartRate !== '') {
      const hr = Number(heartRate);
      if (Number.isNaN(hr) || hr < 20 || hr > 300) {
        nextErrors['vitals.heartRate'] = 'Must be between 20 and 300 bpm.';
      }
    }

    if (temperatureC !== '') {
      const temp = Number(temperatureC);
      if (Number.isNaN(temp) || temp < 30 || temp > 45) {
        nextErrors['vitals.temperatureC'] = 'Must be between 30 and 45 °C.';
      }
    }

    if (weightKg !== '') {
      const wt = Number(weightKg);
      if (Number.isNaN(wt) || wt < 0.5 || wt > 500) {
        nextErrors['vitals.weightKg'] = 'Must be between 0.5 and 500 kg.';
      }
    }

    // In push mode, ignore completely untouched blank rows
    const rxToSend =
      isEdit && prescriptionsMode === 'push'
        ? activeRxRows.filter(
            (r) =>
              r.medicineId ||
              r.medicineName.trim() ||
              r.dosage.trim() ||
              r.frequency.trim() ||
              r.instructions.trim()
          )
        : activeRxRows;

    rxToSend.forEach((rx, idx) => {
      const dur = Number(rx.durationDays);
      if (
        !rx.medicineName.trim() ||
        !rx.dosage.trim() ||
        !rx.frequency.trim() ||
        !Number.isInteger(dur) ||
        dur < 1 ||
        dur > 365
      ) {
        nextErrors[`rx_${idx}`] =
          'Medicine name, dosage, frequency, and duration (1–365 days) are required.';
      }
    });

    const labsToSend =
      isEdit && labOrdersMode === 'push'
        ? activeLabRows.filter((l) => l.testName.trim() || l.resultSummary.trim())
        : activeLabRows;

    labsToSend.forEach((lab, idx) => {
      if (!lab.testName.trim()) {
        nextErrors[`lab_${idx}`] = 'Test name is required.';
      }
    });

    setLocalErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = {
      visitDate: visitDate || undefined,
      diagnosis: diagnosis.trim(),
      diagnosisCode: diagnosisCode.trim() ? diagnosisCode.trim().toUpperCase() : null,
      chiefComplaint: chiefComplaint.trim() || null,
      followUpDate: followUpDate || null,
      notes: notes.trim() || null,
      vitals: {
        bloodPressure: bloodPressure.trim() || null,
        heartRate: heartRate === '' ? null : Number(heartRate),
        temperatureC: temperatureC === '' ? null : Number(temperatureC),
        weightKg: weightKg === '' ? null : Number(weightKg),
      },
    };

    const sanitizedRx = rxToSend.map((rx) => ({
      medicineId: rx.medicineId || null,
      medicineName: rx.medicineName.trim(),
      dosage: rx.dosage.trim(),
      frequency: rx.frequency.trim(),
      durationDays: Number(rx.durationDays),
      instructions: rx.instructions.trim() || null,
    }));

    const sanitizedLabs = labsToSend.map((lab) => ({
      testName: lab.testName.trim(),
      priority: lab.priority || 'routine',
      status: lab.status || 'ordered',
      resultSummary: lab.resultSummary.trim() || null,
      ...(lab.orderedAt ? { orderedAt: lab.orderedAt } : {}),
    }));

    if (isEdit) {
      if (prescriptionsMode === 'replace') {
        payload.prescriptionsMode = 'replace';
        payload.prescriptions = sanitizedRx;
      } else if (sanitizedRx.length > 0) {
        payload.prescriptionsMode = 'push';
        payload.prescriptions = sanitizedRx;
      }

      if (labOrdersMode === 'replace') {
        payload.labOrdersMode = 'replace';
        payload.labOrders = sanitizedLabs;
      } else if (sanitizedLabs.length > 0) {
        payload.labOrdersMode = 'push';
        payload.labOrders = sanitizedLabs;
      }
    } else {
      payload.prescriptions = sanitizedRx;
      payload.labOrders = sanitizedLabs;
    }

    await onSubmit(payload);
  };

  return (
    <form onSubmit={validateAndSubmit} className="admin-page" noValidate>
      {serverError && (
        <div className="error-banner" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <span>{serverError}</span>
          {conflictRecordId && (
            <Link to={`/doctor/records/${conflictRecordId}/edit`} className="btn btn-primary btn-sm">
              Edit Existing Record
            </Link>
          )}
        </div>
      )}

      {/* Read-only Patient & Appointment Header */}
      <section className="panel-card">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Patient &amp; Appointment Context</h2>
            <p className="panel-subtitle">Derived from appointment (read-only)</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {appointment?.status && <StatusBadge status={appointment.status} />}
            {patient?._id && onOpenHistory && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onOpenHistory(patient._id)}
              >
                <History size={14} />
                <span>Patient History</span>
              </button>
            )}
          </div>
        </div>

        <div className="detail-grid">
          <div className="detail-item">
            <span className="detail-label">Patient</span>
            <span className="detail-value">
              {patient ? `${patient.firstName} ${patient.lastName}` : '—'}
              {patient?.mrn && (
                <span className="mono-code tabular-nums" style={{ marginLeft: 8 }}>
                  {patient.mrn}
                </span>
              )}
            </span>
          </div>
          <div className="detail-item">
            <span className="detail-label">Demographics &amp; Phone</span>
            <span className="detail-value">
              {[patient?.gender, patient?.bloodGroup, patient?.phone].filter(Boolean).join(' · ') || '—'}
            </span>
          </div>
          <div className="detail-item">
            <span className="detail-label">Appointment Slot</span>
            <span className="detail-value tabular-nums">
              {appointment ? `${formatDate(appointment.date)} · ${formatTime(appointment.timeSlot)}` : '—'}
            </span>
          </div>
          <div className="detail-item">
            <span className="detail-label">Visit Reason</span>
            <span className="detail-value">{appointment?.reason || '—'}</span>
          </div>
          {Array.isArray(patient?.allergies) && patient.allergies.length > 0 && (
            <div className="detail-item detail-item-full">
              <span className="detail-label">Known Allergies</span>
              <div className="allergy-tags" style={{ marginTop: 2 }}>
                {patient.allergies.map((a) => (
                  <span key={a} className="allergy-tag">
                    {a}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Clinical Assessment & Vitals */}
      <section className="panel-card">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Clinical Assessment &amp; Vitals</h2>
            <p className="panel-subtitle">Diagnosis, visit notes, and physiological measurements</p>
          </div>
        </div>

        <div className="form-grid-2">
          <FormField
            label="Diagnosis"
            htmlFor="rec-diagnosis"
            required
            error={errors.diagnosis}
          >
            <input
              id="rec-diagnosis"
              type="text"
              className="input"
              maxLength={500}
              placeholder="e.g. Acute viral pharyngitis"
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
            />
          </FormField>

          <FormField
            label="Diagnosis Code (ICD-10)"
            htmlFor="rec-diagnosis-code"
            error={errors.diagnosisCode}
            hint="Optional, e.g. J02.9"
          >
            <input
              id="rec-diagnosis-code"
              type="text"
              className="input"
              maxLength={20}
              placeholder="J02.9"
              value={diagnosisCode}
              onChange={(e) => setDiagnosisCode(e.target.value)}
            />
          </FormField>

          <FormField label="Visit Date" htmlFor="rec-visit-date" error={errors.visitDate}>
            <input
              id="rec-visit-date"
              type="date"
              className="input"
              value={visitDate}
              onChange={(e) => setVisitDate(e.target.value)}
            />
          </FormField>

          <FormField label="Follow-up Date" htmlFor="rec-followup-date" error={errors.followUpDate}>
            <input
              id="rec-followup-date"
              type="date"
              className="input"
              value={followUpDate}
              onChange={(e) => setFollowUpDate(e.target.value)}
            />
          </FormField>
        </div>

        <FormField
          label="Chief Complaint"
          htmlFor="rec-chief-complaint"
          error={errors.chiefComplaint}
        >
          <input
            id="rec-chief-complaint"
            type="text"
            className="input"
            maxLength={500}
            placeholder="Primary symptoms reported by patient..."
            value={chiefComplaint}
            onChange={(e) => setChiefComplaint(e.target.value)}
          />
        </FormField>

        <div className="form-section-title">
          <span>Vitals</span>
        </div>
        <div className="clinical-vitals-grid">
          <FormField
            label="Blood Pressure"
            htmlFor="rec-bp"
            error={errors['vitals.bloodPressure']}
          >
            <input
              id="rec-bp"
              type="text"
              className="input"
              placeholder="120/80"
              value={bloodPressure}
              onChange={(e) => setBloodPressure(e.target.value)}
            />
          </FormField>
          <FormField
            label="Heart Rate (bpm)"
            htmlFor="rec-hr"
            error={errors['vitals.heartRate']}
          >
            <input
              id="rec-hr"
              type="number"
              min={20}
              max={300}
              className="input"
              placeholder="72"
              value={heartRate}
              onChange={(e) => setHeartRate(e.target.value)}
            />
          </FormField>
          <FormField
            label="Temperature (°C)"
            htmlFor="rec-temp"
            error={errors['vitals.temperatureC']}
          >
            <input
              id="rec-temp"
              type="number"
              step="0.1"
              min={30}
              max={45}
              className="input"
              placeholder="37.0"
              value={temperatureC}
              onChange={(e) => setTemperatureC(e.target.value)}
            />
          </FormField>
          <FormField
            label="Weight (kg)"
            htmlFor="rec-weight"
            error={errors['vitals.weightKg']}
          >
            <input
              id="rec-weight"
              type="number"
              step="0.1"
              min={0.5}
              max={500}
              className="input"
              placeholder="70"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
            />
          </FormField>
        </div>

        <FormField label="Clinical Notes" htmlFor="rec-notes" error={errors.notes}>
          <textarea
            id="rec-notes"
            className="input"
            rows={3}
            maxLength={2000}
            style={{ height: 'auto', padding: '10px 12px', resize: 'vertical' }}
            placeholder="Physical exam findings, assessment, and care plan..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </FormField>
      </section>

      {/* Prescriptions */}
      <section className="panel-card">
        <div className="clinical-mode-bar">
          <div>
            <h2 className="panel-title">Prescriptions</h2>
            <p className="panel-subtitle">
              Pick from pharmacy catalog or enter a custom medication (max {MAX_PRESCRIPTIONS})
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {isEdit && (
              <div className="filter-presets" role="group" aria-label="Prescriptions update mode">
                <button
                  type="button"
                  className={`filter-pill ${prescriptionsMode === 'replace' ? 'active' : ''}`}
                  onClick={() => setPrescriptionsMode('replace')}
                >
                  Replace all
                </button>
                <button
                  type="button"
                  className={`filter-pill ${prescriptionsMode === 'push' ? 'active' : ''}`}
                  onClick={() => setPrescriptionsMode('push')}
                >
                  Append (push)
                </button>
              </div>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={activeRxRows.length >= maxAllowedRx}
              onClick={() => setActiveRxRows((prev) => [...prev, EMPTY_RX()])}
            >
              <Plus size={14} />
              <span>Add Prescription</span>
            </button>
          </div>
        </div>

        {isEdit && prescriptionsMode === 'push' && existingRxCount > 0 && (
          <div className="clinical-existing-box">
            <span className="detail-label">
              Existing Prescriptions Kept ({existingRxCount})
            </span>
            <div className="schedule-chips" style={{ maxWidth: 'none' }}>
              {initialRecord.prescriptions.map((rx, i) => (
                <span key={`${rx.medicineName}-${i}`} className="schedule-chip">
                  {rx.medicineName} · {rx.dosage} · {rx.frequency} ({rx.durationDays}d)
                </span>
              ))}
            </div>
          </div>
        )}

        {activeRxRows.length === 0 ? (
          <div className="schedule-empty-box" style={{ marginBottom: 0 }}>
            No prescriptions added. Click &ldquo;Add Prescription&rdquo; to include medications.
          </div>
        ) : (
          <div className="clinical-row-list">
            {activeRxRows.map((rx, idx) => (
              <div key={idx} className="clinical-row-card">
                <div className="clinical-rx-grid">
                  <div className="line-item-mini">
                    <label>Catalog Picker</label>
                    <select
                      className="input"
                      value={rx.medicineId}
                      onChange={(e) => {
                        const medId = e.target.value;
                        const med = medicineById.get(medId);
                        updateRxRow(idx, {
                          medicineId: medId,
                          medicineName: med ? med.name : rx.medicineName,
                        });
                      }}
                    >
                      <option value="">Custom / Free text</option>
                      {medicines.map((med) => (
                        <option key={med._id} value={med._id}>
                          {med.name}
                          {med.unit ? ` (${med.unit})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="line-item-mini">
                    <label>Medicine Name *</label>
                    <input
                      type="text"
                      className="input"
                      maxLength={120}
                      placeholder="e.g. Amoxicillin 500mg"
                      value={rx.medicineName}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        const picked = medicineById.get(rx.medicineId);
                        updateRxRow(idx, {
                          medicineName: nextName,
                          medicineId: picked && picked.name === nextName ? rx.medicineId : '',
                        });
                      }}
                    />
                  </div>

                  <div className="line-item-mini">
                    <label>Dosage *</label>
                    <input
                      type="text"
                      className="input"
                      maxLength={60}
                      placeholder="1 tablet"
                      value={rx.dosage}
                      onChange={(e) => updateRxRow(idx, { dosage: e.target.value })}
                    />
                  </div>

                  <div className="line-item-mini">
                    <label>Frequency *</label>
                    <input
                      type="text"
                      className="input"
                      maxLength={60}
                      placeholder="Twice daily"
                      value={rx.frequency}
                      onChange={(e) => updateRxRow(idx, { frequency: e.target.value })}
                    />
                  </div>

                  <div className="line-item-mini">
                    <label>Days *</label>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      className="input"
                      value={rx.durationDays}
                      onChange={(e) => updateRxRow(idx, { durationDays: e.target.value })}
                    />
                  </div>

                  <button
                    type="button"
                    className="btn btn-soft-danger btn-sm"
                    style={{ height: 36 }}
                    onClick={() =>
                      setActiveRxRows((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Remove prescription"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <div className="line-item-mini">
                  <label>Instructions (optional)</label>
                  <input
                    type="text"
                    className="input"
                    maxLength={250}
                    placeholder="e.g. Take after meals"
                    value={rx.instructions}
                    onChange={(e) => updateRxRow(idx, { instructions: e.target.value })}
                  />
                </div>

                {errors[`rx_${idx}`] && (
                  <span className="form-field-error">{errors[`rx_${idx}`]}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Lab Orders */}
      <section className="panel-card">
        <div className="clinical-mode-bar">
          <div>
            <h2 className="panel-title">Lab Orders</h2>
            <p className="panel-subtitle">
              Diagnostic tests ordered during this visit (max {MAX_LAB_ORDERS})
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {isEdit && (
              <div className="filter-presets" role="group" aria-label="Lab orders update mode">
                <button
                  type="button"
                  className={`filter-pill ${labOrdersMode === 'replace' ? 'active' : ''}`}
                  onClick={() => setLabOrdersMode('replace')}
                >
                  Replace all
                </button>
                <button
                  type="button"
                  className={`filter-pill ${labOrdersMode === 'push' ? 'active' : ''}`}
                  onClick={() => setLabOrdersMode('push')}
                >
                  Append (push)
                </button>
              </div>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={activeLabRows.length >= maxAllowedLabs}
              onClick={() => setActiveLabRows((prev) => [...prev, EMPTY_LAB()])}
            >
              <Plus size={14} />
              <span>Add Lab Order</span>
            </button>
          </div>
        </div>

        {isEdit && labOrdersMode === 'push' && existingLabCount > 0 && (
          <div className="clinical-existing-box">
            <span className="detail-label">
              Existing Lab Orders Kept ({existingLabCount})
            </span>
            <div className="schedule-chips" style={{ maxWidth: 'none' }}>
              {initialRecord.labOrders.map((lab, i) => (
                <span key={`${lab.testName}-${i}`} className="schedule-chip">
                  {lab.testName} ({lab.priority} · {lab.status})
                </span>
              ))}
            </div>
          </div>
        )}

        {activeLabRows.length === 0 ? (
          <div className="schedule-empty-box" style={{ marginBottom: 0 }}>
            No lab orders added. Click &ldquo;Add Lab Order&rdquo; to request diagnostic tests.
          </div>
        ) : (
          <div className="clinical-row-list">
            {activeLabRows.map((lab, idx) => (
              <div key={idx} className="clinical-row-card">
                <div className="clinical-lab-grid">
                  <div className="line-item-mini">
                    <label>Test Name *</label>
                    <input
                      type="text"
                      className="input"
                      maxLength={120}
                      placeholder="e.g. Complete Blood Count (CBC)"
                      value={lab.testName}
                      onChange={(e) => updateLabRow(idx, { testName: e.target.value })}
                    />
                  </div>

                  <div className="line-item-mini">
                    <label>Priority</label>
                    <select
                      className="input"
                      value={lab.priority}
                      onChange={(e) => updateLabRow(idx, { priority: e.target.value })}
                    >
                      {LAB_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="line-item-mini">
                    <label>Status</label>
                    <select
                      className="input"
                      value={lab.status}
                      onChange={(e) => updateLabRow(idx, { status: e.target.value })}
                    >
                      {LAB_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="line-item-mini">
                    <label>Result Summary</label>
                    <input
                      type="text"
                      className="input"
                      maxLength={500}
                      placeholder="Optional findings..."
                      value={lab.resultSummary}
                      onChange={(e) => updateLabRow(idx, { resultSummary: e.target.value })}
                    />
                  </div>

                  <button
                    type="button"
                    className="btn btn-soft-danger btn-sm"
                    style={{ height: 36 }}
                    onClick={() =>
                      setActiveLabRows((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Remove lab order"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                {errors[`lab_${idx}`] && (
                  <span className="form-field-error">{errors[`lab_${idx}`]}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting
            ? isEdit
              ? 'Saving Changes...'
              : 'Creating Record...'
            : isEdit
              ? 'Save Changes'
              : 'Save Medical Record'}
        </button>
      </div>
    </form>
  );
}

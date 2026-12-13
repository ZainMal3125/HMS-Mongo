import Modal from './Modal';
import StatusBadge from './StatusBadge';
import { formatDate } from '../utils/format';
import '../pages/admin/AdminPages.css';

export function calculateAge(dobValue) {
  if (!dobValue) return null;
  const dob = new Date(dobValue);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

export function formatPatientAddress(address) {
  if (!address) return '—';
  const parts = [
    address.street,
    address.city,
    address.state,
    address.postalCode,
    address.country,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : '—';
}

export default function PatientDetailModal({
  isOpen,
  onClose,
  patient,
  loading = false,
  error = '',
  footerActions = null,
}) {
  const detailAge = calculateAge(patient?.dob);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={patient ? `${patient.firstName} ${patient.lastName}` : 'Patient Details'}
      subtitle={patient?.mrn ? `MRN: ${patient.mrn}` : 'Patient clinical profile'}
      size="lg"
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

      {loading && !patient ? (
        <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-muted)' }}>
          Loading patient profile...
        </div>
      ) : patient ? (
        <div className="detail-sections">
          {loading && (
            <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
              Refreshing latest details...
            </div>
          )}

          <section className="detail-section">
            <div className="detail-section-header">
              <h3 className="detail-section-title">Demographics</h3>
              <StatusBadge status={patient.userId?.isActive !== false ? 'active' : 'inactive'} />
            </div>

            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">Medical Record Number</span>
                <span className="detail-value">
                  <span className="mono-code tabular-nums">{patient.mrn}</span>
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Full Name</span>
                <span className="detail-value">
                  {patient.firstName} {patient.lastName}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Date of Birth</span>
                <span className="detail-value tabular-nums">
                  {formatDate(patient.dob)}
                  {detailAge !== null ? ` (${detailAge} years)` : ''}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Gender</span>
                <span className="detail-value">{patient.gender || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Blood Group</span>
                <span className="detail-value">{patient.bloodGroup || 'Unknown'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Phone</span>
                <span className="detail-value tabular-nums">{patient.phone || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Email</span>
                <span className="detail-value">{patient.userId?.email || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Registered On</span>
                <span className="detail-value tabular-nums">{formatDate(patient.createdAt)}</span>
              </div>
            </div>
          </section>

          <section className="detail-section">
            <div className="detail-section-header">
              <h3 className="detail-section-title">Allergies</h3>
            </div>

            {Array.isArray(patient.allergies) && patient.allergies.length > 0 ? (
              <div className="allergy-tags">
                {patient.allergies.map((allergy, idx) => (
                  <span key={`${allergy}-${idx}`} className="allergy-tag">
                    {allergy}
                  </span>
                ))}
              </div>
            ) : (
              <div className="detail-empty-note">No known allergies recorded.</div>
            )}
          </section>

          <section className="detail-section">
            <div className="detail-section-header">
              <h3 className="detail-section-title">Emergency Contact</h3>
            </div>

            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">Contact Name</span>
                <span className="detail-value">{patient.emergencyContact?.name || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Relationship</span>
                <span className="detail-value">
                  {patient.emergencyContact?.relationship || '—'}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Phone</span>
                <span className="detail-value tabular-nums">
                  {patient.emergencyContact?.phone || '—'}
                </span>
              </div>
            </div>
          </section>

          <section className="detail-section">
            <div className="detail-section-header">
              <h3 className="detail-section-title">Address</h3>
            </div>

            <div className="detail-grid">
              <div className="detail-item detail-item-full">
                <span className="detail-label">Full Address</span>
                <span className="detail-value">{formatPatientAddress(patient.address)}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Street</span>
                <span className="detail-value">{patient.address?.street || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">City</span>
                <span className="detail-value">{patient.address?.city || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">State / Province</span>
                <span className="detail-value">{patient.address?.state || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Postal Code</span>
                <span className="detail-value tabular-nums">
                  {patient.address?.postalCode || '—'}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Country</span>
                <span className="detail-value">{patient.address?.country || '—'}</span>
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </Modal>
  );
}

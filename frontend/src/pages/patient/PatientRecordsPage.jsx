import { useState } from 'react';
import { FileText, History } from 'lucide-react';
import client from '../../api/client';
import {
  DataTable,
  Modal,
  PageHeader,
  Pagination,
  StatusBadge,
} from '../../components';
import { useAuth } from '../../context/AuthContext';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatDate, formatTime } from '../../utils/format';
import PatientHistoryModal, { RecordClinicalDetails } from '../doctor/PatientHistoryModal';
import '../admin/AdminPages.css';

export default function PatientRecordsPage() {
  const { user } = useAuth();
  const ownPatientId = user?.profile?._id || user?.refId || '';

  const [page, setPage] = useState(1);

  // Detail modal state (GET /api/records/:id)
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Chronological timeline modal (GET /api/records/patient/:patientId/history)
  const [timelineOpen, setTimelineOpen] = useState(false);

  const {
    data: recordsRes,
    loading,
    error,
  } = useFetch('/records', {
    params: {
      page,
      limit: 10,
    },
  });

  const records = recordsRes?.data || [];
  const pagination = recordsRes?.pagination;

  const openDetailModal = async (row) => {
    setSelectedRecord(row);
    setDetailError('');
    setDetailLoading(true);
    setDetailOpen(true);

    try {
      const response = await client.get(`/records/${row._id}`);
      if (response.data?.data) {
        setSelectedRecord(response.data.data);
      }
    } catch (err) {
      setDetailError(parseApiError(err, 'Unable to load medical record details.').message);
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetailModal = () => {
    setDetailOpen(false);
    setSelectedRecord(null);
    setDetailError('');
  };

  const columns = [
    {
      key: 'visitDate',
      header: 'Visit Date',
      render: (row) => (
        <div>
          <div className="table-cell-primary tabular-nums">{formatDate(row.visitDate)}</div>
          {row.appointmentId?.timeSlot && (
            <div className="table-cell-secondary tabular-nums">
              {formatTime(row.appointmentId.timeSlot)}
            </div>
          )}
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
      key: 'diagnosis',
      header: 'Diagnosis',
      render: (row) => (
        <div>
          <span className="truncate-cell" title={row.diagnosis || ''}>
            {row.diagnosis || '—'}
          </span>
          {row.diagnosisCode && (
            <div className="table-cell-secondary">
              <span className="mono-code">{row.diagnosisCode}</span>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'clinical',
      header: 'Rx / Labs',
      render: (row) => (
        <span className="table-cell-secondary tabular-nums" style={{ marginTop: 0 }}>
          {row.prescriptions?.length || 0} Rx · {row.labOrders?.length || 0} Lab
        </span>
      ),
    },
  ];

  return (
    <div className="admin-page">
      <PageHeader
        title="My Medical Records"
        subtitle="Newest-first clinical summaries of your visits, vitals, prescriptions, and lab orders. Click a row to inspect."
        actions={
          ownPatientId ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setTimelineOpen(true)}
            >
              <History size={15} />
              <span>View Timeline</span>
            </button>
          ) : null
        }
      />

      {error && <div className="error-banner">{error}</div>}

      <DataTable
        columns={columns}
        rows={records}
        loading={loading}
        onRowClick={openDetailModal}
        emptyIcon={FileText}
        emptyTitle="No medical records found"
        emptyMessage="Your clinical visit records will appear here after a doctor records a consultation."
        footer={
          <Pagination
            pagination={pagination}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        }
      />

      {/* Detail View Modal (GET /api/records/:id) */}
      <Modal
        isOpen={detailOpen}
        onClose={closeDetailModal}
        title="Medical Record Details"
        subtitle={
          selectedRecord
            ? `${formatDate(selectedRecord.visitDate)} · ${
                selectedRecord.doctorId
                  ? `Dr. ${selectedRecord.doctorId.firstName} ${selectedRecord.doctorId.lastName}`
                  : 'Doctor'
              }`
            : 'Clinical visit summary'
        }
        size="lg"
        footer={
          <>
            {ownPatientId && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  closeDetailModal();
                  setTimelineOpen(true);
                }}
              >
                <History size={14} />
                <span>Full Timeline</span>
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={closeDetailModal}>
              Close
            </button>
          </>
        }
      >
        {detailError && <div className="error-banner">{detailError}</div>}

        {detailLoading && !selectedRecord ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-muted)' }}>
            Loading medical record...
          </div>
        ) : selectedRecord ? (
          <div className="detail-sections">
            <section className="detail-section">
              <div className="detail-section-header">
                <h3 className="detail-section-title">Doctor &amp; Visit</h3>
                {selectedRecord.appointmentId?.status && (
                  <StatusBadge status={selectedRecord.appointmentId.status} />
                )}
              </div>
              <div className="detail-grid">
                <div className="detail-item">
                  <span className="detail-label">Doctor</span>
                  <span className="detail-value">
                    {selectedRecord.doctorId
                      ? `Dr. ${selectedRecord.doctorId.firstName} ${selectedRecord.doctorId.lastName}`
                      : '—'}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Department / Specialty</span>
                  <span className="detail-value">
                    {[
                      selectedRecord.doctorId?.departmentId?.name,
                      selectedRecord.doctorId?.specialization,
                    ]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Appointment Date</span>
                  <span className="detail-value tabular-nums">
                    {selectedRecord.appointmentId?.date
                      ? `${formatDate(selectedRecord.appointmentId.date)}${
                          selectedRecord.appointmentId.timeSlot
                            ? ` · ${formatTime(selectedRecord.appointmentId.timeSlot)}`
                            : ''
                        }`
                      : formatDate(selectedRecord.visitDate)}
                  </span>
                </div>
                {selectedRecord.appointmentId?.reason && (
                  <div className="detail-item">
                    <span className="detail-label">Visit Reason</span>
                    <span className="detail-value">{selectedRecord.appointmentId.reason}</span>
                  </div>
                )}
              </div>
            </section>

            <section className="detail-section">
              <div className="detail-section-header">
                <h3 className="detail-section-title">Clinical Record</h3>
              </div>
              <RecordClinicalDetails record={selectedRecord} />
            </section>
          </div>
        ) : null}
      </Modal>

      {/* Chronological Timeline Modal (GET /api/records/patient/:patientId/history) */}
      <PatientHistoryModal
        isOpen={timelineOpen}
        onClose={() => setTimelineOpen(false)}
        patientId={ownPatientId}
      />
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClipboardList, Edit3, FilePlus2, History } from 'lucide-react';
import client from '../../api/client';
import {
  DataTable,
  Modal,
  PageHeader,
  Pagination,
  StatusBadge,
} from '../../components';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatDate, formatTime } from '../../utils/format';
import PatientHistoryModal, { RecordClinicalDetails } from './PatientHistoryModal';
import '../admin/AdminPages.css';

export default function DoctorRecordsPage() {
  const navigate = useNavigate();

  const [page, setPage] = useState(1);
  const [patientFilter, setPatientFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Record detail modal (GET /api/records/:id)
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Chronological patient history modal
  const [historyPatientId, setHistoryPatientId] = useState('');

  const {
    data: recordsRes,
    loading,
    error,
  } = useFetch('/records', {
    params: {
      page,
      limit: 10,
      ...(patientFilter ? { patientId: patientFilter } : {}),
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
    },
  });

  // Load distinct patients from doctor's appointments & records for the patient filter
  const { data: apptsSeedRes } = useFetch('/appointments', { params: { limit: 100 } });
  const { data: recordsSeedRes } = useFetch('/records', { params: { limit: 100 } });

  const patientOptions = useMemo(() => {
    const map = new Map();
    for (const appt of apptsSeedRes?.data || []) {
      const p = appt.patientId;
      if (p?._id && !map.has(p._id)) {
        map.set(p._id, p);
      }
    }
    for (const rec of recordsSeedRes?.data || []) {
      const p = rec.patientId;
      if (p?._id && !map.has(p._id)) {
        map.set(p._id, p);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`)
    );
  }, [apptsSeedRes, recordsSeedRes]);

  const records = recordsRes?.data || [];
  const pagination = recordsRes?.pagination;

  const openDetailModal = async (row) => {
    setSelectedRecord(row);
    setDetailError('');
    setDetailLoading(true);
    setDetailOpen(true);

    try {
      const res = await client.get(`/records/${row._id}`);
      if (res.data?.data) {
        setSelectedRecord(res.data.data);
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

  const hasActiveFilters = Boolean(patientFilter || startDate || endDate);

  const clearFilters = () => {
    setPatientFilter('');
    setStartDate('');
    setEndDate('');
    setPage(1);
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
      key: 'patient',
      header: 'Patient',
      render: (row) => (
        <div>
          <div className="table-cell-primary">
            {row.patientId
              ? `${row.patientId.firstName} ${row.patientId.lastName}`
              : '—'}
          </div>
          <div className="table-cell-secondary tabular-nums">
            {row.patientId?.mrn || '—'}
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
        <div className="table-cell-secondary tabular-nums" style={{ marginTop: 0 }}>
          {row.prescriptions?.length || 0} Rx · {row.labOrders?.length || 0} Lab
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="table-actions" onClick={(e) => e.stopPropagation()}>
          {row.patientId?._id && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setHistoryPatientId(row.patientId._id)}
            >
              <History size={13} />
              <span>History</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => navigate(`/doctor/records/${row._id}/edit`)}
          >
            <Edit3 size={13} />
            <span>Edit</span>
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="admin-page">
      <PageHeader
        title="Medical Records"
        subtitle="Clinical encounter records you have written. Click a row to view full vitals, prescriptions, and lab orders."
        actions={
          <Link to="/doctor/records/new" className="btn btn-primary">
            <FilePlus2 size={15} />
            <span>Write Record</span>
          </Link>
        }
      />

      <div className="directory-toolbar">
        <div className="directory-toolbar-main">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <select
              className="input directory-select"
              style={{ minWidth: 230 }}
              value={patientFilter}
              onChange={(e) => {
                setPatientFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by patient"
            >
              <option value="">All Patients</option>
              {patientOptions.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.firstName} {p.lastName} ({p.mrn})
                </option>
              ))}
            </select>

            {patientFilter && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ height: 34 }}
                onClick={() => setHistoryPatientId(patientFilter)}
              >
                <History size={14} />
                <span>View Patient History</span>
              </button>
            )}
          </div>

          <div className="filter-date-inputs">
            <div className="filter-date-group">
              <label htmlFor="rec-filter-start">From Date</label>
              <input
                id="rec-filter-start"
                type="date"
                className="input"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="filter-date-group">
              <label htmlFor="rec-filter-end">To Date</label>
              <input
                id="rec-filter-end"
                type="date"
                className="input"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ height: 36 }}
                onClick={clearFilters}
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <DataTable
        columns={columns}
        rows={records}
        loading={loading}
        onRowClick={openDetailModal}
        emptyIcon={ClipboardList}
        emptyTitle="No medical records found"
        emptyMessage={
          hasActiveFilters
            ? 'No medical records match the selected patient or date range.'
            : 'You have not written any medical records yet.'
        }
        footer={
          <Pagination
            pagination={pagination}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        }
      />

      {/* Record Detail Modal (GET /api/records/:id) */}
      <Modal
        isOpen={detailOpen}
        onClose={closeDetailModal}
        title="Medical Record Details"
        subtitle={
          selectedRecord
            ? `${formatDate(selectedRecord.visitDate)} · ${
                selectedRecord.patientId
                  ? `${selectedRecord.patientId.firstName} ${selectedRecord.patientId.lastName}`
                  : 'Patient'
              }`
            : 'Clinical encounter'
        }
        size="lg"
        footer={
          <>
            {selectedRecord?.patientId?._id && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const pid = selectedRecord.patientId._id;
                  closeDetailModal();
                  setHistoryPatientId(pid);
                }}
              >
                <History size={14} />
                <span>Patient History</span>
              </button>
            )}
            {selectedRecord?._id && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const recId = selectedRecord._id;
                  closeDetailModal();
                  navigate(`/doctor/records/${recId}/edit`);
                }}
              >
                <Edit3 size={14} />
                <span>Edit Record</span>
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
                <h3 className="detail-section-title">Patient &amp; Appointment</h3>
                {selectedRecord.appointmentId?.status && (
                  <StatusBadge status={selectedRecord.appointmentId.status} />
                )}
              </div>
              <div className="detail-grid">
                <div className="detail-item">
                  <span className="detail-label">Patient</span>
                  <span className="detail-value">
                    {selectedRecord.patientId
                      ? `${selectedRecord.patientId.firstName} ${selectedRecord.patientId.lastName}`
                      : '—'}
                    {selectedRecord.patientId?.mrn && (
                      <span className="mono-code tabular-nums" style={{ marginLeft: 8 }}>
                        {selectedRecord.patientId.mrn}
                      </span>
                    )}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Appointment Slot</span>
                  <span className="detail-value tabular-nums">
                    {selectedRecord.appointmentId
                      ? `${formatDate(selectedRecord.appointmentId.date)} · ${formatTime(
                          selectedRecord.appointmentId.timeSlot
                        )}`
                      : '—'}
                  </span>
                </div>
                {selectedRecord.appointmentId?.reason && (
                  <div className="detail-item detail-item-full">
                    <span className="detail-label">Appointment Reason</span>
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

      {/* Chronological Patient History Modal */}
      <PatientHistoryModal
        isOpen={Boolean(historyPatientId)}
        onClose={() => setHistoryPatientId('')}
        patientId={historyPatientId}
      />
    </div>
  );
}

import { useState } from 'react';
import { Receipt } from 'lucide-react';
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
import { formatCurrency, formatDate, formatTime } from '../../utils/format';
import './AdminPages.css';

const INVOICE_STATUS_OPTIONS = [
  { label: 'All Statuses', value: '' },
  { label: 'Unpaid', value: 'unpaid' },
  { label: 'Partial', value: 'partial' },
  { label: 'Paid', value: 'paid' },
];

const PAYMENT_METHOD_LABELS = {
  cash: 'Cash',
  card: 'Card',
  bank_transfer: 'Bank Transfer',
  insurance: 'Insurance',
};

const ITEM_TYPE_LABELS = {
  consultation: 'Consultation',
  medicine: 'Medicine',
  lab: 'Lab',
  procedure: 'Procedure',
};

function computeBalance(invoice) {
  const total = Number(invoice?.total || 0);
  const paid = Number(invoice?.amountPaid || 0);
  return Math.max(0, Number((total - paid).toFixed(2)));
}

export default function AdminInvoicesPage() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Detail modal state (GET /api/invoices/:id)
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const isInvalidDateRange = Boolean(startDate && endDate && startDate > endDate);

  const {
    data: invoicesRes,
    loading,
    error,
  } = useFetch('/invoices', {
    enabled: !isInvalidDateRange,
    params: {
      page,
      limit: 10,
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
    },
  });

  const invoices = isInvalidDateRange ? [] : invoicesRes?.data || [];
  const pagination = isInvalidDateRange ? null : invoicesRes?.pagination;

  const openDetailModal = async (invoiceRow) => {
    setSelectedInvoice(invoiceRow);
    setDetailError('');
    setDetailLoading(true);
    setDetailModalOpen(true);

    try {
      const response = await client.get(`/invoices/${invoiceRow._id}`);
      if (response.data?.data) {
        setSelectedInvoice(response.data.data);
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load invoice details.');
      setDetailError(parsed.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetailModal = () => {
    setDetailModalOpen(false);
    setSelectedInvoice(null);
    setDetailError('');
  };

  const hasActiveFilters = Boolean(statusFilter || startDate || endDate);

  const clearFilters = () => {
    setStatusFilter('');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  const columns = [
    {
      key: 'invoiceNumber',
      header: 'Invoice #',
      render: (row) => (
        <div>
          <span className="mono-code tabular-nums">{row.invoiceNumber}</span>
          <div className="table-cell-secondary tabular-nums">
            {formatDate(row.createdAt)}
          </div>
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
      key: 'appointment',
      header: 'Visit / Doctor',
      render: (row) => (
        <div>
          <div className="table-cell-primary">
            {row.appointmentId?.doctorId
              ? `Dr. ${row.appointmentId.doctorId.firstName} ${row.appointmentId.doctorId.lastName}`
              : '—'}
          </div>
          <div className="table-cell-secondary tabular-nums">
            {row.appointmentId?.date ? formatDate(row.appointmentId.date) : '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      render: (row) => (
        <span className="tabular-nums" style={{ fontWeight: 600 }}>
          {formatCurrency(row.total)}
        </span>
      ),
    },
    {
      key: 'amountPaid',
      header: 'Paid',
      align: 'right',
      render: (row) => (
        <span className="tabular-nums">{formatCurrency(row.amountPaid)}</span>
      ),
    },
    {
      key: 'balance',
      header: 'Balance',
      align: 'right',
      render: (row) => (
        <span className="tabular-nums">{formatCurrency(computeBalance(row))}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  const detailBalance = computeBalance(selectedInvoice);

  return (
    <div className="admin-page">
      <PageHeader
        title="Invoices"
        subtitle="Read-only billing statements across all patients. Click any row to inspect line items and payment details."
      />

      <div className="directory-toolbar">
        <div className="directory-toolbar-main">
          <div className="filter-presets" role="group" aria-label="Invoice status filter">
            {INVOICE_STATUS_OPTIONS.map((item) => (
              <button
                key={item.label}
                type="button"
                className={`filter-pill ${statusFilter === item.value ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter(item.value);
                  setPage(1);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="filter-date-inputs">
            <div className="filter-date-group">
              <label htmlFor="inv-start-date">From</label>
              <input
                id="inv-start-date"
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
              <label htmlFor="inv-end-date">To</label>
              <input
                id="inv-end-date"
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

      {isInvalidDateRange && (
        <div className="error-banner">
          &ldquo;From&rdquo; date cannot be after &ldquo;To&rdquo; date. Please adjust the date range.
        </div>
      )}
      {!isInvalidDateRange && error && <div className="error-banner">{error}</div>}

      <DataTable
        columns={columns}
        rows={invoices}
        loading={loading && !isInvalidDateRange}
        onRowClick={openDetailModal}
        emptyIcon={Receipt}
        emptyTitle="No invoices found"
        emptyMessage={
          hasActiveFilters
            ? 'No invoices match the selected status or date range.'
            : 'No billing invoices have been created yet.'
        }
        footer={
          <Pagination
            pagination={pagination}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        }
      />

      <Modal
        isOpen={detailModalOpen}
        onClose={closeDetailModal}
        title={
          selectedInvoice?.invoiceNumber
            ? `Invoice ${selectedInvoice.invoiceNumber}`
            : 'Invoice Details'
        }
        subtitle={
          selectedInvoice?.createdAt
            ? `Issued ${formatDate(selectedInvoice.createdAt)}`
            : 'Read-only invoice statement'
        }
        size="lg"
        footer={
          <button type="button" className="btn btn-secondary" onClick={closeDetailModal}>
            Close
          </button>
        }
      >
        {detailError && <div className="error-banner">{detailError}</div>}

        {detailLoading && !selectedInvoice ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-muted)' }}>
            Loading invoice details...
          </div>
        ) : selectedInvoice ? (
          <div className="detail-sections">
            {detailLoading && (
              <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
                Refreshing latest details...
              </div>
            )}

            <section className="detail-section">
              <div className="detail-section-header">
                <h3 className="detail-section-title">Patient & Billing Overview</h3>
                <StatusBadge status={selectedInvoice.status} />
              </div>

              <div className="detail-grid">
                <div className="detail-item">
                  <span className="detail-label">Patient</span>
                  <span className="detail-value">
                    {selectedInvoice.patientId
                      ? `${selectedInvoice.patientId.firstName} ${selectedInvoice.patientId.lastName}`
                      : '—'}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">MRN</span>
                  <span className="detail-value">
                    {selectedInvoice.patientId?.mrn ? (
                      <span className="mono-code tabular-nums">
                        {selectedInvoice.patientId.mrn}
                      </span>
                    ) : (
                      '—'
                    )}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Visit Date</span>
                  <span className="detail-value tabular-nums">
                    {selectedInvoice.appointmentId?.date
                      ? `${formatDate(selectedInvoice.appointmentId.date)}${
                          selectedInvoice.appointmentId.timeSlot
                            ? ` · ${formatTime(selectedInvoice.appointmentId.timeSlot)}`
                            : ''
                        }`
                      : '—'}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Doctor</span>
                  <span className="detail-value">
                    {selectedInvoice.appointmentId?.doctorId
                      ? `Dr. ${selectedInvoice.appointmentId.doctorId.firstName} ${selectedInvoice.appointmentId.doctorId.lastName}`
                      : '—'}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Payment Method</span>
                  <span className="detail-value">
                    {selectedInvoice.paymentMethod
                      ? PAYMENT_METHOD_LABELS[selectedInvoice.paymentMethod] ||
                        selectedInvoice.paymentMethod
                      : '—'}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Paid On</span>
                  <span className="detail-value tabular-nums">
                    {selectedInvoice.paidAt ? formatDate(selectedInvoice.paidAt) : '—'}
                  </span>
                </div>
              </div>
            </section>

            <section className="detail-section">
              <div className="detail-section-header">
                <h3 className="detail-section-title">
                  Line Items ({selectedInvoice.lineItems?.length || 0})
                </h3>
              </div>

              <div className="detail-table-wrap">
                <table className="detail-line-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Description</th>
                      <th style={{ textAlign: 'right' }}>Qty</th>
                      <th style={{ textAlign: 'right' }}>Unit Price</th>
                      <th style={{ textAlign: 'right' }}>Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedInvoice.lineItems || []).map((item, idx) => (
                      <tr key={`${item.description}-${idx}`}>
                        <td>
                          <span className="schedule-chip">
                            {ITEM_TYPE_LABELS[item.itemType] || item.itemType || 'Item'}
                          </span>
                        </td>
                        <td>{item.description}</td>
                        <td style={{ textAlign: 'right' }} className="tabular-nums">
                          {item.quantity}
                        </td>
                        <td style={{ textAlign: 'right' }} className="tabular-nums">
                          {formatCurrency(item.unitPrice)}
                        </td>
                        <td
                          style={{ textAlign: 'right', fontWeight: 600 }}
                          className="tabular-nums"
                        >
                          {formatCurrency(item.subtotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="invoice-totals-box">
              <div className="invoice-total-row">
                <span>Total</span>
                <strong className="tabular-nums">
                  {formatCurrency(selectedInvoice.total)}
                </strong>
              </div>
              <div className="invoice-total-row">
                <span>Amount Paid</span>
                <strong className="tabular-nums">
                  {formatCurrency(selectedInvoice.amountPaid)}
                </strong>
              </div>
              <div className="invoice-total-row invoice-total-balance">
                <span>Balance</span>
                <strong className="tabular-nums">{formatCurrency(detailBalance)}</strong>
              </div>
              <div className="invoice-total-row">
                <span>Payment Status</span>
                <StatusBadge status={selectedInvoice.status} />
              </div>
            </section>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

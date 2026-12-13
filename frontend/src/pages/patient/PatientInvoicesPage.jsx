import { useState } from 'react';
import { Info, Receipt } from 'lucide-react';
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
import '../admin/AdminPages.css';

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

export default function PatientInvoicesPage() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');

  // Detail modal state (GET /api/invoices/:id)
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const {
    data: invoicesRes,
    loading,
    error,
  } = useFetch('/invoices', {
    params: {
      page,
      limit: 10,
      ...(statusFilter ? { status: statusFilter } : {}),
    },
  });

  const invoices = invoicesRes?.data || [];
  const pagination = invoicesRes?.pagination;

  const openDetailModal = async (invoiceRow) => {
    setSelectedInvoice(invoiceRow);
    setDetailError('');
    setDetailLoading(true);
    setDetailOpen(true);

    try {
      const response = await client.get(`/invoices/${invoiceRow._id}`);
      if (response.data?.data) {
        setSelectedInvoice(response.data.data);
      }
    } catch (err) {
      setDetailError(parseApiError(err, 'Unable to load invoice details.').message);
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetailModal = () => {
    setDetailOpen(false);
    setSelectedInvoice(null);
    setDetailError('');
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
      key: 'visit',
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
            {row.appointmentId?.doctorId?.departmentId?.name
              ? ` · ${row.appointmentId.doctorId.departmentId.name}`
              : ''}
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
      header: 'Amount Paid',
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
        <span className="tabular-nums" style={{ fontWeight: 600 }}>
          {formatCurrency(computeBalance(row))}
        </span>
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
        title="My Invoices"
        subtitle="View your billing statements, itemized charges, and payment status. Click any invoice for full details."
      />

      <div className="info-banner" role="note">
        <div className="info-banner-left">
          <Info size={16} style={{ marginTop: 2, flexShrink: 0 }} />
          <span>
            Online payment is not available. <strong>Please pay at the reception desk.</strong>
          </span>
        </div>
      </div>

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
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <DataTable
        columns={columns}
        rows={invoices}
        loading={loading}
        onRowClick={openDetailModal}
        emptyIcon={Receipt}
        emptyTitle="No invoices found"
        emptyMessage={
          statusFilter
            ? `You do not have any ${statusFilter} invoices.`
            : 'No billing invoices have been issued for your visits yet.'
        }
        footer={
          <Pagination
            pagination={pagination}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        }
      />

      <Modal
        isOpen={detailOpen}
        onClose={closeDetailModal}
        title={
          selectedInvoice?.invoiceNumber
            ? `Invoice ${selectedInvoice.invoiceNumber}`
            : 'Invoice Details'
        }
        subtitle={
          selectedInvoice?.createdAt
            ? `Issued ${formatDate(selectedInvoice.createdAt)}`
            : 'Billing statement'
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
            <section className="detail-section">
              <div className="detail-section-header">
                <h3 className="detail-section-title">Visit &amp; Payment Overview</h3>
                <StatusBadge status={selectedInvoice.status} />
              </div>

              <div className="detail-grid">
                <div className="detail-item">
                  <span className="detail-label">Doctor</span>
                  <span className="detail-value">
                    {selectedInvoice.appointmentId?.doctorId
                      ? `Dr. ${selectedInvoice.appointmentId.doctorId.firstName} ${selectedInvoice.appointmentId.doctorId.lastName}`
                      : '—'}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Department</span>
                  <span className="detail-value">
                    {selectedInvoice.appointmentId?.doctorId?.departmentId?.name || '—'}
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

            <div className="form-note-box" style={{ marginBottom: 0 }}>
              <Info size={15} style={{ marginTop: 1, flexShrink: 0 }} />
              <span>Please pay at the reception desk.</span>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

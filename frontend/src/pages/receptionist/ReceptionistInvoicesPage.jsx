import { useState } from 'react';
import { Plus, Receipt } from 'lucide-react';
import client from '../../api/client';
import {
  DataTable,
  PageHeader,
  Pagination,
  StatusBadge,
} from '../../components';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatCurrency, formatDate } from '../../utils/format';
import CreateInvoiceModal from './CreateInvoiceModal';
import ReceptionistInvoiceDetailModal, {
  computeBalance,
} from './ReceptionistInvoiceDetailModal';
import '../admin/AdminPages.css';
import './ReceptionistPages.css';

const INVOICE_STATUS_OPTIONS = [
  { label: 'All Statuses', value: '' },
  { label: 'Unpaid', value: 'unpaid' },
  { label: 'Partial', value: 'partial' },
  { label: 'Paid', value: 'paid' },
];

export default function ReceptionistInvoicesPage() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [createOpen, setCreateOpen] = useState(false);

  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const isInvalidDateRange = Boolean(startDate && endDate && startDate > endDate);

  const {
    data: invoicesRes,
    loading,
    error,
    refetch,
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

  const handleInvoiceUpdated = (updated) => {
    if (updated) {
      setSelectedInvoice(updated);
    }
    refetch();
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
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="table-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => openDetailModal(row)}
          >
            Manage
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="admin-page">
      <PageHeader
        title="Invoices"
        subtitle="Create invoices for completed appointments, edit unpaid items, record payments, and dispense medicines."
        actions={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setCreateOpen(true)}
          >
            <Plus size={16} />
            <span>Create Invoice</span>
          </button>
        }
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
              <label htmlFor="rec-inv-start">From</label>
              <input
                id="rec-inv-start"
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
              <label htmlFor="rec-inv-end">To</label>
              <input
                id="rec-inv-end"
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

      <CreateInvoiceModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          setPage(1);
          refetch();
        }}
      />

      <ReceptionistInvoiceDetailModal
        isOpen={detailOpen}
        onClose={closeDetailModal}
        invoice={selectedInvoice}
        loading={detailLoading}
        error={detailError}
        onUpdated={handleInvoiceUpdated}
      />
    </div>
  );
}

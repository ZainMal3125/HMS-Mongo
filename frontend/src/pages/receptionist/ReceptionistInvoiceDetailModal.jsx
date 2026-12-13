import { useEffect, useState } from 'react';
import { CreditCard, Edit3, Pill, Plus, Trash2 } from 'lucide-react';
import client from '../../api/client';
import { FormField, Modal, StatusBadge, useToast } from '../../components';
import { parseApiError } from '../../utils/apiErrors';
import { formatCurrency, formatDate, formatTime } from '../../utils/format';

const PAYMENT_METHOD_OPTIONS = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'insurance', label: 'Insurance' },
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

const roundCurrency = (val) => Number(Number(val).toFixed(2));

export function computeBalance(invoice) {
  const total = Number(invoice?.total || 0);
  const paid = Number(invoice?.amountPaid || 0);
  return Math.max(0, roundCurrency(total - paid));
}

export default function ReceptionistInvoiceDetailModal({
  isOpen,
  onClose,
  invoice,
  loading,
  error,
  onUpdated,
}) {
  const toast = useToast();

  // Active action panel: null | 'edit' | 'pay' | 'dispense'
  const [activePanel, setActivePanel] = useState(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [dispenseRolledBack, setDispenseRolledBack] = useState(false);

  // Edit line items state
  const [editRows, setEditRows] = useState([]);

  // Record payment state
  const [payAmount, setPayAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');

  // Dispense medicine state
  const [medicines, setMedicines] = useState([]);
  const [medsLoading, setMedsLoading] = useState(false);
  const [medsError, setMedsError] = useState('');
  const [dispenseRows, setDispenseRows] = useState([{ medicineId: '', quantity: '1' }]);

  const resetActionState = () => {
    setActivePanel(null);
    setActionError('');
    setDispenseRolledBack(false);
  };

  useEffect(() => {
    if (!isOpen) {
      resetActionState();
    }
  }, [isOpen]);

  useEffect(() => {
    // Exit unpaid-only modes if invoice transitioned out of unpaid
    if (invoice && invoice.status !== 'unpaid' && (activePanel === 'edit' || activePanel === 'dispense')) {
      setActivePanel(null);
      setActionError('');
    }
  }, [invoice, activePanel]);

  const loadMedicines = async () => {
    setMedsLoading(true);
    setMedsError('');
    try {
      const first = await client.get('/medicines', { params: { page: 1, limit: 100 } });
      let list = first.data?.data || [];
      const totalPages = first.data?.pagination?.totalPages || 1;
      for (let p = 2; p <= totalPages; p += 1) {
        const next = await client.get('/medicines', { params: { page: p, limit: 100 } });
        list = list.concat(next.data?.data || []);
      }
      setMedicines(list);
    } catch (err) {
      setMedsError(parseApiError(err, 'Unable to load medicines catalog.').message);
    } finally {
      setMedsLoading(false);
    }
  };

  const openEditPanel = () => {
    if (!invoice || invoice.status !== 'unpaid') return;
    setEditRows(
      (invoice.lineItems || []).map((item) => ({
        itemType: item.itemType || 'procedure',
        referenceId: item.referenceId || null,
        description: item.description || '',
        quantity: String(item.quantity ?? 1),
        unitPrice: String(item.unitPrice ?? 0),
      }))
    );
    setActionError('');
    setDispenseRolledBack(false);
    setActivePanel('edit');
  };

  const openPayPanel = () => {
    if (!invoice || invoice.status === 'paid') return;
    const remaining = computeBalance(invoice);
    setPayAmount(remaining > 0 ? String(remaining) : '');
    setPaymentMethod('cash');
    setActionError('');
    setDispenseRolledBack(false);
    setActivePanel('pay');
  };

  const openDispensePanel = () => {
    if (!invoice || invoice.status !== 'unpaid') return;
    setDispenseRows([{ medicineId: '', quantity: '1' }]);
    setActionError('');
    setDispenseRolledBack(false);
    setActivePanel('dispense');
    loadMedicines();
  };

  const handleSaveLineItems = async (e) => {
    e.preventDefault();
    if (!invoice) return;

    if (editRows.length === 0) {
      setActionError('Invoice must contain at least one line item.');
      return;
    }

    const normalized = [];
    for (let i = 0; i < editRows.length; i += 1) {
      const row = editRows[i];
      const desc = row.description.trim();
      const qty = Number(row.quantity);
      const price = Number(row.unitPrice);

      if (!desc) {
        setActionError(`Line item #${i + 1}: description is required.`);
        return;
      }
      if (!Number.isInteger(qty) || qty < 1) {
        setActionError(`Line item #${i + 1}: quantity must be a whole integer of at least 1.`);
        return;
      }
      if (String(row.unitPrice).trim() === '' || Number.isNaN(price) || price < 0) {
        setActionError(`Line item #${i + 1}: unit price must be 0 or greater.`);
        return;
      }

      normalized.push({
        itemType: row.itemType || 'procedure',
        referenceId: row.referenceId || null,
        description: desc,
        quantity: qty,
        unitPrice: roundCurrency(price),
      });
    }

    setSaving(true);
    setActionError('');
    try {
      const response = await client.put(`/invoices/${invoice._id}`, { lineItems: normalized });
      toast.success('Invoice line items updated.');
      onUpdated?.(response.data?.data);
      setActivePanel(null);
    } catch (err) {
      setActionError(parseApiError(err, 'Unable to update line items.').message);
    } finally {
      setSaving(false);
    }
  };

  const balance = computeBalance(invoice);
  const parsedPayAmount = Number(payAmount);
  const isOverpayment =
    activePanel === 'pay' &&
    payAmount.trim() !== '' &&
    Number.isFinite(parsedPayAmount) &&
    roundCurrency(parsedPayAmount) > balance;

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!invoice) return;

    const numericAmount = roundCurrency(payAmount);
    if (!payAmount.trim() || Number.isNaN(numericAmount) || numericAmount <= 0) {
      setActionError('Payment amount must be greater than 0.');
      return;
    }
    if (numericAmount > balance) {
      setActionError(
        `Payment amount (${formatCurrency(numericAmount)}) exceeds remaining balance (${formatCurrency(balance)}). Overpayment is blocked.`
      );
      return;
    }

    setSaving(true);
    setActionError('');
    try {
      const response = await client.patch(`/invoices/${invoice._id}/pay`, {
        amount: numericAmount,
        paymentMethod,
      });
      toast.success('Payment recorded.');
      onUpdated?.(response.data?.data);
      setActivePanel(null);
    } catch (err) {
      setActionError(parseApiError(err, 'Unable to record payment.').message);
    } finally {
      setSaving(false);
    }
  };

  const handleDispenseSubmit = async (e) => {
    e.preventDefault();
    if (!invoice) return;

    const payloadItems = [];
    for (let i = 0; i < dispenseRows.length; i += 1) {
      const row = dispenseRows[i];
      const qty = Number(row.quantity);
      if (!row.medicineId) {
        setActionError(`Row #${i + 1}: please select a medicine.`);
        setDispenseRolledBack(false);
        return;
      }
      if (!Number.isInteger(qty) || qty < 1) {
        setActionError(`Row #${i + 1}: quantity must be a whole integer of at least 1.`);
        setDispenseRolledBack(false);
        return;
      }
      payloadItems.push({ medicineId: row.medicineId, quantity: qty });
    }

    setSaving(true);
    setActionError('');
    setDispenseRolledBack(false);
    try {
      const response = await client.post(`/invoices/${invoice._id}/dispense`, {
        items: payloadItems,
      });
      toast.success(response.data?.message || 'Medicines dispensed and invoice updated.');
      onUpdated?.(response.data?.data);
      setActivePanel(null);
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to dispense medicines.');
      setActionError(parsed.message);
      setDispenseRolledBack(true);
    } finally {
      setSaving(false);
    }
  };

  const editDisplayTotal = roundCurrency(
    editRows.reduce((sum, row) => {
      const q = Number(row.quantity);
      const p = Number(row.unitPrice);
      return Number.isFinite(q) && q > 0 && Number.isFinite(p) && p >= 0 ? sum + q * p : sum;
    }, 0)
  );

  const isUnpaid = invoice?.status === 'unpaid';
  const canPay = invoice && invoice.status !== 'paid';
  const now = new Date();

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={invoice?.invoiceNumber ? `Invoice ${invoice.invoiceNumber}` : 'Invoice Details'}
      subtitle={invoice?.createdAt ? `Issued ${formatDate(invoice.createdAt)}` : 'Billing statement'}
      size="lg"
      closeOnBackdrop={!saving}
      footer={
        <div className="invoice-action-bar" style={{ width: '100%', justifyContent: 'space-between' }}>
          <div className="invoice-action-bar">
            {isUnpaid && activePanel !== 'edit' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={openEditPanel}
                disabled={saving}
              >
                <Edit3 size={14} />
                <span>Edit Line Items</span>
              </button>
            )}
            {isUnpaid && activePanel !== 'dispense' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={openDispensePanel}
                disabled={saving}
              >
                <Pill size={14} />
                <span>Dispense Medicine</span>
              </button>
            )}
            {canPay && activePanel !== 'pay' && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={openPayPanel}
                disabled={saving}
              >
                <CreditCard size={14} />
                <span>Record Payment</span>
              </button>
            )}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={saving}
          >
            Close
          </button>
        </div>
      }
    >
      {error && <div className="error-banner">{error}</div>}

      {loading && !invoice ? (
        <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-muted)' }}>
          Loading invoice details...
        </div>
      ) : invoice ? (
        <div className="detail-sections">
          {loading && (
            <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
              Refreshing latest details...
            </div>
          )}

          {/* Overview */}
          <section className="detail-section">
            <div className="detail-section-header">
              <h3 className="detail-section-title">Patient & Billing Overview</h3>
              <StatusBadge status={invoice.status} />
            </div>

            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">Patient</span>
                <span className="detail-value">
                  {invoice.patientId
                    ? `${invoice.patientId.firstName} ${invoice.patientId.lastName}`
                    : '—'}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">MRN</span>
                <span className="detail-value">
                  {invoice.patientId?.mrn ? (
                    <span className="mono-code tabular-nums">{invoice.patientId.mrn}</span>
                  ) : (
                    '—'
                  )}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Visit Date</span>
                <span className="detail-value tabular-nums">
                  {invoice.appointmentId?.date
                    ? `${formatDate(invoice.appointmentId.date)}${
                        invoice.appointmentId.timeSlot
                          ? ` · ${formatTime(invoice.appointmentId.timeSlot)}`
                          : ''
                      }`
                    : '—'}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Doctor</span>
                <span className="detail-value">
                  {invoice.appointmentId?.doctorId
                    ? `Dr. ${invoice.appointmentId.doctorId.firstName} ${invoice.appointmentId.doctorId.lastName}`
                    : '—'}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Payment Method</span>
                <span className="detail-value">
                  {invoice.paymentMethod
                    ? PAYMENT_METHOD_LABELS[invoice.paymentMethod] || invoice.paymentMethod
                    : '—'}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">Paid On</span>
                <span className="detail-value tabular-nums">
                  {invoice.paidAt ? formatDate(invoice.paidAt) : '—'}
                </span>
              </div>
            </div>
          </section>

          {/* Action Panel: Edit Line Items (PUT /api/invoices/:id) */}
          {activePanel === 'edit' && isUnpaid && (
            <section className="detail-section">
              <div className="detail-section-header">
                <h3 className="detail-section-title">Edit Line Items</h3>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setEditRows((prev) => [
                      ...prev,
                      {
                        itemType: 'procedure',
                        referenceId: null,
                        description: '',
                        quantity: '1',
                        unitPrice: '',
                      },
                    ])
                  }
                >
                  <Plus size={13} />
                  <span>Add Row</span>
                </button>
              </div>

              {actionError && (
                <div className="error-banner" role="alert">
                  {actionError}
                </div>
              )}

              <form onSubmit={handleSaveLineItems}>
                <div className="line-items-list">
                  {editRows.map((row, idx) => (
                    <div key={idx} className="line-item-row">
                      <div className="line-item-mini">
                        <label htmlFor={`edit-desc-${idx}`}>
                          Description ({ITEM_TYPE_LABELS[row.itemType] || 'Item'})
                        </label>
                        <input
                          id={`edit-desc-${idx}`}
                          type="text"
                          className="input"
                          maxLength={200}
                          value={row.description}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, description: val } : r))
                            );
                            setActionError('');
                          }}
                          required
                        />
                      </div>
                      <div className="line-item-mini">
                        <label htmlFor={`edit-qty-${idx}`}>Qty</label>
                        <input
                          id={`edit-qty-${idx}`}
                          type="number"
                          className="input tabular-nums"
                          min="1"
                          step="1"
                          value={row.quantity}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, quantity: val } : r))
                            );
                            setActionError('');
                          }}
                          required
                        />
                      </div>
                      <div className="line-item-mini">
                        <label htmlFor={`edit-price-${idx}`}>Unit Price</label>
                        <input
                          id={`edit-price-${idx}`}
                          type="number"
                          className="input tabular-nums"
                          min="0"
                          step="0.01"
                          value={row.unitPrice}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, unitPrice: val } : r))
                            );
                            setActionError('');
                          }}
                          required
                        />
                      </div>
                      <button
                        type="button"
                        className="btn btn-soft-danger btn-sm"
                        style={{ height: 36 }}
                        disabled={editRows.length <= 1 || saving}
                        onClick={() =>
                          setEditRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove item ${idx + 1}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="live-total-bar" style={{ marginBottom: 12 }}>
                  <span>Estimated Total (display only)</span>
                  <span className="live-total-amount">{formatCurrency(editDisplayTotal)}</span>
                </div>

                <div className="invoice-action-bar" style={{ justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={resetActionState}
                    disabled={saving}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                    {saving ? 'Saving...' : 'Save Line Items'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Action Panel: Record Payment (PATCH /api/invoices/:id/pay) */}
          {activePanel === 'pay' && canPay && (
            <section className="detail-section">
              <div className="detail-section-header">
                <h3 className="detail-section-title">Record Payment</h3>
                <span className="table-cell-secondary tabular-nums">
                  Remaining: {formatCurrency(balance)}
                </span>
              </div>

              {actionError && (
                <div className="error-banner" role="alert">
                  {actionError}
                </div>
              )}

              {isOverpayment && !actionError && (
                <div className="error-banner" role="alert">
                  Payment amount ({formatCurrency(parsedPayAmount)}) exceeds remaining balance (
                  {formatCurrency(balance)}). Overpayment is blocked.
                </div>
              )}

              <form onSubmit={handleRecordPayment}>
                <div className="form-grid-2">
                  <FormField label="Amount" htmlFor="pay-amount" required>
                    <div className="payment-amount-row">
                      <input
                        id="pay-amount"
                        type="number"
                        className="input tabular-nums"
                        min="0.01"
                        max={balance}
                        step="0.01"
                        value={payAmount}
                        onChange={(e) => {
                          setPayAmount(e.target.value);
                          setActionError('');
                        }}
                        required
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setPayAmount(String(balance));
                          setActionError('');
                        }}
                      >
                        Full
                      </button>
                    </div>
                  </FormField>

                  <FormField label="Payment Method" htmlFor="pay-method" required>
                    <select
                      id="pay-method"
                      className="input"
                      value={paymentMethod}
                      onChange={(e) => {
                        setPaymentMethod(e.target.value);
                        setActionError('');
                      }}
                      required
                    >
                      {PAYMENT_METHOD_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </FormField>
                </div>

                <div className="invoice-action-bar" style={{ justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={resetActionState}
                    disabled={saving}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={saving || isOverpayment}
                  >
                    {saving ? 'Recording...' : 'Submit Payment'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Action Panel: Dispense Medicine (POST /api/invoices/:id/dispense) */}
          {activePanel === 'dispense' && isUnpaid && (
            <section className="detail-section">
              <div className="detail-section-header">
                <h3 className="detail-section-title">Dispense Medicine (ACID Transaction)</h3>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setDispenseRows((prev) => [...prev, { medicineId: '', quantity: '1' }])
                  }
                  disabled={medsLoading || saving}
                >
                  <Plus size={13} />
                  <span>Add Medicine</span>
                </button>
              </div>

              {medsError && <div className="error-banner">{medsError}</div>}

              {actionError && (
                <div className="error-banner" role="alert">
                  <strong>{actionError}</strong>
                  {dispenseRolledBack && (
                    <div style={{ marginTop: 4 }}>
                      Nothing was dispensed — the transaction rolled back and no stock or invoice
                      totals were changed.
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleDispenseSubmit}>
                <div className="line-items-list">
                  {dispenseRows.map((row, idx) => (
                    <div key={idx} className="dispense-item-row">
                      <div className="line-item-mini">
                        <label htmlFor={`disp-med-${idx}`}>Medicine</label>
                        <select
                          id={`disp-med-${idx}`}
                          className="input"
                          value={row.medicineId}
                          disabled={medsLoading || saving}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDispenseRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, medicineId: val } : r))
                            );
                            setActionError('');
                            setDispenseRolledBack(false);
                          }}
                          required
                        >
                          <option value="">
                            {medsLoading ? 'Loading medicines...' : 'Select medicine'}
                          </option>
                          {medicines.map((med) => {
                            const isExpired =
                              med.expiryDate && new Date(med.expiryDate) <= now;
                            const isOutOfStock = Number(med.stock || 0) <= 0;
                            const statusTag = isExpired
                              ? ' [Expired]'
                              : isOutOfStock
                                ? ' [Out of stock]'
                                : '';
                            return (
                              <option
                                key={med._id}
                                value={med._id}
                                disabled={isExpired || isOutOfStock}
                              >
                                {med.name} — Stock: {med.stock}
                                {med.unit ? ` ${med.unit}` : ''} · {formatCurrency(med.price)}
                                {statusTag}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div className="line-item-mini">
                        <label htmlFor={`disp-qty-${idx}`}>Qty</label>
                        <input
                          id={`disp-qty-${idx}`}
                          type="number"
                          className="input tabular-nums"
                          min="1"
                          step="1"
                          value={row.quantity}
                          disabled={saving}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDispenseRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, quantity: val } : r))
                            );
                            setActionError('');
                            setDispenseRolledBack(false);
                          }}
                          required
                        />
                      </div>

                      <button
                        type="button"
                        className="btn btn-soft-danger btn-sm"
                        style={{ height: 36 }}
                        disabled={dispenseRows.length <= 1 || saving}
                        onClick={() =>
                          setDispenseRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove medicine row ${idx + 1}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="invoice-action-bar" style={{ justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={resetActionState}
                    disabled={saving}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={saving || medsLoading}
                  >
                    {saving ? 'Dispensing...' : 'Dispense & Add to Invoice'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Current Line Items Table */}
          <section className="detail-section">
            <div className="detail-section-header">
              <h3 className="detail-section-title">
                Line Items ({invoice.lineItems?.length || 0})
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
                  {(invoice.lineItems || []).map((item, idx) => (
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

          {/* Totals */}
          <section className="invoice-totals-box">
            <div className="invoice-total-row">
              <span>Total</span>
              <strong className="tabular-nums">{formatCurrency(invoice.total)}</strong>
            </div>
            <div className="invoice-total-row">
              <span>Amount Paid</span>
              <strong className="tabular-nums">{formatCurrency(invoice.amountPaid)}</strong>
            </div>
            <div className="invoice-total-row invoice-total-balance">
              <span>Balance</span>
              <strong className="tabular-nums">{formatCurrency(balance)}</strong>
            </div>
            <div className="invoice-total-row">
              <span>Payment Status</span>
              <StatusBadge status={invoice.status} />
            </div>
          </section>
        </div>
      ) : null}
    </Modal>
  );
}

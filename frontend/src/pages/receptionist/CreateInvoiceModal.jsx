import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import client from '../../api/client';
import { FormField, Modal, useToast } from '../../components';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatCurrency, formatDate, formatTime } from '../../utils/format';

const createEmptyRow = () => ({ description: '', quantity: '1', unitPrice: '' });

function validateRows(rows, includeConsultationFee) {
  const populated = rows.filter(
    (r) => r.description.trim() !== '' || String(r.unitPrice).trim() !== ''
  );

  if (populated.length === 0 && !includeConsultationFee) {
    return { error: 'Add at least one line item or include the consultation fee.', items: [] };
  }

  const items = [];
  for (let i = 0; i < populated.length; i += 1) {
    const row = populated[i];
    const desc = row.description.trim();
    const qty = Number(row.quantity);
    const price = Number(row.unitPrice);

    if (!desc) {
      return { error: `Line item #${i + 1}: description is required.`, items: [] };
    }
    if (desc.length > 200) {
      return { error: `Line item #${i + 1}: description cannot exceed 200 characters.`, items: [] };
    }
    if (!Number.isInteger(qty) || qty < 1) {
      return { error: `Line item #${i + 1}: quantity must be a whole integer of at least 1.`, items: [] };
    }
    if (String(row.unitPrice).trim() === '' || Number.isNaN(price) || price < 0) {
      return { error: `Line item #${i + 1}: unit price must be 0 or greater.`, items: [] };
    }

    items.push({
      itemType: 'procedure',
      description: desc,
      quantity: qty,
      unitPrice: Number(price.toFixed(2)),
    });
  }

  return { error: '', items };
}

export default function CreateInvoiceModal({ isOpen, onClose, onCreated }) {
  const toast = useToast();

  const [appointmentId, setAppointmentId] = useState('');
  const [includeConsultationFee, setIncludeConsultationFee] = useState(true);
  const [rows, setRows] = useState([createEmptyRow()]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const {
    data: appointmentsRes,
    loading: apptsLoading,
    error: apptsError,
  } = useFetch('/appointments', {
    enabled: isOpen,
    params: { status: 'completed', limit: 100 },
  });

  const appointments = appointmentsRes?.data || [];
  const selectedAppt = appointments.find((a) => a._id === appointmentId) || null;

  useEffect(() => {
    if (isOpen) {
      setAppointmentId('');
      setIncludeConsultationFee(true);
      setRows([createEmptyRow()]);
      setFormError('');
    }
  }, [isOpen]);

  const doctorFee = Number(selectedAppt?.doctorId?.fee || 0);
  const itemsTotal = rows.reduce((sum, row) => {
    const qty = Number(row.quantity);
    const price = Number(row.unitPrice);
    if (Number.isFinite(qty) && qty > 0 && Number.isFinite(price) && price >= 0) {
      return sum + qty * price;
    }
    return sum;
  }, 0);
  const displayTotal = Number(
    ((includeConsultationFee && selectedAppt ? doctorFee : 0) + itemsTotal).toFixed(2)
  );

  const updateRow = (index, field, value) => {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
    setFormError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!appointmentId) {
      setFormError('Please select a completed appointment.');
      return;
    }

    const { error: rowError, items } = validateRows(rows, includeConsultationFee);
    if (rowError) {
      setFormError(rowError);
      return;
    }

    setSubmitting(true);
    setFormError('');

    try {
      const response = await client.post('/invoices', {
        appointmentId,
        includeConsultationFee,
        lineItems: items,
      });
      toast.success(`Invoice ${response.data?.data?.invoiceNumber || ''} created.`);
      onCreated?.(response.data?.data);
      onClose();
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to create invoice.');
      if (err?.response?.status === 409) {
        setFormError(parsed.message || 'An invoice already exists for this appointment.');
      } else {
        setFormError(parsed.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title="Create Invoice"
      subtitle="Bill a completed appointment with optional consultation fee and custom line items."
      size="lg"
      closeOnBackdrop={!submitting}
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="create-invoice-form"
            className="btn btn-primary"
            disabled={submitting || apptsLoading}
          >
            {submitting ? 'Creating...' : 'Create Invoice'}
          </button>
        </>
      }
    >
      <form id="create-invoice-form" onSubmit={handleSubmit}>
        {formError && (
          <div className="error-banner" role="alert">
            {formError}
          </div>
        )}
        {apptsError && <div className="error-banner">{apptsError}</div>}

        <FormField label="Completed Appointment" htmlFor="create-inv-appt" required>
          <select
            id="create-inv-appt"
            className="input"
            value={appointmentId}
            onChange={(e) => {
              setAppointmentId(e.target.value);
              setFormError('');
            }}
            disabled={apptsLoading}
            required
          >
            <option value="">
              {apptsLoading
                ? 'Loading completed appointments...'
                : appointments.length === 0
                  ? 'No completed appointments found'
                  : 'Select a completed appointment'}
            </option>
            {appointments.map((appt) => {
              const patientName = appt.patientId
                ? `${appt.patientId.firstName} ${appt.patientId.lastName}`
                : 'Patient';
              const mrn = appt.patientId?.mrn ? ` (${appt.patientId.mrn})` : '';
              const docName = appt.doctorId
                ? `Dr. ${appt.doctorId.firstName} ${appt.doctorId.lastName}`
                : 'Doctor';
              return (
                <option key={appt._id} value={appt._id}>
                  {formatDate(appt.date)} {formatTime(appt.timeSlot)} — {patientName}
                  {mrn} · {docName}
                </option>
              );
            })}
          </select>
        </FormField>

        {selectedAppt && (
          <div className="reschedule-summary">
            <div className="reschedule-summary-title">
              {selectedAppt.patientId
                ? `${selectedAppt.patientId.firstName} ${selectedAppt.patientId.lastName}`
                : 'Patient'}{' '}
              {selectedAppt.patientId?.mrn ? `(${selectedAppt.patientId.mrn})` : ''}
            </div>
            <div className="reschedule-summary-meta">
              {selectedAppt.doctorId
                ? `Dr. ${selectedAppt.doctorId.firstName} ${selectedAppt.doctorId.lastName} · Consultation fee: ${formatCurrency(doctorFee)}`
                : 'Doctor info unavailable'}
              {selectedAppt.reason ? ` · Reason: ${selectedAppt.reason}` : ''}
            </div>
          </div>
        )}

        <div className="checkbox-row">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={includeConsultationFee}
              onChange={(e) => {
                setIncludeConsultationFee(e.target.checked);
                setFormError('');
              }}
            />
            <span>
              Include consultation fee
              {selectedAppt ? ` (${formatCurrency(doctorFee)})` : ''}
            </span>
          </label>
        </div>

        <div className="form-section-title">
          <span>Line Items</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setRows((prev) => [...prev, createEmptyRow()])}
          >
            <Plus size={13} />
            <span>Add Item</span>
          </button>
        </div>

        <div className="line-items-list">
          {rows.map((row, index) => (
            <div key={index} className="line-item-row">
              <div className="line-item-mini">
                <label htmlFor={`ci-desc-${index}`}>Description</label>
                <input
                  id={`ci-desc-${index}`}
                  type="text"
                  className="input"
                  placeholder="e.g., ECG / Dressing / Consultation"
                  maxLength={200}
                  value={row.description}
                  onChange={(e) => updateRow(index, 'description', e.target.value)}
                />
              </div>
              <div className="line-item-mini">
                <label htmlFor={`ci-qty-${index}`}>Qty</label>
                <input
                  id={`ci-qty-${index}`}
                  type="number"
                  className="input tabular-nums"
                  min="1"
                  step="1"
                  value={row.quantity}
                  onChange={(e) => updateRow(index, 'quantity', e.target.value)}
                />
              </div>
              <div className="line-item-mini">
                <label htmlFor={`ci-price-${index}`}>Unit Price</label>
                <input
                  id={`ci-price-${index}`}
                  type="number"
                  className="input tabular-nums"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={row.unitPrice}
                  onChange={(e) => updateRow(index, 'unitPrice', e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn btn-soft-danger btn-sm"
                style={{ height: 36 }}
                onClick={() =>
                  setRows((prev) =>
                    prev.length > 1 ? prev.filter((_, i) => i !== index) : [createEmptyRow()]
                  )
                }
                aria-label={`Remove line item ${index + 1}`}
                title="Remove row"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>

        <div className="live-total-bar">
          <span>Estimated Total (display only — server computes final total)</span>
          <span className="live-total-amount">{formatCurrency(displayTotal)}</span>
        </div>
      </form>
    </Modal>
  );
}

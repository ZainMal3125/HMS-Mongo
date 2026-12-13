import { useState } from 'react';
import {
  Edit3,
  PackagePlus,
  Plus,
  PowerOff,
} from 'lucide-react';
import client from '../../api/client';
import {
  ConfirmDialog,
  FormField,
  MedicinesCatalog,
  Modal,
  useToast,
} from '../../components';
import { parseApiError } from '../../utils/apiErrors';
import './AdminPages.css';

const INITIAL_FORM = {
  name: '',
  genericName: '',
  category: '',
  unit: 'tablet',
  stock: '',
  price: '',
  expiryDate: '',
  reorderLevel: '10',
  isActive: true,
};

function toDateInputValue(isoDate) {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function medicineToForm(med) {
  return {
    name: med.name || '',
    genericName: med.genericName || '',
    category: med.category || '',
    unit: med.unit || 'tablet',
    stock: med.stock !== undefined && med.stock !== null ? String(med.stock) : '0',
    price: med.price !== undefined && med.price !== null ? String(med.price) : '0',
    expiryDate: toDateInputValue(med.expiryDate),
    reorderLevel:
      med.reorderLevel !== undefined && med.reorderLevel !== null
        ? String(med.reorderLevel)
        : '10',
    isActive: med.isActive !== false,
  };
}

function validateMedicineForm(form) {
  const errors = {};
  const trimmedName = form.name.trim();
  if (!trimmedName) {
    errors.name = 'Medicine name is required.';
  } else if (trimmedName.length > 120) {
    errors.name = 'Medicine name cannot exceed 120 characters.';
  }

  if (form.genericName.trim().length > 120) {
    errors.genericName = 'Generic name cannot exceed 120 characters.';
  }
  if (form.category.trim().length > 60) {
    errors.category = 'Category cannot exceed 60 characters.';
  }

  const trimmedUnit = form.unit.trim();
  if (!trimmedUnit) {
    errors.unit = 'Unit is required.';
  } else if (trimmedUnit.length > 30) {
    errors.unit = 'Unit cannot exceed 30 characters.';
  }

  const stockNum = Number(form.stock);
  if (form.stock === '' || Number.isNaN(stockNum) || !Number.isInteger(stockNum) || stockNum < 0) {
    errors.stock = 'Stock must be a whole integer of 0 or more.';
  }

  const priceNum = Number(form.price);
  if (form.price === '' || Number.isNaN(priceNum) || priceNum < 0) {
    errors.price = 'Price must be a non-negative number.';
  }

  if (!form.expiryDate) {
    errors.expiryDate = 'Expiry date is required.';
  } else if (Number.isNaN(new Date(form.expiryDate).getTime())) {
    errors.expiryDate = 'Expiry date must be a valid date.';
  }

  const reorderNum = form.reorderLevel === '' ? 10 : Number(form.reorderLevel);
  if (Number.isNaN(reorderNum) || !Number.isInteger(reorderNum) || reorderNum < 0) {
    errors.reorderLevel = 'Reorder level must be a whole integer of 0 or more.';
  }

  return errors;
}

export default function AdminMedicinesPage() {
  const toast = useToast();
  const [refreshKey, setRefreshKey] = useState(0);

  // Add / Edit modal state
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Restock modal state
  const [restockTarget, setRestockTarget] = useState(null);
  const [restockQty, setRestockQty] = useState('');
  const [restockError, setRestockError] = useState('');
  const [restockSubmitting, setRestockSubmitting] = useState(false);

  // Deactivate confirm dialog state
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivating, setDeactivating] = useState(false);

  const refreshInventory = () => {
    setRefreshKey((k) => k + 1);
  };

  const openCreateModal = () => {
    setEditingMedicine(null);
    setForm(INITIAL_FORM);
    setFieldErrors({});
    setFormError('');
    setFormModalOpen(true);
  };

  const openEditModal = (med) => {
    setEditingMedicine(med);
    setForm(medicineToForm(med));
    setFieldErrors({});
    setFormError('');
    setFormModalOpen(true);
  };

  const closeFormModal = () => {
    if (submitting) return;
    setFormModalOpen(false);
    setEditingMedicine(null);
    setFieldErrors({});
    setFormError('');
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const clientErrors = validateMedicineForm(form);
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      setFormError('Please fix the highlighted fields before saving.');
      return;
    }

    setSubmitting(true);
    setFieldErrors({});
    setFormError('');

    const payload = {
      name: form.name.trim(),
      genericName: form.genericName.trim() || null,
      category: form.category.trim() || null,
      unit: form.unit.trim(),
      stock: Number(form.stock),
      price: Number(Number(form.price).toFixed(2)),
      expiryDate: form.expiryDate,
      reorderLevel: form.reorderLevel === '' ? 10 : Number(form.reorderLevel),
      isActive: Boolean(form.isActive),
    };

    try {
      if (editingMedicine) {
        const response = await client.put(`/medicines/${editingMedicine._id}`, payload);
        const updated = response.data?.data;
        toast.success(`Updated ${updated?.name || payload.name}.`);
      } else {
        const response = await client.post('/medicines', payload);
        const created = response.data?.data;
        toast.success(`Added ${created?.name || payload.name} to inventory.`);
      }

      setFormModalOpen(false);
      setEditingMedicine(null);
      refreshInventory();
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to save medicine.');
      setFieldErrors(parsed.fieldErrors);
      setFormError(parsed.message);
      toast.error(parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  const openRestockModal = (med) => {
    setRestockTarget(med);
    setRestockQty('');
    setRestockError('');
  };

  const closeRestockModal = () => {
    if (restockSubmitting) return;
    setRestockTarget(null);
    setRestockQty('');
    setRestockError('');
  };

  const handleRestockSubmit = async (e) => {
    e.preventDefault();
    if (!restockTarget) return;

    const qtyNum = Number(restockQty);
    if (restockQty === '' || Number.isNaN(qtyNum) || !Number.isInteger(qtyNum) || qtyNum < 1) {
      setRestockError('Enter a whole positive quantity (at least 1).');
      return;
    }

    setRestockSubmitting(true);
    setRestockError('');
    try {
      const response = await client.patch(`/medicines/${restockTarget._id}/restock`, {
        quantity: qtyNum,
      });
      const updated = response.data?.data;
      toast.success(
        `Restocked ${updated?.name || restockTarget.name} (+${qtyNum}). New stock: ${updated?.stock ?? restockTarget.stock + qtyNum}.`
      );
      setRestockTarget(null);
      setRestockQty('');
      refreshInventory();
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to restock medicine.');
      setRestockError(parsed.fieldErrors.quantity || parsed.message);
      toast.error(parsed.message);
    } finally {
      setRestockSubmitting(false);
    }
  };

  const handleDeactivate = async () => {
    if (!deactivateTarget) return;
    setDeactivating(true);
    try {
      await client.delete(`/medicines/${deactivateTarget._id}`);
      toast.success(`Deactivated ${deactivateTarget.name}.`);
      setDeactivateTarget(null);
      refreshInventory();
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to deactivate medicine.');
      toast.error(parsed.message);
    } finally {
      setDeactivating(false);
    }
  };

  const restockPreviewStock =
    restockTarget && restockQty !== '' && !Number.isNaN(Number(restockQty))
      ? Number(restockTarget.stock) + Math.max(0, Math.floor(Number(restockQty)))
      : null;

  return (
    <div className="admin-page">
      <MedicinesCatalog
        title="Medicines"
        subtitle="Manage pharmacy catalog, monitor low-stock & expiring items, restock inventory, or deactivate medicines."
        refreshKey={refreshKey}
        headerActions={
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={15} />
            <span>Add Medicine</span>
          </button>
        }
        renderRowActions={(row) => (
          <div className="table-actions">
            {row.isActive !== false && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => openRestockModal(row)}
                title="Restock medicine"
              >
                <PackagePlus size={13} />
                <span>Restock</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => openEditModal(row)}
            >
              <Edit3 size={13} />
              <span>Edit</span>
            </button>
            {row.isActive !== false && (
              <button
                type="button"
                className="btn btn-soft-danger btn-sm"
                onClick={() => setDeactivateTarget(row)}
              >
                <PowerOff size={13} />
                <span>Deactivate</span>
              </button>
            )}
          </div>
        )}
      />

      {/* Add / Edit Medicine Modal */}
      <Modal
        isOpen={formModalOpen}
        onClose={closeFormModal}
        title={editingMedicine ? `Edit ${editingMedicine.name}` : 'Add Medicine'}
        subtitle={
          editingMedicine
            ? 'Update catalog details, pricing, stock threshold, or expiry date.'
            : 'Create a new medicine entry in the pharmacy inventory.'
        }
        size="md"
        closeOnBackdrop={!submitting}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={closeFormModal}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="medicine-form"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting
                ? 'Saving...'
                : editingMedicine
                  ? 'Save Changes'
                  : 'Add Medicine'}
            </button>
          </>
        }
      >
        <form id="medicine-form" onSubmit={handleFormSubmit} noValidate>
          {formError && <div className="error-banner">{formError}</div>}

          <div className="form-grid-2">
            <FormField label="Medicine Name" htmlFor="med-name" required error={fieldErrors.name}>
              <input
                id="med-name"
                type="text"
                className="input"
                maxLength={120}
                placeholder="e.g. Paracetamol 500mg"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Generic Name"
              htmlFor="med-genericName"
              error={fieldErrors.genericName}
            >
              <input
                id="med-genericName"
                type="text"
                className="input"
                maxLength={120}
                placeholder="e.g. Acetaminophen"
                value={form.genericName}
                onChange={(e) => setForm((prev) => ({ ...prev, genericName: e.target.value }))}
              />
            </FormField>

            <FormField label="Category" htmlFor="med-category" error={fieldErrors.category}>
              <input
                id="med-category"
                type="text"
                className="input"
                maxLength={60}
                placeholder="e.g. Analgesic"
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
              />
            </FormField>

            <FormField label="Unit" htmlFor="med-unit" required error={fieldErrors.unit}>
              <input
                id="med-unit"
                type="text"
                className="input"
                maxLength={30}
                placeholder="tablet, bottle, vial..."
                value={form.unit}
                onChange={(e) => setForm((prev) => ({ ...prev, unit: e.target.value }))}
              />
            </FormField>

            <FormField label="Stock" htmlFor="med-stock" required error={fieldErrors.stock}>
              <input
                id="med-stock"
                type="number"
                min="0"
                step="1"
                className="input"
                value={form.stock}
                onChange={(e) => setForm((prev) => ({ ...prev, stock: e.target.value }))}
              />
            </FormField>

            <FormField label="Unit Price" htmlFor="med-price" required error={fieldErrors.price}>
              <input
                id="med-price"
                type="number"
                min="0"
                step="0.01"
                className="input"
                value={form.price}
                onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Expiry Date"
              htmlFor="med-expiryDate"
              required
              error={fieldErrors.expiryDate}
            >
              <input
                id="med-expiryDate"
                type="date"
                className="input"
                value={form.expiryDate}
                onChange={(e) => setForm((prev) => ({ ...prev, expiryDate: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Reorder Level"
              htmlFor="med-reorderLevel"
              hint="Low-stock alert threshold"
              error={fieldErrors.reorderLevel}
            >
              <input
                id="med-reorderLevel"
                type="number"
                min="0"
                step="1"
                className="input"
                value={form.reorderLevel}
                onChange={(e) => setForm((prev) => ({ ...prev, reorderLevel: e.target.value }))}
              />
            </FormField>
          </div>

          {editingMedicine && (
            <div className="checkbox-row" style={{ marginBottom: 0 }}>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                />
                <span>Medicine active in catalog</span>
              </label>
            </div>
          )}
        </form>
      </Modal>

      {/* Restock Modal */}
      <Modal
        isOpen={Boolean(restockTarget)}
        onClose={closeRestockModal}
        title={restockTarget ? `Restock ${restockTarget.name}` : 'Restock Medicine'}
        subtitle="Atomically increment stock using the inventory restock endpoint."
        size="sm"
        closeOnBackdrop={!restockSubmitting}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={closeRestockModal}
              disabled={restockSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="restock-form"
              className="btn btn-primary"
              disabled={restockSubmitting}
            >
              {restockSubmitting ? 'Restocking...' : 'Confirm Restock'}
            </button>
          </>
        }
      >
        {restockTarget && (
          <form id="restock-form" onSubmit={handleRestockSubmit} noValidate>
            <div className="summary-stat-grid" style={{ marginBottom: 16 }}>
              <div className="summary-stat-box">
                <div className="summary-stat-label">Current Stock</div>
                <div className="summary-stat-value tabular-nums">
                  {restockTarget.stock} {restockTarget.unit || ''}
                </div>
              </div>
              <div className="summary-stat-box">
                <div className="summary-stat-label">Reorder Level</div>
                <div className="summary-stat-value tabular-nums">
                  {restockTarget.reorderLevel ?? 10}
                </div>
              </div>
            </div>

            <FormField
              label="Quantity to Add"
              htmlFor="restock-qty"
              required
              hint={
                restockPreviewStock !== null
                  ? `Updated stock will be ${restockPreviewStock} ${restockTarget.unit || 'units'}`
                  : 'Enter a whole number greater than 0'
              }
              error={restockError}
            >
              <input
                id="restock-qty"
                type="number"
                min="1"
                step="1"
                className="input"
                placeholder="e.g. 50"
                value={restockQty}
                onChange={(e) => {
                  setRestockQty(e.target.value);
                  if (restockError) setRestockError('');
                }}
              />
            </FormField>
          </form>
        )}
      </Modal>

      {/* Deactivate Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={handleDeactivate}
        title="Deactivate medicine?"
        message={
          deactivateTarget
            ? `Deactivating "${deactivateTarget.name}" sets it inactive while preserving historical prescriptions and invoice line items.`
            : ''
        }
        confirmLabel="Deactivate"
        variant="danger"
        loading={deactivating}
      />
    </div>
  );
}

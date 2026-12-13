import { useState } from 'react';
import { Building2, Plus, RefreshCw } from 'lucide-react';
import client from '../../api/client';
import { FormField, Modal, StatusBadge, useToast } from '../../components';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import './AdminPages.css';

const EMPTY_DEPT_FORM = {
  name: '',
  code: '',
  floor: '',
  description: '',
  isActive: true,
};

export default function DepartmentsModal({ isOpen, onClose, onDepartmentCreated }) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(EMPTY_DEPT_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data, loading, error, refetch } = useFetch('/admin/departments', {
    enabled: isOpen,
    params: {
      limit: 100,
      ...(search.trim() ? { search: search.trim() } : {}),
    },
  });

  const departments = data?.data || [];

  const handleClose = () => {
    setForm(EMPTY_DEPT_FORM);
    setFieldErrors({});
    setFormError('');
    setSearch('');
    onClose?.();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setFormError('');

    const payload = {
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      isActive: form.isActive,
      ...(form.floor.trim() ? { floor: form.floor.trim() } : {}),
      ...(form.description.trim() ? { description: form.description.trim() } : {}),
    };

    try {
      const response = await client.post('/admin/departments', payload);
      const created = response.data?.data;
      toast.success(`Department "${created?.name || payload.name}" added.`);
      setForm(EMPTY_DEPT_FORM);
      await refetch();
      onDepartmentCreated?.(created);
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to create department.');
      setFieldErrors(parsed.fieldErrors);
      setFormError(parsed.message);
      toast.error(parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Hospital Departments"
      subtitle="List existing departments or add a new department for doctor assignments."
      size="lg"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
        <form onSubmit={handleSubmit}>
          <div className="form-section-title" style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }}>
            <span>Add New Department</span>
          </div>

          {formError && <div className="error-banner">{formError}</div>}

          <div className="form-grid-2">
            <FormField label="Department Name" htmlFor="dept-name" required error={fieldErrors.name}>
              <input
                id="dept-name"
                type="text"
                className="input"
                placeholder="e.g. Cardiology"
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Code"
              htmlFor="dept-code"
              required
              hint="2-15 chars: A-Z, 0-9, _ or -"
              error={fieldErrors.code}
            >
              <input
                id="dept-code"
                type="text"
                className="input"
                placeholder="e.g. CARD"
                maxLength={15}
                value={form.code}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))
                }
              />
            </FormField>

            <FormField label="Floor" htmlFor="dept-floor" error={fieldErrors.floor}>
              <input
                id="dept-floor"
                type="text"
                className="input"
                placeholder="e.g. 2nd Floor"
                maxLength={20}
                value={form.floor}
                onChange={(e) => setForm((prev) => ({ ...prev, floor: e.target.value }))}
              />
            </FormField>

            <FormField label="Description" htmlFor="dept-description" error={fieldErrors.description}>
              <input
                id="dept-description"
                type="text"
                className="input"
                placeholder="Optional department summary"
                maxLength={500}
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              />
            </FormField>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 'var(--space-3)',
              flexWrap: 'wrap',
            }}
          >
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
              />
              <span>Active department</span>
            </label>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Plus size={15} />
              <span>{submitting ? 'Adding...' : 'Add Department'}</span>
            </button>
          </div>
        </form>

        <div>
          <div className="form-section-title">
            <span>All Departments ({departments.length})</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="search"
                className="input"
                placeholder="Filter departments..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ height: 32, width: 190, fontSize: 12.5 }}
                aria-label="Filter departments"
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={refetch}
                disabled={loading}
              >
                <RefreshCw size={13} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {error && <div className="error-banner">{error}</div>}

          {loading ? (
            <div className="dept-list">
              {[1, 2, 3].map((row) => (
                <div key={row} className="dept-item">
                  <span className="skeleton-block" style={{ width: '55%', height: 16 }} />
                  <span className="skeleton-block" style={{ width: 64, height: 20 }} />
                </div>
              ))}
            </div>
          ) : departments.length === 0 ? (
            <div className="data-table-empty" style={{ padding: '24px 16px' }}>
              <div className="data-table-empty-icon">
                <Building2 size={18} />
              </div>
              <p className="data-table-empty-title">No departments found</p>
              <p className="data-table-empty-text">
                {search
                  ? 'Try clearing your department filter.'
                  : 'Create the first hospital department using the form above.'}
              </p>
            </div>
          ) : (
            <div className="dept-list">
              {departments.map((dept) => (
                <div key={dept._id} className="dept-item">
                  <div>
                    <div className="dept-item-title">
                      <span>{dept.name}</span>
                      <span className="mono-code">{dept.code}</span>
                      {dept.floor && (
                        <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-text-muted)' }}>
                          {dept.floor}
                        </span>
                      )}
                    </div>
                    {dept.description && (
                      <div className="table-cell-secondary">{dept.description}</div>
                    )}
                  </div>
                  <StatusBadge status={dept.isActive !== false ? 'active' : 'inactive'} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

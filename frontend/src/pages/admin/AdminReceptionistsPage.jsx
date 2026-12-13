import { useEffect, useState } from 'react';
import { Edit3, Info, Plus, Search, UserCheck, UserX, X } from 'lucide-react';
import client from '../../api/client';
import {
  ConfirmDialog,
  DataTable,
  FormField,
  Modal,
  PageHeader,
  Pagination,
  StatusBadge,
  useToast,
} from '../../components';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatDate } from '../../utils/format';
import './AdminPages.css';

const INITIAL_FORM = {
  fullName: '',
  email: '',
  password: '',
  phone: '',
  isActive: true,
};

function receptionistToForm(item) {
  return {
    fullName: item.fullName || '',
    email: item.email || '',
    password: '',
    phone: item.phone || '',
    isActive: item.isActive !== false,
  };
}

export default function AdminReceptionistsPage() {
  const toast = useToast();

  // Table query state
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modal / dialog state
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [createdNotice, setCreatedNotice] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivating, setDeactivating] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const {
    data: receptionistsRes,
    loading,
    error,
    refetch,
  } = useFetch('/admin/receptionists', {
    params: {
      page,
      limit: 10,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(statusFilter ? { isActive: statusFilter } : {}),
    },
  });

  const receptionists = receptionistsRes?.data || [];
  const pagination = receptionistsRes?.pagination;

  const openCreateModal = () => {
    setEditingItem(null);
    setForm(INITIAL_FORM);
    setFieldErrors({});
    setFormError('');
    setFormModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setForm(receptionistToForm(item));
    setFieldErrors({});
    setFormError('');
    setFormModalOpen(true);
  };

  const closeFormModal = () => {
    if (submitting) return;
    setFormModalOpen(false);
    setEditingItem(null);
    setFieldErrors({});
    setFormError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setFormError('');

    const payload = {
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      ...(form.phone.trim() ? { phone: form.phone.trim() } : editingItem ? { phone: '' } : {}),
    };

    if (!editingItem || form.password.trim()) {
      payload.password = form.password;
    }
    if (editingItem) {
      payload.isActive = Boolean(form.isActive);
    }

    try {
      if (editingItem) {
        const response = await client.put(`/admin/receptionists/${editingItem.id}`, payload);
        const updated = response.data?.data;
        toast.success(`Updated ${updated?.fullName || payload.fullName}.`);
      } else {
        const response = await client.post('/admin/receptionists', payload);
        const created = response.data?.data;
        const loginEmail = created?.email || payload.email;
        const name = created?.fullName || payload.fullName;
        setCreatedNotice({ name, email: loginEmail });
        toast.success(`${name} created. Login email: ${loginEmail}`);
      }

      setFormModalOpen(false);
      setEditingItem(null);
      await refetch();
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to save receptionist.');
      setFieldErrors(parsed.fieldErrors);
      setFormError(parsed.message);
      toast.error(parsed.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeactivate = async () => {
    if (!deactivateTarget) return;
    setDeactivating(true);
    try {
      await client.delete(`/admin/receptionists/${deactivateTarget.id}`);
      toast.success(`Deactivated ${deactivateTarget.fullName || deactivateTarget.email}.`);
      setDeactivateTarget(null);
      await refetch();
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to deactivate receptionist.');
      toast.error(parsed.message);
    } finally {
      setDeactivating(false);
    }
  };

  const columns = [
    {
      key: 'fullName',
      header: 'Receptionist',
      render: (row) => (
        <div>
          <div className="table-cell-primary">{row.fullName || '—'}</div>
          <div className="table-cell-secondary">Front Desk Staff</div>
        </div>
      ),
    },
    {
      key: 'email',
      header: 'Login Email',
      render: (row) => <span>{row.email}</span>,
    },
    {
      key: 'phone',
      header: 'Phone',
      render: (row) => <span>{row.phone || '—'}</span>,
    },
    {
      key: 'lastLoginAt',
      header: 'Last Login',
      render: (row) => (
        <span className="tabular-nums">
          {row.lastLoginAt ? formatDate(row.lastLoginAt, { timeZone: undefined }) : 'Never'}
        </span>
      ),
    },
    {
      key: 'isActive',
      header: 'Status',
      render: (row) => <StatusBadge status={row.isActive !== false ? 'active' : 'inactive'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="table-actions">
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
              <UserX size={13} />
              <span>Deactivate</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="admin-page">
      <PageHeader
        title="Receptionists"
        subtitle="Create and manage front-desk receptionist login accounts."
        actions={
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={15} />
            <span>Add Receptionist</span>
          </button>
        }
      />

      {createdNotice && (
        <div className="info-banner" role="status">
          <div className="info-banner-left">
            <Info size={17} style={{ marginTop: 2, flexShrink: 0 }} />
            <div>
              <strong>{createdNotice.name}</strong> has been created. Receptionist login email:{' '}
              <span className="mono-code">{createdNotice.email}</span>
            </div>
          </div>
          <button
            type="button"
            className="info-banner-dismiss"
            onClick={() => setCreatedNotice(null)}
            aria-label="Dismiss notice"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="directory-toolbar">
        <div className="directory-toolbar-main">
          <div className="search-input-wrap">
            <Search size={15} className="search-input-icon" />
            <input
              type="text"
              className="input search-input"
              placeholder="Search name, email, or phone..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search receptionists"
            />
            {searchInput && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="filter-presets" role="group" aria-label="Account status filter">
            {[
              { label: 'All Statuses', value: '' },
              { label: 'Active', value: 'true' },
              { label: 'Inactive', value: 'false' },
            ].map((item) => (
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
        rows={receptionists}
        rowKey="id"
        loading={loading}
        emptyIcon={UserCheck}
        emptyTitle="No receptionists found"
        emptyMessage={
          debouncedSearch || statusFilter
            ? 'Try adjusting your search or status filter.'
            : 'Add your first receptionist to grant front-desk portal access.'
        }
        footer={
          <Pagination
            pagination={pagination}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        }
      />

      <Modal
        isOpen={formModalOpen}
        onClose={closeFormModal}
        title={editingItem ? `Edit ${editingItem.fullName || 'Receptionist'}` : 'Add Receptionist'}
        subtitle={
          editingItem
            ? 'Update receptionist details or account status.'
            : 'Creates a receptionist user account for front-desk operations.'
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
              form="receptionist-form"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting
                ? 'Saving...'
                : editingItem
                  ? 'Save Changes'
                  : 'Create Receptionist'}
            </button>
          </>
        }
      >
        <form id="receptionist-form" onSubmit={handleSubmit}>
          {formError && <div className="error-banner">{formError}</div>}

          <div className="form-note-box">
            <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              {editingItem ? (
                <>
                  Receptionist login email: <span className="mono-code">{form.email || '—'}</span>.
                  Leave password blank to keep the existing password.
                </>
              ) : (
                <>
                  The entered email (
                  <span className="mono-code">{form.email.trim() || 'reception@hospital.org'}</span>
                  ) will be created as this receptionist&apos;s login email.
                </>
              )}
            </div>
          </div>

          <FormField
            label="Full Name"
            htmlFor="rec-fullName"
            required
            error={fieldErrors.fullName}
          >
            <input
              id="rec-fullName"
              type="text"
              className="input"
              maxLength={100}
              placeholder="e.g. Sara Khan"
              value={form.fullName}
              onChange={(e) => setForm((prev) => ({ ...prev, fullName: e.target.value }))}
            />
          </FormField>

          <FormField label="Login Email" htmlFor="rec-email" required error={fieldErrors.email}>
            <input
              id="rec-email"
              type="email"
              className="input"
              placeholder="reception@hospital.org"
              value={form.email}
              onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
            />
          </FormField>

          <FormField
            label={editingItem ? 'New Password (optional)' : 'Login Password'}
            htmlFor="rec-password"
            required={!editingItem}
            hint="Minimum 8 characters"
            error={fieldErrors.password}
          >
            <input
              id="rec-password"
              type="password"
              className="input"
              placeholder={editingItem ? 'Leave blank to keep current' : 'At least 8 characters'}
              value={form.password}
              onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
            />
          </FormField>

          <FormField label="Phone" htmlFor="rec-phone" error={fieldErrors.phone}>
            <input
              id="rec-phone"
              type="text"
              className="input"
              maxLength={25}
              placeholder="e.g. +92-300-7654321"
              value={form.phone}
              onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
            />
          </FormField>

          {editingItem && (
            <div className="checkbox-row" style={{ marginBottom: 0 }}>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                />
                <span>Account active</span>
              </label>
            </div>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={handleDeactivate}
        title="Deactivate Receptionist"
        message={
          deactivateTarget
            ? `Deactivate ${deactivateTarget.fullName || deactivateTarget.email} (${deactivateTarget.email})? They will no longer be able to sign in.`
            : ''
        }
        confirmLabel="Deactivate"
        variant="danger"
        loading={deactivating}
      />
    </div>
  );
}

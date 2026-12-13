import { useEffect, useState } from 'react';
import {
  Building2,
  Edit3,
  Info,
  Plus,
  Search,
  Stethoscope,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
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
import { formatCurrency } from '../../utils/format';
import DepartmentsModal from './DepartmentsModal';
import './AdminPages.css';

const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_SCHEDULE_ROWS = 14;

const createDefaultShift = () => ({
  day: 'Mon',
  start: '09:00',
  end: '13:00',
  slotMinutes: 30,
});

const INITIAL_DOCTOR_FORM = {
  firstName: '',
  lastName: '',
  email: '',
  password: '',
  departmentId: '',
  specialization: '',
  licenseNumber: '',
  phone: '',
  fee: '',
  isAvailable: true,
  isActive: true,
  weeklySchedule: [createDefaultShift()],
};

function doctorToForm(doctor) {
  return {
    firstName: doctor.firstName || '',
    lastName: doctor.lastName || '',
    email: doctor.userId?.email || '',
    password: '',
    departmentId: doctor.departmentId?._id || doctor.departmentId || '',
    specialization: doctor.specialization || '',
    licenseNumber: doctor.licenseNumber || '',
    phone: doctor.phone || '',
    fee: doctor.fee !== undefined && doctor.fee !== null ? String(doctor.fee) : '',
    isAvailable: doctor.isAvailable !== false,
    isActive: doctor.isActive !== false,
    weeklySchedule: Array.isArray(doctor.weeklySchedule)
      ? doctor.weeklySchedule.map((slot) => ({
          day: slot.day || 'Mon',
          start: slot.start || '09:00',
          end: slot.end || '13:00',
          slotMinutes: slot.slotMinutes ?? 30,
        }))
      : [],
  };
}

export default function AdminDoctorsPage() {
  const toast = useToast();

  // Table query state
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('');

  // Modal / dialog state
  const [departmentsModalOpen, setDepartmentsModalOpen] = useState(false);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState(null);
  const [form, setForm] = useState(INITIAL_DOCTOR_FORM);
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
    data: departmentsRes,
    refetch: refetchDepartments,
  } = useFetch('/departments');
  const departments = departmentsRes?.data || [];

  const {
    data: doctorsRes,
    loading,
    error,
    refetch: refetchDoctors,
  } = useFetch('/admin/doctors', {
    params: {
      page,
      limit: 10,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(departmentFilter ? { department: departmentFilter } : {}),
      ...(statusFilter ? { isActive: statusFilter } : {}),
      ...(availabilityFilter ? { isAvailable: availabilityFilter } : {}),
    },
  });

  const doctors = doctorsRes?.data || [];
  const pagination = doctorsRes?.pagination;

  const openCreateModal = () => {
    setEditingDoctor(null);
    setForm({
      ...INITIAL_DOCTOR_FORM,
      departmentId: departments[0]?._id || '',
      weeklySchedule: [createDefaultShift()],
    });
    setFieldErrors({});
    setFormError('');
    setFormModalOpen(true);
  };

  const openEditModal = (doctor) => {
    setEditingDoctor(doctor);
    setForm(doctorToForm(doctor));
    setFieldErrors({});
    setFormError('');
    setFormModalOpen(true);
  };

  const closeFormModal = () => {
    if (submitting) return;
    setFormModalOpen(false);
    setEditingDoctor(null);
    setFieldErrors({});
    setFormError('');
  };

  const handleShiftChange = (index, key, value) => {
    setForm((prev) => ({
      ...prev,
      weeklySchedule: prev.weeklySchedule.map((row, idx) =>
        idx === index ? { ...row, [key]: value } : row
      ),
    }));
  };

  const addShiftRow = () => {
    if (form.weeklySchedule.length >= MAX_SCHEDULE_ROWS) return;
    const nextDay = DAYS_OF_WEEK[form.weeklySchedule.length % DAYS_OF_WEEK.length];
    setForm((prev) => ({
      ...prev,
      weeklySchedule: [...prev.weeklySchedule, { ...createDefaultShift(), day: nextDay }],
    }));
  };

  const removeShiftRow = (index) => {
    setForm((prev) => ({
      ...prev,
      weeklySchedule: prev.weeklySchedule.filter((_, idx) => idx !== index),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setFormError('');

    const normalizedSchedule = form.weeklySchedule.map((slot) => ({
      day: slot.day,
      start: slot.start,
      end: slot.end,
      slotMinutes: slot.slotMinutes === '' ? undefined : Number(slot.slotMinutes),
    }));

    const payload = {
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      email: form.email.trim(),
      departmentId: form.departmentId,
      specialization: form.specialization.trim(),
      licenseNumber: form.licenseNumber.trim().toUpperCase(),
      fee: form.fee === '' ? '' : Number(form.fee),
      isAvailable: Boolean(form.isAvailable),
      weeklySchedule: normalizedSchedule,
      ...(form.phone.trim() ? { phone: form.phone.trim() } : editingDoctor ? { phone: '' } : {}),
    };

    if (!editingDoctor || form.password.trim()) {
      payload.password = form.password;
    }
    if (editingDoctor) {
      payload.isActive = Boolean(form.isActive);
    }

    try {
      if (editingDoctor) {
        const response = await client.put(`/admin/doctors/${editingDoctor._id}`, payload);
        const updated = response.data?.data;
        toast.success(
          `Updated Dr. ${updated?.firstName || payload.firstName} ${updated?.lastName || payload.lastName}.`
        );
      } else {
        const response = await client.post('/admin/doctors', payload);
        const created = response.data?.data;
        const loginEmail = created?.userId?.email || payload.email;
        const fullName = `Dr. ${created?.firstName || payload.firstName} ${created?.lastName || payload.lastName}`;
        setCreatedNotice({ name: fullName, email: loginEmail });
        toast.success(`${fullName} created. Login email: ${loginEmail}`);
      }

      setFormModalOpen(false);
      setEditingDoctor(null);
      await refetchDoctors();
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to save doctor.');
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
      await client.delete(`/admin/doctors/${deactivateTarget._id}`);
      toast.success(
        `Deactivated Dr. ${deactivateTarget.firstName} ${deactivateTarget.lastName}.`
      );
      setDeactivateTarget(null);
      await refetchDoctors();
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to deactivate doctor.');
      toast.error(parsed.message);
    } finally {
      setDeactivating(false);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'Doctor',
      render: (row) => (
        <div>
          <div className="table-cell-primary">
            Dr. {row.firstName} {row.lastName}
          </div>
          <div className="table-cell-secondary">{row.specialization}</div>
        </div>
      ),
    },
    {
      key: 'department',
      header: 'Department',
      render: (row) => (
        <div>
          <div className="table-cell-primary">{row.departmentId?.name || '—'}</div>
          <div className="table-cell-secondary">
            {row.departmentId?.code || ''}
            {row.departmentId?.floor ? ` · ${row.departmentId.floor}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Login Email & Phone',
      render: (row) => (
        <div>
          <div style={{ fontSize: 13 }}>{row.userId?.email || '—'}</div>
          <div className="table-cell-secondary">{row.phone || 'No phone'}</div>
        </div>
      ),
    },
    {
      key: 'licenseNumber',
      header: 'License',
      render: (row) => <span className="mono-code">{row.licenseNumber}</span>,
    },
    {
      key: 'fee',
      header: 'Fee',
      align: 'right',
      render: (row) => <span className="tabular-nums">{formatCurrency(row.fee)}</span>,
    },
    {
      key: 'schedule',
      header: 'Weekly Schedule',
      render: (row) => {
        const shifts = row.weeklySchedule || [];
        if (shifts.length === 0) {
          return <span className="table-cell-secondary">No shifts</span>;
        }
        return (
          <div className="schedule-chips">
            {shifts.slice(0, 3).map((slot, idx) => (
              <span key={`${slot.day}-${slot.start}-${idx}`} className="schedule-chip">
                {slot.day} {slot.start}–{slot.end}
              </span>
            ))}
            {shifts.length > 3 && (
              <span className="schedule-chip">+{shifts.length - 3} more</span>
            )}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
          <StatusBadge status={row.isActive !== false ? 'active' : 'inactive'} />
          {row.isActive !== false && (
            <span className="table-cell-secondary">
              {row.isAvailable ? 'Available' : 'Unavailable'}
            </span>
          )}
        </div>
      ),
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
        title="Doctors"
        subtitle="Manage doctor profiles, department assignments, login accounts, and weekly schedules."
        actions={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDepartmentsModalOpen(true)}
            >
              <Building2 size={15} />
              <span>Departments ({departments.length})</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={openCreateModal}>
              <Plus size={15} />
              <span>Add Doctor</span>
            </button>
          </>
        }
      />

      {createdNotice && (
        <div className="info-banner" role="status">
          <div className="info-banner-left">
            <Info size={17} style={{ marginTop: 2, flexShrink: 0 }} />
            <div>
              <strong>{createdNotice.name}</strong> has been created. Doctor login email:{' '}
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
              placeholder="Search name, email, specialization, or license..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search doctors"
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

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <select
              className="input directory-select"
              value={departmentFilter}
              onChange={(e) => {
                setDepartmentFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by department"
            >
              <option value="">All Departments</option>
              {departments.map((dept) => (
                <option key={dept._id} value={dept._id}>
                  {dept.name} ({dept.code})
                </option>
              ))}
            </select>

            <select
              className="input directory-select"
              style={{ minWidth: 155 }}
              value={availabilityFilter}
              onChange={(e) => {
                setAvailabilityFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by availability"
            >
              <option value="">All Availability</option>
              <option value="true">Available</option>
              <option value="false">Unavailable</option>
            </select>
          </div>
        </div>

        <div className="directory-filters-row">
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
        rows={doctors}
        loading={loading}
        emptyIcon={Stethoscope}
        emptyTitle="No doctors found"
        emptyMessage={
          debouncedSearch || departmentFilter || statusFilter || availabilityFilter
            ? 'Try adjusting your search or filter selections.'
            : 'Add your first doctor to populate the hospital roster.'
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
        title={
          editingDoctor
            ? `Edit Dr. ${editingDoctor.firstName} ${editingDoctor.lastName}`
            : 'Add Doctor'
        }
        subtitle={
          editingDoctor
            ? 'Update profile, department, login email, or weekly schedule.'
            : 'Creates both the doctor profile and linked login account atomically.'
        }
        size="lg"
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
              form="doctor-form"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting
                ? 'Saving...'
                : editingDoctor
                  ? 'Save Changes'
                  : 'Create Doctor'}
            </button>
          </>
        }
      >
        <form id="doctor-form" onSubmit={handleSubmit}>
          {formError && <div className="error-banner">{formError}</div>}

          <div className="form-note-box">
            <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              {editingDoctor ? (
                <>
                  Doctor login email: <span className="mono-code">{form.email || '—'}</span>.
                  Leave password blank to keep the existing password.
                </>
              ) : (
                <>
                  The entered email (
                  <span className="mono-code">{form.email.trim() || 'doctor@hospital.org'}</span>
                  ) will be created as this doctor&apos;s login email.
                </>
              )}
            </div>
          </div>

          <div className="form-grid-2">
            <FormField label="First Name" htmlFor="doc-firstName" required error={fieldErrors.firstName}>
              <input
                id="doc-firstName"
                type="text"
                className="input"
                maxLength={60}
                value={form.firstName}
                onChange={(e) => setForm((prev) => ({ ...prev, firstName: e.target.value }))}
              />
            </FormField>

            <FormField label="Last Name" htmlFor="doc-lastName" required error={fieldErrors.lastName}>
              <input
                id="doc-lastName"
                type="text"
                className="input"
                maxLength={60}
                value={form.lastName}
                onChange={(e) => setForm((prev) => ({ ...prev, lastName: e.target.value }))}
              />
            </FormField>

            <FormField label="Login Email" htmlFor="doc-email" required error={fieldErrors.email}>
              <input
                id="doc-email"
                type="email"
                className="input"
                placeholder="doctor@hospital.org"
                value={form.email}
                onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
              />
            </FormField>

            <FormField
              label={editingDoctor ? 'New Password (optional)' : 'Login Password'}
              htmlFor="doc-password"
              required={!editingDoctor}
              hint="Minimum 8 characters"
              error={fieldErrors.password}
            >
              <input
                id="doc-password"
                type="password"
                className="input"
                placeholder={editingDoctor ? 'Leave blank to keep current' : 'At least 8 characters'}
                value={form.password}
                onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Department"
              htmlFor="doc-departmentId"
              required
              error={fieldErrors.departmentId}
            >
              <select
                id="doc-departmentId"
                className="input"
                value={form.departmentId}
                onChange={(e) => setForm((prev) => ({ ...prev, departmentId: e.target.value }))}
              >
                <option value="">Select department...</option>
                {departments.map((dept) => (
                  <option key={dept._id} value={dept._id}>
                    {dept.name} ({dept.code})
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label="Specialization"
              htmlFor="doc-specialization"
              required
              error={fieldErrors.specialization}
            >
              <input
                id="doc-specialization"
                type="text"
                className="input"
                maxLength={100}
                placeholder="e.g. Interventional Cardiology"
                value={form.specialization}
                onChange={(e) => setForm((prev) => ({ ...prev, specialization: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Medical License Number"
              htmlFor="doc-licenseNumber"
              required
              hint="3-40 uppercase alphanumeric or hyphens"
              error={fieldErrors.licenseNumber}
            >
              <input
                id="doc-licenseNumber"
                type="text"
                className="input"
                maxLength={40}
                placeholder="e.g. PMC-10428"
                value={form.licenseNumber}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, licenseNumber: e.target.value.toUpperCase() }))
                }
              />
            </FormField>

            <FormField label="Phone" htmlFor="doc-phone" error={fieldErrors.phone}>
              <input
                id="doc-phone"
                type="text"
                className="input"
                maxLength={25}
                placeholder="e.g. +92-300-1234567"
                value={form.phone}
                onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Consultation Fee"
              htmlFor="doc-fee"
              required
              error={fieldErrors.fee}
            >
              <input
                id="doc-fee"
                type="number"
                min="0"
                step="0.01"
                className="input"
                placeholder="e.g. 2500"
                value={form.fee}
                onChange={(e) => setForm((prev) => ({ ...prev, fee: e.target.value }))}
              />
            </FormField>
          </div>

          <div className="checkbox-row">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={form.isAvailable}
                onChange={(e) => setForm((prev) => ({ ...prev, isAvailable: e.target.checked }))}
              />
              <span>Available for appointment booking</span>
            </label>

            {editingDoctor && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                />
                <span>Account active</span>
              </label>
            )}
          </div>

          <div className="form-section-title">
            <span>
              Weekly Schedule ({form.weeklySchedule.length}/{MAX_SCHEDULE_ROWS})
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={addShiftRow}
              disabled={form.weeklySchedule.length >= MAX_SCHEDULE_ROWS}
            >
              <Plus size={13} />
              <span>Add Shift</span>
            </button>
          </div>

          {fieldErrors.weeklySchedule && (
            <div className="form-field-error" style={{ marginBottom: 8 }}>
              {fieldErrors.weeklySchedule}
            </div>
          )}

          {form.weeklySchedule.length === 0 ? (
            <div className="schedule-empty-box">
              No weekly shifts configured. Click &ldquo;Add Shift&rdquo; to define consultation hours.
            </div>
          ) : (
            <div className="schedule-editor-list">
              {form.weeklySchedule.map((slot, index) => {
                const rowErrors = [
                  fieldErrors[`weeklySchedule[${index}].day`],
                  fieldErrors[`weeklySchedule[${index}].start`],
                  fieldErrors[`weeklySchedule[${index}].end`],
                  fieldErrors[`weeklySchedule[${index}].slotMinutes`],
                ].filter(Boolean);

                return (
                  <div key={index} className="schedule-editor-row">
                    <div className="schedule-editor-grid">
                      <div className="schedule-field-mini">
                        <label htmlFor={`shift-day-${index}`}>Day</label>
                        <select
                          id={`shift-day-${index}`}
                          className="input"
                          value={slot.day}
                          onChange={(e) => handleShiftChange(index, 'day', e.target.value)}
                        >
                          {DAYS_OF_WEEK.map((day) => (
                            <option key={day} value={day}>
                              {day}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="schedule-field-mini">
                        <label htmlFor={`shift-start-${index}`}>Start (24h)</label>
                        <input
                          id={`shift-start-${index}`}
                          type="time"
                          className="input"
                          value={slot.start}
                          onChange={(e) => handleShiftChange(index, 'start', e.target.value)}
                        />
                      </div>

                      <div className="schedule-field-mini">
                        <label htmlFor={`shift-end-${index}`}>End (24h)</label>
                        <input
                          id={`shift-end-${index}`}
                          type="time"
                          className="input"
                          value={slot.end}
                          onChange={(e) => handleShiftChange(index, 'end', e.target.value)}
                        />
                      </div>

                      <div className="schedule-field-mini">
                        <label htmlFor={`shift-slot-${index}`}>Slot (min)</label>
                        <input
                          id={`shift-slot-${index}`}
                          type="number"
                          min={5}
                          max={120}
                          className="input"
                          value={slot.slotMinutes}
                          onChange={(e) => handleShiftChange(index, 'slotMinutes', e.target.value)}
                        />
                      </div>

                      <button
                        type="button"
                        className="btn btn-soft-danger btn-sm"
                        style={{ height: 34 }}
                        onClick={() => removeShiftRow(index)}
                        aria-label={`Remove shift ${index + 1}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    {rowErrors.length > 0 && (
                      <div className="schedule-row-errors">
                        {rowErrors.map((msg, errIdx) => (
                          <span key={errIdx} className="form-field-error">
                            {msg}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </form>
      </Modal>

      <DepartmentsModal
        isOpen={departmentsModalOpen}
        onClose={() => setDepartmentsModalOpen(false)}
        onDepartmentCreated={() => {
          refetchDepartments();
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={handleDeactivate}
        title="Deactivate Doctor"
        message={
          deactivateTarget
            ? `Deactivate Dr. ${deactivateTarget.firstName} ${deactivateTarget.lastName} (${deactivateTarget.userId?.email || 'no email'})? This marks the doctor unavailable and disables their login account.`
            : ''
        }
        confirmLabel="Deactivate"
        variant="danger"
        loading={deactivating}
      />
    </div>
  );
}

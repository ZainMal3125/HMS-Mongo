import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Eye,
  Info,
  KeyRound,
  Plus,
  Search,
  UserX,
  Users,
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
  PatientDetailModal,
  StatusBadge,
  useToast,
} from '../../components';
import { calculateAge } from '../../components/PatientDetailModal';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatDate } from '../../utils/format';
import '../admin/AdminPages.css';
import './ReceptionistPages.css';

const GENDERS = ['Male', 'Female', 'Other'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];

const INITIAL_FORM = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  dob: '',
  gender: 'Male',
  bloodGroup: 'Unknown',
  allergiesText: '',
  emergencyName: '',
  emergencyRelationship: '',
  emergencyPhone: '',
  street: '',
  city: '',
  state: '',
  postalCode: '',
  country: 'Pakistan',
  isActive: true,
};

function toDateInputValue(isoDate) {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function patientToForm(patient) {
  return {
    firstName: patient.firstName || '',
    lastName: patient.lastName || '',
    email: patient.userId?.email || '',
    phone: patient.phone || '',
    dob: toDateInputValue(patient.dob),
    gender: patient.gender || 'Male',
    bloodGroup: patient.bloodGroup || 'Unknown',
    allergiesText: Array.isArray(patient.allergies) ? patient.allergies.join(', ') : '',
    emergencyName: patient.emergencyContact?.name || '',
    emergencyRelationship: patient.emergencyContact?.relationship || '',
    emergencyPhone: patient.emergencyContact?.phone || '',
    street: patient.address?.street || '',
    city: patient.address?.city || '',
    state: patient.address?.state || '',
    postalCode: patient.address?.postalCode || '',
    country: patient.address?.country || 'Pakistan',
    isActive: patient.userId?.isActive !== false,
  };
}

function validatePatientForm(form) {
  const errors = {};

  const firstName = form.firstName.trim();
  if (!firstName) {
    errors.firstName = 'First name is required.';
  } else if (firstName.length > 60) {
    errors.firstName = 'First name cannot exceed 60 characters.';
  }

  const lastName = form.lastName.trim();
  if (!lastName) {
    errors.lastName = 'Last name is required.';
  } else if (lastName.length > 60) {
    errors.lastName = 'Last name cannot exceed 60 characters.';
  }

  const email = form.email.trim();
  if (!email) {
    errors.email = 'Email is required.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address.';
  }

  const phone = form.phone.trim();
  if (!phone) {
    errors.phone = 'Phone number is required.';
  } else if (phone.length < 5 || phone.length > 25) {
    errors.phone = 'Phone number must be between 5 and 25 characters.';
  }

  if (!form.dob) {
    errors.dob = 'Date of birth is required.';
  } else {
    const dobDate = new Date(form.dob);
    if (Number.isNaN(dobDate.getTime())) {
      errors.dob = 'Date of birth must be a valid date.';
    } else if (dobDate > new Date()) {
      errors.dob = 'Date of birth cannot be in the future.';
    }
  }

  if (!GENDERS.includes(form.gender)) {
    errors.gender = 'Select a valid gender.';
  }

  if (form.bloodGroup && !BLOOD_GROUPS.includes(form.bloodGroup)) {
    errors.bloodGroup = 'Select a valid blood group.';
  }

  const allergies = form.allergiesText
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (allergies.length > 50) {
    errors.allergies = 'Allergies list cannot exceed 50 entries.';
  } else if (allergies.some((item) => item.length > 80)) {
    errors.allergies = 'Each allergy entry cannot exceed 80 characters.';
  }

  const ecName = form.emergencyName.trim();
  if (!ecName) {
    errors['emergencyContact.name'] = 'Emergency contact name is required.';
  } else if (ecName.length > 100) {
    errors['emergencyContact.name'] = 'Emergency contact name cannot exceed 100 characters.';
  }

  const ecRel = form.emergencyRelationship.trim();
  if (!ecRel) {
    errors['emergencyContact.relationship'] = 'Relationship is required.';
  } else if (ecRel.length > 40) {
    errors['emergencyContact.relationship'] = 'Relationship cannot exceed 40 characters.';
  }

  const ecPhone = form.emergencyPhone.trim();
  if (!ecPhone) {
    errors['emergencyContact.phone'] = 'Emergency contact phone is required.';
  } else if (ecPhone.length < 5 || ecPhone.length > 25) {
    errors['emergencyContact.phone'] = 'Phone must be between 5 and 25 characters.';
  }

  if (form.street.trim().length > 150) {
    errors['address.street'] = 'Street cannot exceed 150 characters.';
  }
  if (form.city.trim().length > 80) {
    errors['address.city'] = 'City cannot exceed 80 characters.';
  }
  if (form.state.trim().length > 80) {
    errors['address.state'] = 'State cannot exceed 80 characters.';
  }
  if (form.postalCode.trim().length > 20) {
    errors['address.postalCode'] = 'Postal code cannot exceed 20 characters.';
  }
  if (form.country.trim().length > 60) {
    errors['address.country'] = 'Country cannot exceed 60 characters.';
  }

  return errors;
}

async function copyText(value) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(value);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

export default function ReceptionistPatientsPage() {
  const toast = useToast();

  // Table & filters state
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState('');
  const [bloodGroupFilter, setBloodGroupFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // One-time returned credentials notice (POST /api/patients)
  const [createdCredentials, setCreatedCredentials] = useState(null);
  const [copiedField, setCopiedField] = useState('');

  // Register / Edit modal state
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Detail modal state (GET /api/patients/:id)
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Deactivate confirm dialog state (DELETE /api/patients/:id)
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivating, setDeactivating] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!copiedField) return undefined;
    const timer = setTimeout(() => setCopiedField(''), 2000);
    return () => clearTimeout(timer);
  }, [copiedField]);

  const {
    data: patientsRes,
    loading,
    error,
    refetch: refetchPatients,
  } = useFetch('/patients', {
    params: {
      page,
      limit: 10,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(genderFilter ? { gender: genderFilter } : {}),
      ...(bloodGroupFilter ? { bloodGroup: bloodGroupFilter } : {}),
      ...(statusFilter ? { isActive: statusFilter } : {}),
    },
  });

  const patients = patientsRes?.data || [];
  const pagination = patientsRes?.pagination;

  const openRegisterModal = () => {
    setEditingPatient(null);
    setForm(INITIAL_FORM);
    setFieldErrors({});
    setFormError('');
    setFormModalOpen(true);
  };

  const openEditModal = (patient) => {
    setEditingPatient(patient);
    setForm(patientToForm(patient));
    setFieldErrors({});
    setFormError('');
    setFormModalOpen(true);
  };

  const closeFormModal = () => {
    if (submitting) return;
    setFormModalOpen(false);
    setEditingPatient(null);
    setFieldErrors({});
    setFormError('');
  };

  const openDetailModal = async (patientRow) => {
    setSelectedPatient(patientRow);
    setDetailError('');
    setDetailLoading(true);
    setDetailModalOpen(true);

    try {
      const response = await client.get(`/patients/${patientRow._id}`);
      if (response.data?.data) {
        setSelectedPatient(response.data.data);
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load patient details.');
      setDetailError(parsed.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetailModal = () => {
    setDetailModalOpen(false);
    setSelectedPatient(null);
    setDetailError('');
  };

  const handleCopy = async (fieldKey, value, label) => {
    try {
      await copyText(value);
      setCopiedField(fieldKey);
      toast.success(`${label} copied to clipboard.`);
    } catch {
      toast.error('Clipboard copy failed. Please copy the value manually.');
    }
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const clientErrors = validatePatientForm(form);
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      setFormError('Please fix the highlighted fields before saving.');
      return;
    }

    setSubmitting(true);
    setFieldErrors({});
    setFormError('');

    const allergies = form.allergiesText
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    const payload = {
      email: form.email.trim(),
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      dob: form.dob,
      gender: form.gender,
      bloodGroup: form.bloodGroup || 'Unknown',
      phone: form.phone.trim(),
      allergies,
      emergencyContact: {
        name: form.emergencyName.trim(),
        relationship: form.emergencyRelationship.trim(),
        phone: form.emergencyPhone.trim(),
      },
      address: {
        street: form.street.trim() || null,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        postalCode: form.postalCode.trim() || null,
        country: form.country.trim() || 'Pakistan',
      },
    };

    if (editingPatient) {
      payload.isActive = Boolean(form.isActive);
    }

    try {
      if (editingPatient) {
        const response = await client.put(`/patients/${editingPatient._id}`, payload);
        const updated = response.data?.data;
        toast.success(
          `Updated ${updated?.firstName || payload.firstName} ${updated?.lastName || payload.lastName}.`
        );
        if (selectedPatient?._id === editingPatient._id && updated) {
          setSelectedPatient(updated);
        }
      } else {
        const response = await client.post('/patients', payload);
        const created = response.data?.data;
        const credentials = response.data?.credentials;
        if (credentials?.email && credentials?.tempPassword) {
          setCreatedCredentials({
            name: `${created?.firstName || payload.firstName} ${created?.lastName || payload.lastName}`,
            mrn: created?.mrn || '',
            email: credentials.email,
            tempPassword: credentials.tempPassword,
          });
        }
        toast.success(
          `Registered ${created?.firstName || payload.firstName} ${created?.lastName || payload.lastName}${created?.mrn ? ` (${created.mrn})` : ''}.`
        );
      }

      setFormModalOpen(false);
      setEditingPatient(null);
      await refetchPatients();
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to save patient.');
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
      const response = await client.delete(`/patients/${deactivateTarget._id}`);
      const updated = response.data?.data;
      toast.success(
        `Deactivated ${deactivateTarget.firstName} ${deactivateTarget.lastName}.`
      );
      if (selectedPatient?._id === deactivateTarget._id && updated) {
        setSelectedPatient(updated);
      }
      setDeactivateTarget(null);
      await refetchPatients();
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to deactivate patient.');
      toast.error(parsed.message);
    } finally {
      setDeactivating(false);
    }
  };

  const hasActiveFilters = Boolean(
    debouncedSearch || genderFilter || bloodGroupFilter || statusFilter
  );

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setGenderFilter('');
    setBloodGroupFilter('');
    setStatusFilter('');
    setPage(1);
  };

  const columns = [
    {
      key: 'mrn',
      header: 'MRN',
      render: (row) => <span className="mono-code tabular-nums">{row.mrn}</span>,
    },
    {
      key: 'name',
      header: 'Patient',
      render: (row) => (
        <div>
          <div className="table-cell-primary">
            {row.firstName} {row.lastName}
          </div>
          <div className="table-cell-secondary">{row.userId?.email || '—'}</div>
        </div>
      ),
    },
    {
      key: 'demographics',
      header: 'Gender & DOB',
      render: (row) => {
        const age = calculateAge(row.dob);
        return (
          <div>
            <div className="table-cell-primary">{row.gender}</div>
            <div className="table-cell-secondary tabular-nums">
              {formatDate(row.dob)}
              {age !== null ? ` (${age} yrs)` : ''}
            </div>
          </div>
        );
      },
    },
    {
      key: 'bloodGroup',
      header: 'Blood Group',
      render: (row) => <span className="mono-code">{row.bloodGroup || 'Unknown'}</span>,
    },
    {
      key: 'phone',
      header: 'Phone',
      render: (row) => <span className="tabular-nums">{row.phone || '—'}</span>,
    },
    {
      key: 'allergies',
      header: 'Allergies',
      render: (row) => {
        const list = Array.isArray(row.allergies) ? row.allergies : [];
        if (list.length === 0) {
          return <span className="table-cell-secondary">None</span>;
        }
        return (
          <div className="schedule-chips">
            {list.slice(0, 2).map((item, idx) => (
              <span key={`${item}-${idx}`} className="schedule-chip">
                {item}
              </span>
            ))}
            {list.length > 2 && <span className="schedule-chip">+{list.length - 2} more</span>}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <StatusBadge status={row.userId?.isActive !== false ? 'active' : 'inactive'} />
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
            onClick={(e) => {
              e.stopPropagation();
              openDetailModal(row);
            }}
          >
            <Eye size={13} />
            <span>View</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={(e) => {
              e.stopPropagation();
              openEditModal(row);
            }}
          >
            <Edit3 size={13} />
            <span>Edit</span>
          </button>
          {row.userId?.isActive !== false && (
            <button
              type="button"
              className="btn btn-soft-danger btn-sm"
              onClick={(e) => {
                e.stopPropagation();
                setDeactivateTarget(row);
              }}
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
        title="Patients"
        subtitle="Register new patients, search by name, MRN, or phone, update demographics, or deactivate accounts."
        actions={
          <button type="button" className="btn btn-primary" onClick={openRegisterModal}>
            <Plus size={15} />
            <span>Register Patient</span>
          </button>
        }
      />

      {createdCredentials && (
        <section className="credentials-notice" role="status" aria-live="polite">
          <div className="credentials-notice-header">
            <div className="credentials-notice-title-wrap">
              <KeyRound size={18} style={{ color: 'var(--color-primary)', marginTop: 2, flexShrink: 0 }} />
              <div>
                <h2 className="credentials-notice-title">
                  Patient login credentials for {createdCredentials.name}
                </h2>
                <p className="credentials-notice-warning">
                  Shown once only — this temporary password will NOT be shown again after you dismiss or leave this page.
                </p>
              </div>
            </div>
            <button
              type="button"
              className="info-banner-dismiss"
              onClick={() => setCreatedCredentials(null)}
              aria-label="Dismiss credentials notice"
            >
              <X size={16} />
            </button>
          </div>

          <div className="credentials-notice-grid">
            <div className="credential-box">
              <div className="credential-box-meta">
                <span className="credential-box-label">Login Email</span>
                <span className="credential-box-value">{createdCredentials.email}</span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleCopy('email', createdCredentials.email, 'Login email')}
              >
                {copiedField === 'email' ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedField === 'email' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="credential-box">
              <div className="credential-box-meta">
                <span className="credential-box-label">Temporary Password</span>
                <span className="credential-box-value">{createdCredentials.tempPassword}</span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  handleCopy('password', createdCredentials.tempPassword, 'Temporary password')
                }
              >
                {copiedField === 'password' ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedField === 'password' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="credentials-notice-footer">
            <div className="credentials-notice-mrn">
              {createdCredentials.mrn ? (
                <>
                  Assigned MRN: <span className="mono-code">{createdCredentials.mrn}</span>
                </>
              ) : (
                'Share these credentials with the patient so they can sign in.'
              )}
            </div>

            <div className="credentials-notice-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  handleCopy(
                    'both',
                    `MRN: ${createdCredentials.mrn || 'N/A'}\nEmail: ${createdCredentials.email}\nTemporary Password: ${createdCredentials.tempPassword}`,
                    'Login credentials'
                  )
                }
              >
                {copiedField === 'both' ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedField === 'both' ? 'Copied all' : 'Copy both'}</span>
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setCreatedCredentials(null)}
              >
                Done, I&apos;ve saved these
              </button>
            </div>
          </div>
        </section>
      )}

      <div className="directory-toolbar">
        <div className="directory-toolbar-main">
          <div className="search-input-wrap">
            <Search size={15} className="search-input-icon" />
            <input
              type="text"
              className="input search-input"
              placeholder="Search patient name, MRN, or phone..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search patients"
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
              style={{ minWidth: 145 }}
              value={genderFilter}
              onChange={(e) => {
                setGenderFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by gender"
            >
              <option value="">All Genders</option>
              {GENDERS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              className="input directory-select"
              style={{ minWidth: 160 }}
              value={bloodGroupFilter}
              onChange={(e) => {
                setBloodGroupFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by blood group"
            >
              <option value="">All Blood Groups</option>
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>
                  {bg}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            )}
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
        rows={patients}
        loading={loading}
        onRowClick={openDetailModal}
        emptyIcon={Users}
        emptyTitle="No patients found"
        emptyMessage={
          hasActiveFilters
            ? 'Try adjusting your search query or filter selections.'
            : 'Register your first patient to create their MRN and portal account.'
        }
        footer={
          <Pagination
            pagination={pagination}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        }
      />

      {/* Register / Edit Patient Modal */}
      <Modal
        isOpen={formModalOpen}
        onClose={closeFormModal}
        title={
          editingPatient
            ? `Edit ${editingPatient.firstName} ${editingPatient.lastName}`
            : 'Register Patient'
        }
        subtitle={
          editingPatient
            ? `MRN: ${editingPatient.mrn} · Update demographics, emergency contact, or address.`
            : 'Creates the patient clinical record, MRN, and portal login account atomically.'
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
              form="patient-form"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting
                ? 'Saving...'
                : editingPatient
                  ? 'Save Changes'
                  : 'Register Patient'}
            </button>
          </>
        }
      >
        <form id="patient-form" onSubmit={handleFormSubmit} noValidate>
          {formError && <div className="error-banner">{formError}</div>}

          {!editingPatient && (
            <div className="form-note-box">
              <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                An MRN and one-time temporary password will be generated automatically and shown once after registration.
              </div>
            </div>
          )}

          <div className="form-section-title">Demographics &amp; Account</div>

          <div className="form-grid-2">
            <FormField
              label="First Name"
              htmlFor="patient-firstName"
              required
              error={fieldErrors.firstName}
            >
              <input
                id="patient-firstName"
                type="text"
                className="input"
                maxLength={60}
                value={form.firstName}
                onChange={(e) => setForm((prev) => ({ ...prev, firstName: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Last Name"
              htmlFor="patient-lastName"
              required
              error={fieldErrors.lastName}
            >
              <input
                id="patient-lastName"
                type="text"
                className="input"
                maxLength={60}
                value={form.lastName}
                onChange={(e) => setForm((prev) => ({ ...prev, lastName: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Login Email"
              htmlFor="patient-email"
              required
              error={fieldErrors.email}
            >
              <input
                id="patient-email"
                type="email"
                className="input"
                placeholder="patient@example.com"
                value={form.email}
                onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Phone"
              htmlFor="patient-phone"
              required
              error={fieldErrors.phone}
            >
              <input
                id="patient-phone"
                type="text"
                className="input"
                maxLength={25}
                placeholder="+92-300-1234567"
                value={form.phone}
                onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Date of Birth"
              htmlFor="patient-dob"
              required
              error={fieldErrors.dob}
            >
              <input
                id="patient-dob"
                type="date"
                className="input"
                max={new Date().toISOString().slice(0, 10)}
                value={form.dob}
                onChange={(e) => setForm((prev) => ({ ...prev, dob: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Gender"
              htmlFor="patient-gender"
              required
              error={fieldErrors.gender}
            >
              <select
                id="patient-gender"
                className="input"
                value={form.gender}
                onChange={(e) => setForm((prev) => ({ ...prev, gender: e.target.value }))}
              >
                {GENDERS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label="Blood Group"
              htmlFor="patient-bloodGroup"
              error={fieldErrors.bloodGroup}
            >
              <select
                id="patient-bloodGroup"
                className="input"
                value={form.bloodGroup}
                onChange={(e) => setForm((prev) => ({ ...prev, bloodGroup: e.target.value }))}
              >
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label="Allergies"
              htmlFor="patient-allergies"
              hint="Comma-separated (e.g. Penicillin, Peanuts)"
              error={fieldErrors.allergies}
            >
              <input
                id="patient-allergies"
                type="text"
                className="input"
                placeholder="None"
                value={form.allergiesText}
                onChange={(e) => setForm((prev) => ({ ...prev, allergiesText: e.target.value }))}
              />
            </FormField>
          </div>

          {editingPatient && (
            <div className="checkbox-row">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                />
                <span>Patient login account active</span>
              </label>
            </div>
          )}

          <div className="form-section-title">Emergency Contact</div>

          <div className="form-grid-2">
            <FormField
              label="Contact Name"
              htmlFor="ec-name"
              required
              error={fieldErrors['emergencyContact.name']}
            >
              <input
                id="ec-name"
                type="text"
                className="input"
                maxLength={100}
                value={form.emergencyName}
                onChange={(e) => setForm((prev) => ({ ...prev, emergencyName: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Relationship"
              htmlFor="ec-relationship"
              required
              error={fieldErrors['emergencyContact.relationship']}
            >
              <input
                id="ec-relationship"
                type="text"
                className="input"
                maxLength={40}
                placeholder="e.g. Spouse, Parent, Sibling"
                value={form.emergencyRelationship}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, emergencyRelationship: e.target.value }))
                }
              />
            </FormField>

            <FormField
              label="Contact Phone"
              htmlFor="ec-phone"
              required
              error={fieldErrors['emergencyContact.phone']}
            >
              <input
                id="ec-phone"
                type="text"
                className="input"
                maxLength={25}
                placeholder="+92-300-7654321"
                value={form.emergencyPhone}
                onChange={(e) => setForm((prev) => ({ ...prev, emergencyPhone: e.target.value }))}
              />
            </FormField>
          </div>

          <div className="form-section-title">Address (Optional)</div>

          <div className="form-grid-2">
            <FormField
              label="Street"
              htmlFor="addr-street"
              error={fieldErrors['address.street']}
            >
              <input
                id="addr-street"
                type="text"
                className="input"
                maxLength={150}
                value={form.street}
                onChange={(e) => setForm((prev) => ({ ...prev, street: e.target.value }))}
              />
            </FormField>

            <FormField label="City" htmlFor="addr-city" error={fieldErrors['address.city']}>
              <input
                id="addr-city"
                type="text"
                className="input"
                maxLength={80}
                value={form.city}
                onChange={(e) => setForm((prev) => ({ ...prev, city: e.target.value }))}
              />
            </FormField>

            <FormField
              label="State / Province"
              htmlFor="addr-state"
              error={fieldErrors['address.state']}
            >
              <input
                id="addr-state"
                type="text"
                className="input"
                maxLength={80}
                value={form.state}
                onChange={(e) => setForm((prev) => ({ ...prev, state: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Postal Code"
              htmlFor="addr-postalCode"
              error={fieldErrors['address.postalCode']}
            >
              <input
                id="addr-postalCode"
                type="text"
                className="input"
                maxLength={20}
                value={form.postalCode}
                onChange={(e) => setForm((prev) => ({ ...prev, postalCode: e.target.value }))}
              />
            </FormField>

            <FormField
              label="Country"
              htmlFor="addr-country"
              error={fieldErrors['address.country']}
            >
              <input
                id="addr-country"
                type="text"
                className="input"
                maxLength={60}
                value={form.country}
                onChange={(e) => setForm((prev) => ({ ...prev, country: e.target.value }))}
              />
            </FormField>
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <PatientDetailModal
        isOpen={detailModalOpen}
        onClose={closeDetailModal}
        patient={selectedPatient}
        loading={detailLoading}
        error={detailError}
        footerActions={
          selectedPatient ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const target = selectedPatient;
                closeDetailModal();
                openEditModal(target);
              }}
            >
              <Edit3 size={14} />
              <span>Edit Patient</span>
            </button>
          ) : null
        }
      />

      {/* Deactivate Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={handleDeactivate}
        title="Deactivate patient account?"
        message={
          deactivateTarget
            ? `Deactivating ${deactivateTarget.firstName} ${deactivateTarget.lastName} (${deactivateTarget.mrn}) disables their portal login while preserving clinical history and invoices.`
            : ''
        }
        confirmLabel="Deactivate"
        variant="danger"
        loading={deactivating}
      />
    </div>
  );
}

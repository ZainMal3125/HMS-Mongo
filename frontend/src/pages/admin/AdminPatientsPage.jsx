import { useEffect, useState } from 'react';
import { Search, Users, X } from 'lucide-react';
import client from '../../api/client';
import {
  DataTable,
  PageHeader,
  Pagination,
  PatientDetailModal,
  StatusBadge,
} from '../../components';
import { calculateAge } from '../../components/PatientDetailModal';
import useFetch from '../../hooks/useFetch';
import { parseApiError } from '../../utils/apiErrors';
import { formatDate } from '../../utils/format';
import './AdminPages.css';

const GENDERS = ['Male', 'Female', 'Other'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];

export default function AdminPatientsPage() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState('');
  const [bloodGroupFilter, setBloodGroupFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Detail modal state (GET /api/patients/:id)
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data: patientsRes, loading, error } = useFetch('/patients', {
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
      render: (row) => (
        <span className="mono-code">{row.bloodGroup || 'Unknown'}</span>
      ),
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
            {list.length > 2 && (
              <span className="schedule-chip">+{list.length - 2} more</span>
            )}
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
  ];

  return (
    <div className="admin-page">
      <PageHeader
        title="Patients"
        subtitle="Read-only patient directory. Click any row to inspect demographics, allergies, emergency contact, and address."
      />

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
            : 'No registered patients are available yet.'
        }
        footer={
          <Pagination
            pagination={pagination}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        }
      />

      <PatientDetailModal
        isOpen={detailModalOpen}
        onClose={closeDetailModal}
        patient={selectedPatient}
        loading={detailLoading}
        error={detailError}
      />
    </div>
  );
}

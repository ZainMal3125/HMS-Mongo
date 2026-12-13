import { useEffect, useState } from 'react';
import { Eye, Search, Stethoscope, X } from 'lucide-react';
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
import { formatCurrency, formatTime } from '../../utils/format';
import '../admin/AdminPages.css';
import './ReceptionistPages.css';

const DAY_ORDER = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

function sortWeeklySchedule(schedule) {
  if (!Array.isArray(schedule)) return [];
  return [...schedule].sort((a, b) => {
    const dayDiff = (DAY_ORDER[a.day] || 99) - (DAY_ORDER[b.day] || 99);
    if (dayDiff !== 0) return dayDiff;
    return String(a.start || '').localeCompare(String(b.start || ''));
  });
}

export default function ReceptionistDoctorsPage() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [specializationInput, setSpecializationInput] = useState('');
  const [debouncedSpecialization, setDebouncedSpecialization] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('');

  // Detail modal state (GET /api/doctors/:id)
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSpecialization(specializationInput.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(timer);
  }, [specializationInput]);

  const { data: departmentsRes } = useFetch('/departments');
  const departments = departmentsRes?.data || [];

  const { data: doctorsRes, loading, error } = useFetch('/doctors', {
    params: {
      page,
      limit: 10,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(departmentFilter ? { departmentId: departmentFilter } : {}),
      ...(debouncedSpecialization ? { specialization: debouncedSpecialization } : {}),
      ...(availabilityFilter ? { isAvailable: availabilityFilter } : {}),
    },
  });

  const doctors = doctorsRes?.data || [];
  const pagination = doctorsRes?.pagination;

  const openDetailModal = async (doctorRow) => {
    setSelectedDoctor(doctorRow);
    setDetailError('');
    setDetailLoading(true);
    setDetailModalOpen(true);

    try {
      const response = await client.get(`/doctors/${doctorRow._id}`);
      if (response.data?.data) {
        setSelectedDoctor(response.data.data);
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load doctor profile.');
      setDetailError(parsed.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetailModal = () => {
    setDetailModalOpen(false);
    setSelectedDoctor(null);
    setDetailError('');
  };

  const hasActiveFilters = Boolean(
    debouncedSearch || departmentFilter || debouncedSpecialization || availabilityFilter
  );

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setDepartmentFilter('');
    setSpecializationInput('');
    setDebouncedSpecialization('');
    setAvailabilityFilter('');
    setPage(1);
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
      key: 'licenseNumber',
      header: 'License',
      render: (row) => <span className="mono-code">{row.licenseNumber}</span>,
    },
    {
      key: 'phone',
      header: 'Phone',
      render: (row) => <span className="tabular-nums">{row.phone || '—'}</span>,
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
        const shifts = sortWeeklySchedule(row.weeklySchedule);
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
      key: 'availability',
      header: 'Availability',
      render: (row) => (
        <StatusBadge
          status={row.isAvailable !== false ? 'active' : 'inactive'}
          label={row.isAvailable !== false ? 'Available' : 'Unavailable'}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Details',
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
            <span>Schedule</span>
          </button>
        </div>
      ),
    },
  ];

  const sortedDetailSchedule = sortWeeklySchedule(selectedDoctor?.weeklySchedule);

  return (
    <div className="admin-page">
      <PageHeader
        title="Doctors Directory"
        subtitle="Read-only doctor roster with departments, consultation fees, and weekly schedules."
      />

      <div className="directory-toolbar">
        <div className="directory-toolbar-main">
          <div className="search-input-wrap">
            <Search size={15} className="search-input-icon" />
            <input
              type="text"
              className="input search-input"
              placeholder="Search name, specialization, or license..."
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

            <input
              type="text"
              className="input directory-select"
              style={{ minWidth: 185 }}
              placeholder="Specialization filter..."
              value={specializationInput}
              onChange={(e) => setSpecializationInput(e.target.value)}
              aria-label="Filter by specialization"
            />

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
      </div>

      {error && <div className="error-banner">{error}</div>}

      <DataTable
        columns={columns}
        rows={doctors}
        loading={loading}
        onRowClick={openDetailModal}
        emptyIcon={Stethoscope}
        emptyTitle="No doctors found"
        emptyMessage={
          hasActiveFilters
            ? 'Try adjusting your search or filter selections.'
            : 'No active doctors are available in the directory.'
        }
        footer={
          <Pagination
            pagination={pagination}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        }
      />

      <Modal
        isOpen={detailModalOpen}
        onClose={closeDetailModal}
        title={
          selectedDoctor
            ? `Dr. ${selectedDoctor.firstName} ${selectedDoctor.lastName}`
            : 'Doctor Profile'
        }
        subtitle={
          selectedDoctor?.specialization
            ? `${selectedDoctor.specialization}${
                selectedDoctor.departmentId?.name ? ` · ${selectedDoctor.departmentId.name}` : ''
              }`
            : 'Doctor profile & weekly schedule'
        }
        size="md"
        footer={
          <button type="button" className="btn btn-secondary" onClick={closeDetailModal}>
            Close
          </button>
        }
      >
        {detailError && <div className="error-banner">{detailError}</div>}

        {detailLoading && !selectedDoctor ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--color-text-muted)' }}>
            Loading doctor profile...
          </div>
        ) : selectedDoctor ? (
          <div className="detail-sections">
            {detailLoading && (
              <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
                Refreshing latest schedule...
              </div>
            )}

            <section className="detail-section">
              <div className="detail-section-header">
                <h3 className="detail-section-title">Doctor Profile</h3>
                <StatusBadge
                  status={selectedDoctor.isAvailable !== false ? 'active' : 'inactive'}
                  label={selectedDoctor.isAvailable !== false ? 'Available' : 'Unavailable'}
                />
              </div>

              <div className="detail-grid">
                <div className="detail-item">
                  <span className="detail-label">Full Name</span>
                  <span className="detail-value">
                    Dr. {selectedDoctor.firstName} {selectedDoctor.lastName}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Specialization</span>
                  <span className="detail-value">{selectedDoctor.specialization || '—'}</span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Department</span>
                  <span className="detail-value">
                    {selectedDoctor.departmentId?.name || '—'}
                    {selectedDoctor.departmentId?.code
                      ? ` (${selectedDoctor.departmentId.code})`
                      : ''}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Floor / Location</span>
                  <span className="detail-value">
                    {selectedDoctor.departmentId?.floor || '—'}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">License Number</span>
                  <span className="detail-value">
                    <span className="mono-code">{selectedDoctor.licenseNumber || '—'}</span>
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Phone</span>
                  <span className="detail-value tabular-nums">
                    {selectedDoctor.phone || '—'}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Consultation Fee</span>
                  <span className="detail-value tabular-nums">
                    {formatCurrency(selectedDoctor.fee)}
                  </span>
                </div>
              </div>
            </section>

            <section className="detail-section">
              <div className="detail-section-header">
                <h3 className="detail-section-title">
                  Weekly Schedule ({sortedDetailSchedule.length})
                </h3>
              </div>

              {sortedDetailSchedule.length === 0 ? (
                <div className="detail-empty-note">
                  No weekly consultation shifts configured for this doctor.
                </div>
              ) : (
                <div className="doctor-schedule-list">
                  {sortedDetailSchedule.map((slot, idx) => (
                    <div
                      key={`${slot.day}-${slot.start}-${slot.end}-${idx}`}
                      className="doctor-schedule-row"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <span className="doctor-schedule-day">{slot.day}</span>
                        <div>
                          <div className="doctor-schedule-hours">
                            {formatTime(slot.start)} – {formatTime(slot.end)}
                          </div>
                          <div className="table-cell-secondary tabular-nums">
                            {slot.start} – {slot.end} (24h)
                          </div>
                        </div>
                      </div>
                      <span className="doctor-schedule-slot">
                        {slot.slotMinutes ?? 30} min / slot
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

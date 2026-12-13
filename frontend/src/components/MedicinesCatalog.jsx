import { useEffect, useMemo, useState } from 'react';
import { Pill, Search, X } from 'lucide-react';
import {
  DataTable,
  PageHeader,
  Pagination,
  StatusBadge,
} from './index';
import useFetch from '../hooks/useFetch';
import { formatCurrency, formatDate } from '../utils/format';
import '../pages/admin/AdminPages.css';

const TABS = [
  { key: 'all', label: 'All Medicines' },
  { key: 'low-stock', label: 'Low Stock' },
  { key: 'expiring', label: 'Expiring in 30 Days' },
];

export function getMedicineStockBadge(med) {
  if (med.isActive === false) {
    return <StatusBadge status="inactive" />;
  }
  const now = new Date();
  const expiry = med.expiryDate ? new Date(med.expiryDate) : null;
  if (expiry && !Number.isNaN(expiry.getTime()) && expiry <= now) {
    return <StatusBadge status="expired" />;
  }
  if (Number(med.stock) <= Number(med.reorderLevel ?? 10)) {
    return (
      <StatusBadge
        status="low-stock"
        label={Number(med.stock) === 0 ? 'Out of Stock' : 'Low Stock'}
      />
    );
  }
  return <StatusBadge status="in-stock" />;
}

export default function MedicinesCatalog({
  title = 'Medicines',
  subtitle = 'View pharmacy inventory, low-stock alerts, and medicines expiring within 30 days.',
  readOnly = false,
  showAlertTabs = true,
  headerActions = null,
  renderRowActions = null,
  refreshKey = 0,
}) {
  const [activeTab, setActiveTab] = useState('all');
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('true');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const {
    data: allRes,
    loading: allLoading,
    error: allError,
  } = useFetch('/medicines', {
    enabled: activeTab === 'all',
    params: {
      page,
      limit: 10,
      isActive: activeFilter,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
    },
    deps: [refreshKey],
  });

  const {
    data: lowStockRes,
    loading: lowStockLoading,
    error: lowStockError,
  } = useFetch('/medicines/low-stock', {
    enabled: showAlertTabs,
    deps: [refreshKey],
  });

  const {
    data: expiringRes,
    loading: expiringLoading,
    error: expiringError,
  } = useFetch('/medicines/expiring', {
    enabled: showAlertTabs,
    params: { days: 30 },
    deps: [refreshKey],
  });

  const filteredSpecialRows = useMemo(() => {
    const source =
      activeTab === 'low-stock'
        ? lowStockRes?.data || []
        : activeTab === 'expiring'
          ? expiringRes?.data || []
          : [];

    if (!debouncedSearch) return source;
    const needle = debouncedSearch.toLowerCase();
    return source.filter((item) =>
      [item.name, item.genericName, item.category].some(
        (field) => field && String(field).toLowerCase().includes(needle)
      )
    );
  }, [activeTab, lowStockRes, expiringRes, debouncedSearch]);

  const rows =
    activeTab === 'all' ? allRes?.data || [] : filteredSpecialRows;

  const loading =
    activeTab === 'all'
      ? allLoading
      : activeTab === 'low-stock'
        ? lowStockLoading
        : expiringLoading;

  const error =
    activeTab === 'all'
      ? allError
      : activeTab === 'low-stock'
        ? lowStockError
        : expiringError;

  const columns = useMemo(() => {
    const baseColumns = [
      {
        key: 'name',
        header: 'Medicine',
        render: (row) => (
          <div>
            <div className="table-cell-primary">{row.name}</div>
            <div className="table-cell-secondary">
              {row.genericName || 'No generic name'}
              {row.category ? ` · ${row.category}` : ''}
            </div>
          </div>
        ),
      },
      {
        key: 'unit',
        header: 'Unit',
        render: (row) => <span className="schedule-chip">{row.unit || 'tablet'}</span>,
      },
      {
        key: 'stock',
        header: 'Stock / Reorder',
        align: 'right',
        render: (row) => (
          <div className="tabular-nums">
            <div className="table-cell-primary">{row.stock}</div>
            <div className="table-cell-secondary">Min: {row.reorderLevel ?? 10}</div>
          </div>
        ),
      },
      {
        key: 'price',
        header: 'Unit Price',
        align: 'right',
        render: (row) => <span className="tabular-nums">{formatCurrency(row.price)}</span>,
      },
      {
        key: 'expiryDate',
        header: 'Expiry Date',
        render: (row) => {
          const expiry = row.expiryDate ? new Date(row.expiryDate) : null;
          const now = new Date();
          const daysLeft =
            expiry && !Number.isNaN(expiry.getTime())
              ? Math.ceil((expiry.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
              : null;
          return (
            <div className="tabular-nums">
              <div>{formatDate(row.expiryDate)}</div>
              {daysLeft !== null && daysLeft >= 0 && daysLeft <= 30 && (
                <div className="table-cell-secondary" style={{ color: 'var(--status-waiting-text)' }}>
                  {daysLeft === 0 ? 'Expires today' : `${daysLeft}d remaining`}
                </div>
              )}
            </div>
          );
        },
      },
      {
        key: 'status',
        header: 'Status',
        render: (row) => getMedicineStockBadge(row),
      },
    ];

    if (!readOnly && typeof renderRowActions === 'function') {
      baseColumns.push({
        key: 'actions',
        header: 'Actions',
        align: 'right',
        render: renderRowActions,
      });
    }

    return baseColumns;
  }, [readOnly, renderRowActions]);

  const tabCounts = {
    'low-stock': lowStockRes?.count ?? (lowStockRes?.data?.length ?? null),
    expiring: expiringRes?.count ?? (expiringRes?.data?.length ?? null),
  };

  return (
    <>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={!readOnly ? headerActions : null}
      />

      <div className="directory-toolbar">
        <div className="directory-toolbar-main">
          <div className="search-input-wrap">
            <Search size={15} className="search-input-icon" />
            <input
              type="text"
              className="input search-input"
              placeholder="Search medicine name, generic name, or category..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search medicines"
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

          {activeTab === 'all' && (
            <select
              className="input directory-select"
              style={{ minWidth: 165 }}
              value={activeFilter}
              onChange={(e) => {
                setActiveFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by catalog status"
            >
              <option value="true">Active Only</option>
              <option value="false">Inactive Only</option>
              <option value="all">All Catalog</option>
            </select>
          )}
        </div>

        {showAlertTabs && (
          <div className="directory-filters-row">
            <div className="filter-presets" role="tablist" aria-label="Inventory views">
              {TABS.map((tab) => {
                const count = tabCounts[tab.key];
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.key}
                    className={`filter-pill ${activeTab === tab.key ? 'active' : ''}`}
                    onClick={() => {
                      setActiveTab(tab.key);
                      setPage(1);
                    }}
                  >
                    <span>{tab.label}</span>
                    {count !== null && count !== undefined && (
                      <span className="tab-count-pill tabular-nums">{count}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {error && <div className="error-banner">{error}</div>}

      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        emptyIcon={Pill}
        emptyTitle="No medicines found"
        emptyMessage={
          debouncedSearch
            ? 'No medicines match your current search.'
            : activeTab === 'low-stock'
              ? 'All active medicines are currently above their reorder levels.'
              : activeTab === 'expiring'
                ? 'No active medicines are expiring within the next 30 days.'
                : readOnly
                  ? 'No medicines are available in the pharmacy catalog.'
                  : 'Add your first medicine to start tracking pharmacy stock.'
        }
        footer={
          activeTab === 'all' ? (
            <Pagination
              pagination={allRes?.pagination}
              onPageChange={(nextPage) => setPage(nextPage)}
            />
          ) : rows.length > 0 ? (
            <div className="pagination-bar">
              <div className="pagination-info">
                Showing {rows.length} {activeTab === 'low-stock' ? 'low-stock' : 'expiring'}{' '}
                {rows.length === 1 ? 'medicine' : 'medicines'}
              </div>
            </div>
          ) : null
        }
      />
    </>
  );
}

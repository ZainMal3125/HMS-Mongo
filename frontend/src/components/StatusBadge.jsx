import './components.css';

const STATUS_STYLE_MAP = {
  // Appointment statuses (spec colours)
  requested: {
    label: 'Requested',
    bg: 'var(--status-waiting-bg)',
    color: 'var(--status-waiting-text)',
  },
  confirmed: {
    label: 'Confirmed',
    bg: 'var(--status-booked-bg)',
    color: 'var(--status-booked-text)',
  },
  completed: {
    label: 'Completed',
    bg: 'var(--status-done-bg)',
    color: 'var(--status-done-text)',
  },
  cancelled: {
    label: 'Cancelled',
    bg: 'var(--status-danger-bg)',
    color: 'var(--status-danger-text)',
  },

  // Invoice statuses (spec colours)
  unpaid: {
    label: 'Unpaid',
    bg: 'var(--status-danger-bg)',
    color: 'var(--status-danger-text)',
  },
  partial: {
    label: 'Partial',
    bg: 'var(--status-waiting-bg)',
    color: 'var(--status-waiting-text)',
  },
  paid: {
    label: 'Paid',
    bg: 'var(--status-done-bg)',
    color: 'var(--status-done-text)',
  },

  // Medicine & general statuses
  'in-stock': {
    label: 'In Stock',
    bg: 'var(--status-done-bg)',
    color: 'var(--status-done-text)',
  },
  'low-stock': {
    label: 'Low Stock',
    bg: 'var(--status-waiting-bg)',
    color: 'var(--status-waiting-text)',
  },
  expired: {
    label: 'Expired',
    bg: 'var(--status-danger-bg)',
    color: 'var(--status-danger-text)',
  },
  active: {
    label: 'Active',
    bg: 'var(--status-done-bg)',
    color: 'var(--status-done-text)',
  },
  inactive: {
    label: 'Inactive',
    bg: 'var(--status-booked-bg)',
    color: 'var(--status-booked-text)',
  },
};

export default function StatusBadge({ status, label, showDot = true }) {
  const normalized = String(status || '').trim().toLowerCase();
  const config = STATUS_STYLE_MAP[normalized] || {
    label: status || 'Unknown',
    bg: 'var(--status-booked-bg)',
    color: 'var(--status-booked-text)',
  };

  return (
    <span
      className="status-badge"
      style={{
        backgroundColor: config.bg,
        color: config.color,
        borderColor: config.border || 'transparent',
      }}
    >
      {showDot && <span className="status-badge-dot" aria-hidden="true" />}
      <span>{label || config.label}</span>
    </span>
  );
}

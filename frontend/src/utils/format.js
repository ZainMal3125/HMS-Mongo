const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24H_REGEX = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Formats an ISO date string or Date instance into a concise clinical display date.
 * Uses UTC by default so UTC-midnight dates from the API do not shift across timezones.
 */
export function formatDate(value, options = {}) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }

  const {
    month = 'short',
    day = 'numeric',
    year = 'numeric',
    timeZone = 'UTC',
    fallback = '—',
  } = options;

  let dateObj;
  if (value instanceof Date) {
    dateObj = value;
  } else if (typeof value === 'string' && DATE_ONLY_REGEX.test(value.trim())) {
    dateObj = new Date(`${value.trim()}T00:00:00.000Z`);
  } else {
    dateObj = new Date(value);
  }

  if (Number.isNaN(dateObj.getTime())) {
    return fallback;
  }

  return new Intl.DateTimeFormat('en-US', {
    month,
    day,
    year,
    timeZone,
  }).format(dateObj);
}

/**
 * Formats a numeric monetary value using tabular-friendly currency formatting.
 */
export function formatCurrency(amount, currency = 'PKR', options = {}) {
  const num = Number(amount);
  if (amount === null || amount === undefined || amount === '' || Number.isNaN(num)) {
    return `${currency} 0`;
  }

  const { minimumFractionDigits = 0, maximumFractionDigits = 2 } = options;

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits,
      maximumFractionDigits,
    }).format(num);
  } catch {
    return `${currency} ${num.toLocaleString('en-US', {
      minimumFractionDigits,
      maximumFractionDigits,
    })}`;
  }
}

function formatSingleTime(raw) {
  const trimmed = String(raw || '').trim();
  const match = TIME_24H_REGEX.exec(trimmed);
  if (match) {
    const hours24 = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours24 >= 0 && hours24 <= 23 && minutes >= 0 && minutes <= 59) {
      const period = hours24 >= 12 ? 'PM' : 'AM';
      const hours12 = hours24 % 12 || 12;
      return `${hours12}:${String(minutes).padStart(2, '0')} ${period}`;
    }
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(parsed);
  }

  return trimmed || '—';
}

/**
 * Formats 24-hour times ("09:30"), slot ranges ("09:30 - 10:00"), or ISO timestamps.
 */
export function formatTime(value) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '—';
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(value);
  }

  const str = String(value).trim();
  if (!str) return '—';

  if (str.includes(' - ')) {
    const parts = str.split(' - ').map((part) => formatSingleTime(part));
    return parts.join(' – ');
  }

  return formatSingleTime(str);
}

/**
 * Formats plain integer/decimal counts.
 */
export function formatNumber(value) {
  const num = Number(value);
  if (value === null || value === undefined || value === '' || Number.isNaN(num)) {
    return '0';
  }
  return new Intl.NumberFormat('en-US').format(num);
}

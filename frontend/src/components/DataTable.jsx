import { Inbox } from 'lucide-react';
import './components.css';

function getCellValue(row, col) {
  if (typeof col.accessor === 'function') {
    return col.accessor(row);
  }
  const key = col.accessor || col.key;
  if (!key) return undefined;
  return row?.[key];
}

export default function DataTable({
  columns = [],
  rows = [],
  loading = false,
  loadingRows = 5,
  rowKey = '_id',
  onRowClick,
  emptyTitle = 'No records found',
  emptyMessage = 'There are no items matching your current criteria.',
  emptyIcon: EmptyIcon = Inbox,
  emptyState,
  footer,
}) {
  const resolveRowKey = (row, index) => {
    if (typeof rowKey === 'function') return rowKey(row, index);
    return row?.[rowKey] ?? row?.id ?? index;
  };

  return (
    <div className="data-table-card">
      {loading ? (
        <div className="data-table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key || col.header}
                    style={{ textAlign: col.align || 'left', width: col.width }}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: loadingRows }).map((_, rowIdx) => (
                <tr key={rowIdx}>
                  {columns.map((col, colIdx) => (
                    <td key={col.key || colIdx} style={{ textAlign: col.align || 'left' }}>
                      <span
                        className="skeleton-block"
                        style={{ width: colIdx === 0 ? '75%' : '55%', height: 14 }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : rows.length === 0 ? (
        emptyState || (
          <div className="data-table-empty">
            <div className="data-table-empty-icon">
              <EmptyIcon size={18} strokeWidth={1.75} />
            </div>
            <p className="data-table-empty-title">{emptyTitle}</p>
            <p className="data-table-empty-text">{emptyMessage}</p>
          </div>
        )
      ) : (
        <div className="data-table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key || col.header}
                    style={{ textAlign: col.align || 'left', width: col.width }}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIdx) => (
                <tr
                  key={resolveRowKey(row, rowIdx)}
                  className={onRowClick ? 'clickable' : ''}
                  onClick={onRowClick ? () => onRowClick(row, rowIdx) : undefined}
                >
                  {columns.map((col) => {
                    const value = getCellValue(row, col);
                    return (
                      <td
                        key={col.key || col.header}
                        style={{ textAlign: col.align || 'left', width: col.width }}
                      >
                        {col.render ? col.render(row, rowIdx) : (value ?? '—')}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {footer}
    </div>
  );
}

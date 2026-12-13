import { ChevronLeft, ChevronRight } from 'lucide-react';
import './components.css';

function buildPageNumbers(current, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }

  const pages = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(totalPages - 1, current + 1);

  if (start > 2) pages.push('ellipsis-left');
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (end < totalPages - 1) pages.push('ellipsis-right');
  pages.push(totalPages);

  return pages;
}

export default function Pagination({
  pagination,
  page: pageProp,
  limit: limitProp,
  total: totalProp,
  totalPages: totalPagesProp,
  onPageChange,
}) {
  const page = Number(pagination?.page ?? pageProp ?? 1);
  const limit = Number(pagination?.limit ?? limitProp ?? 20);
  const total = Number(pagination?.total ?? totalProp ?? 0);
  const totalPages = Number(
    pagination?.totalPages ?? totalPagesProp ?? (limit > 0 ? Math.ceil(total / limit) : 0)
  );

  if (total === 0 && totalPages <= 1) {
    return null;
  }

  const startItem = total === 0 ? 0 : (page - 1) * limit + 1;
  const endItem = Math.min(total, page * limit);
  const pages = buildPageNumbers(page, Math.max(1, totalPages));

  const goTo = (nextPage) => {
    if (!onPageChange || nextPage < 1 || nextPage > totalPages || nextPage === page) return;
    onPageChange(nextPage);
  };

  return (
    <div className="pagination-bar" role="navigation" aria-label="Pagination">
      <div className="pagination-info">
        Showing {startItem}–{endItem} of {total}
      </div>

      <div className="pagination-controls">
        <button
          type="button"
          className="pagination-btn"
          onClick={() => goTo(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
        >
          <ChevronLeft size={15} />
          <span>Prev</span>
        </button>

        {pages.map((entry) =>
          typeof entry === 'string' ? (
            <span key={entry} className="pagination-ellipsis">
              …
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              className={`pagination-btn ${entry === page ? 'active' : ''}`}
              onClick={() => goTo(entry)}
              aria-current={entry === page ? 'page' : undefined}
            >
              {entry}
            </button>
          )
        )}

        <button
          type="button"
          className="pagination-btn"
          onClick={() => goTo(page + 1)}
          disabled={page >= totalPages || totalPages === 0}
          aria-label="Next page"
        >
          <span>Next</span>
          <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
}

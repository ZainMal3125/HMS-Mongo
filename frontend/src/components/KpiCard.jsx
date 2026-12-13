import './components.css';

export default function KpiCard({
  label,
  value,
  subtext,
  subtextTone = 'default',
  icon: Icon,
  loading = false,
}) {
  const toneClass = subtextTone !== 'default' ? `tone-${subtextTone}` : '';

  return (
    <div className="kpi-card">
      <div className="kpi-card-top">
        <span className="kpi-card-label">{label}</span>
        {Icon && (
          <span className="kpi-card-icon" aria-hidden="true">
            <Icon size={16} strokeWidth={1.75} />
          </span>
        )}
      </div>

      {loading ? (
        <>
          <span className="skeleton-block" style={{ width: '58%', height: 30 }} />
          <span className="skeleton-block" style={{ width: '75%', height: 14 }} />
        </>
      ) : (
        <>
          <div className="kpi-card-value">{value ?? '0'}</div>
          {subtext && <div className={`kpi-card-subtext ${toneClass}`}>{subtext}</div>}
        </>
      )}
    </div>
  );
}

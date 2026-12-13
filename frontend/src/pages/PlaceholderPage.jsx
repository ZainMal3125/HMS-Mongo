import { useAuth } from '../context/AuthContext';

export default function PlaceholderPage({ title, description, endpoints = [] }) {
  const { role } = useAuth();

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="page-subtitle">{description}</p>
        </div>
        <span className="badge badge-mint">{role}</span>
      </div>

      <div className="card">
        <p style={{ marginTop: 0, color: 'var(--color-text-secondary)' }}>
          Placeholder view for <strong>{title}</strong>. Full screen implementation will connect to the
          existing backend API in the next phase steps.
        </p>
        {endpoints.length > 0 && (
          <div style={{ marginTop: 'var(--space-3)', fontSize: 12, color: 'var(--color-text-muted)' }}>
            Planned endpoints: {endpoints.join(' · ')}
          </div>
        )}
      </div>
    </div>
  );
}

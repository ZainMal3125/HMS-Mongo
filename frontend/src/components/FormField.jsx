import './components.css';

export default function FormField({
  label,
  htmlFor,
  error,
  hint,
  required = false,
  children,
  className = '',
}) {
  return (
    <div className={`form-field ${className}`.trim()}>
      {label && (
        <label className="form-label" htmlFor={htmlFor}>
          {label}
          {required && <span className="form-required" aria-hidden="true">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <span className="form-field-error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="form-field-hint">{hint}</span>
      ) : null}
    </div>
  );
}

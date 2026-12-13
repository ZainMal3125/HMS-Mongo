import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Loader2, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getRoleHomePath } from '../utils/roles';
import './LoginPage.css';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getLoginErrorMessage(err) {
  if (!err?.response) {
    return 'Unable to reach the server. Check your connection and try again.';
  }

  const { status, data } = err.response;
  if (data?.details?.length) {
    return data.details[0].message;
  }
  if (data?.message) {
    return data.message;
  }
  if (status >= 500) {
    return 'Server error. Please try again in a moment.';
  }
  return 'Sign-in failed. Check your credentials.';
}

export default function LoginPage() {
  const { isAuthenticated, role, loading, login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ email: '', password: '' });
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (loading) {
    return (
      <div className="login-page">
        <div className="card" style={{ minWidth: 240, textAlign: 'center' }}>
          Restoring session...
        </div>
      </div>
    );
  }

  if (isAuthenticated && role) {
    return <Navigate to={getRoleHomePath(role)} replace />;
  }

  const validate = () => {
    const trimmedEmail = email.trim();
    const nextErrors = { email: '', password: '' };

    if (!trimmedEmail) {
      nextErrors.email = 'Email is required.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (!password) {
      nextErrors.password = 'Password is required.';
    }

    setFieldErrors(nextErrors);
    return !nextErrors.email && !nextErrors.password;
  };

  const handleEmailChange = (e) => {
    setEmail(e.target.value);
    if (fieldErrors.email) {
      setFieldErrors((prev) => ({ ...prev, email: '' }));
    }
    if (apiError) setApiError('');
  };

  const handlePasswordChange = (e) => {
    setPassword(e.target.value);
    if (fieldErrors.password) {
      setFieldErrors((prev) => ({ ...prev, password: '' }));
    }
    if (apiError) setApiError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setApiError('');

    if (!validate()) {
      return;
    }

    setSubmitting(true);
    try {
      const loggedInUser = await login(email.trim(), password);
      navigate(getRoleHomePath(loggedInUser.role), { replace: true });
    } catch (err) {
      setApiError(getLoginErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card-shell">
        <div className="login-brand-panel">
          <div className="login-brand-mark" aria-hidden="true">
            <Plus size={22} strokeWidth={2.5} />
          </div>
          <div>
            <div className="login-brand-title">HMS</div>
            <p className="login-brand-subtitle">Hospital Management System</p>
          </div>
        </div>

        <div className="login-card-body">
          <h1 className="login-heading">Sign in</h1>
          <p className="login-subheading">Use your hospital account credentials to continue.</p>

          {apiError && (
            <div className="login-error-banner" role="alert">
              <AlertCircle size={16} className="login-error-icon" aria-hidden="true" />
              <span>{apiError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="form-field">
              <label className="form-label" htmlFor="login-email">
                Email
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                className={`input ${fieldErrors.email ? 'input-invalid' : ''}`}
                value={email}
                onChange={handleEmailChange}
                placeholder="name@hms.local"
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
              />
              {fieldErrors.email && (
                <span id="login-email-error" className="login-field-error" role="alert">
                  {fieldErrors.email}
                </span>
              )}
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="login-password">
                Password
              </label>
              <div className="login-password-wrap">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className={`input login-password-input ${fieldErrors.password ? 'input-invalid' : ''}`}
                  value={password}
                  onChange={handlePasswordChange}
                  placeholder="Enter your password"
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                />
                <button
                  type="button"
                  className="login-password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  disabled={submitting}
                >
                  {showPassword ? <EyeOff size={17} strokeWidth={1.75} /> : <Eye size={17} strokeWidth={1.75} />}
                </button>
              </div>
              {fieldErrors.password && (
                <span id="login-password-error" className="login-field-error" role="alert">
                  {fieldErrors.password}
                </span>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary login-submit-btn"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 size={16} className="login-spin" aria-hidden="true" />
                  <span>Signing in...</span>
                </>
              ) : (
                <span>Sign in</span>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

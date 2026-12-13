import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import './components.css';

const ToastContext = createContext(null);

const TOAST_ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());
  const counterRef = useRef(0);

  const dismiss = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    ({ type = 'info', title, message, duration = 4000 }) => {
      const id = `toast-${Date.now()}-${++counterRef.current}`;
      setToasts((prev) => [...prev, { id, type, title, message }]);

      if (duration > 0) {
        const timer = setTimeout(() => {
          dismiss(id);
        }, duration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismiss]
  );

  const helpers = useMemo(
    () => ({
      notify,
      dismiss,
      success: (message, title) => notify({ type: 'success', title, message }),
      error: (message, title) => notify({ type: 'error', title, message, duration: 5500 }),
      warning: (message, title) => notify({ type: 'warning', title, message }),
      info: (message, title) => notify({ type: 'info', title, message }),
    }),
    [notify, dismiss]
  );

  return (
    <ToastContext.Provider value={helpers}>
      {children}
      <div className="toast-viewport" aria-live="polite" aria-atomic="true">
        {toasts.map((item) => {
          const Icon = TOAST_ICONS[item.type] || Info;
          return (
            <div key={item.id} className={`toast-item toast-${item.type}`} role="status">
              <Icon size={18} className="toast-icon" aria-hidden="true" />
              <div className="toast-content">
                {item.title && <div className="toast-title">{item.title}</div>}
                {item.message && <div className="toast-message">{item.message}</div>}
              </div>
              <button
                type="button"
                className="toast-close"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
              >
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}

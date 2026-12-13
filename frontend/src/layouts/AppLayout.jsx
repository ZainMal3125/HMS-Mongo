import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Calendar,
  CalendarPlus,
  ClipboardList,
  FileText,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Pill,
  Receipt,
  Stethoscope,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getDisplayName, getInitials } from '../utils/roles';

const NAV_ITEMS_BY_ROLE = {
  admin: [
    { label: 'Dashboard', to: '/admin/dashboard', icon: LayoutDashboard },
    { label: 'Analytics', to: '/admin/analytics', icon: BarChart3 },
    { label: 'Doctors', to: '/admin/doctors', icon: Stethoscope },
    { label: 'Receptionists', to: '/admin/receptionists', icon: UserCheck },
    { label: 'Patients', to: '/admin/patients', icon: Users },
    { label: 'Appointments', to: '/admin/appointments', icon: Calendar },
    { label: 'Invoices', to: '/admin/invoices', icon: Receipt },
    { label: 'Medicines', to: '/admin/medicines', icon: Pill },
  ],
  receptionist: [
    { label: 'Patients', to: '/receptionist/patients', icon: Users },
    { label: 'Appointments', to: '/receptionist/appointments', icon: Calendar },
    { label: 'Invoices', to: '/receptionist/invoices', icon: Receipt },
    { label: 'Doctors', to: '/receptionist/doctors', icon: Stethoscope },
    { label: 'Medicines', to: '/receptionist/medicines', icon: Pill },
  ],
  doctor: [
    { label: 'My Profile', to: '/doctor/profile', icon: Stethoscope },
    { label: 'My Appointments', to: '/doctor/appointments', icon: Calendar },
    { label: 'Medical Records', to: '/doctor/records', icon: ClipboardList },
    { label: 'Medicines', to: '/medicines', icon: Pill },
  ],
  patient: [
    { label: 'Home', to: '/patient/home', icon: Home },
    { label: 'My Appointments', to: '/patient/appointments', icon: Calendar },
    { label: 'Book Appointment', to: '/patient/book', icon: CalendarPlus },
    { label: 'My Invoices', to: '/patient/invoices', icon: Receipt },
    { label: 'My Records', to: '/patient/records', icon: FileText },
  ],
};

export default function AppLayout() {
  const { user, role, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = NAV_ITEMS_BY_ROLE[role] || [];
  const activeItem = navItems.find((item) => location.pathname.startsWith(item.to));
  const displayName = getDisplayName(user);
  const initials = getInitials(displayName);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-shell">
      <div
        className={`sidebar-backdrop ${mobileOpen ? 'open' : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="sidebar-brand-mark">+</div>
          <div>
            <div className="sidebar-brand-title">HMS Portal</div>
            <div className="sidebar-brand-subtitle">Hospital Management</div>
          </div>
          {mobileOpen && (
            <button
              type="button"
              className="topbar-menu-btn"
              style={{ marginLeft: 'auto', color: '#D7ECE7', borderColor: 'rgba(215,236,231,0.25)' }}
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                onClick={() => setMobileOpen(false)}
              >
                <Icon size={17} strokeWidth={1.75} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">Role: {role}</div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="topbar-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={18} />
            </button>
            <span className="topbar-title">{activeItem?.label || 'Hospital Management System'}</span>
          </div>

          <div className="topbar-right">
            <div className="user-chip">
              <div className="user-avatar">{initials}</div>
              <div className="user-meta">
                <span className="user-name">{displayName}</span>
                <span className="user-role">{role}</span>
              </div>
            </div>

            <button type="button" className="btn btn-secondary" onClick={handleLogout}>
              <LogOut size={15} />
              <span>Logout</span>
            </button>
          </div>
        </header>

        <main className="app-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export const ROLE_HOME_PATHS = {
  admin: '/admin/dashboard',
  receptionist: '/receptionist/appointments',
  doctor: '/doctor/profile',
  patient: '/patient/home',
};

export const getRoleHomePath = (role) => ROLE_HOME_PATHS[role] || '/login';

export const getDisplayName = (user) => {
  if (!user) return 'User';
  const profileName =
    user.profile?.firstName && user.profile?.lastName
      ? `${user.profile.firstName} ${user.profile.lastName}`
      : null;
  return user.fullName || profileName || user.email || 'User';
};

export const getInitials = (name) => {
  const parts = String(name || 'U')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

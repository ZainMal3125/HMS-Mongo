import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import { ToastProvider } from './components/Toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import AppLayout from './layouts/AppLayout';
import AdminAnalyticsPage from './pages/admin/AdminAnalyticsPage';
import AdminAppointmentsPage from './pages/admin/AdminAppointmentsPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import AdminDoctorsPage from './pages/admin/AdminDoctorsPage';
import AdminInvoicesPage from './pages/admin/AdminInvoicesPage';
import AdminMedicinesPage from './pages/admin/AdminMedicinesPage';
import AdminPatientsPage from './pages/admin/AdminPatientsPage';
import AdminReceptionistsPage from './pages/admin/AdminReceptionistsPage';
import ReceptionistAppointmentsPage from './pages/receptionist/ReceptionistAppointmentsPage';
import ReceptionistDoctorsPage from './pages/receptionist/ReceptionistDoctorsPage';
import ReceptionistInvoicesPage from './pages/receptionist/ReceptionistInvoicesPage';
import ReceptionistMedicinesPage from './pages/receptionist/ReceptionistMedicinesPage';
import ReceptionistPatientsPage from './pages/receptionist/ReceptionistPatientsPage';
import DoctorAppointmentsPage from './pages/doctor/DoctorAppointmentsPage';
import DoctorEditRecordPage from './pages/doctor/DoctorEditRecordPage';
import DoctorMedicinesPage from './pages/doctor/DoctorMedicinesPage';
import DoctorNewRecordPage from './pages/doctor/DoctorNewRecordPage';
import DoctorProfilePage from './pages/doctor/DoctorProfilePage';
import DoctorRecordsPage from './pages/doctor/DoctorRecordsPage';
import PatientAppointmentsPage from './pages/patient/PatientAppointmentsPage';
import PatientBookPage from './pages/patient/PatientBookPage';
import PatientHomePage from './pages/patient/PatientHomePage';
import PatientInvoicesPage from './pages/patient/PatientInvoicesPage';
import PatientRecordsPage from './pages/patient/PatientRecordsPage';
import LoginPage from './pages/LoginPage';
import { getRoleHomePath } from './utils/roles';

function RoleHomeRedirect() {
  const { user, loading, isAuthenticated } = useAuth();

  if (loading) {
    return (
      <div className="screen-center">
        <div className="card">Loading...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={getRoleHomePath(user.role)} replace />;
}

function SharedMedicinesRoute() {
  const { role } = useAuth();
  return role === 'doctor' ? <DoctorMedicinesPage /> : <ReceptionistMedicinesPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<RoleHomeRedirect />} />

            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                {/* Admin */}
                <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
                  <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
                  <Route path="/admin/analytics" element={<AdminAnalyticsPage />} />
                  <Route path="/admin/doctors" element={<AdminDoctorsPage />} />
                  <Route path="/admin/receptionists" element={<AdminReceptionistsPage />} />
                  <Route path="/admin/patients" element={<AdminPatientsPage />} />
                  <Route path="/admin/appointments" element={<AdminAppointmentsPage />} />
                  <Route path="/admin/invoices" element={<AdminInvoicesPage />} />
                  <Route path="/admin/medicines" element={<AdminMedicinesPage />} />
                </Route>

              {/* Receptionist */}
              <Route element={<ProtectedRoute allowedRoles={['receptionist']} />}>
                <Route path="/receptionist/patients" element={<ReceptionistPatientsPage />} />
                <Route path="/receptionist/appointments" element={<ReceptionistAppointmentsPage />} />
                <Route path="/receptionist/invoices" element={<ReceptionistInvoicesPage />} />
                <Route path="/receptionist/doctors" element={<ReceptionistDoctorsPage />} />
                <Route path="/receptionist/medicines" element={<ReceptionistMedicinesPage />} />
                <Route path="/patients" element={<Navigate to="/receptionist/patients" replace />} />
                <Route path="/doctors" element={<Navigate to="/receptionist/doctors" replace />} />
                <Route path="/appointments" element={<Navigate to="/receptionist/appointments" replace />} />
                <Route path="/invoices" element={<Navigate to="/receptionist/invoices" replace />} />
              </Route>

              {/* Receptionist + Doctor */}
              <Route element={<ProtectedRoute allowedRoles={['receptionist', 'doctor']} />}>
                <Route path="/medicines" element={<SharedMedicinesRoute />} />
              </Route>

              {/* Doctor */}
              <Route element={<ProtectedRoute allowedRoles={['doctor']} />}>
                <Route path="/doctor/profile" element={<DoctorProfilePage />} />
                <Route path="/doctor/appointments" element={<DoctorAppointmentsPage />} />
                <Route path="/doctor/records" element={<DoctorRecordsPage />} />
                <Route path="/doctor/records/new" element={<DoctorNewRecordPage />} />
                <Route path="/doctor/records/:id/edit" element={<DoctorEditRecordPage />} />
                <Route path="/doctor/medicines" element={<Navigate to="/medicines" replace />} />
              </Route>

              {/* Patient */}
              <Route element={<ProtectedRoute allowedRoles={['patient']} />}>
                <Route path="/patient/home" element={<PatientHomePage />} />
                <Route path="/patient/appointments" element={<PatientAppointmentsPage />} />
                <Route path="/patient/book" element={<PatientBookPage />} />
                <Route path="/patient/invoices" element={<PatientInvoicesPage />} />
                <Route path="/patient/records" element={<PatientRecordsPage />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const mongoose = require('mongoose');

const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const patientRoutes = require('./routes/patientRoutes');
const appointmentRoutes = require('./routes/appointmentRoutes');
const doctorRoutes = require('./routes/doctorRoutes');
const departmentRoutes = require('./routes/departmentRoutes');
const medicalRecordRoutes = require('./routes/medicalRecordRoutes');
const invoiceRoutes = require('./routes/invoiceRoutes');
const medicineRoutes = require('./routes/medicineRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const AppError = require('./utils/AppError');

const app = express();

// Build allowed CORS origins from FRONTEND_URL (comma-separated) + local Vite dev server
const allowedOrigins = new Set([
  'http://localhost:5173',
  ...(process.env.FRONTEND_URL || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
]);

// Security headers & CORS (Bearer JWT in Authorization header; credentials stay off)
app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }

      const normalizedOrigin = origin.replace(/\/+$/, '');
      if (allowedOrigins.has(normalizedOrigin)) {
        return callback(null, true);
      }

      return callback(new AppError(`CORS policy: origin '${origin}' is not allowed.`, 403));
    },
    credentials: false,
  })
);

// Parse JSON request bodies with a safe size limit
app.use(express.json({ limit: '10kb' }));

// Request logging in non-test environments
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

// Health check endpoint (reports server + MongoDB Atlas connectivity)
app.get('/api/health', (req, res) => {
  const readyStates = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };

  const dbState = readyStates[mongoose.connection.readyState] || 'unknown';

  res.status(200).json({
    success: true,
    status: 'ok',
    database: dbState,
    timestamp: new Date().toISOString(),
  });
});

// Core authentication routes (Phase 1/2)
app.use('/api/auth', authRoutes);

// Admin management routes (Phase 3.1)
app.use('/api/admin', adminRoutes);

// Patient management routes (Phase 3.2)
app.use('/api/patients', patientRoutes);

// Appointment scheduling & lifecycle routes (Phase 3.3)
app.use('/api/appointments', appointmentRoutes);

// Doctor directory & schedule routes + department lookup (Phase 3.4)
app.use('/api/doctors', doctorRoutes);
app.use('/api/departments', departmentRoutes);

// Medical records & prescriptions routes (Phase 4.1)
app.use('/api/records', medicalRecordRoutes);

// Billing & invoice routes (Phase 4.2)
app.use('/api/invoices', invoiceRoutes);

// Pharmacy & medicine inventory routes (Phase 4.3)
app.use('/api/medicines', medicineRoutes);

// Admin analytics aggregation routes (Phase 5.1)
app.use('/api/analytics', analyticsRoutes);

// 404 + global error handling
app.use(notFound);
app.use(errorHandler);

module.exports = app;

const express = require('express');
const { query } = require('express-validator');

const {
  getAdminDashboard,
  getRevenueByDepartment,
  getBusiestDoctors,
  getTopDiagnoses,
  getMonthlyPatientGrowth,
  getAppointmentStatusBreakdown,
} = require('../controllers/analyticsController');
const { authenticate, authorize } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');

const router = express.Router();

// All analytics endpoints are strictly restricted to authenticated admins
router.use(authenticate, authorize('admin'));

const dateRangeValidation = [
  query('from')
    .optional()
    .isISO8601({ strict: true })
    .withMessage('from must be a valid ISO-8601 date (e.g. YYYY-MM-DD)'),
  query('to')
    .optional()
    .isISO8601({ strict: true })
    .withMessage('to must be a valid ISO-8601 date (e.g. YYYY-MM-DD)')
    .custom((toValue, { req }) => {
      if (req.query.from) {
        const fromDate = new Date(req.query.from);
        const toDate = new Date(toValue);
        if (!Number.isNaN(fromDate.getTime()) && !Number.isNaN(toDate.getTime())) {
          const fromUtc = Date.UTC(
            fromDate.getUTCFullYear(),
            fromDate.getUTCMonth(),
            fromDate.getUTCDate()
          );
          const toUtc = Date.UTC(
            toDate.getUTCFullYear(),
            toDate.getUTCMonth(),
            toDate.getUTCDate()
          );
          if (fromUtc > toUtc) {
            throw new Error('"from" date cannot be after "to" date');
          }
        }
      }
      return true;
    }),
];

const limitValidation = [
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be an integer between 1 and 100')
    .toInt(),
];

router.get('/dashboard', getAdminDashboard);

router.get(
  '/revenue-by-department',
  dateRangeValidation,
  handleValidationErrors,
  getRevenueByDepartment
);

router.get(
  '/busiest-doctors',
  [...dateRangeValidation, ...limitValidation],
  handleValidationErrors,
  getBusiestDoctors
);

router.get(
  '/top-diagnoses',
  [...dateRangeValidation, ...limitValidation],
  handleValidationErrors,
  getTopDiagnoses
);

router.get(
  '/monthly-patient-growth',
  dateRangeValidation,
  handleValidationErrors,
  getMonthlyPatientGrowth
);

router.get(
  '/appointment-status-breakdown',
  dateRangeValidation,
  handleValidationErrors,
  getAppointmentStatusBreakdown
);

module.exports = router;

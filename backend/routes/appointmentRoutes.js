const express = require('express');
const { body, param, query } = require('express-validator');

const {
  requestAppointment,
  getAvailableSlots,
  listAppointments,
  getAppointmentById,
  confirmAppointment,
  rescheduleAppointment,
  completeAppointment,
  cancelAppointment,
} = require('../controllers/appointmentController');
const { authenticate, authorize } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');
const { APPOINTMENT_STATUSES } = require('../models/Appointment');

const router = express.Router();

const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

// All appointment routes require a valid JWT
router.use(authenticate);

const idParamValidation = [
  param('id').isMongoId().withMessage('Invalid appointment ID format'),
];

const optionalNotesValidation = [
  body('notes')
    .optional({ values: 'null' })
    .isString()
    .withMessage('notes must be a string')
    .trim()
    .isLength({ max: 1000 })
    .withMessage('notes cannot exceed 1000 characters'),
];

const requestAppointmentValidation = [
  body('doctorId')
    .notEmpty()
    .withMessage('doctorId is required')
    .isMongoId()
    .withMessage('doctorId must be a valid MongoDB ID'),
  body('date')
    .notEmpty()
    .withMessage('date is required')
    .isISO8601()
    .withMessage('date must be a valid ISO-8601 date'),
  body('timeSlot')
    .trim()
    .notEmpty()
    .withMessage('timeSlot is required')
    .matches(TIME_24H_REGEX)
    .withMessage('timeSlot must use HH:mm 24-hour format'),
  body('reason')
    .trim()
    .notEmpty()
    .withMessage('reason is required')
    .isLength({ max: 500 })
    .withMessage('reason cannot exceed 500 characters'),
];

const availableSlotsValidation = [
  query('doctorId')
    .notEmpty()
    .withMessage('doctorId query parameter is required')
    .isMongoId()
    .withMessage('doctorId must be a valid MongoDB ID'),
  query('date')
    .notEmpty()
    .withMessage('date query parameter is required')
    .isISO8601()
    .withMessage('date must be a valid ISO-8601 date'),
];

const listAppointmentsValidation = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('page must be a positive integer')
    .toInt(),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be an integer between 1 and 100')
    .toInt(),
  query('status')
    .optional()
    .isIn(APPOINTMENT_STATUSES)
    .withMessage(`status must be one of: ${APPOINTMENT_STATUSES.join(', ')}`),
  query('doctorId')
    .optional()
    .isMongoId()
    .withMessage('doctorId must be a valid MongoDB ID'),
  query('patientId')
    .optional()
    .isMongoId()
    .withMessage('patientId must be a valid MongoDB ID'),
  query('date')
    .optional()
    .isISO8601()
    .withMessage('date must be a valid ISO-8601 date'),
  query('startDate')
    .optional()
    .isISO8601()
    .withMessage('startDate must be a valid ISO-8601 date'),
  query('endDate')
    .optional()
    .isISO8601()
    .withMessage('endDate must be a valid ISO-8601 date'),
  query('dateFrom')
    .optional()
    .isISO8601()
    .withMessage('dateFrom must be a valid ISO-8601 date'),
  query('dateTo')
    .optional()
    .isISO8601()
    .withMessage('dateTo must be a valid ISO-8601 date'),
];

const confirmAppointmentValidation = [
  ...idParamValidation,
  ...optionalNotesValidation,
];

const rescheduleAppointmentValidation = [
  ...idParamValidation,
  body('date')
    .optional()
    .isISO8601()
    .withMessage('date must be a valid ISO-8601 date'),
  body('timeSlot')
    .optional()
    .trim()
    .matches(TIME_24H_REGEX)
    .withMessage('timeSlot must use HH:mm 24-hour format'),
  body().custom((value) => {
    if (value?.date === undefined && value?.timeSlot === undefined) {
      throw new Error('Provide at least one of date or timeSlot to reschedule');
    }
    return true;
  }),
  ...optionalNotesValidation,
];

const completeAppointmentValidation = [
  ...idParamValidation,
  ...optionalNotesValidation,
];

const cancelAppointmentValidation = [
  ...idParamValidation,
  body('cancelReason')
    .optional({ values: 'null' })
    .isString()
    .withMessage('cancelReason must be a string')
    .trim()
    .isLength({ max: 300 })
    .withMessage('cancelReason cannot exceed 300 characters'),
];

router.post(
  '/',
  authorize('patient'),
  requestAppointmentValidation,
  handleValidationErrors,
  requestAppointment
);

// Must be registered before '/:id' so 'available-slots' is not treated as an ObjectId
router.get(
  '/available-slots',
  authorize('patient', 'receptionist'),
  availableSlotsValidation,
  handleValidationErrors,
  getAvailableSlots
);

router.get(
  '/',
  authorize('admin', 'receptionist', 'doctor', 'patient'),
  listAppointmentsValidation,
  handleValidationErrors,
  listAppointments
);

router.get(
  '/:id',
  authorize('admin', 'receptionist', 'doctor', 'patient'),
  idParamValidation,
  handleValidationErrors,
  getAppointmentById
);

router.patch(
  '/:id/confirm',
  authorize('receptionist'),
  confirmAppointmentValidation,
  handleValidationErrors,
  confirmAppointment
);

router.patch(
  '/:id/reschedule',
  authorize('receptionist'),
  rescheduleAppointmentValidation,
  handleValidationErrors,
  rescheduleAppointment
);

router.patch(
  '/:id/complete',
  authorize('doctor'),
  completeAppointmentValidation,
  handleValidationErrors,
  completeAppointment
);

router.patch(
  '/:id/cancel',
  authorize('receptionist', 'patient', 'doctor'),
  cancelAppointmentValidation,
  handleValidationErrors,
  cancelAppointment
);

module.exports = router;

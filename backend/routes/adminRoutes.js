const express = require('express');
const { body, param, query } = require('express-validator');

const {
  createDoctor,
  listDoctors,
  getDoctorById,
  updateDoctor,
  deactivateDoctor,
  createReceptionist,
  listReceptionists,
  getReceptionistById,
  updateReceptionist,
  deactivateReceptionist,
  listDepartments,
  createDepartment,
} = require('../controllers/adminController');
const { authenticate, authorize } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');
const { DAYS_OF_WEEK } = require('../models/Doctor');

const router = express.Router();

// Every admin route requires a valid JWT and the 'admin' role
router.use(authenticate, authorize('admin'));

const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const LICENSE_REGEX = /^[A-Z0-9-]{3,40}$/;
const DEPT_CODE_REGEX = /^[A-Z0-9_-]{2,15}$/;

const idParamValidation = [
  param('id').isMongoId().withMessage('Invalid resource ID format'),
];

const listPaginationValidation = [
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
  query('isActive')
    .optional()
    .isIn(['true', 'false'])
    .withMessage('isActive must be true or false'),
  query('search')
    .optional()
    .isString()
    .withMessage('search query must be a string')
    .trim()
    .isLength({ max: 100 })
    .withMessage('search query cannot exceed 100 characters'),
];

const scheduleValidation = [
  body('weeklySchedule')
    .optional()
    .isArray({ max: 14 })
    .withMessage('weeklySchedule must be an array with at most 14 shifts'),
  body('weeklySchedule.*.day')
    .isIn(DAYS_OF_WEEK)
    .withMessage(`Shift day must be one of: ${DAYS_OF_WEEK.join(', ')}`),
  body('weeklySchedule.*.start')
    .matches(TIME_24H_REGEX)
    .withMessage('Shift start time must be in HH:mm 24-hour format'),
  body('weeklySchedule.*.end')
    .matches(TIME_24H_REGEX)
    .withMessage('Shift end time must be in HH:mm 24-hour format')
    .custom((end, { req, path }) => {
      const match = path.match(/weeklySchedule\[(\d+)\]\.end/);
      if (!match) return true;
      const idx = Number(match[1]);
      const start = req.body.weeklySchedule?.[idx]?.start;
      if (start && end <= start) {
        throw new Error('Shift end time must be after start time');
      }
      return true;
    }),
  body('weeklySchedule.*.slotMinutes')
    .optional()
    .isInt({ min: 5, max: 120 })
    .withMessage('slotMinutes must be an integer between 5 and 120')
    .toInt(),
];

const createDoctorValidation = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Must be a valid email address')
    .normalizeEmail(),
  body('password')
    .notEmpty()
    .withMessage('Password is required')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long'),
  body('departmentId')
    .notEmpty()
    .withMessage('departmentId is required')
    .isMongoId()
    .withMessage('departmentId must be a valid MongoDB ID'),
  body('firstName')
    .trim()
    .notEmpty()
    .withMessage('First name is required')
    .isLength({ max: 60 })
    .withMessage('First name cannot exceed 60 characters'),
  body('lastName')
    .trim()
    .notEmpty()
    .withMessage('Last name is required')
    .isLength({ max: 60 })
    .withMessage('Last name cannot exceed 60 characters'),
  body('specialization')
    .trim()
    .notEmpty()
    .withMessage('Specialization is required')
    .isLength({ max: 100 })
    .withMessage('Specialization cannot exceed 100 characters'),
  body('licenseNumber')
    .trim()
    .toUpperCase()
    .notEmpty()
    .withMessage('Medical license number is required')
    .matches(LICENSE_REGEX)
    .withMessage('License number must be 3-40 uppercase alphanumeric characters or hyphens'),
  body('phone')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 25 })
    .withMessage('Phone number cannot exceed 25 characters'),
  body('fee')
    .notEmpty()
    .withMessage('Consultation fee is required')
    .isFloat({ min: 0 })
    .withMessage('Consultation fee must be a non-negative number')
    .toFloat(),
  body('isAvailable')
    .optional()
    .isBoolean()
    .withMessage('isAvailable must be a boolean')
    .toBoolean(),
  ...scheduleValidation,
];

const updateDoctorValidation = [
  ...idParamValidation,
  body('email')
    .optional()
    .trim()
    .isEmail()
    .withMessage('Must be a valid email address')
    .normalizeEmail(),
  body('password')
    .optional()
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long'),
  body('departmentId')
    .optional()
    .isMongoId()
    .withMessage('departmentId must be a valid MongoDB ID'),
  body('firstName')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('First name cannot be empty')
    .isLength({ max: 60 })
    .withMessage('First name cannot exceed 60 characters'),
  body('lastName')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Last name cannot be empty')
    .isLength({ max: 60 })
    .withMessage('Last name cannot exceed 60 characters'),
  body('specialization')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Specialization cannot be empty')
    .isLength({ max: 100 })
    .withMessage('Specialization cannot exceed 100 characters'),
  body('licenseNumber')
    .optional()
    .trim()
    .toUpperCase()
    .matches(LICENSE_REGEX)
    .withMessage('License number must be 3-40 uppercase alphanumeric characters or hyphens'),
  body('phone')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 25 })
    .withMessage('Phone number cannot exceed 25 characters'),
  body('fee')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Consultation fee must be a non-negative number')
    .toFloat(),
  body('isAvailable')
    .optional()
    .isBoolean()
    .withMessage('isAvailable must be a boolean')
    .toBoolean(),
  body('isActive')
    .optional()
    .isBoolean()
    .withMessage('isActive must be a boolean')
    .toBoolean(),
  ...scheduleValidation,
];

const listDoctorsValidation = [
  ...listPaginationValidation,
  query('department')
    .optional()
    .isString()
    .withMessage('department filter must be a string')
    .trim()
    .isLength({ max: 80 })
    .withMessage('department filter is too long'),
  query('isAvailable')
    .optional()
    .isIn(['true', 'false'])
    .withMessage('isAvailable must be true or false'),
];

const createReceptionistValidation = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Must be a valid email address')
    .normalizeEmail(),
  body('password')
    .notEmpty()
    .withMessage('Password is required')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long'),
  body('fullName')
    .trim()
    .notEmpty()
    .withMessage('Full name is required')
    .isLength({ max: 100 })
    .withMessage('Full name cannot exceed 100 characters'),
  body('phone')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 25 })
    .withMessage('Phone number cannot exceed 25 characters'),
];

const updateReceptionistValidation = [
  ...idParamValidation,
  body('email')
    .optional()
    .trim()
    .isEmail()
    .withMessage('Must be a valid email address')
    .normalizeEmail(),
  body('password')
    .optional()
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long'),
  body('fullName')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Full name cannot be empty')
    .isLength({ max: 100 })
    .withMessage('Full name cannot exceed 100 characters'),
  body('phone')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 25 })
    .withMessage('Phone number cannot exceed 25 characters'),
  body('isActive')
    .optional()
    .isBoolean()
    .withMessage('isActive must be a boolean')
    .toBoolean(),
];

const createDepartmentValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Department name is required')
    .isLength({ max: 80 })
    .withMessage('Department name cannot exceed 80 characters'),
  body('code')
    .trim()
    .toUpperCase()
    .notEmpty()
    .withMessage('Department code is required')
    .matches(DEPT_CODE_REGEX)
    .withMessage('Department code must be 2-15 uppercase alphanumeric, underscore, or hyphen characters'),
  body('description')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 500 })
    .withMessage('Description cannot exceed 500 characters'),
  body('floor')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 20 })
    .withMessage('Floor label cannot exceed 20 characters'),
  body('isActive')
    .optional()
    .isBoolean()
    .withMessage('isActive must be a boolean')
    .toBoolean(),
];

// Doctors
router.post('/doctors', createDoctorValidation, handleValidationErrors, createDoctor);
router.get('/doctors', listDoctorsValidation, handleValidationErrors, listDoctors);
router.get('/doctors/:id', idParamValidation, handleValidationErrors, getDoctorById);
router.put('/doctors/:id', updateDoctorValidation, handleValidationErrors, updateDoctor);
router.delete('/doctors/:id', idParamValidation, handleValidationErrors, deactivateDoctor);

// Receptionists
router.post('/receptionists', createReceptionistValidation, handleValidationErrors, createReceptionist);
router.get('/receptionists', listPaginationValidation, handleValidationErrors, listReceptionists);
router.get('/receptionists/:id', idParamValidation, handleValidationErrors, getReceptionistById);
router.put('/receptionists/:id', updateReceptionistValidation, handleValidationErrors, updateReceptionist);
router.delete('/receptionists/:id', idParamValidation, handleValidationErrors, deactivateReceptionist);

// Departments
router.get('/departments', listPaginationValidation, handleValidationErrors, listDepartments);
router.post('/departments', createDepartmentValidation, handleValidationErrors, createDepartment);

module.exports = router;

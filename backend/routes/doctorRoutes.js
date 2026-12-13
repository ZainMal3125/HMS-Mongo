const express = require('express');
const { param, query } = require('express-validator');

const {
  listDoctors,
  getMyDoctorProfile,
  getDoctorById,
} = require('../controllers/doctorController');
const { authenticate, authorize } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');

const router = express.Router();

// All doctor directory/profile routes require a valid JWT
router.use(authenticate);

const listDoctorsValidation = [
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
  query('departmentId')
    .optional()
    .isMongoId()
    .withMessage('departmentId must be a valid MongoDB ID'),
  query('specialization')
    .optional()
    .isString()
    .withMessage('specialization filter must be a string')
    .trim()
    .isLength({ max: 100 })
    .withMessage('specialization filter cannot exceed 100 characters'),
  query('search')
    .optional()
    .isString()
    .withMessage('search query must be a string')
    .trim()
    .isLength({ max: 100 })
    .withMessage('search query cannot exceed 100 characters'),
  query('isAvailable')
    .optional()
    .isIn(['true', 'false'])
    .withMessage('isAvailable must be true or false'),
];

const idParamValidation = [
  param('id').isMongoId().withMessage('Invalid doctor ID format'),
];

// Read-only doctor directory & schedule routes (receptionist is read-only; no write routes)
router.get(
  '/',
  authorize('admin', 'receptionist', 'patient'),
  listDoctorsValidation,
  handleValidationErrors,
  listDoctors
);

// Must appear before /:id so 'me' is not treated as an ObjectId
router.get('/me', authorize('doctor'), getMyDoctorProfile);

router.get(
  '/:id',
  authorize('admin', 'receptionist', 'patient'),
  idParamValidation,
  handleValidationErrors,
  getDoctorById
);

module.exports = router;

const express = require('express');
const { body, param, query } = require('express-validator');

const {
  registerPatient,
  listPatients,
  getPatientById,
  updatePatient,
  deactivatePatient,
} = require('../controllers/patientController');
const { authenticate, authorize } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');
const { BLOOD_GROUPS, GENDERS } = require('../models/Patient');

const router = express.Router();

// All patient routes require a valid JWT
router.use(authenticate);

const idParamValidation = [
  param('id').isMongoId().withMessage('Invalid patient ID format'),
];

const listPatientsValidation = [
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
  query('search')
    .optional()
    .isString()
    .withMessage('search query must be a string')
    .trim()
    .isLength({ max: 100 })
    .withMessage('search query cannot exceed 100 characters'),
  query('gender')
    .optional()
    .isIn(GENDERS)
    .withMessage(`gender must be one of: ${GENDERS.join(', ')}`),
  query('bloodGroup')
    .optional()
    .isIn(BLOOD_GROUPS)
    .withMessage(`bloodGroup must be one of: ${BLOOD_GROUPS.join(', ')}`),
  query('isActive')
    .optional()
    .isIn(['true', 'false'])
    .withMessage('isActive must be true or false'),
];

const addressValidation = [
  body('address')
    .optional()
    .isObject()
    .withMessage('address must be an object'),
  body('address.street')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 150 })
    .withMessage('Street cannot exceed 150 characters'),
  body('address.city')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 80 })
    .withMessage('City cannot exceed 80 characters'),
  body('address.state')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 80 })
    .withMessage('State cannot exceed 80 characters'),
  body('address.postalCode')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 20 })
    .withMessage('Postal code cannot exceed 20 characters'),
  body('address.country')
    .optional({ values: 'null' })
    .trim()
    .isLength({ max: 60 })
    .withMessage('Country cannot exceed 60 characters'),
];

const allergiesValidation = [
  body('allergies')
    .optional()
    .isArray({ max: 50 })
    .withMessage('allergies must be an array with at most 50 entries'),
  body('allergies.*')
    .isString()
    .withMessage('Each allergy entry must be a string')
    .trim()
    .notEmpty()
    .withMessage('Allergy entries cannot be empty')
    .isLength({ max: 80 })
    .withMessage('Allergy entry cannot exceed 80 characters'),
];

const registerPatientValidation = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Must be a valid email address')
    .normalizeEmail(),
  body('password')
    .optional()
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long'),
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
  body('dob')
    .notEmpty()
    .withMessage('Date of birth is required')
    .isISO8601()
    .withMessage('Date of birth must be a valid ISO-8601 date')
    .custom((value) => {
      if (new Date(value) > new Date()) {
        throw new Error('Date of birth cannot be in the future');
      }
      return true;
    }),
  body('gender')
    .notEmpty()
    .withMessage('Gender is required')
    .isIn(GENDERS)
    .withMessage(`Gender must be one of: ${GENDERS.join(', ')}`),
  body('bloodGroup')
    .optional()
    .isIn(BLOOD_GROUPS)
    .withMessage(`bloodGroup must be one of: ${BLOOD_GROUPS.join(', ')}`),
  body('phone')
    .trim()
    .notEmpty()
    .withMessage('Phone number is required')
    .isLength({ min: 5, max: 25 })
    .withMessage('Phone number must be between 5 and 25 characters'),
  body('emergencyContact')
    .isObject()
    .withMessage('emergencyContact is required and must be an object'),
  body('emergencyContact.name')
    .trim()
    .notEmpty()
    .withMessage('Emergency contact name is required')
    .isLength({ max: 100 })
    .withMessage('Emergency contact name cannot exceed 100 characters'),
  body('emergencyContact.relationship')
    .trim()
    .notEmpty()
    .withMessage('Emergency contact relationship is required')
    .isLength({ max: 40 })
    .withMessage('Relationship cannot exceed 40 characters'),
  body('emergencyContact.phone')
    .trim()
    .notEmpty()
    .withMessage('Emergency contact phone is required')
    .isLength({ min: 5, max: 25 })
    .withMessage('Emergency contact phone must be between 5 and 25 characters'),
  ...allergiesValidation,
  ...addressValidation,
];

const updatePatientValidation = [
  ...idParamValidation,
  body('email')
    .optional()
    .trim()
    .isEmail()
    .withMessage('Must be a valid email address')
    .normalizeEmail(),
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
  body('dob')
    .optional()
    .isISO8601()
    .withMessage('Date of birth must be a valid ISO-8601 date')
    .custom((value) => {
      if (new Date(value) > new Date()) {
        throw new Error('Date of birth cannot be in the future');
      }
      return true;
    }),
  body('gender')
    .optional()
    .isIn(GENDERS)
    .withMessage(`Gender must be one of: ${GENDERS.join(', ')}`),
  body('bloodGroup')
    .optional()
    .isIn(BLOOD_GROUPS)
    .withMessage(`bloodGroup must be one of: ${BLOOD_GROUPS.join(', ')}`),
  body('phone')
    .optional()
    .trim()
    .isLength({ min: 5, max: 25 })
    .withMessage('Phone number must be between 5 and 25 characters'),
  body('emergencyContact')
    .optional()
    .isObject()
    .withMessage('emergencyContact must be an object'),
  body('emergencyContact.name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Emergency contact name cannot be empty')
    .isLength({ max: 100 })
    .withMessage('Emergency contact name cannot exceed 100 characters'),
  body('emergencyContact.relationship')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Emergency contact relationship cannot be empty')
    .isLength({ max: 40 })
    .withMessage('Relationship cannot exceed 40 characters'),
  body('emergencyContact.phone')
    .optional()
    .trim()
    .isLength({ min: 5, max: 25 })
    .withMessage('Emergency contact phone must be between 5 and 25 characters'),
  body('isActive')
    .optional()
    .isBoolean()
    .withMessage('isActive must be a boolean')
    .toBoolean(),
  ...allergiesValidation,
  ...addressValidation,
];

router.post(
  '/',
  authorize('receptionist'),
  registerPatientValidation,
  handleValidationErrors,
  registerPatient
);

router.get(
  '/',
  authorize('admin', 'receptionist'),
  listPatientsValidation,
  handleValidationErrors,
  listPatients
);

router.get(
  '/:id',
  authorize('admin', 'receptionist', 'doctor', 'patient'),
  idParamValidation,
  handleValidationErrors,
  getPatientById
);

router.put(
  '/:id',
  authorize('receptionist'),
  updatePatientValidation,
  handleValidationErrors,
  updatePatient
);

router.delete(
  '/:id',
  authorize('receptionist'),
  idParamValidation,
  handleValidationErrors,
  deactivatePatient
);

module.exports = router;

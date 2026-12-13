const express = require('express');
const { body, param, query } = require('express-validator');

const {
  createMedicalRecord,
  updateMedicalRecord,
  listMedicalRecords,
  getMedicalRecordById,
  getPatientHistory,
} = require('../controllers/medicalRecordController');
const { authenticate, authorize } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');
const { LAB_PRIORITIES, LAB_STATUSES } = require('../models/MedicalRecord');

const router = express.Router();

const BLOOD_PRESSURE_REGEX = /^\d{2,3}\/\d{2,3}$/;
const DIAGNOSIS_CODE_REGEX = /^[A-Z0-9.-]{1,20}$/i;

// All medical record routes require a valid JWT
router.use(authenticate);

const idParamValidation = [
  param('id').isMongoId().withMessage('Invalid medical record ID format'),
];

const patientIdParamValidation = [
  param('patientId').isMongoId().withMessage('Invalid patient ID format'),
];

const vitalsValidation = [
  body('vitals')
    .optional()
    .isObject()
    .withMessage('vitals must be an object'),
  body('vitals.bloodPressure')
    .optional({ values: 'null' })
    .isString()
    .withMessage('vitals.bloodPressure must be a string')
    .trim()
    .custom((value) => {
      if (value === '') return true;
      if (!BLOOD_PRESSURE_REGEX.test(value)) {
        throw new Error('vitals.bloodPressure must match systolic/diastolic format (e.g. 120/80)');
      }
      return true;
    }),
  body('vitals.heartRate')
    .optional({ values: 'null' })
    .isFloat({ min: 20, max: 300 })
    .withMessage('vitals.heartRate must be between 20 and 300'),
  body('vitals.temperatureC')
    .optional({ values: 'null' })
    .isFloat({ min: 30, max: 45 })
    .withMessage('vitals.temperatureC must be between 30 and 45'),
  body('vitals.weightKg')
    .optional({ values: 'null' })
    .isFloat({ min: 0.5, max: 500 })
    .withMessage('vitals.weightKg must be between 0.5 and 500'),
];

const buildPrescriptionArrayValidation = (fieldName) => [
  body(fieldName)
    .optional()
    .isArray({ max: 30 })
    .withMessage(`${fieldName} must be an array with at most 30 prescriptions`),
  body(`${fieldName}.*`)
    .isObject()
    .withMessage(`Each item in ${fieldName} must be an object`),
  body(`${fieldName}.*.medicineId`)
    .optional({ values: 'null' })
    .isMongoId()
    .withMessage('medicineId must be a valid MongoDB ID'),
  body(`${fieldName}.*.medicineName`)
    .isString()
    .withMessage('medicineName must be a string')
    .trim()
    .notEmpty()
    .withMessage('medicineName is required')
    .isLength({ max: 120 })
    .withMessage('medicineName cannot exceed 120 characters'),
  body(`${fieldName}.*.dosage`)
    .isString()
    .withMessage('dosage must be a string')
    .trim()
    .notEmpty()
    .withMessage('dosage is required')
    .isLength({ max: 60 })
    .withMessage('dosage cannot exceed 60 characters'),
  body(`${fieldName}.*.frequency`)
    .isString()
    .withMessage('frequency must be a string')
    .trim()
    .notEmpty()
    .withMessage('frequency is required')
    .isLength({ max: 60 })
    .withMessage('frequency cannot exceed 60 characters'),
  body(`${fieldName}.*.durationDays`)
    .notEmpty()
    .withMessage('durationDays is required')
    .isInt({ min: 1, max: 365 })
    .withMessage('durationDays must be an integer between 1 and 365'),
  body(`${fieldName}.*.instructions`)
    .optional({ values: 'null' })
    .isString()
    .withMessage('instructions must be a string')
    .trim()
    .isLength({ max: 250 })
    .withMessage('instructions cannot exceed 250 characters'),
];

const buildLabOrderArrayValidation = (fieldName) => [
  body(fieldName)
    .optional()
    .isArray({ max: 25 })
    .withMessage(`${fieldName} must be an array with at most 25 lab orders`),
  body(`${fieldName}.*`)
    .isObject()
    .withMessage(`Each item in ${fieldName} must be an object`),
  body(`${fieldName}.*.testName`)
    .isString()
    .withMessage('testName must be a string')
    .trim()
    .notEmpty()
    .withMessage('testName is required')
    .isLength({ max: 120 })
    .withMessage('testName cannot exceed 120 characters'),
  body(`${fieldName}.*.priority`)
    .optional()
    .isIn(LAB_PRIORITIES)
    .withMessage(`priority must be one of: ${LAB_PRIORITIES.join(', ')}`),
  body(`${fieldName}.*.status`)
    .optional()
    .isIn(LAB_STATUSES)
    .withMessage(`status must be one of: ${LAB_STATUSES.join(', ')}`),
  body(`${fieldName}.*.resultSummary`)
    .optional({ values: 'null' })
    .isString()
    .withMessage('resultSummary must be a string')
    .trim()
    .isLength({ max: 500 })
    .withMessage('resultSummary cannot exceed 500 characters'),
  body(`${fieldName}.*.orderedAt`)
    .optional()
    .isISO8601()
    .withMessage('orderedAt must be a valid ISO-8601 date'),
];

const commonClinicalFieldsValidation = [
  body('chiefComplaint')
    .optional({ values: 'null' })
    .isString()
    .withMessage('chiefComplaint must be a string')
    .trim()
    .isLength({ max: 500 })
    .withMessage('chiefComplaint cannot exceed 500 characters'),
  body('diagnosisCode')
    .optional({ values: 'null' })
    .isString()
    .withMessage('diagnosisCode must be a string')
    .trim()
    .custom((value) => {
      if (value === '') return true;
      if (!DIAGNOSIS_CODE_REGEX.test(value)) {
        throw new Error('diagnosisCode must be 1-20 alphanumeric, dot, or hyphen characters');
      }
      return true;
    }),
  body('visitDate')
    .optional()
    .isISO8601()
    .withMessage('visitDate must be a valid ISO-8601 date'),
  body('followUpDate')
    .optional({ values: 'null' })
    .isISO8601()
    .withMessage('followUpDate must be a valid ISO-8601 date'),
  body('notes')
    .optional({ values: 'null' })
    .isString()
    .withMessage('notes must be a string')
    .trim()
    .isLength({ max: 2000 })
    .withMessage('notes cannot exceed 2000 characters'),
  ...vitalsValidation,
];

const createRecordValidation = [
  body('appointmentId')
    .notEmpty()
    .withMessage('appointmentId is required')
    .isMongoId()
    .withMessage('appointmentId must be a valid MongoDB ID'),
  body('diagnosis')
    .isString()
    .withMessage('diagnosis must be a string')
    .trim()
    .notEmpty()
    .withMessage('diagnosis is required')
    .isLength({ max: 500 })
    .withMessage('diagnosis cannot exceed 500 characters'),
  ...commonClinicalFieldsValidation,
  ...buildPrescriptionArrayValidation('prescriptions'),
  ...buildLabOrderArrayValidation('labOrders'),
];

const UPDATABLE_RECORD_FIELDS = [
  'visitDate',
  'chiefComplaint',
  'diagnosis',
  'diagnosisCode',
  'vitals',
  'prescriptions',
  'addPrescriptions',
  'pushPrescriptions',
  'labOrders',
  'addLabOrders',
  'pushLabOrders',
  'followUpDate',
  'notes',
];

const updateRecordValidation = [
  ...idParamValidation,
  body('diagnosis')
    .optional()
    .isString()
    .withMessage('diagnosis must be a string')
    .trim()
    .notEmpty()
    .withMessage('diagnosis cannot be empty')
    .isLength({ max: 500 })
    .withMessage('diagnosis cannot exceed 500 characters'),
  ...commonClinicalFieldsValidation,
  body('prescriptionsMode')
    .optional()
    .isIn(['replace', 'push'])
    .withMessage('prescriptionsMode must be replace or push'),
  body('labOrdersMode')
    .optional()
    .isIn(['replace', 'push'])
    .withMessage('labOrdersMode must be replace or push'),
  ...buildPrescriptionArrayValidation('prescriptions'),
  ...buildPrescriptionArrayValidation('addPrescriptions'),
  ...buildPrescriptionArrayValidation('pushPrescriptions'),
  ...buildLabOrderArrayValidation('labOrders'),
  ...buildLabOrderArrayValidation('addLabOrders'),
  ...buildLabOrderArrayValidation('pushLabOrders'),
  body().custom((value) => {
    const hasUpdate = UPDATABLE_RECORD_FIELDS.some((field) => value?.[field] !== undefined);
    if (!hasUpdate) {
      throw new Error('Provide at least one field to update');
    }
    return true;
  }),
];

const listRecordsValidation = [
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
  query('patientId')
    .optional()
    .isMongoId()
    .withMessage('patientId must be a valid MongoDB ID'),
  query('doctorId')
    .optional()
    .isMongoId()
    .withMessage('doctorId must be a valid MongoDB ID'),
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

router.post(
  '/',
  authorize('doctor'),
  createRecordValidation,
  handleValidationErrors,
  createMedicalRecord
);

router.get(
  '/',
  authorize('admin', 'doctor', 'patient'),
  listRecordsValidation,
  handleValidationErrors,
  listMedicalRecords
);

// Must be registered before '/:id' so 'patient' path is not captured as an ObjectId
router.get(
  '/patient/:patientId/history',
  authorize('admin', 'doctor', 'patient'),
  patientIdParamValidation,
  handleValidationErrors,
  getPatientHistory
);

router.get(
  '/:id',
  authorize('admin', 'doctor', 'patient'),
  idParamValidation,
  handleValidationErrors,
  getMedicalRecordById
);

router.put(
  '/:id',
  authorize('doctor'),
  updateRecordValidation,
  handleValidationErrors,
  updateMedicalRecord
);

module.exports = router;

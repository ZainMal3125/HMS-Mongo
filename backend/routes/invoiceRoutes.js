const express = require('express');
const { body, param, query } = require('express-validator');

const {
  createInvoice,
  updateInvoice,
  recordPayment,
  listInvoices,
  getInvoiceById,
  dispenseToInvoice,
} = require('../controllers/invoiceController');
const { authenticate, authorize } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');
const {
  LINE_ITEM_TYPES,
  INVOICE_STATUSES,
  PAYMENT_METHODS,
} = require('../models/Invoice');

const router = express.Router();

const VALID_PAYMENT_METHODS = PAYMENT_METHODS.filter(Boolean);

// All invoice routes require a valid JWT
router.use(authenticate);

const idParamValidation = [
  param('id').isMongoId().withMessage('Invalid invoice ID format'),
];

const buildLineItemsValidation = (required) => [
  required
    ? body('lineItems')
        .isArray({ min: 1 })
        .withMessage('lineItems must be a non-empty array')
    : body('lineItems')
        .optional()
        .isArray()
        .withMessage('lineItems must be an array'),
  body('lineItems.*')
    .isObject()
    .withMessage('Each line item must be an object'),
  body('lineItems.*.itemType')
    .optional()
    .isIn(LINE_ITEM_TYPES)
    .withMessage(`itemType must be one of: ${LINE_ITEM_TYPES.join(', ')}`),
  body('lineItems.*.referenceId')
    .optional({ values: 'null' })
    .isMongoId()
    .withMessage('referenceId must be a valid MongoDB ID'),
  body('lineItems.*.description')
    .isString()
    .withMessage('description must be a string')
    .trim()
    .notEmpty()
    .withMessage('description is required')
    .isLength({ max: 200 })
    .withMessage('description cannot exceed 200 characters'),
  body('lineItems.*.quantity')
    .notEmpty()
    .withMessage('quantity is required')
    .isInt({ min: 1 })
    .withMessage('quantity must be a whole integer of at least 1'),
  body('lineItems.*.unitPrice')
    .notEmpty()
    .withMessage('unitPrice is required')
    .isFloat({ min: 0 })
    .withMessage('unitPrice must be a non-negative number'),
];

const createInvoiceValidation = [
  body('appointmentId')
    .notEmpty()
    .withMessage('appointmentId is required')
    .isMongoId()
    .withMessage('appointmentId must be a valid MongoDB ID'),
  body('includeConsultationFee')
    .optional()
    .isBoolean()
    .withMessage('includeConsultationFee must be a boolean'),
  body('addConsultationFee')
    .optional()
    .isBoolean()
    .withMessage('addConsultationFee must be a boolean'),
  ...buildLineItemsValidation(false),
  body().custom((value) => {
    const hasItems = Array.isArray(value?.lineItems) && value.lineItems.length > 0;
    const autoConsultation =
      value?.includeConsultationFee === true || value?.addConsultationFee === true;
    if (!hasItems && !autoConsultation) {
      throw new Error(
        'Provide at least one line item or set includeConsultationFee to true'
      );
    }
    return true;
  }),
];

const updateInvoiceValidation = [
  ...idParamValidation,
  ...buildLineItemsValidation(true),
];

const payInvoiceValidation = [
  ...idParamValidation,
  body('amount')
    .notEmpty()
    .withMessage('amount is required')
    .isFloat({ gt: 0 })
    .withMessage('amount must be a positive number greater than 0'),
  body('paymentMethod')
    .notEmpty()
    .withMessage('paymentMethod is required')
    .isIn(VALID_PAYMENT_METHODS)
    .withMessage(
      `paymentMethod must be one of: ${VALID_PAYMENT_METHODS.join(', ')}`
    ),
];

const dispenseInvoiceValidation = [
  ...idParamValidation,
  body('items')
    .isArray({ min: 1 })
    .withMessage('items must be a non-empty array'),
  body('items.*')
    .isObject()
    .withMessage('Each item must be an object'),
  body('items.*.medicineId')
    .notEmpty()
    .withMessage('medicineId is required')
    .isMongoId()
    .withMessage('medicineId must be a valid MongoDB ID'),
  body('items.*.quantity')
    .notEmpty()
    .withMessage('quantity is required')
    .isInt({ min: 1 })
    .withMessage('quantity must be a whole integer of at least 1')
    .toInt(),
];

const listInvoicesValidation = [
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
    .isIn(INVOICE_STATUSES)
    .withMessage(`status must be one of: ${INVOICE_STATUSES.join(', ')}`),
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

router.post(
  '/',
  authorize('receptionist'),
  createInvoiceValidation,
  handleValidationErrors,
  createInvoice
);

router.get(
  '/',
  authorize('admin', 'receptionist', 'patient'),
  listInvoicesValidation,
  handleValidationErrors,
  listInvoices
);

router.get(
  '/:id',
  authorize('admin', 'receptionist', 'patient'),
  idParamValidation,
  handleValidationErrors,
  getInvoiceById
);

router.put(
  '/:id',
  authorize('receptionist'),
  updateInvoiceValidation,
  handleValidationErrors,
  updateInvoice
);

router.patch(
  '/:id/pay',
  authorize('receptionist'),
  payInvoiceValidation,
  handleValidationErrors,
  recordPayment
);

router.post(
  '/:id/dispense',
  authorize('receptionist'),
  dispenseInvoiceValidation,
  handleValidationErrors,
  dispenseToInvoice
);

module.exports = router;

const express = require('express');
const { body, param, query } = require('express-validator');

const {
  listMedicines,
  getLowStockMedicines,
  getExpiringMedicines,
  getMedicineById,
  createMedicine,
  updateMedicine,
  restockMedicine,
  deleteMedicine,
} = require('../controllers/medicineController');
const { authenticate, authorize } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');

const router = express.Router();

const UPDATABLE_FIELDS = [
  'name',
  'genericName',
  'category',
  'unit',
  'stock',
  'price',
  'expiryDate',
  'reorderLevel',
  'isActive',
];

// All medicine routes require authentication; patients are denied (403) everywhere
router.use(authenticate);

const idParamValidation = [
  param('id').isMongoId().withMessage('Invalid medicine ID format'),
];

const listMedicinesValidation = [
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
    .withMessage('search must be a string')
    .trim()
    .isLength({ max: 100 })
    .withMessage('search cannot exceed 100 characters'),
  query('category')
    .optional()
    .isString()
    .withMessage('category must be a string')
    .trim()
    .isLength({ max: 60 })
    .withMessage('category cannot exceed 60 characters'),
  query('expired')
    .optional()
    .isIn(['true', 'false'])
    .withMessage('expired must be true or false'),
  query('inStock')
    .optional()
    .isIn(['true', 'false'])
    .withMessage('inStock must be true or false'),
  query('isActive')
    .optional()
    .isIn(['true', 'false', 'all'])
    .withMessage('isActive must be true, false, or all'),
];

const expiringMedicinesValidation = [
  query('days')
    .optional()
    .isInt({ min: 1, max: 3650 })
    .withMessage('days must be an integer between 1 and 3650')
    .toInt(),
  query('includeExpired')
    .optional()
    .isIn(['true', 'false'])
    .withMessage('includeExpired must be true or false'),
];

const createMedicineValidation = [
  body('name')
    .isString()
    .withMessage('Medicine name must be a string')
    .trim()
    .notEmpty()
    .withMessage('Medicine name is required')
    .isLength({ max: 120 })
    .withMessage('Medicine name cannot exceed 120 characters'),
  body('genericName')
    .optional({ values: 'null' })
    .isString()
    .withMessage('genericName must be a string')
    .trim()
    .isLength({ max: 120 })
    .withMessage('genericName cannot exceed 120 characters'),
  body('category')
    .optional({ values: 'null' })
    .isString()
    .withMessage('category must be a string')
    .trim()
    .isLength({ max: 60 })
    .withMessage('category cannot exceed 60 characters'),
  body('unit')
    .optional()
    .isString()
    .withMessage('unit must be a string')
    .trim()
    .notEmpty()
    .withMessage('unit cannot be empty')
    .isLength({ max: 30 })
    .withMessage('unit cannot exceed 30 characters'),
  body('stock')
    .notEmpty()
    .withMessage('stock is required')
    .isInt({ min: 0 })
    .withMessage('stock must be a non-negative whole integer')
    .toInt(),
  body('price')
    .notEmpty()
    .withMessage('price is required')
    .isFloat({ min: 0 })
    .withMessage('price must be a non-negative number')
    .toFloat(),
  body('expiryDate')
    .notEmpty()
    .withMessage('expiryDate is required')
    .isISO8601()
    .withMessage('expiryDate must be a valid ISO-8601 date'),
  body('reorderLevel')
    .optional()
    .isInt({ min: 0 })
    .withMessage('reorderLevel must be a non-negative whole integer')
    .toInt(),
  body('isActive')
    .optional()
    .isBoolean({ strict: true })
    .withMessage('isActive must be a boolean'),
];

const updateMedicineValidation = [
  ...idParamValidation,
  body('name')
    .optional()
    .isString()
    .withMessage('Medicine name must be a string')
    .trim()
    .notEmpty()
    .withMessage('Medicine name cannot be empty')
    .isLength({ max: 120 })
    .withMessage('Medicine name cannot exceed 120 characters'),
  body('genericName')
    .optional({ values: 'null' })
    .isString()
    .withMessage('genericName must be a string')
    .trim()
    .isLength({ max: 120 })
    .withMessage('genericName cannot exceed 120 characters'),
  body('category')
    .optional({ values: 'null' })
    .isString()
    .withMessage('category must be a string')
    .trim()
    .isLength({ max: 60 })
    .withMessage('category cannot exceed 60 characters'),
  body('unit')
    .optional()
    .isString()
    .withMessage('unit must be a string')
    .trim()
    .notEmpty()
    .withMessage('unit cannot be empty')
    .isLength({ max: 30 })
    .withMessage('unit cannot exceed 30 characters'),
  body('stock')
    .optional()
    .isInt({ min: 0 })
    .withMessage('stock must be a non-negative whole integer')
    .toInt(),
  body('price')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('price must be a non-negative number')
    .toFloat(),
  body('expiryDate')
    .optional()
    .isISO8601()
    .withMessage('expiryDate must be a valid ISO-8601 date'),
  body('reorderLevel')
    .optional()
    .isInt({ min: 0 })
    .withMessage('reorderLevel must be a non-negative whole integer')
    .toInt(),
  body('isActive')
    .optional()
    .isBoolean({ strict: true })
    .withMessage('isActive must be a boolean'),
  body().custom((value) => {
    const hasAtLeastOneField = UPDATABLE_FIELDS.some(
      (field) => value && value[field] !== undefined
    );
    if (!hasAtLeastOneField) {
      throw new Error('Provide at least one updatable medicine field');
    }
    return true;
  }),
];

const restockMedicineValidation = [
  ...idParamValidation,
  body('quantity')
    .notEmpty()
    .withMessage('quantity is required')
    .isInt({ min: 1 })
    .withMessage('quantity must be a positive whole integer greater than 0')
    .toInt(),
];

router.get(
  '/low-stock',
  authorize('admin', 'receptionist'),
  getLowStockMedicines
);

router.get(
  '/expiring',
  authorize('admin', 'receptionist'),
  expiringMedicinesValidation,
  handleValidationErrors,
  getExpiringMedicines
);

router.get(
  '/',
  authorize('admin', 'receptionist', 'doctor'),
  listMedicinesValidation,
  handleValidationErrors,
  listMedicines
);

router.get(
  '/:id',
  authorize('admin', 'receptionist', 'doctor'),
  idParamValidation,
  handleValidationErrors,
  getMedicineById
);

router.post(
  '/',
  authorize('admin'),
  createMedicineValidation,
  handleValidationErrors,
  createMedicine
);

router.put(
  '/:id',
  authorize('admin'),
  updateMedicineValidation,
  handleValidationErrors,
  updateMedicine
);

router.patch(
  '/:id/restock',
  authorize('admin'),
  restockMedicineValidation,
  handleValidationErrors,
  restockMedicine
);

router.delete(
  '/:id',
  authorize('admin'),
  idParamValidation,
  handleValidationErrors,
  deleteMedicine
);

module.exports = router;

const express = require('express');
const { query } = require('express-validator');

const { listDepartments } = require('../controllers/doctorController');
const { authenticate } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validate');

const router = express.Router();

// Any authenticated user can read the active departments lookup list
router.use(authenticate);

const listDepartmentsValidation = [
  query('search')
    .optional()
    .isString()
    .withMessage('search query must be a string')
    .trim()
    .isLength({ max: 80 })
    .withMessage('search query cannot exceed 80 characters'),
];

router.get('/', listDepartmentsValidation, handleValidationErrors, listDepartments);

module.exports = router;

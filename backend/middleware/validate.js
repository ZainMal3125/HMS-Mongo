const { validationResult } = require('express-validator');

/**
 * Collects express-validator errors and returns a standardized 400 response.
 */
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (errors.isEmpty()) {
    return next();
  }

  return res.status(400).json({
    success: false,
    message: 'Validation failed',
    details: errors.array().map((err) => ({
      field: err.path,
      message: err.msg,
    })),
  });
};

module.exports = { handleValidationErrors };

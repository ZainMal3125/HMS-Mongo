const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');

/**
 * Verifies the Bearer JWT from the Authorization header, ensures the user
 * exists and is active, and attaches `req.user` (including `role` and `refId`
 * for downstream controller ownership checks).
 */
const authenticate = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Authentication required. Provide a Bearer token.', 401));
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    return next(new AppError('Authentication token missing.', 401));
  }

  const decoded = jwt.verify(token, process.env.JWT_SECRET);

  const user = await User.findById(decoded.id).lean();
  if (!user) {
    return next(new AppError('User belonging to this token no longer exists.', 401));
  }

  if (!user.isActive) {
    return next(new AppError('Account is deactivated. Contact an administrator.', 403));
  }

  req.user = {
    id: user._id.toString(),
    _id: user._id,
    email: user.email,
    role: user.role,
    fullName: user.fullName || null,
    refId: user.refId ? user.refId.toString() : null,
    refModel: user.refModel || null,
  };

  return next();
};

/**
 * Role-based access control (RBAC) middleware factory.
 * Usage: router.get('/...', authenticate, authorize('admin', 'receptionist'), handler)
 */
const authorize = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return next(new AppError('Authentication required.', 401));
  }

  if (!allowedRoles.includes(req.user.role)) {
    return next(
      new AppError(
        `Access denied. Role '${req.user.role}' is not authorized for this resource.`,
        403
      )
    );
  }

  return next();
};

module.exports = { authenticate, authorize };

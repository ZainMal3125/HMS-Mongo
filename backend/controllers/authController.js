const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');

const signToken = (user) =>
  jwt.sign(
    {
      id: user._id.toString(),
      role: user.role,
      refId: user.refId ? user.refId.toString() : null,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );

/**
 * POST /api/auth/login
 * Public endpoint for all 4 roles (admin, receptionist, doctor, patient).
 * Note: Self-registration is intentionally disabled; admin is seeded via CLI,
 * doctors/receptionists are created by admin, and patients are registered by receptionists.
 */
const login = async (req, res, next) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+passwordHash');

  if (!user || !(await user.comparePassword(password))) {
    return next(new AppError('Invalid email or password.', 401));
  }

  if (!user.isActive) {
    return next(new AppError('Account is deactivated. Contact an administrator.', 403));
  }

  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });

  const token = signToken(user);

  return res.status(200).json({
    success: true,
    token,
    user: {
      id: user._id,
      email: user.email,
      role: user.role,
      fullName: user.fullName || null,
      refId: user.refId || null,
      refModel: user.refModel || null,
    },
  });
};

/**
 * GET /api/auth/me
 * Returns the authenticated user's account and linked profile (if doctor or patient).
 */
const getMe = async (req, res, next) => {
  const query = User.findById(req.user.id);

  if (req.user.refId && req.user.refModel) {
    query.populate('refId');
  }

  const user = await query.lean();
  if (!user) {
    return next(new AppError('Authenticated user not found.', 404));
  }

  return res.status(200).json({
    success: true,
    user: {
      id: user._id,
      email: user.email,
      role: user.role,
      fullName: user.fullName || null,
      isActive: user.isActive,
      refModel: user.refModel || null,
      profile: user.refId || null,
      lastLoginAt: user.lastLoginAt,
    },
  });
};

module.exports = { login, getMe };

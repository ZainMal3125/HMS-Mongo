const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const ROLES = ['admin', 'receptionist', 'doctor', 'patient'];

/**
 * DESIGN CHOICE (Collection Separation + Polymorphic Reference):
 * Authentication credentials (email, passwordHash, role, isActive) live in a
 * dedicated `users` collection rather than duplicating auth fields across
 * `doctors` and `patients`. `refId` + `refModel` (Mongoose refPath) links
 * doctor/patient accounts to their domain profiles, while admin/receptionist
 * accounts require no separate clinical profile.
 */
const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
      select: false, // Never return password hashes in default queries
    },
    role: {
      type: String,
      required: [true, 'Role is required'],
      enum: {
        values: ROLES,
        message: 'Role must be one of: admin, receptionist, doctor, patient',
      },
    },
    fullName: {
      type: String,
      trim: true,
      maxlength: [100, 'Full name cannot exceed 100 characters'],
    },
    phone: {
      type: String,
      trim: true,
      maxlength: [25, 'Phone number cannot exceed 25 characters'],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    refId: {
      type: mongoose.Schema.Types.ObjectId,
      refPath: 'refModel',
      default: null,
    },
    refModel: {
      type: String,
      enum: ['Doctor', 'Patient', null],
      default: null,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'users',
  }
);

// Keep polymorphic reference aligned with user role
userSchema.pre('validate', function () {
  if (this.role === 'doctor') {
    this.refModel = 'Doctor';
  } else if (this.role === 'patient') {
    this.refModel = 'Patient';
  } else {
    this.refModel = null;
    this.refId = null;
  }
});

// Verify candidate plain-text password against stored bcrypt hash
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

// Indexes:
// - `email` unique index is defined at the field level for O(log N) login lookup.
// - Compound index supports admin filtering users by role and active status.
// - Sparse index on `refId` avoids indexing null values for admin/receptionist rows.
userSchema.index({ role: 1, isActive: 1 });
userSchema.index({ refId: 1 }, { sparse: true });

module.exports = mongoose.model('User', userSchema);
module.exports.ROLES = ROLES;

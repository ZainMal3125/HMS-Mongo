const mongoose = require('mongoose');

const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * DESIGN CHOICE (Bounded Embedded Subdocument):
 * Weekly schedule slots are strictly bounded (<= 7-14 shifts per week) and
 * always read together with the doctor's profile when viewing availability or
 * booking slots. Embedding eliminates an extra collection and join.
 */
const scheduleSlotSchema = new mongoose.Schema(
  {
    day: {
      type: String,
      required: [true, 'Schedule day is required'],
      enum: {
        values: DAYS_OF_WEEK,
        message: 'Day must be one of Mon, Tue, Wed, Thu, Fri, Sat, Sun',
      },
    },
    start: {
      type: String,
      required: [true, 'Shift start time (HH:mm) is required'],
      match: [TIME_24H_REGEX, 'Start time must use HH:mm 24-hour format'],
    },
    end: {
      type: String,
      required: [true, 'Shift end time (HH:mm) is required'],
      match: [TIME_24H_REGEX, 'End time must use HH:mm 24-hour format'],
      validate: {
        validator: function (endTime) {
          return !this.start || endTime > this.start;
        },
        message: 'Shift end time must be after start time',
      },
    },
    slotMinutes: {
      type: Number,
      required: true,
      default: 30,
      min: [5, 'Slot duration must be at least 5 minutes'],
      max: [120, 'Slot duration cannot exceed 120 minutes'],
    },
  },
  { _id: false }
);

/**
 * DESIGN CHOICE (Referencing + Embedding Hybrid):
 * - `departmentId` is REFERENCED (1:N shared lookup) for department filtering
 *   and `$lookup` aggregations (e.g., revenue per department).
 * - `weeklySchedule` is EMBEDDED (1:few bounded array) for single-read slot lookup.
 */
const doctorSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Linked user account is required'],
      unique: true,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: [true, 'Department reference is required'],
    },
    firstName: {
      type: String,
      required: [true, 'First name is required'],
      trim: true,
      maxlength: [60, 'First name cannot exceed 60 characters'],
    },
    lastName: {
      type: String,
      required: [true, 'Last name is required'],
      trim: true,
      maxlength: [60, 'Last name cannot exceed 60 characters'],
    },
    specialization: {
      type: String,
      required: [true, 'Specialization is required'],
      trim: true,
      maxlength: [100, 'Specialization cannot exceed 100 characters'],
    },
    licenseNumber: {
      type: String,
      required: [true, 'Medical license number is required'],
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: [40, 'License number cannot exceed 40 characters'],
    },
    phone: {
      type: String,
      trim: true,
      maxlength: [25, 'Phone number cannot exceed 25 characters'],
    },
    fee: {
      type: Number,
      required: [true, 'Consultation fee is required'],
      min: [0, 'Consultation fee cannot be negative'],
    },
    weeklySchedule: {
      type: [scheduleSlotSchema],
      default: [],
      validate: {
        validator: (arr) => arr.length <= 14,
        message: 'Weekly schedule cannot exceed 14 shift entries',
      },
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    collection: 'doctors',
  }
);

// Compound index for department directory & availability filtering
doctorSchema.index({ departmentId: 1, isAvailable: 1 });
doctorSchema.index({ specialization: 1 });

module.exports = mongoose.model('Doctor', doctorSchema);
module.exports.DAYS_OF_WEEK = DAYS_OF_WEEK;

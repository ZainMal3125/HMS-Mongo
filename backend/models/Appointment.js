const mongoose = require('mongoose');

const APPOINTMENT_STATUSES = ['requested', 'confirmed', 'completed', 'cancelled'];
const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * DESIGN CHOICE (Referencing + Partial Unique Compound Index):
 * - Appointments REFERENCE `patientId` and `doctorId` instead of embedding inside
 *   `patients` or `doctors` because appointments grow unboundedly over time and
 *   must be queried independently by doctor schedule, patient history, and date.
 * - A partial unique compound index on `(doctorId, date, timeSlot)` filtered to
 *   active statuses (`requested`, `confirmed`) prevents concurrent double-booking
 *   at the MongoDB storage engine level while freeing cancelled slots for rebooking.
 */
const appointmentSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: [true, 'Patient reference is required'],
    },
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Doctor',
      required: [true, 'Doctor reference is required'],
    },
    date: {
      type: Date,
      required: [true, 'Appointment date is required'],
    },
    timeSlot: {
      type: String,
      required: [true, 'Time slot (HH:mm) is required'],
      match: [TIME_24H_REGEX, 'Time slot must use HH:mm 24-hour format'],
    },
    reason: {
      type: String,
      required: [true, 'Reason for visit is required'],
      trim: true,
      maxlength: [500, 'Reason cannot exceed 500 characters'],
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: APPOINTMENT_STATUSES,
        message: 'Status must be requested, confirmed, completed, or cancelled',
      },
      default: 'requested',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, 'Notes cannot exceed 1000 characters'],
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    cancelReason: {
      type: String,
      trim: true,
      maxlength: [300, 'Cancel reason cannot exceed 300 characters'],
    },
  },
  {
    timestamps: true,
    collection: 'appointments',
  }
);

// Normalize appointment date to UTC midnight so same-day slot uniqueness is exact
appointmentSchema.pre('validate', function () {
  if (this.date instanceof Date && !Number.isNaN(this.date.getTime())) {
    this.date = new Date(
      Date.UTC(this.date.getUTCFullYear(), this.date.getUTCMonth(), this.date.getUTCDate())
    );
  }
});

// Partial unique compound index: prevents double-booking active slots per doctor/day
appointmentSchema.index(
  { doctorId: 1, date: 1, timeSlot: 1 },
  {
    name: 'unique_active_doctor_slot_idx',
    unique: true,
    partialFilterExpression: {
      status: { $in: ['requested', 'confirmed'] },
    },
  }
);

// Query-aligned compound indexes for patient timeline, doctor queue, and analytics
appointmentSchema.index({ patientId: 1, date: -1 });
appointmentSchema.index({ doctorId: 1, status: 1, date: 1 });
appointmentSchema.index({ date: 1, status: 1 });

module.exports = mongoose.model('Appointment', appointmentSchema);
module.exports.APPOINTMENT_STATUSES = APPOINTMENT_STATUSES;

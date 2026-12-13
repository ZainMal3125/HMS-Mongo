const mongoose = require('mongoose');

const LAB_PRIORITIES = ['routine', 'urgent', 'stat'];
const LAB_STATUSES = ['ordered', 'completed', 'cancelled'];

const prescriptionItemSchema = new mongoose.Schema(
  {
    medicineId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Medicine',
      default: null,
    },
    medicineName: {
      type: String,
      required: [true, 'Medicine name is required'],
      trim: true,
      maxlength: [120, 'Medicine name cannot exceed 120 characters'],
    },
    dosage: {
      type: String,
      required: [true, 'Dosage is required'],
      trim: true,
      maxlength: [60, 'Dosage cannot exceed 60 characters'],
    },
    frequency: {
      type: String,
      required: [true, 'Frequency is required'],
      trim: true,
      maxlength: [60, 'Frequency cannot exceed 60 characters'],
    },
    durationDays: {
      type: Number,
      required: [true, 'Duration in days is required'],
      min: [1, 'Duration must be at least 1 day'],
      max: [365, 'Duration cannot exceed 365 days'],
    },
    instructions: {
      type: String,
      trim: true,
      maxlength: [250, 'Instructions cannot exceed 250 characters'],
    },
  },
  { _id: false }
);

const labOrderItemSchema = new mongoose.Schema(
  {
    testName: {
      type: String,
      required: [true, 'Lab test name is required'],
      trim: true,
      maxlength: [120, 'Lab test name cannot exceed 120 characters'],
    },
    priority: {
      type: String,
      enum: LAB_PRIORITIES,
      default: 'routine',
    },
    status: {
      type: String,
      enum: LAB_STATUSES,
      default: 'ordered',
    },
    resultSummary: {
      type: String,
      trim: true,
      maxlength: [500, 'Result summary cannot exceed 500 characters'],
    },
    orderedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const vitalsSchema = new mongoose.Schema(
  {
    bloodPressure: { type: String, trim: true, maxlength: 20 },
    heartRate: { type: Number, min: 20, max: 300 },
    temperatureC: { type: Number, min: 30, max: 45 },
    weightKg: { type: Number, min: 0.5, max: 500 },
  },
  { _id: false }
);

/**
 * DESIGN CHOICE (Separate Visit Collection + Bounded Embedded Clinical Arrays):
 * - `medicalRecords` is a separate collection referencing `patientId`, `doctorId`,
 *   and `appointmentId` so lifelong patient encounters never bloat `patients`
 *   documents toward the 16MB limit.
 * - `prescriptions[]` and `labOrders[]` are EMBEDDED per visit because a single
 *   consultation has a bounded 1:few number of medications/tests that are always
 *   authored and viewed together with the diagnosis.
 */
const medicalRecordSchema = new mongoose.Schema(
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
    appointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Appointment',
      required: [true, 'Appointment reference is required'],
      unique: true, // One clinical encounter record per appointment
    },
    visitDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    chiefComplaint: {
      type: String,
      trim: true,
      maxlength: [500, 'Chief complaint cannot exceed 500 characters'],
    },
    diagnosis: {
      type: String,
      required: [true, 'Diagnosis is required'],
      trim: true,
      maxlength: [500, 'Diagnosis cannot exceed 500 characters'],
    },
    diagnosisCode: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [20, 'Diagnosis code cannot exceed 20 characters'],
    },
    vitals: {
      type: vitalsSchema,
      default: () => ({}),
    },
    prescriptions: {
      type: [prescriptionItemSchema],
      default: [],
      validate: {
        validator: (arr) => arr.length <= 30,
        message: 'A single visit cannot exceed 30 prescriptions',
      },
    },
    labOrders: {
      type: [labOrderItemSchema],
      default: [],
      validate: {
        validator: (arr) => arr.length <= 25,
        message: 'A single visit cannot exceed 25 lab orders',
      },
    },
    followUpDate: {
      type: Date,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [2000, 'Clinical notes cannot exceed 2000 characters'],
    },
  },
  {
    timestamps: true,
    collection: 'medicalRecords',
  }
);

// Indexes for patient EHR timeline, doctor encounter history, and top-diagnoses aggregation
medicalRecordSchema.index({ patientId: 1, visitDate: -1 });
medicalRecordSchema.index({ doctorId: 1, visitDate: -1 });
medicalRecordSchema.index({ diagnosis: 1 });
medicalRecordSchema.index({ diagnosisCode: 1 }, { sparse: true });

module.exports = mongoose.model('MedicalRecord', medicalRecordSchema);
module.exports.LAB_PRIORITIES = LAB_PRIORITIES;
module.exports.LAB_STATUSES = LAB_STATUSES;

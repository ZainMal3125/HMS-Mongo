const mongoose = require('mongoose');

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];
const GENDERS = ['Male', 'Female', 'Other'];

const emergencyContactSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Emergency contact name is required'],
      trim: true,
      maxlength: [100, 'Emergency contact name cannot exceed 100 characters'],
    },
    relationship: {
      type: String,
      required: [true, 'Emergency contact relationship is required'],
      trim: true,
      maxlength: [40, 'Relationship cannot exceed 40 characters'],
    },
    phone: {
      type: String,
      required: [true, 'Emergency contact phone is required'],
      trim: true,
      maxlength: [25, 'Emergency contact phone cannot exceed 25 characters'],
    },
  },
  { _id: false }
);

const addressSchema = new mongoose.Schema(
  {
    street: { type: String, trim: true, maxlength: 150 },
    city: { type: String, trim: true, maxlength: 80 },
    state: { type: String, trim: true, maxlength: 80 },
    postalCode: { type: String, trim: true, maxlength: 20 },
    country: { type: String, trim: true, maxlength: 60, default: 'Pakistan' },
  },
  { _id: false }
);

/**
 * DESIGN CHOICE (Embedding 1:1 & 1:few Demographics + Text Index):
 * `allergies`, `emergencyContact`, and `address` are embedded directly in the
 * `patients` document because they are bounded 1:1 / 1:few fields always read
 * together during registration and clinical triage (no extra joins).
 * Unbounded history (`appointments`, `medicalRecords`, `invoices`) is kept in
 * separate referenced collections to avoid hitting the 16MB BSON limit.
 */
const patientSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Linked user account is required'],
      unique: true,
    },
    mrn: {
      type: String,
      required: [true, 'Medical Record Number (MRN) is required'],
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: [30, 'MRN cannot exceed 30 characters'],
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
    dob: {
      type: Date,
      required: [true, 'Date of birth is required'],
      validate: {
        validator: (value) => value <= new Date(),
        message: 'Date of birth cannot be in the future',
      },
    },
    gender: {
      type: String,
      required: [true, 'Gender is required'],
      enum: {
        values: GENDERS,
        message: 'Gender must be Male, Female, or Other',
      },
    },
    bloodGroup: {
      type: String,
      enum: {
        values: BLOOD_GROUPS,
        message: 'Invalid blood group',
      },
      default: 'Unknown',
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      maxlength: [25, 'Phone number cannot exceed 25 characters'],
    },
    allergies: {
      type: [
        {
          type: String,
          trim: true,
          maxlength: [80, 'Allergy entry cannot exceed 80 characters'],
        },
      ],
      default: [],
      validate: {
        validator: (arr) => arr.length <= 50,
        message: 'Allergies list cannot exceed 50 entries',
      },
    },
    emergencyContact: {
      type: emergencyContactSchema,
      required: [true, 'Emergency contact is required'],
    },
    address: {
      type: addressSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
    collection: 'patients',
  }
);

// Weighted text index enables receptionist search across name, MRN, and phone
// without slow unindexed $regex collection scans.
patientSchema.index(
  { firstName: 'text', lastName: 'text', mrn: 'text', phone: 'text' },
  {
    name: 'patient_search_text_idx',
    weights: { mrn: 10, firstName: 5, lastName: 5, phone: 3 },
  }
);

// Supports monthly patient registration growth aggregation ($group by month)
patientSchema.index({ createdAt: 1 });

module.exports = mongoose.model('Patient', patientSchema);
module.exports.BLOOD_GROUPS = BLOOD_GROUPS;
module.exports.GENDERS = GENDERS;

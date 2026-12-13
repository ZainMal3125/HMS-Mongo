const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const { User, Patient, Appointment } = require('../models');
const AppError = require('../utils/AppError');

// Never expose passwordHash when populating linked User credentials
const PATIENT_USER_PROJECTION = 'email role fullName isActive lastLoginAt';

const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
};

/**
 * Generates a readable 12-character temporary password for newly registered patients.
 * Returned once in the registration response; only its bcrypt hash is persisted.
 */
const generateTempPassword = () => {
  const randomPart = crypto.randomBytes(6).toString('base64url');
  return `Hms#${randomPart}`;
};

/**
 * Normalizes search input for MongoDB `$text` queries against `patient_search_text_idx`.
 * Hyphenated tokens (e.g. MRN-2026-0001 or +92-300-1234567) are wrapped in quotes
 * so MongoDB treats '-' as a phrase separator instead of a negation operator.
 */
const buildTextSearchQuery = (rawSearch) =>
  rawSearch
    .trim()
    .split(/\s+/)
    .map((token) =>
      token.includes('-') && !token.startsWith('"') ? `"${token.replace(/"/g, '')}"` : token
    )
    .join(' ');

/**
 * Executes paired `users` + `patients` writes inside a MongoDB Atlas replica-set
 * transaction so patient login accounts and clinical profiles remain atomic.
 */
const runInTransaction = async (work) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

/**
 * Generates the next sequential MRN for the current UTC year (MRN-YYYY-NNNN).
 * An optional offset handles rare concurrent registration retries.
 */
const generateNextMrn = async (session, offset = 0) => {
  const year = new Date().getUTCFullYear();
  const prefix = `MRN-${year}-`;
  const existing = await Patient.find({ mrn: { $regex: `^${prefix}\\d+$` } })
    .select('mrn')
    .session(session)
    .lean();

  let maxSeq = 0;
  for (const doc of existing) {
    const seq = Number.parseInt(doc.mrn.slice(prefix.length), 10);
    if (!Number.isNaN(seq) && seq > maxSeq) {
      maxSeq = seq;
    }
  }

  return `${prefix}${String(maxSeq + 1 + offset).padStart(4, '0')}`;
};

const fetchPopulatedPatient = async (patientId) =>
  Patient.findById(patientId).populate('userId', PATIENT_USER_PROJECTION).lean();

const sanitizeAddress = (address = {}) => {
  const cleaned = {};
  if (address.street !== undefined) cleaned.street = address.street ? address.street.trim() : null;
  if (address.city !== undefined) cleaned.city = address.city ? address.city.trim() : null;
  if (address.state !== undefined) cleaned.state = address.state ? address.state.trim() : null;
  if (address.postalCode !== undefined) {
    cleaned.postalCode = address.postalCode ? address.postalCode.trim() : null;
  }
  if (address.country !== undefined) {
    cleaned.country = address.country ? address.country.trim() : 'Pakistan';
  }
  return cleaned;
};

/**
 * POST /api/patients (receptionist only)
 * DESIGN CHOICE (Collection Separation + Transaction):
 * Registers a Patient profile (with embedded 1:1 demographics: allergies,
 * emergencyContact, address) and its linked User login atomically, returning
 * the generated MRN and one-time temporary password in the response.
 */
const registerPatient = async (req, res, next) => {
  const {
    email,
    password,
    firstName,
    lastName,
    dob,
    gender,
    bloodGroup = 'Unknown',
    phone,
    allergies = [],
    emergencyContact,
    address = {},
  } = req.body;

  const normalizedEmail = email.toLowerCase().trim();
  const existingUser = await User.findOne({ email: normalizedEmail }).select('_id').lean();
  if (existingUser) {
    return next(new AppError('Email is already registered.', 409));
  }

  const tempPassword = password || generateTempPassword();
  const passwordHash = await bcrypt.hash(tempPassword, 12);

  const trimmedFirst = firstName.trim();
  const trimmedLast = lastName.trim();
  const trimmedPhone = phone.trim();
  const fullName = `${trimmedFirst} ${trimmedLast}`.slice(0, 100);

  const cleanAllergies = allergies.map((item) => item.trim()).filter(Boolean);
  const cleanEmergencyContact = {
    name: emergencyContact.name.trim(),
    relationship: emergencyContact.relationship.trim(),
    phone: emergencyContact.phone.trim(),
  };
  const cleanAddress = sanitizeAddress(address);

  const userId = new mongoose.Types.ObjectId();
  const patientId = new mongoose.Types.ObjectId();

  const maxAttempts = 3;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      await runInTransaction(async (session) => {
        const mrn = await generateNextMrn(session, attempt);

        await User.create(
          [
            {
              _id: userId,
              email: normalizedEmail,
              passwordHash,
              role: 'patient',
              fullName,
              phone: trimmedPhone,
              isActive: true,
              refId: patientId,
              refModel: 'Patient',
            },
          ],
          { session }
        );

        await Patient.create(
          [
            {
              _id: patientId,
              userId,
              mrn,
              firstName: trimmedFirst,
              lastName: trimmedLast,
              dob: new Date(dob),
              gender,
              bloodGroup,
              phone: trimmedPhone,
              allergies: cleanAllergies,
              emergencyContact: cleanEmergencyContact,
              address: cleanAddress,
            },
          ],
          { session }
        );
      });
      break;
    } catch (err) {
      const isMrnCollision =
        err.code === 11000 && (err.keyPattern?.mrn || String(err.message).includes('mrn'));
      if (!isMrnCollision || attempt === maxAttempts - 1) {
        throw err;
      }
    }
  }

  const patient = await fetchPopulatedPatient(patientId);

  return res.status(201).json({
    success: true,
    data: patient,
    credentials: {
      email: normalizedEmail,
      tempPassword,
    },
  });
};

/**
 * GET /api/patients (admin, receptionist)
 * DESIGN CHOICE (Weighted Text Index):
 * Uses the existing weighted text index (`patient_search_text_idx` across mrn,
 * firstName, lastName, phone) instead of unindexed $regex scans, combined with
 * gender, bloodGroup, and optional isActive filters + pagination.
 */
const listPatients = async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { search, gender, bloodGroup, isActive } = req.query;

  const filter = {};

  if (gender) {
    filter.gender = gender;
  }
  if (bloodGroup) {
    filter.bloodGroup = bloodGroup;
  }

  if (isActive === 'true' || isActive === 'false') {
    const matchingUsers = await User.find({
      role: 'patient',
      isActive: isActive === 'true',
    })
      .select('_id')
      .lean();

    if (matchingUsers.length === 0) {
      return res.status(200).json({
        success: true,
        data: [],
        pagination: { page, limit, total: 0, totalPages: 0 },
      });
    }
    filter.userId = { $in: matchingUsers.map((u) => u._id) };
  }

  const hasTextSearch = Boolean(search && search.trim());
  if (hasTextSearch) {
    filter.$text = { $search: buildTextSearchQuery(search) };
  }

  const projection = hasTextSearch ? { score: { $meta: 'textScore' } } : undefined;
  const sortOrder = hasTextSearch
    ? { score: { $meta: 'textScore' }, createdAt: -1 }
    : { createdAt: -1 };

  const [patients, total] = await Promise.all([
    Patient.find(filter, projection)
      .populate('userId', PATIENT_USER_PROJECTION)
      .sort(sortOrder)
      .skip(skip)
      .limit(limit)
      .lean(),
    Patient.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: patients,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

/**
 * GET /api/patients/:id
 * Access rules:
 * - admin, receptionist: any patient
 * - patient: own record only (req.user.refId === :id)
 * - doctor: only if the doctor has a non-cancelled appointment with the patient
 */
const getPatientById = async (req, res, next) => {
  if (req.user.role === 'patient' && req.user.refId !== req.params.id) {
    return next(new AppError('Access denied. You can only view your own patient record.', 403));
  }

  const patient = await fetchPopulatedPatient(req.params.id);
  if (!patient) {
    return next(new AppError('Patient not found.', 404));
  }

  if (req.user.role === 'doctor') {
    if (!req.user.refId) {
      return next(new AppError('Access denied. Doctor profile is not linked.', 403));
    }

    const hasAppointment = await Appointment.exists({
      doctorId: req.user.refId,
      patientId: patient._id,
      status: { $ne: 'cancelled' },
    });

    if (!hasAppointment) {
      return next(
        new AppError(
          'Access denied. You can only view patients with whom you have an appointment.',
          403
        )
      );
    }
  }

  return res.status(200).json({
    success: true,
    data: patient,
  });
};

/**
 * PUT /api/patients/:id (receptionist only)
 * Updates patient demographics and keeps linked User fields synchronized atomically.
 */
const updatePatient = async (req, res, next) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) {
    return next(new AppError('Patient not found.', 404));
  }

  const user = await User.findById(patient.userId);
  if (!user) {
    return next(new AppError('Linked user account for this patient was not found.', 404));
  }

  const {
    email,
    firstName,
    lastName,
    dob,
    gender,
    bloodGroup,
    phone,
    allergies,
    emergencyContact,
    address,
    isActive,
  } = req.body;

  if (email !== undefined) {
    const normalizedEmail = email.toLowerCase().trim();
    if (normalizedEmail !== user.email) {
      const existingEmail = await User.findOne({
        email: normalizedEmail,
        _id: { $ne: user._id },
      })
        .select('_id')
        .lean();
      if (existingEmail) {
        return next(new AppError('Email is already registered to another account.', 409));
      }
      user.email = normalizedEmail;
    }
  }

  if (firstName !== undefined) patient.firstName = firstName.trim();
  if (lastName !== undefined) patient.lastName = lastName.trim();
  if (firstName !== undefined || lastName !== undefined) {
    user.fullName = `${patient.firstName} ${patient.lastName}`.slice(0, 100);
  }

  if (dob !== undefined) patient.dob = new Date(dob);
  if (gender !== undefined) patient.gender = gender;
  if (bloodGroup !== undefined) patient.bloodGroup = bloodGroup;

  if (phone !== undefined) {
    const trimmedPhone = phone.trim();
    patient.phone = trimmedPhone;
    user.phone = trimmedPhone;
  }

  if (allergies !== undefined) {
    patient.allergies = allergies.map((item) => item.trim()).filter(Boolean);
  }

  if (emergencyContact !== undefined) {
    const existingEc = patient.emergencyContact ? patient.emergencyContact.toObject() : {};
    patient.emergencyContact = {
      name:
        emergencyContact.name !== undefined ? emergencyContact.name.trim() : existingEc.name,
      relationship:
        emergencyContact.relationship !== undefined
          ? emergencyContact.relationship.trim()
          : existingEc.relationship,
      phone:
        emergencyContact.phone !== undefined ? emergencyContact.phone.trim() : existingEc.phone,
    };
  }

  if (address !== undefined) {
    const existingAddr = patient.address ? patient.address.toObject() : {};
    patient.address = {
      ...existingAddr,
      ...sanitizeAddress(address),
    };
  }

  if (isActive !== undefined) {
    user.isActive = isActive;
  }

  await runInTransaction(async (session) => {
    await patient.save({ session });
    await user.save({ session });
  });

  const updated = await fetchPopulatedPatient(patient._id);

  return res.status(200).json({
    success: true,
    data: updated,
  });
};

/**
 * DELETE /api/patients/:id (receptionist only)
 * Soft-deactivates the patient's login account (users.isActive = false) while
 * preserving clinical demographics and historical medical/billing references.
 */
const deactivatePatient = async (req, res, next) => {
  const patient = await Patient.findById(req.params.id).select('_id userId').lean();
  if (!patient) {
    return next(new AppError('Patient not found.', 404));
  }

  await User.updateOne({ _id: patient.userId }, { $set: { isActive: false } });

  const updated = await fetchPopulatedPatient(patient._id);

  return res.status(200).json({
    success: true,
    message: 'Patient deactivated successfully.',
    data: updated,
  });
};

module.exports = {
  registerPatient,
  listPatients,
  getPatientById,
  updatePatient,
  deactivatePatient,
};

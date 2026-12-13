const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const { User, Doctor, Department } = require('../models');
const AppError = require('../utils/AppError');

const DOCTOR_USER_PROJECTION = 'email role fullName isActive lastLoginAt';
const DEPARTMENT_PROJECTION = 'name code floor';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
};

const formatUserSummary = (user) => ({
  id: user._id,
  email: user.email,
  role: user.role,
  fullName: user.fullName || null,
  phone: user.phone || null,
  isActive: user.isActive,
  lastLoginAt: user.lastLoginAt || null,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const formatDoctorDoc = (doc) => {
  if (!doc) return null;
  return {
    ...doc,
    isActive: doc.isActive !== false,
  };
};

/**
 * Executes a multi-document write unit inside a MongoDB Atlas replica-set
 * transaction so paired `users` and `doctors` records never drift out of sync.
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

const fetchPopulatedDoctor = async (doctorId) => {
  const doctor = await Doctor.findById(doctorId)
    .populate('departmentId', DEPARTMENT_PROJECTION)
    .populate('userId', DOCTOR_USER_PROJECTION)
    .lean();
  return formatDoctorDoc(doctor);
};

// ============================================================================
// DOCTORS (Admin CRUD: paired User + Doctor profile)
// ============================================================================

/**
 * POST /api/admin/doctors
 * Creates a doctor profile and its linked User login account atomically.
 */
const createDoctor = async (req, res, next) => {
  const {
    email,
    password,
    departmentId,
    firstName,
    lastName,
    specialization,
    licenseNumber,
    phone,
    fee,
    weeklySchedule = [],
    isAvailable = true,
  } = req.body;

  const normalizedEmail = email.toLowerCase().trim();
  const normalizedLicense = licenseNumber.toUpperCase().trim();

  const [department, existingUser, existingLicense] = await Promise.all([
    Department.findById(departmentId).lean(),
    User.findOne({ email: normalizedEmail }).select('_id').lean(),
    Doctor.findOne({ licenseNumber: normalizedLicense }).select('_id').lean(),
  ]);

  if (!department) {
    return next(new AppError('Department not found.', 404));
  }
  if (existingUser) {
    return next(new AppError('Email is already registered.', 409));
  }
  if (existingLicense) {
    return next(new AppError('Medical license number is already registered.', 409));
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const userId = new mongoose.Types.ObjectId();
  const doctorId = new mongoose.Types.ObjectId();
  const fullName = `Dr. ${firstName.trim()} ${lastName.trim()}`.slice(0, 100);

  await runInTransaction(async (session) => {
    await User.create(
      [
        {
          _id: userId,
          email: normalizedEmail,
          passwordHash,
          role: 'doctor',
          fullName,
          isActive: true,
          refId: doctorId,
          refModel: 'Doctor',
        },
      ],
      { session }
    );

    await Doctor.create(
      [
        {
          _id: doctorId,
          userId,
          departmentId,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          specialization: specialization.trim(),
          licenseNumber: normalizedLicense,
          phone: phone ? phone.trim() : undefined,
          fee,
          weeklySchedule,
          isAvailable,
          isActive: true,
        },
      ],
      { session }
    );
  });

  const doctor = await fetchPopulatedDoctor(doctorId);

  return res.status(201).json({
    success: true,
    data: doctor,
  });
};

/**
 * GET /api/admin/doctors
 * Paginated list of doctors with optional department, search, and status filters.
 */
const listDoctors = async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { department, search, isActive, isAvailable } = req.query;

  const filter = {};

  if (department) {
    if (mongoose.Types.ObjectId.isValid(department)) {
      filter.departmentId = department;
    } else {
      const deptRegex = new RegExp(`^${escapeRegex(department.trim())}$`, 'i');
      const deptDoc = await Department.findOne({
        $or: [{ code: department.trim().toUpperCase() }, { name: deptRegex }],
      })
        .select('_id')
        .lean();

      if (!deptDoc) {
        return res.status(200).json({
          success: true,
          data: [],
          pagination: { page, limit, total: 0, totalPages: 0 },
        });
      }
      filter.departmentId = deptDoc._id;
    }
  }

  if (isActive === 'true') {
    filter.$or = [{ isActive: true }, { isActive: { $exists: false } }];
  } else if (isActive === 'false') {
    filter.isActive = false;
  }

  if (isAvailable === 'true' || isAvailable === 'false') {
    filter.isAvailable = isAvailable === 'true';
  }

  if (search && search.trim()) {
    const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');
    const matchingUsers = await User.find({
      role: 'doctor',
      $or: [{ email: searchRegex }, { fullName: searchRegex }],
    })
      .select('_id')
      .lean();

    const searchConditions = [
      { firstName: searchRegex },
      { lastName: searchRegex },
      { specialization: searchRegex },
      { licenseNumber: searchRegex },
    ];
    if (matchingUsers.length > 0) {
      searchConditions.push({ userId: { $in: matchingUsers.map((u) => u._id) } });
    }

    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchConditions }];
      delete filter.$or;
    } else {
      filter.$or = searchConditions;
    }
  }

  const [doctors, total] = await Promise.all([
    Doctor.find(filter)
      .populate('departmentId', DEPARTMENT_PROJECTION)
      .populate('userId', DOCTOR_USER_PROJECTION)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Doctor.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: doctors.map(formatDoctorDoc),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

/**
 * GET /api/admin/doctors/:id
 */
const getDoctorById = async (req, res, next) => {
  const doctor = await fetchPopulatedDoctor(req.params.id);
  if (!doctor) {
    return next(new AppError('Doctor not found.', 404));
  }

  return res.status(200).json({
    success: true,
    data: doctor,
  });
};

/**
 * PUT /api/admin/doctors/:id
 * Updates doctor profile and linked user login fields atomically.
 */
const updateDoctor = async (req, res, next) => {
  const doctor = await Doctor.findById(req.params.id);
  if (!doctor) {
    return next(new AppError('Doctor not found.', 404));
  }

  const user = await User.findById(doctor.userId);
  if (!user) {
    return next(new AppError('Linked user account for this doctor was not found.', 404));
  }

  const {
    email,
    password,
    departmentId,
    firstName,
    lastName,
    specialization,
    licenseNumber,
    phone,
    fee,
    weeklySchedule,
    isAvailable,
    isActive,
  } = req.body;

  if (departmentId !== undefined) {
    const department = await Department.findById(departmentId).select('_id').lean();
    if (!department) {
      return next(new AppError('Department not found.', 404));
    }
    doctor.departmentId = departmentId;
  }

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

  if (licenseNumber !== undefined) {
    const normalizedLicense = licenseNumber.toUpperCase().trim();
    if (normalizedLicense !== doctor.licenseNumber) {
      const existingLicense = await Doctor.findOne({
        licenseNumber: normalizedLicense,
        _id: { $ne: doctor._id },
      })
        .select('_id')
        .lean();
      if (existingLicense) {
        return next(
          new AppError('Medical license number is already registered to another doctor.', 409)
        );
      }
      doctor.licenseNumber = normalizedLicense;
    }
  }

  if (password !== undefined) {
    user.passwordHash = await bcrypt.hash(password, 12);
  }
  if (firstName !== undefined) doctor.firstName = firstName.trim();
  if (lastName !== undefined) doctor.lastName = lastName.trim();
  if (firstName !== undefined || lastName !== undefined) {
    user.fullName = `Dr. ${doctor.firstName} ${doctor.lastName}`.slice(0, 100);
  }
  if (specialization !== undefined) doctor.specialization = specialization.trim();
  if (phone !== undefined) doctor.phone = phone ? phone.trim() : undefined;
  if (fee !== undefined) doctor.fee = fee;
  if (weeklySchedule !== undefined) doctor.weeklySchedule = weeklySchedule;
  if (isAvailable !== undefined) doctor.isAvailable = isAvailable;
  if (isActive !== undefined) {
    doctor.isActive = isActive;
    user.isActive = isActive;
    if (isActive === false && isAvailable === undefined) {
      doctor.isAvailable = false;
    }
  }

  await runInTransaction(async (session) => {
    await doctor.save({ session });
    await user.save({ session });
  });

  const updated = await fetchPopulatedDoctor(doctor._id);

  return res.status(200).json({
    success: true,
    data: updated,
  });
};

/**
 * DELETE /api/admin/doctors/:id
 * Soft-deactivates both the doctor profile and its linked user login account.
 */
const deactivateDoctor = async (req, res, next) => {
  const doctor = await Doctor.findById(req.params.id).select('_id userId').lean();
  if (!doctor) {
    return next(new AppError('Doctor not found.', 404));
  }

  await runInTransaction(async (session) => {
    await Doctor.updateOne(
      { _id: doctor._id },
      { $set: { isActive: false, isAvailable: false } },
      { session }
    );
    await User.updateOne(
      { _id: doctor.userId },
      { $set: { isActive: false } },
      { session }
    );
  });

  const updated = await fetchPopulatedDoctor(doctor._id);

  return res.status(200).json({
    success: true,
    message: 'Doctor deactivated successfully.',
    data: updated,
  });
};

// ============================================================================
// RECEPTIONISTS (Admin CRUD: User account with role = 'receptionist')
// ============================================================================

/**
 * POST /api/admin/receptionists
 */
const createReceptionist = async (req, res, next) => {
  const { email, password, fullName, phone } = req.body;
  const normalizedEmail = email.toLowerCase().trim();

  const existingUser = await User.findOne({ email: normalizedEmail }).select('_id').lean();
  if (existingUser) {
    return next(new AppError('Email is already registered.', 409));
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const receptionist = await User.create({
    email: normalizedEmail,
    passwordHash,
    role: 'receptionist',
    fullName: fullName.trim(),
    phone: phone ? phone.trim() : undefined,
    isActive: true,
  });

  return res.status(201).json({
    success: true,
    data: formatUserSummary(receptionist),
  });
};

/**
 * GET /api/admin/receptionists
 */
const listReceptionists = async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { search, isActive } = req.query;

  const filter = { role: 'receptionist' };

  if (isActive === 'true' || isActive === 'false') {
    filter.isActive = isActive === 'true';
  }

  if (search && search.trim()) {
    const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { fullName: searchRegex },
      { email: searchRegex },
      { phone: searchRegex },
    ];
  }

  const [receptionists, total] = await Promise.all([
    User.find(filter)
      .select('-passwordHash')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: receptionists.map(formatUserSummary),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

/**
 * GET /api/admin/receptionists/:id
 */
const getReceptionistById = async (req, res, next) => {
  const receptionist = await User.findOne({
    _id: req.params.id,
    role: 'receptionist',
  })
    .select('-passwordHash')
    .lean();

  if (!receptionist) {
    return next(new AppError('Receptionist not found.', 404));
  }

  return res.status(200).json({
    success: true,
    data: formatUserSummary(receptionist),
  });
};

/**
 * PUT /api/admin/receptionists/:id
 */
const updateReceptionist = async (req, res, next) => {
  const receptionist = await User.findOne({
    _id: req.params.id,
    role: 'receptionist',
  });

  if (!receptionist) {
    return next(new AppError('Receptionist not found.', 404));
  }

  const { email, password, fullName, phone, isActive } = req.body;

  if (email !== undefined) {
    const normalizedEmail = email.toLowerCase().trim();
    if (normalizedEmail !== receptionist.email) {
      const existingEmail = await User.findOne({
        email: normalizedEmail,
        _id: { $ne: receptionist._id },
      })
        .select('_id')
        .lean();
      if (existingEmail) {
        return next(new AppError('Email is already registered to another account.', 409));
      }
      receptionist.email = normalizedEmail;
    }
  }

  if (password !== undefined) {
    receptionist.passwordHash = await bcrypt.hash(password, 12);
  }
  if (fullName !== undefined) receptionist.fullName = fullName.trim();
  if (phone !== undefined) receptionist.phone = phone ? phone.trim() : undefined;
  if (isActive !== undefined) receptionist.isActive = isActive;

  await receptionist.save();

  return res.status(200).json({
    success: true,
    data: formatUserSummary(receptionist),
  });
};

/**
 * DELETE /api/admin/receptionists/:id
 * Soft-deactivates a receptionist account via isActive = false.
 */
const deactivateReceptionist = async (req, res, next) => {
  const receptionist = await User.findOneAndUpdate(
    { _id: req.params.id, role: 'receptionist' },
    { $set: { isActive: false } },
    { returnDocument: 'after' }
  )
    .select('-passwordHash')
    .lean();

  if (!receptionist) {
    return next(new AppError('Receptionist not found.', 404));
  }

  return res.status(200).json({
    success: true,
    message: 'Receptionist deactivated successfully.',
    data: formatUserSummary(receptionist),
  });
};

// ============================================================================
// DEPARTMENTS
// ============================================================================

/**
 * GET /api/admin/departments
 */
const listDepartments = async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { search, isActive } = req.query;

  const filter = {};

  if (isActive === 'true' || isActive === 'false') {
    filter.isActive = isActive === 'true';
  }

  if (search && search.trim()) {
    const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { name: searchRegex },
      { code: searchRegex },
      { description: searchRegex },
      { floor: searchRegex },
    ];
  }

  const [departments, total] = await Promise.all([
    Department.find(filter)
      .sort({ name: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Department.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: departments,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

/**
 * POST /api/admin/departments
 */
const createDepartment = async (req, res, next) => {
  const { name, code, description, floor, isActive = true } = req.body;
  const trimmedName = name.trim();
  const normalizedCode = code.toUpperCase().trim();

  const existing = await Department.findOne({
    $or: [
      { code: normalizedCode },
      { name: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i') },
    ],
  })
    .select('_id')
    .lean();

  if (existing) {
    return next(new AppError('Department with this name or code already exists.', 409));
  }

  const department = await Department.create({
    name: trimmedName,
    code: normalizedCode,
    description: description ? description.trim() : undefined,
    floor: floor ? floor.trim() : undefined,
    isActive,
  });

  return res.status(201).json({
    success: true,
    data: department,
  });
};

module.exports = {
  createDoctor,
  listDoctors,
  getDoctorById,
  updateDoctor,
  deactivateDoctor,
  createReceptionist,
  listReceptionists,
  getReceptionistById,
  updateReceptionist,
  deactivateReceptionist,
  listDepartments,
  createDepartment,
};

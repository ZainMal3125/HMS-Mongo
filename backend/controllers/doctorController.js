const { Doctor, Department } = require('../models');
const AppError = require('../utils/AppError');

const DEPARTMENT_PROJECTION = 'name code floor';
const DOCTOR_SELF_USER_PROJECTION = 'email role fullName isActive lastLoginAt';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
};

/**
 * GET /api/doctors (admin, receptionist, patient)
 * DESIGN CHOICE (Referencing + Projection Hygiene):
 * Populates the referenced `departments` lookup document while excluding `userId`
 * so linked `users` metadata and `passwordHash` credentials are never exposed.
 */
const listDoctors = async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { departmentId, specialization, search, isAvailable } = req.query;

  const activeFilter = { $or: [{ isActive: true }, { isActive: { $exists: false } }] };
  const andConditions = [activeFilter];

  if (departmentId) {
    andConditions.push({ departmentId });
  }

  if (specialization && specialization.trim()) {
    andConditions.push({
      specialization: new RegExp(escapeRegex(specialization.trim()), 'i'),
    });
  }

  if (isAvailable === 'true' || isAvailable === 'false') {
    andConditions.push({ isAvailable: isAvailable === 'true' });
  }

  if (search && search.trim()) {
    const trimmedSearch = search.trim();
    const searchRegex = new RegExp(escapeRegex(trimmedSearch), 'i');
    const searchOr = [
      { firstName: searchRegex },
      { lastName: searchRegex },
      { specialization: searchRegex },
      { licenseNumber: searchRegex },
    ];

    const tokens = trimmedSearch.split(/\s+/).filter(Boolean);
    if (tokens.length > 1) {
      searchOr.push({
        $and: tokens.map((token) => {
          const tokenRegex = new RegExp(escapeRegex(token), 'i');
          return { $or: [{ firstName: tokenRegex }, { lastName: tokenRegex }] };
        }),
      });
    }

    andConditions.push({ $or: searchOr });
  }

  const filter = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };

  const [doctors, total] = await Promise.all([
    Doctor.find(filter)
      .select('-userId')
      .populate('departmentId', DEPARTMENT_PROJECTION)
      .sort({ firstName: 1, lastName: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Doctor.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: doctors,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

/**
 * GET /api/doctors/me (doctor only)
 * DESIGN CHOICE (Bounded Embedded Subdocument):
 * Returns the authenticated doctor's own profile along with their embedded
 * `weeklySchedule` array in a single document read (no extra schedule join).
 */
const getMyDoctorProfile = async (req, res, next) => {
  const lookup = req.user.refId ? { _id: req.user.refId } : { userId: req.user._id };

  const doctor = await Doctor.findOne(lookup)
    .populate('departmentId', DEPARTMENT_PROJECTION)
    .populate('userId', DOCTOR_SELF_USER_PROJECTION)
    .lean();

  if (!doctor) {
    return next(new AppError('Doctor profile not found.', 404));
  }

  if (doctor.isActive === false) {
    return next(new AppError('Doctor profile is deactivated.', 403));
  }

  return res.status(200).json({
    success: true,
    data: doctor,
  });
};

/**
 * GET /api/doctors/:id (admin, receptionist, patient)
 * Returns an active doctor's directory profile including embedded `weeklySchedule`,
 * while hiding linked `users` / `passwordHash` fields.
 */
const getDoctorById = async (req, res, next) => {
  const doctor = await Doctor.findOne({
    _id: req.params.id,
    $or: [{ isActive: true }, { isActive: { $exists: false } }],
  })
    .select('-userId')
    .populate('departmentId', DEPARTMENT_PROJECTION)
    .lean();

  if (!doctor) {
    return next(new AppError('Doctor not found.', 404));
  }

  return res.status(200).json({
    success: true,
    data: doctor,
  });
};

/**
 * GET /api/departments (any authenticated user)
 * DESIGN CHOICE (Master Lookup Collection):
 * Returns active departments from the low-cardinality `departments` lookup
 * collection for filters, booking dropdowns, and directory views.
 */
const listDepartments = async (req, res) => {
  const activeFilter = { $or: [{ isActive: true }, { isActive: { $exists: false } }] };
  let filter = activeFilter;

  if (req.query.search && req.query.search.trim()) {
    const searchRegex = new RegExp(escapeRegex(req.query.search.trim()), 'i');
    filter = {
      $and: [
        activeFilter,
        {
          $or: [
            { name: searchRegex },
            { code: searchRegex },
            { floor: searchRegex },
          ],
        },
      ],
    };
  }

  const departments = await Department.find(filter)
    .select('name code description floor isActive')
    .sort({ name: 1 })
    .lean();

  return res.status(200).json({
    success: true,
    data: departments,
  });
};

module.exports = {
  listDoctors,
  getMyDoctorProfile,
  getDoctorById,
  listDepartments,
};

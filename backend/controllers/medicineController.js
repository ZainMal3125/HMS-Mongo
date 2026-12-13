const { Medicine } = require('../models');
const AppError = require('../utils/AppError');

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DEFAULT_EXPIRING_DAYS = 30;

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
};

const roundCurrency = (value) => Number(Number(value).toFixed(2));

const sanitizeNullableString = (value) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
};

const isDuplicateNameError = (err) =>
  err?.code === 11000 &&
  (Boolean(err.keyPattern?.name) || err.keyValue?.name !== undefined);

const getCriticalityScore = (medicine) => {
  if (medicine.stock === 0) return -1;
  if (medicine.reorderLevel === 0) return 1;
  return medicine.stock / medicine.reorderLevel;
};

/**
 * GET /api/medicines (admin, receptionist, doctor; patient receives 403)
 * Lists pharmacy medicines with search (name/genericName/category), pagination,
 * and filters for `expired`, `inStock`, `category`, and `isActive`.
 */
const listMedicines = async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { search, category, expired, inStock, isActive = 'true' } = req.query;

  const filter = {};
  const now = new Date();

  if (isActive === 'true') {
    filter.isActive = true;
  } else if (isActive === 'false') {
    filter.isActive = false;
  }

  if (category && category.trim()) {
    filter.category = new RegExp(`^${escapeRegex(category.trim())}$`, 'i');
  }

  if (expired === 'true') {
    filter.expiryDate = { $lte: now };
  } else if (expired === 'false') {
    filter.expiryDate = { $gt: now };
  }

  if (inStock === 'true') {
    filter.stock = { $gt: 0 };
  } else if (inStock === 'false') {
    filter.stock = 0;
  }

  if (search && search.trim()) {
    const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { name: searchRegex },
      { genericName: searchRegex },
      { category: searchRegex },
    ];
  }

  const [medicines, total] = await Promise.all([
    Medicine.find(filter)
      .sort({ name: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Medicine.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: medicines,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

/**
 * GET /api/medicines/low-stock (admin, receptionist)
 * Finds active medicines where `stock <= reorderLevel`, sorted by most critical.
 * Uses a constant upper bound (`stock <= maxReorder`) derived from the catalog so
 * MongoDB performs an IXSCAN on the `{ stock: 1, reorderLevel: 1 }` index before
 * evaluating the field-to-field `$expr` check.
 */
const getLowStockMedicines = async (req, res) => {
  const reorderAgg = await Medicine.aggregate([
    { $match: { isActive: true } },
    { $group: { _id: null, maxReorder: { $max: '$reorderLevel' } } },
  ]);

  if (reorderAgg.length === 0 || reorderAgg[0].maxReorder === null) {
    return res.status(200).json({
      success: true,
      count: 0,
      data: [],
    });
  }

  const maxReorder = reorderAgg[0].maxReorder;
  const medicines = await Medicine.find({
    isActive: true,
    stock: { $lte: maxReorder },
    $expr: { $lte: ['$stock', '$reorderLevel'] },
  })
    .hint({ stock: 1, reorderLevel: 1 })
    .lean();

  medicines.sort((a, b) => {
    const scoreDiff = getCriticalityScore(a) - getCriticalityScore(b);
    if (scoreDiff !== 0) return scoreDiff;

    if (a.stock !== b.stock) return a.stock - b.stock;

    const deficitDiff = (b.reorderLevel - b.stock) - (a.reorderLevel - a.stock);
    if (deficitDiff !== 0) return deficitDiff;

    return a.name.localeCompare(b.name);
  });

  return res.status(200).json({
    success: true,
    count: medicines.length,
    data: medicines,
  });
};

/**
 * GET /api/medicines/expiring?days=30 (admin, receptionist)
 * Returns active medicines expiring within N days (default 30) using the
 * `{ expiryDate: 1 }` index for both the range scan and chronological sort.
 */
const getExpiringMedicines = async (req, res) => {
  const days = req.query.days !== undefined ? Number(req.query.days) : DEFAULT_EXPIRING_DAYS;
  const includeExpired = req.query.includeExpired === 'true';

  const now = new Date();
  const cutoff = new Date(now.getTime() + days * MS_PER_DAY);
  const expiryDateFilter = includeExpired ? { $lte: cutoff } : { $gte: now, $lte: cutoff };

  const medicines = await Medicine.find({
    isActive: true,
    expiryDate: expiryDateFilter,
  })
    .sort({ expiryDate: 1 })
    .hint({ expiryDate: 1 })
    .lean();

  return res.status(200).json({
    success: true,
    days,
    count: medicines.length,
    data: medicines,
  });
};

/**
 * GET /api/medicines/:id (admin, receptionist, doctor)
 */
const getMedicineById = async (req, res, next) => {
  const medicine = await Medicine.findById(req.params.id).lean();
  if (!medicine) {
    return next(new AppError('Medicine not found.', 404));
  }

  return res.status(200).json({
    success: true,
    data: medicine,
  });
};

/**
 * POST /api/medicines (admin only)
 * Creates a new pharmacy inventory record respecting Mongoose and MongoDB
 * `$jsonSchema` constraints (`unit` non-empty string, integer `stock`/`reorderLevel`).
 */
const createMedicine = async (req, res, next) => {
  const {
    name,
    genericName,
    category,
    unit,
    stock,
    price,
    expiryDate,
    reorderLevel,
    isActive,
  } = req.body;

  const trimmedName = name.trim();
  const existing = await Medicine.exists({ name: trimmedName });
  if (existing) {
    return next(new AppError('A medicine with this name already exists.', 409));
  }

  const payload = {
    name: trimmedName,
    stock: Number(stock),
    price: roundCurrency(price),
    expiryDate: new Date(expiryDate),
    reorderLevel: reorderLevel !== undefined ? Number(reorderLevel) : 10,
    isActive: isActive !== undefined ? Boolean(isActive) : true,
  };

  if (genericName !== undefined) {
    payload.genericName = sanitizeNullableString(genericName);
  }
  if (category !== undefined) {
    payload.category = sanitizeNullableString(category);
  }
  if (unit !== undefined) {
    payload.unit = unit.trim();
  }

  try {
    const created = await Medicine.create(payload);
    return res.status(201).json({
      success: true,
      data: created.toObject(),
    });
  } catch (err) {
    if (isDuplicateNameError(err)) {
      return next(new AppError('A medicine with this name already exists.', 409));
    }
    throw err;
  }
};

/**
 * PUT /api/medicines/:id (admin only)
 * Updates whitelisted fields on an existing medicine record.
 */
const updateMedicine = async (req, res, next) => {
  const medicine = await Medicine.findById(req.params.id);
  if (!medicine) {
    return next(new AppError('Medicine not found.', 404));
  }

  const {
    name,
    genericName,
    category,
    unit,
    stock,
    price,
    expiryDate,
    reorderLevel,
    isActive,
  } = req.body;

  if (name !== undefined) medicine.name = name.trim();
  if (genericName !== undefined) medicine.genericName = sanitizeNullableString(genericName);
  if (category !== undefined) medicine.category = sanitizeNullableString(category);
  if (unit !== undefined) medicine.unit = unit.trim();
  if (stock !== undefined) medicine.stock = Number(stock);
  if (price !== undefined) medicine.price = roundCurrency(price);
  if (expiryDate !== undefined) medicine.expiryDate = new Date(expiryDate);
  if (reorderLevel !== undefined) medicine.reorderLevel = Number(reorderLevel);
  if (isActive !== undefined) medicine.isActive = Boolean(isActive);

  try {
    await medicine.save();
    return res.status(200).json({
      success: true,
      data: medicine.toObject(),
    });
  } catch (err) {
    if (isDuplicateNameError(err)) {
      return next(new AppError('A medicine with this name already exists.', 409));
    }
    throw err;
  }
};

/**
 * PATCH /api/medicines/:id/restock (admin only)
 * Atomically increments medicine stock via MongoDB `$inc` so concurrent restocks
 * never lose updates.
 */
const restockMedicine = async (req, res, next) => {
  const quantity = Number(req.body.quantity);

  const updated = await Medicine.findOneAndUpdate(
    { _id: req.params.id, isActive: true },
    { $inc: { stock: quantity } },
    { new: true, runValidators: true }
  ).lean();

  if (!updated) {
    const existing = await Medicine.findById(req.params.id).select('_id isActive').lean();
    if (!existing) {
      return next(new AppError('Medicine not found.', 404));
    }
    return next(new AppError('Cannot restock a deactivated medicine.', 409));
  }

  return res.status(200).json({
    success: true,
    data: updated,
  });
};

/**
 * DELETE /api/medicines/:id (admin only)
 * Soft-deletes a medicine by setting `isActive: false` while preserving historical
 * prescription and invoice `medicineId` references.
 */
const deleteMedicine = async (req, res, next) => {
  const medicine = await Medicine.findByIdAndUpdate(
    req.params.id,
    { $set: { isActive: false } },
    { new: true, runValidators: true }
  ).lean();

  if (!medicine) {
    return next(new AppError('Medicine not found.', 404));
  }

  return res.status(200).json({
    success: true,
    message: 'Medicine deactivated successfully.',
    data: medicine,
  });
};

module.exports = {
  listMedicines,
  getLowStockMedicines,
  getExpiringMedicines,
  getMedicineById,
  createMedicine,
  updateMedicine,
  restockMedicine,
  deleteMedicine,
};

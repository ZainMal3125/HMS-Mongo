const { Appointment, MedicalRecord, Patient } = require('../models');
const AppError = require('../utils/AppError');

const RECORD_CREATE_APPOINTMENT_STATUSES = ['confirmed', 'completed'];
const MAX_PRESCRIPTIONS = 30;
const MAX_LAB_ORDERS = 25;

const PATIENT_PROJECTION = 'mrn firstName lastName dob gender bloodGroup phone allergies';
const DOCTOR_PROJECTION = 'firstName lastName specialization departmentId';
const DEPARTMENT_PROJECTION = 'name code floor';
const APPOINTMENT_PROJECTION = 'date timeSlot status reason';

const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
};

const toUtcDayStart = (value) => {
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 0, 0, 0, 0)
  );
};

const toUtcDayEnd = (value) => {
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 23, 59, 59, 999)
  );
};

const sanitizeOptionalString = (value) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
};

const sanitizeVitals = (vitals = {}) => {
  const cleaned = {};
  if (vitals.bloodPressure !== undefined) {
    cleaned.bloodPressure = sanitizeOptionalString(vitals.bloodPressure);
  }
  if (vitals.heartRate !== undefined) {
    cleaned.heartRate = vitals.heartRate === null ? null : Number(vitals.heartRate);
  }
  if (vitals.temperatureC !== undefined) {
    cleaned.temperatureC = vitals.temperatureC === null ? null : Number(vitals.temperatureC);
  }
  if (vitals.weightKg !== undefined) {
    cleaned.weightKg = vitals.weightKg === null ? null : Number(vitals.weightKg);
  }
  return cleaned;
};

const sanitizePrescriptions = (items = []) =>
  items.map((item) => {
    const entry = {
      medicineId: item.medicineId || null,
      medicineName: item.medicineName.trim(),
      dosage: item.dosage.trim(),
      frequency: item.frequency.trim(),
      durationDays: Number(item.durationDays),
    };
    if (item.instructions !== undefined) {
      entry.instructions = sanitizeOptionalString(item.instructions);
    }
    return entry;
  });

const sanitizeLabOrders = (items = []) =>
  items.map((item) => {
    const entry = {
      testName: item.testName.trim(),
      priority: item.priority || 'routine',
      status: item.status || 'ordered',
      orderedAt: item.orderedAt ? new Date(item.orderedAt) : new Date(),
    };
    if (item.resultSummary !== undefined) {
      entry.resultSummary = sanitizeOptionalString(item.resultSummary);
    }
    return entry;
  });

const fetchPopulatedRecord = async (recordId) =>
  MedicalRecord.findById(recordId)
    .populate('patientId', PATIENT_PROJECTION)
    .populate({
      path: 'doctorId',
      select: DOCTOR_PROJECTION,
      populate: { path: 'departmentId', select: DEPARTMENT_PROJECTION },
    })
    .populate('appointmentId', APPOINTMENT_PROJECTION)
    .lean();

const assertLinkedProfile = (user, roleLabel) => {
  if (!user.refId) {
    throw new AppError(`Access denied. ${roleLabel} profile is not linked.`, 403);
  }
};

/**
 * POST /api/records (doctor only)
 * DESIGN CHOICE (Referencing + Bounded Embedded Clinical Subdocuments):
 * Creates one clinical encounter record per confirmed/completed appointment belonging
 * to the authenticated doctor. `patientId` and `doctorId` are always derived from
 * the Appointment document (never from req.body) to prevent cross-tenant spoofing.
 */
const createMedicalRecord = async (req, res, next) => {
  assertLinkedProfile(req.user, 'Doctor');

  const {
    appointmentId,
    visitDate,
    chiefComplaint,
    diagnosis,
    diagnosisCode,
    vitals,
    prescriptions = [],
    labOrders = [],
    followUpDate,
    notes,
  } = req.body;

  const appointment = await Appointment.findById(appointmentId)
    .select('patientId doctorId status date')
    .lean();

  if (!appointment) {
    return next(new AppError('Appointment not found.', 404));
  }

  if (appointment.doctorId.toString() !== req.user.refId) {
    return next(
      new AppError(
        'Access denied. You can only create medical records for your own appointments.',
        403
      )
    );
  }

  if (!RECORD_CREATE_APPOINTMENT_STATUSES.includes(appointment.status)) {
    return next(
      new AppError(
        `Medical records can only be created for confirmed or completed appointments (current status: '${appointment.status}').`,
        409
      )
    );
  }

  const duplicate = await MedicalRecord.exists({ appointmentId: appointment._id });
  if (duplicate) {
    return next(
      new AppError('A medical record already exists for this appointment.', 409)
    );
  }

  const payload = {
    patientId: appointment.patientId,
    doctorId: appointment.doctorId,
    appointmentId: appointment._id,
    visitDate: visitDate ? new Date(visitDate) : new Date(),
    diagnosis: diagnosis.trim(),
    vitals: vitals ? sanitizeVitals(vitals) : {},
    prescriptions: sanitizePrescriptions(prescriptions || []),
    labOrders: sanitizeLabOrders(labOrders || []),
  };

  if (chiefComplaint !== undefined) {
    payload.chiefComplaint = sanitizeOptionalString(chiefComplaint);
  }
  if (diagnosisCode !== undefined) {
    const cleanedCode = sanitizeOptionalString(diagnosisCode);
    payload.diagnosisCode = cleanedCode ? cleanedCode.toUpperCase() : null;
  }
  if (followUpDate !== undefined) {
    payload.followUpDate = followUpDate ? new Date(followUpDate) : null;
  }
  if (notes !== undefined) {
    payload.notes = sanitizeOptionalString(notes);
  }

  let created;
  try {
    created = await MedicalRecord.create(payload);
  } catch (err) {
    if (err.code === 11000) {
      return next(
        new AppError('A medical record already exists for this appointment.', 409)
      );
    }
    throw err;
  }

  const record = await fetchPopulatedRecord(created._id);

  return res.status(201).json({
    success: true,
    data: record,
  });
};

/**
 * PUT /api/records/:id (doctor only, own record)
 * Updates clinical details (`diagnosis`, `notes`, `vitals`, etc.) and supports
 * replacing or pushing embedded `prescriptions` and `labOrders` within schema bounds.
 */
const updateMedicalRecord = async (req, res, next) => {
  assertLinkedProfile(req.user, 'Doctor');

  const record = await MedicalRecord.findById(req.params.id);
  if (!record) {
    return next(new AppError('Medical record not found.', 404));
  }

  if (record.doctorId.toString() !== req.user.refId) {
    return next(
      new AppError('Access denied. You can only update medical records you wrote.', 403)
    );
  }

  const {
    visitDate,
    chiefComplaint,
    diagnosis,
    diagnosisCode,
    vitals,
    prescriptions,
    addPrescriptions,
    pushPrescriptions,
    prescriptionsMode,
    labOrders,
    addLabOrders,
    pushLabOrders,
    labOrdersMode,
    followUpDate,
    notes,
  } = req.body;

  if (visitDate !== undefined) {
    record.visitDate = new Date(visitDate);
  }
  if (chiefComplaint !== undefined) {
    record.chiefComplaint = sanitizeOptionalString(chiefComplaint);
  }
  if (diagnosis !== undefined) {
    record.diagnosis = diagnosis.trim();
  }
  if (diagnosisCode !== undefined) {
    const cleanedCode = sanitizeOptionalString(diagnosisCode);
    record.diagnosisCode = cleanedCode ? cleanedCode.toUpperCase() : null;
  }
  if (followUpDate !== undefined) {
    record.followUpDate = followUpDate ? new Date(followUpDate) : null;
  }
  if (notes !== undefined) {
    record.notes = sanitizeOptionalString(notes);
  }

  if (vitals !== undefined) {
    const existingVitals = record.vitals ? record.vitals.toObject() : {};
    record.vitals = {
      ...existingVitals,
      ...sanitizeVitals(vitals),
    };
  }

  if (prescriptions !== undefined) {
    const sanitized = sanitizePrescriptions(prescriptions);
    if (prescriptionsMode === 'push') {
      if (record.prescriptions.length + sanitized.length > MAX_PRESCRIPTIONS) {
        return next(
          new AppError(`A single visit cannot exceed ${MAX_PRESCRIPTIONS} prescriptions.`, 400)
        );
      }
      record.prescriptions.push(...sanitized);
    } else {
      if (sanitized.length > MAX_PRESCRIPTIONS) {
        return next(
          new AppError(`A single visit cannot exceed ${MAX_PRESCRIPTIONS} prescriptions.`, 400)
        );
      }
      record.prescriptions = sanitized;
    }
  }

  const pushedRx = addPrescriptions || pushPrescriptions;
  if (pushedRx !== undefined) {
    const sanitized = sanitizePrescriptions(pushedRx);
    if (record.prescriptions.length + sanitized.length > MAX_PRESCRIPTIONS) {
      return next(
        new AppError(`A single visit cannot exceed ${MAX_PRESCRIPTIONS} prescriptions.`, 400)
      );
    }
    record.prescriptions.push(...sanitized);
  }

  if (labOrders !== undefined) {
    const sanitized = sanitizeLabOrders(labOrders);
    if (labOrdersMode === 'push') {
      if (record.labOrders.length + sanitized.length > MAX_LAB_ORDERS) {
        return next(
          new AppError(`A single visit cannot exceed ${MAX_LAB_ORDERS} lab orders.`, 400)
        );
      }
      record.labOrders.push(...sanitized);
    } else {
      if (sanitized.length > MAX_LAB_ORDERS) {
        return next(
          new AppError(`A single visit cannot exceed ${MAX_LAB_ORDERS} lab orders.`, 400)
        );
      }
      record.labOrders = sanitized;
    }
  }

  const pushedLabs = addLabOrders || pushLabOrders;
  if (pushedLabs !== undefined) {
    const sanitized = sanitizeLabOrders(pushedLabs);
    if (record.labOrders.length + sanitized.length > MAX_LAB_ORDERS) {
      return next(
        new AppError(`A single visit cannot exceed ${MAX_LAB_ORDERS} lab orders.`, 400)
      );
    }
    record.labOrders.push(...sanitized);
  }

  await record.save();
  const updated = await fetchPopulatedRecord(record._id);

  return res.status(200).json({
    success: true,
    data: updated,
  });
};

/**
 * GET /api/records (admin, doctor, patient; receptionist receives 403)
 * - doctor: only records he wrote (optional patientId + date range + pagination)
 * - patient: only his own records (optional date range + pagination)
 * - admin: all records (optional patientId, doctorId, date range + pagination)
 */
const listMedicalRecords = async (req, res, next) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { patientId, doctorId, date, startDate, endDate, dateFrom, dateTo } = req.query;

  const filter = {};

  if (req.user.role === 'doctor') {
    assertLinkedProfile(req.user, 'Doctor');
    filter.doctorId = req.user.refId;
    if (patientId) filter.patientId = patientId;
  } else if (req.user.role === 'patient') {
    assertLinkedProfile(req.user, 'Patient');
    filter.patientId = req.user.refId;
    if (doctorId) filter.doctorId = doctorId;
  } else {
    if (patientId) filter.patientId = patientId;
    if (doctorId) filter.doctorId = doctorId;
  }

  if (date) {
    const dayStart = toUtcDayStart(date);
    const dayEnd = toUtcDayEnd(date);
    if (!dayStart || !dayEnd) {
      return next(new AppError('Invalid date filter.', 400));
    }
    filter.visitDate = { $gte: dayStart, $lte: dayEnd };
  } else {
    const fromValue = startDate || dateFrom;
    const toValue = endDate || dateTo;
    if (fromValue || toValue) {
      const range = {};
      if (fromValue) {
        const fromDate = toUtcDayStart(fromValue);
        if (!fromDate) return next(new AppError('Invalid startDate filter.', 400));
        range.$gte = fromDate;
      }
      if (toValue) {
        const toDate = toUtcDayEnd(toValue);
        if (!toDate) return next(new AppError('Invalid endDate filter.', 400));
        range.$lte = toDate;
      }
      if (range.$gte && range.$lte && range.$gte > range.$lte) {
        return next(new AppError('startDate cannot be after endDate.', 400));
      }
      filter.visitDate = range;
    }
  }

  const [records, total] = await Promise.all([
    MedicalRecord.find(filter)
      .populate('patientId', PATIENT_PROJECTION)
      .populate({
        path: 'doctorId',
        select: DOCTOR_PROJECTION,
        populate: { path: 'departmentId', select: DEPARTMENT_PROJECTION },
      })
      .populate('appointmentId', APPOINTMENT_PROJECTION)
      .sort({ visitDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    MedicalRecord.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: records,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

/**
 * GET /api/records/:id (admin, doctor, patient; receptionist receives 403)
 * Enforces ownership: doctor sees only records he wrote; patient sees only his own.
 */
const getMedicalRecordById = async (req, res, next) => {
  const record = await fetchPopulatedRecord(req.params.id);
  if (!record) {
    return next(new AppError('Medical record not found.', 404));
  }

  if (req.user.role === 'doctor') {
    assertLinkedProfile(req.user, 'Doctor');
    const recordDoctorId = record.doctorId?._id?.toString() || record.doctorId?.toString();
    if (recordDoctorId !== req.user.refId) {
      return next(
        new AppError('Access denied. You can only view medical records you wrote.', 403)
      );
    }
  } else if (req.user.role === 'patient') {
    assertLinkedProfile(req.user, 'Patient');
    const recordPatientId = record.patientId?._id?.toString() || record.patientId?.toString();
    if (recordPatientId !== req.user.refId) {
      return next(
        new AppError('Access denied. You can only view your own medical records.', 403)
      );
    }
  }

  return res.status(200).json({
    success: true,
    data: record,
  });
};

/**
 * GET /api/records/patient/:patientId/history (admin, doctor with appointment, patient self)
 * Returns the patient's chronological medical history using the `(patientId, visitDate)` index.
 */
const getPatientHistory = async (req, res, next) => {
  const { patientId } = req.params;

  if (req.user.role === 'patient') {
    assertLinkedProfile(req.user, 'Patient');
    if (req.user.refId !== patientId) {
      return next(
        new AppError('Access denied. You can only view your own medical history.', 403)
      );
    }
  }

  const patient = await Patient.findById(patientId).select(PATIENT_PROJECTION).lean();
  if (!patient) {
    return next(new AppError('Patient not found.', 404));
  }

  if (req.user.role === 'doctor') {
    assertLinkedProfile(req.user, 'Doctor');
    const hasAppointment = await Appointment.exists({
      doctorId: req.user.refId,
      patientId,
      status: { $ne: 'cancelled' },
    });

    if (!hasAppointment) {
      return next(
        new AppError(
          'Access denied. You can only view history for patients with whom you have an appointment.',
          403
        )
      );
    }
  }

  const records = await MedicalRecord.find({ patientId })
    .populate({
      path: 'doctorId',
      select: DOCTOR_PROJECTION,
      populate: { path: 'departmentId', select: DEPARTMENT_PROJECTION },
    })
    .populate('appointmentId', APPOINTMENT_PROJECTION)
    .sort({ visitDate: 1, createdAt: 1 })
    .lean();

  return res.status(200).json({
    success: true,
    patient,
    count: records.length,
    data: records,
  });
};

module.exports = {
  createMedicalRecord,
  updateMedicalRecord,
  listMedicalRecords,
  getMedicalRecordById,
  getPatientHistory,
};

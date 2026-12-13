const { Appointment, Doctor, Patient } = require('../models');
const AppError = require('../utils/AppError');

const ACTIVE_SLOT_STATUSES = ['requested', 'confirmed'];
const UTC_DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * DESIGN CHOICE (Explicit State Machine):
 * Enforces deterministic lifecycle transitions at the controller layer while the
 * MongoDB partial unique index (`unique_active_doctor_slot_idx`) automatically
 * releases `(doctorId, date, timeSlot)` once status leaves `requested`/`confirmed`.
 */
const STATUS_TRANSITIONS = Object.freeze({
  requested: ['confirmed', 'cancelled'],
  confirmed: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
});

const PATIENT_PROJECTION = 'mrn firstName lastName phone gender bloodGroup';
const DOCTOR_PROJECTION = 'firstName lastName specialization departmentId fee';
const DEPARTMENT_PROJECTION = 'name code floor';
const USER_PROJECTION = 'fullName role email';

const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
};

const toUtcMidnight = (value) => {
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate())
  );
};

/**
 * Expands a doctor's embedded `weeklySchedule` shifts for a specific UTC date
 * into sorted unique `HH:mm` slot strings.
 */
const getScheduledSlotsForDate = (weeklySchedule = [], utcDate) => {
  const dayName = UTC_DAY_NAMES[utcDate.getUTCDay()];
  const slotSet = new Set();

  for (const shift of weeklySchedule) {
    if (shift.day !== dayName) continue;
    const [startH, startM] = shift.start.split(':').map(Number);
    const [endH, endM] = shift.end.split(':').map(Number);
    const slotMinutes = Number(shift.slotMinutes) || 30;
    let current = startH * 60 + startM;
    const endTotal = endH * 60 + endM;

    while (current + slotMinutes <= endTotal) {
      const hh = String(Math.floor(current / 60)).padStart(2, '0');
      const mm = String(current % 60).padStart(2, '0');
      slotSet.add(`${hh}:${mm}`);
      current += slotMinutes;
    }
  }

  return {
    dayName,
    slots: Array.from(slotSet).sort(),
  };
};

const assertValidTransition = (currentStatus, targetStatus) => {
  const allowed = STATUS_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(targetStatus)) {
    throw new AppError(
      `Cannot transition appointment from '${currentStatus}' to '${targetStatus}'.`,
      409
    );
  }
};

const validateDoctorAndSlot = async (doctorId, utcDate, timeSlot) => {
  const doctor = await Doctor.findById(doctorId)
    .select('isActive isAvailable weeklySchedule')
    .lean();

  if (!doctor) {
    throw new AppError('Doctor not found.', 404);
  }
  if (doctor.isActive === false || !doctor.isAvailable) {
    throw new AppError('Selected doctor is currently unavailable for appointments.', 400);
  }

  const { dayName, slots } = getScheduledSlotsForDate(doctor.weeklySchedule, utcDate);
  if (slots.length === 0) {
    throw new AppError(`Doctor has no scheduled shifts on ${dayName}.`, 400);
  }
  if (!slots.includes(timeSlot)) {
    throw new AppError(
      `Time slot ${timeSlot} is not within the doctor's ${dayName} schedule.`,
      400
    );
  }

  return doctor;
};

const fetchPopulatedAppointment = async (appointmentId) =>
  Appointment.findById(appointmentId)
    .populate('patientId', PATIENT_PROJECTION)
    .populate({
      path: 'doctorId',
      select: DOCTOR_PROJECTION,
      populate: { path: 'departmentId', select: DEPARTMENT_PROJECTION },
    })
    .populate('cancelledBy', USER_PROJECTION)
    .lean();

const findAppointmentOrFail = async (appointmentId) => {
  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) {
    throw new AppError('Appointment not found.', 404);
  }
  return appointment;
};

const saveWithSlotConflictCheck = async (work) => {
  try {
    return await work();
  } catch (err) {
    if (err.code === 11000) {
      throw new AppError(
        'This time slot is already booked for the selected doctor and date.',
        409
      );
    }
    throw err;
  }
};

/**
 * POST /api/appointments (patient only)
 * Requests an appointment for the authenticated patient (`req.user.refId`).
 * Relies on the partial unique compound index on `(doctorId, date, timeSlot)`
 * for active statuses to prevent concurrent double-booking atomically.
 */
const requestAppointment = async (req, res, next) => {
  if (!req.user.refId) {
    return next(new AppError('Access denied. Patient profile is not linked.', 403));
  }

  const patientExists = await Patient.exists({ _id: req.user.refId });
  if (!patientExists) {
    return next(new AppError('Linked patient profile not found.', 404));
  }

  const { doctorId, date, timeSlot, reason } = req.body;
  const normalizedDate = toUtcMidnight(date);
  if (!normalizedDate) {
    return next(new AppError('Invalid appointment date.', 400));
  }

  await validateDoctorAndSlot(doctorId, normalizedDate, timeSlot);

  const created = await saveWithSlotConflictCheck(() =>
    Appointment.create({
      patientId: req.user.refId,
      doctorId,
      date: normalizedDate,
      timeSlot,
      reason: reason.trim(),
      status: 'requested',
    })
  );

  const appointment = await fetchPopulatedAppointment(created._id);

  return res.status(201).json({
    success: true,
    data: appointment,
  });
};

/**
 * GET /api/appointments/available-slots?doctorId=&date= (patient, receptionist)
 * Computes open slots from the doctor's embedded `weeklySchedule` minus active
 * (`requested`, `confirmed`) appointments on that UTC date.
 */
const getAvailableSlots = async (req, res, next) => {
  const { doctorId, date } = req.query;
  const normalizedDate = toUtcMidnight(date);
  if (!normalizedDate) {
    return next(new AppError('Invalid date parameter.', 400));
  }

  const doctor = await Doctor.findById(doctorId)
    .select('firstName lastName specialization weeklySchedule isAvailable isActive')
    .lean();

  if (!doctor) {
    return next(new AppError('Doctor not found.', 404));
  }

  const { dayName, slots: scheduledSlots } = getScheduledSlotsForDate(
    doctor.weeklySchedule,
    normalizedDate
  );

  const doctorAvailable = doctor.isActive !== false && doctor.isAvailable;
  if (!doctorAvailable || scheduledSlots.length === 0) {
    return res.status(200).json({
      success: true,
      data: {
        doctorId: doctor._id,
        date: normalizedDate.toISOString().slice(0, 10),
        day: dayName,
        isAvailable: doctorAvailable,
        scheduledSlots,
        bookedSlots: [],
        availableSlots: [],
      },
    });
  }

  const activeAppointments = await Appointment.find({
    doctorId,
    date: normalizedDate,
    status: { $in: ACTIVE_SLOT_STATUSES },
  })
    .select('timeSlot')
    .lean();

  const bookedSlots = activeAppointments.map((appt) => appt.timeSlot).sort();
  const bookedSet = new Set(bookedSlots);
  const availableSlots = scheduledSlots.filter((slot) => !bookedSet.has(slot));

  return res.status(200).json({
    success: true,
    data: {
      doctorId: doctor._id,
      date: normalizedDate.toISOString().slice(0, 10),
      day: dayName,
      isAvailable: doctorAvailable,
      scheduledSlots,
      bookedSlots,
      availableSlots,
    },
  });
};

/**
 * GET /api/appointments
 * - admin, receptionist: all appointments with optional filters & pagination
 * - doctor: only appointments belonging to `req.user.refId`
 * - patient: only appointments belonging to `req.user.refId`
 */
const listAppointments = async (req, res, next) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { status, doctorId, patientId, date, startDate, endDate, dateFrom, dateTo } = req.query;

  const filter = {};

  if (req.user.role === 'doctor') {
    if (!req.user.refId) {
      return next(new AppError('Access denied. Doctor profile is not linked.', 403));
    }
    filter.doctorId = req.user.refId;
    if (patientId) filter.patientId = patientId;
  } else if (req.user.role === 'patient') {
    if (!req.user.refId) {
      return next(new AppError('Access denied. Patient profile is not linked.', 403));
    }
    filter.patientId = req.user.refId;
    if (doctorId) filter.doctorId = doctorId;
  } else {
    if (doctorId) filter.doctorId = doctorId;
    if (patientId) filter.patientId = patientId;
  }

  if (status) {
    filter.status = status;
  }

  if (date) {
    const exactDate = toUtcMidnight(date);
    if (!exactDate) {
      return next(new AppError('Invalid date filter.', 400));
    }
    filter.date = exactDate;
  } else {
    const fromValue = startDate || dateFrom;
    const toValue = endDate || dateTo;
    if (fromValue || toValue) {
      const range = {};
      if (fromValue) {
        const fromDate = toUtcMidnight(fromValue);
        if (!fromDate) return next(new AppError('Invalid startDate filter.', 400));
        range.$gte = fromDate;
      }
      if (toValue) {
        const toDate = toUtcMidnight(toValue);
        if (!toDate) return next(new AppError('Invalid endDate filter.', 400));
        range.$lte = toDate;
      }
      if (range.$gte && range.$lte && range.$gte > range.$lte) {
        return next(new AppError('startDate cannot be after endDate.', 400));
      }
      filter.date = range;
    }
  }

  const [appointments, total] = await Promise.all([
    Appointment.find(filter)
      .populate('patientId', PATIENT_PROJECTION)
      .populate({
        path: 'doctorId',
        select: DOCTOR_PROJECTION,
        populate: { path: 'departmentId', select: DEPARTMENT_PROJECTION },
      })
      .populate('cancelledBy', USER_PROJECTION)
      .sort({ date: -1, timeSlot: 1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Appointment.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: appointments,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

/**
 * GET /api/appointments/:id
 * Enforces the same ownership rule as listAppointments.
 */
const getAppointmentById = async (req, res, next) => {
  const existing = await findAppointmentOrFail(req.params.id);

  if (req.user.role === 'doctor') {
    if (!req.user.refId || existing.doctorId.toString() !== req.user.refId) {
      return next(new AppError('Access denied. You can only view your own appointments.', 403));
    }
  } else if (req.user.role === 'patient') {
    if (!req.user.refId || existing.patientId.toString() !== req.user.refId) {
      return next(new AppError('Access denied. You can only view your own appointments.', 403));
    }
  }

  const appointment = await fetchPopulatedAppointment(existing._id);

  return res.status(200).json({
    success: true,
    data: appointment,
  });
};

/**
 * PATCH /api/appointments/:id/confirm (receptionist only)
 */
const confirmAppointment = async (req, res) => {
  const appointment = await findAppointmentOrFail(req.params.id);
  assertValidTransition(appointment.status, 'confirmed');

  appointment.status = 'confirmed';
  if (req.body.notes !== undefined) {
    appointment.notes = req.body.notes ? req.body.notes.trim() : null;
  }

  await appointment.save();
  const updated = await fetchPopulatedAppointment(appointment._id);

  return res.status(200).json({
    success: true,
    data: updated,
  });
};

/**
 * PATCH /api/appointments/:id/reschedule (receptionist only)
 * Updates date and/or timeSlot for active (`requested` or `confirmed`) appointments,
 * validating the new slot against the doctor's schedule and the partial unique index.
 */
const rescheduleAppointment = async (req, res, next) => {
  const appointment = await findAppointmentOrFail(req.params.id);

  if (!ACTIVE_SLOT_STATUSES.includes(appointment.status)) {
    return next(
      new AppError(
        `Cannot reschedule an appointment with status '${appointment.status}'.`,
        409
      )
    );
  }

  const targetDate = req.body.date !== undefined ? toUtcMidnight(req.body.date) : appointment.date;
  if (!targetDate) {
    return next(new AppError('Invalid appointment date.', 400));
  }
  const targetSlot = req.body.timeSlot !== undefined ? req.body.timeSlot : appointment.timeSlot;

  await validateDoctorAndSlot(appointment.doctorId, targetDate, targetSlot);

  appointment.date = targetDate;
  appointment.timeSlot = targetSlot;
  if (req.body.notes !== undefined) {
    appointment.notes = req.body.notes ? req.body.notes.trim() : null;
  }

  await saveWithSlotConflictCheck(() => appointment.save());
  const updated = await fetchPopulatedAppointment(appointment._id);

  return res.status(200).json({
    success: true,
    data: updated,
  });
};

/**
 * PATCH /api/appointments/:id/complete (doctor only, own appointment, confirmed -> completed)
 */
const completeAppointment = async (req, res, next) => {
  const appointment = await findAppointmentOrFail(req.params.id);

  if (!req.user.refId || appointment.doctorId.toString() !== req.user.refId) {
    return next(
      new AppError('Access denied. You can only complete your own appointments.', 403)
    );
  }

  assertValidTransition(appointment.status, 'completed');

  appointment.status = 'completed';
  if (req.body.notes !== undefined) {
    appointment.notes = req.body.notes ? req.body.notes.trim() : null;
  }

  await appointment.save();
  const updated = await fetchPopulatedAppointment(appointment._id);

  return res.status(200).json({
    success: true,
    data: updated,
  });
};

/**
 * PATCH /api/appointments/:id/cancel
 * - receptionist: any requested/confirmed appointment
 * - patient: only own requested/confirmed appointment
 * - doctor: only own requested/confirmed appointment
 */
const cancelAppointment = async (req, res, next) => {
  const appointment = await findAppointmentOrFail(req.params.id);

  if (req.user.role === 'patient') {
    if (!req.user.refId || appointment.patientId.toString() !== req.user.refId) {
      return next(
        new AppError('Access denied. You can only cancel your own appointments.', 403)
      );
    }
  } else if (req.user.role === 'doctor') {
    if (!req.user.refId || appointment.doctorId.toString() !== req.user.refId) {
      return next(
        new AppError('Access denied. You can only cancel your own appointments.', 403)
      );
    }
  }

  assertValidTransition(appointment.status, 'cancelled');

  appointment.status = 'cancelled';
  appointment.cancelledBy = req.user._id;
  if (req.body.cancelReason !== undefined) {
    appointment.cancelReason = req.body.cancelReason ? req.body.cancelReason.trim() : null;
  }

  await appointment.save();
  const updated = await fetchPopulatedAppointment(appointment._id);

  return res.status(200).json({
    success: true,
    data: updated,
  });
};

module.exports = {
  requestAppointment,
  getAvailableSlots,
  listAppointments,
  getAppointmentById,
  confirmAppointment,
  rescheduleAppointment,
  completeAppointment,
  cancelAppointment,
};

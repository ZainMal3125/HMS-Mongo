const { Appointment, Doctor, Invoice } = require('../models');
const { dispenseMedicinesToInvoice } = require('../services/dispenseService');
const AppError = require('../utils/AppError');

const PATIENT_PROJECTION = 'mrn firstName lastName phone';
const DOCTOR_PROJECTION = 'firstName lastName specialization departmentId fee';
const DEPARTMENT_PROJECTION = 'name code floor';
const APPOINTMENT_PROJECTION = 'date timeSlot status reason doctorId';
const CREATED_BY_PROJECTION = 'fullName email role';

const roundCurrency = (value) => Number(Number(value).toFixed(2));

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

const assertLinkedProfile = (user, roleLabel) => {
  if (!user.refId) {
    throw new AppError(`Access denied. ${roleLabel} profile is not linked.`, 403);
  }
};

/**
 * Normalizes incoming line items and derives each item's `subtotal` server-side.
 * Never trusts client-supplied `subtotal` or `total` values.
 */
const sanitizeLineItems = (items = []) =>
  items.map((item) => {
    const quantity = Number(item.quantity);
    const unitPrice = roundCurrency(item.unitPrice);
    return {
      itemType: item.itemType || 'procedure',
      referenceId: item.referenceId || null,
      description: item.description.trim(),
      quantity,
      unitPrice,
      subtotal: roundCurrency(quantity * unitPrice),
    };
  });

const computeTotal = (lineItems = []) =>
  roundCurrency(lineItems.reduce((sum, item) => sum + item.subtotal, 0));

/**
 * Generates sequential invoice numbers per UTC year (INV-YYYY-NNNNN) matching
 * the `^[A-Z0-9-]{3,30}$` JSON Schema constraint.
 */
const generateNextInvoiceNumber = async (offset = 0) => {
  const year = new Date().getUTCFullYear();
  const prefix = `INV-${year}-`;
  const existing = await Invoice.find({ invoiceNumber: { $regex: `^${prefix}\\d+$` } })
    .select('invoiceNumber')
    .lean();

  let maxSeq = 0;
  for (const doc of existing) {
    const seq = Number.parseInt(doc.invoiceNumber.slice(prefix.length), 10);
    if (!Number.isNaN(seq) && seq > maxSeq) {
      maxSeq = seq;
    }
  }

  return `${prefix}${String(maxSeq + 1 + offset).padStart(5, '0')}`;
};

const fetchPopulatedInvoice = async (invoiceId) =>
  Invoice.findById(invoiceId)
    .populate('patientId', PATIENT_PROJECTION)
    .populate({
      path: 'appointmentId',
      select: APPOINTMENT_PROJECTION,
      populate: {
        path: 'doctorId',
        select: DOCTOR_PROJECTION,
        populate: { path: 'departmentId', select: DEPARTMENT_PROJECTION },
      },
    })
    .populate('createdBy', CREATED_BY_PROJECTION)
    .lean();

const isDuplicateFieldError = (err, fieldName) =>
  err?.code === 11000 &&
  (Boolean(err.keyPattern && err.keyPattern[fieldName]) ||
    Boolean(err.keyValue && err.keyValue[fieldName] !== undefined));

/**
 * POST /api/invoices (receptionist only)
 * DESIGN CHOICE (Price Snapshot Embedded Line Items + Server-Side Total):
 * Creates one invoice per appointment, deriving `patientId` from the Appointment
 * document, optionally prepending the doctor's consultation fee snapshot, and
 * computing all subtotals and the invoice total strictly on the server.
 */
const createInvoice = async (req, res, next) => {
  const {
    appointmentId,
    lineItems = [],
    includeConsultationFee = false,
    addConsultationFee = false,
  } = req.body;

  const shouldAddConsultation =
    includeConsultationFee === true || addConsultationFee === true;

  const appointment = await Appointment.findById(appointmentId)
    .select('patientId doctorId status')
    .lean();

  if (!appointment) {
    return next(new AppError('Appointment not found.', 404));
  }

  if (appointment.status === 'cancelled') {
    return next(
      new AppError('Cannot create an invoice for a cancelled appointment.', 409)
    );
  }

  const existingInvoice = await Invoice.exists({ appointmentId: appointment._id });
  if (existingInvoice) {
    return next(new AppError('An invoice already exists for this appointment.', 409));
  }

  const normalizedItems = sanitizeLineItems(Array.isArray(lineItems) ? lineItems : []);

  if (shouldAddConsultation) {
    const doctor = await Doctor.findById(appointment.doctorId)
      .select('firstName lastName fee')
      .lean();

    if (!doctor) {
      return next(
        new AppError('Doctor associated with this appointment was not found.', 404)
      );
    }

    const consultationFee = roundCurrency(doctor.fee);
    normalizedItems.unshift({
      itemType: 'consultation',
      referenceId: doctor._id,
      description: `Consultation - Dr. ${doctor.firstName} ${doctor.lastName}`,
      quantity: 1,
      unitPrice: consultationFee,
      subtotal: consultationFee,
    });
  }

  if (normalizedItems.length === 0) {
    return next(new AppError('Invoice must contain at least one line item.', 400));
  }

  const total = computeTotal(normalizedItems);

  let created = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const invoiceNumber = await generateNextInvoiceNumber(attempt);
    try {
      created = await Invoice.create({
        invoiceNumber,
        patientId: appointment.patientId,
        appointmentId: appointment._id,
        lineItems: normalizedItems,
        total,
        amountPaid: 0,
        status: 'unpaid',
        paymentMethod: null,
        paidAt: null,
        createdBy: req.user._id,
      });
      break;
    } catch (err) {
      if (isDuplicateFieldError(err, 'appointmentId')) {
        return next(
          new AppError('An invoice already exists for this appointment.', 409)
        );
      }
      if (isDuplicateFieldError(err, 'invoiceNumber') && attempt < 4) {
        continue;
      }
      throw err;
    }
  }

  const invoice = await fetchPopulatedInvoice(created._id);

  return res.status(201).json({
    success: true,
    data: invoice,
  });
};

/**
 * PUT /api/invoices/:id (receptionist only)
 * Replaces `lineItems` and recomputes `total` server-side, strictly permitted
 * only while the invoice status is `unpaid`.
 */
const updateInvoice = async (req, res, next) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) {
    return next(new AppError('Invoice not found.', 404));
  }

  if (invoice.status !== 'unpaid') {
    return next(
      new AppError(
        `Only unpaid invoices can be edited (current status: '${invoice.status}').`,
        409
      )
    );
  }

  const normalizedItems = sanitizeLineItems(req.body.lineItems);
  invoice.lineItems = normalizedItems;
  invoice.total = computeTotal(normalizedItems);

  await invoice.save();
  const updated = await fetchPopulatedInvoice(invoice._id);

  return res.status(200).json({
    success: true,
    data: updated,
  });
};

/**
 * PATCH /api/invoices/:id/pay (receptionist only)
 * Records a partial or full payment against an invoice, updating `amountPaid`,
 * `status` (`partial` | `paid`), `paymentMethod`, and `paidAt` while rejecting overpayments.
 */
const recordPayment = async (req, res, next) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) {
    return next(new AppError('Invoice not found.', 404));
  }

  if (invoice.status === 'paid') {
    return next(new AppError('Invoice is already fully paid.', 409));
  }

  const paymentAmount = roundCurrency(req.body.amount);
  const currentPaid = roundCurrency(invoice.amountPaid || 0);
  const remaining = roundCurrency(invoice.total - currentPaid);

  if (paymentAmount <= 0) {
    return next(new AppError('Payment amount must be greater than 0.', 400));
  }

  if (paymentAmount > remaining) {
    return next(
      new AppError(
        `Payment amount (${paymentAmount}) exceeds remaining balance (${remaining}).`,
        400
      )
    );
  }

  const nextAmountPaid = roundCurrency(currentPaid + paymentAmount);
  const isFullyPaid = nextAmountPaid >= invoice.total;

  invoice.amountPaid = isFullyPaid ? invoice.total : nextAmountPaid;
  invoice.status = isFullyPaid ? 'paid' : 'partial';
  invoice.paymentMethod = req.body.paymentMethod;
  invoice.paidAt = new Date();

  await invoice.save();
  const updated = await fetchPopulatedInvoice(invoice._id);

  return res.status(200).json({
    success: true,
    data: updated,
  });
};

/**
 * GET /api/invoices (admin, receptionist, patient; doctor receives 403)
 * - admin & receptionist: all invoices with status, patientId, date range, and pagination
 * - patient: only own invoices (`patientId = req.user.refId`)
 */
const listInvoices = async (req, res, next) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { status, patientId, date, startDate, endDate, dateFrom, dateTo } = req.query;

  const filter = {};

  if (req.user.role === 'patient') {
    assertLinkedProfile(req.user, 'Patient');
    filter.patientId = req.user.refId;
  } else if (patientId) {
    filter.patientId = patientId;
  }

  if (status) {
    filter.status = status;
  }

  if (date) {
    const dayStart = toUtcDayStart(date);
    const dayEnd = toUtcDayEnd(date);
    if (!dayStart || !dayEnd) {
      return next(new AppError('Invalid date filter.', 400));
    }
    filter.createdAt = { $gte: dayStart, $lte: dayEnd };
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
      filter.createdAt = range;
    }
  }

  const [invoices, total] = await Promise.all([
    Invoice.find(filter)
      .populate('patientId', PATIENT_PROJECTION)
      .populate({
        path: 'appointmentId',
        select: APPOINTMENT_PROJECTION,
        populate: {
          path: 'doctorId',
          select: DOCTOR_PROJECTION,
          populate: { path: 'departmentId', select: DEPARTMENT_PROJECTION },
        },
      })
      .populate('createdBy', CREATED_BY_PROJECTION)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: invoices,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
};

/**
 * GET /api/invoices/:id (admin, receptionist, patient; doctor receives 403)
 * Enforces patient ownership while allowing admin and receptionist full read access.
 */
const getInvoiceById = async (req, res, next) => {
  const invoice = await fetchPopulatedInvoice(req.params.id);
  if (!invoice) {
    return next(new AppError('Invoice not found.', 404));
  }

  if (req.user.role === 'patient') {
    assertLinkedProfile(req.user, 'Patient');
    const invoicePatientId =
      invoice.patientId?._id?.toString() || invoice.patientId?.toString();
    if (invoicePatientId !== req.user.refId) {
      return next(
        new AppError('Access denied. You can only view your own invoices.', 403)
      );
    }
  }

  return res.status(200).json({
    success: true,
    data: invoice,
  });
};

/**
 * POST /api/invoices/:id/dispense (receptionist only)
 * Delegates to `dispenseService` to atomically decrement medicine stock and
 * append price-snapshot line items onto an unpaid invoice in one ACID transaction.
 */
const dispenseToInvoice = async (req, res) => {
  const result = await dispenseMedicinesToInvoice({
    invoiceId: req.params.id,
    items: req.body.items,
  });

  const updated = await fetchPopulatedInvoice(result.invoiceId);

  return res.status(200).json({
    success: true,
    message: 'Medicines dispensed and invoice updated atomically.',
    data: updated,
    dispensedItems: result.dispensedItems,
  });
};

module.exports = {
  createInvoice,
  updateInvoice,
  recordPayment,
  listInvoices,
  getInvoiceById,
  dispenseToInvoice,
};

const {
  Appointment,
  Doctor,
  Invoice,
  MedicalRecord,
  Medicine,
  Patient,
  User,
} = require('../models');
const AppError = require('../utils/AppError');

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const APPOINTMENT_STATUSES = ['requested', 'confirmed', 'completed', 'cancelled'];
const EXPIRING_WINDOW_DAYS = 30;

const roundCurrency = (value) => Number(Number(value || 0).toFixed(2));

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

/**
 * Builds an optional UTC date-range filter object from `?from=&to=` query params.
 * Returns `{ rangeFilter, meta }` where `rangeFilter` is null when neither bound is set.
 */
const parseDateRange = (query) => {
  const { from, to } = query;
  const fromDate = from ? toUtcDayStart(from) : null;
  const toDate = to ? toUtcDayEnd(to) : null;

  if (from && !fromDate) {
    throw new AppError('Invalid "from" date filter. Use ISO-8601 format (e.g. YYYY-MM-DD).', 400);
  }
  if (to && !toDate) {
    throw new AppError('Invalid "to" date filter. Use ISO-8601 format (e.g. YYYY-MM-DD).', 400);
  }
  if (fromDate && toDate && fromDate > toDate) {
    throw new AppError('"from" date cannot be after "to" date.', 400);
  }

  if (!fromDate && !toDate) {
    return {
      rangeFilter: null,
      meta: { from: null, to: null },
    };
  }

  const rangeFilter = {};
  if (fromDate) rangeFilter.$gte = fromDate;
  if (toDate) rangeFilter.$lte = toDate;

  return {
    rangeFilter,
    meta: {
      from: fromDate ? fromDate.toISOString() : null,
      to: toDate ? toDate.toISOString() : null,
    },
  };
};

/**
 * 1. GET /api/analytics/revenue-by-department (admin only)
 * Aggregates collected revenue (`amountPaid`) across paid and partially paid invoices
 * by joining `invoices -> appointments -> doctors -> departments`.
 */
const getRevenueByDepartment = async (req, res) => {
  const { rangeFilter, meta } = parseDateRange(req.query);

  const matchStage = {
    status: { $in: ['paid', 'partial'] },
    ...(rangeFilter && { createdAt: rangeFilter }),
  };

  const pipeline = [
    // Stage 1: Filter paid/partial invoices (and optional createdAt window) early using { status: 1, createdAt: -1 }
    { $match: matchStage },

    // Stage 2: Join each invoice to its appointment to resolve the treating doctorId
    {
      $lookup: {
        from: 'appointments',
        localField: 'appointmentId',
        foreignField: '_id',
        as: 'appointment',
      },
    },
    // Stage 3: Unwind 1:1 appointment lookup array
    { $unwind: '$appointment' },

    // Stage 4: Join appointment.doctorId to doctors to resolve departmentId
    {
      $lookup: {
        from: 'doctors',
        localField: 'appointment.doctorId',
        foreignField: '_id',
        as: 'doctor',
      },
    },
    // Stage 5: Unwind 1:1 doctor lookup array
    { $unwind: '$doctor' },

    // Stage 6: Join doctor.departmentId to departments for department name/code/floor
    {
      $lookup: {
        from: 'departments',
        localField: 'doctor.departmentId',
        foreignField: '_id',
        as: 'department',
      },
    },
    // Stage 7: Unwind 1:1 department lookup array
    { $unwind: '$department' },

    // Stage 8: Group by department to compute collected revenue, invoice count, and average paid invoice
    {
      $group: {
        _id: '$department._id',
        departmentName: { $first: '$department.name' },
        departmentCode: { $first: '$department.code' },
        floor: { $first: '$department.floor' },
        totalRevenue: { $sum: '$amountPaid' },
        invoiceCount: { $sum: 1 },
        avgInvoice: { $avg: '$amountPaid' },
      },
    },

    // Stage 9: Format clean response fields and round currency metrics to 2 decimals
    {
      $project: {
        _id: 0,
        departmentId: '$_id',
        departmentName: 1,
        departmentCode: 1,
        floor: 1,
        totalRevenue: { $round: ['$totalRevenue', 2] },
        invoiceCount: 1,
        avgInvoice: { $round: ['$avgInvoice', 2] },
      },
    },

    // Stage 10: Sort departments by highest collected revenue descending
    { $sort: { totalRevenue: -1, invoiceCount: -1 } },
  ];

  const data = await Invoice.aggregate(pipeline);

  return res.status(200).json({
    success: true,
    filters: meta,
    count: data.length,
    data,
  });
};

/**
 * 2. GET /api/analytics/busiest-doctors?limit=5 (admin only)
 * Ranks doctors by total and completed appointments, performing $sort + $limit
 * before $lookup so joins only run on the top N doctors.
 */
const getBusiestDoctors = async (req, res) => {
  const { rangeFilter, meta } = parseDateRange(req.query);
  const limit = Number(req.query.limit) || 5;

  const pipeline = [];

  // Stage 1 (optional): Filter appointments by UTC date window using { date: 1, status: 1 }
  if (rangeFilter) {
    pipeline.push({ $match: { date: rangeFilter } });
  }

  pipeline.push(
    // Stage 2: Group appointments by doctorId, counting total and completed visits
    {
      $group: {
        _id: '$doctorId',
        totalAppointments: { $sum: 1 },
        completedAppointments: {
          $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
        },
      },
    },

    // Stage 3: Sort descending by total (tie-break by completed) before joining
    { $sort: { totalAppointments: -1, completedAppointments: -1 } },

    // Stage 4: Restrict to top N doctors prior to $lookup for minimal join work
    { $limit: limit },

    // Stage 5: Join doctor profile metadata
    {
      $lookup: {
        from: 'doctors',
        localField: '_id',
        foreignField: '_id',
        as: 'doctor',
      },
    },
    // Stage 6: Unwind 1:1 doctor lookup array
    { $unwind: '$doctor' },

    // Stage 7: Join doctor's department lookup metadata
    {
      $lookup: {
        from: 'departments',
        localField: 'doctor.departmentId',
        foreignField: '_id',
        as: 'department',
      },
    },
    // Stage 8: Unwind 1:1 department lookup array
    { $unwind: '$department' },

    // Stage 9: Project readable doctor workload metrics and completion percentage
    {
      $project: {
        _id: 0,
        doctorId: '$_id',
        doctorName: { $concat: ['Dr. ', '$doctor.firstName', ' ', '$doctor.lastName'] },
        specialization: '$doctor.specialization',
        departmentId: '$department._id',
        departmentName: '$department.name',
        departmentCode: '$department.code',
        totalAppointments: 1,
        completedAppointments: 1,
        completionRatePct: {
          $round: [
            {
              $multiply: [
                { $divide: ['$completedAppointments', '$totalAppointments'] },
                100,
              ],
            },
            2,
          ],
        },
      },
    }
  );

  const data = await Appointment.aggregate(pipeline);

  return res.status(200).json({
    success: true,
    filters: { ...meta, limit },
    count: data.length,
    data,
  });
};

/**
 * 3. GET /api/analytics/top-diagnoses?limit=10 (admin only)
 * Aggregates most frequent clinical diagnoses recorded across `medicalRecords`.
 */
const getTopDiagnoses = async (req, res) => {
  const { rangeFilter, meta } = parseDateRange(req.query);
  const limit = Number(req.query.limit) || 10;

  const pipeline = [];

  // Stage 1 (optional): Filter medical records by visitDate window
  if (rangeFilter) {
    pipeline.push({ $match: { visitDate: rangeFilter } });
  }

  pipeline.push(
    // Stage 2: Group by diagnosis string, keeping its ICD/diagnosis code and counting cases
    {
      $group: {
        _id: '$diagnosis',
        diagnosisCode: { $first: '$diagnosisCode' },
        count: { $sum: 1 },
      },
    },

    // Stage 3: Sort by frequency descending (alphabetical tie-breaker)
    { $sort: { count: -1, _id: 1 } },

    // Stage 4: Limit to top N diagnoses (default 10)
    { $limit: limit },

    // Stage 5: Rename _id to diagnosis for clean API output
    {
      $project: {
        _id: 0,
        diagnosis: '$_id',
        diagnosisCode: 1,
        count: 1,
      },
    }
  );

  const data = await MedicalRecord.aggregate(pipeline);

  return res.status(200).json({
    success: true,
    filters: { ...meta, limit },
    count: data.length,
    data,
  });
};

/**
 * 4. GET /api/analytics/monthly-patient-growth (admin only)
 * Groups patient registrations by YYYY-MM using `$dateToString` and calculates
 * a running cumulative patient total using `$setWindowFields`.
 */
const getMonthlyPatientGrowth = async (req, res) => {
  const { rangeFilter, meta } = parseDateRange(req.query);

  const pipeline = [];

  // Stage 1 (optional): Filter patients by createdAt window using { createdAt: 1 }
  if (rangeFilter) {
    pipeline.push({ $match: { createdAt: rangeFilter } });
  }

  pipeline.push(
    // Stage 2: Bucket registrations by UTC year-month string (YYYY-MM)
    {
      $group: {
        _id: {
          $dateToString: {
            format: '%Y-%m',
            date: '$createdAt',
            timezone: 'UTC',
          },
        },
        newPatients: { $sum: 1 },
      },
    },

    // Stage 3: Sort chronologically before window accumulation
    { $sort: { _id: 1 } },

    // Stage 4: Compute running cumulative patient total from first month to current month
    {
      $setWindowFields: {
        sortBy: { _id: 1 },
        output: {
          cumulativePatients: {
            $sum: '$newPatients',
            window: { documents: ['unbounded', 'current'] },
          },
        },
      },
    },

    // Stage 5: Shape clean output document
    {
      $project: {
        _id: 0,
        month: '$_id',
        newPatients: 1,
        cumulativePatients: 1,
      },
    }
  );

  const data = await Patient.aggregate(pipeline);

  return res.status(200).json({
    success: true,
    filters: meta,
    count: data.length,
    data,
  });
};

/**
 * 5. GET /api/analytics/appointment-status-breakdown (admin only)
 * Breaks down appointment counts by status and calculates each status's percentage
 * share across the total using `$setWindowFields`.
 */
const getAppointmentStatusBreakdown = async (req, res) => {
  const { rangeFilter, meta } = parseDateRange(req.query);

  const pipeline = [];

  // Stage 1 (optional): Filter appointments by UTC date window
  if (rangeFilter) {
    pipeline.push({ $match: { date: rangeFilter } });
  }

  pipeline.push(
    // Stage 2: Group appointments by status and count each bucket
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },
      },
    },

    // Stage 3: Compute overall appointment total across all status buckets via window function
    {
      $setWindowFields: {
        output: {
          totalAppointments: {
            $sum: '$count',
            window: { documents: ['unbounded', 'unbounded'] },
          },
        },
      },
    },

    // Stage 4: Compute percentage share per status rounded to 2 decimals
    {
      $project: {
        _id: 0,
        status: '$_id',
        count: 1,
        totalAppointments: 1,
        percentage: {
          $round: [
            {
              $multiply: [{ $divide: ['$count', '$totalAppointments'] }, 100],
            },
            2,
          ],
        },
      },
    },

    // Stage 5: Sort by count descending
    { $sort: { count: -1, status: 1 } }
  );

  const data = await Appointment.aggregate(pipeline);

  return res.status(200).json({
    success: true,
    filters: meta,
    count: data.length,
    data,
  });
};

/**
 * 6. GET /api/analytics/dashboard (admin only)
 * Admin dashboard showpiece combining:
 * - A single-pass `$facet` aggregation on `appointments` (byStatus, today, last7Days, topDoctors)
 * - Parallel `Promise.all` KPI queries for doctors, patients, billing, and pharmacy alerts.
 */
const getAdminDashboard = async (req, res) => {
  const now = new Date();
  const todayStart = toUtcDayStart(now);
  const todayEnd = toUtcDayEnd(now);
  const sevenDaysStart = new Date(todayStart.getTime() - 6 * MS_PER_DAY);
  const expiryCutoff = new Date(now.getTime() + EXPIRING_WINDOW_DAYS * MS_PER_DAY);

  const appointmentFacetPipeline = [
    {
      // Single-pass $facet stage: computes 4 independent dashboard aggregations
      // from one scan of `appointments`, avoiding 4 separate collection round-trips.
      $facet: {
        // Facet 1: Overall appointment totals grouped by lifecycle status
        byStatus: [
          {
            $group: {
              _id: '$status',
              count: { $sum: 1 },
            },
          },
          {
            $project: {
              _id: 0,
              status: '$_id',
              count: 1,
            },
          },
          { $sort: { count: -1, status: 1 } },
        ],

        // Facet 2: Appointments scheduled for today (UTC day window), broken down by status
        today: [
          {
            $match: {
              date: { $gte: todayStart, $lte: todayEnd },
            },
          },
          {
            $group: {
              _id: '$status',
              count: { $sum: 1 },
            },
          },
          {
            $project: {
              _id: 0,
              status: '$_id',
              count: 1,
            },
          },
        ],

        // Facet 3: Daily appointment volume over the trailing 7 UTC days (including today)
        last7Days: [
          {
            $match: {
              date: { $gte: sevenDaysStart, $lte: todayEnd },
            },
          },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m-%d',
                  date: '$date',
                  timezone: 'UTC',
                },
              },
              count: { $sum: 1 },
              completed: {
                $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
              },
            },
          },
          { $sort: { _id: 1 } },
          {
            $project: {
              _id: 0,
              date: '$_id',
              count: 1,
              completed: 1,
            },
          },
        ],

        // Facet 4: Top 3 busiest doctors by appointment count
        // ($sort + $limit run BEFORE $lookup so joins execute on only 3 doctor IDs)
        topDoctors: [
          {
            $group: {
              _id: '$doctorId',
              appointmentCount: { $sum: 1 },
              completedCount: {
                $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
              },
            },
          },
          { $sort: { appointmentCount: -1, completedCount: -1 } },
          { $limit: 3 },
          {
            $lookup: {
              from: 'doctors',
              localField: '_id',
              foreignField: '_id',
              as: 'doctor',
            },
          },
          { $unwind: '$doctor' },
          {
            $lookup: {
              from: 'departments',
              localField: 'doctor.departmentId',
              foreignField: '_id',
              as: 'department',
            },
          },
          { $unwind: '$department' },
          {
            $project: {
              _id: 0,
              doctorId: '$_id',
              doctorName: {
                $concat: ['Dr. ', '$doctor.firstName', ' ', '$doctor.lastName'],
              },
              specialization: '$doctor.specialization',
              departmentId: '$department._id',
              departmentName: '$department.name',
              departmentCode: '$department.code',
              appointmentCount: 1,
              completedCount: 1,
            },
          },
        ],
      },
    },
  ];

  // Execute the $facet pipeline alongside parallel lightweight counts/aggregates
  const [
    appointmentFacetRows,
    activeDoctors,
    activePatients,
    billingSummaryRows,
    lowStockCount,
    expiringWithin30Days,
  ] = await Promise.all([
    Appointment.aggregate(appointmentFacetPipeline),
    Doctor.countDocuments({ isActive: { $ne: false } }),
    User.countDocuments({ role: 'patient', isActive: true }),
    Invoice.aggregate([
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$amountPaid' },
          totalInvoices: { $sum: 1 },
          paidCount: {
            $sum: { $cond: [{ $eq: ['$status', 'paid'] }, 1, 0] },
          },
          unpaidOrPartialCount: {
            $sum: { $cond: [{ $in: ['$status', ['unpaid', 'partial']] }, 1, 0] },
          },
          unpaidCount: {
            $sum: { $cond: [{ $eq: ['$status', 'unpaid'] }, 1, 0] },
          },
          partialCount: {
            $sum: { $cond: [{ $eq: ['$status', 'partial'] }, 1, 0] },
          },
          outstandingAmount: {
            $sum: {
              $cond: [
                { $in: ['$status', ['unpaid', 'partial']] },
                { $max: [0, { $subtract: ['$total', '$amountPaid'] }] },
                0,
              ],
            },
          },
        },
      },
    ]),
    Medicine.countDocuments({
      isActive: true,
      $expr: { $lte: ['$stock', '$reorderLevel'] },
    }),
    Medicine.countDocuments({
      isActive: true,
      expiryDate: { $gte: now, $lte: expiryCutoff },
    }),
  ]);

  const facetResult = appointmentFacetRows[0] || {
    byStatus: [],
    today: [],
    last7Days: [],
    topDoctors: [],
  };

  // Normalize status maps so every lifecycle status key is always present for React UI
  const byStatus = Object.fromEntries(APPOINTMENT_STATUSES.map((status) => [status, 0]));
  let totalAppointments = 0;
  for (const row of facetResult.byStatus) {
    if (Object.prototype.hasOwnProperty.call(byStatus, row.status)) {
      byStatus[row.status] = row.count;
    }
    totalAppointments += row.count;
  }

  const todayBreakdown = Object.fromEntries(APPOINTMENT_STATUSES.map((status) => [status, 0]));
  let todayTotal = 0;
  for (const row of facetResult.today) {
    if (Object.prototype.hasOwnProperty.call(todayBreakdown, row.status)) {
      todayBreakdown[row.status] = row.count;
    }
    todayTotal += row.count;
  }

  // Zero-fill trailing 7 UTC days in chronological order for direct chart rendering
  const last7DaysMap = new Map(facetResult.last7Days.map((row) => [row.date, row]));
  const last7Days = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const dayDate = new Date(sevenDaysStart.getTime() + offset * MS_PER_DAY)
      .toISOString()
      .slice(0, 10);
    const hit = last7DaysMap.get(dayDate);
    last7Days.push({
      date: dayDate,
      count: hit ? hit.count : 0,
      completed: hit ? hit.completed : 0,
    });
  }

  const billingRaw = billingSummaryRows[0] || {};
  const totalRevenue = roundCurrency(billingRaw.totalRevenue);
  const outstandingAmount = roundCurrency(billingRaw.outstandingAmount);
  const unpaidOrPartialCount = billingRaw.unpaidOrPartialCount || 0;

  return res.status(200).json({
    success: true,
    generatedAt: now.toISOString(),
    kpis: {
      activeDoctors,
      activePatients,
      totalAppointments,
      appointmentsToday: todayTotal,
      totalRevenue,
      unpaidOrPartialInvoices: unpaidOrPartialCount,
      outstandingAmount,
      lowStockMedicines: lowStockCount,
      expiringMedicines: expiringWithin30Days,
    },
    appointments: {
      byStatus,
      today: {
        total: todayTotal,
        ...todayBreakdown,
      },
      last7Days,
      topDoctors: facetResult.topDoctors,
    },
    billing: {
      totalRevenue,
      totalInvoices: billingRaw.totalInvoices || 0,
      paidCount: billingRaw.paidCount || 0,
      unpaidOrPartialCount,
      unpaidCount: billingRaw.unpaidCount || 0,
      partialCount: billingRaw.partialCount || 0,
      outstandingAmount,
    },
    pharmacy: {
      lowStockCount,
      expiringWithin30Days,
      expiringWindowDays: EXPIRING_WINDOW_DAYS,
    },
  });
};

module.exports = {
  getAdminDashboard,
  getRevenueByDepartment,
  getBusiestDoctors,
  getTopDiagnoses,
  getMonthlyPatientGrowth,
  getAppointmentStatusBreakdown,
};

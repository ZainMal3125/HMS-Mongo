# HMS MongoDB Aggregation Pipelines (Steps 5.1 & 5.2)

All endpoints are mounted under `/api/analytics`, restricted to the `admin` role (`authenticate` + `authorize('admin')`), and support optional `?from=YYYY-MM-DD&to=YYYY-MM-DD` UTC date-range filtering.

---

## 1. Revenue by Department

**Endpoint:** `GET /api/analytics/revenue-by-department`  
**Collection:** `invoices` (`Invoice`)  
**ADB Highlights:** Early `$match` using compound index `{ status: 1, createdAt: -1 }`, multi-hop normalized `$lookup` chain (`invoices -> appointments -> doctors -> departments`), and `$group` financial aggregation on `amountPaid`.

```js
[
  // 1. Filter paid/partial invoices (plus optional createdAt window) early
  {
    $match: {
      status: { $in: ['paid', 'partial'] },
      // createdAt: { $gte: fromDate, $lte: toDate } // added when ?from= / ?to= provided
    },
  },
  // 2. Join appointment to get treating doctorId
  { $lookup: { from: 'appointments', localField: 'appointmentId', foreignField: '_id', as: 'appointment' } },
  { $unwind: '$appointment' },
  // 3. Join doctor to get departmentId
  { $lookup: { from: 'doctors', localField: 'appointment.doctorId', foreignField: '_id', as: 'doctor' } },
  { $unwind: '$doctor' },
  // 4. Join department lookup metadata
  { $lookup: { from: 'departments', localField: 'doctor.departmentId', foreignField: '_id', as: 'department' } },
  { $unwind: '$department' },
  // 5. Aggregate collected revenue, count, and average paid invoice per department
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
  // 6. Shape output and round currency metrics to 2 decimals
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
  // 7. Sort descending by revenue
  { $sort: { totalRevenue: -1, invoiceCount: -1 } },
]
```

**Sample Output Row (Atlas):**
```json
{
  "departmentId": "6b1ecbd463df7f2f2d4e53e9",
  "departmentName": "Orthopedics",
  "departmentCode": "ORTH",
  "floor": "Floor 2",
  "totalRevenue": 282382.27,
  "invoiceCount": 61,
  "avgInvoice": 4629.22
}
```

---

## 2. Busiest Doctors

**Endpoint:** `GET /api/analytics/busiest-doctors?limit=5`  
**Collection:** `appointments` (`Appointment`)  
**ADB Highlights:** Conditional `$sum` (`$cond`) for completed counts, and `$sort` + `$limit` placed **before** `$lookup` so joins only execute on the top *N* doctors.

```js
[
  // 1. Optional date filter using { date: 1, status: 1 }
  // { $match: { date: { $gte: fromDate, $lte: toDate } } },

  // 2. Group by doctorId: count total and completed appointments
  {
    $group: {
      _id: '$doctorId',
      totalAppointments: { $sum: 1 },
      completedAppointments: {
        $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
      },
    },
  },
  // 3. Sort and limit BEFORE $lookup to avoid unnecessary joins
  { $sort: { totalAppointments: -1, completedAppointments: -1 } },
  { $limit: 5 },
  // 4. Join doctor and department metadata for the top N doctors only
  { $lookup: { from: 'doctors', localField: '_id', foreignField: '_id', as: 'doctor' } },
  { $unwind: '$doctor' },
  { $lookup: { from: 'departments', localField: 'doctor.departmentId', foreignField: '_id', as: 'department' } },
  { $unwind: '$department' },
  // 5. Shape readable doctor metrics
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
        $round: [{ $multiply: [{ $divide: ['$completedAppointments', '$totalAppointments'] }, 100] }, 2],
      },
    },
  },
]
```

**Sample Output Row (Atlas):**
```json
{
  "doctorId": "6b1ecbd563df7f2f2d4e5411",
  "doctorName": "Dr. Orion Reinger",
  "specialization": "Pediatric Pulmonology",
  "departmentId": "6b1ecbd463df7f2f2d4e53ea",
  "departmentName": "Pediatrics",
  "departmentCode": "PEDS",
  "totalAppointments": 40,
  "completedAppointments": 28,
  "completionRatePct": 70
}
```

---

## 3. Top Diagnoses

**Endpoint:** `GET /api/analytics/top-diagnoses?limit=10`  
**Collection:** `medicalRecords` (`MedicalRecord`)  
**ADB Highlights:** Index-supported grouping over `diagnosis` with top-*N* ranking.

```js
[
  // 1. Optional visitDate filter
  // { $match: { visitDate: { $gte: fromDate, $lte: toDate } } },

  // 2. Group by diagnosis and retain its diagnosis code
  {
    $group: {
      _id: '$diagnosis',
      diagnosisCode: { $first: '$diagnosisCode' },
      count: { $sum: 1 },
    },
  },
  // 3. Sort descending by case count
  { $sort: { count: -1, _id: 1 } },
  { $limit: 10 },
  // 4. Rename _id to diagnosis
  {
    $project: {
      _id: 0,
      diagnosis: '$_id',
      diagnosisCode: 1,
      count: 1,
    },
  },
]
```

**Sample Output Row (Atlas):**
```json
{
  "diagnosis": "Essential Hypertension",
  "diagnosisCode": "I10",
  "count": 41
}
```

---

## 4. Monthly Patient Growth

**Endpoint:** `GET /api/analytics/monthly-patient-growth`  
**Collection:** `patients` (`Patient`)  
**ADB Highlights:** Date bucketing with `$dateToString` (`%Y-%m`) and running cumulative sum via `$setWindowFields` (`documents: ['unbounded', 'current']`).

```js
[
  // 1. Optional createdAt filter using { createdAt: 1 }
  // { $match: { createdAt: { $gte: fromDate, $lte: toDate } } },

  // 2. Group patient registrations by UTC year-month
  {
    $group: {
      _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'UTC' } },
      newPatients: { $sum: 1 },
    },
  },
  // 3. Sort chronologically
  { $sort: { _id: 1 } },
  // 4. Compute running cumulative total across months using $setWindowFields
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
  // 5. Shape clean output
  {
    $project: {
      _id: 0,
      month: '$_id',
      newPatients: 1,
      cumulativePatients: 1,
    },
  },
]
```

**Sample Output Row (Atlas):**
```json
{
  "month": "2026-12",
  "newPatients": 39,
  "cumulativePatients": 300
}
```

---

## 5. Appointment Status Breakdown

**Endpoint:** `GET /api/analytics/appointment-status-breakdown`  
**Collection:** `appointments` (`Appointment`)  
**ADB Highlights:** Single-pass percentage calculation using `$setWindowFields` (`documents: ['unbounded', 'unbounded']`) over grouped status buckets.

```js
[
  // 1. Optional date filter using { date: 1, status: 1 }
  // { $match: { date: { $gte: fromDate, $lte: toDate } } },

  // 2. Count appointments per status
  {
    $group: {
      _id: '$status',
      count: { $sum: 1 },
    },
  },
  // 3. Compute overall total across all status buckets without collapsing rows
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
  // 4. Derive percentage share per status
  {
    $project: {
      _id: 0,
      status: '$_id',
      count: 1,
      totalAppointments: 1,
      percentage: {
        $round: [{ $multiply: [{ $divide: ['$count', '$totalAppointments'] }, 100] }, 2],
      },
    },
  },
  // 5. Sort descending by count
  { $sort: { count: -1, status: 1 } },
]
```

**Sample Output Row (Atlas):**
```json
{
  "status": "completed",
  "count": 457,
  "totalAppointments": 600,
  "percentage": 76.17
}
```

---

## 6. Admin Dashboard (`$facet` Showpiece — Step 5.2)

**Endpoint:** `GET /api/analytics/dashboard` (admin only)  
**Primary Collection:** `appointments` (`Appointment`) + parallel `Promise.all` counts/aggregates on `doctors`, `users`, `invoices`, and `medicines`  
**ADB Highlights:** Executes **4 independent sub-pipelines in a single pass** over `appointments` via `$facet` (`byStatus`, `today`, `last7Days`, `topDoctors`), placing `$sort` + `$limit: 3` before `$lookup` inside `topDoctors` so joins run on only 3 doctor IDs, and combining with parallel `Promise.all` KPI queries for active staff/patients, billing totals/outstanding balances, and pharmacy alerts.

```js
[
  {
    $facet: {
      // Facet 1: Overall appointment totals grouped by lifecycle status
      byStatus: [
        { $group: { _id: '$status', count: { $sum: 1 } } },
        { $project: { _id: 0, status: '$_id', count: 1 } },
        { $sort: { count: -1, status: 1 } },
      ],

      // Facet 2: Appointments scheduled for today (UTC day window), grouped by status
      today: [
        { $match: { date: { $gte: todayStart, $lte: todayEnd } } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
        { $project: { _id: 0, status: '$_id', count: 1 } },
      ],

      // Facet 3: Daily appointment volume over the trailing 7 UTC days (including today)
      last7Days: [
        { $match: { date: { $gte: sevenDaysStart, $lte: todayEnd } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$date', timezone: 'UTC' } },
            count: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, date: '$_id', count: 1, completed: 1 } },
      ],

      // Facet 4: Top 3 busiest doctors by appointment count ($sort + $limit before $lookup)
      topDoctors: [
        {
          $group: {
            _id: '$doctorId',
            appointmentCount: { $sum: 1 },
            completedCount: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          },
        },
        { $sort: { appointmentCount: -1, completedCount: -1 } },
        { $limit: 3 },
        { $lookup: { from: 'doctors', localField: '_id', foreignField: '_id', as: 'doctor' } },
        { $unwind: '$doctor' },
        { $lookup: { from: 'departments', localField: 'doctor.departmentId', foreignField: '_id', as: 'department' } },
        { $unwind: '$department' },
        {
          $project: {
            _id: 0,
            doctorId: '$_id',
            doctorName: { $concat: ['Dr. ', '$doctor.firstName', ' ', '$doctor.lastName'] },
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
]
```

**Sample Dashboard Response (Live Atlas):**
```json
{
  "success": true,
  "generatedAt": "2026-12-13T19:12:30.955Z",
  "kpis": {
    "activeDoctors": 21,
    "activePatients": 300,
    "totalAppointments": 600,
    "appointmentsToday": 1,
    "totalRevenue": 1780078.29,
    "unpaidOrPartialInvoices": 112,
    "outstandingAmount": 448060.55,
    "lowStockMedicines": 14,
    "expiringMedicines": 3
  },
  "appointments": {
    "byStatus": {
      "requested": 28,
      "confirmed": 41,
      "completed": 457,
      "cancelled": 74
    },
    "today": {
      "total": 1,
      "requested": 0,
      "confirmed": 1,
      "completed": 0,
      "cancelled": 0
    },
    "last7Days": [
      { "date": "2026-12-07", "count": 2, "completed": 0 },
      { "date": "2026-12-08", "count": 1, "completed": 0 },
      { "date": "2026-12-09", "count": 5, "completed": 2 },
      { "date": "2026-12-10", "count": 1, "completed": 0 },
      { "date": "2026-12-11", "count": 2, "completed": 0 },
      { "date": "2026-12-12", "count": 4, "completed": 2 },
      { "date": "2026-12-13", "count": 1, "completed": 0 }
    ],
    "topDoctors": [
      {
        "appointmentCount": 40,
        "completedCount": 28,
        "doctorId": "6b1ecbd563df7f2f2d4e5411",
        "doctorName": "Dr. Orion Reinger",
        "specialization": "Pediatric Pulmonology",
        "departmentId": "6b1ecbd463df7f2f2d4e53ea",
        "departmentName": "Pediatrics",
        "departmentCode": "PEDS"
      },
      {
        "appointmentCount": 38,
        "completedCount": 27,
        "doctorId": "6b1ecbd563df7f2f2d4e5419",
        "doctorName": "Dr. Jamey Hahn-Funk",
        "specialization": "Rhinology & Sinus Surgery",
        "departmentId": "6b1ecbd463df7f2f2d4e53ec",
        "departmentName": "ENT",
        "departmentCode": "ENT"
      },
      {
        "appointmentCount": 37,
        "completedCount": 28,
        "doctorId": "6b1ecbd563df7f2f2d4e5403",
        "doctorName": "Dr. Sofia Casper",
        "specialization": "Stroke & Cerebrovascular",
        "departmentId": "6b1ecbd463df7f2f2d4e53e8",
        "departmentName": "Neurology",
        "departmentCode": "NEUR"
      }
    ]
  },
  "billing": {
    "totalRevenue": 1780078.29,
    "totalInvoices": 457,
    "paidCount": 345,
    "unpaidOrPartialCount": 112,
    "unpaidCount": 70,
    "partialCount": 42,
    "outstandingAmount": 448060.55
  },
  "pharmacy": {
    "lowStockCount": 14,
    "expiringWithin30Days": 3,
    "expiringWindowDays": 30
  }
}
```

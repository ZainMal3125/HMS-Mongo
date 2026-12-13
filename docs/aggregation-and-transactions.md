# HMS Aggregation Pipelines & Multi-Document ACID Transactions

> **Project:** Hospital Management System (HMS) — Advanced Database (ADB) Semester Project  
> **Database:** MongoDB Atlas (`hms` database, replica-set host `ac-jlhmzl4-shard-00-00.qks66hj.mongodb.net`)  
> **Primary Source Files:**
> - [`backend/controllers/analyticsController.js`](../backend/controllers/analyticsController.js)
> - [`backend/routes/analyticsRoutes.js`](../backend/routes/analyticsRoutes.js)
> - [`backend/services/dispenseService.js`](../backend/services/dispenseService.js)
> - [`backend/controllers/invoiceController.js`](../backend/controllers/invoiceController.js)
> - [`backend/tests/transaction.test.js`](../backend/tests/transaction.test.js)
> - [`docs/aggregation-pipelines.md`](./aggregation-pipelines.md)

---

## PART A — MongoDB Aggregation Pipelines

All 6 analytics endpoints live under `/api/analytics` in [`backend/routes/analyticsRoutes.js`](../backend/routes/analyticsRoutes.js), are guarded by `authenticate` + `authorize('admin')`, and (for Pipelines 1–5) support optional `?from=YYYY-MM-DD&to=YYYY-MM-DD` UTC date-range filters parsed by `parseDateRange(req.query)`.

### 1. Revenue by Department (`GET /api/analytics/revenue-by-department`)

- **Collection:** `invoices` (`Invoice`)
- **Business Question:** *How much collected revenue (`amountPaid`), how many paid/partially paid invoices, and what average invoice payment has each clinical department generated within an optional date window?*

#### Stage-by-Stage Explanation

| Stage | Purpose |
| --- | --- |
| `$match` | Filters early to `status: { $in: ['paid', 'partial'] }` (excluding `unpaid` invoices) and an optional UTC `createdAt` range (`$gte` / `$lte`). |
| `$lookup` (`appointments`) + `$unwind` | Resolves each invoice's `appointmentId` (`localField: 'appointmentId'`, `foreignField: '_id'`) to obtain `appointment.doctorId`. |
| `$lookup` (`doctors`) + `$unwind` | Joins `appointment.doctorId` to `doctors._id` to obtain `doctor.departmentId`. |
| `$lookup` (`departments`) + `$unwind` | Joins `doctor.departmentId` to `departments._id` to retrieve `name`, `code`, and `floor`. |
| `$group` | Aggregates by `$department._id`, summing `$amountPaid` (`totalRevenue`), counting invoices (`invoiceCount`), and computing `$avg` of `$amountPaid`. |
| `$project` | Drops `_id`, exposes `departmentId`, and rounds `totalRevenue` and `avgInvoice` to 2 decimal places (`$round`). |
| `$sort` | Orders departments by `totalRevenue: -1`, breaking ties with `invoiceCount: -1`. |

#### Actual Pipeline (Trimmed)

```js
[
  { $match: { status: { $in: ['paid', 'partial'] } /*, createdAt: rangeFilter */ } },
  { $lookup: { from: 'appointments', localField: 'appointmentId', foreignField: '_id', as: 'appointment' } },
  { $unwind: '$appointment' },
  { $lookup: { from: 'doctors', localField: 'appointment.doctorId', foreignField: '_id', as: 'doctor' } },
  { $unwind: '$doctor' },
  { $lookup: { from: 'departments', localField: 'doctor.departmentId', foreignField: '_id', as: 'department' } },
  { $unwind: '$department' },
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
  {
    $project: {
      _id: 0, departmentId: '$_id', departmentName: 1, departmentCode: 1, floor: 1,
      totalRevenue: { $round: ['$totalRevenue', 2] },
      invoiceCount: 1,
      avgInvoice: { $round: ['$avgInvoice', 2] },
    },
  },
  { $sort: { totalRevenue: -1, invoiceCount: -1 } },
]
```

#### Real Sample Output Row (Live Atlas)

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

#### Equivalent SQL (for Comparison)

```sql
SELECT dep.id AS department_id, dep.name, dep.code, dep.floor,
       ROUND(SUM(inv.amount_paid), 2) AS total_revenue,
       COUNT(*) AS invoice_count,
       ROUND(AVG(inv.amount_paid), 2) AS avg_invoice
FROM invoices inv
JOIN appointments app ON app.id = inv.appointment_id
JOIN doctors doc      ON doc.id = app.doctor_id
JOIN departments dep  ON dep.id = doc.department_id
WHERE inv.status IN ('paid', 'partial')
GROUP BY dep.id, dep.name, dep.code, dep.floor
ORDER BY total_revenue DESC, invoice_count DESC;
```

---

### 2. Busiest Doctors (`GET /api/analytics/busiest-doctors?limit=5`)

- **Collection:** `appointments` (`Appointment`)
- **Business Question:** *Which doctors handle the highest appointment volume within an optional date range, and what share of their appointments are `completed`?*

#### Stage-by-Stage Explanation

| Stage | Purpose |
| --- | --- |
| `$match` *(optional)* | When `?from=` or `?to=` is supplied, restricts appointments by UTC `date` range before grouping. |
| `$group` | Groups by `$doctorId`, counting `totalAppointments` and conditionally summing `completedAppointments` via `$cond` on `$status === 'completed'`. |
| `$sort` | Ranks doctors by `totalAppointments: -1`, then `completedAppointments: -1`. |
| `$limit` | Truncates the stream to the top `N` doctors (default `5`, max `100`) **before** performing any `$lookup` joins. |
| `$lookup` (`doctors`) + `$unwind` | Fetches doctor profile fields (`firstName`, `lastName`, `specialization`, `departmentId`) for only the top `N` doctors. |
| `$lookup` (`departments`) + `$unwind` | Fetches department name and code for those top `N` doctors. |
| `$project` | Builds `doctorName` via `$concat`, exposes department fields, and computes `completionRatePct` rounded to 2 decimals. |

#### Actual Pipeline (Trimmed)

```js
[
  // Optional: { $match: { date: rangeFilter } },
  {
    $group: {
      _id: '$doctorId',
      totalAppointments: { $sum: 1 },
      completedAppointments: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
    },
  },
  { $sort: { totalAppointments: -1, completedAppointments: -1 } },
  { $limit: limit },
  { $lookup: { from: 'doctors', localField: '_id', foreignField: '_id', as: 'doctor' } },
  { $unwind: '$doctor' },
  { $lookup: { from: 'departments', localField: 'doctor.departmentId', foreignField: '_id', as: 'department' } },
  { $unwind: '$department' },
  {
    $project: {
      _id: 0, doctorId: '$_id',
      doctorName: { $concat: ['Dr. ', '$doctor.firstName', ' ', '$doctor.lastName'] },
      specialization: '$doctor.specialization',
      departmentId: '$department._id', departmentName: '$department.name', departmentCode: '$department.code',
      totalAppointments: 1, completedAppointments: 1,
      completionRatePct: { $round: [{ $multiply: [{ $divide: ['$completedAppointments', '$totalAppointments'] }, 100] }, 2] },
    },
  },
]
```

#### Real Sample Output Row (Live Atlas)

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

#### Equivalent SQL (for Comparison)

```sql
WITH top_docs AS (
  SELECT doctor_id,
         COUNT(*) AS total_appointments,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_appointments
  FROM appointments
  GROUP BY doctor_id
  ORDER BY total_appointments DESC, completed_appointments DESC
  LIMIT 5
)
SELECT t.doctor_id, CONCAT('Dr. ', d.first_name, ' ', d.last_name) AS doctor_name,
       d.specialization, dep.id AS department_id, dep.name, dep.code,
       t.total_appointments, t.completed_appointments,
       ROUND((t.completed_appointments * 100.0) / t.total_appointments, 2) AS completion_rate_pct
FROM top_docs t
JOIN doctors d ON d.id = t.doctor_id
JOIN departments dep ON dep.id = d.department_id;
```

---

### 3. Top Diagnoses (`GET /api/analytics/top-diagnoses?limit=10`)

- **Collection:** `medicalRecords` (`MedicalRecord`)
- **Business Question:** *What are the most frequently recorded clinical diagnoses (and ICD/diagnosis codes) across patient visits?*

#### Stage-by-Stage Explanation

| Stage | Purpose |
| --- | --- |
| `$match` *(optional)* | When `?from=` or `?to=` is supplied, restricts encounter documents by `visitDate`. |
| `$group` | Groups by `$diagnosis`, retaining `$first: '$diagnosisCode'` and counting occurrences (`count`). |
| `$sort` | Orders diagnoses by `count: -1`, with alphabetical tie-breaking on `_id: 1`. |
| `$limit` | Caps results at the top `N` diagnoses (default `10`, max `100`). |
| `$project` | Suppresses `_id` and maps `_id` to `diagnosis` alongside `diagnosisCode` and `count`. |

#### Actual Pipeline (Trimmed)

```js
[
  // Optional: { $match: { visitDate: rangeFilter } },
  {
    $group: {
      _id: '$diagnosis',
      diagnosisCode: { $first: '$diagnosisCode' },
      count: { $sum: 1 },
    },
  },
  { $sort: { count: -1, _id: 1 } },
  { $limit: limit },
  { $project: { _id: 0, diagnosis: '$_id', diagnosisCode: 1, count: 1 } },
]
```

#### Real Sample Output Row (Live Atlas)

```json
{
  "diagnosis": "Essential Hypertension",
  "diagnosisCode": "I10",
  "count": 41
}
```

#### Equivalent SQL (for Comparison)

```sql
SELECT diagnosis, MIN(diagnosis_code) AS diagnosis_code, COUNT(*) AS count
FROM medical_records
GROUP BY diagnosis
ORDER BY count DESC, diagnosis ASC
LIMIT 10;
```

---

### 4. Monthly Patient Growth (`GET /api/analytics/monthly-patient-growth`)

- **Collection:** `patients` (`Patient`)
- **Business Question:** *How many new patients registered each UTC month (`YYYY-MM`), and how has the cumulative patient base grown over time?*

#### Stage-by-Stage Explanation

| Stage | Purpose |
| --- | --- |
| `$match` *(optional)* | Filters patients by `createdAt` window using the `{ createdAt: 1 }` index when date bounds are passed. |
| `$group` | Buckets registrations into `YYYY-MM` strings via `$dateToString` (`timezone: 'UTC'`) and counts `newPatients`. |
| `$sort` | Sorts monthly buckets chronologically (`_id: 1`) so the running sum progresses forward in time. |
| `$setWindowFields` | Computes `cumulativePatients` as a running `$sum` of `$newPatients` over `window: { documents: ['unbounded', 'current'] }`. |
| `$project` | Renames `_id` to `month` and suppresses `_id`. |

#### Actual Pipeline (Trimmed)

```js
[
  // Optional: { $match: { createdAt: rangeFilter } },
  {
    $group: {
      _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'UTC' } },
      newPatients: { $sum: 1 },
    },
  },
  { $sort: { _id: 1 } },
  {
    $setWindowFields: {
      sortBy: { _id: 1 },
      output: {
        cumulativePatients: { $sum: '$newPatients', window: { documents: ['unbounded', 'current'] } },
      },
    },
  },
  { $project: { _id: 0, month: '$_id', newPatients: 1, cumulativePatients: 1 } },
]
```

#### Real Sample Output Row (Live Atlas)

```json
{
  "month": "2026-12",
  "newPatients": 39,
  "cumulativePatients": 300
}
```

#### Equivalent SQL (for Comparison)

```sql
WITH monthly AS (
  SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM') AS month,
         COUNT(*) AS new_patients
  FROM patients
  GROUP BY 1
)
SELECT month, new_patients,
       SUM(new_patients) OVER (ORDER BY month ASC ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS cumulative_patients
FROM monthly
ORDER BY month ASC;
```

---

### 5. Appointment Status Breakdown (`GET /api/analytics/appointment-status-breakdown`)

- **Collection:** `appointments` (`Appointment`)
- **Business Question:** *What is the count and percentage share of appointments in each lifecycle status (`requested`, `confirmed`, `completed`, `cancelled`)?*

#### Stage-by-Stage Explanation

| Stage | Purpose |
| --- | --- |
| `$match` *(optional)* | Filters appointments by UTC `date` window when `?from=` / `?to=` is provided. |
| `$group` | Aggregates appointment count per `$status`. |
| `$setWindowFields` | Sums `$count` across `window: { documents: ['unbounded', 'unbounded'] }` to attach `totalAppointments` to every status row without collapsing rows. |
| `$project` | Renames `_id` to `status` and computes `percentage` (`round((count / totalAppointments) * 100, 2)`). |
| `$sort` | Orders statuses by `count: -1`, then `status: 1`. |

#### Actual Pipeline (Trimmed)

```js
[
  // Optional: { $match: { date: rangeFilter } },
  { $group: { _id: '$status', count: { $sum: 1 } } },
  {
    $setWindowFields: {
      output: {
        totalAppointments: { $sum: '$count', window: { documents: ['unbounded', 'unbounded'] } },
      },
    },
  },
  {
    $project: {
      _id: 0, status: '$_id', count: 1, totalAppointments: 1,
      percentage: { $round: [{ $multiply: [{ $divide: ['$count', '$totalAppointments'] }, 100] }, 2] },
    },
  },
  { $sort: { count: -1, status: 1 } },
]
```

#### Real Sample Output Row (Live Atlas)

```json
{
  "status": "completed",
  "count": 457,
  "totalAppointments": 600,
  "percentage": 76.17
}
```

#### Equivalent SQL (for Comparison)

```sql
WITH counts AS (
  SELECT status, COUNT(*) AS count
  FROM appointments
  GROUP BY status
)
SELECT status, count,
       SUM(count) OVER () AS total_appointments,
       ROUND((count * 100.0) / SUM(count) OVER (), 2) AS percentage
FROM counts
ORDER BY count DESC, status ASC;
```

---

### 6. Admin Dashboard `$facet` Pipeline (`GET /api/analytics/dashboard`)

- **Primary Collection:** `appointments` (`Appointment`), executed in `Promise.all` alongside KPI queries on `doctors`, `users`, `invoices`, and `medicines`.
- **Business Question:** *In one dashboard request, what are the overall status totals, today's breakdown, trailing 7-day volume/completion trend, and top 3 busiest doctors—alongside hospital-wide staff, billing, and pharmacy alert KPIs?*

#### Stage-by-Stage Explanation (`appointmentFacetPipeline`)

| Stage / Sub-Pipeline | Purpose |
| --- | --- |
| `$facet` (root) | Splits a **single pass** over `appointments` into 4 independent sub-pipelines (`byStatus`, `today`, `last7Days`, `topDoctors`) instead of 4 separate round-trips. |
| `byStatus` (`$group` -> `$project` -> `$sort`) | Counts all appointments per `status` and sorts descending by `count`. |
| `today` (`$match` -> `$group` -> `$project`) | Matches today's UTC day (`todayStart..todayEnd`) and groups counts by `status`. |
| `last7Days` (`$match` -> `$group` -> `$sort` -> `$project`) | Matches trailing 7 UTC days (`sevenDaysStart..todayEnd`), buckets by `%Y-%m-%d` via `$dateToString`, and counts total + completed appointments per day (zero-filled in JS afterward). |
| `topDoctors` (`$group` -> `$sort` -> `$limit: 3` -> `$lookup` x2 -> `$project`) | Groups by `doctorId`, sorts and limits to **top 3** first, then joins `doctors` and `departments` only for those 3 winners. |

#### Actual Pipeline (Trimmed)

```js
[
  {
    $facet: {
      byStatus: [
        { $group: { _id: '$status', count: { $sum: 1 } } },
        { $project: { _id: 0, status: '$_id', count: 1 } },
        { $sort: { count: -1, status: 1 } },
      ],
      today: [
        { $match: { date: { $gte: todayStart, $lte: todayEnd } } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
        { $project: { _id: 0, status: '$_id', count: 1 } },
      ],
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
            _id: 0, doctorId: '$_id',
            doctorName: { $concat: ['Dr. ', '$doctor.firstName', ' ', '$doctor.lastName'] },
            specialization: '$doctor.specialization',
            departmentId: '$department._id', departmentName: '$department.name', departmentCode: '$department.code',
            appointmentCount: 1, completedCount: 1,
          },
        },
      ],
    },
  },
]
```

#### Real Sample Output Row / Response Excerpt (Live Atlas)

```json
{
  "appointments": {
    "byStatus": { "requested": 28, "confirmed": 41, "completed": 457, "cancelled": 74 },
    "today": { "total": 1, "requested": 0, "confirmed": 1, "completed": 0, "cancelled": 0 },
    "last7Days": [
      { "date": "2026-12-09", "count": 5, "completed": 2 },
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
      }
    ]
  }
}
```

#### Equivalent SQL (for Comparison)

SQL has no single-query `$facet` operator returning 4 unrelated result shapes at once; the closest relational equivalent uses separate CTE queries or `UNION ALL` / multiple round-trips:

```sql
-- Facet 1 (byStatus)
SELECT status, COUNT(*) FROM appointments GROUP BY status;
-- Facet 2 (today)
SELECT status, COUNT(*) FROM appointments WHERE date BETWEEN :todayStart AND :todayEnd GROUP BY status;
-- Facet 3 (last7Days)
SELECT DATE(date) AS day, COUNT(*), SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END)
FROM appointments WHERE date BETWEEN :sevenDaysStart AND :todayEnd GROUP BY 1 ORDER BY 1;
-- Facet 4 (topDoctors) -> same as Busiest Doctors SQL with LIMIT 3
```

---

### Pipeline Optimization Techniques Observed in Code

1. **Early `$match` Filtering:**
   - `getRevenueByDepartment` places `{ $match: { status: { $in: ['paid', 'partial'] }, createdAt: ... } }` as Stage 1 **before** the 3-hop `$lookup` chain, discarding all `unpaid` invoices (70 of 457 seeded invoices) prior to joining `appointments`, `doctors`, and `departments`.
   - Date-bounded pipelines (`getBusiestDoctors`, `getTopDiagnoses`, `getMonthlyPatientGrowth`, `getAppointmentStatusBreakdown`) conditionally push `$match` as Stage 1 whenever `?from=` or `?to=` is supplied.
2. **`$sort` + `$limit` Before `$lookup`:**
   - In both `getBusiestDoctors` and the `topDoctors` facet of `getAdminDashboard`, `$group -> $sort -> $limit` runs **before** `$lookup` on `doctors` and `departments`. Instead of executing 42+ or hundreds of cross-collection lookups, MongoDB joins only the top `N` (default `5` or `3`) winning doctor IDs.
3. **Index Support:**
   - `invoices`: `{ status: 1, createdAt: -1 }` directly backs `getRevenueByDepartment`'s Stage 1 `$match` (`status` equality/IN + `createdAt` range). All `$lookup` targets (`appointments._id`, `doctors._id`, `departments._id`) use default unique `_id_` indexes.
   - `appointments`: `{ date: 1, status: 1 }` accelerates date-filtered `getBusiestDoctors` and `getAppointmentStatusBreakdown`. (Inside `$facet`, note that `today` and `last7Days` run `$match` inside facet sub-pipelines rather than at the top level because `byStatus` and `topDoctors` intentionally aggregate all-time appointments.)
   - `patients`: `{ createdAt: 1 }` backs date-bounded `getMonthlyPatientGrowth`.
   - `medicalRecords`: `{ diagnosis: 1 }` supports grouping/filtering on `diagnosis`.
4. **Parallelism Beyond `$facet` (`Promise.all`):**
   - `getAdminDashboard` runs the single-pass `appointments` `$facet` concurrently with lightweight `countDocuments` (`Doctor`, `User`, `Medicine`) and a single `$group` on `invoices` (`totalRevenue`, `outstandingAmount`, status counts), avoiding sequential network latency to Atlas.

### `$lookup` vs. Embedding Trade-Offs in HMS

| Pattern | Where Used in HMS | Why Chosen (Trade-Off) |
| --- | --- | --- |
| **Referencing + `$lookup`** | `invoices -> appointments -> doctors -> departments`; `appointments -> doctors -> departments` | Departments (`9`) and doctors (`21`) are shared master entities whose names, floors, or fees can be updated in one place without updating hundreds of historical `invoices` or `appointments`. Joins are acceptable because analytics queries run only for admins and are narrowed by early `$match` or `$limit`. |
| **Embedding (1:few Bounded)** | `doctors.weeklySchedule[]` (max 14), `patients.allergies[]` / `emergencyContact` / `address`, `medicalRecords.prescriptions[]` (max 30) & `labOrders[]` (max 25), `invoices.lineItems[]` | Sub-documents are bounded in size (well below MongoDB's 16 MB BSON limit) and always read/written with their parent. Embedding removes `$lookup` overhead from hot operational paths (appointment booking, clinical EHR reads, invoice payment). |
| **Snapshot Embedding** | `invoices.lineItems[].unitPrice` & `description` copied from `medicines` at dispense time | Pure referencing would corrupt past invoices whenever `medicines.price` changes; storing a price snapshot preserves financial immutability while keeping `referenceId` for traceability. |

---

## PART B — Multi-Document ACID Transactions (`dispenseMedicinesToInvoice`)

### 1. ACID Properties in the HMS Pharmacy-Dispensing Context

Implemented in [`dispenseMedicinesToInvoice`](../backend/services/dispenseService.js#L45-L163) and exposed via `POST /api/invoices/:id/dispense` (receptionist-only):

- **Atomicity (All-or-Nothing):** Dispensing `K` medicines onto an unpaid invoice performs `K` conditional updates on `medicines` plus `1` read-modify-save on `invoices`. Wrapping them in `session.withTransaction(...)` ensures that if the `2nd` medicine fails (insufficient stock, expired, inactive, or missing) or the invoice status is not `'unpaid'`, MongoDB aborts the transaction and rolls back all prior stock decrements.
- **Consistency (Invariant Preservation):** Database state transitions from one valid state to another: `Medicine.stock` never drops below `0` (enforced both by the conditional filter `stock: { $gte: quantity }` and schema/JSON-Schema `min: 0`), expired/inactive medicines cannot be dispensed, `invoice.total` equals the sum of `lineItems[].subtotal`, and `invoice.status === 'unpaid'` is preserved before payment.
- **Isolation (Snapshot Isolation + Document Write Locks):** Under MongoDB WiredTiger Snapshot Isolation, concurrent transactions operate on point-in-time snapshots and do not expose uncommitted stock decrements or partial line-item pushes to other readers. Concurrent writes to the same `Medicine` document serialize via WiredTiger document-level write locks and optimistic `WriteConflict` detection.
- **Durability (Replica-Set Oplog & Journal):** Once `withTransaction` commits on the Atlas replica-set primary, writes are recorded in the WiredTiger journal and replicated to replica-set members' oplogs according to the connection's write concern (`w=majority` in `.env.example`), surviving node restarts or failover.

### 2. Dispense Scenario & Price Snapshot

When a pharmacist/receptionist dispenses `[ { medicineId, quantity }, ... ]` against an `unpaid` invoice (`POST /api/invoices/:id/dispense`):
1. The service opens a client session and starts a transaction.
2. It loads the target `Invoice` inside the session and rejects (`404` or `409`) if missing or if `invoice.status !== 'unpaid'`.
3. For each requested item, it atomically decrements `Medicine.stock` by `quantity` **only if** `stock >= quantity`, `isActive === true`, and `expiryDate > now`.
4. If the conditional update modifies `0` documents, it inspects the medicine inside the same session to determine the exact reason (not found, inactive, expired, or insufficient stock) and throws `AppError(..., 409)`, aborting the entire transaction.
5. Otherwise, it reads the medicine's current `name` and `price`, constructs an embedded `lineItems` entry (`itemType: 'medicine'`, `referenceId`, `description: medicine.name`, `quantity`, `unitPrice`, `subtotal`), pushes all new line items onto `invoice.lineItems`, recomputes `invoice.total`, and saves `invoice` with `{ session }`.
6. **Price Snapshot:** Because `unitPrice` and `description` are copied into `invoice.lineItems` at dispense time, later catalog price updates (`Medicine.price`) never alter historical invoices (verified by Test 1c in `transaction.test.js`).

### 3. Flow & Rollback Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor R as Receptionist
    participant C as invoiceController
    participant S as dispenseService
    participant M as MongoDB Atlas Session (Primary)

    R->>C: POST /api/invoices/:id/dispense { items }
    C->>S: dispenseMedicinesToInvoice({ invoiceId, items })
    S->>M: startSession() + session.withTransaction()
    S->>M: Invoice.findById(invoiceId).session(session)
    alt Invoice missing or status != "unpaid"
        S-->>M: throw AppError (404 / 409) -> abortTransaction()
        M-->>S: Rollback (no writes committed)
        S-->>C: Reject with 404 / 409
    else Invoice is "unpaid"
        loop For each item { medicineId, quantity }
            S->>M: Medicine.updateOne({ _id, stock: {$gte: qty}, isActive: true, expiryDate: {$gt: now} }, { $inc: { stock: -qty } }, { session })
            alt modifiedCount !== 1 (insufficient stock / expired / inactive / missing)
                S->>M: Medicine.findById(medicineId).session(session) (build 409 reason)
                S-->>M: throw AppError(409) -> abortTransaction()
                M-->>S: Rollback all earlier Medicine $inc writes
                S-->>C: Reject with 409 Conflict
            else modifiedCount === 1
                S->>M: Medicine.findById(medicineId).select("name price").session(session)
                S->>S: Snapshot unitPrice & subtotal into dispensedLineItems[]
            end
        end
        S->>S: Push dispensedLineItems & recompute invoice.total
        S->>M: invoice.save({ session })
        M-->>S: commitTransaction()
        S-->>C: { invoiceId, dispensedItems, total }
        C-->>R: 200 OK + populated invoice
    end
```

### 4. Key Code Excerpt & Conditional `$inc` Concurrency Safety

Excerpt from [`backend/services/dispenseService.js`](../backend/services/dispenseService.js#L50-L157):

```js
const session = await mongoose.startSession();
try {
  let result;
  await session.withTransaction(async () => {
    const now = new Date();
    const dispensedLineItems = [];

    const invoice = await Invoice.findById(invoiceId).session(session);
    if (!invoice) throw new AppError('Invoice not found.', 404);
    if (invoice.status !== 'unpaid') {
      throw new AppError(`Cannot dispense ... status is '${invoice.status}'`, 409);
    }

    for (const rawItem of items) {
      const quantity = Number(rawItem.quantity);
      const updateResult = await Medicine.updateOne(
        { _id: rawItem.medicineId, stock: { $gte: quantity }, isActive: true, expiryDate: { $gt: now } },
        { $inc: { stock: -quantity } },
        { session }
      );

      if (updateResult.modifiedCount !== 1) {
        // Inspect failing medicine inside session & throw 409 -> aborts whole transaction
        ...
      }

      const medicine = await Medicine.findById(rawItem.medicineId).select('name price').session(session).lean();
      const unitPrice = roundCurrency(medicine.price);
      dispensedLineItems.push({
        itemType: 'medicine', referenceId: medicine._id, description: medicine.name,
        quantity, unitPrice, subtotal: roundCurrency(quantity * unitPrice),
      });
    }

    invoice.lineItems.push(...dispensedLineItems);
    invoice.total = roundCurrency(invoice.lineItems.reduce((sum, item) => sum + item.subtotal, 0));
    await invoice.save({ session });
    result = { invoiceId: invoice._id, dispensedItems: dispensedLineItems, total: invoice.total };
  });
  return result;
} finally {
  await session.endSession();
}
```

#### Why Conditional `$inc` Prevents Overselling Under Concurrency

- **Eliminates TOCTOU Races:** A naive `findById` -> `if (med.stock >= qty)` -> `med.save()` pattern has a Time-of-Check to Time-of-Use gap: two concurrent receptionists reading `stock = 3` for `qty = 2` could both pass the JS check and write `stock = 1` or `-1` (lost update / overselling).
- **Atomic Predicate + Mutation:** Putting `stock: { $gte: quantity }` inside `Medicine.updateOne` forces MongoDB WiredTiger to evaluate the stock predicate and apply `$inc: { stock: -quantity }` atomically under a document-level write lock.
- **Snapshot Isolation + Automatic `WriteConflict` Retry:** When two transactions concurrently try to decrement the same `Medicine` document, the first acquires the write lock and commits `stock: 3 -> 1`. The second hits a WiredTiger `WriteConflict` (`TransientTransactionError`). Because `session.withTransaction(...)` automatically aborts and retries the callback on a **fresh snapshot**, the second attempt now sees `stock = 1`, fails `stock: { $gte: 2 }`, yields `modifiedCount: 0`, and returns `409 Conflict` instead of overselling.
- **Idempotent Retry Hygiene:** Per-attempt state (`now`, `dispensedLineItems`) is declared *inside* the `withTransaction` callback so a transient retry never leaks duplicate line items from the aborted attempt.

### 5. Why a Replica Set Is Required (MongoDB Atlas)

MongoDB only supports multi-document ACID transactions on **replica sets** (and sharded clusters), not on standalone `mongod` instances:
- Multi-document transactions rely on the replica set's **oplog** (`local.oplog.rs`) and logical session infrastructure to record all operations of a transaction as an atomic commit entry, coordinate snapshot timestamps across reads/writes, and support rollback on abort or failover.
- In HMS, `backend/.env.example` configures an Atlas SRV replica-set URI (`mongodb+srv://<username>:<password>@<cluster>.mongodb.net/hms?retryWrites=true&w=majority`), and `npm run test:transaction` connects directly to the Atlas replica-set host (`ac-jlhmzl4-shard-00-00.qks66hj.mongodb.net`).

### 6. Write Concern & Read Concern Used

- **What the code explicitly sets:**
  - [`backend/services/dispenseService.js`](../backend/services/dispenseService.js#L50-L55) calls `mongoose.startSession()` and `session.withTransaction(async () => ...)` **without** passing explicit `readConcern`, `writeConcern`, or `readPreference` option objects.
  - [`backend/config/db.js`](../backend/config/db.js#L52-L58) calls `mongoose.connect(uri, { bufferCommands: false, serverSelectionTimeoutMS: 5000, socketTimeoutMS: 30000, maxPoolSize: ... })` without overriding `w` or `readConcern` in code.
- **Effective defaults in effect:**
  - Write concern comes from `MONGO_URI` (documented in `backend/.env.example` as `?retryWrites=true&w=majority`), meaning committed transactions wait for majority replica-set acknowledgment.
  - Read concern and transaction commit semantics fall back to MongoDB Node.js driver / Mongoose (`^9.13.4`) defaults for `withTransaction()` (snapshot-isolated reads within the transaction and majority write concern when `w=majority` is configured on the connection/client).

### 7. Verification Suite Results (`npm run test:transaction`)

Executed live against MongoDB Atlas (`hms` database on `ac-jlhmzl4-shard-00-00.qks66hj.mongodb.net`) via [`backend/tests/transaction.test.js`](../backend/tests/transaction.test.js) (`Duration: 21s`, **10 PASS, 0 FAIL**):

| Test Group | Scenario Tested | Real Observed Result |
| --- | --- | --- |
| **Test 1 — Success + Price Snapshot** (`Test 1a`, `1b`, `1c`) | Dispense 3 units of `TX-Amox` (`stock: 20`, `price: 12.5`) and 4 units of `TX-Para` (`stock: 15`, `price: 7.25`) onto `inv1` (`initialPrice: 100`, `unpaid`); then mutate `TX-Amox.price` to `99.99`. | `[PASS]` HTTP `200`; `med1Stock=17`, `med2Stock=11`; `inv1` `items=3`, `total=166.5` (`100 + 37.5 + 29`); after catalog bump to `99.99`, `inv1` kept `unitPrice=12.5` and `total=166.5`. |
| **Test 2 — Rollback Proof** (`Test 2a`, `2b`) | Dispense 2 items onto `inv2` (`total: 50`): 1st item `TX-Amox` (`qty: 5`, valid), 2nd item `TX-LowStock` (`qty: 5`, only `stock: 2` available). | `[PASS]` HTTP `409` naming `TX-LowStock-*` (`requested 5, available 2`); 1st medicine stock stayed `17`, 2nd stayed `2`, and `inv2` stayed `items=1, total=50`. |
| **Test 3 — Concurrency Race** (`Test 3a`, `3b`) | Fire `Promise.all` with two simultaneous requests (`invRaceA`, `invRaceB`, each `total: 40`) each requesting `qty: 2` of `TX-Race` (`stock: 3`, `price: 25.0`). | `[PASS]` Responses were `statuses=[409, 200]`; `409` message reported `requested 2, available 1`; final `medRaceStock=1` (never oversold) and `invoiceTotals=[40, 90]`. |
| **Additional Guards** (`RBAC`, `Expired`, `Paid`) | Doctor role calling dispense; expired medicine as 2nd item after valid 1st item; dispensing onto a `paid` invoice. | `[PASS]` Doctor -> `403`; expired item -> `409` with `med1Stock=17` rolled back; paid invoice -> `409` with `med1Stock=17` unchanged. |

*(All 5 temporary invoices, 5 temporary appointments, and 5 temporary medicines were cleaned up automatically after assertions.)*

### 8. Limitations & Architectural Trade-Offs

- **Transaction Time Limit:** MongoDB aborts transactions exceeding `transactionLifetimeLimitSeconds` (60s server default), and `dispenseMedicinesToInvoice` must also complete within the Express/Atlas `socketTimeoutMS: 30000` (and serverless HTTP timeout on Vercel). Transactions should therefore never include slow external HTTP calls or unbounded loops.
- **Retries on `TransientTransactionError`:** Under write-heavy contention on a popular medicine document, WiredTiger raises `WriteConflict` (`TransientTransactionError`). `session.withTransaction()` retries automatically (up to MongoDB's 120s driver retry window), which adds tail latency and requires keeping the callback body idempotent (no side effects like emails or mutating outer variables inside the callback).
- **Cost vs. Single-Document Atomicity:** Multi-document transactions hold WiredTiger snapshot pins/write locks longer and incur extra `commitTransaction` network round-trips to Atlas compared to single-document operations (`findOneAndUpdate`, `$push`).
- **Why Embedding `lineItems[]` Minimizes Transaction Needs:** Because `invoices.lineItems[]` is embedded inside a single `Invoice` document, regular billing operations in [`invoiceController.js`](../backend/controllers/invoiceController.js) (`createInvoice`, `updateInvoice`, `recordPayment`) only touch one document and achieve atomicity for free at the document boundary—reserving multi-document ACID transactions strictly for cross-collection pharmacy dispensing.

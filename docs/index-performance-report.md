# HMS MongoDB Index Performance Report

> **Project:** Hospital Management System (HMS) — Advanced Database (ADB) Semester Project  
> **Database:** MongoDB Atlas (`hms` database, replica-set host `ac-jlhmzl4-shard-00-00.qks66hj.mongodb.net`)  
> **Dataset Size at Benchmark:** `2,249` total documents across `8` collections (`600` appointments, `457` invoices, `457` medicalRecords, `325` users, `300` patients, `80` medicines, `21` doctors, `9` departments)  
> **Benchmark Script:** `npm run db:indexes` (`backend/seed/indexAnalysis.js`)

---

## 1. Complete Inventory of Active Atlas Indexes

All `39` indexes below were verified directly against the live MongoDB Atlas `hms` database via `db.collection.listIndexes()`. Every collection includes MongoDB's mandatory `_id_` primary key index plus schema-defined unique, compound, sparse, partial-unique, and weighted text indexes.

| Collection | Docs | Index Name | Index Keys | Options | Feature / Query Served |
| --- | ---: | --- | --- | --- | --- |
| `appointments` | 600 | `_id_` | `{ _id: 1 }` | `unique` (default) | Primary key lookups (`GET /api/appointments/:id`, status transitions, `$lookup` from `invoices` / `medicalRecords`) |
| `appointments` | 600 | `unique_active_doctor_slot_idx` | `{ doctorId: 1, date: 1, timeSlot: 1 }` | `unique: true`, `partialFilterExpression: { status: { $in: ['requested', 'confirmed'] } }` | Prevents concurrent double-booking on active slots (`POST /api/appointments`, `PATCH /api/appointments/:id/reschedule`, `confirm`) and accelerates `GET /api/appointments/available-slots` |
| `appointments` | 600 | `patientId_1_date_-1` | `{ patientId: 1, date: -1 }` | — | Patient appointment history and upcoming bookings sorted by date (`GET /api/appointments` for `patient` role or `patientId` filter) |
| `appointments` | 600 | `doctorId_1_status_1_date_1` | `{ doctorId: 1, status: 1, date: 1 }` | — | Doctor appointment queue filtered by status/date (`GET /api/appointments` for `doctor` role) and benchmark Query (a) |
| `appointments` | 600 | `date_1_status_1` | `{ date: 1, status: 1 }` | — | Date-windowed admin analytics (`busiest-doctors`, `appointments-over-time`, `$facet` dashboard `today` / `last7Days` / `byStatus`) |
| `departments` | 9 | `_id_` | `{ _id: 1 }` | `unique` (default) | Primary key lookups (`populate('departmentId')` and `$lookup` from `doctors.departmentId`) |
| `departments` | 9 | `name_1` | `{ name: 1 }` | `unique: true` | Enforces unique department names on admin creation (`POST /api/admin/departments`) |
| `departments` | 9 | `code_1` | `{ code: 1 }` | `unique: true` | Enforces unique department codes (`CARD`, `NEUR`, etc.) and supports code-based lookups in doctor filters |
| `departments` | 9 | `isActive_1_name_1` | `{ isActive: 1, name: 1 }` | — | Active department dropdowns and directory listings sorted alphabetically (`GET /api/departments`, `GET /api/admin/departments`) |
| `doctors` | 21 | `_id_` | `{ _id: 1 }` | `unique` (default) | Primary key lookups (`GET /api/doctors/:id`, `populate('doctorId')`, `$lookup` from `appointments`) |
| `doctors` | 21 | `userId_1` | `{ userId: 1 }` | `unique: true` | 1:1 link between `users` and `doctors` (`GET /api/doctors/me` and ownership resolution) |
| `doctors` | 21 | `licenseNumber_1` | `{ licenseNumber: 1 }` | `unique: true` | Enforces unique medical license numbers during admin doctor onboarding/editing (`POST`/`PUT /api/admin/doctors`) |
| `doctors` | 21 | `departmentId_1_isAvailable_1` | `{ departmentId: 1, isAvailable: 1 }` | — | Doctor directory and booking filters by department and availability (`GET /api/doctors?departmentId=...&isAvailable=true`) |
| `doctors` | 21 | `specialization_1` | `{ specialization: 1 }` | — | Filtering doctor lists by clinical specialization (`GET /api/doctors`, `GET /api/admin/doctors`) |
| `invoices` | 457 | `_id_` | `{ _id: 1 }` | `unique` (default) | Primary key lookups (`GET/PUT /api/invoices/:id`, `PATCH /api/invoices/:id/pay`, atomic `POST /api/invoices/:id/dispense`) |
| `invoices` | 457 | `invoiceNumber_1` | `{ invoiceNumber: 1 }` | `unique: true` | Enforces unique `INV-YYYY-XXXX` numbers and prefix scan during sequential `generateInvoiceNumber` |
| `invoices` | 457 | `appointmentId_1` | `{ appointmentId: 1 }` | `unique: true` | Enforces 1:1 billing per appointment (returns `409 Conflict` on duplicate invoice creation) |
| `invoices` | 457 | `patientId_1_createdAt_-1` | `{ patientId: 1, createdAt: -1 }` | — | Patient billing history sorted newest first (`GET /api/invoices` for `patient` role) |
| `invoices` | 457 | `status_1_createdAt_-1` | `{ status: 1, createdAt: -1 }` | — | Receptionist/admin invoice lists by payment status and `GET /api/analytics/revenue-by-department` (`status` + `createdAt` match) |
| `invoices` | 457 | `patientId_1_status_1_createdAt_-1` | `{ patientId: 1, status: 1, createdAt: -1 }` | — | Patient billing filtered by payment status (`GET /api/invoices?patientId=...&status=...`) and benchmark Query (c) |
| `medicalRecords` | 457 | `_id_` | `{ _id: 1 }` | `unique` (default) | Primary key lookups (`GET/PUT /api/records/:id`) |
| `medicalRecords` | 457 | `appointmentId_1` | `{ appointmentId: 1 }` | `unique: true` | Enforces one clinical encounter record per appointment (`409 Conflict` duplicate guard in `POST /api/records`) |
| `medicalRecords` | 457 | `patientId_1_visitDate_-1` | `{ patientId: 1, visitDate: -1 }` | — | Chronological patient EHR timeline (`GET /api/records/patient/:patientId/history`, patient `GET /api/records`) |
| `medicalRecords` | 457 | `doctorId_1_visitDate_-1` | `{ doctorId: 1, visitDate: -1 }` | — | Doctor's authored encounter history sorted newest first (`GET /api/records` for `doctor` role) |
| `medicalRecords` | 457 | `diagnosis_1` | `{ diagnosis: 1 }` | — | Supports diagnosis grouping/filtering (`GET /api/analytics/top-diagnoses`, clinical record queries) |
| `medicalRecords` | 457 | `diagnosisCode_1` | `{ diagnosisCode: 1 }` | `sparse: true` | Optional ICD/diagnosis code lookups without indexing documents that omit `diagnosisCode` |
| `medicines` | 80 | `_id_` | `{ _id: 1 }` | `unique` (default) | Primary key lookups and atomic guarded stock decrement (`findOneAndUpdate({ _id, stock: { $gte: qty } })` in `dispenseService.js`) |
| `medicines` | 80 | `name_1` | `{ name: 1 }` | `unique: true` | Enforces unique medicine names and supports alphabetical catalog sorting (`GET /api/medicines` `.sort({ name: 1 })`) |
| `medicines` | 80 | `stock_1_reorderLevel_1` | `{ stock: 1, reorderLevel: 1 }` | — | Low-stock alert query (`GET /api/medicines/low-stock` with `stock <= maxReorder` bound) and benchmark Query (d) |
| `medicines` | 80 | `expiryDate_1` | `{ expiryDate: 1 }` | — | Expiring-soon and expired inventory alerts (`GET /api/medicines/expiring`, dashboard 30-day expiry counter) |
| `patients` | 300 | `_id_` | `{ _id: 1 }` | `unique` (default) | Primary key lookups (`GET/PUT /api/patients/:id`, `populate('patientId')`) |
| `patients` | 300 | `userId_1` | `{ userId: 1 }` | `unique: true` | 1:1 link between `users` and `patients` during login/registration and patient profile resolution |
| `patients` | 300 | `mrn_1` | `{ mrn: 1 }` | `unique: true` | Enforces unique Medical Record Numbers (`MRN-YYYY-XXXX`) and supports prefix lookup in `generateMrn` |
| `patients` | 300 | `patient_search_text_idx` | `{ _fts: "text", _ftsx: 1 }` *(on `firstName`, `lastName`, `mrn`, `phone`)* | `text` (`weights: { mrn: 10, firstName: 5, lastName: 5, phone: 3 }`, `default_language: "english"`) | Receptionist/admin weighted patient search (`GET /api/patients?search=...`) and benchmark Query (b) |
| `patients` | 300 | `createdAt_1` | `{ createdAt: 1 }` | — | Date-windowed monthly patient registration growth aggregation (`GET /api/analytics/monthly-patient-growth`) |
| `users` | 325 | `_id_` | `{ _id: 1 }` | `unique` (default) | Primary key lookups (`authenticate` middleware `User.findById(decoded.id)`, `populate('userId')`) |
| `users` | 325 | `email_1` | `{ email: 1 }` | `unique: true` | $O(\log N)$ authentication login lookup (`POST /api/auth/login`) and duplicate-email guards across registration endpoints |
| `users` | 325 | `role_1_isActive_1` | `{ role: 1, isActive: 1 }` | — | Filtering staff/patients by role and active status (`GET /api/admin/receptionists`, `GET /api/patients?isActive=...`, dashboard active patient count) |
| `users` | 325 | `refId_1` | `{ refId: 1 }` | `sparse: true` | Reverse lookup from `Doctor` / `Patient` profile ID to `User` while omitting `null` `refId` values for `admin`/`receptionist` accounts |

---

## 2. Before vs. After `explain("executionStats")` Benchmarks

All measurements below were captured live against MongoDB Atlas (`hms`) by running `npm run db:indexes` (`backend/seed/indexAnalysis.js`).

### a) Appointments by `doctorId` + Date Range (`appointments`, 600 docs)

- **Query:**
  ```js
  db.appointments.find({
    doctorId: ObjectId("6b1ecbd563df7f2f2d4e5411"),
    date: { $gte: rangeStart, $lte: rangeEnd } // 30-day window
  })
  ```
- **Before vs. After:**
  - **BEFORE (`hint({ $natural: 1 })`):** `stage = COLLSCAN`, `totalDocsExamined = 600`, `nReturned = 4`, `executionTimeMillis = 0`
  - **AFTER (`doctorId_1_status_1_date_1`):** `stage = IXSCAN`, `totalKeysExamined = 11`, `totalDocsExamined = 4`, `nReturned = 4`, `executionTimeMillis = 1`
- **Improvement Ratio:** `600 / 4 = 150.0x` fewer documents examined (`99.33%` reduction).
- **Analysis:** Even though `status` sits between `doctorId` and `date` in `doctorId_1_status_1_date_1`, MongoDB bounds `doctorId` by equality and scans `11` index keys across the status enum prefixes before fetching only the `4` matching appointment documents (`totalDocsExamined == nReturned`).

---

### b) Patients Weighted Text Search by Name (`patients`, 300 docs)

- **Query:**
  - **BEFORE (unindexed equivalent):**
    ```js
    db.patients.find({
      $or: [
        { firstName: { $regex: "Addison", $options: "i" } },
        { lastName: { $regex: "Addison", $options: "i" } }
      ]
    })
    ```
  - **AFTER (indexed `$text` search):**
    ```js
    db.patients.find({ $text: { $search: "Addison" } })
    ```
  *(Note: MongoDB `$text` requires a text index and rejects `.hint({ $natural: 1 })`, so an unindexed case-insensitive `$regex` query represents the pre-index baseline.)*
- **Before vs. After:**
  - **BEFORE (`$regex`):** `stage = COLLSCAN`, `totalDocsExamined = 300`, `nReturned = 2`, `executionTimeMillis = 0`
  - **AFTER (`patient_search_text_idx`):** `stage = IXSCAN`, `totalKeysExamined = 2`, `totalDocsExamined = 2`, `nReturned = 2`, `executionTimeMillis = 1`
- **Improvement Ratio:** `300 / 2 = 150.0x` fewer documents examined (`99.33%` reduction).
- **Analysis:** Replacing unanchored/case-insensitive `$regex` scans with `patient_search_text_idx` eliminates full-collection scans and yields a `1:1` ratio of examined keys and documents to returned records while ranking matches across `mrn`, `firstName`, `lastName`, and `phone`.

---

### c) Invoices by `patientId` + `status` (`invoices`, 457 docs)

- **Query:**
  ```js
  db.invoices.find({
    patientId: ObjectId("6b1ecbd663df7f2f2d4e5677"),
    status: "unpaid"
  })
  ```
- **Before vs. After:**
  - **BEFORE (`hint({ $natural: 1 })`):** `stage = COLLSCAN`, `totalDocsExamined = 457`, `nReturned = 1`, `executionTimeMillis = 0`
  - **AFTER (`patientId_1_status_1_createdAt_-1`):** `stage = IXSCAN`, `totalKeysExamined = 1`, `totalDocsExamined = 1`, `nReturned = 1`, `executionTimeMillis = 0`
- **Improvement Ratio:** `457 / 1 = 457.0x` fewer documents examined (`99.78%` reduction).
- **Analysis:** With equality fields (`patientId`, `status`) leading the compound key, MongoDB jumps straight to the single matching key (`totalKeysExamined = 1`) and reads only `1` document (`totalDocsExamined = 1`), avoiding both a 457-document collection scan and scanning all other paid/partial invoices belonging to that patient.

---

### d) Medicines Low-Stock Alert (`stock <= reorderLevel`) (`medicines`, 80 docs)

- **Query:**
  - **BEFORE (pure field-to-field `$expr`):**
    ```js
    db.medicines.find({ $expr: { $lte: ["$stock", "$reorderLevel"] } })
    ```
  - **AFTER (constant upper-bound pre-filter + `$expr`):**
    ```js
    db.medicines.find({
      stock: { $lte: 50 }, // max(reorderLevel) = 50
      $expr: { $lte: ["$stock", "$reorderLevel"] }
    })
    ```
- **Before vs. After:**
  - **BEFORE (pure `$expr`):** `stage = COLLSCAN`, `totalDocsExamined = 80`, `nReturned = 14`, `executionTimeMillis = 0`
  - **AFTER (`stock_1_reorderLevel_1`):** `stage = IXSCAN`, `totalKeysExamined = 14`, `totalDocsExamined = 14`, `nReturned = 14`, `executionTimeMillis = 1`
- **Improvement Ratio:** `80 / 14 = 5.71x` fewer documents examined (`82.50%` reduction).
- **Analysis:** MongoDB B-tree indexes cannot evaluate field-to-field comparisons inside `$expr` on their own, so pure `$expr` always degrades to `COLLSCAN`. Pre-computing `max(reorderLevel) = 50` and adding `stock: { $lte: 50 }` lets the query planner use `stock_1_reorderLevel_1` via `IXSCAN`, examining only the `14` candidate documents that satisfy the threshold.

---

## 3. Benchmark Summary Table

| # | Query Pattern | Collection | Index Used (After) | Before Stage | After Stage | Docs Examined (Before -> After) | `nReturned` | Time (Before -> After) | Docs Examined Reduction | Improvement Ratio |
| --- | --- | --- | --- | --- | --- | --- | ---: | --- | ---: | ---: |
| a | Appointments by `doctorId` + 30-day `date` range | `appointments` | `doctorId_1_status_1_date_1` | `COLLSCAN` | `IXSCAN` | `600 -> 4` | `4` | `0 ms -> 1 ms` | `99.33%` | `150.0x` |
| b | Patients search by name (`"Addison"`) | `patients` | `patient_search_text_idx` | `COLLSCAN` | `IXSCAN` | `300 -> 2` | `2` | `0 ms -> 1 ms` | `99.33%` | `150.0x` |
| c | Invoices by `patientId` + `status: "unpaid"` | `invoices` | `patientId_1_status_1_createdAt_-1` | `COLLSCAN` | `IXSCAN` | `457 -> 1` | `1` | `0 ms -> 0 ms` | `99.78%` | `457.0x` |
| d | Medicines where `stock <= reorderLevel` | `medicines` | `stock_1_reorderLevel_1` | `COLLSCAN` | `IXSCAN` | `80 -> 14` | `14` | `0 ms -> 1 ms` | `82.50%` | `5.71x` |

---

## 4. Core Indexing Concepts Applied in HMS

### 4.1 ESR Rule (Equality, Sort, Range) for Compound Indexes
For compound B-tree indexes, optimal key order follows **E → S → R**:
1. **Equality (`E`)** fields first so the index narrows directly to a tight contiguous prefix.
2. **Sort (`S`)** fields next so matching keys are already ordered and MongoDB avoids a blocking in-memory `SORT` stage.
3. **Range (`R`)** fields (`$gte`, `$lte`, `$in` over wide ranges) last because range scans fan out across subtrees.

Applications in HMS:
- `invoices` (`{ patientId: 1, status: 1, createdAt: -1 }`, `{ patientId: 1, createdAt: -1 }`, `{ status: 1, createdAt: -1 }`): Places equality predicates (`patientId`, `status`) ahead of the descending sort key (`createdAt: -1`).
- `medicalRecords` (`{ patientId: 1, visitDate: -1 }`, `{ doctorId: 1, visitDate: -1 }`): Equality on `patientId`/`doctorId`, followed by descending chronological sort on `visitDate`.
- `appointments` (`{ doctorId: 1, status: 1, date: 1 }`): Places equality keys (`doctorId`, `status`) before the date range (`date`). Benchmark Query (a) omits `status`, which illustrates the ESR trade-off: MongoDB still uses the `doctorId` prefix and inspects `11` index keys across status values before retrieving only the `4` matching documents.

### 4.2 Selectivity
Selectivity measures how sharply an index predicate narrows down candidate documents (`nReturned / totalDocsExamined`; lower match fraction = higher selectivity).
- High-cardinality unique keys (`users.email`, `patients.mrn`, `invoices.invoiceNumber`, `doctors.licenseNumber`) have maximal selectivity (`1 / N`).
- Low-cardinality booleans (`isActive`, `isAvailable`) are poor standalone indexes because each value matches roughly half or more of a collection. In HMS, booleans are always paired **after** a selective or grouping key (`doctors`: `{ departmentId: 1, isAvailable: 1 }`; `users`: `{ role: 1, isActive: 1 }`) or paired with a sort key (`departments`: `{ isActive: 1, name: 1 }`).
- Across all 4 benchmarks, switching to `IXSCAN` achieved **`1.00` (`100%`) document-scan precision** (`totalDocsExamined === nReturned`).

### 4.3 Covered Queries
A **covered query** is satisfied entirely from the index B-tree without touching collection documents (`totalDocsExamined === 0`, no `FETCH` stage). This requires: (1) all queried fields are part of the index, (2) every projected field is in the index, and (3) `_id` is explicitly excluded (`{ _id: 0 }`) unless `_id` is part of the index.
- In HMS, primary API endpoints and the 4 benchmark queries return full records (and often `.populate()` referenced profiles), so they intentionally perform a `FETCH` (`totalDocsExamined == nReturned > 0`).
- Even sequential ID generators (`generateInvoiceNumber` selecting `'invoiceNumber'` and `generateMrn` selecting `'mrn'`) keep `_id` in the default projection; adding `.select({ _id: 0, invoiceNumber: 1 })` or projecting `{ _id: 0, patientId: 1, status: 1, createdAt: 1 }` on `invoices` makes those lookups true `0`-document-examined covered queries.

### 4.4 Partial Unique Index for Double-Booking Prevention
The `appointments` collection defines `unique_active_doctor_slot_idx` on `{ doctorId: 1, date: 1, timeSlot: 1 }` with:
```js
{
  unique: true,
  partialFilterExpression: { status: { $in: ['requested', 'confirmed'] } }
}
```
- **Why partial instead of global unique:** A plain unique index on `(doctorId, date, timeSlot)` would forbid re-booking a slot after an appointment is `cancelled`. With `partialFilterExpression`, MongoDB enforces slot uniqueness at the storage-engine level **only** while an appointment is `requested` or `confirmed`—preventing race-condition double-bookings (`E11000` mapped to HTTP `409 Conflict`) while automatically freeing cancelled slots and keeping the index smaller by excluding historical `completed`/`cancelled` documents.

### 4.5 Weighted Text Index
`patients` defines `patient_search_text_idx` over `firstName`, `lastName`, `mrn`, and `phone` with weights:
```js
{ mrn: 10, firstName: 5, lastName: 5, phone: 3 }
```
MongoDB tokenizes and English-stems text fields into an inverted index and computes `$meta: 'textScore'` as a weighted sum. Assigning `mrn: 10` ensures exact/prefix MRN searches outrank name matches (`5`), which outrank phone token matches (`3`), powering `GET /api/patients?search=...` without slow `$regex` collection scans.

### 4.6 Why a TTL Index Was NOT Used on Clinical Data
MongoDB TTL indexes (`expireAfterSeconds`) run a background thread (~every 60 seconds) that **permanently deletes** documents once their timestamp expires.
- **No TTL index was placed on any of the 8 core HMS collections** (`users`, `patients`, `doctors`, `appointments`, `medicalRecords`, `invoices`, `medicines`, `departments`), because clinical encounters, prescriptions, patient demographics, appointments, and financial invoices require long-term auditability and legal retention; automatic deletion would also break `ObjectId` references across collections.
- Instead, HMS deactivates staff/patients/medicines via soft flags (`isActive: false`) and tracks expiring pharmacy stock via queries on `expiryDate_1`. TTL indexes are reserved strictly for ephemeral operational data (e.g., OTP/password-reset tokens or temporary API session caches).

---

## 5. Honest Limitations & Measurement Context

1. **Small Seeded Dataset (`2,249` documents total):** With `80–600` documents per collection, the entire working set fits inside MongoDB WiredTiger's RAM cache. Consequently, server-side `executionTimeMillis` is `0–1 ms` (at 1 ms timer granularity) for both `COLLSCAN` and `IXSCAN`. At this scale, **`totalDocsExamined` reduction (`5.71x` to `457.0x`)** is the meaningful, scale-invariant metric demonstrating $O(N) \to O(\log N + k)$ behavior as collections grow to $10^5+$ documents.
2. **Atlas Network Latency Dominates Client Wall-Clock Time:** Live `db.command({ ping: 1 })` measurements from the client environment to MongoDB Atlas (`ac-jlhmzl4-shard-00-00.qks66hj.mongodb.net`) recorded **`191.7–193.6 ms` RTT** across 5 pings (~`192.7 ms` average). In end-to-end API requests, ~193 ms of WAN round-trip latency completely masks the sub-millisecond difference between a 600-doc `COLLSCAN` and a 4-doc `IXSCAN`.
3. **Baseline Methodology Notes:** Because MongoDB forbids `.hint({ $natural: 1 })` on `$text` queries and cannot execute `$text` without a text index, Query (b) compares an unindexed case-insensitive `$regex` `COLLSCAN` against `$text` `IXSCAN`. Similarly, Query (d) compares pure field-to-field `$expr` against the bounded `stock <= max(reorderLevel)` pre-filter required to engage `stock_1_reorderLevel_1`.

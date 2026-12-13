# HMS MongoDB Index Analysis (`explain("executionStats")`)

Benchmark run against MongoDB Atlas (`hms` database) via `npm run db:indexes` (`backend/seed/indexAnalysis.js`) on the seeded dataset (`600` appointments, `300` patients, `457` invoices, `80` medicines).

---

## a) Appointments by `doctorId` + Date Range

Query: `appointments.find({ doctorId, date: { $gte: rangeStart, $lte: rangeEnd } })` (30-day window for doctor `6b1ecbd563df7f2f2d4e5411`).

| Run | Index Used | Stage | `totalDocsExamined` | `nReturned` | `executionTimeMillis` |
| --- | --- | --- | ---: | ---: | ---: |
| Before | None (`$natural: 1`) | `COLLSCAN` | 600 | 4 | 1 |
| After | `doctorId_1_status_1_date_1` | `IXSCAN` | 4 | 4 | 0 |

**Conclusion:**
- Switching from `COLLSCAN` to `IXSCAN` on `doctorId_1_status_1_date_1` reduced examined documents by **99.3%** (from `600` down to `4`, matching `nReturned = 4` exactly).
- Because `status` sits between `doctorId` and `date` in the compound key, MongoDB scanned `11` index keys across the enum prefixes while still fetching only the `4` matching appointment documents.

---

## b) Patients Text Search by Name

Query: unindexed case-insensitive `$regex` on `firstName`/`lastName` (Before) vs `{ $text: { $search: "Addison" } }` (After). *(MongoDB `$text` requires a text index and rejects `$natural` hints, so `$regex` represents the unindexed baseline.)*

| Run | Index Used | Stage | `totalDocsExamined` | `nReturned` | `executionTimeMillis` |
| --- | --- | --- | ---: | ---: | ---: |
| Before | None (`$regex` on `firstName`/`lastName`) | `COLLSCAN` | 300 | 2 | 0 |
| After | `patient_search_text_idx` | `IXSCAN` | 2 | 2 | 0 |

**Conclusion:**
- Replacing unindexed `$regex` scans with the weighted text index (`patient_search_text_idx` covering `mrn`, `firstName`, `lastName`, `phone`) cut examined documents by **99.3%** (`300` down to `2`, 1:1 selectivity).
- As the patient registry grows into tens of thousands of records, `$text` lookups avoid linear full-collection scans while supporting multi-field relevance ranking.

---

## c) Invoices by `patientId` + `status`

Query: `invoices.find({ patientId, status: "unpaid" })` for patient `6b1ecbd663df7f2f2d4e5677`.

| Run | Index Used | Stage | `totalDocsExamined` | `nReturned` | `executionTimeMillis` |
| --- | --- | --- | ---: | ---: | ---: |
| Before | None (`$natural: 1`) | `COLLSCAN` | 457 | 1 | 1 |
| After | `patientId_1_status_1_createdAt_-1` | `IXSCAN` | 1 | 1 | 1 |

**Conclusion:**
- Adding the compound index `{ patientId: 1, status: 1, createdAt: -1 }` on `Invoice` reduced `totalDocsExamined` from `457` (and avoided scanning all `12` invoices of that patient under `{ patientId: 1, createdAt: -1 }`) down to `1` (`nReturned = 1`).
- Placing equality fields (`patientId`, `status`) ahead of the sort key (`createdAt: -1`) follows the ESR (Equality, Sort, Range) rule for patient billing filters.

---

## d) Medicines Where `stock <= reorderLevel`

Query: `{ $expr: { $lte: ['$stock', '$reorderLevel'] } }` (Before) vs `{ stock: { $lte: 50 }, $expr: { $lte: ['$stock', '$reorderLevel'] } }` (After, bounded by `max(reorderLevel) = 50`).

| Run | Index Used | Stage | `totalDocsExamined` | `nReturned` | `executionTimeMillis` |
| --- | --- | --- | ---: | ---: | ---: |
| Before | Ignored (`$expr` field-to-field) | `COLLSCAN` | 80 | 14 | 0 |
| After | `stock_1_reorderLevel_1` | `IXSCAN` | 14 | 14 | 0 |

**Conclusion:**
- Pure `$expr: { $lte: ['$stock', '$reorderLevel'] }` forces a `COLLSCAN` (`80` docs) because MongoDB B-tree indexes cannot evaluate field-to-field comparisons inside `$expr` directly.
- Adding a constant upper-bound pre-filter (`stock <= maxReorderLevel`) activates `IXSCAN` on `stock_1_reorderLevel_1`, cutting examined documents by **82.5%** (`80` down to `14`, matching `nReturned = 14`).

---

## Note on TTL (Time-To-Live) Indexes

- **No TTL index was added to any core HMS collection** (`users`, `patients`, `doctors`, `appointments`, `medicalRecords`, `invoices`, `medicines`, `departments`), because MongoDB's background TTL monitor permanently deletes expired documents and hospital clinical, billing, and audit records must never be auto-purged.
- In production, TTL indexes (`expireAfterSeconds`) should be reserved strictly for **ephemeral operational data** such as password-reset/OTP tokens, temporary notification logs, or API session caches.

# HMS MongoDB Schema Design & Entity-Relationship Documentation

**Project:** Hospital Management System (HMS) — Advanced Database (ADB) Semester Project  
**Database:** MongoDB Atlas (`hms` database) with Mongoose ODM (`backend/models/`) and native `$jsonSchema` validation (`backend/config/schemaValidators.js`)  
**Collections:** `users`, `departments`, `doctors`, `patients`, `appointments`, `medicalRecords`, `invoices`, `medicines`

---

## 1. Entity-Relationship Diagram (Mermaid)

All 8 collections are modeled below. **Referenced** relationships use `ObjectId` links (`PK`/`FK` across collections), while **EMBEDDED** sub-documents/arrays live directly inside their parent BSON document (marked with `_EMBEDDED` and `EMBEDDED` relationship labels).

```mermaid
erDiagram
    users {
        objectId _id PK
        string email UK "unique, lowercase"
        string passwordHash "select: false"
        string role "admin|receptionist|doctor|patient"
        string fullName
        string phone
        boolean isActive
        objectId refId FK "polymorphic refPath -> Doctor|Patient"
        string refModel "Doctor|Patient|null"
        date lastLoginAt
    }

    departments {
        objectId _id PK
        string name UK
        string code UK "uppercase 2-15 chars"
        string description
        string floor
        boolean isActive
    }

    doctors {
        objectId _id PK
        objectId userId FK,UK "ref -> users._id"
        objectId departmentId FK "ref -> departments._id"
        string firstName
        string lastName
        string specialization
        string licenseNumber UK "uppercase"
        string phone
        number fee "min: 0"
        array weeklySchedule "EMBEDDED (max 14)"
        boolean isAvailable
        boolean isActive
    }

    weeklySchedule_EMBEDDED {
        string day "Mon..Sun"
        string start "HH:mm 24h"
        string end "HH:mm > start"
        number slotMinutes "5..120 int"
    }

    patients {
        objectId _id PK
        objectId userId FK,UK "ref -> users._id"
        string mrn UK "uppercase"
        string firstName
        string lastName
        date dob
        string gender "Male|Female|Other"
        string bloodGroup "A+|A-|B+|B-|AB+|AB-|O+|O-|Unknown"
        string phone
        array allergies "EMBEDDED string[] (max 50)"
        object emergencyContact "EMBEDDED required"
        object address "EMBEDDED"
    }

    allergies_EMBEDDED {
        string value "max 80 chars, up to 50 items"
    }

    emergencyContact_EMBEDDED {
        string name
        string relationship
        string phone
    }

    address_EMBEDDED {
        string street
        string city
        string state
        string postalCode
        string country "default Pakistan"
    }

    appointments {
        objectId _id PK
        objectId patientId FK "ref -> patients._id"
        objectId doctorId FK "ref -> doctors._id"
        date date "UTC midnight"
        string timeSlot "HH:mm 24h"
        string reason
        string status "requested|confirmed|completed|cancelled"
        string notes
        objectId cancelledBy FK "ref -> users._id"
        string cancelReason
    }

    medicalRecords {
        objectId _id PK
        objectId patientId FK "ref -> patients._id"
        objectId doctorId FK "ref -> doctors._id"
        objectId appointmentId FK,UK "ref -> appointments._id (1:1)"
        date visitDate
        string chiefComplaint
        string diagnosis
        string diagnosisCode "ICD-10 uppercase"
        object vitals "EMBEDDED"
        array prescriptions "EMBEDDED (max 30)"
        array labOrders "EMBEDDED (max 25)"
        date followUpDate
        string notes
    }

    vitals_EMBEDDED {
        string bloodPressure "e.g. 120/80"
        number heartRate "20..300"
        number temperatureC "30..45"
        number weightKg "0.5..500"
    }

    prescriptions_EMBEDDED {
        objectId medicineId FK "optional ref -> medicines._id"
        string medicineName
        string dosage
        string frequency
        number durationDays "1..365 int"
        string instructions
    }

    labOrders_EMBEDDED {
        string testName
        string priority "routine|urgent|stat"
        string status "ordered|completed|cancelled"
        string resultSummary
        date orderedAt
    }

    invoices {
        objectId _id PK
        string invoiceNumber UK "uppercase"
        objectId patientId FK "ref -> patients._id"
        objectId appointmentId FK,UK "ref -> appointments._id (1:1)"
        array lineItems "EMBEDDED (min 1, price snapshot)"
        number total "server-computed >= 0"
        number amountPaid "0..total"
        string status "unpaid|partial|paid"
        string paymentMethod "cash|card|bank_transfer|insurance|null"
        date paidAt
        objectId createdBy FK "ref -> users._id"
    }

    lineItems_EMBEDDED {
        string itemType "consultation|medicine|lab|procedure"
        objectId referenceId FK "optional ref -> doctors|medicines"
        string description "snapshot"
        number quantity "int >= 1"
        number unitPrice "snapshot >= 0"
        number subtotal "quantity * unitPrice"
    }

    medicines {
        objectId _id PK
        string name UK
        string genericName
        string category
        string unit "default tablet"
        number stock "int >= 0"
        number price "min: 0"
        date expiryDate
        number reorderLevel "int >= 0"
        boolean isActive
    }

    %% Cross-collection references
    users |o--o| doctors : "refId (refModel=Doctor) / userId"
    users |o--o| patients : "refId (refModel=Patient) / userId"
    departments ||--o{ doctors : "departmentId (1:N)"
    patients ||--o{ appointments : "patientId (1:N)"
    doctors ||--o{ appointments : "doctorId (1:N)"
    appointments ||--o| medicalRecords : "appointmentId (1:0..1)"
    patients ||--o{ medicalRecords : "patientId (1:N)"
    doctors ||--o{ medicalRecords : "doctorId (1:N)"
    appointments ||--o| invoices : "appointmentId (1:0..1)"
    patients ||--o{ invoices : "patientId (1:N)"
    users |o--o{ appointments : "cancelledBy (optional)"
    users |o--o{ invoices : "createdBy (optional)"
    medicines |o--o{ prescriptions_EMBEDDED : "medicineId (optional)"
    medicines |o--o{ lineItems_EMBEDDED : "referenceId (when medicine)"

    %% Embedded sub-documents (no separate collection)
    doctors ||--|{ weeklySchedule_EMBEDDED : "EMBEDDED array"
    patients ||--o{ allergies_EMBEDDED : "EMBEDDED array"
    patients ||--|| emergencyContact_EMBEDDED : "EMBEDDED object"
    patients ||--|| address_EMBEDDED : "EMBEDDED object"
    medicalRecords ||--|| vitals_EMBEDDED : "EMBEDDED object"
    medicalRecords ||--o{ prescriptions_EMBEDDED : "EMBEDDED array"
    medicalRecords ||--o{ labOrders_EMBEDDED : "EMBEDDED array"
    invoices ||--|{ lineItems_EMBEDDED : "EMBEDDED array"
```

---

## 2. Collection Specifications

### 2.1 `users` (`backend/models/User.js`)

**Purpose:** Central authentication and Role-Based Access Control (RBAC) identity store for all 4 roles (`admin`, `receptionist`, `doctor`, `patient`). Admin and receptionist accounts live exclusively here (`refId: null`, `refModel: null`), while doctor and patient accounts link polymorphically to their domain profile.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Auto | Primary key. |
| `email` | `String` | Yes | Unique, lowercase, trimmed, regex `^\S+@\S+\.\S+$`, validator `maxLength: 254`. |
| `passwordHash` | `String` | Yes | Bcrypt digest; `select: false` in Mongoose, validator `minLength: 20`. |
| `role` | `String` | Yes | Enum: `admin`, `receptionist`, `doctor`, `patient`. |
| `fullName` | `String` | No | Trimmed, `maxLength: 100` (nullable in validator). |
| `phone` | `String` | No | Trimmed, `maxLength: 25` (nullable in validator). |
| `isActive` | `Boolean` | Yes (DB) | Default `true`; enables soft-deactivation without breaking audit history. |
| `refId` | `ObjectId` | No | Default `null`; polymorphic `refPath: 'refModel'` to `Doctor` or `Patient`. |
| `refModel` | `String` | No | Enum: `Doctor`, `Patient`, `null`; auto-synced by `pre('validate')` hook from `role`. |
| `lastLoginAt` | `Date` | No | Default `null`; updated on login. |
| `createdAt`, `updatedAt` | `Date` | Auto | Managed by Mongoose `timestamps: true`. |

**Indexes:**
- `{ email: 1 }` (`unique: true`) — O(log N) login lookup.
- `{ role: 1, isActive: 1 }` — Admin filtering of staff/accounts by role and active status.
- `{ refId: 1 }` (`sparse: true`) — Lookup from domain profile without indexing `null` admin/receptionist rows.

---

### 2.2 `departments` (`backend/models/Department.js`)

**Purpose:** Low-cardinality master lookup collection for hospital clinical departments (e.g., Cardiology, Orthopedics), referenced by `doctors.departmentId` and joined in `$lookup` analytics.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Auto | Primary key. |
| `name` | `String` | Yes | Unique, trimmed, `minLength: 1`, `maxLength: 80`. |
| `code` | `String` | Yes | Unique, uppercase, trimmed, validator pattern `^[A-Z0-9_-]{2,15}$`, `maxLength: 15`. |
| `description` | `String` | No | Trimmed, `maxLength: 500` (nullable in validator). |
| `floor` | `String` | No | Trimmed, `maxLength: 20` (nullable in validator). |
| `isActive` | `Boolean` | Yes (DB) | Default `true`. |
| `createdAt`, `updatedAt` | `Date` | Auto | Managed by `timestamps: true`. |

**Indexes:**
- `{ name: 1 }` (`unique: true`).
- `{ code: 1 }` (`unique: true`).
- `{ isActive: 1, name: 1 }` — Active department dropdowns sorted alphabetically.

---

### 2.3 `doctors` (`backend/models/Doctor.js`)

**Purpose:** Stores clinical profile, consultation fee, specialization, department reference, and embedded weekly shift windows for slot calculation.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Auto | Primary key. |
| `userId` | `ObjectId` | Yes | Unique `ref: 'User'` (1:1 link to `users._id`). |
| `departmentId` | `ObjectId` | Yes | `ref: 'Department'`. |
| `firstName` | `String` | Yes | Trimmed, `minLength: 1`, `maxLength: 60`. |
| `lastName` | `String` | Yes | Trimmed, `minLength: 1`, `maxLength: 60`. |
| `specialization` | `String` | Yes | Trimmed, `minLength: 1`, `maxLength: 100`. |
| `licenseNumber` | `String` | Yes | Unique, uppercase, trimmed, validator pattern `^[A-Z0-9-]{3,40}$`, `maxLength: 40`. |
| `phone` | `String` | No | Trimmed, `maxLength: 25` (nullable in validator). |
| `fee` | `Number` | Yes | `min: 0` (consultation fee). |
| `weeklySchedule` | `Array<Object>` | No | **EMBEDDED** (`_id: false`), default `[]`, `maxItems: 14`. Each shift contains `day` (req, enum `Mon..Sun`), `start` (req, `HH:mm`), `end` (req, `HH:mm`, validated `end > start`), `slotMinutes` (req, int `5..120`, default `30`). |
| `isAvailable` | `Boolean` | Yes (DB) | Default `true`; controls booking availability. |
| `isActive` | `Boolean` | No | Default `true`. |
| `createdAt`, `updatedAt` | `Date` | Auto | Managed by `timestamps: true`. |

**Indexes:**
- `{ userId: 1 }` (`unique: true`).
- `{ licenseNumber: 1 }` (`unique: true`).
- `{ departmentId: 1, isAvailable: 1 }` — Department directory and bookable doctor filtering.
- `{ specialization: 1 }` — Specialization search/filter.

---

### 2.4 `patients` (`backend/models/Patient.js`)

**Purpose:** Stores patient demographics, unique Medical Record Number (MRN), and bounded embedded clinical/contact sub-documents (`allergies`, `emergencyContact`, `address`), indexed for weighted full-text receptionist search.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Auto | Primary key. |
| `userId` | `ObjectId` | Yes | Unique `ref: 'User'` (1:1 link to `users._id`). |
| `mrn` | `String` | Yes | Unique, uppercase, trimmed, validator pattern `^[A-Z0-9-]{3,30}$`, `maxLength: 30`. |
| `firstName` | `String` | Yes | Trimmed, `minLength: 1`, `maxLength: 60`. |
| `lastName` | `String` | Yes | Trimmed, `minLength: 1`, `maxLength: 60`. |
| `dob` | `Date` | Yes | Validated `value <= new Date()`. |
| `gender` | `String` | Yes | Enum: `Male`, `Female`, `Other`. |
| `bloodGroup` | `String` | No | Default `'Unknown'`; enum: `A+`, `A-`, `B+`, `B-`, `AB+`, `AB-`, `O+`, `O-`, `Unknown`. |
| `phone` | `String` | Yes | Trimmed, `minLength: 5`, `maxLength: 25`. |
| `allergies` | `Array<String>` | No | **EMBEDDED**, default `[]`, `maxItems: 50`; each string trimmed, `minLength: 1`, `maxLength: 80`. |
| `emergencyContact` | `Object` | Yes | **EMBEDDED** (`_id: false`): `name` (req, `1..100`), `relationship` (req, `1..40`), `phone` (req, `5..25`). |
| `address` | `Object` | No | **EMBEDDED** (`_id: false`), default `{}`: `street` (`<=150`), `city` (`<=80`), `state` (`<=80`), `postalCode` (`<=20`), `country` (`<=60`, default `'Pakistan'`). |
| `createdAt`, `updatedAt` | `Date` | Auto | Managed by `timestamps: true`. |

**Indexes:**
- `{ userId: 1 }` (`unique: true`).
- `{ mrn: 1 }` (`unique: true`).
- `patient_search_text_idx`: `{ firstName: 'text', lastName: 'text', mrn: 'text', phone: 'text' }` with weights `{ mrn: 10, firstName: 5, lastName: 5, phone: 3 }`.
- `{ createdAt: 1 }` — Supports monthly patient registration growth `$group` analytics.

---

### 2.5 `appointments` (`backend/models/Appointment.js`)

**Purpose:** Tracks scheduled clinical visits between patients and doctors across the booking lifecycle (`requested` -> `confirmed` -> `completed` / `cancelled`) while enforcing zero double-bookings at the storage engine level.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Auto | Primary key. |
| `patientId` | `ObjectId` | Yes | `ref: 'Patient'`. |
| `doctorId` | `ObjectId` | Yes | `ref: 'Doctor'`. |
| `date` | `Date` | Yes | Normalized to UTC midnight by `pre('validate')` hook so same-day slot uniqueness is deterministic. |
| `timeSlot` | `String` | Yes | 24-hour `HH:mm` pattern `^([01]\d|2[0-3]):[0-5]\d$`. |
| `reason` | `String` | Yes | Trimmed, `minLength: 1`, `maxLength: 500`. |
| `status` | `String` | Yes | Default `'requested'`; enum: `requested`, `confirmed`, `completed`, `cancelled`. |
| `notes` | `String` | No | Trimmed, `maxLength: 1000` (nullable in validator). |
| `cancelledBy` | `ObjectId` | No | `ref: 'User'`, default `null`. |
| `cancelReason` | `String` | No | Trimmed, `maxLength: 300` (nullable in validator). |
| `createdAt`, `updatedAt` | `Date` | Auto | Managed by `timestamps: true`. |

**Indexes:**
- `unique_active_doctor_slot_idx`: `{ doctorId: 1, date: 1, timeSlot: 1 }` (`unique: true`, `partialFilterExpression: { status: { $in: ['requested', 'confirmed'] } }`) — Prevents concurrent double-booking while automatically freeing `cancelled` slots for rebooking.
- `{ patientId: 1, date: -1 }` — Patient appointment history.
- `{ doctorId: 1, status: 1, date: 1 }` — Doctor queue and date-range schedule queries.
- `{ date: 1, status: 1 }` — Receptionist daily schedule and `$facet` dashboard analytics.

---

### 2.6 `medicalRecords` (`backend/models/MedicalRecord.js`)

**Purpose:** Stores one Electronic Health Record (EHR) clinical encounter per completed appointment, embedding visit-scoped vitals, prescriptions, and lab orders.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Auto | Primary key. |
| `patientId` | `ObjectId` | Yes | `ref: 'Patient'`. |
| `doctorId` | `ObjectId` | Yes | `ref: 'Doctor'`. |
| `appointmentId` | `ObjectId` | Yes | Unique `ref: 'Appointment'` (enforces at most 1 clinical record per appointment). |
| `visitDate` | `Date` | Yes | Default `Date.now`. |
| `chiefComplaint` | `String` | No | Trimmed, `maxLength: 500` (nullable in validator). |
| `diagnosis` | `String` | Yes | Trimmed, `minLength: 1`, `maxLength: 500`. |
| `diagnosisCode` | `String` | No | Uppercase, trimmed, `maxLength: 20`, validator pattern `^[A-Z0-9.-]{1,20}$` (nullable). |
| `vitals` | `Object` | No | **EMBEDDED** (`_id: false`), default `{}`: `bloodPressure` (pattern `^\d{2,3}/\d{2,3}$`, `<=20`), `heartRate` (`20..300`), `temperatureC` (`30..45`), `weightKg` (`0.5..500`). |
| `prescriptions` | `Array<Object>` | No | **EMBEDDED** (`_id: false`), default `[]`, `maxItems: 30`: `medicineId` (`ObjectId` ref `Medicine`, nullable), `medicineName` (req, `<=120`), `dosage` (req, `<=60`), `frequency` (req, `<=60`), `durationDays` (req, int `1..365`), `instructions` (`<=250`). |
| `labOrders` | `Array<Object>` | No | **EMBEDDED** (`_id: false`), default `[]`, `maxItems: 25`: `testName` (req, `<=120`), `priority` (enum `routine|urgent|stat`, default `'routine'`), `status` (enum `ordered|completed|cancelled`, default `'ordered'`), `resultSummary` (`<=500`), `orderedAt` (`Date`, default `Date.now`). |
| `followUpDate` | `Date` | No | Default `null`. |
| `notes` | `String` | No | Trimmed, `maxLength: 2000` (nullable in validator). |
| `createdAt`, `updatedAt` | `Date` | Auto | Managed by `timestamps: true`. |

**Indexes:**
- `{ appointmentId: 1 }` (`unique: true`).
- `{ patientId: 1, visitDate: -1 }` — Chronological patient medical history timeline.
- `{ doctorId: 1, visitDate: -1 }` — Doctor's own encounter records.
- `{ diagnosis: 1 }` — Top-diagnoses `$group` analytics.
- `{ diagnosisCode: 1 }` (`sparse: true`) — ICD-10 code filtering without indexing missing codes.

---

### 2.7 `invoices` (`backend/models/Invoice.js`)

**Purpose:** Tracks patient billing per completed appointment with embedded price-snapshot `lineItems[]`, server-derived totals, partial/full payments, and atomic pharmacy dispensing updates.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Auto | Primary key. |
| `invoiceNumber` | `String` | Yes | Unique, uppercase, trimmed, `maxLength: 30`, validator pattern `^[A-Z0-9-]{3,30}$`. |
| `patientId` | `ObjectId` | Yes | `ref: 'Patient'`. |
| `appointmentId` | `ObjectId` | Yes | Unique `ref: 'Appointment'` (1 invoice per appointment). |
| `lineItems` | `Array<Object>` | Yes | **EMBEDDED** (`_id: false`), `minItems: 1`: `itemType` (req, enum `consultation|medicine|lab|procedure`), `referenceId` (`ObjectId`, nullable), `description` (req, `1..200`), `quantity` (req, int `>= 1`), `unitPrice` (req, `>= 0`), `subtotal` (req, `>= 0`; computed as `quantity * unitPrice` in `pre('validate')`). |
| `total` | `Number` | Yes | `min: 0`; summed deterministically from `lineItems[].subtotal` in `pre('validate')`. |
| `amountPaid` | `Number` | No | Default `0`, `min: 0`, validated `<= total`. |
| `status` | `String` | Yes | Default `'unpaid'`; enum: `unpaid`, `partial`, `paid`. |
| `paymentMethod` | `String` | No | Default `null`; enum: `cash`, `card`, `bank_transfer`, `insurance`, `null`. |
| `paidAt` | `Date` | No | Default `null`. |
| `createdBy` | `ObjectId` | No | `ref: 'User'`, default `null`. |
| `createdAt`, `updatedAt` | `Date` | Auto | Managed by `timestamps: true`. |

**Indexes:**
- `{ invoiceNumber: 1 }` (`unique: true`).
- `{ appointmentId: 1 }` (`unique: true`).
- `{ patientId: 1, createdAt: -1 }` — Patient billing list sorted newest-first.
- `{ patientId: 1, status: 1, createdAt: -1 }` — ESR-aligned compound index for patient + status filtering.
- `{ status: 1, createdAt: -1 }` — Revenue analytics early `$match` and unpaid invoice queues.

---

### 2.8 `medicines` (`backend/models/Medicine.js`)

**Purpose:** Pharmacy inventory catalog storing live stock counts, unit prices, expiry dates, and reorder thresholds; participates in multi-document ACID transactions with `invoices` during dispensing.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `_id` | `ObjectId` | Auto | Primary key. |
| `name` | `String` | Yes | Unique, trimmed, `minLength: 1`, `maxLength: 120`. |
| `genericName` | `String` | No | Trimmed, `maxLength: 120` (nullable in validator). |
| `category` | `String` | No | Trimmed, `maxLength: 60` (nullable in validator). |
| `unit` | `String` | Yes (DB) | Default `'tablet'`, trimmed, `minLength: 1`, `maxLength: 30`. |
| `stock` | `Number` | Yes | Integer `>= 0`; guarded atomically during dispensing (`stock >= quantity`). |
| `price` | `Number` | Yes | `min: 0`. |
| `expiryDate` | `Date` | Yes | Checked against current timestamp before dispensing. |
| `reorderLevel` | `Number` | Yes | Default `10`, integer `>= 0`. |
| `isActive` | `Boolean` | Yes (DB) | Default `true`; supports soft deletion without invalidating past invoice/prescription references. |
| `createdAt`, `updatedAt` | `Date` | Auto | Managed by `timestamps: true`. |

**Indexes:**
- `{ name: 1 }` (`unique: true`).
- `{ stock: 1, reorderLevel: 1 }` — Low-stock pharmacy alerts (paired with bounded `stock` pre-filter).
- `{ expiryDate: 1 }` — Expiring/expired stock alerts.

---

## 3. Design Decisions: Embed vs. Reference

MongoDB's guiding principle is *"data that is accessed together should be stored together,"* balanced against the hard **16 MB BSON document limit**, write amplification, and independent query/concurrency needs. Below is the per-relationship justification for the HMS schema.

### 3.1 `users` <-> `doctors` / `patients` (Referenced via Polymorphic `refId` + `refModel` and `userId`)
- **Choice:** Separate `users` collection for authentication/RBAC, linked 1:1 to `doctors` and `patients` via `users.refId` (`refPath: 'refModel'`) and back-referenced by `userId`.
- **Justification:**
  - **Query patterns & security:** Every API request authenticates against `users` via JWT/email lookup (`{ email: 1 }` unique index) without loading heavy patient demographics or doctor schedules. Keeping `passwordHash` (`select: false`) isolated in `users` also prevents accidental credential leaks from clinical endpoints.
  - **Data duplication vs. consistency:** All 4 roles (`admin`, `receptionist`, `doctor`, `patient`) share a single unique email constraint and login pipeline; embedding auth fields inside `doctors` and `patients` would require querying three collections at login and leave `admin`/`receptionist` without a home.
  - **Atomicity:** Creating a doctor or patient provisions both the `User` login and profile inside a MongoDB transaction (`adminController.js`, `patientController.js`), while `lastLoginAt` updates only touch the small `users` document.
- **Relational equivalent & trade-off:** In SQL, `users` would be a supertype table joined via `LEFT JOIN` to `doctors` and `patients` subtype tables. In MongoDB, resolving profile details on `/api/auth/me` requires one extra indexed `findById` or `$lookup`, which is negligible compared to isolating auth traffic.

### 3.2 `doctors` -> `departments` (Referenced via `departmentId`)
- **Choice:** `departments` is a standalone lookup collection; `doctors` stores `departmentId` (`ObjectId`).
- **Justification:**
  - **Read/write ratio & consistency:** Departments are few (~8–20 master records) and read frequently, while department metadata (`name`, `floor`, `isActive`) occasionally changes. Referencing avoids updating dozens of doctor documents when a department name or floor changes.
  - **Query patterns:** Enables `{ departmentId: 1, isAvailable: 1 }` filtering for booking and provides a clean dimension table for `$lookup` revenue-per-department aggregations.
- **Relational equivalent & trade-off:** Identical to a standard SQL foreign key (`doctors.department_id -> departments.id`). Trade-off is a `$lookup` (or Mongoose `.populate('departmentId')`) when rendering the doctor directory or department revenue report.

### 3.3 `doctors.weeklySchedule[]` (Embedded Bounded Array)
- **Choice:** Embed shift windows (`day`, `start`, `end`, `slotMinutes`) inside `doctors`.
- **Justification:**
  - **Document growth / 16 MB limit:** Strictly bounded (`maxItems: 14` in both Mongoose and `$jsonSchema`), keeping document size tiny (< 2 KB).
  - **Read/write ratio & query patterns:** Availability checks read a doctor's profile, fee, and schedule together in a single point lookup (`Doctor.findById`), while schedule edits are rare administrative updates.
  - **Atomicity:** Updating all shifts of a doctor is a single-document atomic write.
- **Relational equivalent & trade-off:** SQL requires a separate `doctor_schedules` child table and a `JOIN` on every slot check. Embedding eliminates that join; the trade-off is that cross-doctor queries like *"find every doctor working Tuesday 10:00"* would scan/unwind `weeklySchedule`, which is not an HMS access pattern (appointments filter by department/doctor first).

### 3.4 `patients` -> `allergies[]`, `emergencyContact`, `address` (Embedded)
- **Choice:** Embed `allergies` (bounded array `<= 50`), `emergencyContact` (1:1 required object), and `address` (1:1 object) inside `patients`.
- **Justification:**
  - **Co-located access:** Registration, profile view, and clinical triage always read patient identity, allergies, emergency contact, and address together in one `Patient` read.
  - **Bounded growth:** `allergies` is capped at 50 short strings (`maxLength: 80`), and `emergencyContact`/`address` are fixed 1:1 sub-objects—zero risk of approaching the 16 MB limit.
- **Relational equivalent & trade-off:** SQL typically normalizes `patient_allergies` and `patient_addresses` into 2 extra tables. Embedding removes 2 joins per patient fetch; the minor trade-off is that population-wide analytics on rare allergies would require `$unwind`, whereas clinical care only inspects one patient's allergies at a time.

### 3.5 `appointments` -> `patients` & `doctors` (Referenced via `patientId`, `doctorId`)
- **Choice:** Separate `appointments` collection referencing `patientId` and `doctorId`.
- **Justification:**
  - **Unbounded 1:N / M:N growth:** A busy doctor or returning patient accumulates hundreds to thousands of appointments over years. Embedding appointments inside `doctors` or `patients` would cause unbounded document growth, BSON reallocation overhead, and eventual 16 MB violations.
  - **Dual-sided query patterns & indexing:** Appointments are queried equally by doctor queue (`{ doctorId: 1, status: 1, date: 1 }`), patient timeline (`{ patientId: 1, date: -1 }`), and clinic-wide daily schedule (`{ date: 1, status: 1 }`).
  - **Storage-engine concurrency guard:** Keeping appointments top-level enables the partial unique compound index `unique_active_doctor_slot_idx` on `{ doctorId: 1, date: 1, timeSlot: 1 }` (`status IN ['requested', 'confirmed']`) to reject double-bookings atomically at the index level.
- **Relational equivalent & trade-off:** Matches a SQL `appointments` associative table (with a partial unique index in PostgreSQL). Trade-off is requiring `.populate()` or `$lookup` to display patient/doctor names alongside appointment slots.

### 3.6 `medicalRecords` -> `appointments`, `patients`, `doctors` (Referenced) & `vitals`, `prescriptions[]`, `labOrders[]` (Embedded)
- **Choice:** Separate `medicalRecords` collection referencing `patientId`, `doctorId`, and `appointmentId` (1:1 unique), while embedding `vitals`, `prescriptions[]` (`maxItems: 30`), and `labOrders[]` (`maxItems: 25`).
- **Justification:**
  - **16 MB limit & lifecycle separation:** Lifelong EHR notes, labs, and prescriptions grow unboundedly per patient, so visits cannot live inside `patients`. Conversely, within a single visit, vitals, medications, and lab orders are strictly bounded 1:few sub-documents (`<= 30` prescriptions, `<= 25` lab orders).
  - **Atomicity & clinical read pattern:** A doctor authors diagnosis, vitals, prescriptions, and lab orders together in one visit save, and the EHR viewer renders the entire encounter in a single `MedicalRecord` fetch (`{ patientId: 1, visitDate: -1 }`).
  - **Snapshot resilience in `prescriptions[]`:** Storing `medicineName` alongside optional `medicineId` ensures old clinical records remain readable even if a medicine is later deactivated or renamed.
- **Relational equivalent & trade-off:** SQL requires 4 tables (`medical_records`, `vitals`, `prescriptions`, `lab_orders`) and multi-table joins plus transactions to save a visit. Embedding collapses 4 tables into 1 atomic document; the trade-off is that querying individual lab orders across all patients requires `$unwind` on `labOrders`.

### 3.7 `invoices` -> `appointments`, `patients` (Referenced) & `lineItems[]` (Embedded Price Snapshot)
- **Choice:** Separate `invoices` collection referencing `patientId` and `appointmentId` (1:1 unique), embedding `lineItems[]` with captured `description`, `unitPrice`, and `subtotal`.
- **Justification:**
  - **Price-Snapshot Pattern (Data Duplication vs. Historical Consistency):** If `invoices` only referenced `doctors.fee` or `medicines.price` and joined them at read time, any later fee hike or medicine price change would retroactively corrupt historical bills and revenue reports. Copying `unitPrice` and `subtotal` at billing/dispense time guarantees immutable financial accuracy.
  - **Read/write separation & bounded lines:** An invoice has 1 to ~15 line items (far below 16 MB), is written during billing/dispensing, and is read in full for receipts and payment tracking (`{ patientId: 1, status: 1, createdAt: -1 }`).
- **Relational equivalent & trade-off:** SQL uses `invoices` + `invoice_line_items` (still copying `unit_price` as a snapshot). Trade-off for referencing `appointmentId` instead of embedding `departmentId` directly on `invoices` is a 3-hop `$lookup` chain (`invoices -> appointments -> doctors -> departments`) in `GET /api/analytics/revenue-by-department` (`docs/aggregation-pipelines.md`).

### 3.8 `medicines` <-> `invoices` (Referenced + Multi-Document ACID Transaction)
- **Choice:** `medicines` is a standalone inventory collection; dispensing (`backend/services/dispenseService.js`) executes a MongoDB multi-document ACID transaction (`session.withTransaction`) across `medicines` and `invoices`.
- **Justification:**
  - **High-contention inventory writes:** `medicines.stock` is updated concurrently across all patients and receptionists, so it must live in its own collection rather than inside `medicalRecords` or `invoices`.
  - **Atomicity & concurrency safety:** Conditional atomic `Medicine.updateOne({ _id, stock: { $gte: quantity }, isActive: true, expiryDate: { $gt: now } }, { $inc: { stock: -quantity } }, { session })` plus appending the price-snapshot line item to `Invoice` ensures inventory and billing never diverge and prevents overselling under concurrent requests.
- **Relational equivalent & trade-off:** Directly mirrors an ACID SQL transaction (`BEGIN; UPDATE medicines SET stock = stock - qty WHERE ...; INSERT INTO invoice_line_items ...; COMMIT;`). Requires a MongoDB replica set (Atlas), which adds minor distributed commit latency on dispensing in exchange for strict financial/stock consistency.

---

## 4. Data Validation

All 8 collections enforce native MongoDB **`$jsonSchema` validation** (`backend/config/schemaValidators.js`) applied idempotently via `backend/seed/applyValidators.js` (`npm run db:validators` using `collMod` / `createCollection`) with:

- **`validationLevel: 'strict'`** — Validates every `insert` and every `update` (including partial updates on existing documents).
- **`validationAction: 'error'`** — Rejects non-conforming writes immediately with MongoDB error code `121` (`DocumentValidationFailure`).
- **BSON numeric precision:** Integer/decimal fields use `bsonType: 'number'` so JS/Mongoose BSON double/int serialization never causes false rejections, while whole-number fields (`slotMinutes`, `durationDays`, `quantity`, `stock`, `reorderLevel`) add `multipleOf: 1`.

**Why DB-level `$jsonSchema` complements Mongoose:**
1. **Mongoose validation is application-bound:** Mongoose schema rules, `min`/`max`, `enum`, and `pre('validate')` hooks only execute when writes go through Mongoose document `.save()` or `.create()`.
2. **Bypass paths exist even inside Node.js:** `updateOne`, `findOneAndUpdate` (without `{ runValidators: true }`), `bulkWrite`, and raw MongoDB driver calls skip Mongoose hooks and validators.
3. **External & operational writes:** Direct edits in `mongosh`, MongoDB Atlas Data Explorer, seed/migration scripts, or future microservices bypass Node.js completely. Server-side `$jsonSchema` enforces required fields, types, enums, regex patterns (`email`, `HH:mm`, `bloodPressure`, `code`, `mrn`, `invoiceNumber`), bounds, and array `maxItems` caps at the storage engine boundary.

---

## 5. Sample Documents

The trimmed examples below reflect the real model and `backend/seed/seedData.js` shapes. Credentials and password digests are omitted.

### 5.1 `users`
*(Note: `passwordHash` omitted for security; stored as a bcrypt digest with `select: false`.)*
```json
{
  "_id": { "$oid": "6b1ecbd463df7f2f2d4e5401" },
  "email": "dr.ayesha.khan1@hms.demo",
  "role": "doctor",
  "fullName": "Dr. Ayesha Khan",
  "phone": "+92-300-4128901",
  "isActive": true,
  "refId": { "$oid": "6b1ecbd463df7f2f2d4e5402" },
  "refModel": "Doctor",
  "lastLoginAt": { "$date": "2026-04-10T08:15:00.000Z" },
  "createdAt": { "$date": "2026-04-01T09:00:00.000Z" },
  "updatedAt": { "$date": "2026-04-10T08:15:00.000Z" }
}
```

### 5.2 `departments`
```json
{
  "_id": { "$oid": "6b1ecbd463df7f2f2d4e53e7" },
  "name": "Cardiology",
  "code": "CARD",
  "description": "Diagnosis and treatment of heart and cardiovascular disorders.",
  "floor": "Floor 2",
  "isActive": true,
  "createdAt": { "$date": "2026-04-01T09:00:00.000Z" },
  "updatedAt": { "$date": "2026-04-01T09:00:00.000Z" }
}
```

### 5.3 `doctors` (with embedded `weeklySchedule`)
```json
{
  "_id": { "$oid": "6b1ecbd463df7f2f2d4e5402" },
  "userId": { "$oid": "6b1ecbd463df7f2f2d4e5401" },
  "departmentId": { "$oid": "6b1ecbd463df7f2f2d4e53e7" },
  "firstName": "Ayesha",
  "lastName": "Khan",
  "specialization": "Interventional Cardiology",
  "licenseNumber": "PMC-10001",
  "phone": "+92-300-4128901",
  "fee": 3000,
  "weeklySchedule": [
    { "day": "Mon", "start": "09:00", "end": "13:00", "slotMinutes": 30 },
    { "day": "Wed", "start": "14:00", "end": "18:00", "slotMinutes": 30 }
  ],
  "isAvailable": true,
  "isActive": true,
  "createdAt": { "$date": "2026-04-01T09:00:00.000Z" },
  "updatedAt": { "$date": "2026-04-01T09:00:00.000Z" }
}
```

### 5.4 `patients` (with embedded `allergies`, `emergencyContact`, `address`)
```json
{
  "_id": { "$oid": "6b1ecbd663df7f2f2d4e5677" },
  "userId": { "$oid": "6b1ecbd663df7f2f2d4e5676" },
  "mrn": "MRN-2026-0042",
  "firstName": "Bilal",
  "lastName": "Ahmed",
  "dob": { "$date": "1991-07-14T00:00:00.000Z" },
  "gender": "Male",
  "bloodGroup": "O+",
  "phone": "+92-321-5541982",
  "allergies": ["Penicillin", "Dust Mites"],
  "emergencyContact": {
    "name": "Sana Ahmed",
    "relationship": "Spouse",
    "phone": "+92-322-9910443"
  },
  "address": {
    "street": "House 14, Block C, Model Town",
    "city": "Lahore",
    "state": "Punjab",
    "postalCode": "54700",
    "country": "Pakistan"
  },
  "createdAt": { "$date": "2026-02-12T11:20:00.000Z" },
  "updatedAt": { "$date": "2026-02-12T11:20:00.000Z" }
}
```

### 5.5 `appointments`
```json
{
  "_id": { "$oid": "6b1ecbd763df7f2f2d4e5910" },
  "patientId": { "$oid": "6b1ecbd663df7f2f2d4e5677" },
  "doctorId": { "$oid": "6b1ecbd463df7f2f2d4e5402" },
  "date": { "$date": "2026-04-08T00:00:00.000Z" },
  "timeSlot": "10:30",
  "reason": "Elevated blood pressure and mild headache",
  "status": "completed",
  "notes": null,
  "cancelledBy": null,
  "cancelReason": null,
  "createdAt": { "$date": "2026-04-05T10:00:00.000Z" },
  "updatedAt": { "$date": "2026-04-08T10:55:00.000Z" }
}
```

### 5.6 `medicalRecords` (with embedded `vitals`, `prescriptions`, `labOrders`)
```json
{
  "_id": { "$oid": "6b1ecbd863df7f2f2d4e5c01" },
  "patientId": { "$oid": "6b1ecbd663df7f2f2d4e5677" },
  "doctorId": { "$oid": "6b1ecbd463df7f2f2d4e5402" },
  "appointmentId": { "$oid": "6b1ecbd763df7f2f2d4e5910" },
  "visitDate": { "$date": "2026-04-08T10:30:00.000Z" },
  "chiefComplaint": "Elevated blood pressure and mild headache",
  "diagnosis": "Essential Hypertension",
  "diagnosisCode": "I10",
  "vitals": {
    "bloodPressure": "142/92",
    "heartRate": 84,
    "temperatureC": 36.8,
    "weightKg": 76.5
  },
  "prescriptions": [
    {
      "medicineId": { "$oid": "6b1ecbd663df7f2f2d4e5820" },
      "medicineName": "MedCore Amlodipine 5mg",
      "dosage": "1 tablet",
      "frequency": "Once daily",
      "durationDays": 30,
      "instructions": "Take after meals"
    }
  ],
  "labOrders": [
    {
      "testName": "Lipid Profile",
      "priority": "routine",
      "status": "completed",
      "resultSummary": "Total cholesterol and LDL mildly elevated; lifestyle modification advised.",
      "orderedAt": { "$date": "2026-04-08T10:30:00.000Z" }
    }
  ],
  "followUpDate": { "$date": "2026-04-22T10:30:00.000Z" },
  "notes": "Patient evaluated, vitals recorded, and treatment plan explained.",
  "createdAt": { "$date": "2026-04-08T10:30:00.000Z" },
  "updatedAt": { "$date": "2026-04-08T10:30:00.000Z" }
}
```

### 5.7 `invoices` (with embedded price-snapshot `lineItems`)
```json
{
  "_id": { "$oid": "6b1ecbd963df7f2f2d4e5e12" },
  "invoiceNumber": "INV-2026-00128",
  "patientId": { "$oid": "6b1ecbd663df7f2f2d4e5677" },
  "appointmentId": { "$oid": "6b1ecbd763df7f2f2d4e5910" },
  "lineItems": [
    {
      "itemType": "consultation",
      "referenceId": { "$oid": "6b1ecbd463df7f2f2d4e5402" },
      "description": "Consultation - Dr. Ayesha Khan",
      "quantity": 1,
      "unitPrice": 3000,
      "subtotal": 3000
    },
    {
      "itemType": "lab",
      "referenceId": null,
      "description": "Lipid Profile",
      "quantity": 1,
      "unitPrice": 1800,
      "subtotal": 1800
    },
    {
      "itemType": "medicine",
      "referenceId": { "$oid": "6b1ecbd663df7f2f2d4e5820" },
      "description": "MedCore Amlodipine 5mg",
      "quantity": 2,
      "unitPrice": 65.5,
      "subtotal": 131
    }
  ],
  "total": 4931,
  "amountPaid": 4931,
  "status": "paid",
  "paymentMethod": "card",
  "paidAt": { "$date": "2026-04-08T11:05:00.000Z" },
  "createdBy": { "$oid": "6b1ecbd463df7f2f2d4e53f2" },
  "createdAt": { "$date": "2026-04-08T10:30:00.000Z" },
  "updatedAt": { "$date": "2026-04-08T11:05:00.000Z" }
}
```

### 5.8 `medicines`
```json
{
  "_id": { "$oid": "6b1ecbd663df7f2f2d4e5820" },
  "name": "MedCore Amlodipine 5mg",
  "genericName": "Amlodipine",
  "category": "Antihypertensive",
  "unit": "tablet",
  "stock": 240,
  "price": 65.5,
  "expiryDate": { "$date": "2028-03-15T00:00:00.000Z" },
  "reorderLevel": 25,
  "isActive": true,
  "createdAt": { "$date": "2026-04-01T09:00:00.000Z" },
  "updatedAt": { "$date": "2026-04-08T10:45:00.000Z" }
}
```

# Hospital Management System (HMS) — MongoDB Atlas

A full-stack, role-based Hospital Management System built as an **Advanced Database (ADB)** semester project on **MongoDB Atlas**. The application combines a normalized/hybrid NoSQL data model across 8 collections, strict database-level `$jsonSchema` validation, partial-unique and weighted text indexes verified with `explain("executionStats")`, multi-stage `$lookup`/`$facet`/`$setWindowFields` aggregation pipelines, and multi-document ACID transactions for pharmacy medicine dispensing—served through a Node.js + Express REST API and a React + Vite clinical portal deployed on Vercel.

- **Live Frontend:** [https://hms-frontend-ashen-ten.vercel.app](https://hms-frontend-ashen-ten.vercel.app)
- **Live Backend Health Check:** [https://hms-backend-jade-nu.vercel.app/api/health](https://hms-backend-jade-nu.vercel.app/api/health)
- **GitHub Repository:** [https://github.com/ZainMal3125/HMS-Mongo](https://github.com/ZainMal3125/HMS-Mongo)

---

## Tech Stack

| Layer | Technology | Purpose |
| --- | --- | --- |
| **Frontend** | React 19, Vite 6, React Router 7 | Role-based SPA (`admin`, `receptionist`, `doctor`, `patient`) |
| **UI & Charts** | Lucide React, Recharts, Custom CSS Tokens | Light clinical design system, KPI cards, donut/bar/line/area charts |
| **HTTP Client** | Axios | Bearer JWT attachment, `/api` Vite proxy locally, `VITE_API_URL` in production |
| **Backend API** | Node.js, Express 5 | Stateless REST API, validation (`express-validator`), Helmet, CORS, Morgan |
| **Auth & Security** | JSON Web Tokens (`jsonwebtoken`), `bcryptjs` | Role-based access control (`authenticate`, `authorize`) + controller ownership checks |
| **Database & ODM** | MongoDB Atlas (MongoDB 8.0, 3-node PSS Replica Set), Mongoose 9 | Schema modeling, index management, aggregation pipelines, ACID transactions |
| **Data Seeding** | `@faker-js/faker` | Deterministic seeded dataset (`2,246+` documents across all 8 collections) |
| **Hosting** | Vercel (2 projects: `frontend/` + `backend/` serverless) | Serverless Express handler (`backend/api/index.js`) & static SPA hosting |

---

## Architecture Overview

```mermaid
flowchart LR
    Client["React 19 + Vite SPA<br/>(Vercel: hms-frontend)<br/>Axios + Bearer JWT"]
    API["Express 5 Serverless API<br/>(Vercel: hms-backend / api/index.js)<br/>RBAC Middleware + Mongoose Pool Cache"]
    Atlas[("MongoDB Atlas (hms)<br/>3-Node PSS Replica Set<br/>$jsonSchema + 39 Indexes + ACID Tx")]

    Client -- "HTTPS JSON + Authorization: Bearer" --> API
    API -- "mongodb+srv (w=majority, retryWrites=true)" --> Atlas
```

- **Serverless connection caching:** [`backend/config/db.js`](backend/config/db.js) caches the Mongoose connection on `global.__mongooseCache` (`bufferCommands: false`, `serverSelectionTimeoutMS: 5000`, `maxPoolSize: 5` on Vercel, `20` locally) and [`backend/api/index.js`](backend/api/index.js) awaits `connectDB()` before delegating to Express.
- **CORS & stateless auth:** [`backend/app.js`](backend/app.js) allows `http://localhost:5173` plus origins listed in `FRONTEND_URL`, using `Authorization: Bearer <token>` headers without cookies.

---

## Features by Role

| Role | Implemented Capabilities |
| --- | --- |
| **Admin** (`/admin/*`) | **Dashboard & Analytics:** Single-pass `$facet` KPIs, status donut, 7-day appointment bar chart, top doctors, billing/pharmacy summaries, and 5 date-filtered analytics aggregations (`/admin/analytics`).<br>**Staff & Departments:** Create, edit, filter, and soft-deactivate doctors (with `weeklySchedule[]`) and receptionists; create clinical departments.<br>**Hospital Oversight:** Read-only inspection of patients, appointments, and invoices with detail modals.<br>**Pharmacy Management:** Full CRUD on medicines, `All` / `Low Stock` / `Expiring (30d)` tabs, atomic `$inc` restocking, and soft deactivation. |
| **Receptionist** (`/receptionist/*`) | **Patient Registration:** Register patients (atomically creating linked `User` + `Patient` with auto-generated `MRN-YYYY-XXXX` and one-time temporary password), weighted `$text` search (`name`/`MRN`/`phone`), edit demographics, and deactivate.<br>**Appointment Desk:** Filter appointments by status/doctor/date, confirm `requested` visits, reschedule against live `/available-slots` (with `409 Conflict` partial-unique protection), and cancel appointments.<br>**Billing & Atomic Dispensing:** Create invoices for `completed` visits (with optional consultation fee), edit `unpaid` line items, record partial/full payments (`cash`, `card`, `bank_transfer`, `insurance`), and dispense medicines atomically via multi-document ACID transaction.<br>**Directory Views:** Read-only doctor directory (with schedules) and pharmacy catalog (with low-stock/expiring tabs). |
| **Doctor** (`/doctor/*`, `/medicines`) | **Profile & Queue:** View own profile, consultation fee, and `weeklySchedule[]` (`/doctor/profile`); manage own appointments (`/doctor/appointments`) to complete or cancel visits.<br>**Clinical Encounters:** Create one `MedicalRecord` per completed/confirmed own appointment (`409` duplicate guard) with vitals, diagnosis/ICD code, embedded `prescriptions[]` (catalog picker), and `labOrders[]`; update own records in `replace` or `push` mode; view chronological patient history timelines.<br>**Pharmacy Reference:** Read-only medicine catalog (`/medicines`). |
| **Patient** (`/patient/*`) | **Portal Home:** Summary of appointment status counts and next upcoming visit (`/patient/home`).<br>**Self-Service Booking:** Filter active departments and available doctors, pick a date, choose open slots from `/api/appointments/available-slots`, and submit requests (`/patient/book`).<br>**Own History & Billing:** View and cancel own active appointments (`/patient/appointments`), inspect own medical records and chronological timeline (`/patient/records`), and view own itemized invoices and balances (`/patient/invoices`). |

---

## Advanced Database Concepts Demonstrated

| ADB Concept | How It Is Demonstrated in HMS | Code File(s) | Documentation |
| --- | --- | --- | --- |
| **Embedding vs. Referencing** | Bounded 1:1 / 1:few data embedded (`doctors.weeklySchedule[]`, `patients.allergies[]` / `emergencyContact` / `address`, `medicalRecords.prescriptions[]` / `labOrders[]` / `vitals`, `invoices.lineItems[]` price snapshot); unbounded growth & shared entities referenced (`ObjectId` + polymorphic `users.refId`/`refModel`). | [`backend/models/User.js`](backend/models/User.js), [`Department.js`](backend/models/Department.js), [`Doctor.js`](backend/models/Doctor.js), [`Patient.js`](backend/models/Patient.js), [`Appointment.js`](backend/models/Appointment.js), [`MedicalRecord.js`](backend/models/MedicalRecord.js), [`Invoice.js`](backend/models/Invoice.js), [`Medicine.js`](backend/models/Medicine.js) | [`docs/schema-design.md`](docs/schema-design.md) |
| **Compound, Weighted Text, Partial-Unique & Sparse Indexes** | `39` indexes across 8 collections, including `unique_active_doctor_slot_idx` (partial unique on `{ doctorId: 1, date: 1, timeSlot: 1 }` for `requested`/`confirmed`), weighted `$text` index (`mrn: 10`, `firstName: 5`, `lastName: 5`, `phone: 3`), ESR compound indexes (`{ patientId: 1, status: 1, createdAt: -1 }`), and sparse indexes (`users.refId`, `medicalRecords.diagnosisCode`). | [`backend/models/Appointment.js`](backend/models/Appointment.js), [`Patient.js`](backend/models/Patient.js), [`Invoice.js`](backend/models/Invoice.js), [`Medicine.js`](backend/models/Medicine.js), [`User.js`](backend/models/User.js), [`MedicalRecord.js`](backend/models/MedicalRecord.js) | [`docs/index-performance-report.md`](docs/index-performance-report.md), [`docs/index-analysis.md`](docs/index-analysis.md) |
| **`explain("executionStats")` Analysis & TTL Strategy** | Live before/after benchmarks comparing `COLLSCAN` vs. `IXSCAN` across 4 workload queries (`5.71x` to `457.0x` reduction in documents examined) plus rationale for omitting TTL auto-deletion on permanent clinical/billing collections. | [`backend/seed/indexAnalysis.js`](backend/seed/indexAnalysis.js) | [`docs/index-performance-report.md`](docs/index-performance-report.md), [`docs/index-analysis.md`](docs/index-analysis.md) |
| **Native MongoDB `$jsonSchema` Validation** | Database-level `collMod` / `createCollection` validators (`validationLevel: 'strict'`, `validationAction: 'error'`) enforcing BSON types, enums, regexes, and bounds across all 8 collections at the storage boundary. | [`backend/config/schemaValidators.js`](backend/config/schemaValidators.js), [`backend/seed/applyValidators.js`](backend/seed/applyValidators.js) | [`docs/schema-design.md`](docs/schema-design.md) |
| **Aggregation Pipelines (`$facet`, `$lookup`, `$setWindowFields`)** | 6 admin analytics endpoints: 3-hop `$lookup` revenue by department, `$sort`+`$limit`-before-`$lookup` busiest doctors, top diagnoses, `$dateToString` + `$setWindowFields` cumulative monthly patient growth, window-based status percentages, and single-pass `$facet` dashboard. | [`backend/controllers/analyticsController.js`](backend/controllers/analyticsController.js), [`backend/routes/analyticsRoutes.js`](backend/routes/analyticsRoutes.js) | [`docs/aggregation-and-transactions.md`](docs/aggregation-and-transactions.md), [`docs/aggregation-pipelines.md`](docs/aggregation-pipelines.md) |
| **Multi-Document ACID Transactions** | `mongoose.startSession()` + `session.withTransaction()` for pharmacy dispensing (conditional atomic `$inc` stock decrement across `N` medicines + price-snapshot `Invoice` update with full rollback on insufficient stock/expired/unpaid errors), plus atomic staff/patient user+profile creation. | [`backend/services/dispenseService.js`](backend/services/dispenseService.js), [`backend/controllers/invoiceController.js`](backend/controllers/invoiceController.js), [`adminController.js`](backend/controllers/adminController.js), [`patientController.js`](backend/controllers/patientController.js), [`backend/tests/transaction.test.js`](backend/tests/transaction.test.js) | [`docs/aggregation-and-transactions.md`](docs/aggregation-and-transactions.md) |
| **Replica Set, Sharding & CAP/PACELC Analysis** | Architecture analysis grounded in live Atlas metadata (`atlas-119hkt-shard-0` 3-node PSS replica set, oplog/elections, read preferences, `w: majority` + journaling, shard key candidates & cross-shard trade-offs, CAP/PACELC). | [`backend/config/db.js`](backend/config/db.js), [`backend/services/dispenseService.js`](backend/services/dispenseService.js) | [`docs/distributed-systems-discussion.md`](docs/distributed-systems-discussion.md) |

---

## Demo Accounts

> **Note:** Demo accounts below are generated by `npm run seed:data` for testing/grading only. The single `admin` account cannot self-register and uses `ADMIN_EMAIL` / `ADMIN_PASSWORD` configured privately in `backend/.env` (never committed or published).

| Role | Email | Password | Access Scope |
| --- | --- | --- | --- |
| **Admin** | `admin@hms.local` | *(Set in `backend/.env`, not published)* | Full hospital analytics, staff/department CRUD, medicine CRUD, read-only oversight |
| **Receptionist** | `receptionist1@hms.demo` | `Password123!` | Patient registration/editing, appointment confirm/reschedule/cancel, billing & dispensing |
| **Doctor** | `dr.kaylie.considine20@hms.demo` | `Password123!` | Own schedule & appointments, clinical records/prescriptions/lab orders for own patients |
| **Patient** | `beau.schiller.p265@hms.demo` | `Password123!` | Book/cancel own appointments, view own medical records and invoices |

---

## Local Setup

### Prerequisites
- **Node.js** 18+ (tested with Node 24) and **npm**
- A **MongoDB Atlas** cluster (M0+ replica set — required for multi-document ACID transactions)

### Step-by-Step Installation

1. **Clone the repository:**
   ```powershell
   git clone https://github.com/ZainMal3125/HMS-Mongo.git
   cd HMS-Mongo
   ```

2. **Configure backend environment variables:**
   ```powershell
   cd backend
   Copy-Item .env.example .env
   ```
   Edit `backend/.env` and provide your `MONGO_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` (leave `FRONTEND_URL=http://localhost:5173` for local dev).

3. **Install dependencies, seed Atlas, and apply `$jsonSchema` validators:**
   ```powershell
   npm install
   npm run seed:admin
   npm run db:validators
   npm run seed:data
   ```

4. **Start the backend API server:**
   ```powershell
   npm run dev
   ```
   Backend runs at `http://localhost:5000` (verify via `GET http://localhost:5000/api/health`).

5. **Install and start the frontend dev server** (in a new terminal):
   ```powershell
   cd ..\frontend
   npm install
   npm run dev
   ```
   Frontend runs at `http://localhost:5173` and proxies `/api/*` requests to `http://localhost:5000` via [`frontend/vite.config.js`](frontend/vite.config.js).

### NPM Scripts Reference

#### Backend (`backend/package.json`)

| Script | Command | Description |
| --- | --- | --- |
| `start` | `node server.js` | Starts the Express API server in standard Node mode |
| `dev` | `nodemon server.js` | Starts the Express API server with hot-reload for local development |
| `seed:admin` | `node seed/seedAdmin.js` | Creates or updates the single `admin` account from `ADMIN_EMAIL` / `ADMIN_PASSWORD` |
| `db:validators` | `node seed/applyValidators.js` | Applies strict MongoDB `$jsonSchema` validators to all 8 collections |
| `db:indexes` | `node seed/indexAnalysis.js` | Ensures schema indexes exist and runs before/after `explain("executionStats")` benchmarks |
| `seed:data` | `node seed/seedData.js` | Clears non-admin data and seeds `2,246` deterministic demo documents via Faker |
| `seed:all` | `npm run db:validators && npm run seed:data` | Applies `$jsonSchema` validators and seeds the demo dataset in sequence |
| `test:permissions` | `node tests/permissions.test.js` | Runs 28 live RBAC, ownership isolation, slot-conflict (`409`), and lifecycle checks across all 4 roles |
| `test:transaction` | `node tests/transaction.test.js` | Runs 10 live ACID dispensing tests (commit, rollback on insufficient stock/expired/inactive/unpaid, concurrency) |

#### Frontend (`frontend/package.json`)

| Script | Command | Description |
| --- | --- | --- |
| `dev` | `vite` | Launches the Vite dev server on `http://localhost:5173` |
| `build` | `vite build` | Builds the production bundle into `frontend/dist/` |
| `preview` | `vite preview` | Previews the production Vite build locally |

---

## API Overview

All protected routes require `Authorization: Bearer <jwt>` (`authenticate`), followed by role authorization (`authorize(...)`) and controller-level ownership checks.

| Route Prefix | Source File | Endpoints Summary | Allowed Roles |
| --- | --- | --- | --- |
| `/api/health` | [`backend/app.js`](backend/app.js) | `GET /` (API & Atlas connection status) | Public |
| `/api/auth` | [`authRoutes.js`](backend/routes/authRoutes.js) | `POST /login` (public), `GET /me` | Public (`/login`), All roles (`/me`) |
| `/api/admin` | [`adminRoutes.js`](backend/routes/adminRoutes.js) | CRUD for `/doctors`, `/receptionists`, and `/departments` (`GET`, `POST`) | `admin` |
| `/api/patients` | [`patientRoutes.js`](backend/routes/patientRoutes.js) | `POST /`, `PUT /:id`, `DELETE /:id`; `GET /` (`$text` search & filters); `GET /:id` | Write: `receptionist` · List: `admin`, `receptionist` · Detail: all roles (`doctor`/`patient` own-scope) |
| `/api/appointments` | [`appointmentRoutes.js`](backend/routes/appointmentRoutes.js) | `POST /` (request), `GET /available-slots`, `GET /`, `GET /:id`, `PATCH /:id/confirm`, `PATCH /:id/reschedule`, `PATCH /:id/complete`, `PATCH /:id/cancel` | Request: `patient` · Slots: `patient`, `receptionist` · Read: all (scoped) · Confirm/Reschedule: `receptionist` · Complete: `doctor` · Cancel: `receptionist`, `patient`, `doctor` |
| `/api/doctors` | [`doctorRoutes.js`](backend/routes/doctorRoutes.js) | `GET /`, `GET /:id` (directory & schedule), `GET /me` (own profile) | Directory: `admin`, `receptionist`, `patient` · `/me`: `doctor` |
| `/api/departments` | [`departmentRoutes.js`](backend/routes/departmentRoutes.js) | `GET /` (active departments lookup) | All authenticated roles |
| `/api/records` | [`medicalRecordRoutes.js`](backend/routes/medicalRecordRoutes.js) | `POST /`, `PUT /:id`, `GET /`, `GET /:id`, `GET /patient/:patientId/history` | Write: `doctor` (own visits) · Read: `admin`, `doctor` (own), `patient` (own) |
| `/api/invoices` | [`invoiceRoutes.js`](backend/routes/invoiceRoutes.js) | `POST /`, `PUT /:id`, `PATCH /:id/pay`, `POST /:id/dispense` (ACID tx), `GET /`, `GET /:id` | Write/Pay/Dispense: `receptionist` · Read: `admin`, `receptionist`, `patient` (own) |
| `/api/medicines` | [`medicineRoutes.js`](backend/routes/medicineRoutes.js) | `GET /`, `GET /:id`, `GET /low-stock`, `GET /expiring`, `POST /`, `PUT /:id`, `PATCH /:id/restock`, `DELETE /:id` | Read: `admin`, `receptionist`, `doctor` · Alerts: `admin`, `receptionist` · Write/Restock/Delete: `admin` |
| `/api/analytics` | [`analyticsRoutes.js`](backend/routes/analyticsRoutes.js) | `GET /dashboard`, `/revenue-by-department`, `/busiest-doctors`, `/top-diagnoses`, `/monthly-patient-growth`, `/appointment-status-breakdown` | `admin` |

---

## Project Folder Structure

```text
HMS/
├── backend/
│   ├── api/
│   │   └── index.js                # Vercel serverless entry point
│   ├── config/
│   │   ├── db.js                   # Cached MongoDB Atlas connection helper
│   │   └── schemaValidators.js     # Native $jsonSchema definitions for all 8 collections
│   ├── controllers/                # Business logic, ownership checks & analytics pipelines
│   ├── middleware/                 # JWT authenticate, RBAC authorize, express-validator, error handler
│   ├── models/                     # 8 Mongoose schemas & index definitions
│   ├── routes/                     # 10 Express route modules + validation chains
│   ├── seed/                       # seedAdmin.js, applyValidators.js, seedData.js, indexAnalysis.js
│   ├── services/
│   │   └── dispenseService.js      # Multi-document ACID medicine dispensing transaction
│   ├── tests/
│   │   ├── permissions.test.js     # 28 live RBAC & ownership integration assertions
│   │   └── transaction.test.js     # 10 live ACID transaction & rollback assertions
│   ├── utils/AppError.js           # Structured operational error class
│   ├── .env.example
│   ├── app.js                      # Express app, Helmet, CORS, route mounting
│   ├── package.json
│   ├── server.js                   # Local Node HTTP server entrypoint
│   └── vercel.json                 # Vercel serverless routing & timeout config
├── docs/                           # ADB reports, schema diagrams, benchmarks & screenshots
│   └── screenshots/
├── frontend/
│   ├── src/
│   │   ├── api/client.js           # Axios instance with Bearer JWT interceptor
│   │   ├── components/             # Reusable DataTable, Modal, KpiCard, StatusBadge, Toast, etc.
│   │   ├── context/AuthContext.jsx # Auth state, login/logout, /api/auth/me hydration
│   │   ├── hooks/useFetch.js       # Data fetching hook
│   │   ├── layouts/AppLayout.jsx   # Role-aware sidebar shell & topbar
│   │   ├── pages/                  # Login + admin/, receptionist/, doctor/, patient/ views
│   │   ├── styles/                 # theme.css design tokens & global.css
│   │   └── utils/                  # format.js, roles.js, apiErrors.js
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── vercel.json                 # SPA rewrite for client-side routes
│   └── vite.config.js              # Local /api -> http://localhost:5000 proxy
├── PROJECT_PLAN.md                 # Single source of truth build checklist & change log
└── README.md
```

---

## Screenshots

Placeholder paths reserved under [`docs/screenshots/`](docs/screenshots/) for report/submission captures:

| Screen | Role | Expected Image Path |
| --- | --- | --- |
| **Login Page** | All | `docs/screenshots/login.png` |
| **Admin Dashboard** | `admin` | `docs/screenshots/admin-dashboard.png` |
| **Receptionist Appointments** | `receptionist` | `docs/screenshots/receptionist-appointments.png` |
| **Doctor Medical Record Form** | `doctor` | `docs/screenshots/doctor-record-form.png` |
| **Patient Appointment Booking** | `patient` | `docs/screenshots/patient-booking.png` |

---

## Documentation Index (`docs/`)

| Document | Description |
| --- | --- |
| [`docs/schema-design.md`](docs/schema-design.md) | Full Mermaid `erDiagram`, per-collection field/index tables, embed-vs-reference justifications, `$jsonSchema` summary, and sanitized sample documents. |
| [`docs/index-performance-report.md`](docs/index-performance-report.md) | Inventory of all `39` live Atlas indexes and before/after `explain("executionStats")` benchmarks (`5.71x`–`457.0x` docs-examined reductions). |
| [`docs/index-analysis.md`](docs/index-analysis.md) | Concise summary of the 4 `explain("executionStats")` query comparisons and TTL index policy. |
| [`docs/aggregation-and-transactions.md`](docs/aggregation-and-transactions.md) | Deep dive into all 6 aggregation pipelines (with SQL equivalents) and multi-document ACID medicine dispensing transactions. |
| [`docs/aggregation-pipelines.md`](docs/aggregation-pipelines.md) | Reference listing of the 6 `/api/analytics` aggregation pipelines and sample Atlas outputs. |
| [`docs/distributed-systems-discussion.md`](docs/distributed-systems-discussion.md) | Replica set architecture (`atlas-119hkt-shard-0`), sharding & shard-key analysis, CAP/PACELC trade-offs, and production readiness notes. |
| [`docs/ui-design-spec.md`](docs/ui-design-spec.md) | Light clinical UI design tokens, component conventions, and role-to-screen mapping used to build the React frontend. |

---

## Deployment Notes (Vercel + MongoDB Atlas)

The system is deployed as **two separate Vercel projects** from the same GitHub repository:

1. **Backend (`hms-backend`) — Root Directory: `backend/`**
   - Uses [`backend/vercel.json`](backend/vercel.json) (`maxDuration: 30`) and [`backend/api/index.js`](backend/api/index.js) to serve all `/api/*` routes serverlessly.
   - Required Vercel Environment Variables (names only): `MONGO_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `NODE_ENV`, `FRONTEND_URL`.
   - CLI seeding also uses `ADMIN_EMAIL` and `ADMIN_PASSWORD` (and optional `SEED_DEMO_PASSWORD`) from local `backend/.env`.
2. **Frontend (`hms-frontend`) — Root Directory: `frontend/`**
   - Uses Vite static output (`dist/`) and [`frontend/vercel.json`](frontend/vercel.json) to rewrite client-side routes to `/index.html`.
   - Required Vercel Environment Variable (name only): `VITE_API_URL` (set to the deployed backend `/api` base URL).
3. **MongoDB Atlas Network Access:**
   - Because Vercel serverless functions run on dynamic egress IPs, Atlas Network Access includes `0.0.0.0/0` (protected by strong database user credentials, TLS, and JWT/RBAC enforcement).

---

## Known Limitations

- **No public self-registration:** Accounts are intentionally provisioned only by `seed:admin` (`admin`), `admin` (`doctor` / `receptionist`), or `receptionist` (`patient`).
- **No automated payment gateway:** Invoice payments (`cash`, `card`, `bank_transfer`, `insurance`) are recorded manually at the reception desk; patients view balances read-only.
- **No inpatient bed/ward module or real-time WebSockets/Change Streams:** Scope is focused on outpatient workflows, pharmacy dispensing, and analytics.
- **Standalone verification scripts instead of Jest/Supertest:** Automated backend tests are executed via `npm run test:permissions` and `npm run test:transaction` against a live Atlas replica set.
- **Single-bundle frontend build:** `vite build` currently emits a single JS chunk (`>500 kB`) without route-level `React.lazy` code splitting.

---

## License & Author

- **Author:** `[Author Name / Student ID — Course / Semester]`
- **License:** `ISC` (see [`backend/package.json`](backend/package.json))

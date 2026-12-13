# HMS (Hospital Management System) - Project Plan & Progress Tracker

> **This file is the single source of truth.** Update the checkboxes every time a step is finished.
> `[x]` = done, `[ ]` = not done, `[~]` = partly done.

## 0. HOW TO CONTINUE WITH A NEW AI ASSISTANT / NEW CLAUDE ACCOUNT
Paste this to the new assistant:
> "I am building an Advanced Database (ADB) semester project, a Hospital Management System on MongoDB Atlas, in `D:\Coding\HMS`. Read `D:\Coding\HMS\PROJECT_PLAN.md` fully, find the first unchecked step in section 6, and continue from there. After finishing each step, tick it in PROJECT_PLAN.md and add a line to the Change Log (section 8)."

Rules for any assistant continuing this project:
- Never hardcode secrets; they live only in `backend/.env` (git-ignored).
- Keep the NoSQL design decisions (section 4) and add short code comments explaining each design choice.
- Only do one phase at a time, then update this file.

## 1. PROJECT SUMMARY
- Subject: Advanced Database (ADB) semester project. The NoSQL design is the main grading focus.
- System: Hospital Management System with 4 roles.
- Stack: Node.js + Express, MongoDB Atlas + Mongoose, JWT + bcrypt, React + Vite (light UI).
- Location: `D:\Coding\HMS` (Windows, PowerShell).
- Atlas chosen because transactions need a replica set.

## 2. ROLES & PERMISSIONS
| Role | Can do |
|---|---|
| admin (single seeded account, not registerable) | Create/manage doctors and receptionists; view patients, appointments, bills; view dashboard analytics |
| receptionist | Register patients (also creates patient login); manage appointments (confirm/reschedule/cancel); manage billing (create/update invoices, mark paid); view doctors (read only) |
| doctor | View/manage only own appointments; add diagnosis, prescriptions, lab orders to own patients' records; view own schedule |
| patient | Request appointment; view own appointments, own invoices, own medical records |

Enforced with: `authenticate` middleware + `authorize(...roles)` + ownership checks in controllers.

## 3. FOLDER STRUCTURE
```
HMS/
  backend/  (config, controllers, middleware, models, routes, seed, utils)
  frontend/ (React + Vite)
  docs/     (ERD, index analysis, report notes)
  PROJECT_PLAN.md
  README.md
```

## 4. COLLECTIONS & DESIGN DECISIONS
| Collection | Design choice |
|---|---|
| users | email unique, passwordHash, role, isActive, refId -> doctor/patient profile |
| departments | simple lookup |
| doctors | REFERENCE departmentId; EMBEDDED weeklySchedule[] |
| patients | EMBEDDED allergies, emergencyContact, address; weighted text index for search |
| appointments | REFERENCE patientId + doctorId; partial unique compound index (doctorId, date, timeSlot) on active statuses to stop double booking |
| medicalRecords | REFERENCE patient/doctor/appointment; EMBEDDED prescriptions[], labOrders[], vitals |
| invoices | REFERENCE patient/appointment; EMBEDDED lineItems[] (price snapshot at billing time) |
| medicines | stock, price, expiry, reorderLevel; used for the transaction demo |

## 5. ADVANCED DB FEATURES TO SHOWCASE (what earns marks)
- Embedding vs referencing, justified per collection
- Indexing: compound, text, partial unique, TTL, with `explain()` before/after comparison saved in `docs/`
- JSON Schema validators on collections
- Aggregation pipelines ($lookup, $group, $facet): revenue per department, busiest doctors, top diagnoses, monthly patient growth
- Multi-document ACID transaction: dispense medicine -> decrement stock + add invoice line item atomically
- Report discussion only (not coded): replica set, sharding, CAP theorem
- Deliberately excluded: change streams, public sign-up

## 6. BUILD PHASES & CHECKLIST

### Phase 1 - Setup
- [x] 1.1 Scaffold backend, install dependencies
- [x] 1.2 .gitignore, .env.example
- [x] 1.3 Atlas connection (config/db.js), app.js, server.js, health route, error handler
- [x] 1.4 User created `backend/.env`, ran seed:admin and dev server (confirmed by user)

### Phase 2 - Schema & Seed
- [x] 2.1 All 8 Mongoose models with validation and indexes
- [x] 2.2 Auth middleware (authenticate, authorize), login and /me routes
- [x] 2.3 seedAdmin.js
- [x] 2.4 JSON Schema validators (collMod / createCollection validator) on all collections
- [x] 2.5 Seed script with faker: departments, doctors, receptionists, patients, appointments, records, invoices, medicines (1000+ records total)
- [x] 2.6 Index creation script + `explain()` before/after comparison saved to docs/

### Phase 3 - Core API (Complete)
- [x] 3.1 Admin: CRUD doctors and receptionists (creates login accounts)
- [x] 3.2 Receptionist: register/manage patients (creates patient login), patient search
- [x] 3.3 Appointments: patient request, receptionist confirm/reschedule/cancel, doctor complete/cancel own, conflict checking
- [x] 3.4 Departments and doctor list (receptionist read-only)
- [x] 3.5 Ownership/permission tests for all 4 roles

### Phase 4 - Clinical, Billing, Pharmacy (Complete)
- [x] 4.1 Medical records and prescriptions (doctor, own patients only)
- [x] 4.2 Invoices: create/update/mark paid (receptionist), view (admin), own (patient)
- [x] 4.3 Medicines CRUD and low-stock query
- [x] 4.4 Transaction: dispense medicine -> stock decrement + invoice line item

### Phase 5 - Analytics (Complete)
- [x] 5.1 Aggregation endpoints (revenue per department, busiest doctors, top diagnoses, monthly patient growth)
- [x] 5.2 Admin dashboard endpoint using $facet

### Phase 6 - Frontend (React + Vite, role-based) (Complete)
Follow docs/ui-design-spec.md for all UI work
Frontend must only use existing backend endpoints; no backend changes
- [x] 6.1 Setup, routing, auth context, protected routes
- [x] 6.2 Login page
- [x] 6.3 Admin pages
  - [x] 6.3a Reusable UI components, format/fetch utilities, Admin Dashboard (`/admin/dashboard`) & Analytics (`/admin/analytics`)
  - [x] 6.3b Admin Doctors (`/admin/doctors`), Receptionists (`/admin/receptionists`), and Departments management modal
  - [x] 6.3c Admin Patients (`/admin/patients`), Appointments (`/admin/appointments`), Invoices (`/admin/invoices`), and Medicines (`/admin/medicines`)
- [x] 6.4 Receptionist pages
  - [x] 6.4a Receptionist Patients (`/receptionist/patients`), Doctors (`/receptionist/doctors`), and Medicines (`/receptionist/medicines`)
  - [x] 6.4b Receptionist Appointments (`/receptionist/appointments`)
  - [x] 6.4c Receptionist Invoices (`/receptionist/invoices` with create, edit unpaid, payment, and atomic medicine dispense)
- [x] 6.5 Doctor pages
  - [x] 6.5a Doctor Profile (`/doctor/profile`) & My Appointments (`/doctor/appointments`)
  - [x] 6.5b Doctor Medical Records (`/doctor/records`, `/doctor/records/new`, `/doctor/records/:id/edit`), Patient History timeline modal, and read-only Medicines (`/medicines`)
- [x] 6.6 Patient pages
  - [x] 6.6a Patient Home (`/patient/home`), My Appointments (`/patient/appointments`), and Book Appointment (`/patient/book`)
  - [x] 6.6b Patient Invoices (`/patient/invoices`), My Medical Records (`/patient/records`), and chronological history timeline modal

### Phase 7 - Docs & Report (Complete)
- [x] 7.1 Schema/ERD diagram in docs/
- [x] 7.2 Index performance results (explain before/after)
- [x] 7.3 Aggregation and transaction write-up
- [x] 7.4 Replica set / sharding / CAP discussion
- [x] 7.5 Final README polish

### Deployment
- [x] D.1 Push code to GitHub (https://github.com/ZainMal3125/HMS-Mongo)
- [x] D.2 Backend ready for Vercel serverless
- [x] D.3 Deploy backend to Vercel (https://hms-backend-jade-nu.vercel.app)
- [x] D.4 Deploy frontend to Vercel (https://hms-frontend-ashen-ten.vercel.app)
- [x] D.5 Verify live logins
- Live Frontend: https://hms-frontend-ashen-ten.vercel.app
- Live Backend: https://hms-backend-jade-nu.vercel.app
- How to access: Open https://hms-frontend-ashen-ten.vercel.app and sign in with your seeded admin account or any demo role account (receptionist, doctor, patient).

## 7. HOW TO RUN
```powershell
cd D:\Coding\HMS\backend
Copy-Item .env.example .env     # then fill MONGO_URI, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm run seed:admin
npm run dev
```
Health check: http://localhost:PORT/api/health

## 8. CHANGE LOG (newest at the bottom; add one line per finished step)
- Phase 1 and Phase 2 (2.1-2.3) completed: scaffold, Atlas connection, 8 models, auth middleware, login, admin seed.
- Step 2.4 completed: added strict MongoDB $jsonSchema validators for all 8 collections (`config/schemaValidators.js`, `seed/applyValidators.js`, npm script `db:validators`).
- Step 2.5 completed: implemented reproducible faker seed script (`seed/seedData.js`, npm script `seed:data`) clearing non-admin data and seeding 2,246 documents across all 8 collections.
- Step 2.6 completed: applied Atlas validators (`db:validators`), added compound invoice index `{ patientId: 1, status: 1, createdAt: -1 }`, created `seed/indexAnalysis.js` (`db:indexes`), and documented before/after `explain()` results and TTL note in `docs/index-analysis.md`.
- Step 3.1 completed: implemented admin CRUD for doctors, receptionists, and departments (`controllers/adminController.js`, `routes/adminRoutes.js`, mounted in `app.js`) with atomic doctor+user transactions, `express-validator` validation, pagination/filters, soft deactivation (`isActive: false`), and live Atlas verification.
- Step 3.2 completed: implemented patient management (`controllers/patientController.js`, `routes/patientRoutes.js`, mounted at `/api/patients` in `app.js`) with transactional registration, auto-generated MRN and one-time temp password, weighted text-index search (`name`/`MRN`/`phone`) + filters, role/ownership access checks, soft deactivation (`users.isActive: false`), and live Atlas verification.
- Step 3.3 completed: implemented appointment scheduling and lifecycle endpoints (`controllers/appointmentController.js`, `routes/appointmentRoutes.js`, mounted at `/api/appointments` in `app.js`) with schedule-validated slot requests, available-slot computation, partial-unique-index 409 double-booking conflict handling, role/ownership filtering, and strict status-transition enforcement.
- Step 3.4 completed: implemented read-only doctor directory/profile endpoints and public-facing department lookup (`controllers/doctorController.js`, `routes/doctorRoutes.js`, `routes/departmentRoutes.js`, mounted at `/api/doctors` and `/api/departments` in `app.js`) with department population, filters, pagination, and `users`/`passwordHash` exclusion.
- Step 3.5 completed (Phase 3 complete): added `tests/permissions.test.js` (`npm run test:permissions`) covering 28 auth/RBAC, ownership isolation, appointment lifecycle, duplicate-slot 409, and illegal-transition checks across all 4 roles against live Atlas (28 PASS, 0 FAIL).
- Step 4.1 completed: implemented medical records and prescriptions endpoints (`controllers/medicalRecordController.js`, `routes/medicalRecordRoutes.js`, mounted at `/api/records` in `app.js`) with appointment-derived ownership, 409 duplicate protection, push/replace embedded prescriptions & labOrders, chronological patient history, `express-validator` validation, and `node -c` syntax checks.
- Step 4.2 completed: implemented invoice and billing endpoints (`controllers/invoiceController.js`, `routes/invoiceRoutes.js`, mounted at `/api/invoices` in `app.js`) with appointment-derived `patientId`, 409 duplicate-invoice protection, server-side subtotal/total computation, optional doctor consultation-fee line item, unpaid-only editing, partial/full payment tracking with overpayment rejection, role/ownership filtering, and `node -c` syntax checks.
- Step 4.3 completed: implemented pharmacy medicine inventory endpoints (`controllers/medicineController.js`, `routes/medicineRoutes.js`, mounted at `/api/medicines` in `app.js`) with search/pagination/expired/in-stock filtering, index-backed low-stock (`{ stock: 1, reorderLevel: 1 }`) and expiring (`{ expiryDate: 1 }`) alerts, atomic `$inc` restock, `isActive: false` soft delete, `express-validator` validation, and `node -c` syntax checks.
- Step 4.4 completed (Phase 4 complete): implemented multi-document ACID medicine dispensing transaction (`services/dispenseService.js`, `POST /api/invoices/:id/dispense` in `controllers/invoiceController.js` & `routes/invoiceRoutes.js`) with conditional atomic `$inc` stock decrements, full rollback + 409 conflict messaging, price-snapshot line items on unpaid invoices, and `tests/transaction.test.js` (`npm run test:transaction`) passing against live Atlas (10 PASS, 0 FAIL).
- Step 5.1 completed: implemented 5 admin-only MongoDB aggregation analytics endpoints under `/api/analytics` (`controllers/analyticsController.js`, `routes/analyticsRoutes.js`, mounted in `app.js`) with validated `?from=&to=` date filters, `$lookup`/`$group`/`$dateToString`/`$setWindowFields` pipelines, live Atlas + 403 RBAC verification, and documented pipelines + sample outputs in `docs/aggregation-pipelines.md`.
- Step 5.2 completed (Phase 5 complete): implemented `GET /api/analytics/dashboard` (`getAdminDashboard` in `controllers/analyticsController.js` & `routes/analyticsRoutes.js`) combining a single-pass 4-facet `$facet` pipeline on `appointments` (`byStatus`, `today`, `last7Days`, `topDoctors`) with parallel `Promise.all` KPI aggregates (`doctors`, `users`, `invoices`, `medicines`), verified live against Atlas (admin `200`, receptionist `403`, unauthenticated `401`), and documented pipeline + sample response in `docs/aggregation-pipelines.md`.
- UI Design Spec added: analysed `ui design/` samples (`image.png`, `image copy.png`) and wrote `docs/ui-design-spec.md` with design tokens, CSS variables, layout conventions, and route/role screen mappings for Phase 6.
- Step 6.1 completed: scaffolded Vite + React app in `frontend/` (`react-router-dom`, `axios`, `recharts`, `lucide-react`) with `/api -> http://localhost:5000` proxy, `src/styles/theme.css` + `global.css`, `src/api/client.js`, `src/context/AuthContext.jsx`, `src/components/ProtectedRoute.jsx`, role-based `src/layouts/AppLayout.jsx`, placeholder pages/routing in `src/App.jsx`, verified `npm run build`.
- Step 6.2 completed: implemented responsive login page (`frontend/src/pages/LoginPage.jsx`, `LoginPage.css`) with deep-teal HMS brand panel, client-side validation, Lucide show/hide password toggle, pill loading button, inline API/network error handling, `AuthContext.login` integration, and role-home redirects; verified `npm run build` and live login across all 4 roles via Vite proxy.
- Step 6.3a completed: created shared UI components (`DataTable`, `Pagination`, `Modal`, `StatusBadge`, `KpiCard`, `PageHeader`, `ConfirmDialog`, `Toast`, `FormField`), `src/utils/format.js`, `src/hooks/useFetch.js`, `AdminDashboardPage` (`/admin/dashboard` with KPIs, status donut, 7-day bar chart, top 3 doctors, billing & pharmacy summaries), and `AdminAnalyticsPage` (`/admin/analytics` with `from`/`to` date filter and all 5 analytics aggregations); added admin-only `Analytics` sidebar link and routes; verified `npm run build` and live Vite proxy dashboard fetch.
- Step 6.3b completed: implemented `AdminDoctorsPage` (`/admin/doctors` with search/department/status/availability filters, paginated DataTable, Add/Edit modal with `GET /api/departments` dropdown and `weeklySchedule[]` editor, login email notice, ConfirmDialog soft deactivation), `DepartmentsModal` (`GET/POST /api/admin/departments`), `AdminReceptionistsPage` (`/admin/receptionists` with search/status filter, paginated DataTable, Add/Edit modal, login email notice, ConfirmDialog deactivation), `src/utils/apiErrors.js` per-field validation error mapper, and wired admin routes in `src/App.jsx`; verified `npm run build` and live Vite proxy admin API checks.
- Step 6.3c completed (6.3 complete): implemented `AdminPatientsPage` (`/admin/patients`, read-only paginated table with text search, gender/bloodGroup/status filters, and `GET /api/patients/:id` detail modal), `AdminAppointmentsPage` (`/admin/appointments`, read-only paginated table with status/doctor/date-range filters, `StatusBadge`, and `GET /api/appointments/:id` detail modal), `AdminInvoicesPage` (`/admin/invoices`, read-only paginated table with status/date-range filters and `GET /api/invoices/:id` detail modal), and `AdminMedicinesPage` (`/admin/medicines` with All / Low Stock / Expiring in 30 Days tabs, search, and Add/Edit/Restock/Deactivate modals with inline validation & toasts); wired admin-only routes in `src/App.jsx` and sidebar links in `src/layouts/AppLayout.jsx`; verified `npm run build` and live Vite proxy admin 200 responses.
- Step 6.4a completed: extracted shared `MedicinesCatalog` and `PatientDetailModal` components, implemented `ReceptionistPatientsPage` (`/receptionist/patients` with search/gender/bloodGroup/status filters, registration modal with one-time copyable credentials notice, edit modal, detail modal, and ConfirmDialog deactivation), `ReceptionistDoctorsPage` (`/receptionist/doctors` read-only with department/specialization/search/availability filters and `weeklySchedule` detail modal), and `ReceptionistMedicinesPage` (`/receptionist/medicines` read-only with All / Low Stock / Expiring tabs); wired receptionist routes in `src/App.jsx` and sidebar links in `src/layouts/AppLayout.jsx`; verified `npm run build` and live Vite proxy receptionist & patient checks.
- Step 6.4b completed: extracted shared `AppointmentDetailModal` component (reused by `AdminAppointmentsPage`), implemented `ReceptionistAppointmentsPage` (`/receptionist/appointments` with quick status tabs, doctor/date-range filters, `StatusBadge`, status-driven Confirm/Reschedule/Cancel row actions, `ConfirmDialog` cancellation, available-slots reschedule modal with 409 conflict handling, and detail modal); wired `/receptionist/appointments` route, redirect, home path, and sidebar link; verified `npm run build` and live Vite proxy receptionist appointments 200 response.
- Step 6.4c completed (6.4 complete): implemented `ReceptionistInvoicesPage` (`/receptionist/invoices` with status & date-range filters, paginated table, `StatusBadge`, `CreateInvoiceModal` for completed appointments with consultation-fee toggle, dynamic line items, live display total, and 409 duplicate detection, plus `ReceptionistInvoiceDetailModal` with unpaid-only line-item editing, overpayment-blocked payment recording, and atomic `POST /api/invoices/:id/dispense` medicine dispensing with stock/expiry checks and 409 rollback messaging); wired `/receptionist/invoices` route, `/invoices` redirect, and receptionist sidebar link; verified `npm run build` and live Vite proxy receptionist `GET /api/invoices` 200 response.
- Step 6.5a completed: implemented `DoctorProfilePage` (`/doctor/profile`, doctor home with `GET /api/doctors/me` profile + `weeklySchedule` and today's appointments summary) and `DoctorAppointmentsPage` (`/doctor/appointments` with status tabs, date filter, paginated own appointments, backend-rule Complete/Cancel actions with `ConfirmDialog`, "Write record" shortcut to `/doctor/records/new?appointmentId=...`, and `AppointmentDetailModal`); wired doctor routes and sidebar links; verified `npm run build` and live Vite proxy `GET /api/doctors/me` and `GET /api/appointments` 200 responses.
- Step 6.5b completed (6.5 complete): implemented `DoctorRecordsPage` (`/doctor/records` with patient & date-range filters and `GET /api/records/:id` detail modal), `DoctorNewRecordPage` (`/doctor/records/new?appointmentId=` pre-filled from `GET /api/appointments/:id` with 409 duplicate-record link to edit), `DoctorEditRecordPage` (`/doctor/records/:id/edit` with `PUT /api/records/:id` replace/push prescriptions & lab orders modes), shared `MedicalRecordForm` (vitals, medicine catalog picker via `GET /api/medicines`, dynamic prescriptions & lab orders), `PatientHistoryModal` (chronological `GET /api/records/patient/:patientId/history` timeline), and `DoctorMedicinesPage` (`/medicines` reusing `ReceptionistMedicinesPage` / `MedicinesCatalog` without 403 alert tabs); wired doctor routes in `src/App.jsx`; verified `npm run build` and live Vite proxy seeded doctor `GET /api/records` 200 response.
- Step 6.6a completed: implemented `PatientHomePage` (`/patient/home` with status counts, next upcoming confirmed/requested appointment, detail modal, and quick links), `PatientAppointmentsPage` (`/patient/appointments` with status tabs, paginated table, `StatusBadge`, `AppointmentDetailModal`, and `ConfirmDialog` cancellation via `PATCH /api/appointments/:id/cancel`), and `PatientBookPage` (`/patient/book` with department -> doctor -> non-past date -> free slot chips -> reason -> `POST /api/appointments`, 409 conflict refresh, and pending-confirmation notice); updated `src/utils/roles.js`, `src/layouts/AppLayout.jsx`, and `src/App.jsx`; verified `npm run build` and live Vite proxy seeded patient `GET /api/appointments` and `GET /api/doctors` 200 responses.
- Step 6.6b completed (6.6 & Phase 6 complete): implemented `PatientInvoicesPage` (`/patient/invoices` with status filter, paginated own invoices, `StatusBadge`, `total`/`amountPaid`/`balance`, `GET /api/invoices/:id` detail modal with itemized medicines/consultation lines, totals, and "Please pay at the reception desk." note) and `PatientRecordsPage` (`/patient/records` newest-first own records via `GET /api/records`, `GET /api/records/:id` detail modal reusing `RecordClinicalDetails`, and chronological timeline reusing `PatientHistoryModal` via `GET /api/records/patient/:patientId/history` using `/api/auth/me` patient ID); wired patient routes and removed remaining `PlaceholderPage` usages in `src/App.jsx`; verified `npm run build` and live Vite proxy seeded patient `GET /api/invoices` and `GET /api/records` 200 responses.
- Step D.1 completed: verified root `.gitignore` (ignoring `node_modules/`, `.env`, `.env.*`, `!.env.example`, `dist/`, `.vercel/`, `*.log`, `.DS_Store`), scanned tracked files for secrets, initialized git (`main`), and pushed project to GitHub (`https://github.com/ZainMal3125/HMS-Mongo`). 
- Step D.2 completed: prepared backend and frontend for separate Vercel deployments (`backend/api/index.js` serverless handler, global cached Mongoose connection in `backend/config/db.js` with `bufferCommands: false` and `serverSelectionTimeoutMS: 5000`, `backend/vercel.json` rewrite & `maxDuration: 30`, `FRONTEND_URL` + `http://localhost:5173` CORS in `backend/app.js`, `VITE_API_URL || '/api'` in `frontend/src/api/client.js`, `frontend/vercel.json` SPA rewrite, and `.env.example` updates); verified `node -c`, `npm run build`, and local `GET /api/health` 200.
- Step D.3 completed: verified live Vercel backend (`https://hms-backend-jade-nu.vercel.app`) against MongoDB Atlas (`GET /api/health` 200 connected, `POST /api/auth/login` 200, and authenticated `GET /api/departments` 200 returning 9 departments).
- Step D.4 completed: created and deployed `hms-frontend` on Vercel (`https://hms-frontend-ashen-ten.vercel.app`) linked to `ZainMal3125/HMS-Mongo` (`main`, `frontend/`, Vite) with `VITE_API_URL=https://hms-backend-jade-nu.vercel.app/api`, updated backend `FRONTEND_URL` and redeployed `hms-backend`, and verified live `GET /`, `GET /admin/dashboard` SPA rewrite, `OPTIONS` CORS preflight, and `POST /api/auth/login` 200 responses.
- Step D.5 completed: verified production Vercel env vars (`FRONTEND_URL`, `VITE_API_URL`), live frontend HTML & SPA routing, built JS bundle backend URL, CORS preflight `Access-Control-Allow-Origin`, live logins across all 4 roles (`admin`, `receptionist`, `doctor`, `patient`) with 200 role-authorized GET checks and 403 RBAC check.
- Step 7.1 completed: created `docs/schema-design.md` with Mermaid `erDiagram` across all 8 collections and embedded sub-documents, per-collection field/index tables, ADB embed-vs-reference justifications (including price-snapshot and `$lookup`/relational trade-offs), `$jsonSchema` validation summary, and sanitized sample documents derived from real Mongoose models and `seedData.js`.
- Step 7.2 completed: re-ran `npm run db:indexes` and `listIndexes()` against live Atlas (`2,249` docs, `39` indexes across 8 collections), and created `docs/index-performance-report.md` covering all 39 indexes, before/after `explain("executionStats")` benchmarks (`5.71x`–`457.0x` docs-examined reductions), ESR/selectivity/covered-query/partial-unique/text-weight/TTL explanations, and dataset/Atlas-latency limitations.
- Step 7.3 completed: re-ran `npm run test:transaction` against live Atlas (`10 PASS, 0 FAIL`) and created `docs/aggregation-and-transactions.md` covering all 6 analytics pipelines (stage tables, trimmed pipelines, live Atlas samples, SQL equivalents, optimizations, `$lookup` vs. embedding trade-offs) and multi-document ACID dispensing transactions (ACID analysis, Mermaid sequence diagram, conditional `$inc` concurrency safety, replica-set & read/write concern defaults, live test results, and limitations).
- Step 7.4 completed: inspected live Atlas replica-set metadata (`db.hello()`, `buildInfo`, `serverStatus`, `replSetGetStatus`, `db.stats()`) and created `docs/distributed-systems-discussion.md` covering replica-set architecture/oplog/elections/failover/read-preferences/w:majority+journaling + Mermaid diagram, sharding & shard-key analysis (`appointments`, `invoices`, `medicalRecords`, `patients`, unique partial index & cross-shard transaction/`$lookup` impacts, why HMS is unsharded at 2,249 docs), CAP/PACELC partition & hospital consistency trade-offs, 9 production readiness bullets, and future work.
- Step 7.5 completed (Phase 7 complete): rewrote root `README.md` accurately from implemented backend/frontend/docs (live URLs, Mermaid architecture, role features, ADB concepts table, demo accounts, setup & verified npm scripts, API overview, folder tree, screenshots placeholders, `docs/` index, Vercel/Atlas deployment notes, limitations, license/author), created `docs/screenshots/.gitkeep`, deleted unused `frontend/src/pages/PlaceholderPage.jsx`, and verified `frontend` `npm run build` passes.
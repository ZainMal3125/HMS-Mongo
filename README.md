# Hospital Management System (HMS) — MongoDB Atlas

Advanced Database (ADB) semester project implementing a role-based Hospital Management System on **MongoDB Atlas** using **Node.js, Express, Mongoose, JWT, bcrypt**, and **React + Vite** (planned in Phase 6).

## Project Structure

```text
HMS/
├── backend/
│   ├── config/          # MongoDB Atlas connection configuration (db.js)
│   ├── controllers/     # Route handlers (authController.js)
│   ├── middleware/      # JWT auth, RBAC authorize, validation, global error handler
│   ├── models/          # Mongoose schemas, validation rules, and indexes
│   ├── routes/          # Express route definitions (authRoutes.js)
│   ├── seed/            # CLI seed scripts (seedAdmin.js)
│   ├── utils/           # Shared helpers (AppError.js)
│   ├── .env.example     # Environment variable template
│   ├── app.js           # Express app, middleware, /api/health, error pipeline
│   ├── package.json
│   └── server.js        # Server entrypoint
├── docs/                # Query explain() plans & schema documentation (later phases)
├── frontend/            # React + Vite client (Phase 6)
├── .gitignore
└── README.md
```

## Implemented Collections & NoSQL Design Choices

| Collection | Embedding vs Referencing | Key Indexes |
| --- | --- | --- |
| `users` | Dedicated auth collection; polymorphic `refId` + `refModel` (`Doctor` / `Patient`) | Unique `email`, `{ role, isActive }`, sparse `refId` |
| `departments` | Lookup collection referenced by `doctors` for `$lookup` analytics | Unique `name`, unique `code` |
| `doctors` | **References** `departmentId`; **embeds** bounded `weeklySchedule[]` | `{ departmentId, isAvailable }`, `{ specialization }` |
| `patients` | **Embeds** `allergies[]`, `emergencyContact`, `address` | Unique `mrn`, weighted **text index** (`firstName`, `lastName`, `mrn`, `phone`), `createdAt` |
| `appointments` | **References** `patientId` & `doctorId` | **Partial unique compound index** on `(doctorId, date, timeSlot)` for `requested`/`confirmed` statuses |
| `medicalRecords` | **References** patient/doctor/appointment; **embeds** `prescriptions[]`, `labOrders[]`, `vitals` | Unique `appointmentId`, `{ patientId, visitDate: -1 }`, `{ doctorId, visitDate: -1 }` |
| `invoices` | **References** patient/appointment; **embeds** `lineItems[]` with billing-time price snapshot | Unique `invoiceNumber`, unique `appointmentId`, `{ patientId, createdAt: -1 }` |
| `medicines` | Standalone inventory collection updated atomically in Atlas ACID transactions with `invoices` | Unique `name`, `{ stock, reorderLevel }`, `{ expiryDate }` |

## Roles & Permissions

- **admin**: Single seeded account (cannot self-register). Manages doctors/receptionists and views hospital-wide records and analytics.
- **receptionist**: Registers patients (creating their login), manages appointments, manages billing, views doctors.
- **doctor**: Views/manages only their own appointments and adds clinical records for their own patients.
- **patient**: Requests appointments and views only their own appointments, invoices, and medical records.

## Setup Instructions

### 1. Prerequisites
- Node.js 18+ (tested on Node 24)
- A MongoDB Atlas cluster (M0+ replica set for transactions)

### 2. Install Backend Dependencies
```powershell
cd D:\Coding\HMS\backend
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` inside `D:\Coding\HMS\backend` and fill in your MongoDB Atlas URI, JWT secret, and admin credentials:
```powershell
Copy-Item .env.example .env
```

Required variables in `backend/.env`:
- `PORT` (default `5000`)
- `MONGO_URI` (MongoDB Atlas SRV connection string)
- `JWT_SECRET` (long random secret string)
- `JWT_EXPIRES_IN` (e.g. `7d`)
- `ADMIN_EMAIL` (seeded admin email)
- `ADMIN_PASSWORD` (seeded admin password, min 8 characters)

### 4. Seed the Admin Account
```powershell
cd D:\Coding\HMS\backend
npm run seed:admin
```
This creates (or updates) the single `admin` user in MongoDB Atlas using `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env` hashed with bcrypt.

### 5. Run the Development Server
```powershell
cd D:\Coding\HMS\backend
npm run dev
```
For production mode:
```powershell
npm start
```

### 6. Verify Current Endpoints (Phase 1 & Early Phase 2)
- `GET /api/health` — Returns server status and MongoDB connection state.
- `POST /api/auth/login` — Authenticates with `{ "email", "password" }` and returns a JWT.
- `GET /api/auth/me` — Returns the authenticated user (and linked profile if doctor/patient) using `Authorization: Bearer <token>`.

# HMS UI Design Specification (Phase 6 Reference)

Concise, implementation-ready design specification derived from the UI samples in `ui design/` and mapped to the implemented HMS backend API (`backend/routes/*.js`) and roles (`admin`, `receptionist`, `doctor`, `patient`).

---

## 1. Sample Image Inventory & Screen/Role Mapping

Both files in `D:\Coding\HMS\ui design\` are byte-identical (SHA-256 `4C515844...`, 1504×1128 PNG) and present a single two-device concept showcase (**"Counterpane — Hospital Management System"**):

| File Name | View Inside Mockup | Screen Shown | Apparent Role(s) |
|---|---|---|---|
| `image.png` | **Left — Desktop Web App** | **Outpatient appointments** (4 KPI cards, department filter pills, multi-doctor 30-min schedule grid, right-hand Waiting room queue, `+ Book appointment` CTA) | Shown signed in as `Anita Rao · Administrator` (`admin`); functionally serves both **`receptionist`** (front-desk scheduling/check-in) and **`admin`** (hospital-wide oversight) |
| `image.png` | **Right — Mobile Companion** | **My outpatients** (`Dr. S. Mehra · Room 1 · Sat 21 Nov`, 3 KPI cards, highlighted active visit card with `Finish and call next` + `Open record`, `Waiting room` list, 5-tab bottom bar) | **`doctor`** (daily outpatient queue & active consultation workflow) |
| `image copy.png` | Exact duplicate of `image.png` | Same desktop + mobile showcase | Same as above |

**Sidebar links visible on desktop (for full-app context):**
- *Un-grouped:* `Dashboard`
- *Patient care:* `Patients`, `Appointments`, `Beds & admissions` *(note: inpatient beds are out of scope for current backend)*
- *Services:* `Pharmacy & stock`, `Laboratory` *(covered inside `medicalRecords.labOrders`)*, `Billing`
- *Admin:* `Doctors & staff`, `Duty roster` *(covered via `doctors.weeklySchedule`)*, `Reports` *(maps to `/api/analytics`)*, `Settings`

**Screens NOT covered by any sample image (must be designed using the tokens & layout rules below):**
- **Login** (`/login`)
- **Admin Dashboard & Analytics** (`/admin/dashboard`, `/admin/reports`) — charts & `$facet` KPIs
- **Admin Doctors, Receptionists & Departments CRUD** (`/admin/staff`, `/admin/departments`)
- **Patients Directory, Registration & Profile** (`/patients`, `/patients/:id`)
- **Medical Records / Prescriptions / Lab Orders Editor & History** (`/records`, `/appointments/:id/record`)
- **Billing / Invoices & Medicine Dispense Transaction** (`/billing`, `/invoices/:id`)
- **Pharmacy / Medicines Inventory & Low-Stock/Expiring Alerts** (`/pharmacy`)
- **Patient Portal** (`/patient/appointments`, `/patient/records`, `/patient/invoices`)

---

## 2. Design Tokens

**Theme:** **Light clinical theme** (warm-tinted pale mint-gray workspace canvas `#F1F6F5`, crisp `#FFFFFF` cards, anchored by a deep pine-teal sidebar `#083C38`).

### Color Palette (Hex)

| Token Role | Hex | Usage |
|---|---|---|
| **Primary** | `#086C60` | Primary buttons (`+ Book appointment`, `Finish and call next`), primary interactive emphasis |
| **Primary Hover** | `#06554B` | Hover/active state for primary buttons (derived darker shade) |
| **Sidebar Surface (Secondary Dark)** | `#083C38` | Left navigation rail, mobile top app bar |
| **Sidebar Active Fill (Accent Mint)** | `#8CE4D0` | Active nav item pill (`Appointments`, active mobile tab indicator); paired with `#083C38` text/icon |
| **Sidebar Muted / Subtle** | `#A7C7C0` | Inactive sidebar nav labels/icons on `#083C38` |
| **Page Background (Canvas)** | `#F1F6F5` | Main workspace background |
| **Surface (Card / Panel)** | `#FFFFFF` | KPI cards, schedule container, waiting room card, slot cards, mobile bottom bar |
| **Surface Muted / Input** | `#E9F0EE` | Top search bar fill, lunch break / inactive slot fill (`#EDF0EF`) |
| **Border / Divider** | `#DDE2E0` | 1px hairlines on cards, inputs, secondary buttons, table/grid cells |
| **Text Primary** | `#09211C` | Page headings, KPI values, patient names, active pill text |
| **Text Secondary** | `#415953` | Card labels, doctor names, body copy |
| **Text Muted** | `#676F6C` | Subtitles, timestamps, metadata (`12 waiting · longest 22 min`) |
| **Status: Done / Paid / In-Stock** | `#E0F8F0` bg / `#086858` text | `Done` appointment pill, paid invoice, healthy stock |
| **Status: With Doctor / Active** | `#FFFFFF` bg / `#086C60` border (1.5px) & `#E8F8F8` pill | Active consultation slot border & `With doctor` badge |
| **Status: Waiting / Pending / Low Stock** | `#F8F0D0` bg / `#938364`–`#8A5A10` text | `Waiting` badge, `longest 22 min` warning subtitle, `requested` / `partial` |
| **Status: Booked / Neutral / Confirmed** | `#E9F0EE` bg / `#415953` text | `Booked` pill, `confirmed` slot |
| **Status: Danger / No-Show / Alert** | `#A5291E` dot / `#FDECEC` bg / `#902010` text | Notification count badge (`5`), cancelled/overdue/expired alert |

### Typography, Radii, Shadows & Spacing

- **Font Family:** `'Plus Jakarta Sans', 'Inter', system-ui, -apple-system, sans-serif` (clean geometric humanist sans-serif matching the crisp numerals and headings; use `tabular-nums` for KPI figures, times, MRNs, and currency).
- **Type Scale:**
  - Page title (`Outpatient appointments`): `24px` (`1.5rem`), weight `700`, line-height `1.2`, tracking `-0.02em`
  - KPI figure (`98`, `12`, `4`, `70`): `28px` (`1.75rem`), weight `700`, `font-variant-numeric: tabular-nums`
  - Section heading (`Schedule`, `Waiting room`): `16px` (`1rem`), weight `600`
  - Card title / Patient name / Nav item: `14px` (`0.875rem`), weight `500`–`600`
  - Metadata / Slot reason / Table secondary: `12px` (`0.75rem`), weight `400`–`500`
  - Status badges & group headers: `11px` (`0.6875rem`), weight `600`
- **Border Radius:**
  - `6px` (`--radius-sm`): time-slot cards, small status tags
  - `10px` (`--radius-md`): KPI cards, schedule/waiting panels, form inputs
  - `14px` (`--radius-lg`): primary modal/drawer containers, active visit card
  - `9999px` (`--radius-pill`): buttons (`+ Book appointment`, `Call in`), filter pills, search bar, status badges, avatar circle
- **Shadows (flat-first, hairline-defined):**
  - Default cards/panels use `1px solid #DDE2E0` with **no** heavy drop shadow (`none` or `0 1px 2px rgba(9, 33, 28, 0.04)`).
  - Modals/popovers/dropdowns: `0 12px 32px rgba(9, 33, 28, 0.12)`.
- **Spacing Scale:** `4px` base unit (`4, 8, 12, 16, 20, 24, 32px`). Standard card padding `16px–20px`; page gutter `24px`; grid gap `16px`.

---

## 3. Layout & Component Conventions

- **Navigation Shell:**
  - **Desktop (`>= 1024px`):** Fixed left sidebar (`224px` wide, `#083C38`) with brand mark (`+` rounded square icon + Hospital/App title + subtitle), grouped nav links (`Patient care`, `Services`, `Admin`) filtered by the logged-in `user.role`, and sticky top bar (`60px` height, `#FFFFFF` bottom-bordered by `#DDE2E0`).
  - **Mobile (`< 768px`):** Deep-teal `#083C38` header bar + bottom 5-tab bar (`#FFFFFF` with `#8CE4D0` active icon pill) for Doctor/Patient quick access; sidebar collapses into a drawer on tablet.
- **Top Header Contents:**
  - Left: Pill-shaped global search bar (`#E9F0EE`, placeholder `"Search patient name, MRN, or phone"`, wired to `/api/patients?search=` or page filter).
  - Right: Notification/alert bell icon button (links to low-stock/pending alerts for admin/receptionist) + User chip (initials avatar circle `#E9F0EE` + full name + role label + Logout action).
- **Page Header Pattern:** Title + concise subtitle on the left; primary CTA (`+ Book appointment`, `+ Register patient`, etc.) + optional secondary `More` / filter action on the right.
- **Cards, Tables, Forms & Modals (consistent extensions of sample style):**
  - **KPI Cards:** 3–4 equal columns (`grid-template-columns: repeat(auto-fit, minmax(180px, 1fr))`), white surface, 1px `#DDE2E0` border, muted label (`12px`), bold tabular count (`28px`), concise sub-metric (`12px`, amber highlight if urgent).
  - **Filter Bar:** Horizontal row of pill chips (`#09211C` active fill with `#FFFFFF` text; `#FFFFFF` + `#DDE2E0` border when inactive).
  - **Tables (for Patients, Staff, Invoices, Medicines):** White container card (`10px` radius, `1px solid #DDE2E0`), `#F1F6F5` header row (`12px` uppercase/semibold `#415953`), `48px–52px` row height, subtle row dividers (`#EEF3F1`), right-aligned action buttons/pills, bottom pagination bar (`page` / `limit`).
  - **Forms & Modals:** Centered modal (`max-width: 560px`, `14px` radius) or slide-over drawer for Create/Edit (Book appointment, Register patient, Dispense medicine, Add medical record). Inputs: `40px` height, `#FFFFFF` bg, `1px solid #DDE2E0`, `8px` radius, `#086C60` focus ring.
- **Charts:** *None shown in the reference images.* For Admin Analytics (`/api/analytics/*`), use **Recharts** inside standard white KPI/panel cards (`1px solid #DDE2E0`, `10px` radius) using the brand palette (`#086C60` primary series, `#8CE4D0` secondary, `#415953` / `#D9822B` accents, dashed `#E9F0EE` gridlines, no heavy chart backgrounds).
- **Icons:** Clean 1.5px–1.75px stroke outline icons (`lucide-react`), `16px–18px` in nav/buttons, `20px` in headers.
- **Button Styles:**
  - *Primary:* `#086C60` fill, `#FFFFFF` text, pill (`9999px`) or `8px` radius in forms, `36px–40px` height, `600` weight.
  - *Secondary / Outline:* `#FFFFFF` fill, `1px solid #DDE2E0`, `#09211C` text, pill radius.
  - *Inline Queue Action (`Call in` / `View` / `Pay`):* `#086C60` solid for top/next item; `#FFFFFF` bordered or text-teal for subsequent rows.
  - *Danger:* `#A5291E` solid or `#FDECEC` soft button for cancel/deactivate confirmations.
- **Status Badges (`9999px` pill, `11px`–`12px`, `600` weight):**
  - Appointment (`requested` → amber `#F8F0D0`/`#8A5A10`; `confirmed` → neutral `#E9F0EE`/`#415953`; `in-progress` / `With doctor` → `#FFFFFF` + `#086C60` border; `completed` / `Done` → mint `#E0F8F0`/`#086858`; `cancelled` → soft red `#FDECEC`/`#902010`).
  - Invoice (`unpaid` → soft red/amber; `partial` → amber `#F8F0D0`; `paid` → mint `#E0F8F0`).
  - Medicine (`in-stock` → mint; `low-stock` → amber `#F8F0D0`; `expired` → soft red `#FDECEC`).

---

## 4. Screen-by-Screen Route & Role Mapping

All routes live inside the shared `AppShell` (except `/login`) and enforce role access via `ProtectedRoute` matching `backend/routes/*.js`.

| Route | Allowed Roles | Backend APIs Used | Design Reference / Screen Notes |
|---|---|---|---|
| `/login` | Public | `POST /api/auth/login` | **No image.** Split or centered card on `#083C38` / `#F1F6F5` brand backdrop with `+` logo, email/password inputs, and role redirect after login. |
| `/admin/dashboard` | `admin` | `GET /api/analytics/dashboard`, `/api/analytics/*` | **No image.** 4 KPI cards (`$facet` + aggregates), Recharts bar/area/donut panels (Revenue by Dept, Monthly Growth, Status Breakdown, Busiest Doctors, Top Diagnoses), `?from=&to=` date filter pills. |
| `/admin/staff` | `admin` | `GET/POST/PUT/DELETE /api/admin/doctors`, `/receptionists`, `/departments` | **No image.** Tabbed directory (`Doctors`, `Receptionists`, `Departments`), search + filter pills, modal forms including Doctor `weeklySchedule[]` editor. |
| `/appointments` | `admin`, `receptionist` | `GET /api/appointments`, `/available-slots`, `/doctors`, `/departments`; `PATCH /:id/confirm\|reschedule\|cancel` | **Matches `image.png` Desktop.** 4 KPI cards (`Today`, `Requested`, `Confirmed`, `Completed`), department filter pills, multi-doctor day schedule grid + right-hand pending/waiting queue (`Confirm`, `Reschedule`, `Cancel`), `+ Book appointment` modal (for walk-in/patient booking flow). |
| `/patients` & `/patients/:id` | `admin`, `receptionist`, `doctor` (single) | `GET/POST/PUT/DELETE /api/patients` (`?search=` text index) | **No image.** Searchable table with MRN, blood group, phone, allergies tags; `+ Register patient` modal (receptionist) displaying generated MRN & one-time temp password; detail view shows demographics + embedded allergies/emergencyContact + visit history. |
| `/billing` & `/billing/:id` | `admin`, `receptionist` | `GET/POST/PUT /api/invoices`, `PATCH /:id/pay`, `POST /:id/dispense`, `GET /api/medicines` | **No image.** Invoice list with status filter pills (`All`, `Unpaid`, `Partial`, `Paid`); invoice detail modal/page with `lineItems[]` table, `Record Payment` form, and **Dispense Medicine** modal (calls atomic `POST /api/invoices/:id/dispense` ACID transaction). |
| `/pharmacy` | `admin`, `receptionist`, `doctor` (read) | `GET /api/medicines`, `/low-stock`, `/expiring`; `POST/PUT/PATCH/DELETE` (`admin`) | **No image.** Inventory table with alert banner/tabs for `Low stock` and `Expiring soon`, restock (`+$inc`) modal & CRUD (`admin` only). |
| `/doctor/queue` | `doctor` | `GET /api/appointments` (own), `GET /api/doctors/me`, `PATCH /api/appointments/:id/complete\|cancel` | **Matches `image.png` Mobile (adapted for desktop+mobile).** 3 KPI cards (`Confirmed`, `Completed`, `Requested`), highlighted active/next patient card (`Complete visit` + `Write / Open record`), upcoming queue list, own `weeklySchedule` summary. |
| `/doctor/records` | `doctor`, `admin` (read) | `GET/POST/PUT /api/records`, `GET /api/records/patient/:patientId/history` | **No image.** Clinical record editor for completed/confirmed appointments: vitals grid, diagnosis, embedded `prescriptions[]` builder (selecting from `/api/medicines` or custom), `labOrders[]` list, and chronological patient history timeline. |
| `/patient/home` | `patient` | `GET /api/appointments` (own), `POST /api/appointments`, `/available-slots`, `/doctors`, `/departments` | **No image (uses `image.png` card & slot-pill style).** Patient KPI summary, "Request Appointment" flow (pick Department → Doctor → Date → clickable available time-slot pills from `/available-slots`), and upcoming/past appointments list with `Cancel` action. |
| `/patient/records` & `/patient/invoices` | `patient` | `GET /api/records` (own), `GET /api/invoices` (own) | **No image.** Read-only timeline of own diagnoses/vitals/prescriptions and own invoices (`lineItems[]`, `amountPaid`, status pills). |

---

## 5. Recommended Libraries & Ready-to-Paste CSS Variables

### Recommended Frontend Stack (`D:\Coding\HMS\frontend`)
- **`react-router-dom`** — Role-aware nested routes (`AppShell`, `ProtectedRoute`).
- **`axios`** — API client with base URL + JWT `Authorization: Bearer` interceptor and 401 auto-logout.
- **`recharts`** — Lightweight SVG charts for Admin Analytics (`/admin/dashboard`).
- **`lucide-react`** — Crisp 1.5px stroke icons matching the sidebar, topbar, and action pills.
- **Plain CSS + CSS Custom Properties** (`src/styles/tokens.css` + component CSS files) — Zero build-config bloat, exact hex fidelity, easy maintenance. *(Tailwind v4 is optional if preferred, but plain CSS variables below are ready out of the box.)*

### Ready-to-Paste `tokens.css`

```css
:root {
  /* Typography */
  --font-sans: 'Plus Jakarta Sans', 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;

  /* Core Brand & Surfaces (Light Clinical Theme) */
  --color-primary: #086C60;
  --color-primary-hover: #06554B;
  --color-primary-soft: #E0F8F0;

  --color-sidebar-bg: #083C38;
  --color-sidebar-active-bg: #8CE4D0;
  --color-sidebar-active-text: #083C38;
  --color-sidebar-text: #D7ECE7;
  --color-sidebar-muted: #8EB5AD;

  --color-bg-canvas: #F1F6F5;
  --color-bg-surface: #FFFFFF;
  --color-bg-muted: #E9F0EE;
  --color-bg-subtle: #EDF0EF;

  /* Borders */
  --color-border: #DDE2E0;
  --color-border-strong: #C5D0CD;

  /* Text */
  --color-text-primary: #09211C;
  --color-text-secondary: #415953;
  --color-text-muted: #676F6C;
  --color-text-inverse: #FFFFFF;

  /* Status Badges */
  --status-done-bg: #E0F8F0;
  --status-done-text: #086858;
  --status-waiting-bg: #F8F0D0;
  --status-waiting-text: #8A5A10;
  --status-booked-bg: #E9F0EE;
  --status-booked-text: #415953;
  --status-active-border: #086C60;
  --status-danger-bg: #FDECEC;
  --status-danger-text: #902010;
  --status-alert-dot: #A5291E;

  /* Radii */
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 14px;
  --radius-pill: 9999px;

  /* Shadows */
  --shadow-card: 0 1px 2px rgba(9, 33, 28, 0.04);
  --shadow-modal: 0 12px 32px rgba(9, 33, 28, 0.12);

  /* Spacing & Layout */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --sidebar-width: 224px;
  --topbar-height: 60px;
}
```

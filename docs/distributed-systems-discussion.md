# HMS Distributed Systems Discussion: Replica Sets, Sharding, CAP/PACELC & Production Readiness

> **Project:** Hospital Management System (HMS) — Advanced Database (ADB) Semester Project  
> **Scope:** Conceptual distributed-systems architecture analysis tied directly to the live HMS MongoDB Atlas deployment (`hms` database), Mongoose data layer (`backend/config/db.js`, `backend/models/`, `backend/services/dispenseService.js`), and Vercel serverless backend (`hms-backend`). *(No new distributed features were coded for this report section.)*

---

## Observed Atlas Cluster Baseline & Verification Scope

The facts below were inspected directly from the live `hms` database on MongoDB Atlas using `db.hello()`, `buildInfo`, `serverStatus`, `replSetGetStatus`, `db.stats()`, `collStats`, and parsed non-credential `MONGO_URI` parameters in `backend/.env` and `backend/config/db.js`.

| Property | Observed Value / State | Source / Notes |
| --- | --- | --- |
| **MongoDB Server Version** | `8.0.40-patch-1d3ae863dea` (64-bit, `enterprise` module, `maxWireVersion: 25`) | `buildInfo` / `serverStatus` |
| **Storage Engine** | `wiredTiger` (`supportsCommittedReads: true`, `supportsSnapshotReadConcern: true`, `persistent: true`) | `serverStatus.storageEngine` |
| **Replica Set Name** | `atlas-119hkt-shard-0` | `hello.setName` / `replSetGetStatus.set` |
| **Topology & Node Count** | **3-node electable PSS replica set** (1 Primary + 2 Secondaries, 0 Arbiters; `votingMembersCount: 3`, `majorityVoteCount: 2`, `writeMajorityCount: 2`) | `hello.hosts` / `replSetGetStatus` |
| **Cloud Provider & Region** | **AWS `AP_SOUTH_1`** across 3 Availability Zones: `shard-00-00` (`aps1-az1`, Secondary), `shard-00-02` (`aps1-az2`, Primary), `shard-00-01` (`aps1-az3`, Secondary) | `hello.tags` / topology server descriptions |
| **Election & Heartbeat Config** | `heartbeatIntervalMillis: 2000`, `electionTimeoutMillis: 5000`, current election term `352` (last primary election `2026-12-09T16:33:02Z`) | `replSetGetStatus` |
| **Connection & Write Params** | `mongodb+srv` protocol, `retryWrites=true`, `w=majority`; `maxPoolSize: 5` on Vercel (`20` locally), `bufferCommands: false`, `serverSelectionTimeoutMS: 5000`, `socketTimeoutMS: 30000` | `MONGO_URI` query params & `backend/config/db.js` |
| **Connection Ceiling** | `60` current + `440` available = `500` max connections reported on the primary node | `serverStatus.connections` |
| **Current Dataset Size** | `2,249` documents (`1,237,701` bytes / `~1.18 MiB` dataSize; `1,998,848` bytes / `~1.91 MiB` storageSize; `3,612,672` bytes / `~3.45 MiB` across `39` indexes) | `db.stats()` & `collStats` |
| **Sharding Status** | **Not sharded** (single 3-node replica set) | `hello` / Atlas topology |

### Facts That Could Not Be Determined from Database Inspection Alone

- **Exact Atlas cluster tier label (e.g., `M0` Free vs. `Flex` vs. `M10`), host RAM/vCPU count, and disk quota:** `admin.command({ hostInfo: 1 })` returned `(Unauthorized) not authorized on admin`, `serverStatus.mem.resident` / `virtual` / `mapped` report `0` on this managed environment, and Atlas Control Plane API credentials are not stored in the workspace. (The `500`-connection ceiling and restricted admin diagnostics are consistent with an Atlas shared/free tier such as `M0` or `Flex`, matching `README.md`'s *"M0+ replica set"* prerequisite, but the exact tier label cannot be verified from `mongod` alone.)
- **Explicit replica-set member priorities and oplog retention size:** `replSetGetConfig` on `admin` and `collStats("oplog.rs")` on `local` both returned `Unauthorized` for the application DB user, so exact `oplog.rs` max size (MB/hours) and per-member priority weights cannot be directly read from the driver.
- **Atlas cloud backup schedule, KMS key configuration, and exact UI IP Access List entries:** Not exposed via `mongod` data-plane commands (though our deployment explicitly configured `0.0.0.0/0` in Atlas Network Access to accommodate Vercel's dynamic serverless egress IPs).

---

## 1. Replica Set Architecture

### 1.1 Primary / Secondary Architecture in HMS

Our Atlas cluster (`atlas-119hkt-shard-0`) runs a **3-node Primary–Secondary–Secondary (PSS)** replica set distributed across three AWS Availability Zones in `AP_SOUTH_1`:

- **Primary (`ac-jlhmzl4-shard-00-02.qks66hj.mongodb.net:27017`, `aps1-az2`):** Receives **all write operations** (`insert`, `update`, `delete`, multi-document transactions) and, under the default `primary` read preference, all read operations from `hms-backend`.
- **Two Electable Secondaries (`shard-00-00` in `aps1-az1` and `shard-00-01` in `aps1-az3`):** Maintain full, asynchronously replicated copies of the `hms` database (`users`, `departments`, `doctors`, `patients`, `appointments`, `medicalRecords`, `invoices`, `medicines`) and can each vote and run in primary elections (`nodeType: ELECTABLE`, `majorityVoteCount: 2`).

```mermaid
flowchart LR
    subgraph App["Application Tier (Vercel Serverless / Node.js)"]
        API["hms-backend (Express + Mongoose)<br/>Global pool cache: maxPoolSize=5 (Vercel) / 20 (local)<br/>retryWrites=true, w=majority"]
    end

    subgraph RS["MongoDB Atlas Replica Set: atlas-119hkt-shard-0 (AWS AP_SOUTH_1)"]
        P["Primary Node<br/>shard-00-02 (aps1-az2)<br/>Writes + Transactions + Critical Reads<br/>WiredTiger Journal + local.oplog.rs"]
        S1["Secondary Node<br/>shard-00-00 (aps1-az1)<br/>Electable Voter (Replication Lag ~0-1s)"]
        S2["Secondary Node<br/>shard-00-01 (aps1-az3)<br/>Electable Voter (Replication Lag ~0-1s)"]
    end

    API -- "Writes, ACID Transactions,<br/>Billing/Booking/Auth Reads<br/>(readPreference: primary)" --> P
    API -. "Optional Analytics Reads<br/>/api/analytics/*<br/>(secondaryPreferred)" .-> S1
    P -- "Oplog Tailing (async)<br/>Majority Ack (2 of 3)" --> S1
    P -- "Oplog Tailing (async)<br/>Majority Ack (2 of 3)" --> S2
    S1 <-- "Heartbeats (2s)<br/>Raft Election (5s timeout)" --> S2
    P <-- "Heartbeats (2s)" --> S1
    P <-- "Heartbeats (2s)" --> S2
```

### 1.2 Oplog, Elections, and Automatic Failover

- **Operations Log (`local.oplog.rs`):** Every write committed on the Primary (e.g., creating an `Appointment`, updating `Medicine.stock`, saving an `Invoice`) is recorded in a capped, idempotent system collection (`local.oplog.rs`). Both secondaries continuously pull new oplog entries from the primary (`syncSourceHost: shard-00-02`) and apply them in order so their WiredTiger data files converge to the same state. Notice in our live `replSetGetStatus` snapshot that `shard-00-00` matched the primary's latest `optime` (`2026-12-13T20:49:40Z`), while `shard-00-01` trailed by ~1 second (`2026-12-13T20:49:39Z`), illustrating real-world asynchronous replication lag.
- **Raft-Based Elections & Automatic Failover:** All 3 members exchange heartbeats every `heartbeatIntervalMillis: 2000` (2 seconds). If `shard-00-02` (`aps1-az2`) crashes or becomes unreachable for `electionTimeoutMillis: 5000` (5 seconds), the surviving two secondaries (`shard-00-00` and `shard-00-01`) initiate an election using MongoDB's Raft-derived protocol. Because `majorityVoteCount` is `2` out of `3`, one of the two healthy secondaries wins a majority (2 votes) and steps up to become the new Primary—just as `replSetGetStatus` recorded on `2026-12-09` (`term: 352`, `priorPrimaryMemberId: 1`, `numCatchUpOps: 0`).
- **How HMS Survives Failover:** Because `MONGO_URI` uses `mongodb+srv://` with `retryWrites=true`, the MongoDB Node.js driver discovers all 3 replica-set hosts automatically. During the ~5–10 second election window, in-flight writes fail fast (`serverSelectionTimeoutMS: 5000` in `backend/config/db.js`) or are automatically retried once by the driver on the newly elected primary when `retryWrites=true` is enabled.

### 1.3 How the Replica Set Enables HMS Multi-Document ACID Transactions

MongoDB **forbids multi-document ACID transactions on standalone `mongod` instances**; they require a replica set (or sharded cluster) because:

1. **Oplog-Backed Atomic Commit Entries:** A multi-document transaction writes all its operations as a single logical `applyOps` oplog entry (or linked commit record) only when the transaction commits, guaranteeing all-or-nothing durability and rollback across nodes.
2. **Logical Sessions & Snapshot Isolation:** WiredTiger maintains snapshot timestamps (`supportsCommittedReads: true`, `supportsSnapshotReadConcern: true`) coordinated via replica-set cluster time (`$clusterTime`) so concurrent readers never see half-completed writes.

In HMS, **three workflows** rely on `mongoose.startSession()` + `session.withTransaction()`:
- **Pharmacy Dispensing (`backend/services/dispenseService.js`):** Atomically decrements `Medicine.stock` (guarded by `stock >= quantity`, `isActive: true`, `expiryDate > now`) across $K$ medicine documents and appends price-snapshot `lineItems[]` to `Invoice`.
- **Doctor Onboarding (`backend/controllers/adminController.js`):** Atomically creates a `User` login (`role: 'doctor'`) and linked `Doctor` profile.
- **Patient Registration (`backend/controllers/patientController.js`):** Atomically creates a `User` login (`role: 'patient'`) and linked `Patient` profile with a unique `mrn`.

### 1.4 Read Preference Options & Feature-by-Feature Choice for HMS

| Read Preference | Behavior | Suitable HMS Features? | Staleness / Consistency Trade-Off |
| --- | --- | --- | --- |
| **`primary`** *(current default)* | Reads only from the current Primary. | **Auth (`/api/auth/*`), Appointments (`/api/appointments`, `/available-slots`), Medical Records (`/api/records`), Billing (`/api/invoices`), Dispensing (`/dispense`), Inventory alerts (`/low-stock`)** | **Zero staleness** (sees latest committed writes immediately). Essential when checking slot availability, unpaid invoice balances, or live medicine stock. Trade-off: all read load hits the primary. |
| **`primaryPreferred`** | Reads from Primary if available; falls back to Secondaries only during failover. | **Department & Doctor directory reads (`/api/departments`, `/api/doctors`)** | During normal operation, reads are fresh from primary; during a 5–10s election, read-only directory browsing stays up instead of returning 503, at the minor risk of seeing a slightly stale doctor schedule (`weeklySchedule`). |
| **`secondaryPreferred`** | Routes reads to healthy Secondaries; falls back to Primary if none exist. | **Admin Analytics & Dashboard (`/api/analytics/revenue-by-department`, `busiest-doctors`, `top-diagnoses`, `monthly-patient-growth`, `dashboard` `$facet`)** | Offloads heavy `$lookup` / `$group` / `$facet` pipelines from the primary CPU/cache. **Staleness trade-off:** As seen in our live `replSetGetStatus` (`shard-00-01` lagging ~1s behind primary), an admin refreshing the dashboard immediately after an invoice payment or appointment completion may briefly see pre-replication numbers. |
| **`secondary`** | Reads *only* from Secondaries (errors if no secondary is healthy). | **Not recommended for HMS** | If both secondaries are down or lagging during maintenance, queries fail outright even though the primary is healthy. |
| **`nearest`** | Reads from whichever node has lowest network RTT (Primary or Secondary). | **Not needed for single-region HMS** | All 3 nodes are in `AWS AP_SOUTH_1` (sub-ms inter-AZ latency vs ~193 ms client RTT), so `nearest` saves negligible latency while introducing non-deterministic staleness for transactional workflows. |

*(Note: Currently `backend/config/db.js` does not override `readPreference`, so all HMS queries default to `primary`, guaranteeing strict read-your-own-writes consistency across all 4 roles.)*

### 1.5 Write Concern `w: "majority"` & Journaling for Medical and Billing Data

`MONGO_URI` configures `w=majority` (matching `writeMajorityCount: 2` in our 3-node replica set), and MongoDB 8.0 WiredTiger (`persistent: true`) commits majority writes to the **on-disk write-ahead journal** (`j: true` by default for `w: "majority"` via `writeConcernMajorityJournalDefault: true`).

- **Why `w: 1` (primary-only acknowledgment) is unsafe for a hospital:** With `w: 1`, the primary acknowledges a write as soon as it enters its own memory/journal, *before* secondaries replicate it. If `shard-00-02` crashes 50 ms after confirming a patient payment (`Invoice.status = 'paid'`), dispensing medicine (`Medicine.stock` decremented), or saving a prescription (`MedicalRecord`), one of the secondaries (`shard-00-00` or `shard-00-01`) is elected Primary *without* that write. When the old primary rejoins, MongoDB **rolls back** the un-replicated write—causing phantom unpaid bills, lost diagnoses, or unrecorded stock deductions.
- **Why `w: "majority"` + journaling protects HMS:** Every committed write is persisted in the WiredTiger journal on **at least 2 of 3 nodes** before `hms-backend` returns HTTP `200`/`201`. Even if the primary suffers total hardware loss immediately after responding to the receptionist or doctor, the surviving majority guarantees zero data loss (RPO = 0 for acknowledged writes) and zero rollback.

---

## 2. Sharding Analysis

### 2.1 Current Status & When Sharding Would Be Needed

**Explicit architectural decision:** We **did NOT shard** this HMS deployment. Live `db.stats()` shows **`2,249` documents total (`~1.18 MiB` logical data, `~1.91 MiB` storage, `~3.45 MiB` indexes)** across all 8 collections. The entire working set and all 39 indexes fit effortlessly inside the WiredTiger cache of a single 3-node replica set. Sharding at this scale would introduce `mongos` router hops, two-phase commit (2PC) overhead on `dispenseService.js`, cross-shard `$lookup` latency on analytics, and extra infrastructure cost with zero throughput benefit.

**Triggers that would require sharding in production:**
1. **Multi-hospital / regional SaaS growth:** Onboarding dozens of hospitals or millions of patients where `appointments`, `medicalRecords`, and `invoices` exceed hundreds of GBs (outgrowing vertical RAM scaling so hot indexes no longer fit in WiredTiger cache, causing disk page faults).
2. **Sustained write throughput saturation:** Concurrent write IOPS (e.g., 10,000+ bookings/payments/EHR updates per second) saturating a single Primary's CPU and WiredTiger eviction threads.
3. **Data residency / geo-partitioning:** Legal requirements to pin patient EHRs to regional shards (zone sharding by hospital/region).

### 2.2 Shard Key Evaluation Criteria & Hot-Spot Risks

Choosing a MongoDB shard key balances three properties:
- **Cardinality:** Number of distinct shard-key values (low cardinality like `appointments.status` with 4 values or `doctors.departmentId` with 9 values caps chunk splitting and causes **jumbo chunks**).
- **Frequency (Value Distribution):** Even if cardinality is moderate, heavy skew (e.g., one high-volume clinic or a default `"Unknown"` value) overloads a single shard.
- **Monotonicity (Hot-Spot Problem):** Keys that increase strictly over time—such as `_id` (`ObjectId` starts with a 4-byte Unix timestamp), `createdAt`, `visitDate`, or sequential `invoiceNumber` (`INV-2026-00001`, `00002`, ...) and `mrn` (`MRN-2026-0001`, `0002`, ...)—route **100% of new inserts to the single max-range chunk on one shard**, creating a write hot spot and leaving other shards idle for writes.
- **Ranged vs. Hashed vs. Compound:**
  - *Hashed (`{ key: "hashed" }`)* hashes the value with MD5 to spread even monotonic keys uniformly across all shards, enabling fast targeted point lookups (`eq` / `in`) at the cost of scatter-gather on range queries (`$gte`/`$lte`) and incompatibility with `unique` enforcement on non-hashed prefixes.
  - *Ranged (`{ key: 1 }`)* preserves range locality for time/prefix scans but risks monotonic write hotspots unless prefixed by a high-cardinality non-monotonic key.
  - *Compound (`{ highCardKey: 1, rangeKey: 1 }`)* gives the best of both worlds: the leading key distributes writes across shards while the trailing range key sorts and targets per-entity timelines.

### 2.3 Per-Collection Shard Key Analysis

#### 1. `appointments` (Current: `600` docs; projected high-growth operational collection)
- **Candidates evaluated:**
  - `_id` (ranged) or `date` / `createdAt`: Monotonic write hotspot (all today's/future bookings hit one shard); breaks doctor/patient query locality.
  - `status`: Only 4 values (`requested`, `confirmed`, `completed`, `cancelled`)—terrible cardinality (`~76%` are `completed`), creates un-splittable jumbo chunks.
  - `{ patientId: 1, date: -1 }` or `{ patientId: "hashed" }`: High cardinality and distributes writes evenly, **but** MongoDB requires every `unique` index on a sharded collection to include the shard key as a prefix—so sharding by `patientId` would **make our partial unique double-booking index `unique_active_doctor_slot_idx` (`{ doctorId: 1, date: 1, timeSlot: 1 }`) impossible to enforce globally across shards**.
- **Recommended Shard Key:** **Compound ranged `{ doctorId: 1, date: 1 }`** *(at multi-hospital scale with hundreds/thousands of doctors; or `{ hospitalId: 1, doctorId: 1, date: 1 }` in a multi-tenant deployment)*.
  - **Reasoning:** High cardinality across `(doctor, day)` pairs, eliminates single-chunk monotonic hotspots because concurrent bookings span different doctors, **targets** doctor schedules (`GET /api/appointments` for doctors, `GET /api/appointments/available-slots`), and **serves as a strict prefix of `{ doctorId: 1, date: 1, timeSlot: 1 }`** so `unique_active_doctor_slot_idx` remains enforceable by MongoDB across shards.
  - **Trade-off:** Patient appointment lists (`{ patientId: 1, date: -1 }`) and clinic-wide daily views (`{ date: 1, status: 1 }`) become scatter-gather across shards. (Note: at our small `21`-doctor single-hospital count, cardinality on `doctorId` alone is still modest, so sharding only makes sense once doctor/tenant count grows.)

#### 2. `invoices` (Current: `457` docs; write-heavy billing + dispensing collection)
- **Candidates evaluated:**
  - `invoiceNumber` (`INV-YYYY-NNNNN`) or `createdAt` or `_id`: Strictly monotonic—every newly generated invoice lands on the highest-range chunk on one shard.
  - `status`: Only 3 values (`unpaid`, `partial`, `paid`)—severely skewed (`~70` unpaid vs `~387` paid/partial).
  - `{ appointmentId: "hashed" }`: High cardinality, uniform writes, **but** `GET /api/invoices` for patients and receptionists filters primarily by `patientId` (`{ patientId: 1, status: 1, createdAt: -1 }`), forcing scatter-gather on every patient billing view.
- **Recommended Shard Key:** **Compound `{ patientId: 1, createdAt: 1 }`** *(or `{ patientId: "hashed" }` if pure write-distribution simplicity is preferred over date-range chunk locality)*.
  - **Reasoning:** `patientId` has high cardinality (one per patient) and low per-patient frequency (most patients have a handful of visits), distributing billing writes across shards without a global `createdAt` hotspot while keeping all invoices for a single patient co-located on one shard and **targeting** `GET /api/invoices` (`patient` role and `patientId` filters) to a single shard.
  - **Trade-off on unique indexes:** MongoDB cannot enforce unique constraints on `invoiceNumber` or `appointmentId` globally across shards if the shard key is `patientId`. In a sharded deployment, `invoiceNumber` uniqueness would rely on shard-prefixed IDs or an atomic sequence generator collection, and `appointmentId` 1:1 enforcement would be checked at the application/transaction layer (or via a lookup guard collection).

#### 3. `medicalRecords` (Current: `457` docs; largest average document size `~1.02 KB`, growing lifelong EHR)
- **Candidates evaluated:**
  - `visitDate` / `createdAt`: Monotonic write hotspot.
  - `diagnosis` / `diagnosisCode`: Skewed frequency (common diagnoses like `"Essential Hypertension"` with `41` hits create hot chunks) and misses `patientId` / `doctorId` access patterns.
  - `{ doctorId: 1, visitDate: 1 }`: Doctors write records, but a patient's longitudinal EHR timeline (`GET /api/records/patient/:patientId/history`) spans *all* doctors that patient ever visited; sharding by `doctorId` forces every EHR timeline read to scatter-gather across all shards.
- **Recommended Shard Key:** **Compound `{ patientId: 1, visitDate: 1 }`** *(with `patientId` hashed or natural `ObjectId` prefix)*.
  - **Reasoning:** Co-locates a patient's entire chronological medical history on a single shard, making `GET /api/records/patient/:patientId/history` and patient `GET /api/records` **targeted** single-shard queries using `{ patientId: 1, visitDate: -1 }`. Writes distribute across active patients instead of piling onto one `visitDate` chunk.
  - **Trade-off:** Doctor-authored record lists (`{ doctorId: 1, visitDate: -1 }`) and `GET /api/analytics/top-diagnoses` become scatter-gather, and `appointmentId` uniqueness (`1:1` record per appointment) can no longer be enforced via a global unique index unless `appointmentId` prefixes the shard key.

#### 4. `patients` (Current: `300` docs; core identity directory)
- **Candidates evaluated:**
  - `createdAt` / `_id` (ranged) or `mrn` (`MRN-YYYY-XXXX` ranged): Monotonically increasing during registrations -> write hotspot on the tail chunk.
  - `gender` / `bloodGroup`: Very low cardinality (3 genders, 9 blood groups) -> unusable.
- **Recommended Shard Key:** **Hashed `{ _id: "hashed" }`** *(or `{ mrn: "hashed" }` if MRN lookups dominate over `_id` joins)*.
  - **Reasoning:** `patients` is accessed heavily via `_id` point lookups (`Patient.findById` from `req.user.refId` and `.populate('patientId')` from `appointments`, `medicalRecords`, and `invoices`). Hashing `_id` guarantees completely uniform insert/chunk distribution across all shards and **targets** every `_id`-based lookup and `Patient` profile update to 1 shard.
  - **Trade-off:** `patient_search_text_idx` (`$text` search by `firstName`, `lastName`, `mrn`, `phone`) and `GET /api/analytics/monthly-patient-growth` (`createdAt`) become scatter-gather across all shards—which is normal in MongoDB because `$text` search always broadcasts to every shard unless the query explicitly includes the shard key.

### 2.4 Impact on HMS Queries, Unique Indexes, Transactions, and `$lookup`

| HMS Operation / Query | Recommended Shard Keys Active | Routing Behavior | Impact Summary |
| --- | --- | --- | --- |
| `POST /api/appointments` & `available-slots` (`doctorId`, `date`) | `appointments: { doctorId: 1, date: 1 }` | **Targeted (1 shard)** | Slot checks & partial-unique duplicate prevention stay on 1 shard. |
| `GET /api/appointments` (`patient` role by `patientId`) | `appointments: { doctorId: 1, date: 1 }` | **Scatter-Gather** | `mongos` fans out to all shards and merges sorted `{ date: -1 }` results. |
| `GET /api/records/patient/:patientId/history` | `medicalRecords: { patientId: 1, visitDate: 1 }` | **Targeted (1 shard)** | Entire patient EHR timeline served from one shard. |
| `GET /api/invoices` (`patientId`, `status`) | `invoices: { patientId: 1, createdAt: 1 }` | **Targeted (1 shard)** | Patient invoice list and status counts hit one shard. |
| `GET /api/patients?search=...` (`$text`) | `patients: { _id: "hashed" }` | **Scatter-Gather** | `mongos` broadcasts `$text` query to all shards and merges by `textScore`. |
| `GET /api/analytics/revenue-by-department` | `invoices` -> `appointments` -> `doctors` -> `departments` | **Scatter-Gather + Cross-Shard `$lookup`** | `status` + `createdAt` match broadcasts across shards; 3-hop `$lookup` issues cross-shard RPCs through `mongos` unless `doctors`/`departments` live unsharded on the primary shard. |
| `GET /api/analytics/busiest-doctors` & `dashboard` `$facet` | `appointments` + `$lookup` | **Scatter-Gather** | Each shard runs partial `$group` and `mongos` merges counts before `$lookup`. |

**Critical Sharding Constraints on HMS:**
1. **Unique Partial Index (`unique_active_doctor_slot_idx`):** MongoDB enforces uniqueness *per shard* unless the shard key is a prefix of the unique index. Keeping `{ doctorId: 1, date: 1 }` as the `appointments` shard key preserves global double-booking prevention on `{ doctorId: 1, date: 1, timeSlot: 1 }`. Conversely, `invoices.appointmentId`, `invoices.invoiceNumber`, `medicalRecords.appointmentId`, and `patients.mrn` / `patients.userId` cannot simultaneously be unique indexes on collections sharded by a different key.
2. **Cross-Shard Multi-Document Transactions:** In `dispenseService.js`, `Medicine` documents and `Invoice` documents may reside on different shards (`medicines` is tiny—80 docs—and would typically stay unsharded on the primary shard, while `invoices` is sharded by `patientId`). A transaction touching two shards uses **Two-Phase Commit (2PC)** across shard primaries via `mongos`, adding extra prepare/commit network RTTs, holding WiredTiger snapshot locks longer, and increasing risk of hitting Vercel's 30s function timeout (`backend/vercel.json`) or `TransientTransactionError` retries under contention.

---

## 3. CAP Theorem & PACELC Analysis

### 3.1 Where MongoDB Sits in CAP and PACELC

- **CAP Theorem (Partition Tolerance + Consistency vs. Availability):**
  In any distributed database facing a network partition (**P**), a system must choose between **Consistency (C)** (linearizable/non-divergent state; rejecting writes on the minority side) and **Availability (A)** (accepting writes on both sides and risking divergence). **MongoDB is a CP system by default**: it enforces a single writable Primary per replica set, requires a voting majority to elect or sustain a primary, and with `w: "majority"` (our `MONGO_URI` setting) ensures acknowledged writes survive failover without split-brain divergence.
- **PACELC Theorem (`If Partition: A vs C; Else: Latency vs Consistency`):**
  - **P → C (Partition → Consistency):** Under a network partition, MongoDB sacrifices availability on the minority partition so no split-brain primary can accept conflicting writes.
  - **E → C (Else → Consistency, by default in HMS):** During normal unpartitioned operation, HMS reads from the **Primary** (`readPreference: primary`) and writes with **`w: "majority"`**, trading extra inter-AZ replication latency (`aps1-az2` ↔ `aps1-az1`/`az3`) for strong read-your-own-writes consistency rather than low-latency stale reads from secondaries. (MongoDB is *tunable* toward **PA/EL** if an app sets `w: 1` and `readPreference: secondaryPreferred` / `readConcern: local`, but HMS intentionally avoids that on clinical and billing paths.)

### 3.2 What Happens During a Network Partition in HMS

Consider a partition isolating our current Primary **`shard-00-02` (`aps1-az2`)** from **`shard-00-00` (`aps1-az1`)** and **`shard-00-01` (`aps1-az3`)**:

1. **Minority Side (`shard-00-02`, 1 of 3 votes):** Within `electionTimeoutMillis` (`5000 ms`), `shard-00-02` realizes it can no longer reach a majority of voting members (`2` of `3`). It **automatically steps down to `SECONDARY`** (read-only). Any HMS write routed to it—or any `w: "majority"` write already in flight—cannot gather `writeMajorityCount: 2` acknowledgments and **fails/rejects** (`serverSelectionTimeoutMS: 5000` in `backend/config/db.js`). Thus, writes are **unavailable on the minority side**, preventing split-brain.
2. **Majority Side (`shard-00-00` + `shard-00-01`, 2 of 3 votes):** Because 2 votes satisfy `majorityVoteCount: 2`, one of the healthy secondaries wins the election in a higher term (`> 352`) and becomes the new Primary. Once Vercel's `hms-backend` (running `mongodb+srv`) discovers the new primary via topology monitoring, HMS resumes normal reads and writes—**only ~5–10 seconds of write unavailability** during the failover window, with zero conflicting writes.

### 3.3 Consistency vs. Availability Choices for a Hospital (Concrete HMS Scenarios)

| HMS Workflow | Choice | Concrete Failure Mode if Availability (AP / Eventual Consistency) Were Chosen |
| --- | --- | --- |
| **Appointment Booking (`appointments`)** | **Consistency (CP)** | If a partitioned minority node accepted `POST /api/appointments` while the majority node also accepted a booking for `doctorId: Dr. Ayesha, 2026-04-08, 10:30`, **two patients would receive confirmed bookings for the same doctor and time slot**, breaking our `unique_active_doctor_slot_idx` invariant and causing clinical chaos at reception. Returning a temporary `503` during a 5s failover is strictly safer. |
| **Pharmacy Dispensing & Billing (`medicines` + `invoices`)** | **Consistency (CP)** | Suppose `MedCore Amlodipine 5mg` has `stock = 2`. Under split-brain or stale secondary reads (`w: 1` + `secondary` read), two receptionists could both pass `stock >= 2` and dispense `2` units each (**overselling physical inventory to `-2`**), or a `paid` invoice status could be rolled back after a crash, leaving a patient with a printed receipt while the DB still shows `unpaid`. Our `session.withTransaction` + conditional `$inc` + `w: "majority"` guarantees strict CP correctness. |
| **Patient Medical Records & Allergies (`medicalRecords`, `patients`)** | **Consistency (CP)** | If a doctor records a new `Penicillin` allergy or updates a `diagnosis` / `prescriptions[]` list and a pharmacist/nurse reads a stale secondary or loses the write to rollback, life-safety clinical decisions could rely on outdated allergy/medication data. |
| **Admin Analytics Dashboards (`/api/analytics/*`)** | **Could relax to EL (`secondaryPreferred`)** | For hospital revenue charts or busiest-doctor counts, 1-second replication lag does not harm patient safety or financial state; routing analytics to secondaries is the one area in HMS where trading slight staleness for primary CPU relief is reasonable. |

---

## 4. Other Production Considerations

- **Automated Backups & Point-in-Time Recovery (PITR):** Enable MongoDB Atlas Cloud Backups with continuous oplog snapshots (available on M10+ dedicated tiers) so HMS can restore to any exact second before accidental bulk deletion, ransomware, or faulty migration scripts, rather than relying only on `seedData.js` or manual `mongodump`.
- **Encryption at Rest and in Transit:** Enforce TLS 1.2+ in transit (`mongodb+srv://` enforces TLS by default, paired with HTTPS on `hms-frontend` / `hms-backend`) and enable WiredTiger encryption at rest backed by a customer-managed key (AWS KMS CMK in `AP_SOUTH_1`) so raw EBS volumes and backup snapshots cannot expose Protected Health Information (PHI).
- **Least-Privilege Role-Based DB Users (Not One Shared App User):** Replace the single Atlas database user with scoped roles: a read/write user limited exclusively to the `hms` database for runtime API routes, a read-only user on secondaries for BI/analytics exports, and a separate administrative/migration user used only out-of-band for `npm run db:validators` and `npm run db:indexes`.
- **HIPAA-Style Audit Logging:** Current logging relies on Express `morgan` HTTP logs (`backend/app.js`) and `createdBy`/`cancelledBy` fields on invoices/appointments. Production healthcare compliance requires MongoDB Atlas Database Auditing (recording who queried/exported `patients` and `medicalRecords`, including failed auth attempts) plus an immutable append-only application `auditLogs` collection capturing `userId`, `role`, `patientId`, `action`, and timestamp for every PHI read/mutation.
- **Atlas Network Access (Private Endpoints / VPC Peering vs. `0.0.0.0/0`):** Because Vercel serverless functions use dynamic outbound IPs, our prototype opened `0.0.0.0/0` in Atlas IP Access List (relying on SCRAM auth + TLS). A production hospital deployment should eliminate public internet exposure entirely using **AWS PrivateLink (Atlas Private Endpoint)** or **VPC Peering** in `AP_SOUTH_1` paired with static egress IPs / enterprise Vercel Secure Compute.
- **Connection Pooling with Serverless Functions:** `backend/config/db.js` already caches `global.__mongooseCache` across warm Vercel invocations and caps `maxPoolSize: 5` on `VERCEL` (vs. `20` locally) with `bufferCommands: false`. However, under a sudden traffic spike, 100+ concurrent Vercel lambda instances × 5 connections each would exceed our current node's **`500`-connection ceiling** (`serverStatus.connections: 60 current + 440 available`); production would need tuned `maxIdleTimeMS`, Atlas tier scaling, or an Atlas connection proxy / long-lived container service for peak concurrency.
- **Data Archival & TTL Strategy for Old Records:** As documented in `docs/index-performance-report.md`, **no TTL index** was placed on `appointments`, `medicalRecords`, `invoices`, or `patients` because automatic deletion destroys legal/clinical history and breaks `ObjectId` references. In production, use **Atlas Online Archive** to tier cold appointments and paid invoices older than 2–5 years to compressed AWS S3 storage (queryable via Atlas Data Federation), while reserving MongoDB TTL indexes strictly for ephemeral data (password-reset OTPs, temporary session tokens, or rate-limit buckets).
- **Observability, Slow-Query Profiling & Alerting:** Configure Atlas alerts for primary elections, replication lag `> 5s`, connection utilization `> 80%` of `500`, WiredTiger cache pressure, and enable the database profiler (`slowms: 100`) to catch unindexed queries before collection growth turns a sub-millisecond `COLLSCAN` into a production outage.
- **Zero-Downtime Schema & Index Rollouts:** Our native `$jsonSchema` rules (`validationLevel: 'strict'`, `validationAction: 'error'` in `backend/config/schemaValidators.js`) stop malformed writes at the DB boundary. In production, schema changes must follow backward-compatible expand-and-contract steps (`validationLevel: 'moderate'` during backfill, then `'strict'`) and rolling index builds so `hms-backend` never suffers lock stalls.

---

## 5. Future Work

1. **Route `/api/analytics/*` to Secondaries:** Create a dedicated read-only Mongoose connection or pass `.read('secondaryPreferred')` on the 6 admin analytics aggregations in `backend/controllers/analyticsController.js` to isolate dashboard `$facet` / `$lookup` load from clinical OLTP writes.
2. **Real-Time Clinical & Pharmacy Updates via Change Streams:** Leverage our Atlas replica set's oplog (`watch()`) to push live appointment check-in updates to doctors/receptionists and instant low-stock alerts when `Medicine.stock` drops below `reorderLevel`.
3. **Immutable `auditLogs` Collection:** Record every PHI view (`GET /api/records`, `GET /api/patients/:id`) and role/billing mutation with actor ID, IP, and timestamp for healthcare auditability.
4. **Private Networking & Least-Privilege DB Credentials:** Replace `0.0.0.0/0` Atlas allowlisting with Vercel Secure Compute + AWS PrivateLink in `AP_SOUTH_1`, and split runtime vs. migration DB credentials.
5. **Cold-Tier Archival & Scale Load Testing:** Configure Atlas Online Archive for aging `appointments` / `invoices` and benchmark the proposed shard keys (`appointments: { doctorId: 1, date: 1 }`, `invoices: { patientId: 1, createdAt: 1 }`, `medicalRecords: { patientId: 1, visitDate: 1 }`) on a synthetic 500k–1M document dataset.

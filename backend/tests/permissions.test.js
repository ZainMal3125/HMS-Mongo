const http = require('http');
const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../.env') });
process.env.NODE_ENV = 'test';

const connectDB = require('../config/db');
const app = require('../app');
const { User, Doctor, Patient, Appointment } = require('../models');

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Password123!';
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

let server;
let baseUrl = '';
const createdAppointmentIds = [];
const results = [];

const recordCheck = (name, passed, detail = '') => {
  results.push({ name, passed, detail });
  const tag = passed ? 'PASS' : 'FAIL';
  const suffix = detail ? ` (${detail})` : '';
  console.log(`[${tag}] ${results.length}. ${name}${suffix}`);
};

const apiRequest = async (method, routePath, { token, body } = {}) => {
  const headers = { Accept: 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${baseUrl}${routePath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }

  return { status: res.status, body: json };
};

const loginAs = async (email, password) => {
  const res = await apiRequest('POST', '/api/auth/login', {
    body: { email, password },
  });
  if (res.status !== 200 || !res.body?.token) {
    throw new Error(
      `Login failed for ${email}: status=${res.status}, message=${res.body?.message || 'unknown'}`
    );
  }
  return res.body.token;
};

const findNextDateForDay = (dayName, daysOffset = 45) => {
  const targetDayIdx = DAY_NAMES.indexOf(dayName);
  const now = new Date();
  const base = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysOffset)
  );
  const diff = (targetDayIdx - base.getUTCDay() + 7) % 7;
  base.setUTCDate(base.getUTCDate() + diff);
  return base.toISOString().slice(0, 10);
};

const loadDemoActors = async () => {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set in backend/.env');
  }

  const adminUser = await User.findOne({ email: adminEmail, role: 'admin', isActive: true }).lean();
  const receptionistUser =
    (await User.findOne({ role: 'receptionist', isActive: true, email: /@hms\.demo$/ }).lean()) ||
    (await User.findOne({ role: 'receptionist', isActive: true }).lean());

  const activeDoctorUsers = await User.find({
    role: 'doctor',
    isActive: true,
    email: /@hms\.demo$/,
  }).lean();
  const doctorProfiles = await Doctor.find({
    userId: { $in: activeDoctorUsers.map((u) => u._id) },
    $or: [{ isActive: true }, { isActive: { $exists: false } }],
    isAvailable: true,
    'weeklySchedule.0': { $exists: true },
  })
    .limit(2)
    .lean();

  const activePatientUsers = await User.find({
    role: 'patient',
    isActive: true,
    email: /@hms\.demo$/,
  })
    .limit(20)
    .lean();
  const patientIdsWithAppts = await Appointment.distinct('patientId');
  const candidatePatients = await Patient.find({
    userId: { $in: activePatientUsers.map((u) => u._id) },
  }).lean();
  const patient1Profile =
    candidatePatients.find((p) =>
      patientIdsWithAppts.some((id) => id.toString() === p._id.toString())
    ) || candidatePatients[0];
  const patient2Profile = candidatePatients.find(
    (p) => p._id.toString() !== patient1Profile?._id.toString()
  );
  const patientProfiles = [patient1Profile, patient2Profile].filter(Boolean);

  if (!adminUser || !receptionistUser || doctorProfiles.length < 2 || patientProfiles.length < 2) {
    throw new Error('Missing seeded demo accounts. Run `npm run seed:admin` and `npm run seed:data` first.');
  }

  const userById = new Map(
    [...activeDoctorUsers, ...activePatientUsers].map((u) => [u._id.toString(), u])
  );

  const doctor1 = {
    profile: doctorProfiles[0],
    user: userById.get(doctorProfiles[0].userId.toString()),
  };
  const doctor2 = {
    profile: doctorProfiles[1],
    user: userById.get(doctorProfiles[1].userId.toString()),
  };
  const patient1 = {
    profile: patientProfiles[0],
    user: userById.get(patientProfiles[0].userId.toString()),
  };
  const patient2 = {
    profile: patientProfiles[1],
    user: userById.get(patientProfiles[1].userId.toString()),
  };

  return {
    admin: { user: adminUser, password: adminPassword },
    receptionist: { user: receptionistUser, password: DEMO_PASSWORD },
    doctor1,
    doctor2,
    patient1,
    patient2,
  };
};

const run = async () => {
  await connectDB();

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;

  const actors = await loadDemoActors();

  const [adminToken, receptionistToken, doctor1Token, doctor2Token, patient1Token, patient2Token] =
    await Promise.all([
      loginAs(actors.admin.user.email, actors.admin.password),
      loginAs(actors.receptionist.user.email, actors.receptionist.password),
      loginAs(actors.doctor1.user.email, DEMO_PASSWORD),
      loginAs(actors.doctor2.user.email, DEMO_PASSWORD),
      loginAs(actors.patient1.user.email, DEMO_PASSWORD),
      loginAs(actors.patient2.user.email, DEMO_PASSWORD),
    ]);

  // 1-4: Unauthenticated requests -> 401
  const noAuthMe = await apiRequest('GET', '/api/auth/me');
  recordCheck('No token on GET /api/auth/me -> 401', noAuthMe.status === 401, `got ${noAuthMe.status}`);

  const noAuthAdmin = await apiRequest('GET', '/api/admin/doctors');
  recordCheck('No token on GET /api/admin/doctors -> 401', noAuthAdmin.status === 401, `got ${noAuthAdmin.status}`);

  const noAuthPatients = await apiRequest('GET', '/api/patients');
  recordCheck('No token on GET /api/patients -> 401', noAuthPatients.status === 401, `got ${noAuthPatients.status}`);

  const noAuthAppts = await apiRequest('GET', '/api/appointments');
  recordCheck('No token on GET /api/appointments -> 401', noAuthAppts.status === 401, `got ${noAuthAppts.status}`);

  // 5-13: Role-based access control (403 on wrong role, 200 on allowed role)
  const patOnAdminDocs = await apiRequest('GET', '/api/admin/doctors', { token: patient1Token });
  recordCheck('Patient on GET /api/admin/doctors -> 403', patOnAdminDocs.status === 403, `got ${patOnAdminDocs.status}`);

  const recOnAdminDocs = await apiRequest('GET', '/api/admin/doctors', { token: receptionistToken });
  recordCheck('Receptionist on GET /api/admin/doctors -> 403', recOnAdminDocs.status === 403, `got ${recOnAdminDocs.status}`);

  const recOnAdminDepts = await apiRequest('POST', '/api/admin/departments', {
    token: receptionistToken,
    body: { name: 'Forbidden Dept', code: 'FORB' },
  });
  recordCheck('Receptionist on POST /api/admin/departments -> 403', recOnAdminDepts.status === 403, `got ${recOnAdminDepts.status}`);

  const docOnCreatePatient = await apiRequest('POST', '/api/patients', {
    token: doctor1Token,
    body: { email: 'blocked@test.local', firstName: 'A', lastName: 'B' },
  });
  recordCheck('Doctor on POST /api/patients -> 403', docOnCreatePatient.status === 403, `got ${docOnCreatePatient.status}`);

  const patOnCreatePatient = await apiRequest('POST', '/api/patients', {
    token: patient1Token,
    body: { email: 'blocked2@test.local', firstName: 'A', lastName: 'B' },
  });
  recordCheck('Patient on POST /api/patients -> 403', patOnCreatePatient.status === 403, `got ${patOnCreatePatient.status}`);

  const docOnListPatients = await apiRequest('GET', '/api/patients', { token: doctor1Token });
  recordCheck('Doctor on GET /api/patients -> 403', docOnListPatients.status === 403, `got ${docOnListPatients.status}`);

  const recOnReadDoctors = await apiRequest('GET', '/api/doctors?limit=5', { token: receptionistToken });
  recordCheck('Receptionist on GET /api/doctors (read-only) -> 200', recOnReadDoctors.status === 200, `got ${recOnReadDoctors.status}`);

  const recOnRequestAppt = await apiRequest('POST', '/api/appointments', {
    token: receptionistToken,
    body: { doctorId: actors.doctor1.profile._id, date: '2030-01-01', timeSlot: '10:00', reason: 'Test' },
  });
  recordCheck('Receptionist on POST /api/appointments -> 403', recOnRequestAppt.status === 403, `got ${recOnRequestAppt.status}`);

  const adminOnPatients = await apiRequest('GET', '/api/patients?limit=5', { token: adminToken });
  recordCheck('Admin on GET /api/patients -> 200', adminOnPatients.status === 200, `got ${adminOnPatients.status}`);

  // 14-17: Patient ownership checks
  const p1Id = actors.patient1.profile._id.toString();
  const p2Id = actors.patient2.profile._id.toString();

  const p1OwnProfile = await apiRequest('GET', `/api/patients/${p1Id}`, { token: patient1Token });
  recordCheck('Patient GET own /api/patients/:id -> 200', p1OwnProfile.status === 200, `got ${p1OwnProfile.status}`);

  const p1OtherProfile = await apiRequest('GET', `/api/patients/${p2Id}`, { token: patient1Token });
  recordCheck('Patient GET another patient /api/patients/:id -> 403', p1OtherProfile.status === 403, `got ${p1OtherProfile.status}`);

  const p1ListAppts = await apiRequest('GET', '/api/appointments?limit=50', { token: patient1Token });
  const p1AllOwn =
    p1ListAppts.status === 200 &&
    Array.isArray(p1ListAppts.body?.data) &&
    p1ListAppts.body.data.length > 0 &&
    p1ListAppts.body.data.every((a) => a.patientId?._id === p1Id);
  recordCheck(
    'Patient GET /api/appointments returns only own appointments',
    p1AllOwn,
    `status=${p1ListAppts.status}, count=${p1ListAppts.body?.data?.length ?? 0}`
  );

  const otherPatientAppt = await Appointment.findOne({ patientId: { $ne: actors.patient1.profile._id } })
    .select('_id')
    .lean();
  if (otherPatientAppt) {
    const p1GetOtherAppt = await apiRequest('GET', `/api/appointments/${otherPatientAppt._id}`, {
      token: patient1Token,
    });
    recordCheck(
      'Patient GET another patient /api/appointments/:id -> 403',
      p1GetOtherAppt.status === 403,
      `got ${p1GetOtherAppt.status}`
    );
  } else {
    recordCheck('Patient GET another patient /api/appointments/:id -> 403', false, 'no other appointment found');
  }

  // 18-19: Doctor ownership checks
  const d1Id = actors.doctor1.profile._id.toString();
  const d1ListAppts = await apiRequest('GET', '/api/appointments?limit=50', { token: doctor1Token });
  const d1AllOwn =
    d1ListAppts.status === 200 &&
    Array.isArray(d1ListAppts.body?.data) &&
    d1ListAppts.body.data.every((a) => a.doctorId?._id === d1Id);
  recordCheck(
    'Doctor GET /api/appointments returns only own appointments',
    d1AllOwn,
    `status=${d1ListAppts.status}, count=${d1ListAppts.body?.data?.length ?? 0}`
  );

  const d1AssignedPatientIds = await Appointment.distinct('patientId', {
    doctorId: actors.doctor1.profile._id,
    status: { $ne: 'cancelled' },
  });
  const unassignedPatient = await Patient.findOne({ _id: { $nin: d1AssignedPatientIds } })
    .select('_id')
    .lean();
  if (unassignedPatient) {
    const d1GetUnassigned = await apiRequest('GET', `/api/patients/${unassignedPatient._id}`, {
      token: doctor1Token,
    });
    recordCheck(
      'Doctor GET unassigned patient /api/patients/:id -> 403',
      d1GetUnassigned.status === 403,
      `got ${d1GetUnassigned.status}`
    );
  } else {
    recordCheck('Doctor GET unassigned patient /api/patients/:id -> 403', false, 'no unassigned patient found');
  }

  // 20-28: Appointment booking, duplicate slot 409, lifecycle transitions, cross-doctor protection
  const firstShift = actors.doctor1.profile.weeklySchedule[0];
  let bookingDate = findNextDateForDay(firstShift.day, 45);
  let chosenSlot = null;

  for (let week = 0; week < 4 && !chosenSlot; week += 1) {
    bookingDate = findNextDateForDay(firstShift.day, 45 + week * 7);
    const slotsRes = await apiRequest(
      'GET',
      `/api/appointments/available-slots?doctorId=${d1Id}&date=${bookingDate}`,
      { token: patient1Token }
    );
    if (slotsRes.status === 200 && slotsRes.body?.data?.availableSlots?.length > 0) {
      chosenSlot = slotsRes.body.data.availableSlots[0];
    }
  }

  if (!chosenSlot) {
    throw new Error('Could not find an available test slot for doctor1.');
  }

  const createApptRes = await apiRequest('POST', '/api/appointments', {
    token: patient1Token,
    body: {
      doctorId: d1Id,
      date: bookingDate,
      timeSlot: chosenSlot,
      reason: 'Permission test consultation',
    },
  });
  const createdApptId = createApptRes.body?.data?._id;
  if (createdApptId) createdAppointmentIds.push(createdApptId);
  recordCheck(
    'Patient requests appointment -> 201 (requested)',
    createApptRes.status === 201 && createApptRes.body?.data?.status === 'requested',
    `got ${createApptRes.status}, status=${createApptRes.body?.data?.status}`
  );

  const dupSlotRes = await apiRequest('POST', '/api/appointments', {
    token: patient2Token,
    body: {
      doctorId: d1Id,
      date: bookingDate,
      timeSlot: chosenSlot,
      reason: 'Duplicate slot attempt',
    },
  });
  if (dupSlotRes.body?.data?._id) createdAppointmentIds.push(dupSlotRes.body.data._id);
  recordCheck(
    'Duplicate slot booking -> 409 conflict',
    dupSlotRes.status === 409,
    `got ${dupSlotRes.status}`
  );

  const completeBeforeConfirm = await apiRequest(
    'PATCH',
    `/api/appointments/${createdApptId}/complete`,
    { token: doctor1Token, body: { notes: 'Should fail' } }
  );
  recordCheck(
    'Doctor completes requested (unconfirmed) appointment -> 409',
    completeBeforeConfirm.status === 409 || completeBeforeConfirm.status === 400,
    `got ${completeBeforeConfirm.status}`
  );

  const docConfirmRes = await apiRequest('PATCH', `/api/appointments/${createdApptId}/confirm`, {
    token: doctor1Token,
  });
  recordCheck(
    'Doctor cannot confirm appointment -> 403',
    docConfirmRes.status === 403,
    `got ${docConfirmRes.status}`
  );

  const recConfirmRes = await apiRequest('PATCH', `/api/appointments/${createdApptId}/confirm`, {
    token: receptionistToken,
    body: { notes: 'Confirmed by receptionist' },
  });
  recordCheck(
    'Receptionist confirms appointment -> 200 (confirmed)',
    recConfirmRes.status === 200 && recConfirmRes.body?.data?.status === 'confirmed',
    `got ${recConfirmRes.status}, status=${recConfirmRes.body?.data?.status}`
  );

  const otherDocCompleteRes = await apiRequest(
    'PATCH',
    `/api/appointments/${createdApptId}/complete`,
    { token: doctor2Token, body: { notes: 'Wrong doctor' } }
  );
  recordCheck(
    'Another doctor cannot complete appointment -> 403',
    otherDocCompleteRes.status === 403,
    `got ${otherDocCompleteRes.status}`
  );

  const d1CompleteRes = await apiRequest('PATCH', `/api/appointments/${createdApptId}/complete`, {
    token: doctor1Token,
    body: { notes: 'Consultation completed' },
  });
  recordCheck(
    'Assigned doctor completes confirmed appointment -> 200 (completed)',
    d1CompleteRes.status === 200 && d1CompleteRes.body?.data?.status === 'completed',
    `got ${d1CompleteRes.status}, status=${d1CompleteRes.body?.data?.status}`
  );

  const reconfirmCompleted = await apiRequest(
    'PATCH',
    `/api/appointments/${createdApptId}/confirm`,
    { token: receptionistToken }
  );
  recordCheck(
    'Illegal transition completed -> confirmed -> 409',
    reconfirmCompleted.status === 409 || reconfirmCompleted.status === 400,
    `got ${reconfirmCompleted.status}`
  );

  const cancelCompleted = await apiRequest('PATCH', `/api/appointments/${createdApptId}/cancel`, {
    token: patient1Token,
    body: { cancelReason: 'Too late' },
  });
  recordCheck(
    'Illegal transition completed -> cancelled -> 409',
    cancelCompleted.status === 409 || cancelCompleted.status === 400,
    `got ${cancelCompleted.status}`
  );
};

const cleanup = async () => {
  if (createdAppointmentIds.length > 0 && mongoose.connection.readyState === 1) {
    const del = await Appointment.deleteMany({ _id: { $in: createdAppointmentIds } });
    console.log(`[Cleanup] Deleted ${del.deletedCount} test appointment(s).`);
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
};

run()
  .catch((err) => {
    console.error('[Test Error]', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
    const passed = results.filter((r) => r.passed).length;
    const failed = results.filter((r) => !r.passed).length;
    console.log(`\nSummary: ${passed} PASS, ${failed} FAIL (${results.length} total)`);
    if (failed > 0) {
      process.exitCode = 1;
    }
  });

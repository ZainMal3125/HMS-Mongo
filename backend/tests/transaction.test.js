const http = require('http');
const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../.env') });
process.env.NODE_ENV = 'test';

const connectDB = require('../config/db');
const app = require('../app');
const {
  User,
  Doctor,
  Patient,
  Appointment,
  Invoice,
  Medicine,
} = require('../models');

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Password123!';

let server;
let baseUrl = '';
const createdMedicineIds = [];
const createdAppointmentIds = [];
const createdInvoiceIds = [];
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

const createTempAppointmentAndInvoice = async ({
  patientId,
  doctorId,
  createdBy,
  tag,
  slot,
  initialPrice = 100,
  status = 'unpaid',
}) => {
  const appt = await Appointment.create({
    patientId,
    doctorId,
    date: new Date('2099-01-15T00:00:00.000Z'),
    timeSlot: slot,
    reason: `Temp transaction test ${tag}`,
    status: 'completed',
  });
  createdAppointmentIds.push(appt._id);

  const invoiceNumber = `INV-TX-${tag}`.toUpperCase().slice(0, 30);
  const isPaid = status === 'paid';
  const invoice = await Invoice.create({
    invoiceNumber,
    patientId,
    appointmentId: appt._id,
    lineItems: [
      {
        itemType: 'consultation',
        referenceId: doctorId,
        description: `Consultation (${tag})`,
        quantity: 1,
        unitPrice: initialPrice,
        subtotal: initialPrice,
      },
    ],
    total: initialPrice,
    amountPaid: isPaid ? initialPrice : 0,
    status,
    paymentMethod: isPaid ? 'cash' : null,
    paidAt: isPaid ? new Date() : null,
    createdBy,
  });
  createdInvoiceIds.push(invoice._id);

  return invoice;
};

const run = async () => {
  await connectDB();

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;

  const receptionistUser =
    (await User.findOne({ role: 'receptionist', isActive: true, email: /@hms\.demo$/ }).lean()) ||
    (await User.findOne({ role: 'receptionist', isActive: true }).lean());
  const doctorUser =
    (await User.findOne({ role: 'doctor', isActive: true, email: /@hms\.demo$/ }).lean()) ||
    (await User.findOne({ role: 'doctor', isActive: true }).lean());
  const patientProfile = await Patient.findOne().select('_id').lean();
  const doctorProfile = await Doctor.findOne().select('_id').lean();

  if (!receptionistUser || !doctorUser || !patientProfile || !doctorProfile) {
    throw new Error(
      'Missing seeded demo records (receptionist/doctor/patient). Run `npm run seed:admin` and `npm run seed:data` first.'
    );
  }

  const [receptionistToken, doctorToken] = await Promise.all([
    loginAs(receptionistUser.email, DEMO_PASSWORD),
    loginAs(doctorUser.email, DEMO_PASSWORD),
  ]);

  const runSuffix = Date.now().toString(36).toUpperCase();
  const futureExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  const pastExpiry = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);

  // Create isolated temporary medicines for this test run
  const [med1, med2, medLow, medRace, medExpired] = await Medicine.create([
    {
      name: `TX-Amox-${runSuffix}`,
      genericName: 'Amoxicillin',
      category: 'Antibiotic',
      unit: 'capsule',
      stock: 20,
      price: 12.5,
      expiryDate: futureExpiry,
      reorderLevel: 5,
      isActive: true,
    },
    {
      name: `TX-Para-${runSuffix}`,
      genericName: 'Paracetamol',
      category: 'Analgesic',
      unit: 'tablet',
      stock: 15,
      price: 7.25,
      expiryDate: futureExpiry,
      reorderLevel: 5,
      isActive: true,
    },
    {
      name: `TX-LowStock-${runSuffix}`,
      genericName: 'Azithromycin',
      category: 'Antibiotic',
      unit: 'tablet',
      stock: 2,
      price: 18.0,
      expiryDate: futureExpiry,
      reorderLevel: 5,
      isActive: true,
    },
    {
      name: `TX-Race-${runSuffix}`,
      genericName: 'Cetirizine',
      category: 'Antihistamine',
      unit: 'tablet',
      stock: 3,
      price: 25.0,
      expiryDate: futureExpiry,
      reorderLevel: 2,
      isActive: true,
    },
    {
      name: `TX-Expired-${runSuffix}`,
      genericName: 'ExpiredMed',
      category: 'Test',
      unit: 'tablet',
      stock: 10,
      price: 9.0,
      expiryDate: pastExpiry,
      reorderLevel: 2,
      isActive: true,
    },
  ]);

  createdMedicineIds.push(med1._id, med2._id, medLow._id, medRace._id, medExpired._id);

  // Create isolated temporary invoices
  const inv1 = await createTempAppointmentAndInvoice({
    patientId: patientProfile._id,
    doctorId: doctorProfile._id,
    createdBy: receptionistUser._id,
    tag: `${runSuffix}-1`,
    slot: '09:00',
    initialPrice: 100,
    status: 'unpaid',
  });
  const inv2 = await createTempAppointmentAndInvoice({
    patientId: patientProfile._id,
    doctorId: doctorProfile._id,
    createdBy: receptionistUser._id,
    tag: `${runSuffix}-2`,
    slot: '09:15',
    initialPrice: 50,
    status: 'unpaid',
  });
  const invRaceA = await createTempAppointmentAndInvoice({
    patientId: patientProfile._id,
    doctorId: doctorProfile._id,
    createdBy: receptionistUser._id,
    tag: `${runSuffix}-3A`,
    slot: '09:30',
    initialPrice: 40,
    status: 'unpaid',
  });
  const invRaceB = await createTempAppointmentAndInvoice({
    patientId: patientProfile._id,
    doctorId: doctorProfile._id,
    createdBy: receptionistUser._id,
    tag: `${runSuffix}-3B`,
    slot: '09:45',
    initialPrice: 40,
    status: 'unpaid',
  });
  const invPaid = await createTempAppointmentAndInvoice({
    patientId: patientProfile._id,
    doctorId: doctorProfile._id,
    createdBy: receptionistUser._id,
    tag: `${runSuffix}-4`,
    slot: '10:00',
    initialPrice: 60,
    status: 'paid',
  });

  // ---------------------------------------------------------------------------
  // RBAC check: non-receptionist (doctor) cannot dispense -> 403
  // ---------------------------------------------------------------------------
  const rbacRes = await apiRequest('POST', `/api/invoices/${inv1._id}/dispense`, {
    token: doctorToken,
    body: { items: [{ medicineId: med1._id, quantity: 1 }] },
  });
  recordCheck(
    'RBAC: Doctor on POST /api/invoices/:id/dispense -> 403',
    rbacRes.status === 403,
    `got ${rbacRes.status}`
  );

  // ---------------------------------------------------------------------------
  // TEST 1: Successful dispense of 2 medicines changes stock and invoice together
  // ---------------------------------------------------------------------------
  const dispense1Res = await apiRequest('POST', `/api/invoices/${inv1._id}/dispense`, {
    token: receptionistToken,
    body: {
      items: [
        { medicineId: med1._id, quantity: 3 },
        { medicineId: med2._id, quantity: 4 },
      ],
    },
  });

  const [med1After1, med2After1, inv1After1] = await Promise.all([
    Medicine.findById(med1._id).lean(),
    Medicine.findById(med2._id).lean(),
    Invoice.findById(inv1._id).lean(),
  ]);

  const expectedTotal1 = 100 + 3 * 12.5 + 4 * 7.25; // 100 + 37.5 + 29 = 166.5
  const med1Line = inv1After1.lineItems.find(
    (li) => li.referenceId?.toString() === med1._id.toString()
  );
  const med2Line = inv1After1.lineItems.find(
    (li) => li.referenceId?.toString() === med2._id.toString()
  );

  recordCheck(
    'Test 1a: Dispense 2 medicines returns 200 and updates stock atomically (med1: 20->17, med2: 15->11)',
    dispense1Res.status === 200 && med1After1.stock === 17 && med2After1.stock === 11,
    `status=${dispense1Res.status}, med1Stock=${med1After1.stock}, med2Stock=${med2After1.stock}`
  );

  recordCheck(
    'Test 1b: Invoice receives price-snapshot lineItems and recomputed total (166.5)',
    inv1After1.lineItems.length === 3 &&
      inv1After1.total === expectedTotal1 &&
      med1Line?.itemType === 'medicine' &&
      med1Line?.description === med1.name &&
      med1Line?.unitPrice === 12.5 &&
      med1Line?.subtotal === 37.5 &&
      med2Line?.description === med2.name &&
      med2Line?.unitPrice === 7.25 &&
      med2Line?.subtotal === 29,
    `items=${inv1After1.lineItems.length}, total=${inv1After1.total}`
  );

  // Price snapshot verification: mutating catalog price does not alter historical invoice
  await Medicine.updateOne({ _id: med1._id }, { $set: { price: 99.99 } });
  const inv1AfterPriceBump = await Invoice.findById(inv1._id).lean();
  const med1LineAfterBump = inv1AfterPriceBump.lineItems.find(
    (li) => li.referenceId?.toString() === med1._id.toString()
  );
  recordCheck(
    'Test 1c: Catalog price update does not alter snapshotted invoice unitPrice (12.5)',
    med1LineAfterBump?.unitPrice === 12.5 && inv1AfterPriceBump.total === expectedTotal1,
    `unitPrice=${med1LineAfterBump?.unitPrice}, total=${inv1AfterPriceBump.total}`
  );

  // ---------------------------------------------------------------------------
  // TEST 2: 2nd item insufficient stock aborts WHOLE transaction (rollback proof)
  // ---------------------------------------------------------------------------
  const rollbackRes = await apiRequest('POST', `/api/invoices/${inv2._id}/dispense`, {
    token: receptionistToken,
    body: {
      items: [
        { medicineId: med1._id, quantity: 5 },
        { medicineId: medLow._id, quantity: 5 }, // only 2 in stock -> must fail & rollback med1
      ],
    },
  });

  const [med1After2, medLowAfter2, inv2After2] = await Promise.all([
    Medicine.findById(med1._id).lean(),
    Medicine.findById(medLow._id).lean(),
    Invoice.findById(inv2._id).lean(),
  ]);

  recordCheck(
    'Test 2a: Insufficient stock on 2nd item returns 409 naming the failing medicine',
    rollbackRes.status === 409 &&
      typeof rollbackRes.body?.message === 'string' &&
      rollbackRes.body.message.includes(medLow.name),
    `status=${rollbackRes.status}, msg="${rollbackRes.body?.message}"`
  );

  recordCheck(
    'Test 2b: Rollback leaves 1st medicine stock (17), 2nd medicine stock (2), and invoice (50) UNCHANGED',
    med1After2.stock === 17 &&
      medLowAfter2.stock === 2 &&
      inv2After2.lineItems.length === 1 &&
      inv2After2.total === 50,
    `med1Stock=${med1After2.stock}, medLowStock=${medLowAfter2.stock}, inv2Items=${inv2After2.lineItems.length}, inv2Total=${inv2After2.total}`
  );

  // ---------------------------------------------------------------------------
  // TEST 3: Two concurrent dispenses for last remaining units never oversell
  // ---------------------------------------------------------------------------
  const [raceResA, raceResB] = await Promise.all([
    apiRequest('POST', `/api/invoices/${invRaceA._id}/dispense`, {
      token: receptionistToken,
      body: { items: [{ medicineId: medRace._id, quantity: 2 }] },
    }),
    apiRequest('POST', `/api/invoices/${invRaceB._id}/dispense`, {
      token: receptionistToken,
      body: { items: [{ medicineId: medRace._id, quantity: 2 }] },
    }),
  ]);

  const [medRaceAfter, invRaceAAfter, invRaceBAfter] = await Promise.all([
    Medicine.findById(medRace._id).lean(),
    Invoice.findById(invRaceA._id).lean(),
    Invoice.findById(invRaceB._id).lean(),
  ]);

  const statuses = [raceResA.status, raceResB.status].sort((a, b) => a - b);
  const winningRes = raceResA.status === 200 ? raceResA : raceResB;
  const losingRes = raceResA.status === 409 ? raceResA : raceResB;
  const totals = [invRaceAAfter.total, invRaceBAfter.total].sort((a, b) => a - b);

  recordCheck(
    'Test 3a: Concurrent dispenses yield exactly one 200 and one 409 naming the medicine',
    statuses[0] === 200 &&
      statuses[1] === 409 &&
      winningRes.status === 200 &&
      typeof losingRes.body?.message === 'string' &&
      losingRes.body.message.includes(medRace.name),
    `statuses=[${raceResA.status}, ${raceResB.status}], 409msg="${losingRes.body?.message}"`
  );

  recordCheck(
    'Test 3b: Stock never oversells (3 -> 1) and only the winning invoice is updated (totals: 40 & 90)',
    medRaceAfter.stock === 1 && totals[0] === 40 && totals[1] === 90,
    `medRaceStock=${medRaceAfter.stock}, invoiceTotals=[${invRaceAAfter.total}, ${invRaceBAfter.total}]`
  );

  // ---------------------------------------------------------------------------
  // Additional guard checks: expired medicine + paid invoice rollback
  // ---------------------------------------------------------------------------
  const expiredRes = await apiRequest('POST', `/api/invoices/${inv2._id}/dispense`, {
    token: receptionistToken,
    body: {
      items: [
        { medicineId: med1._id, quantity: 1 },
        { medicineId: medExpired._id, quantity: 1 },
      ],
    },
  });
  const med1AfterExp = await Medicine.findById(med1._id).lean();
  recordCheck(
    'Guard: Expired medicine returns 409 naming medicine and rolls back earlier stock decrement',
    expiredRes.status === 409 &&
      expiredRes.body?.message?.includes(medExpired.name) &&
      med1AfterExp.stock === 17,
    `status=${expiredRes.status}, med1Stock=${med1AfterExp.stock}`
  );

  const paidInvRes = await apiRequest('POST', `/api/invoices/${invPaid._id}/dispense`, {
    token: receptionistToken,
    body: { items: [{ medicineId: med1._id, quantity: 1 }] },
  });
  const med1AfterPaid = await Medicine.findById(med1._id).lean();
  recordCheck(
    'Guard: Paid invoice returns 409 and leaves medicine stock unchanged',
    paidInvRes.status === 409 && med1AfterPaid.stock === 17,
    `status=${paidInvRes.status}, med1Stock=${med1AfterPaid.stock}`
  );
};

const cleanup = async () => {
  if (mongoose.connection.readyState === 1) {
    if (createdInvoiceIds.length > 0) {
      const delInv = await Invoice.deleteMany({ _id: { $in: createdInvoiceIds } });
      console.log(`[Cleanup] Deleted ${delInv.deletedCount} temporary invoice(s).`);
    }
    if (createdAppointmentIds.length > 0) {
      const delAppt = await Appointment.deleteMany({ _id: { $in: createdAppointmentIds } });
      console.log(`[Cleanup] Deleted ${delAppt.deletedCount} temporary appointment(s).`);
    }
    if (createdMedicineIds.length > 0) {
      const delMed = await Medicine.deleteMany({ _id: { $in: createdMedicineIds } });
      console.log(`[Cleanup] Deleted ${delMed.deletedCount} temporary medicine(s).`);
    }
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

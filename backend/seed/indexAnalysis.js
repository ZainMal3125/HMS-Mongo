const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const connectDB = require('../config/db');
const models = require('../models');

/**
 * Recursively traverses MongoDB `executionStages` to identify the access scan
 * stage (IXSCAN vs COLLSCAN) and the index name used, if any.
 */
const findScanStage = (node) => {
  if (!node || typeof node !== 'object') return null;

  if (node.stage === 'IXSCAN') {
    return { stage: 'IXSCAN', indexName: node.indexName || null };
  }
  if (node.stage === 'COLLSCAN') {
    return { stage: 'COLLSCAN', indexName: null };
  }

  const children = [
    node.inputStage,
    ...(Array.isArray(node.inputStages) ? node.inputStages : []),
  ].filter(Boolean);

  for (const child of children) {
    const found = findScanStage(child);
    if (found) return found;
  }

  return null;
};

const extractMetrics = (explainResult) => {
  const stats = explainResult.executionStats || {};
  const scan = findScanStage(stats.executionStages) || {
    stage: explainResult.queryPlanner?.winningPlan?.stage || 'UNKNOWN',
    indexName: null,
  };

  return {
    stage: scan.stage,
    indexName: scan.indexName,
    totalKeysExamined: stats.totalKeysExamined ?? 0,
    totalDocsExamined: stats.totalDocsExamined ?? 0,
    nReturned: stats.nReturned ?? 0,
    executionTimeMillis: stats.executionTimeMillis ?? 0,
  };
};

/**
 * Runs before/after `explain('executionStats')` benchmarks across the 4 core
 * HMS query patterns on MongoDB Atlas and ensures all schema indexes exist.
 *
 * Uses `.hint({ $natural: 1 })` for unindexed baselines where supported, and
 * unindexed `$regex` for patient name search (since `$text` requires a text index
 * and errors if run without one or with `$natural` hint). No indexes are left
 * dropped after execution.
 */
const runIndexAnalysis = async () => {
  await connectDB();
  const db = mongoose.connection.db;

  console.log('\n--- Ensuring All Mongoose Model Indexes Exist ---');
  for (const [modelName, Model] of Object.entries(models)) {
    await Model.createIndexes();
    const idxs = await Model.collection.indexes();
    console.log(`[Indexes] ${modelName} (${Model.collection.collectionName}): ${idxs.length} indexes verified`);
  }

  const results = [];

  // -------------------------------------------------------------------------
  // a) Appointments by doctorId + date range
  // -------------------------------------------------------------------------
  const topDoctorGroup = await db
    .collection('appointments')
    .aggregate([
      { $group: { _id: '$doctorId', count: { $sum: 1 }, minDate: { $min: '$date' } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 1 },
    ])
    .toArray();

  if (topDoctorGroup.length === 0) {
    throw new Error('No appointments found. Run `npm run seed:data` first.');
  }

  const targetDoctorId = topDoctorGroup[0]._id;
  const rangeStart = new Date(topDoctorGroup[0].minDate.getTime() + 15 * 86400000);
  const rangeEnd = new Date(rangeStart.getTime() + 30 * 86400000);
  const apptQuery = { doctorId: targetDoctorId, date: { $gte: rangeStart, $lte: rangeEnd } };

  const apptBeforeRaw = await db
    .collection('appointments')
    .find(apptQuery)
    .hint({ $natural: 1 })
    .explain('executionStats');
  const apptAfterRaw = await db
    .collection('appointments')
    .find(apptQuery)
    .explain('executionStats');

  results.push({
    key: 'a',
    label: 'Appointments by doctorId + date range',
    collection: 'appointments',
    before: extractMetrics(apptBeforeRaw),
    after: extractMetrics(apptAfterRaw),
    notes: `doctorId=${targetDoctorId}, 30-day window`,
  });

  // -------------------------------------------------------------------------
  // b) Patients text search by name
  // Note: MongoDB $text queries require a text index and reject hint({$natural:1}).
  // Baseline BEFORE measures the unindexed $regex name search equivalent.
  // -------------------------------------------------------------------------
  const topFirstName = await db
    .collection('patients')
    .aggregate([
      { $group: { _id: '$firstName', count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 1 },
    ])
    .toArray();

  if (topFirstName.length === 0) {
    throw new Error('No patients found. Run `npm run seed:data` first.');
  }

  const searchName = topFirstName[0]._id;
  const patientRegexQuery = {
    $or: [
      { firstName: { $regex: searchName, $options: 'i' } },
      { lastName: { $regex: searchName, $options: 'i' } },
    ],
  };
  const patientTextQuery = { $text: { $search: searchName } };

  const patientBeforeRaw = await db
    .collection('patients')
    .find(patientRegexQuery)
    .explain('executionStats');
  const patientAfterRaw = await db
    .collection('patients')
    .find(patientTextQuery)
    .explain('executionStats');

  results.push({
    key: 'b',
    label: 'Patients text search by name',
    collection: 'patients',
    before: extractMetrics(patientBeforeRaw),
    after: extractMetrics(patientAfterRaw),
    notes: `term="${searchName}" ($regex COLLSCAN vs $text IXSCAN)`,
  });

  // -------------------------------------------------------------------------
  // c) Invoices by patientId + status
  // -------------------------------------------------------------------------
  const topPatientInv = await db
    .collection('invoices')
    .aggregate([
      { $group: { _id: '$patientId', count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 1 },
    ])
    .toArray();

  if (topPatientInv.length === 0) {
    throw new Error('No invoices found. Run `npm run seed:data` first.');
  }

  const targetPatientId = topPatientInv[0]._id;
  const invoiceQuery = { patientId: targetPatientId, status: 'unpaid' };

  const invBeforeRaw = await db
    .collection('invoices')
    .find(invoiceQuery)
    .hint({ $natural: 1 })
    .explain('executionStats');
  const invAfterRaw = await db
    .collection('invoices')
    .find(invoiceQuery)
    .explain('executionStats');

  results.push({
    key: 'c',
    label: 'Invoices by patientId + status',
    collection: 'invoices',
    before: extractMetrics(invBeforeRaw),
    after: extractMetrics(invAfterRaw),
    notes: `patientId=${targetPatientId}, status="unpaid"`,
  });

  // -------------------------------------------------------------------------
  // d) Medicines where stock <= reorderLevel
  // Note: Pure `$expr: { $lte: ['$stock', '$reorderLevel'] }` forces COLLSCAN
  // in MongoDB because B-tree indexes cannot evaluate field-to-field $expr
  // comparisons directly. Adding a constant upper bound `stock <= maxReorderLevel`
  // activates IXSCAN on `{ stock: 1, reorderLevel: 1 }`.
  // -------------------------------------------------------------------------
  const reorderAgg = await db
    .collection('medicines')
    .aggregate([{ $group: { _id: null, maxReorder: { $max: '$reorderLevel' } } }])
    .toArray();

  if (reorderAgg.length === 0) {
    throw new Error('No medicines found. Run `npm run seed:data` first.');
  }

  const maxReorder = reorderAgg[0].maxReorder;
  const pureExprQuery = { $expr: { $lte: ['$stock', '$reorderLevel'] } };
  const boundedLowStockQuery = {
    stock: { $lte: maxReorder },
    $expr: { $lte: ['$stock', '$reorderLevel'] },
  };

  const medPureExprRaw = await db
    .collection('medicines')
    .find(pureExprQuery)
    .explain('executionStats');
  const medAfterRaw = await db
    .collection('medicines')
    .find(boundedLowStockQuery)
    .explain('executionStats');

  results.push({
    key: 'd',
    label: 'Medicines where stock <= reorderLevel',
    collection: 'medicines',
    before: extractMetrics(medPureExprRaw),
    after: extractMetrics(medAfterRaw),
    notes: `pure $expr COLLSCAN vs stock<=${maxReorder} + $expr IXSCAN`,
  });

  // Print clean summary
  console.log('\n=== Index Analysis Summary (explain("executionStats")) ===');
  for (const r of results) {
    console.log(`\n[${r.key.toUpperCase()}] ${r.label} (${r.collection}) — ${r.notes}`);
    console.log(
      `  BEFORE: stage=${r.before.stage}, docsExamined=${r.before.totalDocsExamined}, ` +
        `nReturned=${r.before.nReturned}, timeMs=${r.before.executionTimeMillis}`
    );
    console.log(
      `  AFTER : stage=${r.after.stage} (${r.after.indexName || 'none'}), ` +
        `keysExamined=${r.after.totalKeysExamined}, docsExamined=${r.after.totalDocsExamined}, ` +
        `nReturned=${r.after.nReturned}, timeMs=${r.after.executionTimeMillis}`
    );
  }

  return results;
};

if (require.main === module) {
  runIndexAnalysis()
    .then(async () => {
      await mongoose.connection.close();
      console.log('\n[Done] Index analysis completed cleanly.');
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[Index Analysis Error]', err.message);
      if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.close();
      }
      process.exit(1);
    });
}

module.exports = runIndexAnalysis;

const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const connectDB = require('../config/db');
const schemaValidators = require('../config/schemaValidators');

/**
 * Applies native MongoDB $jsonSchema validators to all 8 HMS collections
 * (via `collMod` if existing, or `createCollection` if absent) with
 * `validationLevel: 'strict'` and `validationAction: 'error'`.
 *
 * Why DB-level validation matters alongside Mongoose:
 * Mongoose validation only runs on application-layer document writes, whereas
 * direct Atlas/`mongosh` edits, `updateOne`/`bulkWrite` calls, and external
 * clients bypass Mongoose. Server-side `$jsonSchema` enforces invariants at
 * the database boundary on every insert and update.
 *
 * Safe to run repeatedly (idempotent).
 */
const applyValidators = async () => {
  await connectDB();

  const db = mongoose.connection.db;
  const existingCollections = await db.listCollections().toArray();
  const existingNames = new Set(existingCollections.map((c) => c.name));

  console.log('\n--- Applying MongoDB $jsonSchema Validators ---');
  for (const [collectionName, config] of Object.entries(schemaValidators)) {
    const { validator, validationLevel, validationAction } = config;

    const runCollMod = async () => {
      await db.command({
        collMod: collectionName,
        validator,
        validationLevel,
        validationAction,
      });
      console.log(
        `[Validator] Updated (collMod): ${collectionName} (level=${validationLevel}, action=${validationAction})`
      );
    };

    if (existingNames.has(collectionName)) {
      await runCollMod();
    } else {
      try {
        await db.createCollection(collectionName, {
          validator,
          validationLevel,
          validationAction,
        });
        console.log(
          `[Validator] Created collection: ${collectionName} (level=${validationLevel}, action=${validationAction})`
        );
      } catch (err) {
        // Handle concurrent collection creation by falling back to collMod
        if (err.code === 48 || err.codeName === 'NamespaceExists') {
          await runCollMod();
        } else {
          throw err;
        }
      }
    }
  }
};

if (require.main === module) {
  applyValidators()
    .then(async () => {
      console.log('\n[Done] Validators applied to all 8 collections successfully.');
      await mongoose.connection.close();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[Validator Error]', err.message);
      if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.close();
      }
      process.exit(1);
    });
}

module.exports = applyValidators;

const mongoose = require('mongoose');
const { Invoice, Medicine } = require('../models');
const AppError = require('../utils/AppError');

const roundCurrency = (value) => Number(Number(value).toFixed(2));

/**
 * Atomically dispenses one or more medicines against an unpaid invoice using a
 * MongoDB Atlas multi-document ACID transaction.
 *
 * DESIGN CHOICE (Multi-Document ACID Transaction + Conditional `$inc` + Price Snapshot):
 * 1. ATOMICITY (All-or-Nothing across `medicines` and `invoices`):
 *    Pharmacy dispensing touches multiple documents across two collections: N `Medicine`
 *    stock documents and 1 `Invoice` document. Wrapping every read and write inside a
 *    single `mongoose.startSession()` + `session.withTransaction()` guarantees that if
 *    ANY medicine fails validation (insufficient stock, expired, inactive, or missing)
 *    or the invoice is no longer unpaid, the entire transaction aborts and MongoDB rolls
 *    back all earlier stock decrements so inventory and billing never drift out of sync.
 *
 * 2. CONDITIONAL `$inc` FOR CONCURRENCY SAFETY (Avoiding Lost Updates / Overselling):
 *    A naive read-check-then-write pattern (`findById` -> `if (stock >= qty)` -> `save`)
 *    suffers from classic TOCTOU race conditions: two concurrent receptionists reading
 *    `stock = 3` could both pass the check and decrement stock to `-1` (overselling).
 *    Instead, we push the precondition directly into the atomic update filter:
 *      `updateOne({ _id, stock: { $gte: quantity }, isActive: true, expiryDate: { $gt: now } }, { $inc: { stock: -quantity } }, { session })`
 *    Combined with MongoDB WiredTiger's document-level write lock and Snapshot Isolation:
 *    - The predicate check and `$inc` happen atomically at the storage engine boundary.
 *    - If two concurrent transactions attempt to dispense the last remaining units of the
 *      same medicine, the first holds the write lock; the second receives a `WriteConflict`
 *      (`TransientTransactionError`), which `session.withTransaction()` automatically retries
 *      on a fresh snapshot where the updated (lower) stock fails `stock: { $gte: quantity }`,
 *      returning `matchedCount: 0` and cleanly rejecting with 409 Conflict instead of overselling.
 *
 * 3. PRICE SNAPSHOT AT DISPENSE TIME:
 *    Each pushed invoice line item copies `medicine.price` (`unitPrice`) and `medicine.name`
 *    (`description`) at the exact moment of dispensing rather than referencing live catalog
 *    prices later. This preserves immutable financial history on existing invoices even if
 *    pharmacy unit prices are updated or a medicine is later deactivated.
 *
 * @param {Object} params
 * @param {string} params.invoiceId - Target unpaid Invoice ObjectId
 * @param {Array<{ medicineId: string, quantity: number }>} params.items - Medicines to dispense
 * @returns {Promise<{ invoiceId: mongoose.Types.ObjectId, dispensedItems: Array, total: number }>}
 */
const dispenseMedicinesToInvoice = async ({ invoiceId, items }) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('At least one medicine item is required to dispense.', 400);
  }

  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      // Per-attempt state MUST live inside the withTransaction callback so that if
      // MongoDB retries after a transient WriteConflict, no stale items carry over.
      const now = new Date();
      const dispensedLineItems = [];

      const invoice = await Invoice.findById(invoiceId).session(session);
      if (!invoice) {
        throw new AppError('Invoice not found.', 404);
      }

      if (invoice.status !== 'unpaid') {
        throw new AppError(
          `Cannot dispense medicines onto invoice '${invoice.invoiceNumber}' because its status is '${invoice.status}' (only 'unpaid' invoices can be modified).`,
          409
        );
      }

      for (const rawItem of items) {
        const medicineId = rawItem.medicineId;
        const quantity = Number(rawItem.quantity);

        if (!Number.isInteger(quantity) || quantity < 1) {
          throw new AppError('Dispense quantity must be a whole integer of at least 1.', 400);
        }

        // Conditional atomic stock decrement guarded by stock >= quantity, isActive, and non-expired
        const updateResult = await Medicine.updateOne(
          {
            _id: medicineId,
            stock: { $gte: quantity },
            isActive: true,
            expiryDate: { $gt: now },
          },
          { $inc: { stock: -quantity } },
          { session }
        );

        if (updateResult.modifiedCount !== 1) {
          // Inspect the medicine inside the same session to produce a clear 409 error
          // naming the failing medicine and exact reason; throwing aborts the WHOLE transaction.
          const failingMed = await Medicine.findById(medicineId)
            .select('name stock isActive expiryDate')
            .session(session)
            .lean();

          if (!failingMed) {
            throw new AppError(
              `Cannot dispense: medicine '${medicineId}' was not found.`,
              409
            );
          }
          if (!failingMed.isActive) {
            throw new AppError(
              `Cannot dispense inactive medicine '${failingMed.name}'.`,
              409
            );
          }
          if (failingMed.expiryDate <= now) {
            throw new AppError(
              `Cannot dispense expired medicine '${failingMed.name}' (expired on ${failingMed.expiryDate.toISOString().slice(0, 10)}).`,
              409
            );
          }
          throw new AppError(
            `Insufficient stock for medicine '${failingMed.name}': requested ${quantity}, available ${failingMed.stock}.`,
            409
          );
        }

        // Read the locked medicine inside the transaction to snapshot its current name & unit price
        const medicine = await Medicine.findById(medicineId)
          .select('name price')
          .session(session)
          .lean();

        const unitPrice = roundCurrency(medicine.price);
        const subtotal = roundCurrency(quantity * unitPrice);

        dispensedLineItems.push({
          itemType: 'medicine',
          referenceId: medicine._id,
          description: medicine.name,
          quantity,
          unitPrice,
          subtotal,
        });
      }

      // Append medicine price-snapshot line items and recompute invoice total deterministically
      invoice.lineItems.push(...dispensedLineItems);
      invoice.total = roundCurrency(
        invoice.lineItems.reduce((sum, item) => sum + item.subtotal, 0)
      );

      await invoice.save({ session });

      result = {
        invoiceId: invoice._id,
        dispensedItems: dispensedLineItems,
        total: invoice.total,
      };
    });

    return result;
  } finally {
    await session.endSession();
  }
};

module.exports = {
  dispenseMedicinesToInvoice,
};
